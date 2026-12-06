/**
 * Unit/Integration tests for Advanced Inventory operations (Fase 3)
 *
 * Covers:
 *   - getProductsWithBranchStock (join Product + BranchInventory + Category)
 *   - assignStockToBranch (upsert + ADJUSTMENT movement)
 *   - moveStockBetweenBranches (two-row BranchMovement pair + non-negative guard)
 *   - getBranchMovements (filters + join Branch/Product)
 *
 * Acceptance criteria sourced from:
 *   - openspec/changes/fase3-inventory-branch-interfaces/specs/inventory-ui/spec.md
 *   - openspec/changes/fase3-inventory-branch-interfaces/design.md (Stock Movement Flow)
 */

import {
  getProductsWithBranchStock,
  assignStockToBranch,
  moveStockBetweenBranches,
  moveStockBatchBetweenBranches,
  getBranchMovements,
} from "@/app/actions/inventory";

const mockBranchFindFirst = jest.fn();
const mockProductFindUnique = jest.fn();
const mockProductFindMany = jest.fn();
const mockBranchInventoryFindUnique = jest.fn();
const mockBranchInventoryFindMany: jest.Mock<Promise<unknown[]>, unknown[]> = jest.fn(
  async () => []
);
const mockBranchInventoryUpsert = jest.fn();
const mockBranchMovementCreate = jest.fn();
const mockBranchMovementCreateMany: jest.Mock<Promise<{ count: number }>, unknown[]> = jest.fn(
  async () => ({ count: 0 })
);
const mockBranchMovementFindMany = jest.fn();
// Escritura en lote del traslado: el lote entero va en una sentencia por lado.
const mockExecuteRaw: jest.Mock<Promise<number>, unknown[]> = jest.fn(async () => 0);

jest.mock("@/lib/prisma", () => ({
  prisma: {
    branch: {
      findFirst: (...args: unknown[]) => mockBranchFindFirst(...args),
    },
    product: {
      findUnique: (...args: unknown[]) => mockProductFindUnique(...args),
      findMany: (...args: unknown[]) => mockProductFindMany(...args),
    },
    branchInventory: {
      findUnique: (...args: unknown[]) => mockBranchInventoryFindUnique(...args),
      upsert: (...args: unknown[]) => mockBranchInventoryUpsert(...args),
    },
    branchMovement: {
      create: (...args: unknown[]) => mockBranchMovementCreate(...args),
      findMany: (...args: unknown[]) => mockBranchMovementFindMany(...args),
    },
    $transaction: jest.fn(async (callback: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        branch: { findFirst: (...a: unknown[]) => mockBranchFindFirst(...a) },
        product: {
          findUnique: (...a: unknown[]) => mockProductFindUnique(...a),
          findMany: (...a: unknown[]) => mockProductFindMany(...a),
        },
        branchInventory: {
          findUnique: (...a: unknown[]) => mockBranchInventoryFindUnique(...a),
          findMany: (...a: unknown[]) => mockBranchInventoryFindMany(...a),
          upsert: (...a: unknown[]) => mockBranchInventoryUpsert(...a),
        },
        branchMovement: {
          create: (...a: unknown[]) => mockBranchMovementCreate(...a),
          createMany: (...a: unknown[]) => mockBranchMovementCreateMany(...a),
        },
        // R1: la reserva derivada se lee bajo el lock de la fila de stock.
        pedidoItem: {
          groupBy: jest.fn(async () => []),
        },
        // Stock por combinación: sin talles, la prenda no tiene combinaciones.
        prendaTalle: {
          findMany: jest.fn(async () => []),
          updateMany: jest.fn(async () => ({ count: 1 })),
          findUnique: jest.fn(async () => null),
        },
        $executeRawUnsafe: jest.fn(async () => undefined),
        $executeRaw: (...a: unknown[]) => mockExecuteRaw(...a),
      };
      return callback(tx);
    }),
  },
}));

jest.mock("next/cache", () => ({
  revalidatePath: jest.fn(),
}));

// ===========================================================================
// getProductsWithBranchStock
// ===========================================================================
describe("getProductsWithBranchStock (Fase 3)", () => {
  beforeEach(() => jest.clearAllMocks());

  it("returns products joined with inventory and category", async () => {
    mockProductFindMany.mockResolvedValue([
      {
        id: 1,
        name: "Jabón",
        code: "AA000",
        active: true,
        category: { id: 1, name: "General" },
        inventory: [{ branchId: 1, stock: 5, branch: { id: 1, name: "Depósito" } }],
      },
    ]);

    const result = await getProductsWithBranchStock({});

    expect(result.success).toBe(true);
    expect(result.data).toHaveLength(1);
    expect(result.data?.[0]?.category?.name).toBe("General");
  });

  it("filters by any of the product categories when categoryId is passed", async () => {
    mockProductFindMany.mockResolvedValue([]);
    await getProductsWithBranchStock({ categoryId: 3 });
    expect(mockProductFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ categorias: { some: { categoryId: 3 } } }),
      })
    );
  });

  it("filters by branchId at where root without a stock predicate", async () => {
    mockProductFindMany.mockResolvedValue([]);
    await getProductsWithBranchStock({ branchId: 1 });
    expect(mockProductFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          inventory: { some: { branchId: 1 } },
        }),
      })
    );
  });

  it("composes branchId and onlyWithStock at where root (AND)", async () => {
    mockProductFindMany.mockResolvedValue([]);
    await getProductsWithBranchStock({ branchId: 1, onlyWithStock: true });
    expect(mockProductFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          inventory: {
            some: { branchId: 1, stock: { gt: 0 } },
          },
        }),
      })
    );
  });
});

// ===========================================================================
// assignStockToBranch
// ===========================================================================
describe("assignStockToBranch (Fase 3)", () => {
  beforeEach(() => jest.clearAllMocks());

  it("upserts BranchInventory with newStock when change positive", async () => {
    mockBranchInventoryFindUnique.mockResolvedValue({ stock: 10 });
    mockBranchInventoryUpsert.mockResolvedValue({ stock: 25 });

    const result = await assignStockToBranch({
      productId: 1,
      branchId: 2,
      quantity: 15,
      performedBy: "admin",
    });

    expect(result.success).toBe(true);
    expect(result.data?.newStock).toBe(25);
    expect(mockBranchMovementCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          movementType: "ADJUSTMENT",
          quantity: 15,
          performedBy: "admin",
        }),
      })
    );
  });

  it("rejects when resulting stock would be negative", async () => {
    mockBranchInventoryFindUnique.mockResolvedValue({ stock: 1 });

    const result = await assignStockToBranch({
      productId: 1,
      branchId: 2,
      quantity: -5,
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain("Stock insuficiente");
    expect(mockBranchInventoryUpsert).not.toHaveBeenCalled();
  });

  it("skips BranchMovement when performedBy is omitted", async () => {
    mockBranchInventoryFindUnique.mockResolvedValue({ stock: 0 });
    mockBranchInventoryUpsert.mockResolvedValue({ stock: 5 });

    await assignStockToBranch({ productId: 1, branchId: 2, quantity: 5 });

    expect(mockBranchMovementCreate).not.toHaveBeenCalled();
  });
});

// ===========================================================================
// moveStockBetweenBranches — TWO-ROW BranchMovement pattern
// ===========================================================================
describe("moveStockBetweenBranches (Fase 3) — two-row movement", () => {
  beforeEach(() => jest.clearAllMocks());

  it("rejects when origen === destino (refine)", async () => {
    const result = await moveStockBetweenBranches({
      productId: 1,
      sourceBranchId: 1,
      destBranchId: 1,
      quantity: 5,
      performedBy: "admin",
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain("distintas");
  });

  it("moves stock and inserts TRANSFER_OUT + TRANSFER_IN with same reference", async () => {
    // branch active guards
    mockBranchFindFirst.mockResolvedValueOnce({ id: 1 });
    mockBranchFindFirst.mockResolvedValueOnce({ id: 2 });
    // product exists and active
    mockProductFindUnique.mockResolvedValue({ id: 1, active: true, name: "Jabón" });
    // origen stock = 10, destino = 3
    mockBranchInventoryFindUnique
      .mockResolvedValueOnce({ stock: 10 }) // origin lookup (first call)
      .mockResolvedValueOnce({ stock: 3 }); // dest lookup (second call)
    mockBranchInventoryUpsert.mockResolvedValue({ stock: 5 });

    const result = await moveStockBetweenBranches({
      productId: 1,
      sourceBranchId: 1,
      destBranchId: 2,
      quantity: 4,
      performedBy: "admin",
    });

    expect(result.success).toBe(true);
    expect(result.data?.quantity).toBe(4);

    // Both branchMovement.create calls must happen with matching reference
    expect(mockBranchMovementCreate).toHaveBeenCalledTimes(2);
    const firstCall = mockBranchMovementCreate.mock.calls[0][0].data;
    const secondCall = mockBranchMovementCreate.mock.calls[1][0].data;
    expect(firstCall.movementType).toBe("TRANSFER_OUT");
    expect(firstCall.branchId).toBe(1);
    expect(firstCall.quantity).toBe(4);
    expect(secondCall.movementType).toBe("TRANSFER_IN");
    expect(secondCall.branchId).toBe(2);
    expect(secondCall.quantity).toBe(4);
    // Same reference groups both halves
    expect(firstCall.reference).toBe(secondCall.reference);
    expect(firstCall.reference).toMatch(/^MOVE-/);
    expect(firstCall.performedBy).toBe("admin");
    expect(secondCall.performedBy).toBe("admin");
  });

  it("rejects when stock in origin is insufficient", async () => {
    mockBranchFindFirst.mockResolvedValue({ id: 1 });
    mockProductFindUnique.mockResolvedValue({ id: 1, active: true, name: "Jabón" });
    mockBranchInventoryFindUnique.mockResolvedValueOnce({ stock: 2 }); // origin

    const result = await moveStockBetweenBranches({
      productId: 1,
      sourceBranchId: 1,
      destBranchId: 2,
      quantity: 5,
      performedBy: "admin",
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain("Stock insuficiente en origen");
  });

  it("rejects when source branch is inactive", async () => {
    mockBranchFindFirst.mockResolvedValue(null);

    const result = await moveStockBetweenBranches({
      productId: 1,
      sourceBranchId: 1,
      destBranchId: 2,
      quantity: 2,
      performedBy: "admin",
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain("origen inactiva");
  });
});

// ===========================================================================
// getBranchMovements
// ===========================================================================
describe("getBranchMovements (Fase 3)", () => {
  beforeEach(() => jest.clearAllMocks());

  it("returns movements joined with branch and product", async () => {
    mockBranchMovementFindMany.mockResolvedValue([
      {
        id: 1,
        productId: 1,
        branchId: 2,
        movementType: "TRANSFER_IN",
        quantity: 3,
        reference: "MOVE-1",
        performedBy: "admin",
        createdAt: new Date(),
        branch: { id: 2, name: "Sucursal Sur" },
        product: { id: 1, name: "Jabón" },
      },
    ]);

    const result = await getBranchMovements({ branchId: 2 });

    expect(result.success).toBe(true);
    expect(result.data).toHaveLength(1);
    expect(result.data?.[0]?.branch?.name).toBe("Sucursal Sur");
    expect(mockBranchMovementFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ branchId: 2 }) })
    );
  });

  it("accepts empty filters and returns all movements (capped at 200)", async () => {
    mockBranchMovementFindMany.mockResolvedValue([]);
    await getBranchMovements();
    expect(mockBranchMovementFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 200 })
    );
  });
});

// ===========================================================================
// moveStockBatchBetweenBranches — atomic multi-product transfer
// ===========================================================================
describe("moveStockBatchBetweenBranches (Fase 3) — atomic batch", () => {
  beforeEach(() => jest.clearAllMocks());

  it("moves a valid batch with distinct quantities in a single transaction", async () => {
    // active branches (origen 1, destino 2)
    mockBranchFindFirst.mockResolvedValueOnce({ id: 1, name: "Origen", code: "ORI" });
    mockBranchFindFirst.mockResolvedValueOnce({ id: 2, name: "Destino", code: "DES" });
    // both products active
    mockProductFindMany.mockResolvedValue([
      { id: 1, name: "Jabón", code: "JAB", price: 150 },
      { id: 2, name: "Shampoo", code: "SHA", price: 300 },
    ]);
    // stocks de origen en una lectura; el snapshot final cubre las dos sucursales
    mockBranchInventoryFindMany
      .mockResolvedValueOnce([
        { productId: 1, stock: 10 },
        { productId: 2, stock: 15 },
      ])
      .mockResolvedValueOnce([
        { branchId: 1, productId: 1, stock: 7 },
        { branchId: 2, productId: 1, stock: 3 },
        { branchId: 1, productId: 2, stock: 8 },
        { branchId: 2, productId: 2, stock: 10 },
      ]);
    mockExecuteRaw.mockResolvedValue(2);
    mockBranchMovementCreateMany.mockResolvedValue({ count: 4 });

    const result = await moveStockBatchBetweenBranches({
      sourceBranchId: 1,
      destBranchId: 2,
      performedBy: "u1",
      items: [
        { productId: 1, quantity: 3 },
        { productId: 2, quantity: 7 },
      ],
    });

    expect(result.success).toBe(true);
    expect(result.data).toMatchObject({
      receipt: {
        movementType: "TRANSFER",
        // S2: el comprobante lleva la sucursal y el producto para poder etiquetar.
        branchId: 2,
        branchName: "Destino", branchCode: "DES",
        sourceBranchName: "Origen", sourceBranchCode: "ORI",
        date: expect.any(String), reference: expect.stringMatching(/^MOVE-/),
        rows: [
          { productId: 1, code: "JAB", name: "Jabón", quantity: 3, stock: 3, sourceStock: 7, price: 150 },
          { productId: 2, code: "SHA", name: "Shampoo", quantity: 7, stock: 10, sourceStock: 8, price: 300 },
        ],
      },
    });
    // una sentencia por lado: descuento del origen + alta/suma en el destino
    expect(mockBranchInventoryUpsert).not.toHaveBeenCalled();
    expect(mockExecuteRaw).toHaveBeenCalledTimes(2);
    expect(mockBranchMovementCreateMany).toHaveBeenCalledTimes(1);

    // 2 TRANSFER_OUT (origen) + 2 TRANSFER_IN (destino), una sola escritura
    const movements = (mockBranchMovementCreateMany.mock.calls[0][0] as {
      data: Array<{ movementType: string; reference: string; performedBy: string }>;
    }).data;
    expect(movements).toHaveLength(4);
    const refs = new Set(movements.map((m) => m.reference));
    expect(refs.size).toBe(1);
    expect([...refs][0]).toMatch(/^MOVE-/);
    for (const m of movements) expect(m.performedBy).toBe("u1");
    expect(movements.filter((m) => m.movementType === "TRANSFER_OUT")).toHaveLength(2);
    expect(movements.filter((m) => m.movementType === "TRANSFER_IN")).toHaveLength(2);
  });

  it("aborts with full rollback when a later item lacks origin stock", async () => {
    mockBranchFindFirst.mockResolvedValueOnce({ id: 1 });
    mockBranchFindFirst.mockResolvedValueOnce({ id: 2 });
    mockProductFindMany.mockResolvedValue([
      { id: 1, name: "Jabón" },
      { id: 2, name: "Shampoo" },
    ]);
    // origin stocks: A=2 (insufficient for 5), B=10
    mockBranchInventoryFindMany.mockResolvedValueOnce([
      { productId: 1, stock: 2 },
      { productId: 2, stock: 10 },
    ]);
    mockBranchInventoryUpsert.mockResolvedValue({ stock: 0 });

    const result = await moveStockBatchBetweenBranches({
      sourceBranchId: 1,
      destBranchId: 2,
      performedBy: "u1",
      items: [
        { productId: 1, quantity: 5 },
        { productId: 2, quantity: 3 },
      ],
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain("Jabón");
    expect(result.error).toContain("Disponible: 2, Requerido: 5");
    // rollback total: sin escrituras ni movimientos
    expect(mockExecuteRaw).not.toHaveBeenCalled();
    expect(mockBranchInventoryUpsert).not.toHaveBeenCalled();
    expect(mockBranchMovementCreateMany).not.toHaveBeenCalled();
  });

  it("rejects sourceBranchId === destBranchId via zod without opening a transaction", async () => {
    const result = await moveStockBatchBetweenBranches({
      sourceBranchId: 1,
      destBranchId: 1,
      performedBy: "u1",
      items: [{ productId: 1, quantity: 2 }],
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain("distintas");
    expect(mockBranchFindFirst).not.toHaveBeenCalled();
  });

  it("rejects empty/duplicate items or zero quantity via zod without opening a transaction", async () => {
    const empty = await moveStockBatchBetweenBranches({
      sourceBranchId: 1,
      destBranchId: 2,
      performedBy: "u1",
      items: [],
    });
    expect(empty.success).toBe(false);
    expect(empty.error).toContain("Seleccioná al menos un producto");

    const dup = await moveStockBatchBetweenBranches({
      sourceBranchId: 1,
      destBranchId: 2,
      performedBy: "u1",
      items: [
        { productId: 1, quantity: 2 },
        { productId: 1, quantity: 3 },
      ],
    });
    expect(dup.success).toBe(false);
    expect(dup.error).toContain("duplicados");

    const zero = await moveStockBatchBetweenBranches({
      sourceBranchId: 1,
      destBranchId: 2,
      performedBy: "u1",
      items: [{ productId: 1, quantity: 0 }],
    });
    expect(zero.success).toBe(false);
    expect(zero.error).toContain("mayor a 0");

    expect(mockBranchFindFirst).not.toHaveBeenCalled();
  });
});

// ===========================================================================
// Lotes grandes: el mismo defecto que tenía la salida de 31 productos. El
// traslado hacía, dentro de una transacción interactiva, 2 lecturas + 4
// escrituras por ítem: ~6 viajes por producto hasta el pooler remoto agotan
// los 5 s que Prisma da por defecto (P2028) y el catch devuelve el error
// genérico. 31 ítems ≈ 191 viajes. El arreglo deja una escritura por lado y un
// presupuesto de transacción explícito.
// ===========================================================================
describe("moveStockBatchBetweenBranches: lote de 31 productos", () => {
  const items = Array.from({ length: 31 }, (_, i) => ({ productId: 100 + i, quantity: 2 }));

  beforeEach(() => {
    jest.clearAllMocks();
    mockBranchFindFirst.mockResolvedValueOnce({ id: 1, name: "Origen", code: "ORI" });
    mockBranchFindFirst.mockResolvedValueOnce({ id: 2, name: "Destino", code: "DES" });
    mockProductFindMany.mockResolvedValue(
      items.map((item) => ({
        id: item.productId,
        name: `Producto ${item.productId}`,
        code: `P${item.productId}`,
        price: 100,
      }))
    );
    // Stocks de origen del lote, en una lectura.
    mockBranchInventoryFindMany.mockResolvedValueOnce(
      items.map((item) => ({ productId: item.productId, stock: 10 }))
    );
    mockExecuteRaw.mockResolvedValue(items.length);
    mockBranchMovementCreateMany.mockResolvedValue({ count: items.length * 2 });
  });

  it("mueve el lote en una sentencia por lado en vez de 4 escrituras por producto", async () => {
    // Snapshot final: ambas sucursales en una lectura más.
    mockBranchInventoryFindMany.mockResolvedValueOnce(
      items.flatMap((item) => [
        { branchId: 1, productId: item.productId, stock: 8 },
        { branchId: 2, productId: item.productId, stock: item.quantity },
      ])
    );

    const result = await moveStockBatchBetweenBranches({
      sourceBranchId: 1,
      destBranchId: 2,
      performedBy: "u1",
      items,
    });

    expect(result.success).toBe(true);
    // Un upsert de origen + uno de destino + 2 altas por producto era el N+1.
    expect(mockBranchInventoryUpsert).not.toHaveBeenCalled();
    expect(mockBranchMovementCreate).not.toHaveBeenCalled();
    // Lecturas: stocks de origen + snapshot final. Escrituras: origen y destino.
    expect(mockBranchInventoryFindMany).toHaveBeenCalledTimes(2);
    expect(mockExecuteRaw).toHaveBeenCalledTimes(2);
    expect(mockBranchMovementCreateMany).toHaveBeenCalledTimes(1);
    expect(
      (mockBranchMovementCreateMany.mock.calls[0][0] as { data: unknown[] }).data
    ).toHaveLength(62);
    // El comprobante sigue completo: saldos de origen y destino por producto.
    const receipt = (
      result.data as { receipt: { rows: Array<{ stock: number; sourceStock: number }> } }
    ).receipt;
    expect(receipt.rows).toHaveLength(31);
    expect(receipt.rows[0]).toMatchObject({ stock: 2, sourceStock: 8 });
  });

  it("la transacción lleva presupuesto explícito en vez de los 5 s por defecto", async () => {
    mockBranchInventoryFindMany.mockResolvedValueOnce(
      items.flatMap((item) => [
        { branchId: 1, productId: item.productId, stock: 8 },
        { branchId: 2, productId: item.productId, stock: item.quantity },
      ])
    );

    await moveStockBatchBetweenBranches({
      sourceBranchId: 1,
      destBranchId: 2,
      performedBy: "u1",
      items,
    });

    const { prisma: prismaMock } = jest.requireMock<{
      prisma: { $transaction: jest.Mock };
    }>("@/lib/prisma");
    expect(prismaMock.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      timeout: 20_000,
      maxWait: 10_000,
    });
  });

  it("si el descuento condicional deja una fila sin descontar, nombra el producto", async () => {
    // El UPDATE condicional tocó una fila menos: una no alcanzaba.
    mockExecuteRaw.mockResolvedValueOnce(items.length - 1);
    mockBranchInventoryFindMany.mockResolvedValueOnce(
      items.map((item) => ({
        productId: item.productId,
        stock: item.productId === 105 ? 1 : 10,
        product: { name: item.productId === 105 ? "Campera" : `Producto ${item.productId}` },
      }))
    );

    const result = await moveStockBatchBetweenBranches({
      sourceBranchId: 1,
      destBranchId: 2,
      performedBy: "u1",
      items,
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain("Stock insuficiente en origen");
    expect(result.error).toContain("Campera");
    expect(mockBranchMovementCreateMany).not.toHaveBeenCalled();
  });
});
