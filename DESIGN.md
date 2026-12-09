---
name: Polkalinas
description: Sistema comercial de barrio — cálido y artesanal en la forma, preciso en los datos.
colors:
  crema: "#FFF6F0"
  rosa: "#F2C4CC"
  frutilla: "#C8323C"
  frutilla-oscura: "#A8262F"
  cacao: "#4A2C2A"
  suave: "#76574F"
  borde: "#EADAD6"
  borde-control: "#8A6E68"
  tecla-gris: "#D8D2D0"
  blanco: "#FFFFFF"
  tinte-rosa: "#F9E7EA"
  arena: "#F3E3D3"
  ok: "#2F5B33"
  ok-superficie: "#E3EFE3"
  alerta: "#7A4A06"
  alerta-superficie: "#FBE7C8"
  error: "#8E1F28"
  error-superficie: "#F6D5D7"
  neutro: "#5E4E4B"
  neutro-superficie: "#ECE6E4"
typography:
  display:
    fontFamily: "Fraunces, ui-serif, Georgia, serif"
    fontSize: "30px"
    fontWeight: 400
    lineHeight: 1
    fontFeature: "italic 1"
  headline:
    fontFamily: "Fraunces, ui-serif, Georgia, serif"
    fontSize: "26px"
    fontWeight: 400
    lineHeight: 1.2
  title:
    fontFamily: "Work Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1.25
  body:
    fontFamily: "Work Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Work Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1.3
  button:
    fontFamily: "Work Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 500
    lineHeight: 1.25
rounded:
  pill: "9999px"
  control: "12px"
  field: "18px"
  card: "18px"
  panel: "24px"
components:
  button-primary:
    backgroundColor: "{colors.cacao}"
    textColor: "{colors.crema}"
    rounded: "{rounded.pill}"
    padding: "12px 22px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.cacao}"
    textColor: "{colors.crema}"
    rounded: "{rounded.pill}"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.cacao}"
    rounded: "{rounded.pill}"
    padding: "12px 22px"
    height: "44px"
  button-danger:
    backgroundColor: "{colors.frutilla}"
    textColor: "{colors.crema}"
    rounded: "{rounded.pill}"
    padding: "12px 22px"
    height: "44px"
  button-active:
    backgroundColor: "{colors.cacao}"
    textColor: "{colors.crema}"
    rounded: "{rounded.pill}"
    height: "44px"
  chip:
    backgroundColor: "{colors.blanco}"
    textColor: "{colors.cacao}"
    rounded: "{rounded.pill}"
    padding: "6px 12px"
  chip-active:
    backgroundColor: "{colors.cacao}"
    textColor: "{colors.crema}"
    rounded: "{rounded.pill}"
    padding: "6px 12px"
  card:
    backgroundColor: "{colors.blanco}"
    textColor: "{colors.cacao}"
    rounded: "{rounded.card}"
  field-select:
    backgroundColor: "{colors.blanco}"
    textColor: "{colors.cacao}"
    rounded: "{rounded.control}"
    padding: "8px 12px"
    height: "44px"
  action-card-cacao:
    backgroundColor: "{colors.cacao}"
    textColor: "{colors.crema}"
    rounded: "{rounded.card}"
    padding: "12px 16px"
    height: "72px"
  action-card-frutilla:
    backgroundColor: "{colors.frutilla}"
    textColor: "{colors.crema}"
    rounded: "{rounded.card}"
    padding: "12px 16px"
    height: "72px"
  shell-sidebar:
    backgroundColor: "{colors.cacao}"
    textColor: "{colors.crema}"
  shell-item-active:
    backgroundColor: "{colors.rosa}"
    textColor: "{colors.cacao}"
    rounded: "{rounded.control}"
---

# Design System: Polkalinas

## Overview

**Creative North Star: "El taller de etiquetas"**

Polkalinas es un taller, no una plataforma. La forma lo dice: papel crema de fondo, bordes de cacao de 2 px como el contorno de una etiqueta cosida, píldoras para todo lo que se toca, y una serif itálica que firma los títulos como quien escribe a mano el precio en un cartón. La marca viene de la ropa de segunda intervenida: nada de vidrio corporativo, nada de degradés fríos, nada de gris azulado.

La otra mitad de la frase —*preciso en los datos*— es igual de vinculante. El sistema carga stock, ventas, deudas y caja: el número tiene que leerse de un saque, con contraste medido y sin adorno encima. El calor vive en la paleta, la tipografía y la geometría; nunca en un dato dudoso ni en un estado comunicado solo por color.

La referencia física es `polkalinas-html/` (los mockups de la tienda y del sistema). La tienda `/polkalinas` ya es la expresión normativa de ese mundo: píldoras, borde de cacao, franja «piano», crema y frutilla.

**La cáscara del sistema es la del kit.** Las páginas internas adoptan `prendas.html`: barra cacao de 248 px desde `xl` y de 76 px con solo íconos entre `md` y `xl` (el modo compacto conserva el nombre accesible de cada destino), header cacao pegajoso con `☰` en el celular, contenido sobre crema, la fila de filtros y la lista dentro de un panel blanco de 18 px, y las acciones de la página en tarjetas de dos rellenos —cacao para control y operación, frutilla para impresión y entrega—. `/inventario` es la referencia implementada; `/ventas` la está adoptando. El degradé de marca y el vidrio quedan como herencia de las páginas que todavía no migraron y no se agregan a las que ya usan la cáscara.

**Key Characteristics:**
- Crema como superficie, cacao como tinta, frutilla como único acento de acción y precio.
- Píldora (`999px`) para todo lo que se toca; radios suaves solo en tarjetas y paneles.
- Serif itálica como firma: títulos, etiquetas de sección y precios.
- Plano por defecto: la profundidad la da el borde, no la sombra.
- Cada estado lleva su palabra además de su color.

## Colors

Doce tonos de una misma familia terrosa, más cuatro pares de estado medidos uno por uno por su contraste.

> Nota de lectura: el kit `polkalinas-html` escribe la píldora como `999px`; la implementación usa `9999px`. Es la misma forma, y el valor del código es el que vale.

### Primary
- **Frutilla (#C8323C)**: el único acento. Precios, enlaces de acento, ítem activo de la barra inferior, `focus-visible`, relleno de la tarjeta de acción de impresión. Texto de 16 px o más sobre crema (4.95:1) o sobre blanco (5.28:1).
- **Frutilla oscura (#A8262F)**: la misma voz un paso más abajo. Hover del acento y todo lo destructivo o irreversible (6.60:1 sobre crema).
- **Cacao (#4A2C2A)**: no es solo tinta: es también el fondo del botón primario y de la píldora activa.

### Secondary
- **Rosa (#F2C4CC)**: fondo, nunca texto. Chips activos de filtro de la tienda, columnas rosadas del Kanban, ítem activo del sidebar del sistema y la segunda parada del degradé claro de encabezados. Cacao sobre rosa da 8.04:1.
- **Arena (#F3E3D3)**: relleno de la columna «Reservado» del Kanban de pedidos.

### Neutral
- **Crema (#FFF6F0)**: fondo de la aplicación entera. No es blanco: es el papel.
- **Blanco (#FFFFFF)**: superficie de tarjeta y de panel, un escalón por encima del crema.
- **Suave (#76574F)**: texto secundario y metadatos. 6.07:1 sobre crema, 6.47:1 sobre blanco.
- **Borde (#EADAD6)**: borde decorativo de paneles y separadores de 1 px. Decorativo: 1.27:1, no sirve para delimitar un control.
- **Borde de control (#8A6E68)**: el borde que sí delimita inputs, selects y checkbox (4.37:1, cumple el 3:1 de lo no textual).
- **Tecla gris (#D8D2D0)**: placeholder de imagen y borde de un control apagado.
- **Crema hundida (#F7EFEA)**: superficie de un aside, de una tarjeta dentro de una tarjeta y del hover de una fila. Es `bg-surface-inset`; no reemplaza al crema del fondo ni al blanco del panel.
- **Riel (#F1E6E1)**: pista de los controles segmentados (período, ingreso/egreso). Es `bg-surface-track`; el segmento activo va en blanco con anillo de 1 px.
- **Pasteles de estado**: `bg-positive-surface` (#E3EFE3) con `text-positive` (#2F5B33), `bg-warning-surface` (#FBE7C8) con `text-warning` (#7A4A06), `bg-error-surface` (#F6D5D7) con `text-negative` (#8E1F28) y `bg-neutral-surface` (#ECE6E4) con `text-neutral-ink` (#4A4A4A). Son fondo de chip y de tile; nunca texto.

### Named Rules

**La Regla del Contraste Medido.** Ningún par de color entra al sistema sin un ratio calculado y escrito. Frutilla sobre rosa (3.41:1) y suave sobre rosa (4.17:1) están prohibidos como texto; si la combinación hace falta, el texto va en cacao.

**La Regla del Acento Único.** Frutilla aparece en precios, acción y foco. No hay segundo acento de color: la jerarquía la hacen el tamaño, el cacao y el espacio.

**La Regla del Estado con Palabra.** Un estado nunca se comunica solo con color: el badge siempre lleva su texto («En stock», «Reservada», «Entregado»). Los tonos `ok/alerta/error/neutro` son texto sobre su superficie pastel; los `-strong` son relleno con texto blanco y no se usan como texto sobre fondo claro.

## Typography

**Display Font:** Fraunces (con `ui-serif`, Georgia) — itálica, peso 400
**Body Font:** Work Sans (con `ui-sans-serif`, system-ui) — 400 / 500 / 600

**Character:** Una serif de hace cien años firmando etiquetas de una tienda de hoy, y una grotesca de trabajo que hace el trabajo pesado. La itálica de Fraunces es la firma de la marca: aparece en el logo, los títulos de página, las etiquetas de sección y los precios. Work Sans nunca se inclina, nunca imita a la serif: mide, ordena y lista.

### Hierarchy
- **Display** (400, 30px, `1`): la marca. Serif itálica, siempre.
- **Headline** (400, 26px, `1.2`): título de página, serif itálica. En el sistema interno, `font-display` sin itálica en las páginas densas.
- **Title** (600, 16px, `1.25`): Work Sans semibold para subtítulos y encabezados de tarjeta.
- **Body** (400, 16px, `1.5`): Work Sans. 16 px es el piso: por debajo, iOS hace zoom al enfocar un campo.
- **Label** (600, 13px, `1.3`): chips, badges y metadatos. Versalitas nunca: mayúsculas solo cuando el dato lo es (códigos de sucursal).
- **Button** (500, 14px, `1.25`): texto de botón y de etiqueta de campo. Es el único paso entre cuerpo y etiqueta.

### Named Rules
**La Regla de la Itálica Firmada.** La itálica de Fraunces es identidad, no énfasis. No se usa dentro de párrafos, ni en botones, ni en tablas; sí en títulos, precios y etiquetas de sección.

## Layout

Mobile-first real: la pantalla se diseña a 360–430 px y crece después. Contenedor de tienda `max-width: 1240px` con 40 px de padding lateral en escritorio y 16–20 px en el celular; el sistema interno usa la grilla de la cáscara (`76px | minmax(0,1fr)` desde `md`, `248px` desde `xl`) y adentro una sola columna con bandas de acción que se abre a dos columnas en `md`.

La densidad es de mostrador: una acción primaria por pantalla, un bloque por decisión, sin scroll horizontal. La barra inferior de navegación lleva como máximo 5 destinos; el resto va al menú `☰`. Las bandas de acciones cierran en `2×2` — nunca `2+1` — y en el celular los destinos inactivos se esconden en el menú en vez de apilarse.

**Orden de una página interna**, igual en celular y en escritorio: (1) encabezado con el `h1` y el resumen de datos reales; (2) buscador —con la acción primaria al lado cuando es botón—; (3) banda de tarjetas de acción, solo en celular, donde el sidebar de escritorio no llega; (4) panel blanco que abre con su fila de filtros (sucursal, categoría, orden, conmutadores) y sigue con la lista; (5) acciones flotantes. Los filtros nunca quedan sueltos entre el encabezado y las tarjetas: viven adentro del panel, arriba de la lista.

Objetivos táctiles: 44 px de alto mínimo en todo lo que se toca (botón, chip, ítem de menú, icon-button), 36 px solo para controles chicos dentro de un campo.

## Elevation & Depth

Plano por defecto. La profundidad la hace el borde: 2 px de cacao en botones y franjas del mundo tienda, 1 px de `borde` en paneles y separadores, y `borde-control` cuando el borde delimita un control. En reposo no hay sombra: la superficie cambia de crema a blanco y alcanza.

La segunda expresión del sistema (páginas internas densas) sí usa dos sombras tintadas de cacao y superficies de vidrio, pero solo sobre el degradé de marca o una imagen —nunca sobre blanco puro, donde el vidrio no se distingue del fondo—. En tema oscuro las sombras claras no se leen: la profundidad vuelve al borde de 1 px.

### Shadow Vocabulary
- **Reposo de tarjeta** (`rgba(0,0,0,0.02) 0 0 0 1px, rgba(0,0,0,0.04) 0 2px 6px, rgba(0,0,0,0.1) 0 4px 8px`): tarjetas y contenedores del sistema interno.
- **Hover** (`rgba(0,0,0,0.08) 0 4px 12px`): elevación al pasar el dedo o el puntero.
- **FAB** (`var(--shadow-card)`): el único elemento que flota siempre.

### Named Rules
**La Regla del Plano en Reposo.** Una superficie no lleva sombra hasta que el usuario interactúa con ella. En el mundo tienda no la lleva nunca.

## Shapes

La forma de la marca es la píldora: botones, chips, badges, buscador y barra de acciones viven en `999px`. Las tarjetas y paneles bajan a `18px` (ficha, tarjeta de prenda) y `24px` (modal, sheet); los inputs y selects quedan en `12px` porque un campo con radio de píldora deja de parecer un campo.

El contorno es parte de la identidad: 1.5–2 px de cacao en el mundo tienda (botón secundario, franja piano, chip), 1 px de `borde` en los paneles del sistema. No hay esquinas duras en ningún elemento interactivo.

La franja «piano» —14 teclas blancas y 10 negras en divs, no una imagen— es la firma geométrica de la marca: decorativa, bajo el header y sobre el footer de la tienda, sin información, foco ni nombre accesible.

## Components

### Buttons
- **Shape:** píldora (`999px`), 44 px de alto mínimo, `12px 22px` de padding. Borde de 2 px de cacao solo en el secundario.
- **Primary:** fondo cacao, texto crema, semibold 15 px. Es la única acción primaria de la pantalla.
- **Hover / Focus:** el hover aclara con `filter: brightness(1.08)` —no cambia de tono— y `:active` escala a `0.98`. El foco es un anillo de 3 px de frutilla con `outline-offset: 2px`; nunca se elimina.
- **Secondary:** transparente con borde de cacao y texto cacao. Cancelar, volver, alternativas.
- **Danger:** fondo frutilla oscura, texto crema. Solo acciones destructivas o irreversibles.
- **Icon button:** círculo de 44×44 px, sin borde, o con borde de `borde` cuando necesita separarse del fondo.
- **Chip de filtro:** píldora de 13 px semibold con borde `borde` y fondo blanco; el activo invierte a fondo cacao y texto crema.

### Cards / Containers
- **Corner Style:** `18px` en ficha y tarjeta de producto, `24px` en modal.
- **Background:** blanco sobre crema, o crema `#FFF6F0` cuando la tarjeta es el fondo de una banda.
- **Shadow Strategy:** ver Elevation — plana en reposo en el mundo tienda.
- **Border:** 1 px de `borde` cuando la tarjeta se separa de otra tarjeta; 2 px de cacao cuando la tarjeta es una etiqueta de producto.
- **Borde o sombra, nunca las dos:** las tarjetas de lista (venta, producto) llevan `1px` de `borde` y ningún sombreado. El sombreado queda para lo que flota de verdad (FAB, menú abierto, modal).
- **Detalle expandido:** se abre **sobre crema** (`bg-background`), no sobre el blanco de la tarjeta, separado por 1 px de `borde` y con las líneas del detalle divididas por el mismo borde. El blanco es la tarjeta; el detalle es el papel abajo.
- **Listas con fecha:** se agrupan por día. El encabezado es un `h2` en serif itálica de 20 px con el día escrito completo («Viernes 4 de diciembre») y, a la derecha, el recuento y el total reales del día en `tabular-nums`. El día no se numera ni se pliega.
- **Internal Padding:** 16 px en celular, 24 px desde `md`.

### Inputs / Fields
- **Style:** fondo blanco (o `#F8F8F8` en el sistema interno), sin borde propio o con 1.5 px de `borde-control`, radio `12px`, alto 44 px, fuente de 16 px.
- **Focus:** anillo de frutilla; el borde del campo del buscador de la tienda pasa a cacao.
- **Error / Disabled:** fondo `error-superficie` con texto `error`; deshabilitado baja a 50 % de opacidad, nunca se oculta.

### Status Badges
- **Style:** píldora de 11–12 px semibold, texto sobre su pastel: `ok`/`ok-superficie`, `alerta`/`alerta-superficie`, `error`/`error-superficie`, `neutro`/`neutro-superficie`, arena para «Reservado».
- **Regla:** el badge siempre dice el estado con una palabra. Los colores vivos (`-strong`) son para relleno con texto blanco, no para texto.

### Navigation
- **Tienda:** barra superior crema con borde inferior y la franja piano; nav horizontal en escritorio, menú `☰` con bottom-sheet en celular; buscador de píldora y CTA de píldora cacao.
- **Sistema, barra inferior:** solo celular. Máximo 5 destinos, ítem activo en frutilla semibold, targets de 44 px, `padding-bottom` con `env(safe-area-inset-bottom)`. En las páginas con la cáscara cacao se oculta desde `md`, porque la navegación ya vive en el sidebar; una ruta sin cáscara (`/inventario/inactivos`) la conserva en escritorio. Dos navegaciones simultáneas no se aceptan.
- **Sistema, cáscara (el kit):** ver abajo. Reemplaza al encabezado con degradé en las páginas que ya migraron.
- **Íconos de navegación:** un solo juego de trazos por destino (`src/components/ui/navIcons.ts`), caja de 24, trazo 2, sin relleno. Lo comparten el sidebar (20 px), el menú `☰` (18 px) y la barra inferior (22 px): el dibujo de un destino no cambia de forma según el ancho, solo de tamaño.
- **Header de página:** degradé claro crema → rosa con texto cacao en las páginas sin migrar; crema plano con borde inferior en el mundo tienda.

### Shell (cáscara del sistema)
- **Escritorio:** sidebar cacao fija a la izquierda; marca arriba, secciones, acciones de la página y el bloque de sesión abajo. Mide 248 px con texto desde `xl` y **76 px de solo íconos entre `md` y `xl`**: en ese modo los encabezados de grupo se ocultan y cada destino conserva su nombre accesible en `aria-label` y `title`. Las columnas de la tabla de `/inventario` se suman por ancho (código en `md`, precio y estado en `lg`, stock en `xl`, categoría en `2xl`) y nunca se aplastan. El medio scrollea solo, así el pie no se recorta en pantallas bajas.
- **Celular:** header cacao pegajoso con `☰` a la izquierda, logo, título y resumen en una línea cada uno. Sin vidrio ni degradé.
- **Ítem activo:** fondo rosa, texto cacao, peso 600 (8.04:1). El inactivo va en crema con hover blanco al 10 %.
- **Submenú de sección:** las acciones propias de una sección (Stock, Imprimir, Inactivos en inventario; Caja en ventas) no son un bloque suelto debajo de la navegación ni un desplegable que hay que abrir: cuelgan de su sección y están siempre visibles, solo en escritorio. La fila de la sección es un destino real y no lleva chevron. Los hijos llevan un riel guía rosa (`border-l` en `rosa`, el mismo del ítem activo), texto crema al 80 % (6.57:1), 44 px de alto y ninguna marca de activo: no son destinos de navegación permanente, son acciones de la página.
- **Grupos del sidebar (sistema v2):** General (Dashboard) · Ventas (Ventas, Pedidos, con el submenú de caja) · Stock (Inventario, Compras) · Negocio (Reportes, Sucursales). El encabezado del grupo es solo texto: 11 px, versalitas, tracking `.14em`, rosa de marca; no se pliega, no tiene estado y no es un destino. Adentro manda el orden de uso, no el alfabético.
- **Lo que todavía no está:** `Control de stock`, `Movimientos de stock`, `Etiquetas` y `Auditoría` son páginas futuras (hoy viven como modales). Entran al sidebar cuando su página exista; no se ponen como enlaces muertos.
- **Piso táctil:** las filas del sidebar conservan 44 px de alto aunque el v2 las dibuje de 36: el piso del sistema manda sobre la densidad del archivo.
- **Carga:** el estado de carga dibuja la cáscara real —sidebar, submenú y header cacao— con las formas de la lista que va a llegar. Nunca un relleno vacío que después se reemplaza: la navegación está desde el primer frame (misma regla que el esqueleto del encabezado, S2).

### Action cards (acciones de página)
- **Qué es:** el acceso a una acción de la página, en banda `md:hidden` arriba del panel; en escritorio la misma acción vive en el segundo nivel del sidebar.
- **Dos rellenos:** `cacao` para control y operación (Stock, Caja) y `frutilla` para impresión y entrega (Imprimir). El color dice el tipo de acción, no la importancia. `glass` es el default heredado y no se usa en las páginas que ya tienen la cáscara.
- **Forma:** radio `18px`, alto mínimo 72 px, icono de 24 px con trazo 2 a la izquierda, rótulo de 14 px semibold y una línea de apoyo de 12 px.
- **Contraste:** crema sobre cacao 11.69:1; crema sobre frutilla 4.95:1. Por eso la bajada va a opacidad plena: atenuarla la baja del 4.5:1.
- **Banda:** las acciones de una página van en `grid-cols-2` (dos, nunca `2+1`); con una sola acción ocupa el ancho completo.

## Do's and Don'ts

### Do:
- **Do** usar los tokens semánticos (`bg-surface`, `text-ink-muted`, `border-hairline`) y no el hex: la paleta cambia en un solo lugar y el tema oscuro hereda el par.
- **Do** mantener 44 px de alto mínimo en todo lo que se toca, y 16 px de fuente como piso en campos.
- **Do** verificar el contraste antes de introducir un par nuevo, y anotar el ratio.
- **Do** acompañar cada estado con su palabra además del color.
- **Do** usar la píldora para acciones y chips, y la serif itálica solo como firma.
- **Do** respetar `prefers-reduced-motion`: en este sistema apaga toda animación, no solo las de entrada.
- **Do** usar los dos rellenos de acción con su significado fijo (cacao = control/operación, frutilla = impresión/entrega). No se invierten por importancia.
- **Do** poner el texto del ítem activo del sidebar en cacao: sobre rosa el crema se pierde y el cacao da 8.04:1.

### Don't:
- **Don't** usar Rausch `#ff385c` ni Airbnb Cereal: son la herencia anterior al rebranding y no pertenecen a este mundo.
- **Don't** poner frutilla como texto sobre rosa (3.41:1) ni suave sobre rosa (4.17:1).
- **Don't** usar `borde` `#EADAD6` para delimitar un control: es decorativo, va `borde-control`.
- **Don't** usar los tonos `-strong` como texto sobre fondo claro.
- **Don't** usar vidrio sobre blanco puro: ahí no se distingue del fondo.
- **Don't** comunicar un estado solo por color, ni esconder un destino de navegación en vez de reubicarlo.
- **Don't** salir de la paleta con rojos de sistema (`#dc2626`, `#b91c1c`): lo destructivo es frutilla oscura `#A8262F`.
- **Don't** mezclar vidrio o degradé dentro de una página que ya usa la cáscara cacao: la cáscara y el vidrio son dos expresiones del sistema y no conviven en la misma pantalla.

### Deuda declarada (el código todavía no coincide)
- Páginas internas sin migrar a la cáscara cacao (siguen con degradé de marca y vidrio): **`/productos`**, que el dueño dejó descartada. Todas las demás usan la cáscara: `/dashboard`, `/ventas`, `/ventas/pedidos`, `/ventas/cierres`, `/compras`, `/inventario`, `/inventario/control`, `/inventario/movimientos`, `/inventario/inactivos`, `/etiquetas`, `/auditoría`, `/reportes`, `/sucursales` (lista y detalle) y `/clientes`.
- `public/polkalina-alt.webp` no tiene canal alfa: en la barra cacao se lee como un disco blanco con la frutilla adentro (`rounded-full`). Un recorte con transparencia queda pendiente.
- Los pares `ok`/`alerta` (`#E3EFE3`, `#FBE7C8`) existen en el kit pero **no** como tokens en `globals.css`: solo `--error-surface` tiene su pastel. Los badges que sí necesitan pastel hoy lo resuelven fuera de la paleta — `src/lib/status-tones.ts` usa `#e0ecff`/`#16408a`, `#ffe4ea`/`#8f0020` y `#f2f2f2`/`#4a4a4a`, que son azules y grises ajenos al mundo de la marca.
- `.btn-danger` sigue con `#dc2626`/`#b91c1c`, rojos de sistema fuera de la paleta; lo destructivo es frutilla oscura `#A8262F`.
- `.btn` ya es píldora, pero conserva `8px 16px` de padding y peso 500; el kit de marca usa `12px 22px` y 600.
- `.btn-ghost` conserva el borde `rgb(0 0 0 / 0.1)` y el fondo blanco del sistema anterior: no pertenece al kit.
- El **tema oscuro** sigue con la paleta fría de la etapa anterior (`#15171c`, acento `#f472b6`) y está congelado hasta el piloto por decisión registrada en `globals.css`. Es una deuda, no una segunda identidad: cuando se descongele, se recalienta con crema/cacao.
- `--surface-soft: #f7f7f7` y `--surface-sunken: #f8f8f8` son grises fríos heredados: deben pasar a crema/blanco cálidos.
- El comentario de `.glass-nav` todavía cita `#bfdbfe`/`#f472b6` (celeste/rosa de la paleta anterior) aunque el token ya es crema/rosa de marca.
- `STYLE.md` fue retirado: este archivo ocupa su rol. Los ADR y documentos históricos que lo citan conservan el nombre viejo como registro de lo que regía entonces.
