// src/lib/reserva.ts
"use server";
/**
 * Reserva derivada (R1, `docs/adr/prendas-pedidos-diseno-logica.md` §2.2).
 *
 * Lo reservado **no se guarda**: es la suma de `PedidoItem.cantidad` de los
 * pedidos en estado `RESERVADO`. Así `stock` sigue siendo la realidad física
 * del estante y la reserva no es una segunda verdad que se pueda desincronizar.
 *
 * Consecuencia que sostiene este archivo: la venta directa y el traspaso tienen
 * que mirar `stock − reservado`, no `stock` a secas (I2). Y como el chequeo y la
 * escritura conviven en una transacción, ambos van bajo el mismo advisory lock
 * por (producto, sucursal) que usa el alta de pedido: sin él, dos transacciones
 * pueden reservar y vender la misma unidad a la vez.
 */
import { Prisma } from "@prisma/client";
import { z } from "zod";

import { requireAdmin } from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";

/**
 * Unidades que una operación quiere llevarse de un producto, con la combinación
 * (talle + variante) cuando la prenda tiene talles.
 */
export type ItemReserva = {
  productId: number;
  cantidad: number;
  talle?: string | null;
  variante?: string | null;
};

/**
 * Advisory lock de la fila de inventario (producto + sucursal) hasta el commit:
 * serializa la reserva con la venta y con el traspaso de la misma unidad.
 */
export async function bloquearStockInventario(
  tx: Prisma.TransactionClient,
  productId: number,
  branchId: number
): Promise<void> {
  await tx.$executeRawUnsafe(`SELECT pg_advisory_xact_lock(${productId}, ${branchId})`);
}

/**
 * Locks de varios productos de la sucursal en un solo viaje, en orden ascendente:
 * dos lotes que se cruzan toman los locks en el mismo orden y no se traban.
 */
async function bloquearStockInventarioLote(
  tx: Prisma.TransactionClient,
  productIds: number[],
  branchId: number
): Promise<void> {
  if (productIds.length === 0) return;
  // Los ids son enteros validados por los callers (zod); el literal evita un
  // parámetro por producto. El ORDER BY de la subconsulta fija el orden del lock.
  await tx.$executeRawUnsafe(
    `SELECT pg_advisory_xact_lock(p, ${branchId}) FROM (SELECT unnest(ARRAY[${productIds.join(",")}]::int[]) AS p ORDER BY p) AS locks`
  );
}

/**
 * Lo reservado por pedidos `RESERVADO`, por producto. `branchId` acota a una
 * sucursal (lo que hace el alta de pedido) y `productIds` al producto que
 * interesa; sin filtros suma todo el sistema, que es lo que mira la ficha.
 */
export async function reservadoPorProducto(
  tx: Prisma.TransactionClient,
  filtro: { branchId?: number; productIds?: number[] } = {}
): Promise<Map<number, number>> {
  // Semántica del query original de pedido.ts: `in: []` no matcheaba nada. Sin
  // esta guarda, un llamador futuro con lista vacía se llevaría TODAS las
  // reservas de la sucursal (trampa latente anotada por el verificador de U6).
  if (filtro.productIds !== undefined && filtro.productIds.length === 0) {
    return new Map();
  }
  const filas = await tx.pedidoItem.groupBy({
    by: ["productId"],
    where: {
      ...(filtro.branchId === undefined ? {} : { branchId: filtro.branchId }),
      ...(filtro.productIds?.length ? { productId: { in: filtro.productIds } } : {}),
      pedido: { estado: "RESERVADO" },
    },
    _sum: { cantidad: true },
  });
  return new Map(filas.map((fila) => [fila.productId, fila._sum.cantidad ?? 0]));
}

// ---------------------------------------------------------------------------
// Stock por combinación (talle + variante)
//
// El stock de cada combinación vive en `PrendaTalle.cantidad`, por producto (no
// por sucursal); `BranchInventory.stock` sigue siendo el total de la sucursal,
// que es la suma de sus combinaciones (S3). Por eso la venta y la salida tocan
// las dos filas y el traslado entre sucursales no toca `PrendaTalle`: la unidad
// cambia de sucursal, no de combinación.
// ---------------------------------------------------------------------------

type CombinacionPedida = {
  productId: number;
  talle: string;
  variante: string;
  cantidad: number;
};

/** Clave de la combinación, la misma de la PK de `PrendaTalle`. */
const claveCombinacion = (talle: string, variante: string) => JSON.stringify([talle, variante]);

/** «Talle 20 / Rojo»: lo que el usuario lee en el mensaje. */
const etiquetaCombinacion = (combinacion: CombinacionPedida) =>
  combinacion.variante ? `${combinacion.talle} / ${combinacion.variante}` : combinacion.talle;

const nombreProducto = async (tx: Prisma.TransactionClient, productId: number) =>
  (await tx.product.findUnique({ where: { id: productId }, select: { name: true } }))?.name ??
  String(productId);

/** Stock de cada combinación (`PrendaTalle.cantidad`), por producto. */
async function stockPorCombinacion(
  tx: Prisma.TransactionClient,
  productIds: number[]
): Promise<Map<number, Map<string, number>>> {
  if (productIds.length === 0) return new Map();
  const filas = await tx.prendaTalle.findMany({
    where: { productId: { in: productIds } },
    select: { productId: true, talle: true, variante: true, cantidad: true },
  });
  const porProducto = new Map<number, Map<string, number>>();
  for (const fila of filas) {
    const combinaciones = porProducto.get(fila.productId) ?? new Map<string, number>();
    combinaciones.set(claveCombinacion(fila.talle, fila.variante), fila.cantidad);
    porProducto.set(fila.productId, combinaciones);
  }
  return porProducto;
}

/**
 * Combinaciones que pide la operación, con la cantidad sumada por combinación.
 *
 * `exigir` distingue los dos modos: la venta, el ajuste y el traslado no pueden
 * mover una prenda con talles sin decir de qué combinación salen (`true`),
 * mientras que `verificarDisponible` solo opina sobre la combinación que viene
 * (`false`), porque el cierre de control de stock ajusta por producto.
 */
async function combinacionesPedidas(
  tx: Prisma.TransactionClient,
  items: ItemReserva[],
  exigir: boolean
): Promise<CombinacionPedida[]> {
  const stock = await stockPorCombinacion(tx, [...new Set(items.map((item) => item.productId))]);
  const pedidas = new Map<string, CombinacionPedida>();
  for (const item of items) {
    // Producto sin talles: se comporta como siempre (talle y variante nulos).
    if (!stock.has(item.productId)) continue;
    const talle = item.talle?.trim() ?? "";
    if (!talle) {
      if (!exigir) continue;
      throw new Error(
        `La prenda "${await nombreProducto(tx, item.productId)}" tiene talles: falta la combinación (talle y variante)`
      );
    }
    const variante = item.variante?.trim() ?? "";
    const clave = `${item.productId}:${claveCombinacion(talle, variante)}`;
    const acumulada = pedidas.get(clave) ?? {
      productId: item.productId,
      talle,
      variante,
      cantidad: 0,
    };
    acumulada.cantidad += item.cantidad;
    pedidas.set(clave, acumulada);
  }
  return [...pedidas.values()];
}

const disponibleDe = (
  stock: Map<number, Map<string, number>>,
  combinacion: CombinacionPedida
): number | undefined =>
  stock.get(combinacion.productId)?.get(claveCombinacion(combinacion.talle, combinacion.variante));

const mensajeInsuficiente = (
  nombre: string,
  combinacion: CombinacionPedida,
  disponible: number
) =>
  `Stock insuficiente para la combinación "${etiquetaCombinacion(combinacion)}" de "${nombre}": Disponible: ${disponible}, Requerido: ${combinacion.cantidad}`;

/**
 * Valida las combinaciones que vienen en los ítems: tienen que existir en
 * `PrendaTalle` y alcanzar la cantidad pedida. Un ítem sin combinación no opina
 * (producto sin talles, o el ajuste por producto del cierre de control de stock).
 */
export async function verificarCombinaciones(
  tx: Prisma.TransactionClient,
  items: ItemReserva[]
): Promise<void> {
  const pedidas = await combinacionesPedidas(tx, items, false);
  if (pedidas.length === 0) return;
  const stock = await stockPorCombinacion(tx, [...new Set(pedidas.map((p) => p.productId))]);
  for (const pedida of pedidas) {
    const disponible = disponibleDe(stock, pedida);
    if (disponible !== undefined && disponible >= pedida.cantidad) continue;
    throw new Error(
      mensajeInsuficiente(await nombreProducto(tx, pedida.productId), pedida, disponible ?? 0)
    );
  }
}

/**
 * Mueve el stock de cada combinación en `PrendaTalle`: `signo -1` descuenta
 * (condicional, así dos operaciones a la vez no dejan el saldo en negativo) y
 * `+1` ingresa. Sin `signo` solo valida: es lo que hace el traslado entre
 * sucursales, donde el total por combinación no cambia (S3).
 */
export async function moverCombinaciones(
  tx: Prisma.TransactionClient,
  items: ItemReserva[],
  opciones: { signo?: 1 | -1 } = {}
): Promise<void> {
  const pedidas = await combinacionesPedidas(tx, items, true);
  const signo = opciones.signo;
  if (pedidas.length === 0 || signo === undefined) return;

  // Una sentencia para todo el lote de combinaciones: un viaje por combinación
  // agotaba el presupuesto de la venta con ~30 ítems. Descontar exige
  // `cantidad >= pedida` en la misma sentencia: no queda saldo negativo.
  const lote = pedidas.map(
    (pedida) =>
      Prisma.sql`(${pedida.productId}::int, ${pedida.talle}::text, ${pedida.variante}::text, ${pedida.cantidad}::int)`
  );
  const operacion =
    signo === 1
      ? Prisma.sql`pt."cantidad" + lote."cantidad"`
      : Prisma.sql`pt."cantidad" - lote."cantidad"`;
  const guarda = signo === 1 ? Prisma.empty : Prisma.sql`AND pt."cantidad" >= lote."cantidad"`;
  const movidas = await tx.$executeRaw`
    UPDATE "PrendaTalle" AS pt
    SET "cantidad" = ${operacion}
    FROM (VALUES ${Prisma.join(lote)}) AS lote("productId", "talle", "variante", "cantidad")
    WHERE pt."productId" = lote."productId"
      AND pt."talle" = lote."talle"
      AND pt."variante" = lote."variante"
      ${guarda}
  `;
  if (movidas === pedidas.length) return;

  // Camino de error: una lectura para nombrar la combinación y el disponible real.
  // Descontar falla si no alcanza; ingresar falla si la combinación no existe.
  const stock = await stockPorCombinacion(tx, [...new Set(pedidas.map((p) => p.productId))]);
  const pendiente =
    pedidas.find((pedida) =>
      signo === 1
        ? disponibleDe(stock, pedida) === undefined
        : (disponibleDe(stock, pedida) ?? 0) < pedida.cantidad
    ) ?? pedidas[0];
  throw new Error(
    mensajeInsuficiente(
      await nombreProducto(tx, pendiente.productId),
      pendiente,
      disponibleDe(stock, pendiente) ?? 0
    )
  );
}

/**
 * Chequeo R1 bajo lock: `stock − reservado ≥ cantidad` por producto, con las
 * cantidades repetidas del mismo producto sumadas. Lanza `Stock insuficiente …`
 * nombrando el producto y lo reservado, que es el formato que los callers ya
 * propagan al usuario.
 *
 * Sin reservas no opina: ahí manda el decremento condicional de siempre
 * (`stock >= cantidad`), así el mensaje de la venta normal no cambia.
 */
export async function verificarDisponible(
  tx: Prisma.TransactionClient,
  opciones: { branchId: number; items: ItemReserva[]; accion: string; lugar?: string }
): Promise<void> {
  // S4: la combinación, cuando viene, tiene que existir y alcanzar. El total de
  // la sucursal es la suma de las combinaciones (S3): con él solo no se sabe si
  // queda la unidad del talle que el cliente se lleva.
  await verificarCombinaciones(tx, opciones.items);

  const pedidoPorProducto = new Map<number, number>();
  for (const item of opciones.items) {
    pedidoPorProducto.set(
      item.productId,
      (pedidoPorProducto.get(item.productId) ?? 0) + item.cantidad
    );
  }
  const productIds = [...pedidoPorProducto.keys()].sort((a, b) => a - b);
  // Un viaje para todos los locks: con un viaje por producto, un ajuste grande
  // agotaba el presupuesto de la transacción (T6).
  await bloquearStockInventarioLote(tx, productIds, opciones.branchId);

  const reservado = await reservadoPorProducto(tx, {
    branchId: opciones.branchId,
    productIds,
  });
  const conReserva = productIds.filter((productId) => (reservado.get(productId) ?? 0) > 0);
  if (conReserva.length === 0) return;

  const [inventario, productos] = await Promise.all([
    tx.branchInventory.findMany({
      where: { branchId: opciones.branchId, productId: { in: conReserva } },
      select: { productId: true, stock: true },
    }),
    tx.product.findMany({ where: { id: { in: conReserva } }, select: { id: true, name: true } }),
  ]);
  const stockPorProducto = new Map(inventario.map((fila) => [fila.productId, fila.stock]));

  for (const productId of conReserva) {
    const cantidad = pedidoPorProducto.get(productId) ?? 0;
    const tomado = reservado.get(productId) ?? 0;
    const disponible = (stockPorProducto.get(productId) ?? 0) - tomado;
    if (disponible >= cantidad) continue;

    const nombre = productos.find((producto) => producto.id === productId)?.name ?? productId;
    throw new Error(
      `Stock insuficiente${opciones.lugar ?? ""} para "${nombre}": reservado ${tomado} por pedidos, disponible ${disponible}, ${opciones.accion} pide ${cantidad}`
    );
  }
}

const disponibilidadSchema = z.object({
  productId: z.number().int().positive("Producto inválido"),
});

/**
 * Disponibilidad derivada de una prenda (ADR §1.3): no se guarda un estado, se
 * calcula. `vendida` es stock total 0 **y** al menos una venta; una baja por
 * ajuste o pérdida no es «Vendida».
 */
export async function disponibilidadPrenda(data: unknown) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return { success: false as const, error: auth.error };

    const { productId } = disponibilidadSchema.parse(data);

    const [inventario, reservado, ventas] = await Promise.all([
      prisma.branchInventory.aggregate({ where: { productId }, _sum: { stock: true } }),
      reservadoPorProducto(prisma, { productIds: [productId] }),
      prisma.saleItem.count({ where: { productId } }),
    ]);

    const stock = inventario._sum.stock ?? 0;
    const tomado = reservado.get(productId) ?? 0;

    return {
      success: true as const,
      data: { disponible: stock - tomado, reservado: tomado, vendida: stock === 0 && ventas > 0 },
    };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { success: false as const, error: error.issues.map((i) => i.message).join(", ") };
    }
    console.error("Error al calcular la disponibilidad de la prenda:", error);
    return { success: false as const, error: "Error al calcular la disponibilidad de la prenda" };
  }
}
