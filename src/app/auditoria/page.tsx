// src/app/auditoria/page.tsx
'use client';

import { getBranchMovements } from '@/app/actions/inventory';
import { getCashMovements } from '@/app/actions/cash';
import { getSales } from '@/app/actions/sale';
import { getPurchases } from '@/app/actions/purchase';
import { getBranchOptions } from '@/app/actions/branch';
import { AppShell } from '@/components/ui/AppShell';
import { BranchFilterDropdown } from '@/components/ui/BranchFilterDropdown';
import { Spinner } from '@/components/ui/Spinner';
import { CardSkeleton, Skeleton } from '@/components/ui/Skeleton';
import { formatearNumero } from '@/lib/format';
import { useEffect, useMemo, useState } from 'react';
import { RegistrosList } from './components/RegistrosList';
import {
  FILTROS_DE_ORIGEN,
  filtrarRegistros,
  unificarAuditoria,
  type FiltroDeOrigen,
  type RegistroDeAuditoria,
} from './registros';


/** Resumen de la cáscara (R6): recuento real, en plural o singular. */
const resumenDeRegistros = (total: number) =>
  `${formatearNumero(total)} ${total === 1 ? 'registro' : 'registros'}`;

const CLASE_FILTRO =
  'inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full border-[1.5px] px-3.5 text-sm font-semibold whitespace-nowrap transition-colors touch-manipulation';
const FILTRO_ACTIVO = 'border-ink bg-ink text-light-surface';
const FILTRO_INACTIVO = 'border-hairline bg-surface text-ink hover:border-hairline-strong';

const CLASE_FECHA =
  'min-h-[44px] w-full rounded-xl border-[1.5px] border-hairline bg-surface px-3 text-base text-ink focus-visible:ring-2 focus-visible:ring-accent/30 outline-none';

/**
 * Carga: el encabezado, el buscador, la fila de filtros y la lista, adentro de
 * la misma cáscara que el estado cargado (R4), así el sidebar y el header cacao
 * están desde el primer frame.
 */
const AuditoriaLoading = () => (
  <>
    <Skeleton className="hidden h-[52px] w-[280px] md:block" />
    <Skeleton className="h-[44px] w-full rounded-full md:w-[320px]" />
    <section className="rounded-[18px] border border-hairline bg-surface p-4 md:p-5">
      <Spinner label="Cargando la auditoría..." />
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Skeleton className="h-[44px] rounded-xl" />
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

export default function AuditoriaPage() {
  const [registros, setRegistros] = useState<RegistroDeAuditoria[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sucursalId, setSucursalId] = useState<number | null>(null);
  const [origen, setOrigen] = useState<FiltroDeOrigen>('TODO');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [busqueda, setBusqueda] = useState('');

  useEffect(() => {
    let cancelled = false;
    // Solo la sucursal va en la consulta: cada acción la soporta. El rango de
    // fechas se aplica en memoria porque ventas y compras filtran `endDate` a
    // las 00:00 y perderían el día elegido; así los cuatro orígenes coinciden.
    // shortcut: el libro de stock trae hasta 200 filas; si un rango las supera,
    // quedan las 200 más nuevas. Cambia cuando la acción acepte fecha y página.
    const branchParam = sucursalId ?? undefined;
    (async () => {
      const [ventas, compras, caja, stock, sucursales] = await Promise.all([
        getSales({ branchId: branchParam, take: 200 }),
        getPurchases({ branchId: branchParam }),
        getCashMovements({ branchId: branchParam, take: 200 }),
        getBranchMovements({ branchId: branchParam }),
        getBranchOptions(),
      ]);
      if (cancelled) return;

      // La consulta de caja devuelve el id de la sucursal, no su nombre: se
      // resuelve con las opciones que ya se piden para el filtro.
      const nombresDeSucursal = Object.fromEntries(
        (sucursales.success && sucursales.data ? sucursales.data : []).map((sucursal) => [
          sucursal.id,
          sucursal.name,
        ])
      );

      setRegistros(
        unificarAuditoria({
          ventas: ventas.success && ventas.data ? ventas.data.items : [],
          compras: compras.success && compras.data ? compras.data : [],
          movimientosDeCaja: caja.success && caja.data ? caja.data.items : [],
          movimientosDeStock: stock.success && stock.data ? stock.data : [],
          nombresDeSucursal,
        })
      );

      // Un origen que falla no esconde los otros: se avisa y se muestra lo que hay.
      const fallas = [ventas, compras, caja, stock].flatMap((resultado) =>
        resultado.success ? [] : [resultado.error]
      );
      setError(fallas[0] ?? null);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [sucursalId]);

  const visibles = useMemo(
    () => filtrarRegistros(registros, { origen, busqueda, desde, hasta }),
    [registros, origen, busqueda, desde, hasta]
  );

  const resumen = resumenDeRegistros(visibles.length);

  const shellProps = {
    title: 'Auditoría',
    summary: loading ? 'Cargando…' : resumen,
    activeHref: '/auditoria',
  };

  if (loading) {
    return (
      <AppShell {...shellProps}>
        <AuditoriaLoading />
      </AppShell>
    );
  }

  return (
    <AppShell {...shellProps}>
      {/* Encabezado del kit: título, resumen real y el aviso de solo lectura. */}
      <div className="hidden md:block">
        <h1 className="font-display text-[34px] leading-tight text-ink">Auditoría</h1>
        <p className="mt-1 text-sm text-ink-muted">Todo lo que pasó en el sistema, por sucursal</p>
      </div>

      {/* Buscador del kit, arriba del panel (R1). */}
      <div className="flex items-center gap-2 rounded-full border-[1.5px] border-hairline bg-surface px-3.5 focus-within:ring-2 focus-within:ring-accent/30 md:w-[320px]">
        <svg
          className="h-[18px] w-[18px] shrink-0 text-ink-muted"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          aria-hidden="true"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z" />
        </svg>
        <input
          type="search"
          placeholder="Buscar detalle, producto o persona..."
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          className="min-h-[44px] w-full min-w-0 bg-transparent text-base text-ink placeholder-ink-soft outline-none"
          aria-label="Buscar en la auditoría"
          autoComplete="off"
        />
      </div>

      {/* Panel del kit: abre con su fila de filtros y sigue con la lista (R1). */}
      <section className="rounded-[18px] border border-hairline bg-surface p-4 md:p-5">
        <div className="mb-3.5 grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <span className="field-label">Tipo de registro</span>
            <div role="group" aria-label="Tipo de registro" className="flex flex-wrap gap-2">
              {FILTROS_DE_ORIGEN.map((filtro) => (
                <button
                  key={filtro.id}
                  type="button"
                  aria-pressed={origen === filtro.id}
                  onClick={() => setOrigen(filtro.id)}
                  className={`${CLASE_FILTRO} ${
                    origen === filtro.id ? FILTRO_ACTIVO : FILTRO_INACTIVO
                  }`}
                >
                  {filtro.etiqueta}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="field-label">Sucursal</span>
            <BranchFilterDropdown selectedId={sucursalId} onValueChange={setSucursalId} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label>
              <span className="field-label">Desde</span>
              <input
                type="date"
                value={desde}
                onChange={(e) => setDesde(e.target.value)}
                className={CLASE_FECHA}
              />
            </label>
            <label>
              <span className="field-label">Hasta</span>
              <input
                type="date"
                value={hasta}
                onChange={(e) => setHasta(e.target.value)}
                className={CLASE_FECHA}
              />
            </label>
          </div>
        </div>

        <p className="mb-3.5 rounded-xl bg-surface-inset px-4 py-3 text-sm text-ink">
          Este registro no se puede editar ni borrar: muestra qué pasó, cuándo y en qué sucursal.
        </p>

        {error && (
          <p role="alert" className="mb-3.5 rounded-xl border border-hairline bg-error-surface px-4 py-3 text-sm text-error-ink">
            {error}
          </p>
        )}

        {visibles.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-ink-muted">
              {busqueda.trim() || origen !== 'TODO' || desde || hasta
                ? 'Ningún registro coincide con la búsqueda'
                : 'No hay registros para estos filtros'}
            </p>
          </div>
        ) : (
          <RegistrosList registros={visibles} />
        )}
      </section>
    </AppShell>
  );
}
