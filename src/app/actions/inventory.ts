// src/app/actions/inventory.ts
"use server";
import { requireAdmin } from "@/lib/auth-guard";

import { prisma } from "@/lib/prisma";
import type { StockMovementReceipt } from "@/lib/stock-movement-receipt";
import { parseArray, parseObject } from "@/lib/parse-prisma";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { 
  moveStockSchema,
  moveStockBatchSchema,
  adjustStockBatchSchema,
  assignStockSchema,
  getMovementsFiltersSchema,
} from "@/lib/validations/branchMovement";
import { exportInventorySchema } from "@/lib/validations/export";
import { sortProducts } from "@/lib/product-order";
import { moverCombinaciones, verificarDisponible } from "@/lib/reserva";
import { STOCK_TRANSACTION_TIMEOUT_MS } from "@/lib/sale-registration";
import {
  buildExportFileName,
  generateProductsPdf,
  type ProductRow,
} from "@/lib/utils/pdf";

/**
 * Fila de exportación con el id numérico del producto, requerido por
 * exportBranchProductsPdf para re-validar la membresía de la sucursal.
 * `updatedAt` viaja serializado para que el wizard pueda ordenar por última
 * modificación (S4).
 */
export type ExportProductRow = ProductRow & { id: number; updatedAt?: string | null };

/** `sortBy` es opcional para no romper a los callers existentes: el default es
 * el orden por código (S4). */
const exportBranchPdfSchema = exportInventorySchema.extend({
  sortBy: z.enum(["code", "updated"]).default("code"),
});

const getProductStockSchema = z.object({
  productId: z.number().int().positive("Producto inválido"),
  branchId: z.number().int().positive("Sucursal inválida"),
});

/**
 * Obtiene los productos que tienen stock (>0) en una sucursal específica.
 * Retorna un array de productos con su stock actual en esa sucursal.
 */
export async function getBranchInventory(data: unknown) {
  const branchStockSchema = z.object({
    branchId: z.number().int().positive("Sucursal inválida"),
  });
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return { success: false as const, error: auth.error };

    const { branchId } = branchStockSchema.parse(data);
    // First, get products that have inventory entry for this branch (including stock)
    const productsWithInventory = await prisma.product.findMany({
      where: {
        active: true,
        inventory: {
          some: {
            branchId,
            stock: {
              gt: 0,
            },
          },
        },
      },
      select: {
        id: true,
        name: true,
        code: true,
        active: true,
        updatedAt: true,
        inventory: {
          where: {
            branchId,
          },
          select: {
            stock: true,
          },
        },
      },
      orderBy: { name: 'asc' },
    });
    // Map to simplify. El orden por código es el default de todas las listas
    // (S4); la consulta queda ordenada por nombre para no cambiar el SQL.
    const result = sortProducts(
      productsWithInventory.map(p => ({
        id: p.id,
        name: p.name,
        code: p.code,
        stock: p.inventory[0]?.stock ?? 0,
        active: p.active,
        updatedAt: p.updatedAt.toISOString(),
      }))
    );
    return { success: true, data: parseArray(result) };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return {
        success: false,
        error: error.issues.map((e) => e.message).join(', '),
      };
    }
    console.error('Error fetching branch inventory:', error);
    return { success: false, error: 'Error al obtener el inventario de la sucursal' };
  }
}

const adjustProductStockSchema = z.object({
  productId: z.number().int().positive("Producto inválido"),
  branchId: z.number().int().positive("Sucursal inválida"),
  change: z.number().int("El cambio debe ser un entero"),
  // Combinación (talle + variante) cuando la prenda tiene talles.
  talle: z
    .string()
    .trim()
    .max(20, "Máximo 20 caracteres")
    .nullish()
    .transform((valor) => (valor ? valor : undefined)),
  variante: z
    .string()
    .trim()
    .max(40, "La variante es muy larga")
    .nullish()
    .transform((valor) => (valor ? valor : undefined)),
});

/**
 * Get the stock level for a product at a specific branch.
 * Returns 0 if no BranchInventory record exists yet.
 */
export async function getProductStock(data: unknown) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return { success: false as const, error: auth.error };

    const { productId, branchId } = getProductStockSchema.parse(data);

    const inventory = await prisma.branchInventory.findUnique({
      where: {
        branchId_productId: { branchId, productId },
      },
      select: { stock: true },
    });

    const stock = inventory?.stock ?? 0;
    return { success: true, data: parseObject({ stock }) };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return {
        success: false,
        error: error.issues.map((e) => e.message).join(", "),
      };
    }
    console.error("Error fetching product stock:", error);
    return { success: false, error: "Error al obtener el stock del producto" };
  }
}

const getCombinacionesSchema = z.object({
  branchId: z.number().int().positive("Sucursal inválida"),
  productId: z.number().int().positive("Producto inválido"),
});

/**
 * Combinaciones (talle + variante) de un producto con su stock. El stock por
 * combinación vive en `PrendaTalle.cantidad`, que es por producto: `branchId`
 * solo verifica que la sucursal exista y esté activa. Un producto sin talles
 * devuelve la lista vacía (el stock es el de la sucursal, sin combinaciones).
 */
export async function getCombinacionesDisponibles(data: unknown) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return { success: false as const, error: auth.error };

    const { branchId, productId } = getCombinacionesSchema.parse(data);

    const branch = await prisma.branch.findFirst({
      where: { id: branchId, isActive: true },
      select: { id: true },
    });
    if (!branch) return { success: false, error: "Sucursal inválida o inactiva" };

    const combinaciones = await prisma.prendaTalle.findMany({
      where: { productId },
      orderBy: [{ talle: "asc" }, { variante: "asc" }],
      select: { talle: true, variante: true, cantidad: true },
    });

    return {
      success: true,
      data: combinaciones.map((fila) => ({
        talle: fila.talle,
        variante: fila.variante,
        stock: fila.cantidad,
      })),
    };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { success: false, error: error.issues.map((e) => e.message).join(", ") };
    }
    console.error("Error fetching product combinations:", error);
    return { success: false, error: "Error al obtener las combinaciones del producto" };
  }
}

/**
 * Adjust the stock level for a product at a specific branch.
 * Positive `change` increases stock (e.g., purchases), negative decreases (e.g., sales).
 * Enforces non-negative stock; rejects if resulting stock would be negative.
 * Uses upsert to handle the case where BranchInventory record does not exist yet.
 */
export async function adjustProductStock(data: unknown) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return { success: false as const, error: auth.error };

    const { productId, branchId, change, talle, variante } =
      adjustProductStockSchema.parse(data);

    const result = await prisma.$transaction(async (tx) => {
      // Lock the inventory row to prevent race conditions
      const existing = await tx.branchInventory.findUnique({
        where: {
          branchId_productId: { branchId, productId },
        },
      });

      const currentStock = existing?.stock ?? 0;
      const newStock = currentStock + change;

      if (newStock < 0) {
        throw new Error(
          `Stock insuficiente. Disponible: ${currentStock}, Requerido: ${Math.abs(change)}`
        );
      }

      // R1 (ADR §2.2): una baja de stock no puede llevarse unidades que un
      // pedido RESERVADO tiene tomadas. Las subas no miran reservas.
      if (change < 0) {
        await verificarDisponible(tx, {
          branchId,
          items: [{ productId, cantidad: -change, talle, variante }],
          accion: "el ajuste",
        });
      }

      // S3/S4: el total de la sucursal es la suma de las combinaciones, así que
      // el ajuste mueve también la combinación cuando viene (y la exige si la
      // prenda tiene talles).
      if (change !== 0) {
        await moverCombinaciones(
          tx,
          [{ productId, cantidad: Math.abs(change), talle, variante }],
          { signo: change > 0 ? 1 : -1 }
        );
      }

      const updated = await tx.branchInventory.upsert({
        where: {
          branchId_productId: { branchId, productId },
        },
        create: {
          branchId,
          productId,
          stock: newStock,
        },
        update: {
          stock: newStock,
        },
        select: { stock: true },
      });

      return { oldStock: currentStock, newStock: updated.stock };
    });

    revalidatePath("/inventario");
    revalidatePath("/compras");
    revalidatePath("/ventas");
    revalidatePath("/productos");

    return { success: true, data: parseObject({ newStock: result.newStock }) };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return {
        success: false,
        error: error.issues.map((e) => e.message).join(", "),
      };
    }
    if (error instanceof Error && error.message.includes("Stock insuficiente")) {
      return { success: false, error: error.message };
    }
    if (error instanceof Error && error.message.includes("combinación")) {
      return { success: false, error: error.message };
    }
    console.error("Error adjusting product stock:", error);
    return { success: false, error: "Error al ajustar el stock del producto" };
  }
}

// ===========================================================================
// Fase 3: Operaciones avanzadas de inventario
// ===========================================================================

/**
 * Productos con su stock por sucursal y categoría.
 * Joins: Product + BranchInventory + Category.
 * Opcional `categoryId` y `branchId` para filtrar.
 */
const getProductsWithBranchStockSchema = z.object({
  categoryId: z.number().int().positive().optional(),
  branchId: z.number().int().positive().optional(),
  activeOnly: z.boolean().optional(),
  search: z.string().optional(),
  onlyWithStock: z.boolean().optional(),
});

export async function getProductsWithBranchStock(filters?: unknown) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return { success: false as const, error: auth.error };

    const opts = getProductsWithBranchStockSchema.parse(filters ?? {});
    const where: Record<string, unknown> = {};
    if (opts.activeOnly !== false) where.active = true;
    // Categorías del producto (N:N, todas equivalentes): alcanza con que una
    // coincida. Las prendas usan la categoría de su ficha, no este puente.
    if (opts.categoryId) where.categorias = { some: { categoryId: opts.categoryId } };
    // Filtro de sucursal a nivel where, INDEPENDIENTE de onlyWithStock.
    // El producto se devuelve si tiene al menos una fila BranchInventory en la
    // sucursal (incluye filas con stock 0). onlyWithStock añade stock > 0 en AND.
    if (opts.branchId) {
      where.inventory = {
        some: {
          branchId: opts.branchId,
          ...(opts.onlyWithStock ? { stock: { gt: 0 } } : {}),
        },
      };
    } else if (opts.onlyWithStock) {
      // Comportamiento previo sin branchId: solo productos con stock > 0
      where.inventory = { some: { stock: { gt: 0 } } };
    }
    if (opts.search) {
      where.OR = [
        { name: { contains: opts.search, mode: "insensitive" } },
        { code: { contains: opts.search, mode: "insensitive" } },
        { description: { contains: opts.search, mode: "insensitive" } },
        { category: { name: { contains: opts.search, mode: "insensitive" } } },
      ];
    }

    const products = await prisma.product.findMany({
      where,
      orderBy: { name: "asc" },
      include: {
        category: { select: { id: true, name: true } },
        // Todas las categorías del producto: la card las muestra y el filtro de
        // la página elige entre ellas.
        categorias: { select: { category: { select: { id: true, name: true } } } },
        // Categoría de la prenda: el filtro de tipo de /inventario la necesita
        // para acotar sin otra consulta (dato interno, no del catálogo público).
        prenda: {
          select: {
            categoriaId: true,
            categoria: { select: { id: true, name: true } },
          },
        },
        inventory: {
          orderBy: { branchId: "asc" },
          include: {
            branch: { select: { id: true, name: true } },
          },
          ...(opts.branchId ? { where: { branchId: opts.branchId } } : {}),
        },
        // Portada de la card (posición 0) y variantes: la tarjeta muestra la
        // miniatura y los chips sin una consulta por producto.
        images: { orderBy: { position: "asc" }, take: 1, select: { path: true } },
        variantes: { orderBy: { id: "asc" }, select: { nombre: true } },
      },
    });

    return { success: true, data: parseArray(sortProducts(products)) };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return {
        success: false,
        error: error.issues.map((e) => e.message).join(", "),
      };
    }
    console.error("Error fetching products with branch stock:", error);
    return {
      success: false,
      error: "Error al obtener los productos con stock por sucursal",
    };
  }
}

/**
 * Asigna/ajusta el stock de un producto en una sucursal.
 * Útil para carga inicial, ajustes por inventario físico.
 * Usa upsert sobre la key compuesta `branchId_productId`.
 * Inserta una fila BranchMovement ADJUSTMENT (opcional).
 */
export async function assignStockToBranch(data: unknown) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return { success: false as const, error: auth.error };

    const { productId, branchId, quantity, performedBy } =
      assignStockSchema.parse(data);

    const result = await prisma.$transaction(async (tx) => {
      // 1. Lock + read inventory row
      const existing = await tx.branchInventory.findUnique({
        where: { branchId_productId: { branchId, productId } },
      });
      const currentStock = existing?.stock ?? 0;
      const newStock = currentStock + quantity;
      if (newStock < 0) {
        throw new Error(
          `Stock insuficiente. Disponible: ${currentStock}, Requerido: ${Math.abs(
            quantity
          )}`
        );
      }

      // R1 (ADR §2.2): asignar una baja tampoco puede sacar lo reservado.
      if (quantity < 0) {
        await verificarDisponible(tx, {
          branchId,
          items: [{ productId, cantidad: -quantity }],
          accion: "el ajuste",
        });
      }

      // 2. Upsert BranchInventory
      const updated = await tx.branchInventory.upsert({
        where: { branchId_productId: { branchId, productId } },
        create: { branchId, productId, stock: newStock },
        update: { stock: newStock },
        select: { stock: true },
      });

      // 3. BranchMovement ADJUSTMENT (opcional, para auditoría)
      if (performedBy) {
        await tx.branchMovement.create({
          data: {
            productId,
            branchId,
            movementType: "ADJUSTMENT",
            quantity,
            reference: "ADJUSTMENT",
            performedBy,
          },
        });
      }

      return { oldStock: currentStock, newStock: updated.stock };
    });

    revalidatePath("/inventario");
    revalidatePath("/movimientos");
    return { success: true, data: parseObject({ newStock: result.newStock }) };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return {
        success: false,
        error: error.issues.map((e) => e.message).join(", "),
      };
    }
    if (error instanceof Error && error.message.includes("Stock insuficiente")) {
      return { success: false, error: error.message };
    }
    console.error("Error assigning stock:", error);
    return { success: false, error: "Error al asignar stock a la sucursal" };
  }
}

/**
 * Mueve stock de la sucursal origen a la destino.
 *
 * **Schema real**: `BranchMovement.branchId` es único (NO source/dest pair).
 * Por eso una transferencia inserta DOS filas:
 *   - `(branchId=origen, movementType=TRANSFER_OUT, quantity=n, reference=MOVE-<opId>)`
 *   - `(branchId=destino, movementType=TRANSFER_IN,  quantity=n, reference=MOVE-<opId>)`
 * Ambas con el mismo `reference` y `performedBy` (patrón libro-contable).
 */
export async function moveStockBetweenBranches(data: unknown) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return { success: false as const, error: auth.error };

    const validatedData = moveStockSchema.parse(data);
    const { productId, sourceBranchId, destBranchId, quantity, performedBy } =
      validatedData;

    const result = await prisma.$transaction(async (tx) => {
      // 1. Verificar branches activas
      const [sourceBranch, destBranch] = await Promise.all([
        tx.branch.findFirst({
          where: { id: sourceBranchId, isActive: true },
          select: { id: true },
        }),
        tx.branch.findFirst({
          where: { id: destBranchId, isActive: true },
          select: { id: true },
        }),
      ]);
      if (!sourceBranch) {
        throw new Error("Sucursal de origen inactiva o inexistente");
      }
      if (!destBranch) {
        throw new Error("Sucursal de destino inactiva o inexistente");
      }

      // 2. Verificar producto activo
      const product = await tx.product.findUnique({
        where: { id: productId },
        select: { id: true, active: true, name: true },
      });
      if (!product) {
        throw new Error("Producto no encontrado");
      }

      // 3. Verificar stock disponible en origen e invariante de no-negativo
      const invSource = await tx.branchInventory.findUnique({
        where: {
          branchId_productId: { branchId: sourceBranchId, productId },
        },
      });
      const sourceStock = invSource?.stock ?? 0;
      const newSourceStock = sourceStock - quantity;
      if (newSourceStock < 0) {
        throw new Error(
          `Stock insuficiente en origen. Disponible: ${sourceStock}, Requerido: ${quantity}`
        );
      }

      // 3b. R1: una unidad reservada por un pedido no sale de su sucursal.
      await verificarDisponible(tx, {
        branchId: sourceBranchId,
        items: [{ productId, cantidad: quantity }],
        accion: "el movimiento",
        lugar: " en origen",
      });

      // 4. Stock destino (si no existe row aún, será 0 + quantity)
      const invDest = await tx.branchInventory.findUnique({
        where: {
          branchId_productId: { branchId: destBranchId, productId },
        },
      });
      const destStock = invDest?.stock ?? 0;
      const newDestStock = destStock + quantity;

      // 5. Actualizar BranchInventory (source y dest)
      await tx.branchInventory.upsert({
        where: {
          branchId_productId: { branchId: sourceBranchId, productId },
        },
        create: { branchId: sourceBranchId, productId, stock: newSourceStock },
        update: { stock: newSourceStock },
      });
      await tx.branchInventory.upsert({
        where: {
          branchId_productId: { branchId: destBranchId, productId },
        },
        create: { branchId: destBranchId, productId, stock: newDestStock },
        update: { stock: newDestStock },
      });

      // 6. Insertar DOS BranchMovement rows (libro-contable)
      const reference = `MOVE-${Date.now()}`;
      await tx.branchMovement.create({
        data: {
          productId,
          branchId: sourceBranchId,
          movementType: "TRANSFER_OUT",
          quantity,
          reference,
          performedBy,
        },
      });
      await tx.branchMovement.create({
        data: {
          productId,
          branchId: destBranchId,
          movementType: "TRANSFER_IN",
          quantity,
          reference,
          performedBy,
        },
      });

      return {
        productId,
        reference,
        sourceBranchId,
        destBranchId,
        quantity,
        newSourceStock,
        newDestStock,
      };
    });

    revalidatePath("/inventario");
    revalidatePath("/movimientos");
    return { success: true, data: parseObject(result) };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return {
        success: false,
        error: error.issues.map((e) => e.message).join(", "),
      };
    }
    if (error instanceof Error && error.message.includes("Stock insuficiente")) {
      return { success: false, error: error.message };
    }
    if (error instanceof Error && error.message.includes("inactiva")) {
      return { success: false, error: error.message };
    }
    if (error instanceof Error && error.message.includes("no encontrado")) {
      return { success: false, error: error.message };
    }
    console.error("Error moving stock between branches:", error);
    return { success: false, error: "Error al mover stock entre sucursales" };
  }
}

/**
 * Cantidad total por producto: el stock de la sucursal es la suma de sus
 * combinaciones (S3), así que las escrituras por lote de `BranchInventory` van
 * por producto y los movimientos van por combinación.
 */
const totalesPorProducto = (items: Array<{ productId: number; quantity: number }>) => {
  const totales = new Map<number, number>();
  for (const item of items) {
    totales.set(item.productId, (totales.get(item.productId) ?? 0) + item.quantity);
  }
  return [...totales].map(([productId, quantity]) => ({ productId, quantity }));
};

/**
 * Mueve un LOTE de productos (con cantidades distintas) entre dos sucursales
 * en UNA operación atómica dentro de un único `$transaction`.
 * *
 * Duplicación controlada del patrón de `moveStockBetweenBranches` (mismos
 * mensajes, mismo formato `MOVE-<ts>`) para NO tocar la action single-product
 * existente. Verifica TODOS los ítems (sucursales activas, productos activos,
 * stock origen) ANTES de la primera escritura; cualquier throw aborta la
 * transacción con rollback total. Las escrituras van en lote (una sentencia por
 * lado), no una por producto: ver `ADJUST_STOCK_TRANSACTION_TIMEOUT_MS`.
 */
export async function moveStockBatchBetweenBranches(data: unknown) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return { success: false as const, error: auth.error };

    const parsed = moveStockBatchSchema.parse(data);
    const { sourceBranchId, destBranchId, items, performedBy } = parsed;

    const result = await prisma.$transaction(async (tx) => {
      // 1. Verificar sucursales activas
      const [sourceBranch, destBranch] = await Promise.all([
        tx.branch.findFirst({
          where: { id: sourceBranchId, isActive: true },
          select: { id: true, name: true, code: true },
        }),
        tx.branch.findFirst({
          where: { id: destBranchId, isActive: true },
          select: { id: true, name: true, code: true },
        }),
      ]);
      if (!sourceBranch) {
        throw new Error("Sucursal de origen inactiva o inexistente");
      }
      if (!destBranch) {
        throw new Error("Sucursal de destino inactiva o inexistente");
      }

      // 2. Verificar productos activos (TODOS)
      const productIds = [...new Set(items.map((i) => i.productId))];
      const totales = totalesPorProducto(items);
      const products = await tx.product.findMany({
        where: { id: { in: productIds }, active: true },
        select: { id: true, name: true, code: true, price: true },
      });
      if (products.length !== productIds.length) {
        const found = new Set(products.map((p) => p.id));
        const missing = productIds.find((id) => !found.has(id));
        throw new Error(`Producto no encontrado o inactivo: ID ${missing}`);
      }
      const nameByProductId = new Map(products.map((p) => [p.id, p.name]));

      // 3. Stocks de origen de TODO el lote en una lectura (sin escribir) + validar
      const originRows = await tx.branchInventory.findMany({
        where: { branchId: sourceBranchId, productId: { in: productIds } },
        select: { productId: true, stock: true },
      });
      const stockOrigen = new Map(originRows.map((fila) => [fila.productId, fila.stock]));
      totales.forEach((item) => {
        const available = stockOrigen.get(item.productId) ?? 0;
        if (available < item.quantity) {
          throw new Error(
            `Stock insuficiente en origen para "${nameByProductId.get(item.productId)}". Disponible: ${available}, Requerido: ${item.quantity}`
          );
        }
      });

      // 3b. R1: el lote entero se cae si alguna unidad está reservada.
      await verificarDisponible(tx, {
        branchId: sourceBranchId,
        items: items.map((item) => ({
          productId: item.productId,
          cantidad: item.quantity,
          talle: item.talle,
          variante: item.variante,
        })),
        accion: "el movimiento",
        lugar: " en origen",
      });

      // 3c. La combinación tiene que existir y alcanzar. `PrendaTalle` es por
      // producto: el traslado no la mueve, solo cambia la sucursal del stock (S3).
      await moverCombinaciones(
        tx,
        items.map((item) => ({
          productId: item.productId,
          cantidad: item.quantity,
          talle: item.talle,
          variante: item.variante,
        }))
      );

      // 4. reference común a TODO el lote
      const reference = `MOVE-${Date.now()}`;

      // 5. Una sentencia por lado. Con un viaje por producto, 31 ítems agotaban
      // el presupuesto de la transacción (ver `ADJUST_STOCK_TRANSACTION_TIMEOUT_MS`).
      // Origen: decremento condicional, mismo criterio que registerSale: solo
      // descuenta si hay stock suficiente, así no queda stock negativo.
      const lote = totales.map(
        (item) => Prisma.sql`(${item.productId}::int, ${item.quantity}::int)`
      );
      const descontadas = await tx.$executeRaw`
        UPDATE "BranchInventory" AS bi
        SET "stock" = bi."stock" - lote."quantity", "lastUpdated" = NOW()
        FROM (VALUES ${Prisma.join(lote)}) AS lote("productId", "quantity")
        WHERE bi."branchId" = ${sourceBranchId}::int
          AND bi."productId" = lote."productId"
          AND bi."stock" >= lote."quantity"
      `;
      if (descontadas !== totales.length) {
        // Camino raro (una fila no alcanzaba): una lectura para nombrar el producto.
        const filas = await tx.branchInventory.findMany({
          where: { branchId: sourceBranchId, productId: { in: productIds } },
          select: { productId: true, stock: true, product: { select: { name: true } } },
        });
        const stockPorId = new Map(filas.map((fila) => [fila.productId, fila]));
        const sinStock = totales.find(
          (item) => (stockPorId.get(item.productId)?.stock ?? 0) < item.quantity
        );
        const nombre = sinStock
          ? (stockPorId.get(sinStock.productId)?.product.name ?? sinStock.productId)
          : "el lote";
        const disponible = sinStock ? (stockPorId.get(sinStock.productId)?.stock ?? 0) : 0;
        throw new Error(
          `Stock insuficiente en origen para "${nombre}". Disponible: ${disponible}, Requerido: ${sinStock?.quantity ?? 0}`
        );
      }

      // Destino: alta o suma de todo el lote en una sentencia. `lastUpdated` es
      // @updatedAt: en SQL crudo se escribe a mano, así que la fila lleva NOW().
      const loteDestino = totales.map(
        (item) =>
          Prisma.sql`(${destBranchId}::int, ${item.productId}::int, ${item.quantity}::int, NOW())`
      );
      await tx.$executeRaw`
        INSERT INTO "BranchInventory" ("branchId", "productId", "stock", "lastUpdated")
        VALUES ${Prisma.join(loteDestino)}
        ON CONFLICT ("branchId", "productId")
        DO UPDATE SET
          "stock" = "BranchInventory"."stock" + EXCLUDED."stock",
          "lastUpdated" = NOW()
      `;

      // Los 2 movimientos por ítem (combinación incluida), en una sola escritura.
      await tx.branchMovement.createMany({
        data: items.flatMap((item) => [
          {
            productId: item.productId,
            branchId: sourceBranchId,
            movementType: "TRANSFER_OUT",
            talle: item.talle ?? null,
            variante: item.variante ?? null,
            quantity: item.quantity,
            reference,
            performedBy,
          },
          {
            productId: item.productId,
            branchId: destBranchId,
            movementType: "TRANSFER_IN",
            talle: item.talle ?? null,
            variante: item.variante ?? null,
            quantity: item.quantity,
            reference,
            performedBy,
          },
        ]),
      });

      // Saldos finales de las dos sucursales en una sola lectura (sin N+1).
      const filasFinales = await tx.branchInventory.findMany({
        where: {
          branchId: { in: [sourceBranchId, destBranchId] },
          productId: { in: productIds },
        },
        select: { branchId: true, productId: true, stock: true },
      });
      const stockFinal = new Map(
        filasFinales.map((fila) => [`${fila.branchId}:${fila.productId}`, fila.stock])
      );
      const itemResults = items.map((item) => ({
        productId: item.productId,
        quantity: item.quantity,
        newSourceStock: stockFinal.get(`${sourceBranchId}:${item.productId}`) ?? 0,
        newDestStock: stockFinal.get(`${destBranchId}:${item.productId}`) ?? 0,
      }));

      // El comprobante es el snapshot que viaja al cliente: se tipa como la
      // interfaz (`branchId` y `productId` son el contrato aditivo de S1/S5) y no
      // como literal de esta función.
      const receipt: StockMovementReceipt = {
        movementType: "TRANSFER",
        branchId: destBranchId,
        date: new Date().toISOString(),
        branchName: destBranch.name,
        branchCode: destBranch.code,
        sourceBranchName: sourceBranch.name,
        sourceBranchCode: sourceBranch.code,
        reference,
        rows: itemResults.map((item) => {
          const product = products.find((p) => p.id === item.productId)!;
          return {
            productId: item.productId,
            code: product.code, name: product.name, price: Number(product.price),
            quantity: item.quantity, stock: item.newDestStock, sourceStock: item.newSourceStock,
          };
        }),
      };

      return {
        reference,
        sourceBranchId,
        destBranchId,
        items: itemResults,
        receipt,
      };
    },
      { timeout: ADJUST_STOCK_TRANSACTION_TIMEOUT_MS, maxWait: 10_000 }
    );

    revalidatePath("/inventario");
    revalidatePath("/movimientos");
    return { success: true, data: parseObject(result) };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return {
        success: false,
        error: error.issues.map((e) => e.message).join(", "),
      };
    }
    if (error instanceof Error && error.message.includes("Stock insuficiente")) {
      return { success: false, error: error.message };
    }
    if (error instanceof Error && error.message.includes("inactiva")) {
      return { success: false, error: error.message };
    }
    if (error instanceof Error && error.message.includes("no encontrado")) {
      return { success: false, error: error.message };
    }
    if (error instanceof Error && error.message.includes("combinación")) {
      return { success: false, error: error.message };
    }
    console.error("Error moving stock batch between branches:", error);
    return { success: false, error: "Error al mover stock entre sucursales" };
  }
}

/**
 * Presupuesto de las transacciones de stock por lote (ajuste y traslado). El
 * default de Prisma son 5 s: con 31 productos, un viaje por ítem (lock +
 * decremento) lo agotaba y el catch devolvía el error genérico (P2028). Mismo
 * criterio que `purchase.ts`.
 */
const ADJUST_STOCK_TRANSACTION_TIMEOUT_MS = STOCK_TRANSACTION_TIMEOUT_MS;

/**
 * ENTRADA o SALIDA de stock de un lote de productos en UNA sucursal: la forma
 * auditable de corregir stock, porque cada línea deja su `BranchMovement`
 * (`ENTRY`/`EXIT`) y el historial del producto lo muestra.
 *
 * Hermana de `moveStockBatchBetweenBranches`, que mueve entre dos sucursales
 * (`TRANSFER_OUT` + `TRANSFER_IN`): acá la sucursal es una sola y el sentido lo
 * da `movementType`.
 */
export async function adjustBranchStockBatch(data: unknown) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return { success: false as const, error: auth.error };

    const { branchId, movementType, items, reference, performedBy } =
      adjustStockBatchSchema.parse(data);

    const result = await prisma.$transaction(
      async (tx) => {
        const branch = await tx.branch.findFirst({
          where: { id: branchId, isActive: true },
          select: { id: true, name: true, code: true },
        });
        if (!branch) {
          throw new Error("Sucursal inválida o inactiva");
        }

        // R1 (ADR §2.2): una SALIDA no puede llevarse unidades reservadas por un
        // pedido. Va antes de la primera escritura, así el lote no queda a medias.
        // La ENTRADA no mira reservas: nunca saca stock.
        if (movementType === "EXIT") {
          await verificarDisponible(tx, {
            branchId,
            items: items.map((item) => ({
              productId: item.productId,
              cantidad: item.quantity,
              talle: item.talle,
              variante: item.variante,
            })),
            accion: "el ajuste",
          });
        }

        // S3/S4: el stock de la sucursal es la suma de las combinaciones, así que
        // el ajuste mueve la combinación (y la exige si la prenda tiene talles).
        await moverCombinaciones(
          tx,
          items.map((item) => ({
            productId: item.productId,
            cantidad: item.quantity,
            talle: item.talle,
            variante: item.variante,
          })),
          { signo: movementType === "ENTRY" ? 1 : -1 }
        );

        // Una sola sentencia para todo el lote: con un viaje por producto, 31
        // ítems agotaban el presupuesto de la transacción (ver el comentario de
        // `ADJUST_STOCK_TRANSACTION_TIMEOUT_MS`). Va por producto: dos
        // combinaciones del mismo producto no pueden ser dos filas de `VALUES`
        // en el mismo `UPDATE`/`INSERT`.
        const totales = totalesPorProducto(items);
        const lote = totales.map(
          (item) => Prisma.sql`(${branchId}::int, ${item.productId}::int, ${item.quantity}::int)`
        );
        if (movementType === "ENTRY") {
          // `lastUpdated` es @updatedAt: en SQL crudo se escribe a mano, así que la
          // fila lleva un cuarto valor (NOW()) además de sucursal, producto y stock.
          const loteConFecha = totales.map(
            (item) =>
              Prisma.sql`(${branchId}::int, ${item.productId}::int, ${item.quantity}::int, NOW())`
          );
          await tx.$executeRaw`
            INSERT INTO "BranchInventory" ("branchId", "productId", "stock", "lastUpdated")
            VALUES ${Prisma.join(loteConFecha)}
            ON CONFLICT ("branchId", "productId")
            DO UPDATE SET
              "stock" = "BranchInventory"."stock" + EXCLUDED."stock",
              "lastUpdated" = NOW()
          `;
        } else {
          // EXIT: decremento condicional, mismo criterio que registerSale: solo
          // descuenta si hay stock suficiente, así no queda stock negativo.
          const descontadas = await tx.$executeRaw`
            UPDATE "BranchInventory" AS bi
            SET "stock" = bi."stock" - lote."quantity", "lastUpdated" = NOW()
            FROM (VALUES ${Prisma.join(lote)}) AS lote("branchId", "productId", "quantity")
            WHERE bi."branchId" = lote."branchId"
              AND bi."productId" = lote."productId"
              AND bi."stock" >= lote."quantity"
          `;
          if (descontadas !== totales.length) {
            // Camino raro (una fila no alcanzaba): una lectura para nombrarla.
            const filas = await tx.branchInventory.findMany({
              where: { branchId, productId: { in: items.map((i) => i.productId) } },
              select: { productId: true, stock: true, product: { select: { name: true } } },
            });
            const stockPorId = new Map(filas.map((fila) => [fila.productId, fila]));
            const sinStock = totales.find(
              (item) => (stockPorId.get(item.productId)?.stock ?? 0) < item.quantity
            );
            throw new Error(
              `Stock insuficiente para "${sinStock ? (stockPorId.get(sinStock.productId)?.product.name ?? sinStock.productId) : "el lote"}" en la sucursal seleccionada`
            );
          }
        }

        // Motivo: la nota del usuario manda; si no hay, se usa el sentido (queda
        // visible en el historial del producto).
        const motivo = reference?.trim()
          ? reference.trim()
          : movementType === "ENTRY"
            ? "ENTRADA"
            : "SALIDA";

        await tx.branchMovement.createMany({
          data: items.map((item) => ({
            productId: item.productId,
            branchId,
            movementType,
            talle: item.talle ?? null,
            variante: item.variante ?? null,
            quantity: item.quantity,
            reference: motivo,
            performedBy,
          })),
        });

        // Stock resultante de todo el lote en una sola lectura (sin N+1).
        const stockFinal = await tx.branchInventory.findMany({
          where: { branchId, productId: { in: items.map((i) => i.productId) } },
          select: { productId: true, stock: true, product: { select: { code: true, name: true, price: true } } },
        });
        const stockPorProducto = new Map(stockFinal.map((f) => [f.productId, f.stock]));

        // Mismo contrato aditivo que el traslado: sucursal y producto en el snapshot.
        const receipt: StockMovementReceipt = {
          movementType,
          branchId,
          date: new Date().toISOString(),
          branchName: branch.name,
          branchCode: branch.code,
          reference: motivo,
          rows: items.map((item) => {
            const row = stockFinal.find((f) => f.productId === item.productId)!;
            return {
              productId: item.productId,
              code: row.product.code, name: row.product.name, price: Number(row.product.price),
              quantity: item.quantity, stock: row.stock,
            };
          }),
        };

        return {
          branchId,
          movementType,
          reference: motivo,
          receipt,
          items: items.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
            newStock: stockPorProducto.get(item.productId) ?? 0,
          })),
        };
      },
      { timeout: ADJUST_STOCK_TRANSACTION_TIMEOUT_MS, maxWait: 10_000 }
    );

    revalidatePath("/inventario");
    revalidatePath("/movimientos");
    return { success: true, data: parseObject(result) };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return {
        success: false,
        error: error.issues.map((e) => e.message).join(", "),
      };
    }
    if (error instanceof Error && error.message.includes("Stock insuficiente")) {
      return { success: false, error: error.message };
    }
    if (error instanceof Error && error.message.includes("combinación")) {
      return { success: false, error: error.message };
    }
    if (error instanceof Error && error.message.includes("inactiva")) {
      return { success: false, error: error.message };
    }
    console.error("Error adjusting branch stock batch:", error);
    return { success: false, error: "Error al ajustar el stock de la sucursal" };
  }
}

/**
 * Lista BranchMovement con filtros (branchId, productId, fechas).
 * Incluye join de Branch y Product para mostrar nombres en la tabla.
 */
export async function getBranchMovements(filters?: unknown) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return { success: false as const, error: auth.error };

    const opts = getMovementsFiltersSchema.parse(filters ?? {});
    const where: Record<string, unknown> = {};
    if (opts.branchId) where.branchId = opts.branchId;
    if (opts.productId) where.productId = opts.productId;
    if (opts.startDate || opts.endDate) {
      where.createdAt = {};
      if (opts.startDate) {
        (where.createdAt as Record<string, Date>).gte = new Date(opts.startDate);
      }
      if (opts.endDate) {
        (where.createdAt as Record<string, Date>).lte = new Date(opts.endDate);
      }
    }

    const movements = await prisma.branchMovement.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        branch: { select: { id: true, name: true } },
        product: { select: { id: true, name: true } },
      },
      take: 200, // límite para no cargar miles; paginación deferred
    });

    return { success: true, data: parseArray(movements) };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return {
        success: false,
        error: error.issues.map((e) => e.message).join(", "),
      };
    }
    console.error("Error fetching branch movements:", error);
    return { success: false, error: "Error al obtener los movimientos" };
  }
}

// ===========================================================================
// Fase 4: Exportación de inventario por sucursal
// ===========================================================================

const getBranchProductsForExportSchema = z.object({
  branchId: z.number().int().positive("Sucursal inválida"),
});

/**
 * Obtiene los productos con stock (>0) en una sucursal, proyectados como
 * ProductRow[] (code, name, stock, price) ordenados por código (S4).
 * Útil para el paso 2 del wizard de exportación.
 */
export async function getBranchProductsForExport(data: unknown) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return { success: false as const, error: auth.error };

    const { branchId } = getBranchProductsForExportSchema.parse(data);

    const inventory = await prisma.branchInventory.findMany({
      where: {
        branchId,
        stock: { gt: 0 },
        // Solo activos: el catálogo que se imprime no muestra dados de baja (S5).
        product: { active: true },
      },
      select: {
        stock: true,
        product: {
          select: { id: true, code: true, name: true, price: true, updatedAt: true },
        },
      },
      orderBy: { product: { name: "asc" } },
    });

    // Prisma no ordena natural por el sufijo numérico: se ordena en memoria.
    const rows: ExportProductRow[] = sortProducts(
      inventory.map((inv) => ({
        id: inv.product.id,
        code: inv.product.code,
        name: inv.product.name,
        stock: inv.stock,
        price: Number(inv.product.price),
        updatedAt: inv.product.updatedAt?.toISOString() ?? null,
      }))
    );

    return { success: true, data: rows };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return {
        success: false,
        error: error.issues.map((e) => e.message).join(", "),
      };
    }
    console.error("Error fetching products for export:", error);
    return {
      success: false,
      error: "Error al obtener los productos para exportar",
    };
  }
}

/**
 * Genera el PDF de inventario de una sucursal.
 * Valida que la sucursal exista y que TODOS los productos seleccionados
 * pertenezcan a esa sucursal con stock > 0 (re-validación server-side).
 * Si algún producto no cumple la pertenencia, rechaza SIN generar el PDF.
 */
export async function exportBranchProductsPdf(data: unknown) {
  try {
    const auth = await requireAdmin();
    if (!auth.ok) return { success: false as const, error: auth.error };

    const { branchId, selectedProductIds, sortBy } = exportBranchPdfSchema.parse(data);

    const branch = await prisma.branch.findUnique({
      where: { id: branchId },
      select: { code: true, name: true },
    });
    if (!branch) {
      return { success: false, error: "Sucursal no encontrada" };
    }

    const inventory = await prisma.branchInventory.findMany({
      where: {
        branchId,
        productId: { in: selectedProductIds },
        stock: { gt: 0 },
        // Re-validación: un producto desactivado no se imprime aunque venga en
        // la selección (S5).
        product: { active: true },
      },
      select: {
        productId: true,
        stock: true,
        product: {
          select: { code: true, name: true, price: true, updatedAt: true },
        },
      },
    });

    const foundIds = new Set(inventory.map((inv) => inv.productId));
    const hasInvalid = selectedProductIds.some((id) => !foundIds.has(id));
    if (hasInvalid) {
      return {
        success: false,
        error: "Algunos productos no pertenecen a la sucursal",
      };
    }

    // El orden del PDF es el que eligió el usuario en el wizard (S4).
    const rows: Array<ProductRow & { updatedAt?: Date }> = sortProducts(
      inventory.map((inv) => ({
        code: inv.product.code,
        name: inv.product.name,
        stock: inv.stock,
        price: Number(inv.product.price),
        updatedAt: inv.product.updatedAt,
      })),
      sortBy
    );

    const exportedAt = new Date();
    const pdfBase64 = await generateProductsPdf(rows, {
      branchName: branch.name,
      branchCode: branch.code,
      date: exportedAt,
    });
    const filename = buildExportFileName(branch.code, exportedAt);

    return { success: true, data: { pdfBase64, filename } };
  } catch (error) {
    if (error instanceof z.ZodError) {
      return {
        success: false,
        error: error.issues.map((e) => e.message).join(", "),
      };
    }
    console.error("Error exporting branch inventory:", error);
    return { success: false, error: "Error al exportar el inventario" };
  }
}
