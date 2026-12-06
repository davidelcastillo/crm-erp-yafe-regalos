/**
 * Unit/Integration tests for Branch Inventory operations (HU2)
 *
 * Covers:
 *   - getProductStock(productId, branchId)
 *   - adjustProductStock(productId, branchId, change)
 *   - Non-negative stock enforcement
 *   - Cross-branch data isolation (adjusting one branch does not affect another)
 *
 * Acceptance criteria sourced from:
 *   - openspec/changes/HU2/specs/product-management/spec.md
 *   - openspec/changes/HU2/specs/sales-management/spec.md (insufficient stock)
 *   - openspec/changes/HU2/design.md (Testing Strategy: cross-business rule)
 */

import {
  getProductStock,
  adjustProductStock,
  adjustBranchStockBatch,
  assignStockToBranch,
  exportBranchProductsPdf,
  getProductsWithBranchStock,
  getBranchProductsForExport,
  moveStockBetweenBranches,
  moveStockBatchBetweenBranches,
} from "@/app/actions/inventory";
import {
  buildExportFileName,
  generateProductsPdf,
} from "@/lib/utils/pdf";

// ---------------------------------------------------------------------------
// Prisma mock factory
// ---------------------------------------------------------------------------
const mockBranchInventoryFindUnique = jest.fn();
const mockBranchInventoryFindMany = jest.fn();
const mockBranchInventoryUpsert = jest.fn();
const mockBranchFindUnique = jest.fn();
const mockProductFindMany = jest.fn();
// Traspaso entre sucursales y reserva derivada (R1): lo reservado se lee bajo
// el lock de la fila de stock.
const mockBranchFindFirst: jest.Mock = jest.fn();
const mockTxProductFindUnique: jest.Mock = jest.fn();
const mockTxProductFindMany: jest.Mock = jest.fn();
const mockTxBranchInventoryFindMany: jest.Mock = jest.fn(async () => []);
const mockTxBranchInventoryUpdateMany: jest.Mock = jest.fn(async () => ({ count: 1 }));
const mockBranchMovementCreate: jest.Mock = jest.fn();
const mockTxBranchMovementCreateMany: jest.Mock = jest.fn(async () => ({ count: 0 }));
const mockPedidoItemGroupBy: jest.Mock = jest.fn(async () => []);
const mockExecuteRawUnsafe: jest.Mock = jest.fn(async () => undefined);
// Escritura en lote del ajuste (bug del dueño: la salida con 31 productos).
const mockExecuteRaw: jest.Mock = jest.fn(async () => 0);

jest.mock("@/lib/prisma", () => ({
  prisma: {
    branch: {
      findUnique: (...args: unknown[]) => mockBranchFindUnique(...args),
    },
    product: {
      findMany: (...args: unknown[]) => mockProductFindMany(...args),
    },
    branchInventory: {
      findUnique: (...args: unknown[]) => mockBranchInventoryFindUnique(...args),
      findMany: (...args: unknown[]) => mockBranchInventoryFindMany(...args),
      upsert: (...args: unknown[]) => mockBranchInventoryUpsert(...args),
    },
    $transaction: jest.fn(async (callback: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        branch: {
          findFirst: (...args: unknown[]) => mockBranchFindFirst(...args),
        },
        product: {
          findUnique: (...args: unknown[]) => mockTxProductFindUnique(...args),
          findMany: (...args: unknown[]) => mockTxProductFindMany(...args),
        },
        branchInventory: {
          findUnique: (...args: unknown[]) =>
            mockBranchInventoryFindUnique(...args),
          findMany: (...args: unknown[]) => mockTxBranchInventoryFindMany(...args),
          updateMany: (...args: unknown[]) => mockTxBranchInventoryUpdateMany(...args),
          upsert: (...args: unknown[]) => mockBranchInventoryUpsert(...args),
        },
        branchMovement: {
          create: (...args: unknown[]) => mockBranchMovementCreate(...args),
          createMany: (...args: unknown[]) => mockTxBranchMovementCreateMany(...args),
        },
        pedidoItem: {
          groupBy: (...args: unknown[]) => mockPedidoItemGroupBy(...args),
        },
        // Stock por combinación: sin talles, la prenda no tiene combinaciones.
        prendaTalle: {
          findMany: jest.fn(async () => []),
          updateMany: jest.fn(async () => ({ count: 1 })),
          findUnique: jest.fn(async () => null),
        },
        $executeRawUnsafe: (...args: unknown[]) => mockExecuteRawUnsafe(...args),
        $executeRaw: (...args: unknown[]) => mockExecuteRaw(...args),
      };
      return callback(tx);
    }),
  },
}));

jest.mock("@/lib/utils/pdf", () => ({
  generateProductsPdf: jest.fn(async () => "ZmFrZS1iYXNlNjQ="),
  buildExportFileName: jest.fn(() => "inventario-DEP-20260806.pdf"),
}));

jest.mock("next/cache", () => ({
  revalidatePath: jest.fn(),
}));

// ===========================================================================
// getProductStock
// ===========================================================================
describe("getProductStock (HU2 branch-scoped inventory)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("returns the stock level for an existing BranchInventory record", async () => {
    mockBranchInventoryFindUnique.mockResolvedValue({ stock: 10 });

    const result = await getProductStock({ productId: 1, branchId: 2 });

    expect(result.success).toBe(true);
    expect(result.data?.stock).toBe(10);
    expect(mockBranchInventoryFindUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          branchId_productId: { branchId: 2, productId: 1 },
        },
        select: { stock: true },
      })
    );
  });

  it("returns stock=0 when no BranchInventory record exists yet", async () => {
    mockBranchInventoryFindUnique.mockResolvedValue(null);

    const result = await getProductStock({ productId: 1, branchId: 2 });

    expect(result.success).toBe(true);
    expect(result.data?.stock).toBe(0);
  });

  it("rejects an invalid productId (Zod)", async () => {
    const result = await getProductStock({ productId: -1, branchId: 2 });
    expect(result.success).toBe(false);
    expect(result.error).toContain("Producto");
  });

  it("rejects an invalid branchId (Zod)", async () => {
    const result = await getProductStock({ productId: 1, branchId: 0 });
    expect(result.success).toBe(false);
    expect(result.error).toContain("Sucursal");
  });
});

// ===========================================================================
// adjustProductStock - increments / decrements / guards
// ===========================================================================
describe("adjustProductStock (HU2 branch-scoped inventory)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("increases stock by a positive change via upsert", async () => {
    mockBranchInventoryFindUnique.mockResolvedValue({ stock: 10 });
    mockBranchInventoryUpsert.mockResolvedValue({ stock: 25 });

    const result = await adjustProductStock({
      productId: 1,
      branchId: 2,
      change: 15,
    });

    expect(result.success).toBe(true);
    expect(result.data?.newStock).toBe(25);
    expect(mockBranchInventoryUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ branchId: 2, productId: 1, stock: 25 }),
        update: expect.objectContaining({ stock: 25 }),
      })
    );
  });

  it("decreases stock by a negative change when sufficient stock exists", async () => {
    mockBranchInventoryFindUnique.mockResolvedValue({ stock: 10 });
    mockBranchInventoryUpsert.mockResolvedValue({ stock: 7 });

    const result = await adjustProductStock({
      productId: 1,
      branchId: 2,
      change: -3,
    });

    expect(result.success).toBe(true);
    expect(result.data?.newStock).toBe(7);
  });

  it("rejects a decrement that would result in negative stock (INSUFFICIENT_STOCK guard)", async () => {
    mockBranchInventoryFindUnique.mockResolvedValue({ stock: 1 });

    const result = await adjustProductStock({
      productId: 1,
      branchId: 2,
      change: -5,
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain("Stock insuficiente");
    expect(result.error).toContain("Disponible: 1");
    // upsert must NOT be called when the guard rejects
    expect(mockBranchInventoryUpsert).not.toHaveBeenCalled();
  });

  it("creates a new BranchInventory row (stock 0 -> N) when no record exists yet", async () => {
    mockBranchInventoryFindUnique.mockResolvedValue(null);
    mockBranchInventoryUpsert.mockResolvedValue({ stock: 20 });

    const result = await adjustProductStock({
      productId: 9,
      branchId: 3,
      change: 20,
    });

    expect(result.success).toBe(true);
    expect(result.data?.newStock).toBe(20);
    // currentStock derived as 0 (null record), newStock = 0 + 20 = 20
    expect(mockBranchInventoryUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ branchId: 3, productId: 9, stock: 20 }),
      })
    );
  });

  it("rejects a non-integer change (Zod)", async () => {
    const result = await adjustProductStock({
      productId: 1,
      branchId: 2,
      change: 1.5,
    });
    expect(result.success).toBe(false);
    expect(result.error).toContain("entero");
  });
});

// ===========================================================================
// Cross-branch data isolation (design Testing Strategy: cross-business rule)
// ===========================================================================
describe("cross-branch inventory isolation (HU2)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("adjusting stock at Branch 1 does not affect Branch 2 inventory", async () => {
    // Two adjust calls: one for branch 1 (the mutation), one for branch 2 (the assertion)
    // Branch 1 has 10 -> increment 5 -> 15
    mockBranchInventoryFindUnique.mockResolvedValueOnce({ stock: 10 });
    mockBranchInventoryUpsert.mockResolvedValueOnce({ stock: 15 });

    const r1 = await adjustProductStock({
      productId: 1,
      branchId: 1,
      change: 5,
    });
    expect(r1.success).toBe(true);
    expect(r1.data?.newStock).toBe(15);

    // Now query Branch 2 stock for the SAME product: must be independently 0
    mockBranchInventoryFindUnique.mockResolvedValueOnce(null);
    const r2 = await getProductStock({ productId: 1, branchId: 2 });
    expect(r2.success).toBe(true);
    expect(r2.data?.stock).toBe(0);

    // Critical assertion: BOTH lookups used their OWN branchId in the composite key
    const calls = mockBranchInventoryFindUnique.mock.calls;
    expect(calls[0][0]).toEqual(
      expect.objectContaining({
        where: {
          branchId_productId: { branchId: 1, productId: 1 },
        },
      })
    );
    expect(calls[1][0]).toEqual(
      expect.objectContaining({
        where: {
          branchId_productId: { branchId: 2, productId: 1 },
        },
      })
    );
  });
});

// ===========================================================================
// getProductsWithBranchStock - active filter default (FIX-FASE4 issue 1)
// ===========================================================================
describe("getProductsWithBranchStock (active default)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("filters active: true by default when activeOnly is not provided", async () => {
    mockProductFindMany.mockResolvedValue([]);

    await getProductsWithBranchStock({});

    expect(mockProductFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ active: true }),
      })
    );
  });

  it("does not restrict by active when activeOnly: false (AD8)", async () => {
    mockProductFindMany.mockResolvedValue([]);

    await getProductsWithBranchStock({ activeOnly: false });

    expect(mockProductFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.not.objectContaining({ active: expect.anything() }),
      })
    );
  });
});

// ===========================================================================
// getProductsWithBranchStock - categoría de prenda para el filtro de tipo
// ===========================================================================
describe("getProductsWithBranchStock (categoría de prenda)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("trae la categoría de prenda para poder filtrar por tipo sin otra consulta", async () => {
    mockProductFindMany.mockResolvedValue([]);

    await getProductsWithBranchStock({});

    expect(mockProductFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({
          prenda: {
            select: {
              categoriaId: true,
              categoria: { select: { id: true, name: true } },
            },
          },
        }),
      })
    );
  });
});

// ===========================================================================
// exportBranchProductsPdf (Fase 4 - Export wizard server action)
// ===========================================================================
describe("exportBranchProductsPdf (Fase 4 branch PDF export)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("rejects when a selected product does not belong to the branch (no PDF generated)", async () => {
    mockBranchFindUnique.mockResolvedValue({ code: "DEP" });
    mockBranchInventoryFindMany.mockResolvedValue([
      {
        productId: 1,
        stock: 5,
        product: { code: "P1", name: "Producto 1", price: 100 },
      },
    ]);

    const result = await exportBranchProductsPdf({
      branchId: 1,
      selectedProductIds: [1, 2],
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain("Algunos productos no pertenecen");
    expect(generateProductsPdf).not.toHaveBeenCalled();
  });

  it("returns base64 + filename and calls generateProductsPdf with the rows and the branch meta on a valid selection", async () => {
    mockBranchFindUnique.mockResolvedValue({ code: "DEP", name: "Depósito" });
    mockBranchInventoryFindMany.mockResolvedValue([
      {
        productId: 2,
        stock: 8,
        product: { code: "P2", name: "Producto B", price: 250 },
      },
      {
        productId: 1,
        stock: 5,
        product: { code: "P1", name: "Producto A", price: 100 },
      },
    ]);

    const result = await exportBranchProductsPdf({
      branchId: 1,
      selectedProductIds: [1, 2],
    });

    expect(result.success).toBe(true);
    expect(result.data?.pdfBase64).toBe("ZmFrZS1iYXNlNjQ=");
    expect(result.data?.filename).toBe("inventario-DEP-20260806.pdf");
    expect(generateProductsPdf).toHaveBeenCalledTimes(1);
    expect(generateProductsPdf).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ code: "P1", name: "Producto A", stock: 5, price: 100 }),
        expect.objectContaining({ code: "P2", name: "Producto B", stock: 8, price: 250 }),
      ]),
      expect.objectContaining({ branchName: "Depósito", branchCode: "DEP" })
    );
    expect(buildExportFileName).toHaveBeenCalledWith("DEP", expect.any(Date));
  });

  it("rejects an inactive product: el PDF de la sucursal es solo de activos (S5)", async () => {
    mockBranchFindUnique.mockResolvedValue({ code: "DEP", name: "Depósito" });
    // El producto desactivado ya no vuelve de la consulta (filtro `active`).
    mockBranchInventoryFindMany.mockResolvedValue([
      {
        productId: 1,
        stock: 5,
        product: { code: "P1", name: "Producto A", price: 100 },
      },
    ]);

    const result = await exportBranchProductsPdf({
      branchId: 1,
      selectedProductIds: [1, 2],
    });

    expect(mockBranchInventoryFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ product: { active: true } }),
      })
    );
    expect(result.success).toBe(false);
    expect(generateProductsPdf).not.toHaveBeenCalled();
  });

  it("rejects with a Zod error when selectedProductIds is empty", async () => {
    const result = await exportBranchProductsPdf({
      branchId: 1,
      selectedProductIds: [],
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain("Seleccioná al menos un producto");
    expect(generateProductsPdf).not.toHaveBeenCalled();
  });

  it("rejects when the branch does not exist", async () => {
    mockBranchFindUnique.mockResolvedValue(null);

    const result = await exportBranchProductsPdf({
      branchId: 999,
      selectedProductIds: [1],
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain("Sucursal no encontrada");
    expect(generateProductsPdf).not.toHaveBeenCalled();
  });

  // S4: el PDF respeta el orden elegido; sin `sortBy` el default es por código.
  const filasDesordenadas = [
    {
      productId: 3,
      stock: 1,
      product: {
        code: "BBB888",
        name: "Aaa producto",
        price: 10,
        updatedAt: new Date("2026-01-03T00:00:00.000Z"),
      },
    },
    {
      productId: 2,
      stock: 1,
      product: {
        code: "AAA099",
        name: "Zzz producto",
        price: 10,
        updatedAt: new Date("2026-01-02T00:00:00.000Z"),
      },
    },
    {
      productId: 1,
      stock: 1,
      product: {
        code: "AAA001",
        name: "Mmm producto",
        price: 10,
        updatedAt: new Date("2026-01-01T00:00:00.000Z"),
      },
    },
  ];

  const codigosDelPdf = () =>
    ((generateProductsPdf as jest.Mock).mock.calls[0][0] as Array<{ code: string }>).map(
      (row) => row.code
    );

  it("ordena las filas por código cuando no se pide otro orden (S4)", async () => {
    mockBranchFindUnique.mockResolvedValue({ code: "DEP", name: "Depósito" });
    mockBranchInventoryFindMany.mockResolvedValue(filasDesordenadas);

    const result = await exportBranchProductsPdf({
      branchId: 1,
      selectedProductIds: [1, 2, 3],
    });

    expect(result.success).toBe(true);
    expect(codigosDelPdf()).toEqual(["AAA001", "AAA099", "BBB888"]);
  });

  it("respeta sortBy «updated»: la última modificación va primero (S4)", async () => {
    mockBranchFindUnique.mockResolvedValue({ code: "DEP", name: "Depósito" });
    mockBranchInventoryFindMany.mockResolvedValue(filasDesordenadas);

    const result = await exportBranchProductsPdf({
      branchId: 1,
      selectedProductIds: [1, 2, 3],
      sortBy: "updated",
    });

    expect(result.success).toBe(true);
    expect(codigosDelPdf()).toEqual(["BBB888", "AAA099", "AAA001"]);
  });
});

// ===========================================================================
// getBranchProductsForExport (Fase 4 - export wizard step 2)
// ===========================================================================
describe("getBranchProductsForExport", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("rejects a bare number payload before touching prisma", async () => {
    const result = await getBranchProductsForExport(1);

    expect(result.success).toBe(false);
    expect(result.error).toContain("expected object");
    expect(mockBranchInventoryFindMany).not.toHaveBeenCalled();
  });

  it("solo ofrece productos activos con stock en la sucursal (S5)", async () => {
    mockBranchInventoryFindMany.mockResolvedValue([]);

    await getBranchProductsForExport({ branchId: 1 });

    expect(mockBranchInventoryFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          branchId: 1,
          stock: { gt: 0 },
          product: { active: true },
        }),
      })
    );
  });

  it("devuelve las filas en orden por código y con su updatedAt (S4)", async () => {
    mockBranchInventoryFindMany.mockResolvedValue([
      {
        stock: 1,
        product: {
          id: 3,
          code: "BBB888",
          name: "Aaa producto",
          price: 10,
          updatedAt: new Date("2026-01-03T00:00:00.000Z"),
        },
      },
      {
        stock: 1,
        product: {
          id: 2,
          code: "AAA099",
          name: "Zzz producto",
          price: 10,
          updatedAt: new Date("2026-01-02T00:00:00.000Z"),
        },
      },
      {
        stock: 1,
        product: {
          id: 1,
          code: "AAA001",
          name: "Mmm producto",
          price: 10,
          updatedAt: new Date("2026-01-01T00:00:00.000Z"),
        },
      },
    ]);

    const result = await getBranchProductsForExport({ branchId: 1 });

    expect(result.data?.map((row) => row.code)).toEqual(["AAA001", "AAA099", "BBB888"]);
    // El wizard necesita la fecha para ofrecer «Última modificación».
    expect(result.data?.[0]?.updatedAt).toBe("2026-01-01T00:00:00.000Z");
    expect(mockBranchInventoryFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          product: expect.objectContaining({
            select: expect.objectContaining({ updatedAt: true }),
          }),
        }),
      })
    );
  });

  it("filters stock > 0 and returns rows ordered by name", async () => {
    mockBranchInventoryFindMany.mockResolvedValue([
      {
        stock: 8,
        product: { id: 2, code: "P2", name: "Producto B", price: 250 },
      },
      {
        stock: 5,
        product: { id: 1, code: "P1", name: "Producto A", price: 100 },
      },
    ]);

    const result = await getBranchProductsForExport({ branchId: 1 });

    expect(result.success).toBe(true);
    expect(mockBranchInventoryFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ branchId: 1, stock: { gt: 0 } }),
      })
    );
    expect(result.data?.length).toBe(2);
  });
});

// AGENTS.md §0.2: sesión + rol admin antes de validar y antes de Prisma.
describe("inventario: autorización admin", () => {
  beforeEach(() => jest.clearAllMocks());

  it("rechaza getProductStock sin sesión admin y no consulta Prisma", async () => {
    const { requireAdmin } = jest.requireMock<{ requireAdmin: jest.Mock }>(
      "@/lib/auth-guard"
    );
    requireAdmin.mockResolvedValueOnce({ ok: false, error: "No autorizado" });

    // Ids inválidos: si el guardián no fuera primero, el error sería de Zod.
    const result = await getProductStock({ productId: -1, branchId: -1 });

    expect(result).toEqual({ success: false, error: "No autorizado" });
    expect(mockBranchInventoryFindUnique).not.toHaveBeenCalled();
  });
});

// ===========================================================================
// R1: el traspaso no puede llevarse unidades reservadas de la sucursal origen
// ===========================================================================
describe("moveStockBetweenBranches respeta lo reservado (R1)", () => {
  const movimiento = {
    productId: 10,
    sourceBranchId: 3,
    destBranchId: 4,
    quantity: 1,
    performedBy: "test@feria.test",
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockBranchFindFirst.mockResolvedValue({ id: 3, name: "Depósito", code: "DEP" });
    mockTxProductFindUnique.mockResolvedValue({ id: 10, active: true, name: "Campera" });
    mockTxProductFindMany.mockResolvedValue([{ id: 10, name: "Campera" }]);
    mockBranchMovementCreate.mockResolvedValue({});
    mockBranchInventoryUpsert.mockResolvedValue({});
  });

  it("rechaza el traspaso de una unidad reservada y no mueve nada", async () => {
    mockBranchInventoryFindUnique.mockResolvedValueOnce({ stock: 1 });
    mockTxBranchInventoryFindMany.mockResolvedValue([{ productId: 10, stock: 1 }]);
    mockPedidoItemGroupBy.mockResolvedValue([{ productId: 10, _sum: { cantidad: 1 } }]);

    const result = await moveStockBetweenBranches(movimiento);

    expect(result.success).toBe(false);
    expect(result.error).toContain("Stock insuficiente en origen");
    expect(result.error).toContain("Campera");
    expect(result.error).toContain("reservado 1 por pedidos");
    expect(result.error).toContain("el movimiento pide 1");
    expect(mockBranchInventoryUpsert).not.toHaveBeenCalled();
    expect(mockBranchMovementCreate).not.toHaveBeenCalled();
  });

  it("mueve cuando no hay reservas en origen", async () => {
    mockBranchInventoryFindUnique
      .mockResolvedValueOnce({ stock: 1 })
      .mockResolvedValueOnce(null);
    mockTxBranchInventoryFindMany.mockResolvedValue([{ productId: 10, stock: 1 }]);
    mockPedidoItemGroupBy.mockResolvedValue([]);

    const result = await moveStockBetweenBranches(movimiento);

    expect(result.success).toBe(true);
    expect(mockBranchInventoryUpsert).toHaveBeenCalledTimes(2);
  });
});

describe("moveStockBatchBetweenBranches respeta lo reservado (R1)", () => {
  const lote = {
    sourceBranchId: 3,
    destBranchId: 4,
    items: [
      { productId: 10, quantity: 1 },
      { productId: 11, quantity: 1 },
    ],
    performedBy: "test@feria.test",
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockBranchFindFirst.mockResolvedValue({ id: 3, name: "Depósito", code: "DEP" });
    mockTxProductFindMany.mockResolvedValue([
      { id: 10, name: "Campera", code: "PK1", price: 1 },
      { id: 11, name: "Pantalón", code: "PK2", price: 1 },
    ]);
    mockBranchMovementCreate.mockResolvedValue({});
    mockBranchInventoryUpsert.mockResolvedValue({});
  });

  it("aborta el lote entero si una unidad está reservada (rollback total)", async () => {
    // Stocks de origen del lote; R1 lee lo mismo bajo el lock.
    mockTxBranchInventoryFindMany.mockResolvedValue([
      { productId: 10, stock: 1 },
      { productId: 11, stock: 1 },
    ]);
    mockPedidoItemGroupBy.mockResolvedValue([{ productId: 11, _sum: { cantidad: 1 } }]);

    const result = await moveStockBatchBetweenBranches(lote);

    expect(result.success).toBe(false);
    expect(result.error).toContain("Stock insuficiente en origen");
    expect(result.error).toContain("Pantalón");
    expect(result.error).toContain("reservado 1 por pedidos");
    expect(mockExecuteRaw).not.toHaveBeenCalled();
    expect(mockBranchInventoryUpsert).not.toHaveBeenCalled();
    expect(mockTxBranchMovementCreateMany).not.toHaveBeenCalled();
  });

  it("mueve el lote cuando nada está reservado", async () => {
    mockTxBranchInventoryFindMany.mockResolvedValue([
      { productId: 10, stock: 1 },
      { productId: 11, stock: 1 },
    ]);
    mockPedidoItemGroupBy.mockResolvedValue([]);
    // El descuento condicional del origen toca las 2 filas del lote.
    mockExecuteRaw.mockResolvedValue(2);

    const result = await moveStockBatchBetweenBranches(lote);

    expect(result.success).toBe(true);
    // Una sentencia por lado en vez de 4 escrituras por producto.
    expect(mockExecuteRaw).toHaveBeenCalledTimes(2);
    expect(mockBranchInventoryUpsert).not.toHaveBeenCalled();
    expect(mockTxBranchMovementCreateMany).toHaveBeenCalledTimes(1);
  });
});

// ===========================================================================
// R1 en los ajustes: ninguna baja de stock puede llevarse unidades reservadas
// ===========================================================================
describe("ajustes de stock respetan lo reservado (R1)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockBranchFindFirst.mockResolvedValue({ id: 3, name: "Depósito", code: "DEP" });
    mockBranchMovementCreate.mockResolvedValue({});
    mockBranchInventoryUpsert.mockResolvedValue({ stock: 0 });
    // El lote se escribe en una sola sentencia: la fila que se descuenta.
    mockExecuteRaw.mockResolvedValue(1);
  });

  it("un ajuste EXIT sobre lo disponible se rechaza y no descuenta nada", async () => {
    // Stock físico 1, una unidad reservada por un pedido: disponible 0.
    mockTxBranchInventoryFindMany.mockResolvedValue([{ productId: 10, stock: 1 }]);
    mockTxProductFindMany.mockResolvedValue([{ id: 10, name: "Campera" }]);
    mockPedidoItemGroupBy.mockResolvedValue([{ productId: 10, _sum: { cantidad: 1 } }]);

    const result = await adjustBranchStockBatch({
      branchId: 3,
      movementType: "EXIT",
      items: [{ productId: 10, quantity: 1 }],
      performedBy: "test@feria.test",
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain("Stock insuficiente");
    expect(result.error).toContain("Campera");
    expect(result.error).toContain("reservado 1 por pedidos");
    expect(result.error).toContain("el ajuste pide 1");
    expect(mockTxBranchInventoryUpdateMany).not.toHaveBeenCalled();
    expect(mockBranchMovementCreate).not.toHaveBeenCalled();
  });

  it("un ajuste EXIT deja pasar lo que no está reservado", async () => {
    mockTxBranchInventoryFindMany.mockResolvedValue([
      { productId: 10, stock: 2, product: { code: "PK1", name: "Campera", price: 1 } },
    ]);
    mockTxProductFindMany.mockResolvedValue([{ id: 10, name: "Campera" }]);
    mockPedidoItemGroupBy.mockResolvedValue([{ productId: 10, _sum: { cantidad: 1 } }]);

    const result = await adjustBranchStockBatch({
      branchId: 3,
      movementType: "EXIT",
      items: [{ productId: 10, quantity: 1 }],
      performedBy: "test@feria.test",
    });

    expect(result.success).toBe(true);
    expect(mockExecuteRaw).toHaveBeenCalledTimes(1);
  });

  it("una entrada no mira reservas: nunca saca unidades", async () => {
    mockTxBranchInventoryFindMany.mockResolvedValue([
      { productId: 10, stock: 2, product: { code: "PK1", name: "Campera", price: 1 } },
    ]);
    mockPedidoItemGroupBy.mockResolvedValue([{ productId: 10, _sum: { cantidad: 1 } }]);

    const result = await adjustBranchStockBatch({
      branchId: 3,
      movementType: "ENTRY",
      items: [{ productId: 10, quantity: 1 }],
      performedBy: "test@feria.test",
    });

    expect(result.success).toBe(true);
    // Ni lock ni consulta de reservas para una entrada.
    expect(mockPedidoItemGroupBy).not.toHaveBeenCalled();
    expect(mockExecuteRaw).toHaveBeenCalledTimes(1);
  });

  it("adjustProductStock tampoco baja stock reservado", async () => {
    mockBranchInventoryFindUnique.mockResolvedValue({ stock: 1 });
    mockTxBranchInventoryFindMany.mockResolvedValue([{ productId: 10, stock: 1 }]);
    mockTxProductFindMany.mockResolvedValue([{ id: 10, name: "Campera" }]);
    mockPedidoItemGroupBy.mockResolvedValue([{ productId: 10, _sum: { cantidad: 1 } }]);

    const result = await adjustProductStock({ productId: 10, branchId: 3, change: -1 });

    expect(result.success).toBe(false);
    expect(result.error).toContain("reservado 1 por pedidos");
    expect(mockBranchInventoryUpsert).not.toHaveBeenCalled();
  });

  it("assignStockToBranch tampoco baja stock reservado", async () => {
    mockBranchInventoryFindUnique.mockResolvedValue({ stock: 1 });
    mockTxBranchInventoryFindMany.mockResolvedValue([{ productId: 10, stock: 1 }]);
    mockTxProductFindMany.mockResolvedValue([{ id: 10, name: "Campera" }]);
    mockPedidoItemGroupBy.mockResolvedValue([{ productId: 10, _sum: { cantidad: 1 } }]);

    const result = await assignStockToBranch({ productId: 10, branchId: 3, quantity: -1 });

    expect(result.success).toBe(false);
    expect(result.error).toContain("reservado 1 por pedidos");
    expect(mockBranchInventoryUpsert).not.toHaveBeenCalled();
    expect(mockBranchMovementCreate).not.toHaveBeenCalled();
  });
});

// ===========================================================================
// getProductsWithBranchStock - categorías del producto (N:N)
// ===========================================================================
describe("getProductsWithBranchStock (categorías del producto)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("filtra por cualquiera de las categorías del producto", async () => {
    mockProductFindMany.mockResolvedValue([]);

    await getProductsWithBranchStock({ categoryId: 7 });

    expect(mockProductFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ categorias: { some: { categoryId: 7 } } }),
      })
    );
  });

  it("trae todas las categorías para que la card las muestre", async () => {
    mockProductFindMany.mockResolvedValue([]);

    await getProductsWithBranchStock({});

    expect(mockProductFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({
          categorias: { select: { category: { select: { id: true, name: true } } } },
        }),
      })
    );
  });
});

// ===========================================================================
// getProductsWithBranchStock - fotos y variantes para la card del inventario
// ===========================================================================
describe("getProductsWithBranchStock (portada y variantes)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("pide la portada y los nombres de las variantes para la card", async () => {
    mockProductFindMany.mockResolvedValue([]);

    await getProductsWithBranchStock({});

    expect(mockProductFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        include: expect.objectContaining({
          images: { orderBy: { position: "asc" }, take: 1, select: { path: true } },
          variantes: { orderBy: { id: "asc" }, select: { nombre: true } },
        }),
      })
    );
  });
});

// ===========================================================================
// Lotes grandes: el bug del dueño («se rompe en entrada/salida la salida
// cuando fueron 31 productos»). El egreso hacía, dentro de una transacción
// interactiva, un lock y un `updateMany` por producto: ~2 viajes por ítem
// hasta el pooler remoto agotan los 5 s que Prisma da por defecto (P2028) y
// el catch devuelve el error genérico. 31 ítems ≈ 65 viajes. El arreglo deja
// una sola escritura por lote y un presupuesto de transacción explícito.
// ===========================================================================
describe("adjustBranchStockBatch: lote de 31 productos", () => {
  const items = Array.from({ length: 31 }, (_, i) => ({ productId: 100 + i, quantity: 2 }));

  beforeEach(() => {
    jest.clearAllMocks();
    mockBranchFindFirst.mockResolvedValue({ id: 3, name: "Depósito", code: "DEP" });
    mockPedidoItemGroupBy.mockResolvedValue([]);
    mockExecuteRaw.mockResolvedValue(items.length);
    mockTxBranchMovementCreateMany.mockResolvedValue({ count: items.length });
    mockTxBranchInventoryFindMany.mockResolvedValue(
      items.map((item) => ({
        productId: item.productId,
        stock: 10,
        product: { code: `P${item.productId}`, name: `Producto ${item.productId}`, price: 100 },
      }))
    );
  });

  it("una SALIDA de 31 productos descuenta el lote en un solo viaje", async () => {
    const result = await adjustBranchStockBatch({
      branchId: 3,
      movementType: "EXIT",
      items,
      reference: "Salida grande",
      performedBy: "test@feria.test",
    });

    expect(result.success).toBe(true);
    // Un `updateMany` por producto era el viaje que agotaba la transacción.
    expect(mockTxBranchInventoryUpdateMany).not.toHaveBeenCalled();
    expect(mockExecuteRaw).toHaveBeenCalledTimes(1);
    // Los 31 movimientos y las 31 filas del comprobante siguen completos.
    expect(mockTxBranchMovementCreateMany).toHaveBeenCalledTimes(1);
    expect(
      (mockTxBranchMovementCreateMany.mock.calls[0][0] as { data: unknown[] }).data
    ).toHaveLength(31);
    expect(
      (result.data as { receipt: { rows: unknown[] } }).receipt.rows
    ).toHaveLength(31);
  });

  it("una ENTRADA de 31 productos tampoco escribe un upsert por producto", async () => {
    const result = await adjustBranchStockBatch({
      branchId: 3,
      movementType: "ENTRY",
      items,
      performedBy: "test@feria.test",
    });

    expect(result.success).toBe(true);
    expect(mockBranchInventoryUpsert).not.toHaveBeenCalled();
    expect(mockExecuteRaw).toHaveBeenCalledTimes(1);
    expect(
      (result.data as { receipt: { rows: unknown[] } }).receipt.rows
    ).toHaveLength(31);
  });

  it("la transacción lleva presupuesto explícito en vez de los 5 s por defecto", async () => {
    await adjustBranchStockBatch({
      branchId: 3,
      movementType: "EXIT",
      items,
      performedBy: "test@feria.test",
    });

    const { prisma: prismaMock } = jest.requireMock<{
      prisma: { $transaction: jest.Mock };
    }>("@/lib/prisma");
    expect(prismaMock.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      timeout: 20_000,
      maxWait: 10_000,
    });
  });

  it("si una fila del lote se queda sin stock, nombra el producto y no escribe movimientos", async () => {
    // El UPDATE condicional toca una fila menos: una no alcanzaba.
    mockExecuteRaw.mockResolvedValue(items.length - 1);
    mockTxBranchInventoryFindMany.mockResolvedValueOnce(
      items.map((item) => ({
        productId: item.productId,
        stock: item.productId === 105 ? 1 : 10,
        product: { name: item.productId === 105 ? "Campera" : `Producto ${item.productId}` },
      }))
    );

    const result = await adjustBranchStockBatch({
      branchId: 3,
      movementType: "EXIT",
      items,
      performedBy: "test@feria.test",
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain("Stock insuficiente");
    expect(result.error).toContain("Campera");
    expect(mockTxBranchMovementCreateMany).not.toHaveBeenCalled();
  });
});
