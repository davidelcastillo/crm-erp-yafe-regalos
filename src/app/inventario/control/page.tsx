"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  closeStockControl,
  getClosedStockControls,
  getStockControl,
  saveStockControlCounts,
  startStockControl,
} from "@/app/actions/stockControl";
import { getBranchOptions } from "@/app/actions/branch";
import { AppShell } from "@/components/ui/AppShell";
import { BranchPicker } from "@/components/ui/BranchPicker";
import { ProductSortToggle } from "@/components/ui/ProductSortToggle";
import { useProductSortMode } from "@/lib/hooks/useProductSortMode";
import { sortProducts } from "@/lib/product-order";
import { Skeleton } from "@/components/ui/Skeleton";
import { Spinner } from "@/components/ui/Spinner";
import { ValueChange } from "@/components/ui/ValueChange";
import { formatearNumero } from "@/lib/format";
import type {
  StockControlDecision,
  StockControlReceipt,
} from "@/lib/stock-control-receipt";

/**
 * Control de stock por sucursal (S1, S2, S9, S10, S14).
 *
 * Se cuenta la mercadería de una sucursal contra el stock del sistema. Cada
 * diferencia tiene dos salidas y ninguna se aplica sola: **pendiente** deja el
 * teórico a la vista para seguir buscando la mercadería y **aceptar** ajusta el
 * stock a lo contado al cerrar. El cierre con ajustes pide el motivo y descarga
 * el PDF del ajuste.
 *
 * La vista es la del kit (`control-stock.html`, S14): primero se elige la
 * sucursal, después se cuenta, y abajo quedan los controles anteriores. Las
 * reglas no cambian: es la misma pantalla con la cáscara y la lista del v2.
 */

type ControlItem = {
  productId: number;
  code: string;
  name: string;
  price: number;
  systemStock: number;
  countedStock: number;
  decision: StockControlDecision;
  updatedAt?: string | null;
};

type Control = {
  id: number;
  branchId: number;
  branchName: string;
  branchCode: string;
  status: "DRAFT" | "CLOSED";
  startedAt: string;
  closedAt: string | null;
  reason: string | null;
  items: ControlItem[];
};

type ControlAnterior = {
  id: number;
  closedAt: string | null;
  closedBy: string | null;
  branchId: number;
  branchName: string;
};

type BranchOption = { id: number; name: string };

const formatDay = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat("es-AR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        timeZone: "America/Argentina/Buenos_Aires",
      }).format(new Date(iso))
    : "";

/** Resumen de la cáscara (R6): recuento real, en plural o singular. */
const resumenDeControles = (total: number) =>
  `${formatearNumero(total)} ${total === 1 ? "control anterior" : "controles anteriores"}`;

export default function ControlStockPage() {
  const [branchId, setBranchId] = useState<number | null>(null);
  const [branches, setBranches] = useState<BranchOption[]>([]);
  // Arranca en `true`: sin esto la página muestra el vacío «No hay sucursales
  // activas» mientras la lista todavía viaja (S1).
  const [branchesLoading, setBranchesLoading] = useState(true);
  const [anteriores, setAnteriores] = useState<ControlAnterior[]>([]);
  const [anterioresLoading, setAnterioresLoading] = useState(true);
  const [control, setControl] = useState<Control | null>(null);
  const [reusado, setReusado] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [iniciando, setIniciando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [cerrando, setCerrando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cierre, setCierre] = useState<StockControlReceipt | null>(null);
  // Mismo control y misma memoria que el resto de las listas de productos.
  const [sortMode, setSortMode] = useProductSortMode();

  const itemsOrdenados = useMemo(
    () => sortProducts(control?.items ?? [], sortMode),
    [control, sortMode]
  );

  /**
   * Controles anteriores: una sola lectura del historial, ya ordenada por fecha
   * de cierre descendente. Antes se pedía el último cierre sucursal por
   * sucursal, así que solo se veía uno por sucursal (S14).
   */
  const cargarAnteriores = useCallback(async () => {
    const resultado = await getClosedStockControls({});
    if (!resultado.success) return [];
    return resultado.data as unknown as ControlAnterior[];
  }, []);

  // Las sucursales se eligen en una lista grande (paso 1), no en un desplegable
  // del encabezado: en el celular el desplegable quedaba fuera de la vista.
  useEffect(() => {
    let vivo = true;
    getBranchOptions()
      .then((resultado) => {
        if (vivo && resultado.success) setBranches(resultado.data ?? []);
      })
      .catch(() => undefined)
      .finally(() => {
        if (vivo) setBranchesLoading(false);
      });
    return () => {
      vivo = false;
    };
  }, []);

  // La lista de cierres se pide una sola vez: el historial ya viene ordenado y
  // no necesita las sucursales.
  useEffect(() => {
    let vivo = true;
    setAnterioresLoading(true);
    cargarAnteriores()
      .then((filas) => {
        if (vivo) setAnteriores(filas);
      })
      .catch(() => undefined)
      .finally(() => {
        if (vivo) setAnterioresLoading(false);
      });
    return () => {
      vivo = false;
    };
  }, [cargarAnteriores]);

  // Al cambiar de sucursal se descarta el control en pantalla: el conteo de una
  // sucursal no se mezcla con el de otra.
  useEffect(() => {
    setControl(null);
    setReusado(false);
    setCierre(null);
    setMotivo("");
    setError(null);
  }, [branchId]);

  const ultimo = useMemo(
    () => anteriores.find((anterior) => anterior.branchId === branchId) ?? null,
    [anteriores, branchId]
  );

  const iniciar = useCallback(async () => {
    if (branchId === null) return;
    setIniciando(true);
    setError(null);
    try {
      const abierto = await startStockControl({ branchId });
      if (!abierto.success) {
        setError(abierto.error);
        return;
      }
      const detalle = await getStockControl({ controlId: abierto.data.controlId });
      if (!detalle.success) {
        setError(detalle.error);
        return;
      }
      setControl(detalle.data as unknown as Control);
      setReusado(abierto.data.reused);
      setMotivo((detalle.data as unknown as Control).reason ?? "");
    } finally {
      setIniciando(false);
    }
  }, [branchId]);

  const cambiarConteo = (productId: number, countedStock: number) =>
    setControl((actual) =>
      actual
        ? {
            ...actual,
            items: actual.items.map((item) =>
              item.productId === productId
                ? { ...item, countedStock: Math.max(0, Math.trunc(countedStock) || 0) }
                : item
            ),
          }
        : actual
    );

  const decidir = (productId: number, decision: StockControlDecision) =>
    setControl((actual) =>
      actual
        ? {
            ...actual,
            items: actual.items.map((item) =>
              item.productId === productId ? { ...item, decision } : item
            ),
          }
        : actual
    );

  /** Atajo: todas las diferencias a la misma salida, de una sola vez. */
  const decidirTodas = (decision: StockControlDecision) =>
    setControl((actual) =>
      actual
        ? {
            ...actual,
            items: actual.items.map((item) =>
              item.countedStock !== item.systemStock ? { ...item, decision } : item
            ),
          }
        : actual
    );

  const { coinciden, faltan, sobran, diferencias, aceptadas, pendientes } = useMemo(() => {
    const items = control?.items ?? [];
    const conDiferencia = items.filter((item) => item.countedStock !== item.systemStock);
    return {
      coinciden: items.length - conDiferencia.length,
      faltan: conDiferencia.filter((item) => item.countedStock < item.systemStock).length,
      sobran: conDiferencia.filter((item) => item.countedStock > item.systemStock).length,
      diferencias: conDiferencia.length,
      aceptadas: conDiferencia.filter((item) => item.decision === "ACCEPTED").length,
      pendientes: conDiferencia.filter((item) => item.decision === "PENDING").length,
    };
  }, [control]);

  // Repaso del cierre: lo aceptado con su delta es lo único que se va a
  // ajustar. Sin aceptadas no hay lista y el panel queda como estaba.
  const ajustes = itemsOrdenados.filter(
    (item) => item.decision === "ACCEPTED" && item.countedStock !== item.systemStock
  );

  const borrador = () => ({
    controlId: control!.id,
    // El motivo se guarda con el borrador para no perderlo al retomar el control.
    reason: motivo.trim() || undefined,
    items: control!.items.map((item) => ({
      productId: item.productId,
      countedStock: item.countedStock,
      decision: item.decision,
    })),
  });

  const guardar = async () => {
    if (!control) return;
    setGuardando(true);
    setError(null);
    try {
      const resultado = await saveStockControlCounts(borrador());
      if (!resultado.success) setError(resultado.error);
    } finally {
      setGuardando(false);
    }
  };

  const descargarPdf = async (receipt: StockControlReceipt) => {
    const { generateStockControlPdf } = await import("@/lib/utils/stock-control-pdf");
    const bytes = await generateStockControlPdf(receipt);
    const url = URL.createObjectURL(
      new Blob([new Uint8Array(bytes)], { type: "application/pdf" })
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `control-stock-${receipt.branchCode}-${receipt.controlId}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const cerrar = async () => {
    if (!control) return;
    setCerrando(true);
    setError(null);
    try {
      // El cierre ajusta a partir de lo guardado: primero se persiste el conteo.
      const guardado = await saveStockControlCounts(borrador());
      if (!guardado.success) {
        setError(guardado.error);
        return;
      }
      const resultado = await closeStockControl({
        controlId: control.id,
        reason: motivo.trim() || undefined,
      });
      if (!resultado.success) {
        setError(resultado.error);
        return;
      }
      const receipt = resultado.data.receipt as StockControlReceipt;
      setCierre(receipt);
      setControl({ ...control, status: "CLOSED", closedAt: receipt.closedAt, reason: receipt.reason });
      // El control recién cerrado se suma al historial.
      cargarAnteriores()
        .then(setAnteriores)
        .catch(() => undefined);
      try {
        await descargarPdf(receipt);
      } catch {
        setError(
          "El control ya se cerró, pero no se pudo generar el PDF. Reintentá la descarga sin repetir el cierre."
        );
      }
    } finally {
      setCerrando(false);
    }
  };

  const ocupado = iniciando || guardando || cerrando;

  /** Vuelve al listado de controles sin salir de la sección (S22). */
  const volverAlListado = () => {
    setControl(null);
    setReusado(false);
    setCierre(null);
    setMotivo("");
    setError(null);
  };

  const resumen = control
    ? `Control #${control.id} en curso · ${control.branchName}`
    : branchesLoading || anterioresLoading
      ? "Cargando…"
      : resumenDeControles(anteriores.length);

  return (
    <AppShell title="Control de stock" summary={resumen} activeHref="/inventario/control">
      {/* Encabezado del kit: el `h1` y el resumen de datos reales. En el celular
          el título va en la barra cacao de la cáscara. */}
      <div className="hidden md:block">
        <h1 className="font-display text-[34px] leading-tight text-ink">Control de stock</h1>
        <p className="mt-1 text-sm text-ink-muted">{resumen}</p>
      </div>

      {/* Navegación de la sección (S22): el sidebar y el menú ☰ ya llevan a
          Inventario, así que la lista no repite ese regreso. El conteo sí vuelve
          al listado de controles, que es el paso anterior de su flujo. */}
      {control && (
        <button
          type="button"
          onClick={volverAlListado}
          className="inline-flex min-h-[44px] w-fit items-center gap-2 rounded-xl px-2 text-sm font-medium text-ink-muted transition-colors touch-manipulation hover:bg-surface-inset"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
          </svg>
          Volver a los controles
        </button>
      )}

      {error && (
        <p role="alert" className="rounded-xl bg-error-surface px-4 py-3 text-sm text-error-ink">
          {error}
        </p>
      )}

      {!control && (
        <>
          {/* Panel del kit: abre con su fila de filtros y sigue con la lista (R1). */}
          <section className="rounded-[18px] border border-hairline bg-surface p-4 md:p-5">
            <h2 className="text-[13px] font-semibold uppercase tracking-[.08em] text-ink-muted">
              Elegí la sucursal
            </h2>

            <div className="mt-2.5">
              {branchesLoading ? (
                // Las formas son decorativas (`aria-hidden`): el estado lo anuncia
                // el `Spinner` y la sección ya tiene su rótulo, sin repetirlo.
                <div className="grid gap-2 grid-cols-1 md:grid-cols-2" aria-hidden="true">
                  <Skeleton className="h-[44px] rounded-2xl" />
                  <Skeleton className="h-[44px] rounded-2xl" />
                  <Skeleton className="h-[44px] rounded-2xl" />
                  <Skeleton className="h-[44px] rounded-2xl" />
                </div>
              ) : (
                <BranchPicker
                  branches={branches}
                  value={branchId}
                  onChange={setBranchId}
                  columns={2}
                  label="Sucursal del control"
                />
              )}
            </div>

            {branchId === null ? (
              <p className="mt-2 text-sm text-ink-muted">
                Elegí una sucursal para contar su mercadería y ver las diferencias contra el stock
                del sistema.
              </p>
            ) : (
              <section className="mt-4 rounded-[14px] bg-surface-inset p-4">
                <h3 className="text-base font-semibold text-ink">Contar la mercadería</h3>
                <p className="mt-1 text-sm text-ink-muted">
                  {ultimo
                    ? `Último control cerrado: ${formatDay(ultimo.closedAt)}.`
                    : "Esta sucursal todavía no tiene un control cerrado."}
                </p>
                <p className="mt-1 text-sm text-ink-muted">
                  Se abre un borrador con el stock del sistema. Nada cambia hasta que aceptes una
                  diferencia y cierres el control.
                </p>
                <button
                  type="button"
                  onClick={iniciar}
                  disabled={ocupado}
                  className="btn btn-primary mt-4 w-full md:w-auto"
                >
                  {iniciando ? "Abriendo…" : "Iniciar control"}
                </button>
              </section>
            )}

            {/* Lista de la página: los controles anteriores, dentro del panel. */}
            <div className="mt-5 border-t border-hairline pt-4">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="min-w-0 truncate font-display text-xl italic text-ink">
                  Controles anteriores
                </h2>
                {!anterioresLoading && (
                  <p className="shrink-0 text-sm tabular-nums text-ink-muted">
                    {formatearNumero(anteriores.length)}
                  </p>
                )}
              </div>

              {anterioresLoading ? (
                <Spinner className="py-6" label="Cargando los controles anteriores" />
              ) : anteriores.length === 0 ? (
                <p className="py-6 text-center text-sm text-ink-muted">
                  Todavía no hay controles cerrados.
                </p>
              ) : (
                <ul className="mt-1 divide-y divide-hairline">
                  {anteriores.map((anterior) => (
                    <li
                      key={`${anterior.branchId}-${anterior.id}`}
                      className="flex items-center gap-3 py-3"
                    >
                      <span
                        className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-surface-inset text-ink-muted"
                        aria-hidden="true"
                      >
                        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M4 4h16v16H4z M8 12l3 3 5-6"
                          />
                        </svg>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-semibold text-ink">
                          {formatDay(anterior.closedAt)}
                        </span>
                        <span className="block truncate text-[13px] text-ink-muted">
                          {anterior.branchName}
                          {anterior.closedBy ? ` · ${anterior.closedBy}` : ""}
                        </span>
                      </span>
                      <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-neutral-surface px-2.5 py-1 text-xs font-semibold text-neutral-ink">
                        Cerrado
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </>
      )}

      {control && (
        <>
          {/* Panel del conteo: el avance y los números reales de la sucursal. */}
          <section className="rounded-[18px] border border-hairline bg-surface p-4 md:p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <h2 className="min-w-0 truncate text-base font-semibold text-ink">
                {control.branchName} · control #{control.id}
              </h2>
              <p className="text-sm text-ink-muted">
                {control.status === "DRAFT"
                  ? `Borrador abierto el ${formatDay(control.startedAt)}${reusado ? " (retomado)" : ""}.`
                  : `Cerrado el ${formatDay(control.closedAt)}.`}
              </p>
            </div>

            <p className="mt-1 text-sm text-ink">
              {/* Un solo nodo de texto: los tests leen la línea completa. */}
              <ValueChange
                className="inline-block"
                key={`${control.items.length}-${diferencias}-${aceptadas}-${pendientes}`}
              >
                {`${control.items.length} productos · ${diferencias} con diferencia${
                  diferencias > 0 ? ` · ${aceptadas} a ajustar · ${pendientes} pendientes` : ""
                }`}
              </ValueChange>
            </p>

            {/* Los cuatro números del kit, con los datos que el control tiene:
                el borrador nace con el stock del sistema, así que no existe el
                «sin contar» del archivo (S14). */}
            <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-positive-surface p-2.5">
                <dt className="text-xs text-positive">Coinciden</dt>
                <dd className="font-display text-2xl tabular-nums text-positive">
                  {formatearNumero(coinciden)}
                </dd>
              </div>
              <div className="rounded-xl bg-error-surface p-2.5">
                <dt className="text-xs text-negative">Faltan</dt>
                <dd className="font-display text-2xl tabular-nums text-negative">
                  {formatearNumero(faltan)}
                </dd>
              </div>
              <div className="rounded-xl bg-warning-surface p-2.5">
                <dt className="text-xs text-warning">Sobran</dt>
                <dd className="font-display text-2xl tabular-nums text-warning">
                  {formatearNumero(sobran)}
                </dd>
              </div>
            </dl>

            {control.status === "DRAFT" && diferencias > 0 && (
              <div className="mt-3 grid grid-cols-2 gap-2" role="group" aria-label="Atajos de decisión">
                <button
                  type="button"
                  onClick={() => decidirTodas("PENDING")}
                  className="btn btn-ghost whitespace-nowrap"
                >
                  Todo pendiente
                </button>
                <button
                  type="button"
                  onClick={() => decidirTodas("ACCEPTED")}
                  className="btn btn-ghost whitespace-nowrap"
                >
                  Aceptar diferencias
                </button>
              </div>
            )}
          </section>

          {cierre && (
            <section className="rounded-[18px] border border-hairline bg-surface p-4 md:p-5">
              <p className="text-sm font-semibold text-positive">
                Control cerrado: {cierre.adjustedCount} ajustados · {cierre.pendingCount} pendientes.
              </p>
              {cierre.pendingCount > 0 && (
                <p className="mt-1 text-sm text-ink-muted">
                  Las pendientes no tocan el stock: si aparece la mercadería, se registra una
                  entrada desde el inventario.
                </p>
              )}
            </section>
          )}

          <div className="flex justify-center">
            <ProductSortToggle value={sortMode} onChange={setSortMode} />
          </div>

          {/* La lista del kit: borde de 1 px y sin sombra (R3). */}
          <ul className="divide-y divide-hairline overflow-hidden rounded-[18px] border border-hairline bg-surface">
            {itemsOrdenados.map((item) => {
              const diferencia = item.countedStock - item.systemStock;
              const cerrado = control.status === "CLOSED";

              return (
                <li
                  key={item.productId}
                  className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-semibold text-ink">
                      {item.code} · {item.name}
                    </p>
                    <p className="text-[13px] text-ink-muted">
                      Sistema: {formatearNumero(item.systemStock)}
                    </p>
                  </div>

                  {/* Contador del kit: restar, escribir, sumar. El conteo siempre
                      es un entero ≥ 0, igual que antes. */}
                  <div className="inline-flex shrink-0 items-center rounded-full border-[1.5px] border-hairline-strong bg-surface">
                    <button
                      type="button"
                      aria-label={`Restar uno a ${item.name}`}
                      disabled={cerrado}
                      onClick={() => cambiarConteo(item.productId, item.countedStock - 1)}
                      className="inline-flex h-11 w-11 items-center justify-center rounded-full text-ink transition-colors touch-manipulation hover:bg-surface-inset disabled:opacity-40"
                    >
                      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 12h14" />
                      </svg>
                    </button>
                    <label className="sr-only" htmlFor={`conteo-${item.productId}`}>
                      Cantidad contada de {item.name}
                    </label>
                    <input
                      id={`conteo-${item.productId}`}
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      disabled={cerrado}
                      value={item.countedStock}
                      onChange={(event) => cambiarConteo(item.productId, Number(event.target.value))}
                      className="h-11 w-12 bg-transparent text-center text-sm font-semibold tabular-nums text-ink outline-none disabled:opacity-60"
                    />
                    <button
                      type="button"
                      aria-label={`Sumar uno a ${item.name}`}
                      disabled={cerrado}
                      onClick={() => cambiarConteo(item.productId, item.countedStock + 1)}
                      className="inline-flex h-11 w-11 items-center justify-center rounded-full text-ink transition-colors touch-manipulation hover:bg-surface-inset disabled:opacity-40"
                    >
                      <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 5v14M5 12h14" />
                      </svg>
                    </button>
                  </div>

                  {diferencia !== 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      {/* El estado va con su palabra además del color. */}
                      <span
                        className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${
                          diferencia < 0
                            ? "bg-error-surface text-negative"
                            : "bg-warning-surface text-warning"
                        }`}
                      >
                        <ValueChange className="inline-block" key={diferencia}>
                          {diferencia < 0
                            ? `Faltan ${formatearNumero(-diferencia)}`
                            : `Sobran ${formatearNumero(diferencia)}`}
                        </ValueChange>
                      </span>
                      <button
                        type="button"
                        aria-pressed={item.decision === "PENDING"}
                        disabled={cerrado}
                        onClick={() => decidir(item.productId, "PENDING")}
                        className={`btn btn-sm whitespace-nowrap ${item.decision === "PENDING" ? "btn-active" : "btn-ghost"}`}
                      >
                        Pendiente
                      </button>
                      <button
                        type="button"
                        aria-pressed={item.decision === "ACCEPTED"}
                        disabled={cerrado}
                        onClick={() => decidir(item.productId, "ACCEPTED")}
                        className={`btn btn-sm whitespace-nowrap ${item.decision === "ACCEPTED" ? "btn-active" : "btn-ghost"}`}
                      >
                        Aceptar ajuste
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>

          {control.status === "DRAFT" && (
            <section className="rounded-[18px] border border-hairline bg-surface p-4 md:p-5">
              {ajustes.length > 0 && (
                <ul aria-label="Ajustes a aplicar" className="mb-3 space-y-1 border-b border-hairline pb-3">
                  {ajustes.map((item) => {
                    const delta = item.countedStock - item.systemStock;
                    return (
                      <li
                        key={item.productId}
                        className="flex items-baseline justify-between gap-3 text-sm text-ink-body"
                      >
                        <span className="min-w-0 truncate">{item.name}</span>
                        <span className="shrink-0 tabular-nums">×{item.countedStock}</span>
                        <span
                          className={`shrink-0 font-semibold tabular-nums ${
                            delta < 0 ? "text-negative" : "text-positive"
                          }`}
                        >
                          {delta > 0 ? `+${delta}` : delta}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
              <label htmlFor="motivo" className="block text-sm font-semibold text-ink">
                Motivo del ajuste{diferencias > 0 ? "" : " (opcional sin diferencias)"}
              </label>
              <p className="mt-1 text-xs text-ink-muted">
                Obligatorio si aceptás alguna diferencia: queda en el PDF del ajuste.
              </p>
              <input
                id="motivo"
                value={motivo}
                onChange={(event) => setMotivo(event.target.value)}
                maxLength={500}
                placeholder="Ej.: cierre quincenal, faltante por rotura"
                className="mt-2 h-11 w-full rounded-xl border border-hairline-strong bg-surface px-3 text-base text-ink"
              />

              <div className="mt-3 flex flex-col gap-2 md:flex-row">
                <button
                  type="button"
                  onClick={guardar}
                  disabled={ocupado}
                  className="btn btn-secondary w-full md:w-auto"
                >
                  {guardando ? "Guardando…" : "Guardar borrador"}
                </button>
                <button
                  type="button"
                  onClick={cerrar}
                  disabled={ocupado}
                  className="btn btn-primary w-full md:w-auto"
                >
                  {cerrando ? "Cerrando…" : "Cerrar control"}
                </button>
              </div>
            </section>
          )}
        </>
      )}
    </AppShell>
  );
}
