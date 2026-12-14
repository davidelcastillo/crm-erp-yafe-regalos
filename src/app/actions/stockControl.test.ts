/**
 * Control de stock por sucursal (S1, S2, S6, S7, S9, S11).
 *
 * El control es un evento manual por sucursal: se abre un borrador con el stock
 * del sistema, se cargan los conteos físicos y al cerrar SOLO las diferencias
 * aceptadas mueven stock (`ADJUSTMENT`). Las pendientes quedan registradas y no
 * tocan nada: ajustar es siempre una decisión explícita.
 */
import {
  startStockControl,
  getStockControl,
  saveStockControlCounts,
  closeStockControl,
  getLastClosedStockControl,
  getClosedStockControls,
} from "@/app/actions/stockControl";

// ---------------------------------------------------------------------------
// Prisma mock factory (mismo patrón que inventory.test.ts)
// ---------------------------------------------------------------------------
const mockBranchFindUnique = jest.fn();
const mockBranchInventoryFindMany = jest.fn();
// Ajustes del cierre bajo reserva derivada (R1): lo reservado se lee bajo el lock
// de la fila de stock, dentro de la transacción.
const mockTxBranchInventoryFindMany: jest.Mock = jest.fn(async () => []);
const mockTxProductFindMany: jest.Mock = jest.fn(async () => []);
const mockPedidoItemGroupBy: jest.Mock = jest.fn(async () => []);
const mockExecuteRawUnsafe: jest.Mock = jest.fn(async () => undefined);
// Ajuste de stock del cierre en una sola sentencia (SQL crudo, tagged template).
const mockTxExecuteRaw = jest.fn<Promise<number>, unknown[]>(async () => 1);
const mockBranchMovementCreateMany: jest.Mock = jest.fn(async () => ({ count: 0 }));
const mockBranchInventoryUpsert = jest.fn();
const mockBranchMovementCreate = jest.fn();
const mockStockControlFindFirst = jest.fn();
const mockStockControlFindMany = jest.fn();
const mockStockControlFindUnique = jest.fn();
const mockStockControlCreate = jest.fn();
const mockStockControlUpdateMany = jest.fn();
const mockStockControlUpdate = jest.fn();
const mockStockControlItemUpdateMany = jest.fn();
const mockTransaction = jest.fn(
  async (arg: unknown, opciones?: unknown) => {
    if (typeof arg !== "function") return Promise.all(arg as unknown[]);
    void opciones;
    const callback = arg as (tx: unknown) => Promise<unknown>;
    const tx = {
      branchInventory: { upsert: (...args: unknown[]) => mockBranchInventoryUpsert(...args), findMany: (...args: unknown[]) => mockTxBranchInventoryFindMany(...args) },
      product: { findMany: (...args: unknown[]) => mockTxProductFindMany(...args) },
      pedidoItem: { groupBy: (...args: unknown[]) => mockPedidoItemGroupBy(...args) },
      // Stock por combinación: sin talles, la prenda no tiene combinaciones.
      prendaTalle: {
        findMany: jest.fn(async () => []),
        updateMany: jest.fn(async () => ({ count: 1 })),
        findUnique: jest.fn(async () => null),
      },
      $executeRawUnsafe: (...args: unknown[]) => mockExecuteRawUnsafe(...args),
      $executeRaw: (...args: unknown[]) => mockTxExecuteRaw(...args),
      branchMovement: {
        create: (...args: unknown[]) => mockBranchMovementCreate(...args),
        createMany: (...args: unknown[]) => mockBranchMovementCreateMany(...args),
      },
      stockControl: {
        updateMany: (...args: unknown[]) => mockStockControlUpdateMany(...args),
        update: (...args: unknown[]) => mockStockControlUpdate(...args),
      },
      stockControlItem: {
        updateMany: (...args: unknown[]) => mockStockControlItemUpdateMany(...args),
      },
    };
    return callback(tx);
  }
);

jest.mock("@/lib/prisma", () => ({
  prisma: {
    branch: {
      findUnique: (...args: unknown[]) => mockBranchFindUnique(...args),
    },
    branchInventory: {
      findMany: (...args: unknown[]) => mockBranchInventoryFindMany(...args),
      upsert: (...args: unknown[]) => mockBranchInventoryUpsert(...args),
    },
    branchMovement: {
      create: (...args: unknown[]) => mockBranchMovementCreate(...args),
    },
    stockControl: {
      findFirst: (...args: unknown[]) => mockStockControlFindFirst(...args),
      findMany: (...args: unknown[]) => mockStockControlFindMany(...args),
      findUnique: (...args: unknown[]) => mockStockControlFindUnique(...args),
      create: (...args: unknown[]) => mockStockControlCreate(...args),
      update: (...args: unknown[]) => mockStockControlUpdate(...args),
    },
    stockControlItem: {
      updateMany: (...args: unknown[]) => mockStockControlItemUpdateMany(...args),
    },
    $transaction: (...args: unknown[]) =>
      (mockTransaction as (...a: unknown[]) => unknown)(...args),
  },
}));

const STARTED_AT = new Date("2026-10-21T10:00:00.000Z");

beforeEach(() => {
  jest.clearAllMocks();
  mockBranchInventoryUpsert.mockResolvedValue({ stock: 0 });
  mockBranchMovementCreate.mockResolvedValue({ id: 1 });
  mockStockControlUpdateMany.mockResolvedValue({ count: 1 });
  mockStockControlItemUpdateMany.mockResolvedValue({ count: 1 });
  mockBranchMovementCreateMany.mockResolvedValue({ count: 1 });
});

// ===========================================================================
// startStockControl
// ===========================================================================
describe("startStockControl", () => {
  it("crea el borrador con un ítem por producto activo con fila en la sucursal", async () => {
    mockBranchFindUnique.mockResolvedValue({ id: 1 });
    mockStockControlFindFirst.mockResolvedValue(null);
    mockBranchInventoryFindMany.mockResolvedValue([
      { productId: 10, stock: 5 },
      { productId: 11, stock: 0 },
    ]);
    mockStockControlCreate.mockResolvedValue({
      id: 99,
      branchId: 1,
      status: "DRAFT",
      startedAt: STARTED_AT,
    });

    const result = await startStockControl({ branchId: 1 });

    expect(result).toEqual({
      success: true,
      data: {
        controlId: 99,
        branchId: 1,
        status: "DRAFT",
        startedAt: "2026-10-21T10:00:00.000Z",
        reused: false,
      },
    });
    // Solo productos activos, y el stock del sistema es el stock actual.
    expect(mockBranchInventoryFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { branchId: 1, product: { active: true } },
      })
    );
    expect(mockStockControlCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          branchId: 1,
          items: {
            create: [
              { productId: 10, systemStock: 5, countedStock: 5, decision: "PENDING" },
              { productId: 11, systemStock: 0, countedStock: 0, decision: "PENDING" },
            ],
          },
        }),
      })
    );
  });

  it("reutiliza el borrador existente de la sucursal en vez de crear otro", async () => {
    mockBranchFindUnique.mockResolvedValue({ id: 1 });
    mockStockControlFindFirst.mockResolvedValue({
      id: 42,
      branchId: 1,
      status: "DRAFT",
      startedAt: STARTED_AT,
    });

    const result = await startStockControl({ branchId: 1 });

    expect(result).toEqual({
      success: true,
      data: {
        controlId: 42,
        branchId: 1,
        status: "DRAFT",
        startedAt: "2026-10-21T10:00:00.000Z",
        reused: true,
      },
    });
    expect(mockStockControlCreate).not.toHaveBeenCalled();
    expect(mockBranchInventoryFindMany).not.toHaveBeenCalled();
  });

  it("rechaza una sucursal inexistente sin crear nada", async () => {
    mockBranchFindUnique.mockResolvedValue(null);

    const result = await startStockControl({ branchId: 404 });

    expect(result).toEqual({ success: false, error: "Sucursal no encontrada" });
    expect(mockStockControlCreate).not.toHaveBeenCalled();
  });

  it("rechaza sin sesión admin y no toca Prisma (S7)", async () => {
    const { requireAdmin } = jest.requireMock<{ requireAdmin: jest.Mock }>(
      "@/lib/auth-guard"
    );
    requireAdmin.mockResolvedValueOnce({ ok: false, error: "No autorizado" });

    const result = await startStockControl({ branchId: 1 });

    expect(result).toEqual({ success: false, error: "No autorizado" });
    expect(mockBranchFindUnique).not.toHaveBeenCalled();
  });
});

// ===========================================================================
// getStockControl
// ===========================================================================
describe("getStockControl", () => {
  it("devuelve el control con la sucursal y los ítems ordenados por código", async () => {
    mockStockControlFindUnique.mockResolvedValue({
      id: 7,
      branchId: 2,
      status: "DRAFT",
      startedAt: STARTED_AT,
      closedAt: null,
      closedBy: null,
      reason: null,
      branch: { name: "Centro", code: "CEN" },
      items: [
        {
          productId: 12,
          systemStock: 3,
          countedStock: 1,
          decision: "PENDING",
          product: {
            code: "AAA002",
            name: "Fideos",
            price: "10.5",
            updatedAt: new Date("2026-03-02T00:00:00.000Z"),
          },
        },
        {
          productId: 11,
          systemStock: 4,
          countedStock: 4,
          decision: "ACCEPTED",
          product: {
            code: "AAA001",
            name: "Arroz",
            price: "7",
            updatedAt: new Date("2026-03-01T00:00:00.000Z"),
          },
        },
      ],
    });

    const result = await getStockControl({ controlId: 7 });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data).toEqual({
      id: 7,
      branchId: 2,
      branchName: "Centro",
      branchCode: "CEN",
      status: "DRAFT",
      startedAt: "2026-10-21T10:00:00.000Z",
      closedAt: null,
      closedBy: null,
      reason: null,
      items: [
        {
          productId: 11,
          code: "AAA001",
          name: "Arroz",
          price: 7,
          systemStock: 4,
          countedStock: 4,
          decision: "ACCEPTED",
          // La lista también se puede ordenar por última modificación.
          updatedAt: "2026-03-01T00:00:00.000Z",
        },
        {
          productId: 12,
          code: "AAA002",
          name: "Fideos",
          price: 10.5,
          systemStock: 3,
          countedStock: 1,
          decision: "PENDING",
          updatedAt: "2026-03-02T00:00:00.000Z",
        },
      ],
    });
  });

  it("devuelve error si el control no existe", async () => {
    mockStockControlFindUnique.mockResolvedValue(null);

    const result = await getStockControl({ controlId: 404 });

    expect(result).toEqual({ success: false, error: "Control no encontrado" });
  });
});

// ===========================================================================
// saveStockControlCounts
// ===========================================================================
describe("saveStockControlCounts", () => {
  it("guarda los conteos y las decisiones de un borrador", async () => {
    mockStockControlFindUnique.mockResolvedValue({ id: 7, status: "DRAFT" });

    const result = await saveStockControlCounts({
      controlId: 7,
      items: [
        { productId: 11, countedStock: 3, decision: "ACCEPTED" },
        { productId: 12, countedStock: 1, decision: "PENDING" },
      ],
    });

    expect(result).toEqual({ success: true, data: { saved: 2 } });
    expect(mockStockControlItemUpdateMany).toHaveBeenCalledWith({
      where: { controlId: 7, productId: 11 },
      data: { countedStock: 3, decision: "ACCEPTED" },
    });
    expect(mockStockControlItemUpdateMany).toHaveBeenCalledWith({
      where: { controlId: 7, productId: 12 },
      data: { countedStock: 1, decision: "PENDING" },
    });
  });

  it("guarda un control grande en una sola transacción en lote, no una consulta por ítem", async () => {
    mockStockControlFindUnique.mockResolvedValue({ id: 7, status: "DRAFT" });

    // Un control real de producción tiene cientos de productos. Si cada ítem es
    // un viaje a la base dentro de una transacción interactiva, la red suma
    // minutos y Prisma la corta a los 5 s (P2028): el guardado falla entero.
    const items = Array.from({ length: 136 }, (_, index) => ({
      productId: 1000 + index,
      countedStock: index,
      decision: "PENDING" as const,
    }));

    const result = await saveStockControlCounts({ controlId: 7, items });

    expect(result).toEqual({ success: true, data: { saved: 136 } });
    expect(mockTransaction).toHaveBeenCalledTimes(1);
    expect(Array.isArray(mockTransaction.mock.calls[0][0])).toBe(true);
    expect(mockTransaction.mock.calls[0][0]).toHaveLength(136);
    expect(mockStockControlItemUpdateMany).toHaveBeenCalledTimes(136);
  });

  it("guarda el motivo del ajuste junto con el borrador (S10)", async () => {
    mockStockControlFindUnique.mockResolvedValue({ id: 7, status: "DRAFT" });

    const result = await saveStockControlCounts({
      controlId: 7,
      reason: "cierre quincenal",
      items: [{ productId: 11, countedStock: 3, decision: "PENDING" }],
    });

    expect(result).toEqual({ success: true, data: { saved: 1 } });
    expect(mockStockControlUpdate).toHaveBeenCalledWith({
      where: { id: 7 },
      data: { reason: "cierre quincenal" },
    });
  });

  it("sin motivo no escribe nada en el control", async () => {
    mockStockControlFindUnique.mockResolvedValue({ id: 7, status: "DRAFT" });

    await saveStockControlCounts({
      controlId: 7,
      items: [{ productId: 11, countedStock: 3, decision: "PENDING" }],
    });

    expect(mockStockControlUpdate).not.toHaveBeenCalled();
  });

  it("rechaza guardar en un control ya cerrado sin escribir nada", async () => {
    mockStockControlFindUnique.mockResolvedValue({ id: 7, status: "CLOSED" });

    const result = await saveStockControlCounts({
      controlId: 7,
      items: [{ productId: 11, countedStock: 3, decision: "ACCEPTED" }],
    });

    expect(result).toEqual({ success: false, error: "El control ya está cerrado" });
    expect(mockStockControlItemUpdateMany).not.toHaveBeenCalled();
  });

  it("rechaza un conteo negativo o no entero (Zod, mensaje en español)", async () => {
    mockStockControlFindUnique.mockResolvedValue({ id: 7, status: "DRAFT" });

    const result = await saveStockControlCounts({
      controlId: 7,
      items: [{ productId: 11, countedStock: -1, decision: "PENDING" }],
    });

    expect(result.success).toBe(false);
    expect(result.success === false && result.error).toContain("negativ");
    expect(mockStockControlItemUpdateMany).not.toHaveBeenCalled();
  });
});

// ===========================================================================
// closeStockControl
// ===========================================================================
const controlConDiferencias = () => ({
  id: 7,
  branchId: 2,
  status: "DRAFT",
  reason: null,
  branch: { name: "Centro", code: "CEN" },
  items: [
    {
      productId: 11,
      systemStock: 10,
      countedStock: 7,
      decision: "ACCEPTED",
      product: { code: "AAA001", name: "Arroz" },
    },
    {
      productId: 12,
      systemStock: 5,
      countedStock: 5,
      decision: "ACCEPTED",
      product: { code: "AAA002", name: "Fideos" },
    },
    {
      productId: 13,
      systemStock: 4,
      countedStock: 2,
      decision: "PENDING",
      product: { code: "AAA003", name: "Azúcar" },
    },
  ],
});

describe("closeStockControl", () => {
  // Cada test declara sus reservas: el cierre consulta la reserva derivada solo
  // cuando una diferencia aceptada baja el stock (R1).
  beforeEach(() => {
    mockPedidoItemGroupBy.mockResolvedValue([]);
    mockTxBranchInventoryFindMany.mockResolvedValue([]);
    mockTxProductFindMany.mockResolvedValue([]);
  });

  // El ajuste de stock es una sola sentencia; el lock de R1 va por otro camino.
  const escriturasDeStock = () =>
    mockTxExecuteRaw.mock.calls.filter(([strings]) =>
      String(strings).includes('INSERT INTO "BranchInventory"')
    );

  it("exige motivo cuando hay diferencias aceptadas y no toca Prisma", async () => {
    mockStockControlFindUnique.mockResolvedValue(controlConDiferencias());

    const result = await closeStockControl({ controlId: 7, reason: "   " });

    expect(result).toEqual({
      success: false,
      error: "El motivo del ajuste es obligatorio",
    });
    expect(mockTransaction).not.toHaveBeenCalled();
    expect(mockBranchInventoryUpsert).not.toHaveBeenCalled();
    expect(mockBranchMovementCreate).not.toHaveBeenCalled();
    expect(mockStockControlUpdateMany).not.toHaveBeenCalled();
  });

  it("ajusta solo lo aceptado y deja el control cerrado con su actor", async () => {
    mockStockControlFindUnique.mockResolvedValue(controlConDiferencias());

    const result = await closeStockControl({
      controlId: 7,
      reason: "Rotura en depósito",
    });

    expect(result.success).toBe(true);
    // Stock absoluto (no incremento): un solo INSERT ... ON CONFLICT por lote con lo contado.
    expect(escriturasDeStock()).toHaveLength(1);
    const [strings, ...valores] = escriturasDeStock()[0];
    expect(String(strings)).toContain('ON CONFLICT');
    // El lote va en un único `Prisma.join`: un único valor, con (sucursal, producto, contado).
    expect(valores).toHaveLength(1);
    expect((valores[0] as { values: unknown[] }).values).toEqual([2, 11, 7]);
    // Pendientes y diferencia 0 no generan movimiento; el aceptado genera un ADJUSTMENT firmado.
    expect(mockBranchMovementCreate).not.toHaveBeenCalled();
    expect(mockBranchMovementCreateMany).toHaveBeenCalledTimes(1);
    expect(mockBranchMovementCreateMany).toHaveBeenCalledWith({
      data: [
        {
          productId: 11,
          branchId: 2,
          movementType: "ADJUSTMENT",
          quantity: -3,
          reference: "CONTROL-7",
          performedBy: "test@feria.test",
        },
      ],
    });
    // El cierre se reclama con una guarda: solo cierra si sigue en DRAFT.
    expect(mockStockControlUpdateMany).toHaveBeenCalledWith({
      where: { id: 7, status: "DRAFT" },
      data: {
        status: "CLOSED",
        closedAt: expect.any(Date),
        closedBy: "test@feria.test",
        reason: "Rotura en depósito",
      },
    });
  });

  it("no ajusta una baja que se llevaría unidades reservadas (R1)", async () => {
    mockStockControlFindUnique.mockResolvedValue(controlConDiferencias());
    // Arroz: 10 en el sistema, 7 contados y 9 reservados por pedidos. Bajar a 7
    // dejaría el pedido sin su unidad, así que el cierre entero se cae.
    mockTxBranchInventoryFindMany.mockResolvedValue([{ productId: 11, stock: 10 }]);
    mockTxProductFindMany.mockResolvedValue([{ id: 11, name: "Arroz" }]);
    mockPedidoItemGroupBy.mockResolvedValue([{ productId: 11, _sum: { cantidad: 9 } }]);

    const result = await closeStockControl({
      controlId: 7,
      reason: "Rotura en depósito",
    });

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error).toContain("reservado 9 por pedidos");
    expect(result.error).toContain("el ajuste pide 3");
    expect(escriturasDeStock()).toHaveLength(0);
    expect(mockBranchMovementCreateMany).not.toHaveBeenCalled();
    expect(mockStockControlUpdateMany).not.toHaveBeenCalled();
  });

  it("un sobrante aceptado no mira reservas", async () => {
    mockStockControlFindUnique.mockResolvedValue({
      id: 8,
      branchId: 2,
      status: "DRAFT",
      reason: null,
      branch: { name: "Centro", code: "CEN" },
      items: [
        {
          productId: 11,
          systemStock: 2,
          countedStock: 6,
          decision: "ACCEPTED",
          product: { code: "AAA001", name: "Arroz" },
        },
      ],
    });

    const result = await closeStockControl({ controlId: 8, reason: "Apareció mercadería" });

    expect(result.success).toBe(true);
    // Ajustar hacia arriba no puede sacarle la unidad a ningún pedido.
    expect(mockPedidoItemGroupBy).not.toHaveBeenCalled();
    expect(escriturasDeStock()).toHaveLength(1);
  });

  it("una baja aceptada entra si el stock alcanza para los pedidos (R1)", async () => {
    mockStockControlFindUnique.mockResolvedValue(controlConDiferencias());
    // Arroz: 10 en el sistema, 7 contados y 2 reservados. Bajar a 7 deja 7 ≥ 2.
    mockTxBranchInventoryFindMany.mockResolvedValue([{ productId: 11, stock: 10 }]);
    mockTxProductFindMany.mockResolvedValue([{ id: 11, name: "Arroz" }]);
    mockPedidoItemGroupBy.mockResolvedValue([{ productId: 11, _sum: { cantidad: 2 } }]);

    const result = await closeStockControl({ controlId: 7, reason: "Rotura en depósito" });

    expect(result.success).toBe(true);
    // Solo el ítem aceptado que baja se consulta; la pendiente y la diferencia 0 no.
    expect(mockPedidoItemGroupBy).toHaveBeenCalledTimes(1);
    expect(escriturasDeStock()).toHaveLength(1);
  });

  it("no ajusta nada si otro proceso cerró el control primero", async () => {
    mockStockControlFindUnique.mockResolvedValue(controlConDiferencias());
    // La guarda no encuentra el control en DRAFT: otro cierre ya lo tomó.
    mockStockControlUpdateMany.mockResolvedValue({ count: 0 });

    const result = await closeStockControl({ controlId: 7, reason: "Rotura en depósito" });

    expect(result).toEqual({ success: false, error: "El control ya está cerrado" });
    expect(escriturasDeStock()).toHaveLength(0);
    expect(mockBranchMovementCreateMany).not.toHaveBeenCalled();
  });

  it("registra un sobrante aceptado con la diferencia positiva", async () => {
    mockStockControlFindUnique.mockResolvedValue({
      id: 8,
      branchId: 2,
      status: "DRAFT",
      reason: null,
      branch: { name: "Centro", code: "CEN" },
      items: [
        {
          productId: 11,
          systemStock: 2,
          countedStock: 6,
          decision: "ACCEPTED",
          product: { code: "AAA001", name: "Arroz" },
        },
      ],
    });

    await closeStockControl({ controlId: 8, reason: "Apareció mercadería" });

    expect(mockBranchMovementCreateMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ quantity: 4, reference: "CONTROL-8" })],
    });
  });

  it("devuelve un comprobante con solo las diferencias, ordenado por código", async () => {
    mockStockControlFindUnique.mockResolvedValue(controlConDiferencias());

    const result = await closeStockControl({
      controlId: 7,
      reason: "Rotura en depósito",
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    const receipt = result.data.receipt;
    expect(receipt).toEqual({
      controlId: 7,
      branchId: 2,
      branchName: "Centro",
      branchCode: "CEN",
      closedAt: expect.any(String),
      reason: "Rotura en depósito",
      adjustedCount: 1,
      pendingCount: 1,
      items: [
        {
          code: "AAA001",
          name: "Arroz",
          systemStock: 10,
          countedStock: 7,
          difference: -3,
          decision: "ACCEPTED",
        },
        {
          code: "AAA003",
          name: "Azúcar",
          systemStock: 4,
          countedStock: 2,
          difference: -2,
          decision: "PENDING",
        },
      ],
    });
  });

  it("rechaza cerrar un control ya cerrado", async () => {
    mockStockControlFindUnique.mockResolvedValue({
      ...controlConDiferencias(),
      status: "CLOSED",
    });

    const result = await closeStockControl({ controlId: 7, reason: "Otra vez" });

    expect(result).toEqual({ success: false, error: "El control ya está cerrado" });
    expect(mockTransaction).not.toHaveBeenCalled();
  });
});

// ===========================================================================
// getLastClosedStockControl
// ===========================================================================
describe("getLastClosedStockControl", () => {
  it("devuelve el último control cerrado de la sucursal", async () => {
    mockStockControlFindFirst.mockResolvedValue({
      id: 5,
      closedAt: STARTED_AT,
      closedBy: "admin@feria.test",
    });

    const result = await getLastClosedStockControl({ branchId: 2 });

    expect(result).toEqual({
      success: true,
      data: { id: 5, closedAt: "2026-10-21T10:00:00.000Z", closedBy: "admin@feria.test" },
    });
    expect(mockStockControlFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { branchId: 2, status: "CLOSED" },
        orderBy: { closedAt: "desc" },
      })
    );
  });

  it("devuelve null si la sucursal nunca tuvo un control cerrado", async () => {
    mockStockControlFindFirst.mockResolvedValue(null);

    const result = await getLastClosedStockControl({ branchId: 2 });

    expect(result).toEqual({ success: true, data: null });
  });
});

// ===========================================================================
// getClosedStockControls
// ===========================================================================
describe("getClosedStockControls", () => {
  it("devuelve los controles cerrados de todo el negocio, del más nuevo al más viejo", async () => {
    mockStockControlFindMany.mockResolvedValue([
      {
        id: 7,
        branchId: 2,
        closedAt: new Date("2026-02-20T12:00:00.000Z"),
        closedBy: "duenia@feria.test",
        branch: { name: "Depósito" },
      },
      {
        id: 4,
        branchId: 1,
        closedAt: new Date("2026-01-11T12:00:00.000Z"),
        closedBy: "qa@feria.test",
        branch: { name: "Centro" },
      },
    ]);

    const result = await getClosedStockControls({});

    expect(result).toEqual({
      success: true,
      data: [
        {
          id: 7,
          branchId: 2,
          branchName: "Depósito",
          closedAt: "2026-02-20T12:00:00.000Z",
          closedBy: "duenia@feria.test",
        },
        {
          id: 4,
          branchId: 1,
          branchName: "Centro",
          closedAt: "2026-01-11T12:00:00.000Z",
          closedBy: "qa@feria.test",
        },
      ],
    });
    // Solo cierres y siempre por fecha de cierre descendente.
    expect(mockStockControlFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: "CLOSED" },
        orderBy: { closedAt: "desc" },
      })
    );
  });

  it("con sucursal devuelve todos sus cierres, no solo el último", async () => {
    mockStockControlFindMany.mockResolvedValue([
      {
        id: 9,
        branchId: 1,
        closedAt: new Date("2026-03-01T12:00:00.000Z"),
        closedBy: "qa@feria.test",
        branch: { name: "Centro" },
      },
      {
        id: 4,
        branchId: 1,
        closedAt: new Date("2026-01-11T12:00:00.000Z"),
        closedBy: "qa@feria.test",
        branch: { name: "Centro" },
      },
    ]);

    const result = await getClosedStockControls({ branchId: 1 });

    expect(mockStockControlFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: "CLOSED", branchId: 1 },
        orderBy: { closedAt: "desc" },
      })
    );
    expect(result.success && result.data.map((control) => control.id)).toEqual([9, 4]);
  });

  it("sin controles cerrados devuelve una lista vacía, no un error", async () => {
    mockStockControlFindMany.mockResolvedValue([]);

    const result = await getClosedStockControls({});

    expect(result).toEqual({ success: true, data: [] });
  });

  it("rechaza una sucursal inválida sin consultar la base", async () => {
    const result = await getClosedStockControls({ branchId: 0 });

    expect(result).toEqual({ success: false, error: "Sucursal inválida" });
    expect(mockStockControlFindMany).not.toHaveBeenCalled();
  });
});
