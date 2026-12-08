// src/app/ventas/cierres/page.tsx
"use client";

import { getCashCloses } from "@/app/actions/cash";
import { getBranchOptions } from "@/app/actions/branch";
import { AppShell } from "@/components/ui/AppShell";
import { ActionCard } from "@/components/ui/ActionCard";
import { BranchFilterDropdown } from "@/components/ui/BranchFilterDropdown";
import { CardSkeleton, Skeleton } from "@/components/ui/Skeleton";
import { Spinner } from "@/components/ui/Spinner";
import { formatearNumero } from "@/lib/format";
import { useReloadKey } from "@/lib/hooks/useReloadKey";
import { useEffect, useState } from "react";
import { CashCloseModal } from "../components/CashCloseModal";
import { CierresList, type CierreDeCaja } from "./components/CierresList";

/**
 * Cierres de caja (S15): una página principal, como la de movimientos, que
 * lista los cortes anteriores por sucursal, abre el detalle de cada uno y deja
 * iniciar un cierre nuevo.
 *
 * El cierre nuevo se hace con el modal de siempre (`CashCloseModal`): mismos
 * campos, mismas validaciones y la misma Server Action. Acá solo cambia dónde
 * vive el botón que lo abre.
 */

type BranchOption = { id: number; name: string };

/** Resumen de la cáscara (R6): recuento real, en plural o singular. */
const resumenDeCierres = (total: number) =>
  `${formatearNumero(total)} ${total === 1 ? "cierre registrado" : "cierres registrados"}`;

/**
 * Carga: la forma del encabezado, la fila de filtros y la lista, adentro de la
 * misma cáscara que el estado cargado (R4), así el sidebar y el header cacao
 * están desde el primer frame.
 */
const CierresLoading = () => (
  <>
    <Skeleton className="h-[20px] w-[240px]" />
    <section className="rounded-[18px] border border-hairline bg-surface p-4 md:p-5">
      <Spinner label="Cargando cierres..." />
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Skeleton className="h-[44px] rounded-xl" />
      </div>
      <div className="mt-6 space-y-4">
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
      </div>
    </section>
  </>
);

export default function CierresDeCajaPage() {
  const [cierres, setCierres] = useState<CierreDeCaja[]>([]);
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [branchId, setBranchId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nuevoCierre, setNuevoCierre] = useState(false);
  const [reloadKey, bumpReloadKey] = useReloadKey();

  useEffect(() => {
    let cancelled = false;
    // La sucursal filtra en la consulta; las sucursales del modal se piden una
    // vez y se reusan.
    (async () => {
      const [cierresResult, sucursalesResult] = await Promise.all([
        getCashCloses({ branchId: branchId ?? undefined }),
        getBranchOptions(),
      ]);
      if (cancelled) return;

      if (cierresResult.success && cierresResult.data) {
        // `parseArray` serializa fechas y decimales; el tipo de la acción todavía
        // los declara `Date` y `Decimal`, por eso el doble salto.
        setCierres(cierresResult.data as unknown as CierreDeCaja[]);
        setError(null);
      } else {
        setCierres([]);
        setError(cierresResult.error ?? "No se pudieron cargar los cierres de caja");
      }

      if (sucursalesResult.success && sucursalesResult.data) {
        setBranches(sucursalesResult.data as BranchOption[]);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [branchId, reloadKey]);

  const resumen = resumenDeCierres(cierres.length);

  // Mismas props de la cáscara en carga y en cargado: cambia solo el resumen.
  const shellProps = {
    title: "Cierres de caja",
    summary: loading ? "Cargando…" : resumen,
    activeHref: "/ventas/cierres",
  };

  if (loading) {
    return (
      <AppShell {...shellProps}>
        <CierresLoading />
      </AppShell>
    );
  }

  return (
    <AppShell {...shellProps}>
      {/* Encabezado del kit: título y resumen reales a la izquierda, la acción
          primaria a la derecha. En el celular el título va en la barra cacao. */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="hidden min-w-0 md:block">
          <h1 className="font-display text-[34px] leading-tight text-ink">Cierres de caja</h1>
          <p className="mt-1 text-sm text-ink-muted">{resumen}</p>
        </div>
        <button
          type="button"
          onClick={() => setNuevoCierre(true)}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-ink px-5 text-sm font-semibold text-light-surface transition-colors touch-manipulation hover:brightness-110 md:w-auto"
        >
          <svg className="h-[18px] w-[18px] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 11h12v9H6z M8 11V8a4 4 0 0 1 8 0v3" />
          </svg>
          Nuevo cierre
        </button>
      </div>

      {/* Acción de la página en celular (R1): en escritorio vive en el
          encabezado, donde el sidebar no la tapa. */}
      <div className="md:hidden" role="group" aria-label="Acciones de la página">
        <ActionCard
          label="Nuevo cierre"
          hint="Cerrar la caja de una sucursal"
          tone="cacao"
          onClick={() => setNuevoCierre(true)}
          icon={
            <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 11h12v9H6z M8 11V8a4 4 0 0 1 8 0v3" />
            </svg>
          }
        />
      </div>

      {/* Panel del kit: abre con su fila de filtros y sigue con la lista. */}
      <section className="rounded-[18px] border border-hairline bg-surface p-4 md:p-5">
        <div className="mb-3.5 grid gap-3 sm:grid-cols-2">
          <div className="relative">
            <span className="field-label">Sucursal</span>
            <BranchFilterDropdown selectedId={branchId} onValueChange={setBranchId} />
          </div>
        </div>

        {error ? (
          <p role="alert" className="rounded-xl border border-hairline bg-error-surface px-4 py-3 text-sm text-error-ink">
            {error}
          </p>
        ) : cierres.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-ink-muted">No hay cierres registrados</p>
          </div>
        ) : (
          <CierresList cierres={cierres} />
        )}
      </section>

      {/* El modal de cierre es el de siempre: se abre desde acá y no se toca. */}
      {nuevoCierre && (
        <CashCloseModal
          open
          onClose={() => setNuevoCierre(false)}
          branches={branches}
          onConfirm={bumpReloadKey}
        />
      )}
    </AppShell>
  );
}
