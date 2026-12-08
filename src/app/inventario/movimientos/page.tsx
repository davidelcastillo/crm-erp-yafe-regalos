// src/app/inventario/movimientos/page.tsx
'use client';

import { getBranchMovements } from '@/app/actions/inventory';
import { getProducts } from '@/app/actions/product';
import { getBranchOptions } from '@/app/actions/branch';
import { AppShell } from '@/components/ui/AppShell';
import { ActionCard } from '@/components/ui/ActionCard';
import { BranchFilterDropdown } from '@/components/ui/BranchFilterDropdown';
import { Spinner } from '@/components/ui/Spinner';
import { CardSkeleton, Skeleton } from '@/components/ui/Skeleton';
import { MoveStockModal } from '../components/MoveStockModal';
import { MovimientosList, type MovimientoDeStock } from './components/MovimientosList';
import { formatearNumero } from '@/lib/format';
import { useReloadKey } from '@/lib/hooks/useReloadKey';
import { useEffect, useMemo, useState } from 'react';

type BranchOption = { id: number; name: string };
type ProductoCodigo = { id: number; code: string };

/** Resumen de la cáscara (R6): recuento real, en plural o singular. */
const resumenDeMovimientos = (total: number) =>
  `${formatearNumero(total)} ${total === 1 ? 'movimiento' : 'movimientos'}`;

/**
 * Carga: la forma del encabezado, el buscador con su acción, la fila de filtros
 * y la lista, adentro de la misma cáscara que el estado cargado (R4), así el
 * sidebar y el header cacao están desde el primer frame.
 */
const MovimientosLoading = () => (
  <>
    <Skeleton className="h-[20px] w-[240px]" />
    <div className="flex flex-wrap gap-2.5">
      <Skeleton className="h-[44px] rounded-full md:w-[280px]" />
      <Skeleton className="h-[44px] w-[200px] rounded-full" />
    </div>
    <section className="rounded-[18px] border border-hairline bg-surface p-4 md:p-5">
      <Spinner label="Cargando movimientos..." />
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

export default function MovimientosDeStockPage() {
  const [movimientos, setMovimientos] = useState<MovimientoDeStock[]>([]);
  // id del producto → código: el libro de sucursal no lo trae, el catálogo sí.
  const [codigos, setCodigos] = useState<Record<number, string>>({});
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [branchId, setBranchId] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [transferir, setTransferir] = useState(false);
  const [reloadKey, bumpReloadKey] = useReloadKey();

  useEffect(() => {
    let cancelled = false;
    // La sucursal filtra en la consulta; el código y las sucursales del modal se
    // piden una vez y se reusan (no hay una consulta por letra).
    (async () => {
      const [movimientosResult, productosResult, sucursalesResult] = await Promise.all([
        getBranchMovements({ branchId: branchId ?? undefined }),
        getProducts(),
        getBranchOptions(),
      ]);
      if (cancelled) return;

      if (movimientosResult.success && movimientosResult.data) {
        // `parseArray` serializa las fechas a ISO; el tipo de la acción todavía
        // las declara `Date`, por eso el doble salto.
        setMovimientos(movimientosResult.data as unknown as MovimientoDeStock[]);
        setError(null);
      } else {
        setMovimientos([]);
        setError(movimientosResult.error ?? 'No se pudieron cargar los movimientos');
      }

      // Solo el catálogo activo: un producto dado de baja pierde su código acá.
      // shortcut: los movimientos de productos inactivos se ven sin código,
      // ampliar a inactivos si el dueño los quiere buscar.
      if (productosResult.success && productosResult.data) {
        setCodigos(
          Object.fromEntries(
            (productosResult.data as ProductoCodigo[]).map((producto) => [producto.id, producto.code])
          )
        );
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

  // Búsqueda en memoria, igual que /inventario: por código o por nombre.
  const visibles = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return movimientos;
    return movimientos.filter((movimiento) => {
      const codigo = (codigos[movimiento.product?.id ?? 0] ?? '').toLowerCase();
      return (
        codigo.includes(term) || (movimiento.product?.name ?? '').toLowerCase().includes(term)
      );
    });
  }, [movimientos, codigos, search]);

  const resumen = resumenDeMovimientos(visibles.length);

  // Mismas props de la cáscara en carga y en cargado: cambia solo el resumen.
  const shellProps = {
    title: 'Movimientos de stock',
    summary: loading ? 'Cargando…' : resumen,
    activeHref: '/inventario/movimientos',
  };

  if (loading) {
    return (
      <AppShell {...shellProps}>
        <MovimientosLoading />
      </AppShell>
    );
  }

  return (
    <AppShell {...shellProps}>
      {/* Encabezado del kit: título y resumen de datos reales a la izquierda;
          buscador y acción primaria a la derecha. En el celular el título va en
          la barra cacao. */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="hidden min-w-0 md:block">
          <h1 className="font-display text-[34px] leading-tight text-ink">Movimientos de stock</h1>
          <p className="mt-1 text-sm text-ink-muted">{resumen}</p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2.5 md:w-auto">
          <div className="flex min-h-[44px] w-full items-center gap-2 rounded-full border-[1.5px] border-hairline bg-surface px-3.5 focus-within:ring-2 focus-within:ring-accent/30 md:w-[280px]">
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
              placeholder="Buscar producto o código..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="min-h-[44px] w-full min-w-0 bg-transparent text-base text-ink placeholder-ink-soft outline-none"
              aria-label="Buscar por código o producto"
              autoComplete="off"
            />
          </div>
          <button
            type="button"
            onClick={() => setTransferir(true)}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-ink px-5 text-sm font-semibold text-light-surface transition-colors touch-manipulation hover:brightness-110 md:w-auto"
          >
            <svg className="h-[18px] w-[18px] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4" />
            </svg>
            Transferir entre sucursales
          </button>
        </div>
      </div>

      {/* Acción de la página en celular (R1): en escritorio vive en el
          encabezado, donde el sidebar no la tapa. */}
      <div className="md:hidden" role="group" aria-label="Acciones de la página">
        <ActionCard
          label="Transferir"
          hint="Mover stock entre sucursales"
          tone="cacao"
          onClick={() => setTransferir(true)}
          icon={
            <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4" />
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
        ) : visibles.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-ink-muted">
              {search.trim() ? 'Ningún movimiento coincide con la búsqueda' : 'No hay movimientos registrados'}
            </p>
          </div>
        ) : (
          <MovimientosList movimientos={visibles} codigos={codigos} />
        )}
      </section>

      {/* El modal de nuevo movimiento es el de siempre, en sus pasos (S12). */}
      {transferir && (
        <MoveStockModal
          open
          onClose={() => setTransferir(false)}
          productId={0}
          branches={branches}
          onConfirm={bumpReloadKey}
        />
      )}
    </AppShell>
  );
}
