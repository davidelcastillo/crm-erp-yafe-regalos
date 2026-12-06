# Centralizar sucursales y canales de venta

Cada módulo resolvió por su cuenta "traer sucursales" y "traer canales", y por eso un formulario anda y otro no. El dueño pidió una sola fuente de verdad.

## Specs

S1. «cuando quiero crear un producto no me salen las sucursales activas pero en las demás formas de crear si».

S2. «tratemos de quitar toda la redundancia que haya podido quedar con todos los desarrollos que hicimos, que todo sea más centralizado y no hacer que cada modulo nuevo haga sus funciones de 0 sino despues al cambiar algo, lo que ya estaba hecho se queda asi porque es distinto».

S3. «en producción no me salen los canales de ventas, o no estan concetados correctamente con lo que ya tenemos».

## Causas observadas

- S1: `ProductForm` ignora la prop `branches` que sí usan `PrendaForm` y `BulkProductForm` y hace un `getBranchOptions()` propio en un `useEffect` cuyo fallo se traga en silencio (`ProductForm.tsx:269` con `catch` que solo hace `console.error`). Cuatro caminos distintos leen sucursales: `BranchContext.tsx:104`, `inventario/page.tsx:217`, `BranchFilterDropdown.tsx:59`, `ProductForm.tsx:269`.
- S3: `CanalVenta` es una tabla sin UI ni seed ejecutable en remoto (`seed-prenda-taxonomies.mjs` se niega fuera de localhost y `createCanalVenta` no tiene consumidor). Además el vocabulario está duplicado: tabla `CanalVenta`, `CANALES_PUBLICACION` en `src/lib/validations/prenda.ts:12`, y `CANAL_WEB` repetido en `prenda.ts:19` y `vidriera.ts:24`. `Sale` no tiene canal: el dashboard lo deriva de `pedido.canal.name ?? branch.name`, mezclando sucursal con canal.

## Tasks

| ID | S# | Ruta | Estado |
|---|---|---|---|
| T1 | S1, S2 | Sucursales: una sola lectura compartida; `ProductForm` la recibe por prop y deja de hacer fetch propio con error silencioso | pendiente |
| T2 | S2 | Canales: una sola constante de canales; `CanalVenta` deja de estar duplicado | pendiente |
| T3 | S3 | Canales en producción: UI para crear/activar canales + decisión de producto sobre la venta directa | pendiente |
| T4 | S1 | Verificación: abrir el alta simple en localhost y ver la lista de sucursales activas | pendiente |

## Log

L1 (dueño, textual): «no esta rl localhost aun abierto, te respondes: 1. Si lo ideal seria tener el stock x talle x sucursal, ya que estamos metamos variante (color la mas normal) para que quede todo listo para el ecommerce, agreguemoslo tambien en los forms para crear una o mas prendas. Por aparte a esto, en producción no me salen los canales de ventas, o no estan concetados correctamente con lo que ya tenemos, tambien cuando quiero crear un producto no me salen las sucursales activas pero en las demas formas de crear si, tratemos de quitar toda la redundancia que haya podido quedar con todos los desarrollos que hicimos, que todo sea más centralizado y no hacer que cada modulo nuevo haga sus funciones de 0 sino despues al cambiar algo, lo que ya estaba hecho se queda asi porque es distinto»

L2: el stock por talle × sucursal × variante queda como unidad aparte (documento `odd/tasks/stock-por-combinacion.md`), después de los bugs.
