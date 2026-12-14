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
| T5 | S4 | Venta de ~30 ítems con prendas con talles falla: `registerSale` sin timeout y con viajes por producto/combinación | hecho |
| T6 | S4 | Cierre de control de stock (`stockControl.ts:328`): bucle por ítem sin presupuesto de transacción | hecho |

## Log

L1 (dueño, textual): «Duda, como se manejan actualmente el stock cuando hago un ingreso/egreso, movimiento de stock cuando se tratan de prendas? porque como sabemos hay N cantidades de prendas las cuales pueden tener talles distintos, y si yo por ejemplo tengo de una pollera en talle 20 y 24 y quiero hacer el movimiento de stock entre sucursales, actualmente solo me deja seleccionar la cantidad pero no me pregunta que talles son, como podemos ver eso?»

L2 (dueño): «OKEY» — autoriza la unidad como cambio aparte.

L3: causa del bug de 31 ítems = transacción interactiva con ~2 viajes por ítem y timeout de 5 s (P2028). Arreglado con SQL en lote + 20 s en `adjustBranchStockBatch` (`0927dc8`) y `moveStockBatchBetweenBranches` (`ebd7e1b`).

L4: T2 y T3 cerrados. Cómo se ve el selector: «Elegí la cantidad de cada talle. El stock por talle es el total del producto, no de esta sucursal.» con una línea por combinación (stock en «N u.» e input de 44px+).

L5: deudas detectadas y NO resueltas: (a) `PrendaTalle` guarda stock por producto, no por sucursal; (b) `purchase.ts`, `moveStockBetweenBranches` y `assignStockToBranch` mueven stock sin tocar `PrendaTalle`; (c) `PedidoItem` no tiene talle, así que cobrar un pedido de prenda con talles deja el movimiento con talle nulo y la combinación desincronizada.

L6 (dueño, textual): «hoy me ocurrio un error mientras cargaba una venta de aprox 30 productos que incluia varias prendas con talles y quizas sea por eso, adicional nose porque en movimientos ventas y demas, cuando selecciono una prenda para ponerle el talle, me sale como si habria 2 unidades pero en inventarios me sale 1 unidad»

L7: causa sospechada de la venta: `sale.ts:124` abre la transacción sin timeout (5 s) y hace un lock por producto (`verificarDisponible`) y un `updateMany` por combinación (`moverCombinaciones`, `reserva.ts:198`). Las 2 unidades vs 1: `PrendaTalle` es por producto (todo el sistema) y el inventario muestra `BranchInventory` por sucursal (deuda L5-a).

L8: causa CONFIRMADA con los logs de producción de Vercel (3 reintentos de `POST /ventas`): `prisma.branchInventory.updateMany(): Transaction API error: Transaction not found` = la transacción interactiva venció a los 5 s. Arreglo: presupuesto de 20 s en venta, pedido y compra, y descuento de `BranchInventory` y `PrendaTalle` en una sentencia por lote con guarda. Viajes con 30 ítems: 78 → 40 (quedan 30 locks por producto por R1). RED/GREEN contra Postgres real (sale.movements, 4/4) y 6 suites de integración 32/32.

L9: pendiente con el mismo defecto: `stockControl.ts:328` (cierre de control de stock, bucle por ítem sin presupuesto) y `purchase.ts:50` (un upsert por ítem).

L10 (dueño, textual): «Anda subiendo eso a produccion y mientras arreglemeos el cierre de control de stock». Venta de 30 ítems subida (`5cbefec`).

L11: T6 hecho. El cierre ya tenía `timeout: 30_000`; el defecto eran los viajes por ítem (50 upserts + 50 creates + 25 locks para 50 aceptados). Ahora 6 sentencias, presupuesto compartido de 20 s. `verificarDisponible` toma los locks de R1 en un solo viaje (lo usan también venta e inventario). Verificado contra Postgres real: 4 suites 19/19; unitarias 139/139; tsc y eslint 0.
