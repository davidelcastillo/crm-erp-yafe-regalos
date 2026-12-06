# Stock por combinación (talle + variante)

Hoy el stock se mueve por producto y cantidad; con prendas que tienen talles distintos (pollera talle 20 y 24) el movimiento y la venta no registran qué combinación sale.

## Specs

S1. «hay N cantidades de prendas las cuales pueden tener talles distintos» — una prenda puede tener varias combinaciones, cada una con su stock.

S2. «si yo por ejemplo tengo de una pollera en talle 20 y 24 y quiero hacer el movimiento de stock entre sucursales, actualmente solo me deja seleccionar la cantidad pero no me pregunta que talles son» — entrada/salida, traslado entre sucursales y venta deben pedir la **combinación** y la cantidad **por combinación**.

S3. El stock por sucursal sigue siendo la **suma** de sus combinaciones: el total no cambia, cambia de dónde se descuenta.

S4. Ninguna validación queda más laxa: combinación inexistente o insuficiente se rechaza nombrando producto y combinación con Disponible/Requerido. Prenda sin talles = comportamiento actual intacto (talle/variante nulos).

## Tasks

| ID | S# | Ruta | Estado |
|---|---|---|---|
| T1 | S1, S3 | Esquema: `talle`/`variante` en `SaleItem` y `BranchMovement` | hecho (`prisma validate` OK) |
| T2 | S1, S4 | Servidor: lectura de combinaciones + movimientos y ventas por combinación + R1 por combinación | hecho (`68d388b`) |
| T3 | S2 | UI: entrada/salida, traslado y venta piden cantidad por combinación | hecho (StockAdjustmentModal, MoveStockModal, AddSaleButton) |
| T4 | S3, S4 | Verificación contra Postgres real de descuentos por combinación | hecho (27/27 integración, 92/92 unitarias, tsc 0) |

## Log

L1 (dueño, textual): «Duda, como se manejan actualmente el stock cuando hago un ingreso/egreso, movimiento de stock cuando se tratan de prendas? porque como sabemos hay N cantidades de prendas las cuales pueden tener talles distintos, y si yo por ejemplo tengo de una pollera en talle 20 y 24 y quiero hacer el movimiento de stock entre sucursales, actualmente solo me deja seleccionar la cantidad pero no me pregunta que talles son, como podemos ver eso?»

L2 (dueño): «OKEY» — autoriza la unidad como cambio aparte.

L3: causa del bug de 31 ítems = transacción interactiva con ~2 viajes por ítem y timeout de 5 s (P2028). Arreglado con SQL en lote + 20 s en `adjustBranchStockBatch` (`0927dc8`) y `moveStockBatchBetweenBranches` (`ebd7e1b`).

L4: T2 y T3 cerrados. Cómo se ve el selector: «Elegí la cantidad de cada talle. El stock por talle es el total del producto, no de esta sucursal.» con una línea por combinación (stock en «N u.» e input de 44px+).

L5: deudas detectadas y NO resueltas: (a) `PrendaTalle` guarda stock por producto, no por sucursal; (b) `purchase.ts`, `moveStockBetweenBranches` y `assignStockToBranch` mueven stock sin tocar `PrendaTalle`; (c) `PedidoItem` no tiene talle, así que cobrar un pedido de prenda con talles deja el movimiento con talle nulo y la combinación desincronizada.
