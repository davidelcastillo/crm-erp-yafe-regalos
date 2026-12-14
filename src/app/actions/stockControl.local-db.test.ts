/** @jest-environment node */

/**
 * Integración contra la base local del guardado y el cierre del control de stock.
 *
 * Producción: un control de 136 productos no se podía guardar. La transacción
 * interactiva hacía un viaje por ítem y Prisma la cortaba a los 5 s (P2028); el
 * usuario veía «Error al guardar el conteo». El guardado pasó a transacción en
 * lote (un viaje) y el cierre tiene límites explícitos.
 *
 * Lo que se fija acá es lo observable: los 136 conteos y el motivo quedan
 * guardados, un control cerrado no se reescribe, y el cierre ajusta solo las
 * diferencias aceptadas dejando un movimiento por cada una.
 *
 * Los tests que escriben datos corren con `npm run test:local-db`.
 */

import { STOCK_TRANSACTION_TIMEOUT_MS } from "@/lib/sale-registration";

jest.setTimeout(120000);

const sufijo = Math.floor(1000 + Math.random() * 9000);
const PRODUCTOS = 136;
const STOCK_INICIAL = 10;

type Cliente = (typeof import("@/lib/prisma"))["prisma"];
type Acciones = typeof import("@/app/actions/stockControl");

let prisma: Cliente;
let acciones: Acciones;

let branchId = 0;
let controlId = 0;
const productIds: number[] = [];

describe("control de stock (integración, base local)", () => {
  beforeAll(async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "development";
    jest.resetModules();

    prisma = (await import("@/lib/prisma")).prisma;
    acciones = await import("@/app/actions/stockControl");

    // `authUserId` no nulo: `branchAdminService.populateAuthUserIds` actualiza
    // todas las sucursales sin authUserId y pisaría las fixtures.
    const branch = await prisma.branch.create({
      data: {
        name: `QA control ${sufijo}`,
        code: `QC${sufijo}`,
        authUserId: `qa-control-${sufijo}`,
      },
    });
    branchId = branch.id;

    await prisma.product.createMany({
      data: Array.from({ length: PRODUCTOS }, (_, i) => ({
        name: `QA control producto ${sufijo}-${i}`,
        code: `QC${sufijo}-${i}`,
        price: 100,
      })),
    });
    const productos = await prisma.product.findMany({
      where: { code: { startsWith: `QC${sufijo}-` } },
      select: { id: true },
      orderBy: { code: "asc" },
    });
    productIds.push(...productos.map((p) => p.id));

    await prisma.branchInventory.createMany({
      data: productIds.map((productId) => ({
        branchId,
        productId,
        stock: STOCK_INICIAL,
      })),
    });

    const abierto = await acciones.startStockControl({ branchId });
    if (!abierto.success) {
      throw new Error(`No se pudo abrir el control: ${abierto.error}`);
    }
    controlId = abierto.data.controlId as number;
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.stockControl.deleteMany({ where: { branchId } });
    await prisma.branchMovement.deleteMany({ where: { branchId } });
    await prisma.branchInventory.deleteMany({ where: { branchId } });
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
    await prisma.branch.deleteMany({ where: { id: branchId } });
    await prisma.$disconnect();
  });

  const stockDe = async (productId: number) => {
    const fila = await prisma.branchInventory.findFirst({
      where: { branchId, productId },
      select: { stock: true },
    });
    return fila?.stock ?? null;
  };

  it("guarda los 136 conteos y el motivo de un borrador grande", async () => {
    const items = productIds.map((productId, i) => ({
      productId,
      countedStock: i < 3 ? [7, 12, 4][i] : STOCK_INICIAL,
      decision: (i < 2 ? "ACCEPTED" : "PENDING") as "ACCEPTED" | "PENDING",
    }));

    const resultado = await acciones.saveStockControlCounts({
      controlId,
      reason: "cierre quincenal QA",
      items,
    });

    expect(resultado).toEqual({ success: true, data: { saved: PRODUCTOS } });

    const guardado = await acciones.getStockControl({ controlId });
    expect(guardado.success).toBe(true);
    if (!guardado.success) return;
    expect(guardado.data.reason).toBe("cierre quincenal QA");

    const guardados = guardado.data.items as {
      productId: number;
      systemStock: number;
      countedStock: number;
      decision: string;
    }[];
    expect(guardados).toHaveLength(PRODUCTOS);
    for (const item of guardados) {
      const esperado = items.find((i) => i.productId === item.productId)!;
      expect(item.countedStock).toBe(esperado.countedStock);
      expect(item.decision).toBe(esperado.decision);
    }
  });

  it("cierra ajustando solo las diferencias aceptadas, con un movimiento por cada una", async () => {
    const resultado = await acciones.closeStockControl({
      controlId,
      reason: "ajuste quincenal QA",
    });
    expect(resultado.success).toBe(true);
    if (!resultado.success) return;

    const receipt = resultado.data.receipt as {
      adjustedCount: number;
      pendingCount: number;
    };
    expect(receipt.adjustedCount).toBe(2);
    expect(receipt.pendingCount).toBe(1);

    // El aceptado queda en lo contado; el pendiente conserva el stock del sistema
    // para poder seguir buscando la mercadería.
    expect(await stockDe(productIds[0])).toBe(7);
    expect(await stockDe(productIds[1])).toBe(12);
    expect(await stockDe(productIds[2])).toBe(STOCK_INICIAL);
    expect(await stockDe(productIds[3])).toBe(STOCK_INICIAL);

    const movimientos = await prisma.branchMovement.findMany({
      where: { branchId, reference: `CONTROL-${controlId}` },
      select: { productId: true, movementType: true, quantity: true, performedBy: true },
      orderBy: { productId: "asc" },
    });
    expect(movimientos).toEqual([
      {
        productId: productIds[0],
        movementType: "ADJUSTMENT",
        quantity: -3,
        performedBy: "test@feria.test",
      },
      {
        productId: productIds[1],
        movementType: "ADJUSTMENT",
        quantity: 2,
        performedBy: "test@feria.test",
      },
    ]);

    const control = await prisma.stockControl.findUnique({
      where: { id: controlId },
      select: { status: true, closedBy: true, reason: true },
    });
    expect(control).toEqual({
      status: "CLOSED",
      closedBy: "test@feria.test",
      reason: "ajuste quincenal QA",
    });
  });

  it("no reescribe un control cerrado ni vuelve a tocar el stock", async () => {
    const resultado = await acciones.saveStockControlCounts({
      controlId,
      items: [{ productId: productIds[0], countedStock: 99, decision: "ACCEPTED" }],
    });
    expect(resultado).toEqual({ success: false, error: "El control ya está cerrado" });

    const cerrado = await acciones.closeStockControl({ controlId, reason: "otra vez" });
    expect(cerrado).toEqual({ success: false, error: "El control ya está cerrado" });

    expect(await stockDe(productIds[0])).toBe(7);
    const item = await prisma.stockControlItem.findFirst({
      where: { controlId, productId: productIds[0] },
      select: { countedStock: true },
    });
    expect(item?.countedStock).toBe(7);
  });
});

// ===========================================================================
// Cierre de ~50 ítems aceptados (T6, S4). Producción: el cierre hacía un viaje
// de `upsert` y otro de `branchMovement.create` por ítem dentro de la transacción
// interactiva, sin presupuesto compartido. Acá se cuenta cada método que la
// transacción llama contra la base real (sin mockear SQL).
// ===========================================================================

/** Envuelve el `tx` real para contar cada método invocado (sin mockear SQL). */
const observarTx = (objetivo: object, prefijo: string, cuenta: Map<string, number>): object =>
  new Proxy(objetivo, {
    get(destino, prop) {
      const valor = Reflect.get(destino, prop) as unknown;
      if (typeof valor === "function") {
        return (...args: unknown[]) => {
          const clave = `${prefijo}${String(prop)}`;
          cuenta.set(clave, (cuenta.get(clave) ?? 0) + 1);
          return valor.apply(destino, args);
        };
      }
      if (valor && typeof valor === "object") {
        return observarTx(valor, `${prefijo}${String(prop)}.`, cuenta);
      }
      return valor;
    },
  });

describe("cierre de control con 50 ítems aceptados (integración, base local)", () => {
  const ITEMS = 50;
  let prisma: Cliente;
  let acciones: Acciones;
  let branchId = 0;
  let controlId = 0;
  const productIds: number[] = [];

  beforeAll(async () => {
    (process.env as Record<string, string | undefined>).NODE_ENV = "development";
    // Sin `jest.resetModules()`: `lib/prisma` guarda el cliente en `globalThis`, y un
    // registro nuevo trae otra copia de `Prisma.sql`/`Prisma.join` que el cliente no
    // reconoce (la lista se pasa como un único parámetro: `VALUES $1`).
    prisma = (await import("@/lib/prisma")).prisma;
    acciones = await import("@/app/actions/stockControl");

    const branch = await prisma.branch.create({
      data: {
        name: `QA cierre 50 ${sufijo}`,
        code: `QK${sufijo}`,
        authUserId: `qa-cierre-50-${sufijo}`,
      },
    });
    branchId = branch.id;

    await prisma.product.createMany({
      data: Array.from({ length: ITEMS }, (_, i) => ({
        name: `QA cierre 50 producto ${sufijo}-${i}`,
        code: `QK${sufijo}-${i}`,
        price: 100,
      })),
    });
    const productos = await prisma.product.findMany({
      where: { code: { startsWith: `QK${sufijo}-` } },
      select: { id: true },
      orderBy: { code: "asc" },
    });
    productIds.push(...productos.map((p) => p.id));

    await prisma.branchInventory.createMany({
      data: productIds.map((productId) => ({ branchId, productId, stock: STOCK_INICIAL })),
    });

    const abierto = await acciones.startStockControl({ branchId });
    if (!abierto.success) throw new Error(`No se pudo abrir el control: ${abierto.error}`);
    controlId = abierto.data.controlId as number;

    // Mitad con baja (10 → 4) y mitad con sobrante (10 → 13), todas aceptadas.
    const guardado = await acciones.saveStockControlCounts({
      controlId,
      reason: "cierre 50 QA",
      items: productIds.map((productId, i) => ({
        productId,
        countedStock: i % 2 === 0 ? 4 : 13,
        decision: "ACCEPTED" as const,
      })),
    });
    expect(guardado).toEqual({ success: true, data: { saved: ITEMS } });
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.stockControl.deleteMany({ where: { branchId } });
    await prisma.branchMovement.deleteMany({ where: { branchId } });
    await prisma.branchInventory.deleteMany({ where: { branchId } });
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
    await prisma.branch.deleteMany({ where: { id: branchId } });
    await prisma.$disconnect();
  });

  it("cierra con un presupuesto compartido y sin un viaje por ítem dentro de la transacción", async () => {
    const cuenta = new Map<string, number>();
    let opciones: { timeout?: number; maxWait?: number } | undefined;
    const original = prisma.$transaction.bind(prisma) as (...args: unknown[]) => Promise<unknown>;
    const espia = jest.spyOn(prisma, "$transaction").mockImplementation(((
      callback: unknown,
      opcionesTx: unknown
    ) => {
      opciones = opcionesTx as typeof opciones;
      if (typeof callback !== "function") return original(callback, opcionesTx);
      return original((tx: object) => callback(observarTx(tx, "", cuenta)), opcionesTx);
    }) as never);

    let resultado: Awaited<ReturnType<Acciones["closeStockControl"]>>;
    try {
      resultado = await acciones.closeStockControl({ controlId, reason: "ajuste 50 QA" });
    } finally {
      espia.mockRestore();
    }

    expect(resultado.success).toBe(true);
    if (!resultado.success) return;
    expect(resultado.data.receipt.adjustedCount).toBe(ITEMS);

    // Presupuesto: el compartido de las transacciones de stock, no el default de 5 s.
    expect(opciones?.timeout).toBe(STOCK_TRANSACTION_TIMEOUT_MS);

    // Un viaje por ítem (upsert + movimiento) era el defecto: ya no aparecen.
    expect(cuenta.get("branchInventory.upsert") ?? 0).toBe(0);
    expect(cuenta.get("branchMovement.create") ?? 0).toBe(0);
    // Lo que queda son sentencias por lote: el total no crece con los ítems.
    const viajes = [...cuenta.values()].reduce((total, n) => total + n, 0);
    expect(viajes).toBeLessThanOrEqual(10);

    // Mismo resultado que el cierre por ítem: stock absoluto y un movimiento firmado por ítem.
    const stock = await prisma.branchInventory.findMany({
      where: { branchId, productId: { in: productIds } },
      select: { productId: true, stock: true },
    });
    const stockPor = new Map(stock.map((fila) => [fila.productId, fila.stock]));
    productIds.forEach((productId, i) => {
      expect(stockPor.get(productId)).toBe(i % 2 === 0 ? 4 : 13);
    });

    const movimientos = await prisma.branchMovement.findMany({
      where: { branchId, reference: `CONTROL-${controlId}` },
      select: { productId: true, movementType: true, quantity: true },
    });
    expect(movimientos).toHaveLength(ITEMS);
    const cantidadPor = new Map(movimientos.map((m) => [m.productId, m]));
    productIds.forEach((productId, i) => {
      expect(cantidadPor.get(productId)).toEqual({
        productId,
        movementType: "ADJUSTMENT",
        quantity: i % 2 === 0 ? -6 : 3,
      });
    });
  });
});

// Sin esto el archivo es un script global y sus tipos chocan con los de otros
// tests de integración que usan el mismo patrón de carga diferida.
export {};
