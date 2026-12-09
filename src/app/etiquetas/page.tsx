// src/app/etiquetas/page.tsx
"use client";

import { useEffect, useMemo, useState } from "react";
import { getBranchProductsForExport, type ExportProductRow } from "@/app/actions/inventory";
import { getPrenda } from "@/app/actions/prenda";
import { detectPrendaProducts, generateProductLabels } from "@/actions/label-print";
import { AppShell } from "@/components/ui/AppShell";
import { ActionCard } from "@/components/ui/ActionCard";
import { BranchSelector } from "@/components/ui/BranchSelector";
import { Spinner } from "@/components/ui/Spinner";
import { ExportWizard } from "@/app/inventario/components/ExportWizard";
import { useBranch } from "@/lib/context/BranchContext";
import { VistaPreviaEtiqueta, type PrendaEnVista } from "./VistaPreviaEtiqueta";
import {
  LABELS_PER_SHEET,
  LABEL_HEIGHT_MM,
  LABEL_WIDTH_MM,
} from "@/lib/label-layout";
import { PRENDA_LABEL_LAYOUTS } from "@/lib/label-prenda-layout";
import {
  CHICA_LABEL_HEIGHT_MM,
  CHICA_LABEL_WIDTH_MM,
  CHICA_LABELS_PER_SHEET,
} from "@/lib/label-chica-layout";

/**
 * /etiquetas (S11, T12): el «Imprimir» del submenú de Inventario como página.
 * Mismo formato del kit que `/inventario`: encabezado con datos reales, el
 * filtro de sucursal adentro del panel (R1), y los tres pasos del archivo
 * `etiquetas.html` del v2.
 *
 * Los tres tipos de etiqueta del sistema se eligen antes del tamaño, porque son
 * los que existen de verdad: la de precio (`label-layout`), la de prenda grande
 * o mediana (`label-prenda-layout`) y la del peluche (`label-chica-layout`). La
 * impresión no se reimplementa: la resuelve `generateProductLabels`, que ya sabe
 * separar prendas, peluches y productos normales, y el paso 3 muestra esas
 * mismas medidas con `VistaPreviaEtiqueta`.
 *
 * La **lista de precios** (S24, T26) también vive acá, desde que el «Imprimir»
 * de `/inventario` dejó de existir. Es una acción secundaria de la página y no
 * un cuarto paso: los pasos 1-3 son un solo artefacto —la etiqueta— y su tipo y
 * tamaño no tienen nada que ver con la hoja de precios, que además no podría
 * exigir una prenda elegida. Según el orden de una página interna (R1), la
 * acción va como ActionCard en el celular y como acción del encabezado en
 * escritorio; el PDF y la consulta son los del exportador que ya existía.
 */

/** Las tres etiquetas que el sistema sabe imprimir. */
type TipoEtiqueta = "normal" | "ropa" | "peluche";

/** La medida concreta: la de precio, las dos de prenda y la del peluche. */
type TamanoEtiqueta = "precio" | "grande" | "mediana" | "chica";

interface TamanoInfo {
  nombre: string;
  /** Medida real, con la cantidad que entra en la hoja A4. */
  medida: string;
  ayuda: string;
  porHoja: number;
}

/**
 * Lo que llegó de una sucursal, con la sucursal a la que pertenece: sin esa
 * clave no se puede saber en el render si lo cargado es de la elegida.
 */
interface CargaSucursal {
  branchId: number;
  rows: ExportProductRow[];
  prendaIds: number[];
  error: string | null;
}

const numero = (valor: number) => valor.toLocaleString("es-AR");

const medidaDe = (ancho: number, alto: number, porHoja: number) =>
  `${numero(ancho)} × ${numero(alto)} mm · ${porHoja} por hoja`;

/** Lo que el dueño llama «los 3 tipos»: cada uno con sus medidas disponibles. */
const TIPOS: Array<{
  id: TipoEtiqueta;
  nombre: string;
  ayuda: string;
  tamanos: TamanoEtiqueta[];
}> = [
  {
    id: "normal",
    nombre: "Productos normales",
    ayuda: "Precio de mostrador",
    tamanos: ["precio"],
  },
  {
    id: "ropa",
    nombre: "Ropa",
    ayuda: "Grande o mediana, con talle",
    tamanos: ["grande", "mediana"],
  },
  { id: "peluche", nombre: "Peluches", ayuda: "Etiqueta chica", tamanos: ["chica"] },
];

const TAMANOS: Record<TamanoEtiqueta, TamanoInfo> = {
  precio: {
    nombre: "De precio",
    medida: medidaDe(LABEL_WIDTH_MM, LABEL_HEIGHT_MM, LABELS_PER_SHEET),
    ayuda: "Productos normales",
    porHoja: LABELS_PER_SHEET,
  },
  grande: {
    nombre: "Grande",
    medida: medidaDe(
      PRENDA_LABEL_LAYOUTS.grande.widthMm,
      PRENDA_LABEL_LAYOUTS.grande.heightMm,
      PRENDA_LABEL_LAYOUTS.grande.perSheet
    ),
    ayuda: "Prendas de abrigo",
    porHoja: PRENDA_LABEL_LAYOUTS.grande.perSheet,
  },
  mediana: {
    nombre: "Mediana",
    medida: medidaDe(
      PRENDA_LABEL_LAYOUTS.mediana.widthMm,
      PRENDA_LABEL_LAYOUTS.mediana.heightMm,
      PRENDA_LABEL_LAYOUTS.mediana.perSheet
    ),
    ayuda: "Ropa en general, la más usada",
    porHoja: PRENDA_LABEL_LAYOUTS.mediana.perSheet,
  },
  chica: {
    nombre: "Chica",
    medida: medidaDe(CHICA_LABEL_WIDTH_MM, CHICA_LABEL_HEIGHT_MM, CHICA_LABELS_PER_SHEET),
    ayuda: "Peluches",
    porHoja: CHICA_LABELS_PER_SHEET,
  },
};

const tamanoInicial = (tipo: TipoEtiqueta) => TIPOS.find((t) => t.id === tipo)!.tamanos[0];

/** Cantidad que propone la página: el stock de la sucursal, en el rango válido. */
const cantidadSugerida = (row: ExportProductRow) => Math.min(Math.max(row.stock, 1), 999);

/** Baja el PDF que devuelve la Server Action, igual que el resto del sistema. */
const descargarPdf = (pdfBase64: string, filename: string) => {
  const byteCharacters = atob(pdfBase64);
  const byteNumbers = new Array(byteCharacters.length);
  for (let i = 0; i < byteCharacters.length; i++) {
    byteNumbers[i] = byteCharacters.charCodeAt(i);
  }
  const blob = new Blob([new Uint8Array(byteNumbers)], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

export default function EtiquetasPage() {
  const [branchId, setBranchId] = useState<number | null>(null);
  const [tipo, setTipo] = useState<TipoEtiqueta>("normal");
  const [tamano, setTamano] = useState<TamanoEtiqueta>(tamanoInicial("normal"));
  const [search, setSearch] = useState("");
  /** Cantidad elegida por producto: la presencia de la clave es el tildado. */
  const [seleccion, setSeleccion] = useState<Record<number, number>>({});
  const [generando, setGenerando] = useState(false);
  const [generarError, setGenerarError] = useState<string | null>(null);
  /** La lista de precios se abre como acción aparte, sin tocar los 3 pasos. */
  const [listaAbierta, setListaAbierta] = useState(false);
  const [carga, setCarga] = useState<CargaSucursal | null>(null);
  /** Talle y variante de la prenda elegida: los imprime la etiqueta de ropa. */
  const [prendaInfoCargada, setPrendaInfoCargada] = useState<PrendaEnVista | null>(null);

  // La carga en curso se deriva del render: alcanza con que la clave no coincida
  // con la sucursal elegida para saber que lo de esa sucursal todavía no llegó.
  const alDia = carga !== null && carga.branchId === branchId ? carga : null;
  const rows = useMemo(() => alDia?.rows ?? [], [alDia]);
  const prendaIds = useMemo(() => alDia?.prendaIds ?? [], [alDia]);
  const loadError = alDia?.error ?? null;
  const loading = branchId !== null && alDia === null;

  // Al cambiar la sucursal se piden sus productos con stock y se pregunta cuáles
  // son prenda: la lista se filtra por ese dato, nunca por el prefijo del código.
  // El cambio de sucursal reinicia lo elegido en el manejador del selector, no acá.
  useEffect(() => {
    if (branchId === null) return;

    let cancelled = false;

    (async () => {
      const result = await getBranchProductsForExport({ branchId });
      if (cancelled) return;

      if (!result?.success || !Array.isArray(result.data)) {
        const error = result?.error ?? "Error al obtener los productos";
        // Sin datos nuevos se conserva lo anterior, igual que antes; el error es
        // lo que manda en la pantalla.
        setCarga((prev) => ({
          branchId,
          rows: prev?.rows ?? [],
          prendaIds: prev?.prendaIds ?? [],
          error,
        }));
        return;
      }

      const filas = result.data as ExportProductRow[];
      const deteccion = filas.length
        ? await detectPrendaProducts({ productIds: filas.map((fila) => fila.id) })
        : null;
      if (cancelled) return;

      if (deteccion && !deteccion.success) {
        const error = deteccion.error;
        setCarga((prev) => ({
          branchId,
          rows: prev?.rows ?? [],
          prendaIds: prev?.prendaIds ?? [],
          error,
        }));
        return;
      }

      setCarga({
        branchId,
        rows: filas,
        prendaIds: deteccion?.success ? deteccion.data.prendaIds : [],
        error: null,
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [branchId]);

  // Productos que corresponden al tipo elegido. El peluche es un producto
  // normal marcado: la prenda nunca se ofrece como peluche (lleva talle).
  const delTipo = useMemo(
    () => rows.filter((row) => prendaIds.includes(row.id) === (tipo === "ropa")),
    [rows, prendaIds, tipo]
  );

  const visibles = useMemo(() => {
    const texto = search.trim().toLowerCase();
    if (!texto) return delTipo;
    return delTipo.filter(
      (row) =>
        row.name.toLowerCase().includes(texto) || row.code.toLowerCase().includes(texto)
    );
  }, [delTipo, search]);

  // Lo elegido se cuenta sobre el tipo, no sobre lo que deja ver el buscador.
  const elegidas = delTipo.filter((row) => seleccion[row.id] !== undefined);
  const totalEtiquetas = elegidas.reduce((total, row) => total + seleccion[row.id], 0);

  const info = TAMANOS[tamano];
  const hojas = totalEtiquetas > 0 ? Math.ceil(totalEtiquetas / info.porHoja) : 0;
  const lugares = hojas * info.porHoja;
  const primera = elegidas[0] ?? null;

  // La etiqueta de ropa lleva talle y variante (la tela) y el PDF imprime una por
  // talle: el paso 3 lee la primera del producto, no una invención de la página.
  const prendaId = tipo === "ropa" ? primera?.id ?? null : null;
  // Sin prenda elegida no hay talle que mostrar: lo dice el render, el efecto
  // solo va a buscar el talle cuando de verdad hay una prenda seleccionada.
  const prendaInfo = prendaId === null ? null : prendaInfoCargada;

  useEffect(() => {
    if (prendaId === null) return;

    let cancelled = false;
    (async () => {
      const resultado = await getPrenda(prendaId);
      if (cancelled || !resultado.success) return;
      const talle = resultado.data.talles[0];
      setPrendaInfoCargada({
        talle: talle?.talle ?? "—",
        variante: talle?.variante ?? null,
        esUnica: resultado.data.esUnica,
      });
    })();

    return () => {
      cancelled = true;
    };
  }, [prendaId]);

  const resumen =
    branchId === null
      ? "Elegí una sucursal"
      : loading
        ? "Cargando…"
        : totalEtiquetas > 0
          ? `${totalEtiquetas} ${totalEtiquetas === 1 ? "etiqueta lista" : "etiquetas listas"}`
          : `${rows.length} ${rows.length === 1 ? "producto" : "productos"} con stock`;

  // La sucursal la cambia solo el selector, así que el reinicio de lo elegido
  // va acá: la misma sucursal no reinicia nada, como cuando lo hacía el efecto.
  const elegirSucursal = (id: number | null) => {
    if (id === branchId) return;
    setBranchId(id);
    setSeleccion({});
    setSearch("");
    setGenerarError(null);
  };

  const elegirTipo = (nuevo: TipoEtiqueta) => {
    setTipo(nuevo);
    setTamano(tamanoInicial(nuevo));
    setSeleccion({});
    setSearch("");
    setGenerarError(null);
  };

  const alternar = (row: ExportProductRow) => {
    setSeleccion((prev) => {
      const copia = { ...prev };
      if (copia[row.id] === undefined) {
        copia[row.id] = cantidadSugerida(row);
      } else {
        delete copia[row.id];
      }
      return copia;
    });
  };

  const todosVisibles = visibles.length > 0 && visibles.every((row) => seleccion[row.id] !== undefined);

  const alternarTodos = () => {
    setSeleccion((prev) => {
      const copia = { ...prev };
      for (const row of visibles) {
        if (todosVisibles) {
          delete copia[row.id];
        } else {
          copia[row.id] = copia[row.id] ?? cantidadSugerida(row);
        }
      }
      return copia;
    });
  };

  const cambiarCantidad = (id: number, valor: string) => {
    const cantidad = parseInt(valor, 10);
    setSeleccion((prev) => ({
      ...prev,
      [id]: Number.isInteger(cantidad) && cantidad > 0 ? Math.min(cantidad, 999) : 1,
    }));
  };

  const imprimir = async () => {
    if (branchId === null || totalEtiquetas === 0 || generando) return;
    setGenerando(true);
    setGenerarError(null);

    const selections = elegidas.map((row) => ({
      productId: row.id,
      quantity: seleccion[row.id],
    }));
    // La ropa es la única que necesita el tamaño; los peluches van marcados y el
    // resto sale con la etiqueta de precio, sin decir nada más.
    const prendaTamano = tamano === "grande" || tamano === "mediana" ? tamano : undefined;

    const result = await generateProductLabels({
      branchId,
      selections,
      ...(prendaTamano ? { prendaTamano } : {}),
      ...(tipo === "peluche" ? { pelucheIds: selections.map((s) => s.productId) } : {}),
    });

    if (result.success) {
      descargarPdf(result.data.pdfBase64, result.data.filename);
    } else {
      setGenerarError(result.error);
    }
    setGenerando(false);
  };

  return (
    <AppShell title="Etiquetas" summary={resumen} activeHref="/etiquetas">
      {/* Encabezado del kit: en el celular el título lo lleva la barra cacao y
          el resumen es el de la cáscara, que son datos reales de la página (R6).
          La acción de escritorio se esconde en el celular porque ahí la lleva su
          ActionCard: una sola acción, no dos. */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="hidden min-w-0 md:block">
          <h1 className="font-display text-[34px] leading-tight text-ink">Etiquetas</h1>
          <p className="mt-1 text-sm text-ink-muted">{resumen}</p>
        </div>
        <button
          type="button"
          onClick={() => setListaAbierta(true)}
          className="hidden min-h-[44px] items-center justify-center gap-2 rounded-full border-2 border-ink bg-surface px-5 text-sm font-semibold text-ink transition-colors touch-manipulation hover:bg-surface-soft md:inline-flex"
        >
          <svg className="h-[18px] w-[18px] shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M3 5.5A2.5 2.5 0 015.5 3h4.379a2 2 0 011.414.586l8.621 8.621a2 2 0 010 2.828l-4.879 4.879a2 2 0 01-2.828 0L3.586 11.293A2 2 0 013 9.879V5.5z" />
          </svg>
          Lista de precios
        </button>
      </div>

      {/* La misma acción en celular: la banda de ActionCards de R1. Con una
          sola acción ocupa el ancho completo (DESIGN, «Action cards»): la
          tarjeta no queda pegada a un costado con un hueco al lado. */}
      <div className="md:hidden" role="group" aria-label="Acciones de la página">
        <div className="grid grid-cols-1 gap-3">
          <ActionCard
            label="Lista de precios"
            hint="Los precios de una sucursal"
            tone="cacao"
            onClick={() => setListaAbierta(true)}
            icon={
              <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M3 5.5A2.5 2.5 0 015.5 3h4.379a2 2 0 011.414.586l8.621 8.621a2 2 0 010 2.828l-4.879 4.879a2 2 0 01-2.828 0L3.586 11.293A2 2 0 013 9.879V5.5z" />
              </svg>
            }
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-[minmax(0,1fr)_360px] md:items-start md:gap-6">
        <div className="flex flex-col gap-3.5 md:gap-5">
          {/* Paso 1: abre con su fila de filtros, y el primero es la sucursal (R1). */}
          <section
            aria-labelledby="etiquetas-paso-1"
            className="min-w-0 rounded-[18px] border border-hairline bg-surface p-4 md:p-5"
          >
            <div className="mb-1 flex items-center justify-between gap-2">
              <h2
                id="etiquetas-paso-1"
                className="truncate font-display text-xl text-ink"
              >
                <span className="text-ink-muted">1.</span> Qué etiquetas imprimir
              </h2>
              <span className="shrink-0 text-sm tabular-nums text-ink-muted">
                {totalEtiquetas} {totalEtiquetas === 1 ? "etiqueta" : "etiquetas"}
              </span>
            </div>

            {/* Sin «Todas las sucursales»: la hoja se imprime siempre de una
                sucursal concreta, y esa opción dejaba la página en un estado
                muerto que no ofrecía nada para hacer. */}
            <BranchSelector
              block
              hideAllOption
              value={branchId}
              onChange={elegirSucursal}
              label="Sucursal"
            />

            {/* Antes de la etiqueta específica: cuál de las tres es. */}
            <div role="group" aria-label="Tipo de etiqueta" className="mt-3 grid gap-2 sm:grid-cols-3">
              {TIPOS.map((opcion) => (
                <button
                  key={opcion.id}
                  type="button"
                  aria-pressed={tipo === opcion.id}
                  onClick={() => elegirTipo(opcion.id)}
                  className={`min-h-[44px] rounded-2xl border-[1.5px] px-4 py-3 text-left transition-colors touch-manipulation ${
                    tipo === opcion.id
                      ? "border-ink bg-brand-rosa"
                      : "border-hairline bg-surface hover:border-ink"
                  }`}
                >
                  <span className="block font-display text-base italic leading-tight text-ink">
                    {opcion.nombre}
                  </span>
                  <span className="block text-xs text-ink-muted">{opcion.ayuda}</span>
                </button>
              ))}
            </div>

            {branchId === null && (
              <>
                <p className="pt-8 text-center text-sm text-ink-muted">
                  Elegí una sucursal para empezar
                </p>
                <p className="pb-8 text-center text-xs text-ink-muted">
                  El desplegable de arriba lista las sucursales activas con su stock.
                </p>
              </>
            )}

            {loading && <Spinner label="Cargando productos..." />}

            {!loading && loadError && (
              <p role="alert" className="py-8 text-center text-sm text-negative">
                {loadError}
              </p>
            )}

            {!loading && !loadError && branchId !== null && (
              <>
                <label className="relative mt-3 block">
                  <span className="sr-only">Buscar producto o escanear código</span>
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Buscar producto o escanear código"
                    aria-label="Buscar producto"
                    className="min-h-[44px] w-full rounded-xl border-[1.5px] border-hairline bg-surface px-4 text-base text-ink placeholder:text-ink-muted focus-visible:border-ink focus-visible:outline-none"
                  />
                </label>

                {visibles.length === 0 ? (
                  <p className="py-8 text-center text-sm text-ink-muted">
                    {rows.length === 0
                      ? "Esta sucursal no tiene productos con stock para imprimir"
                      : delTipo.length === 0
                        ? "No hay productos de este tipo con stock en la sucursal. Probá con otro tipo de etiqueta."
                        : "No hay productos que coincidan con la búsqueda"}
                  </p>
                ) : (
                  <>
                    <label className="mt-2 flex min-h-[44px] cursor-pointer items-center gap-3 text-[15px] text-ink">
                      <input
                        type="checkbox"
                        checked={todosVisibles}
                        onChange={alternarTodos}
                        className="size-5 shrink-0 accent-ink"
                      />
                      Todos
                    </label>

                    <ul className="divide-y divide-hairline border-t border-hairline">
                      {visibles.map((row) => {
                        const tildado = seleccion[row.id] !== undefined;
                        return (
                          <li key={row.id} className="flex min-h-[44px] items-center gap-3 py-2.5">
                            <input
                              type="checkbox"
                              id={`etiqueta-${row.id}`}
                              checked={tildado}
                              onChange={() => alternar(row)}
                              aria-label={`Seleccionar ${row.name}`}
                              className="size-5 shrink-0 accent-ink"
                            />
                            <label
                              htmlFor={`etiqueta-${row.id}`}
                              className="min-w-0 flex-1 cursor-pointer"
                            >
                              <span className="block truncate text-[15px] font-semibold text-ink">
                                {row.name}
                              </span>
                              <span className="block truncate text-[13px] text-ink-muted">
                                <span className="tabular-nums">{row.code}</span> ·{" "}
                                {row.stock} en stock
                              </span>
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={999}
                              value={seleccion[row.id] ?? cantidadSugerida(row)}
                              onChange={(e) => cambiarCantidad(row.id, e.target.value)}
                              disabled={!tildado || generando}
                              aria-label={`Cantidad ${row.name}`}
                              className="min-h-[44px] w-16 shrink-0 rounded-xl border-[1.5px] border-hairline bg-surface px-2 text-center text-base tabular-nums text-ink disabled:opacity-50"
                            />
                          </li>
                        );
                      })}
                    </ul>
                  </>
                )}
              </>
            )}
          </section>

          {/* Paso 2: el tamaño de la etiqueta del tipo elegido. */}
          <section
            aria-labelledby="etiquetas-paso-2"
            className="min-w-0 rounded-[18px] border border-hairline bg-surface p-4 md:p-5"
          >
            <h2 id="etiquetas-paso-2" className="mb-3 font-display text-xl text-ink">
              <span className="text-ink-muted">2.</span> Tamaño
            </h2>

            <div
              role="group"
              aria-label="Tamaño de la etiqueta"
              className="grid gap-2.5 sm:grid-cols-3"
            >
              {TIPOS.find((t) => t.id === tipo)!.tamanos.map((id) => {
                const opcion = TAMANOS[id];
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={tamano === id}
                    onClick={() => setTamano(id)}
                    className={`flex min-h-[76px] flex-col justify-center rounded-2xl border-[1.5px] px-4 py-3 text-left transition-colors touch-manipulation ${
                      tamano === id
                        ? "border-ink bg-brand-rosa"
                        : "border-hairline bg-surface hover:border-ink"
                    }`}
                  >
                    <span className="font-display text-lg italic leading-tight text-ink">
                      {opcion.nombre}
                    </span>
                    <span className="text-sm tabular-nums text-ink">{opcion.medida}</span>
                    <span className="text-xs text-ink-muted">{opcion.ayuda}</span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        {/* Paso 3: cómo va a salir, con lo elegido de verdad. En escritorio
            acompaña pegado, como el aside del archivo del v2. */}
        <aside
          aria-labelledby="etiquetas-paso-3"
          className="min-w-0 rounded-[18px] border border-hairline bg-surface p-4 md:sticky md:top-6 md:p-5"
        >
          <h2
            id="etiquetas-paso-3"
            className="mb-4 font-display text-xl text-ink"
          >
            <span className="text-ink-muted">3.</span> Así va a salir
          </h2>

          {/* La etiqueta como la genera el sistema, no un cartel: la misma
              geometría del PDF con el producto elegido. */}
          <div className="flex flex-col items-center gap-2">
            <VistaPreviaEtiqueta
              tipo={tipo}
              tamano={tamano}
              producto={primera}
              prenda={prendaInfo}
            />
            <p className="text-center text-xs text-ink-muted">
              {primera ? primera.name : "Elegí un producto para verlo"}
            </p>
            {tipo === "ropa" && primera && (
              <p className="text-center text-[11px] text-ink-muted">
                La ropa lleva una etiqueta por talle: acá ves la primera.
              </p>
            )}
          </div>

          <div className="mt-4 border-t border-hairline pt-3 text-sm">
            {totalEtiquetas > 0 ? (
              <>
                <p className="font-semibold text-ink">
                  {hojas} {hojas === 1 ? "hoja" : "hojas"} A4 · {info.nombre.toLowerCase()}
                </p>
                <p className="text-ink-muted">
                  Usás {totalEtiquetas} de {lugares} lugares.
                </p>
              </>
            ) : (
              <p className="text-ink-muted">Sin etiquetas elegidas.</p>
            )}
          </div>

          {generarError && (
            <p role="alert" className="mt-3 text-sm text-negative">
              {generarError}
            </p>
          )}

          <button
            type="button"
            onClick={imprimir}
            disabled={totalEtiquetas === 0 || generando}
            className="mt-4 min-h-[44px] w-full rounded-full border-2 border-ink bg-ink px-5 text-[15px] font-semibold text-light-surface transition-colors hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 touch-manipulation"
          >
            {generando
              ? "Generando…"
              : `Imprimir ${totalEtiquetas} ${totalEtiquetas === 1 ? "etiqueta" : "etiquetas"}`}
          </button>
        </aside>
      </div>

      {/* La lista de precios: el exportador que ya existía, montado solo al
          abrir. No comparte estado con los pasos de la etiqueta. */}
      {listaAbierta && <ListaDePrecios onClose={() => setListaAbierta(false)} />}
    </AppShell>
  );
}

/**
 * La lista de precios es el `ExportWizard` que abría el «Imprimir» de
 * `/inventario`: se reusa tal cual, con su paso de sucursal, su consulta y su
 * PDF, sin un segundo camino que se pueda desincronizar. Las sucursales son las
 * del contexto de la cáscara, y se leen recién cuando la acción se abre.
 */
function ListaDePrecios({ onClose }: { onClose: () => void }) {
  const { branches } = useBranch();
  return <ExportWizard open onClose={onClose} branches={branches} />;
}
