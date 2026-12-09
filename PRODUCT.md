# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Dueño/encargado de Polkaliñas: una sola persona que atiende el mostrador y, al mismo tiempo, carga compras, ventas, stock, deudas de clientes y movimientos desde el celular (Android), de pie y con apuro. No hay un equipo con roles separados en uso real.

Público secundario: quien mira el catálogo público de la sucursal, sin login, en el mismo celular.

## Product Purpose

Sistema de gestión comercial de Polkaliñas: inventario por sucursal, productos y categorías, compras, ventas y pagos, clientes y deudas, movimientos, caja, dashboard y un catálogo externo de solo lectura.

Existe para que el negocio sepa qué tiene, qué vendió y quién le debe, sin planillas paralelas ni memoria. Éxito = el dueño registra una operación en el mostrador en segundos y puede confiar en el número que ve después.

## Positioning

Un solo sistema que une stock real por sucursal, ventas con descuento de stock, deudas por cliente y un catálogo público opt-in del mismo inventario. La copia barata es el catálogo o el punto de venta por separado: acá el catálogo público no es una tienda aparte, es una vista de solo lectura del inventario real y solo se publica cuando la sucursal es existente, activa y `isPublic=true`.

## Operating Context

- Uso principal en el celular, en el mostrador, durante la atención. Escritorio es secundario.
- Trabajo con una sola sucursal real hoy; el multi-sucursal está construido y es preparación, no rutina diaria.
- Los datos viven en PostgreSQL (Supabase) vía Prisma; los tests que escriben datos corren contra una base local aislada en Docker, nunca contra un proyecto remoto.
- Flujo de trabajo del repositorio: ODD (Organic Driven Development), con documento en `odd/tasks/<feature>.md`, espejo en Engram (proyecto `seguimientos-compras`) y preguntas de alcance por bug antes de implementar.
- Migraciones Prisma, reparaciones de datos y operaciones Supabase/Vercel requieren autorización explícita y respaldo.

## Capabilities and Constraints

Confirmado en el repositorio:

- Inventario por sucursal (`BranchInventory`), productos y categorías, con búsqueda unificada server-side.
- Compras con múltiples ítems, ventas con validación de stock, pedidos y pagos, movimientos de sucursal y de caja, cierre de caja, control de stock.
- Clientes y deudas por cliente, con registro de pagos.
- Dashboard con selector de período (7/30/90 días o personalizado) y de sucursal.
- Catálogo público de solo lectura por sucursal, opt-in vía `isPublic=true`; exportación del inventario a PDF.
- Prendas con taxonomías propias (talle, categoría, condición, estilo, medidas) y variantes.
- Stack: Next.js 16 (App Router), React 19, TypeScript 5, Prisma 6, PostgreSQL/Supabase, Tailwind 4, Zod 4, Recharts, SweetAlert2, pdf-lib, motion.
- Rutas internas exigen sesión + rol `admin`; una redirección del proxy no autoriza una mutación. El catálogo público reemplaza al login antiguo `branch_user` con verificación en la acción, no ocultando un enlace.

Restricciones y pendientes:

- RLS y permisos de la Data API de Supabase se comprueban en el entorno real: hay advertencias históricas de RLS deshabilitado en producción. Es un pendiente, no un hecho verificado.
- No hay E2E en CI ni migraciones Prisma reproducibles.
- El plan de producto base reutilizable (`docs/base-reutilizable.md`) está explicitamente no implementado: el producto es de un solo comercio.

## Brand Commitments

- El nombre final es **Polkalinas**. "Stark Commerce OS" es nombre interno del software y no debe presentarse como marca de cara al usuario.
- Documentación y conversación en español.
- Existen dos logos propios: `public/polkalina-alt.webp` en la barra cacao del sistema y `public/logo.webp` en el login. La guía visual del proyecto es `DESIGN.md`, que rige UI/CSS y reemplaza al retirado `STYLE.md`.
- Las páginas internas adoptan la cáscara del kit (`polkalinas-html` → `prendas.html`): barra cacao con las secciones Dashboard, Compras, Ventas, Pedidos, Inventario y Reportes, header cacao pegajoso en el celular, la lista dentro de un panel blanco y las acciones de página en dos rellenos —cacao para control y operación, frutilla para impresión y entrega—. Las acciones propias de una sección (Caja; Stock, Imprimir e Inactivos) cuelgan de su sección como submenú siempre visible, sin chevron, solo en escritorio, y la barra inferior de navegación deja de verse en escritorio en cuanto la página tiene la cáscara. El orden vertical de cada página es encabezado → buscador → tarjetas de acción (solo celular) → panel con su fila de filtros → lista. `/inventario` es la referencia y `/ventas` la está adoptando; el degradé de marca y el vidrio se retiran a medida que cada página migra.

## Evidence on Hand

- Fotos de prendas y stock reales cargados en la base; catálogo público real por sucursal.
- Ausente y no fabricable: testimonios, reseñas, prensa, clientes citables, métricas públicas, casos de estudio.

## Product Principles

1. El mostrador manda: cada pantalla se resuelve en el celular, de pie, con una mano y con apuro.
2. El número tiene que ser confiable: stock, deuda y caja se validan en la acción, no en la UI.
3. Un solo sistema: el catálogo público es una vista del inventario real, nunca una copia paralela.
4. Nada se borra ni se migra sin autorización explícita y respaldo.
5. Preparado no significa usado: lo construido para varios locales o varios comercios no se presenta como rutina actual.

## Accessibility & Inclusion

Buena práctica móvil, sin estándar formal declarado: contraste suficiente, foco visible, targets táctiles cómodos, texto legible con luz de día y estados de error claros. `DESIGN.md` rige la UI y preserva accesibilidad.
