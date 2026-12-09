# Polish cáscara cacao — migrar las páginas internas al shell del kit

Trabajo con continuidad: la ronda de polish de Polkalinas migró `/inventario` y `/ventas` a la
cáscara cacao (`AppShell`), dejó `DESIGN.md` + `PRODUCT.md` como autoridad visual y **no commiteó**.
Quedan siete páginas internas con el estilo viejo (degradé de marca + vidrio).
Árbol real de los cambios: `D:/SeguimientosCompras/seguimientos-compras` (worktree `main`, sin commit).

## Specs

- **S1** — «los 2 colores estan buenos los implementemos ... Actualicemos ahora el desing.md y el
  product.md con este nuevo estilo tal como esta la pagina de inventario, y intentemos aplicarlo
  ahora en la pagina de ventas a ber como queda».
- **S2** — «que cada card de venta tenga un border asi como los productos tiene en inventario».
- **S3** — «agreguemos al skeleton de carga el sidebar, actualmete no sale en pc».
- **S4** — «Cuando terminen guardemos memoria y guardemos el desing y el product, mañana seguimos
  con las demas paginas que faltan».
- **S5** — «desing sigamos ahora bajo las directrices anteriores con /compras».
- **S6** — «en la carpeta de html hay una nueva carpeta que dice v2 dentro hay html y css de diseño de
  algunas paginas, revisa el sidebar, mira como lo divide por secciones General (Dashboard y
  Notificaciones {En este caso notificaciones nosotros no tenemos) - Ventas (Ventas, Pedidos y Eventos
  {En nuestro caso no esta la seccion de eventos y de ahi sale un submenu como ahora con Movimientos
  de Caja y Cierres de caja) )- Stock (Inventario, Compras, Control de stock {...}, Movimientos de
  stock {...}, Etiqutas {...}) - Negocio (Reportes, Sucursales y Auditoria). Las paginas que no te pase
  aun, ya luego te paso el diseño y me preguntas masomenos como funcionan».
- **S7** — «la de ventas fijate de implementar el color del menu desplegable y si se puede el divisor de
  fechas, es decir dice por ejemplo Jueves 4 de diciembre y todas las ventas de ese dia, hagamos eso si
  se puede, lo demas lo dejemos como ya lo tenemos o vos decis implementar algun cambi que propone el
  html».
- **S8** — «los modales, sigamos con lo de witazard por pasos como tenemos atuclmente pero adoptemos el
  estilo de esos modales, el blur de atras no tan fuerte, los colores, la disposicion de los elementos,
  los colores activos y demas el selector de ingreso y egreso en los modales donde se aplican y el
  resumen en un bolor como amarrillento».
- **S9** — «La pagina de pedidos y dashbora podemos aplicar el estilo que propone en el html».
- **S10** — «Para celulares, propones dejar los iconos actuales y esconder los otros en elmenu
  hamburgesa o quizas decis de poner alguno mas o cambiarlos quizas por prioridad?».

Reglas heredadas que gobiernan cada página migrada (autoridad: `DESIGN.md`, secciones «Shell (cáscara
del sistema)», «Action cards» y «Orden de una página interna»):

- **R1** — Orden de la página: encabezado con `h1` y resumen de datos reales → buscador (si lo hay)
  → banda de ActionCards solo en celular → panel blanco que abre con su fila de filtros y sigue con
  la lista → acción flotante. Los filtros nunca quedan sueltos fuera del panel.
- **R2** — Nada de vidrio ni degradé dentro de una página con la cáscara; tampoco `PageHeader`.
- **R3** — Borde o sombra, nunca las dos: las tarjetas de lista llevan `border border-hairline` y
  ningún sombreado.
- **R4** — El estado de carga dibuja la cáscara real desde el primer frame (sidebar, submenú, header
  cacao) con la forma de lo que va a llegar; jamás un relleno vacío.
- **R5** — La ruta migrada se suma a `RUTAS_CON_NAV_LATERAL` de `BottomNav` (dos navegaciones
  simultáneas no se aceptan).
- **R6** — El resumen de la cáscara son datos reales de la página; durante la carga dice «Cargando…».

## Tasks

| ID | Página | S# | Ruta | Estado | Commit |
| --- | --- | --- | --- | --- | --- |
| T1 | /compras | S5, S2, S3 | `src/app/compras/page.tsx`, `src/app/compras/components/PurchasesList.tsx`, `src/components/BottomNav.tsx` | hecho | — |
| T2 | /productos | S4 | descartado por el dueño | — | — |
| T3 | /clientes | S4 | en curso (L13) | — | — |
| T4 | /reportes | S4 | hecho (L10) | — | — |
| T5 | /dashboard | S4 | hecho (L12) | `src/app/dashboard/` | — |
| T6 | /inventario/control | S4 | hecho (L10) | `src/app/inventario/control/` | — |
| T7 | /inventario/inactivos | S4 | hecho (L13) | `src/app/inventario/inactivos/` | — |
| T8 | Sidebar v2: grupos General / Ventas / Stock / Negocio + juego de íconos del v2 compartido con la barra inferior y el menú ☰ | S6 | `src/components/ui/navIcons.ts`, `src/components/ui/AppShell.tsx`, `src/components/BottomNav.tsx` | hecho | — |
| T9 | /ventas: submenú de caja (Movimientos / Cierres) colgando de Ventas, color del menú desplegable y divisor por día | S7 | `src/app/ventas/page.tsx`, `src/app/ventas/components/SalesList.tsx` | hecho (L7) | — |
| T10 | Modales con el estilo del v2 (fondo con menos blur, rellenos, selector ingreso/egreso, resumen amarillento) | S8 | `src/app/ventas/components/*Modal.tsx`, modales de stock | hecho (L13) | — |
| T11 | /ventas/pedidos y /dashboard con el estilo del v2 | S9 | `src/app/ventas/pedidos/`, `src/app/dashboard/` | hecho (L12) | — |

## Fase v2: páginas nuevas (S11-S17)

- **S11** — «En la pagina de etiquetas Se deberian mostrar primero un selector de surucsales que no estan
  por si se quiere filtrar por sucursal, luego tal como esta el html, el paso 1 de que etiquetas queres
  imprimir, el paso 2 para seleccionar el tamaño y el paso 3 de como va a salir (recorda que en nuestro
  sistema tenemos 3 tipós de etiquetas 1.Productos normales 2.Ropa grandes y medianas 3Peluches se
  deberian mostrar un selector para seleccionar si es ropa o péluche para seleccionar la etiqueta
  especifica. revisar tambien la vista en celulares».
- **S12** — «En la pagina de movimeintos de stock, como tal se listan los movimeintos separados por
  fechas y por surucursales, tambien con la posibnilidad de buscar el codigo, integremos todo asi como
  esta en /inventarios, luego el boton de transferir abre el modal para realizar un nuevo movimiento tal
  como lo tenemos actualmente en 3 pasos».
- **S13** — «La pagina de reportes usamos la del html, la de sucursales tambien usemos la del html pero
  quitando la parte de equipo».
- **S14** — «La de control de stock es similiar al movimientos la pagina como tal lista los controles
  anteriroes y se puede iniciar un nuevo control tal como tenemos actualmetne, 1ro seleccionar la
  sucursal y luego hacer el control, mostremos la pagina que propone el html que se ve buena. (la logica
  de dejar control pausado o aceptar faltantes debe sefguir)».
- **S15** — «La pagina de cierre de caja tambien como la de moviemintos, una pagina principal que lsite
  los cierres anteriores por cada sucursal, los detalles, y el boton para iniciar un nuevo control, el
  modal tambien hagamos una combinacione entre el nuestro y el html».
- **S16** — «La pagina de notificaciones no la implementaremos por ahora y la de auditoria si, con los
  filtros y buscadores».
- **S17** — «La parte de eventos y ferias no la implementamos».
- **S18** — «en compras y ventas y todos lados donde salgan numeros grandes, no te olvides de usar las
  , despues de los 000 por ejemplo actualmente se ve todo junto el numero y no tiene la coma de los
  miles». En es-AR el separador de miles es el punto y el decimal la coma: los montos se leen
  `$ 17.500` y `$ 1.234,56`, sin centavos cuando el valor es entero.
- **S19** — «en inventario cuando se hacen pequeñas las pantallas pero sin llegar a ser la vista de
  celulares se rompe la tabla y la columna de acciones se sobrepone a la de stock por sucursal, ademas
  agreguemos que al hacerlas chicas el sidebar se comprima y muestre solo los iconos».
- **S20** — «En Etiquetas parace que no esta implementada la logica aun o si? No me deja seleccionar la
  sucursal y ademas las etiquetas no son las mismas que deberia generar el sistema ... las etiquedas
  deberian ser algo asi para productos normales ... solo que el numero no deberia ser color rojo sino
  color marron ... mientras que para ropa eran ... las medianas, las grandes son iguales solo que mas
  grandes».
- **S21** — «polish en compras faltaria agregar las fechas como en ventas, osea que se agrupen x dia».
- **S22** — «en control de stock sale un boton para volver a inventario pero ya no deberia estar ahi».
- **S23** — «polish en movimientos de stock, en celualres salen 2 veces el boton de iniciar movimeinto».
- **S24** — «Sacamoslo y dejemos en el menu hamburgesa, me olvide de mencionarlo, entrada salida lo
  metamos en la pagina de movimiento de stock, el siguiente paso es que entrada salida sea un
  movimeinto del tipo entrada o salida y que movimeinto de stock sea un movimeinto del tipo
  transferencia de un deposito a otro, la lista la metamos en etiquetas», sobre los botones «Stock» e
  «Imprimir» de `/inventario`.

| ID | Página | S# | Estado |
| --- | --- | --- | --- |
| T12 | /etiquetas (nueva): filtro de sucursal + pasos 1-3 y selector ropa/peluche | S11 | hecho (L13) |
| T13 | /inventario/movimientos (nueva): movimientos por fecha y sucursal, buscador de código, transferir | S12 | hecho (L13) |
| T14 | /reportes con el diseño del v2 | S13 | hecho (L13) |
| T15 | /sucursales con el diseño del v2, sin la parte de equipo | S13 | hecho (L13) |
| T16 | /inventario/control page (nueva) que lista controles y permite iniciar uno | S14 | hecho (L13) |
| T17 | /ventas/cierres (nueva): cierres anteriores por sucursal, detalle y nuevo cierre | S15 | hecho (L13) |
| T18 | /auditoria (nueva): filtros y buscadores | S16 | hecho (L13) |
| T19 | Formato de miles en todos los montos y contadores (`src/lib/format.ts`) | S18 | hecho (L8) |
| T20 | Tabla de `/inventario` con columnas por ancho y sidebar compacto a íconos entre `md` y `xl` | S19 | hecho (L9) |
| T21 | `/etiquetas`: selector de sucursal funcional y vista previa con la etiqueta real | S20 | hecho (L10) |
| T22 | `/compras` agrupada por día con el divisor de ventas | S21 | hecho (L11) |
| T23 | `/inventario/control`: una sola salida por vista, sin «Volver al inventario» | S22 | hecho (L11) |
| T24 | Botón de acción duplicado en celular (movimientos y cierres) | S23 | hecho (L11) |
| T25 | `/inventario` sin las bandas «Stock» e «Imprimir»: la navegación queda en el ☰ | S24 | en curso |
| T26 | Entrada/salida en `/inventario/movimientos` y lista de precios en `/etiquetas` | S24 | en curso |
| T27 | Unificar semántica: entrada/salida como tipo de movimiento y «movimientos» como transferencia entre depósitos | S24 | pendiente (próximo paso del dueño) |

Decisiones del dueño (L8): `/auditoria` **unifica lo que ya está registrado** (movimientos de stock,
movimientos de caja, ventas y compras) en una vista de solo lectura, sin tabla ni migración nueva.
`/reportes` conserva **los reportes actuales** con la disposición y el estilo del v2. `/etiquetas`
**reemplaza** al «Imprimir» que hoy abre el modal desde el submenú de Inventario: no quedan dos caminos.

## Log

- **L1** — «impecable», ronda anterior (2026-12-08): «polish ... en celulales saquemos el Tipo de los
  selectores que estan ahi (Stock por Sucursal-Tipo-Categoria-Ordenar por) el tipo lo saquemos
  directamente del selector» · «el logo que esta puesto en el header lo cambiemos por el que esta en
  public/polkalia-alt-webp» · «Para vista en pc Saquemos primero el boton de stock bajo porque esta
  solo ahi flotando y se ve mal, o lo muevamos a alguna lado donde no quede mal» · «en el sidebar de
  pc, sobre la pagina activa, sale el bg de color rosa pero cambiemos que la letra se vea en color
  marron» · «el orden debe ser Dashboard - Compras - Ventas - Pedidos - Inventario, stock e imprimir
  si deben ir en el segundo nivel como estan actualmente, lo de reportes nose donde ira» · «arreglemos
  que se sigue viendo el button navabar en pc cuando ya no se deberia ver, ademas ... los menus
  especificos de cada seccion salgan como u submenu desplegable en el sidebar solo para pc» · «que no
  salga la felcha esa para desplegar el submenu que siempre se muestre el submenu si es que tiene y la
  liena esa la hagamos del color rosa asi como el bg de active» · «Cuando terminen guardemos memoria y
  guardemos el desing y el product, mañana seguimos con las demas paginas que faltan».
  Resultado: `AppShell` compartido, /inventario y /ventas migrados, DESIGN.md y PRODUCT.md al día,
  18/18 suites y 243 tests verdes. Nada commiteado.
- **L2** — «Abrime el server y te preparo para lo siguiente». Servidor de desarrollo levantado sobre
  el árbol real (`/d/SeguimientosCompras/seguimientos-compras`, `next dev` en :3000). El worktree
  `D:/orca/workspaces/seguimientos-compras/impecable` es un worktree enlazado del mismo clon, en la
  rama `davidelcastillo/impecable` y limpio: **no** tiene los cambios del polish ni un
  `node_modules/.bin/next` usable.
- **L3** — «desing sigamos ahora bajo las directrices anteriores con /compras». Arranca T1.
- **L4** — T1 cerrada: `/compras` monta `AppShell` (`title="Compras"`, resumen real «N compras
  registradas», `activeHref="/compras"`), encabezado → panel con el filtro de sucursal adentro →
  lista; se retiraron `PageHeader`, `brand-gradient`, `glass` y el movimiento de scroll. Sin buscador
  ni banda de ActionCards: la página no tiene esas acciones y el esqueleto no las inventa. Tarjetas de
  compra con `border border-hairline` en vez de vidrio (R3). `/compras` sumada a
  `RUTAS_CON_NAV_LATERAL`. Evidencia: `npm run test:local-db -- src/components/BottomNav
  src/app/compras src/app/ventas src/app/inventario/components` → **22/22 suites, 297 tests** (los 2
  casos nuevos de cáscara fallaron de verdad antes del cambio); `npx tsc --noEmit` 0; `eslint` 0
  errores (6 warnings preexistentes de `BottomNav`); detector Impeccable: 26 advisories, el único
  hallazgo en lo tocado es `text-[34px]` del kit (el mismo del encabezado de /ventas).
- **L5** — «polish antes de seguir a las siguiente paginas, no hay consistencia entre los iconos del
  sidebar con los del buttonnavbar». El sidebar y la barra del celular dibujaban cada destino distinto
  (casa, bolsa, recibo, caja, etiqueta contra grilla, carrito, bolsa, recibo, portapapeles). Se creó
  `src/components/ui/navIcons.ts` con **un solo juego de trazos** (caja 24, trazo 2, sin relleno), que
  consumen `AppShell` (20 px) y `BottomNav` (22 px, con `Icono`); se borraron los cinco componentes de
  ícono locales de `BottomNav` y, con ellos, sus 6 warnings de eslint. `DESIGN.md` documenta la regla
  en «Navigation». Evidencia: RED del caso nuevo (el `d` de la barra no coincidía con el de la cáscara)
  → `npm run test:local-db -- src/components/BottomNav src/app/compras src/app/ventas
  src/app/inventario` **24/24 suites, 319 tests** · `tsc` 0 · `eslint` 0 · detector: 3 advisories de
  tamaño del kit (22 y 34 px, los mismos del pase anterior).
- **L6** — «revisa el sidebar, mira como lo divide por secciones ...». T8: el sidebar pasó a cuatro
  grupos con encabezado de texto (General · Ventas · Stock · Negocio) y el juego de íconos del v2
  reemplazó al anterior en el mapa compartido (`navIcons.ts`, ahora `ICONO_NAV` + `ICONO_DE_RUTA`).
  El menú ☰ del celular también se agrupa y usa el mismo mapa (18 px). No se agregaron enlaces
  muertos: `Control de stock`, `Movimientos de stock`, `Etiquetas` y `Auditoría` entran cuando su
  página exista. Las filas conservan 44 px de alto (el v2 dibuja 36). Evidencia: `tsc` 0 · `eslint` 0 ·
  `src/components/BottomNav src/app/compras src/app/ventas src/app/inventario` **24/24 suites, 319
  tests** · build OK.
- **L13** — Cuarta tanda (2026-12-08). **T7**: `/inventario/inactivos` monta la cáscara con
  «Volver a inventario» como secundario a la vista y se suma a `RUTAS_CON_NAV_LATERAL`; el sidebar marca
  **Inventario** como activo, porque inactivos es una vista de inventario y no una sección propia.
  **T10**: los cuatro modales de caja y stock (`CashMovementsModal`, `CashCloseModal`,
  `StockAdjustmentModal`, `MoveStockModal`) pasan al kit con velo de 2 px, panel de 22 px, títulos serif
  itálica, campos con el borde de control y el **resumen de saldo, total del corte, a retirar y unidades
  en el amarillo del sistema** (`bg-warning-surface` + `text-warning`); el selector ingreso/egreso y el
  de entrada/salida van en el riel hundido con el segmento activo visible. Nada de lógica cambió:
  validaciones, orden de pasos y Server Actions quedaron iguales. **Decisión del dueño**: `/productos`
  queda **descartada** y `DashboardCards.tsx` descartado también — el archivo no se borra sin una
  autorización explícita. Evidencia: inactivos 10 tests · modales `19 suites, 260 tests` contra base
  local · eslint 0 y `npm run build` verde. Deudas de este pase: los modales siguen siendo diálogo
  centrado en celular y no la hoja inferior del kit; el segmento activo usa el relleno cacao del sistema
  en vez del blanco con anillo del kit.
- **L12** — Tercera tanda (2026-12-08). **T11 cerrada**: `/dashboard` y `/ventas/pedidos` montan la cáscara
  cacao con la disposición del kit. El dashboard conserva sus métricas y sus gráficos (Recharts intacto) y
  pasa período y sucursal a la fila de filtros del panel; pedidos conserva creación, transiciones, cobro,
  señas y reservas, con el tablero dentro del panel blanco. Ambas rutas se suman a `RUTAS_CON_NAV_LATERAL`
  y `DESIGN.md` deja de listarlas como páginas sin migrar. **`/sucursales/[id]`** saldó la deuda de L10:
  monta `AppShell` y reusa `SucursalesVista`, sin `BrandBand`, degradé ni vidrio; su `loading.tsx`
  reexporta el esqueleto de la ruta madre para no tener dos copias. **La unificación semántica de
  movimientos (T27) no hizo falta**: `StockAdjustmentModal` ya escribe `ENTRY`/`EXIT`, la transferencia
  escribe `TRANSFER_IN`/`TRANSFER_OUT` y `ADJUSTMENT` quedó para la asignación inicial y los faltantes del
  control de stock; el enum ya tenía los cinco tipos y no hubo migración. Evidencia: dashboard 21 tests,
  pedidos 24, sucursales 13; eslint 0 y `npm run build` verde en cada unidad. Deuda que queda:
  `DashboardCards.tsx` sin consumidores (con `.glass`, no se borra sin autorización), el test directo de
  `getCashCloses`, los modales de caja y stock con el estilo del v2 (T10) y `/sucursales/[id]` sigue
  mostrando el gestor completo en vez de una ficha por sucursal, porque `BranchManager` no acepta una sola.
- **L11** — Segunda tanda de correcciones del dueño (2026-12-08). **T22**: `/compras` agrupa por día con
  el mismo divisor de `/ventas` (`h2` serif itálica, recuento y total del día); su lista pasó también
  a `formatearMonto`. **T23**: se quitó el «Volver al inventario» del listado de control de stock —el
  sidebar y el ☰ ya llevan a Inventario— y el de la vista de conteo ahora vuelve al listado de
  controles. **T24**: el botón grande de acción se dibujaba también en celular junto a su `ActionCard`
  porque sólo tenía `md:w-auto`; pasa a `hidden md:inline-flex` en movimientos y en cierres de caja.
  **T25/T26**: el dueño pidió sacar las bandas «Stock» e «Imprimir» de `/inventario` y dejar la
  navegación en el menú ☰, mover **entrada/salida** a `/inventario/movimientos` y la **lista de
  precios** a `/etiquetas`. Su próximo paso (T27) es de fondo: entrada/salida como un movimiento del
  tipo entrada o salida, y «movimientos de stock» como transferencia entre depósitos. Evidencia: compras
  47 tests · control 19 · ventas 89 · movimientos 6; eslint 0 y `npm run build` verde en cada unidad.
- **L10** — Cierre de la ronda (2026-12-08) en la rama **`feat/impecable-v2`**. **T21**: el selector de
  sucursal ya no acepta «Todas» (la hoja sale de una sucursal concreta), una sucursal sin stock tiene
  su propio mensaje y el paso 3 dibuja la etiqueta real desde `label-layout`, `label-prenda-layout` y
  `label-chica-layout`; ropa grande (50×80) y mediana (35×58) se ofrecen y se dibujan a distinto
  tamaño. Quedó además el historial real de control de stock (`getClosedStockControls`), la página de
  cierres de caja y los arreglos de `react-hooks/set-state-in-effect` en el selector de etiquetas y en
  `BranchManager` (derivados en el render, sin `eslint-disable`). Evidencia: `npx tsc --noEmit` 0 ·
  `npm run lint` 0 errores (32 warnings preexistentes) · `npm run test:local-db` **148 suites, 1691
  tests** y `npm run build` OK. El build destapó un defecto que jest no ve: en `src/app/ventas/page.tsx`
  el `import Link` quedó **antes de la directiva `'use client'`**, con lo que la página dejaba de compilar
  aunque sus tests pasaran; se movió debajo de la directiva. Los tests no evalúan esa directiva, así que
  el build es obligatorio antes de cerrar una unidad de UI. Commits: `ec483bb` etiquetas · `f1630f8` movimientos · `027ddbc` control e historial ·
  `59a70c4` tabla por ancho · `e3bf8e3` sucursales · `8844df3` cierres de caja · `7a43114` auditoría ·
  `9211ad2` navegación y sidebar compacto · `2b4bfb9` cierre del ODD · `d5e` fix de la directiva
  `'use client'`. **Sin push, sin PR y sin merge.** Quedan como deuda
  `/sucursales/[id]` (sigue con `BrandBand` y vidrio), el test directo de `getCashCloses` y confirmar
  en el navegador del dueño que el desplegable de sucursal abre (en jsdom abre y carga).
- **L9** — Correcciones de polish del dueño sobre lo entregado (2026-12-08), con capturas. **T20**: la
  tabla de `/inventario` se rompía entre la vista de celular y la de escritorio (el encabezado de
  acciones se escribía encima de «Stock por sucursal» y Código/Producto colapsaban); ahora los anchos
  son fijos por columna y las secundarias entran por ancho —código en `md`, precio y estado en `lg`,
  stock en `xl`, categoría en `2xl`—, con la celda de acciones reservada. El sidebar se comprime a
  **76 px de solo íconos entre `md` y `xl`** y vuelve a 248 px desde `xl`, conservando el nombre
  accesible de cada destino. Evidencia: `npm run test:local-db -- src/app/inventario src/components`
  **33 suites, 330 tests**. **T21**: `/etiquetas` no dejaba elegir sucursal y el paso 3 dibujaba un
  cartel de relleno en vez de la etiqueta. La lógica de impresión **sí existía** y es la que produce
  las etiquetas del sistema (`label-layout`, `label-prenda-layout`, `label-chica-layout`). Decisión del
  dueño que revierte L12: **el importe de productos normales pasa de frutilla a cacao**
  (`PRICE_TEXT_COLOR = #4A2C2A`); la etiqueta de peluches conserva su frutilla porque no fue nombrada.
- **L8** — Reanudación tras el cierre de la terminal (2026-12-08). Se creó la rama **`feat/impecable-v2`**
  sobre el árbol real, con el trabajo sin commitear como base. **T19** estaba cortado en RED: existía
  `src/lib/format.test.ts` (8 casos) y faltaba `src/lib/format.ts`; se implementó con `Intl` es-AR
  (miles con punto, cero o dos decimales según el valor) y quedó **8/8 verde**. La suite completa con
  `npm test` muere por **OOM de Node**, no por tests: el comando usable en esta máquina es
  `NODE_OPTIONS=--max-old-space-size=4096 npx jest --maxWorkers=2`. T12-T18 se reparten entre
  escritores con superficies disjuntas; el registro de rutas (BottomNav, `proxy`, `navIcons`) y el
  retiro del «Imprimir» del submenú de Inventario los hace el padre al integrar, para no duplicar
  ediciones sobre los mismos archivos.
- **L7** — «la de ventas fijate de implementar el color del menu desplegable y si se puede el divisor
  de fechas ...». Aclaró que «el menú desplegable» es **el panel que se abre al ver el detalle de la
  venta**. T9: `SalesList` agrupa por día local con `h2` en serif itálica y el recuento + total del día
  a la derecha (formato `es-AR`, `tabular-nums`), y el detalle expandido pasó a **crema
  (`bg-background`)** con `role="region"` + `aria-label="Detalle de la venta"` en lugar del blanco de
  la tarjeta. El submenú de Ventas en el sidebar y en el menú ☰ lista **Movimientos de caja** y
  **Cierres de caja** directo, sin íconos (el v2 los dibuja solo con texto): `ShellAction.icon` pasó a
  opcional. La tarjeta «Caja» del celular sigue abriendo el menú de pasos, como estaba. Evidencia:
  `src/app/ventas` **8/8 suites, 83 tests** · `tsc` 0 · `eslint` 0.
