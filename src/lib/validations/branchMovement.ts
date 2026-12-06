// src/lib/validations/branchMovement.ts
import { z } from "zod";

/**
 * Schema para mover stock entre sucursales.
 *
 * El `performedBy` es un String en el schema (no FK a User); usar el user id
 * corto o email del server context. El `refine` garantiza origen ≠ destino.
 */
export const moveStockSchema = z
  .object({
    productId: z.number().int().positive("Producto inválido"),
    sourceBranchId: z.number().int().positive("Sucursal origen requerida"),
    destBranchId: z.number().int().positive("Sucursal destino requerida"),
    quantity: z.number().int().positive("La cantidad debe ser mayor a 0"),
    performedBy: z.string().min(1, "El responsable es requerido").max(100),
  })
  .refine((d) => d.sourceBranchId !== d.destBranchId, {
    message: "Las sucursales de origen y destino deben ser distintas",
    path: ["destBranchId"],
  });

/**
 * Schema para asignar/ajustar stock en una sucursal (upsert).
 */
export const assignStockSchema = z.object({
  productId: z.number().int().positive("Producto inválido"),
  branchId: z.number().int().positive("Sucursal inválida"),
  quantity: z.number().int("La cantidad debe ser un entero"),
  performedBy: z.string().min(1, "El responsable es requerido").max(100).optional(),
});

/**
 * Filtros para consultar movimientos por sucursal/producto/fechas.
 */
export const getMovementsFiltersSchema = z.object({
  branchId: z.number().int().positive().optional(),
  productId: z.number().int().positive().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
});

export type MoveStockValues = z.infer<typeof moveStockSchema>;
export type AssignStockValues = z.infer<typeof assignStockSchema>;
export type GetMovementsFilters = z.infer<typeof getMovementsFiltersSchema>;

/**
 * Combinación de un ítem (talle + variante), cuando la prenda tiene talles: es
 * la clave de `PrendaTalle`, donde vive el stock de cada combinación. Vacía o
 * ausente = producto sin talles, comportamiento de siempre.
 */
const talleSchema = z
  .string()
  .trim()
  .max(20, "Máximo 20 caracteres")
  .nullish()
  .transform((valor) => (valor ? valor : undefined));

const varianteSchema = z
  .string()
  .trim()
  .max(40, "La variante es muy larga")
  .nullish()
  .transform((valor) => (valor ? valor : undefined));

const itemLoteSchema = z.object({
  productId: z.number().int().positive("Producto inválido"),
  quantity: z.number().int().positive("La cantidad debe ser mayor a 0"),
  talle: talleSchema,
  variante: varianteSchema,
});

/** La clave de la fila es producto + talle + variante: repetirla duplica el stock. */
const combinacionesUnicas = (items: Array<z.infer<typeof itemLoteSchema>>) =>
  new Set(
    items.map((item) => JSON.stringify([item.productId, item.talle ?? "", item.variante ?? ""]))
  ).size === items.length;

/**
 * Schema para mover un LOTE de productos (con cantidades distintas) entre dos
 * sucursales en una única operación atómica. Aditivo: no modifica
 * `moveStockSchema`/`assignStockSchema`.
 */
export const moveStockBatchSchema = z
  .object({
    sourceBranchId: z.number().int().positive("Sucursal origen requerida"),
    destBranchId: z.number().int().positive("Sucursal destino requerida"),
    items: z
      .array(itemLoteSchema)
      .min(1, "Seleccioná al menos un producto")
      .refine(combinacionesUnicas, {
        message: "No se permiten productos duplicados en el lote",
      }),
    performedBy: z.string().min(1, "El responsable es requerido").max(100),
  })
  .refine((d) => d.sourceBranchId !== d.destBranchId, {
    message: "Las sucursales de origen y destino deben ser distintas",
    path: ["destBranchId"],
  });

export type MoveStockBatchValues = z.infer<typeof moveStockBatchSchema>;

/**
 * Schema para registrar ENTRADA o SALIDA de stock de un LOTE de productos en UNA
 * sucursal (ajuste auditable). Hermana de `moveStockBatchSchema`: acá no hay
 * sucursal destino, el sentido lo da `movementType`.
 */
export const adjustStockBatchSchema = z.object({
  branchId: z.number().int().positive("Sucursal inválida"),
  movementType: z.enum(["ENTRY", "EXIT"]),
  items: z
    .array(itemLoteSchema)
    .min(1, "Seleccioná al menos un producto")
    .refine(combinacionesUnicas, {
      message: "No se permiten productos duplicados en el lote",
    }),
  reference: z.string().trim().max(200).optional(),
  performedBy: z.string().min(1, "El responsable es requerido").max(100),
});

export type AdjustStockBatchValues = z.infer<typeof adjustStockBatchSchema>;
