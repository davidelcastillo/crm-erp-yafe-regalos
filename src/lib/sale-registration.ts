// src/lib/sale-registration.ts
/**
 * Núcleo de escritura de una venta, extraído del cuerpo de la transacción de
 * `registerSale` (U4) para que `cobrarPedido` registre exactamente la misma
 * venta dentro de su propia transacción: descuento condicional de stock,
 * cabecera, ítems, deuda del cliente si queda saldo y movimiento `EXIT` de la
 * sucursal.
 *
 * El refactor no cambia lo que `registerSale` hacía: los importes siguen
 * llegando ya calculados por el llamador (que es quien decide los medios de
 * pago), y los ítems se escriben tal como vienen.
 */
import { Prisma } from "@prisma/client";

import type { PaymentMethod } from "@/lib/utils/payment";

export type ItemVentaTx = {
  productId: number;
  /** Precio unitario ya decidido por el servidor. */
  price: Prisma.Decimal.Value;
  quantity: number;
  /** Combinación vendida (talle + variante) cuando la prenda tiene talles. */
  talle?: string | null;
  variante?: string | null;
};

export type VentaTxInput = {
  branchId: number;
  items: ItemVentaTx[];
  paymentMethod: PaymentMethod;
  /** Lo que cobra la venta; el saldo lo calcula el llamador. */
  totalAmount: Prisma.Decimal.Value;
  amountPaid: Prisma.Decimal.Value;
  pendingBalance: Prisma.Decimal.Value;
  /** Actor del libro de la sucursal: sin actor no se escribe el `EXIT`. */
  performedBy?: string;
  customerId?: number | null;
  /** Se antepone a la referencia `SALE-<id>` del movimiento (ej. `PEDIDO-V-0001`). */
  reference?: string;
};

/**
 * Presupuesto de las transacciones que descuentan stock (venta, cobro de pedido,
 * ajuste y traslado por lote). El default de Prisma son 5 s: con ~30 ítems el
 * cobro venció (P2028, «Transaction not found») antes del commit. Se usa con
 * `{ timeout: STOCK_TRANSACTION_TIMEOUT_MS, maxWait: 10_000 }`.
 */
export const STOCK_TRANSACTION_TIMEOUT_MS = 20_000;

/** Cantidad total por producto: dos combinaciones del mismo producto suman. */
const totalesPorProducto = (items: Array<{ productId: number; quantity: number }>) => {
  const totales = new Map<number, number>();
  for (const item of items) {
    totales.set(item.productId, (totales.get(item.productId) ?? 0) + item.quantity);
  }
  return [...totales].map(([productId, quantity]) => ({ productId, quantity }));
};

export async function registrarVentaTx(tx: Prisma.TransactionClient, venta: VentaTxInput) {
  const { branchId, items, paymentMethod, performedBy, customerId, reference } = venta;

  // 0. Descontar stock ANTES de crear la cabecera (fail fast). Una sentencia para
  //    todo el lote: dos combinaciones del mismo producto suman antes (no pueden
  //    ser dos filas del mismo UPDATE). El decremento condicional evita TOCTOU:
  //    solo descuenta si alcanza. Con un viaje por ítem, 30 productos agotaban el
  //    presupuesto de la transacción (ver `STOCK_TRANSACTION_TIMEOUT_MS`).
  const totales = totalesPorProducto(items);
  const lote = totales.map((item) => Prisma.sql`(${item.productId}::int, ${item.quantity}::int)`);
  const descontadas = await tx.$executeRaw`
    UPDATE "BranchInventory" AS bi
    SET "stock" = bi."stock" - lote."quantity", "lastUpdated" = NOW()
    FROM (VALUES ${Prisma.join(lote)}) AS lote("productId", "quantity")
    WHERE bi."branchId" = ${branchId}::int
      AND bi."productId" = lote."productId"
      AND bi."stock" >= lote."quantity"
  `;
  if (descontadas !== totales.length) {
    // Camino raro (una fila no alcanzaba o no existe): una lectura para nombrarla.
    const filas = await tx.branchInventory.findMany({
      where: { branchId, productId: { in: totales.map((item) => item.productId) } },
      select: { productId: true, stock: true },
    });
    const stockPorId = new Map(filas.map((fila) => [fila.productId, fila.stock]));
    const sinStock = totales.find((item) => (stockPorId.get(item.productId) ?? 0) < item.quantity);
    const product = await tx.product.findUnique({
      where: { id: sinStock?.productId ?? 0 },
      select: { name: true },
    });
    // Mismo mensaje que antes: se lee por fuera del camino feliz.
    throw new Error(
      `Stock insuficiente para "${product?.name ?? sinStock?.productId}" en la sucursal seleccionada. Disponible: 0 o menos que solicitado.`
    );
  }

  // 1. Cabecera de la venta.
  const sale = await tx.sale.create({
    data: {
      totalAmount: venta.totalAmount,
      amountPaid: venta.amountPaid,
      pendingBalance: venta.pendingBalance,
      paymentMethod,
      customerId: customerId || null,
      branchId,
    },
  });

  // 2. Si hay cliente y saldo, la deuda del cliente sube con la venta.
  if (customerId && new Prisma.Decimal(venta.pendingBalance).gt(0)) {
    await tx.customer.update({
      where: { id: customerId },
      data: { totalBalance: { increment: venta.pendingBalance } },
    });
  }

  // 3. Ítems de la venta.
  await tx.saleItem.createMany({
    data: items.map((item) => ({
      saleId: sale.id,
      productId: item.productId,
      price: item.price,
      quantity: item.quantity,
      talle: item.talle ?? null,
      variante: item.variante ?? null,
      subtotal: new Prisma.Decimal(item.price).mul(item.quantity),
    })),
  });

  // 4. Libro de la sucursal: la venta saca stock de esa sucursal.
  if (performedBy) {
    await tx.branchMovement.createMany({
      data: items.map((item) => ({
        productId: item.productId,
        branchId,
        movementType: "EXIT" as const,
        talle: item.talle ?? null,
        variante: item.variante ?? null,
        quantity: item.quantity,
        reference: reference ? `${reference} SALE-${sale.id}` : `SALE-${sale.id}`,
        performedBy,
      })),
    });
  }

  const createdItems = await tx.saleItem.findMany({
    where: { saleId: sale.id },
    include: { product: true },
  });

  return { sale, items: createdItems, totalAmount: venta.totalAmount };
}
