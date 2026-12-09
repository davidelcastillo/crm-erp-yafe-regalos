// src/app/ventas/page.tsx
'use client';

import Link from "next/link";
import { getProducts } from '../actions/product';
import { getSales } from '../actions/sale';
import { getBranchOptions } from '../actions/branch';
import { SalesList } from './components/SalesList';
import { AddSaleButton } from './components/AddSaleButton';
import { CashMovementsModal } from './components/CashMovementsModal';
import { CashCloseModal } from './components/CashCloseModal';
import { OptionsMenuModal, type MenuOption } from '@/components/ui/OptionsMenuModal';
import { ActionCard } from '@/components/ui/ActionCard';
import { Spinner } from '@/components/ui/Spinner';
import { CardSkeleton, Skeleton } from '@/components/ui/Skeleton';
import { BranchSelector } from '@/components/ui/BranchSelector';
import { AppShell, CLASE_MENU } from '@/components/ui/AppShell';
import { useBranch } from '@/lib/context/BranchContext';
import { useReloadKey } from '@/lib/hooks/useReloadKey';
import { formatearNumero } from '@/lib/format';
import { useEffect, useState } from 'react';

/** Paso del acceso único a la caja (S4): el menú o ya una de sus acciones. */
type CashStep = 'menu' | 'movimientos' | 'cierre';

/** Opciones del paso 1; los ids son los pasos que abren los modales de abajo. */
const OPCIONES_CAJA: MenuOption[] = [
  { id: 'movimientos', label: 'Movimientos de caja', hint: 'Ingresos y egresos de una sucursal' },
  { id: 'cierre', label: 'Cerrar caja', hint: 'Corte del turno por sucursal' },
];

const PAGE_SIZE = 20;
const DEBOUNCE_MS = 300;

/**
 * Carga: la forma de la fila de encabezado y la de la lista que va a llegar,
 * con las mismas medidas que la página, para que no salte al terminar (S2). Va
 * adentro de la misma cáscara que el estado cargado, así el sidebar y el
 * submenú están desde el primer frame (S3); la barra cacao del celular la pinta
 * la cáscara con el resumen «Cargando…».
 */
const VentasLoading = () => (
  <>
    <div aria-hidden="true">
      <Skeleton className="h-[60px] rounded-2xl" />
      <Skeleton className="mt-4 h-[72px] rounded-2xl" />
      <Skeleton className="mt-4 h-[68px] rounded-2xl" />
    </div>
    <section className="rounded-[18px] border border-hairline bg-surface p-4 md:p-5">
      <Spinner label="Cargando ventas..." />
      <div className="mt-6 space-y-4">
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
      </div>
    </section>
  </>
);

type BranchOption = { id: number; name: string };

export default function VentasPage() {
  const [reloadKey, bump] = useReloadKey();
  const [products, setProducts] = useState<never[]>([]);
  const [sales, setSales] = useState<never[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  // La sucursal elegida vive en el BranchContext global (la escribe el selector
  // del encabezado y también el dashboard): leerla de acá y no de un estado
  // local evita que el header muestre una sucursal mientras la caja vuelve a
  // preguntarla (M2, segunda vuelta).
  const { branchId, setBranchId } = useBranch();
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  // Sucursales y acceso a la caja (plata), pedidos en S14.
  const [branches, setBranches] = useState<BranchOption[]>([]);
  // Un solo acceso a la caja (S4): abre el menú y desde ahí el paso elegido.
  const [cashStep, setCashStep] = useState<CashStep | null>(null);

  // Las sucursales se cargan una vez: las necesita el modal de caja.
  useEffect(() => {
    let cancelled = false;
    getBranchOptions().then((result) => {
      if (!cancelled && result.success && result.data) {
        setBranches(result.data as BranchOption[]);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  // Debounce the search input (300 ms) before hitting getSales.
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search]);

  // Los productos no dependen de la búsqueda: se piden una vez por sucursal y
  // sobreviven a cada tecla (antes se re-pedían en el mismo Promise.all que las
  // ventas).
  useEffect(() => {
    let cancelled = false;
    getProducts(branchId ?? undefined).then((result) => {
      if (cancelled) return;
      setProducts(result.success && result.data ? (result.data as never[]) : []);
    });
    return () => {
      cancelled = true;
    };
  }, [branchId, reloadKey]);

  // Las ventas sí dependen de la sucursal y de la búsqueda (debounced). El
  // listado no espera a los productos: es el que decide el fin de la carga.
  useEffect(() => {
    let cancelled = false;
    const branchParam = branchId ?? undefined;
    (async () => {
      const salesResult = await getSales({
        branchId: branchParam,
        search: debouncedSearch || undefined,
        take: PAGE_SIZE,
        skip: 0,
      });
      if (cancelled) return;
      setSales(
        salesResult.success && salesResult.data
          ? salesResult.data.items as never[]
          : []
      );
      setTotal(salesResult.success && salesResult.data ? salesResult.data.total : 0);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [branchId, debouncedSearch, reloadKey]);

  const loadMore = async () => {
    if (loadingMore) return;
    setLoadingMore(true);
    const branchParam = branchId ?? undefined;
    const salesResult = await getSales({
      branchId: branchParam,
      search: debouncedSearch || undefined,
      take: PAGE_SIZE,
      skip: sales.length,
    });
    if (salesResult.success && salesResult.data) {
      setSales((prev) => [...prev, ...(salesResult.data?.items as never[])]);
      setTotal(salesResult.data.total);
    }
    setLoadingMore(false);
  };

  // Resumen honesto de la barra cacao: el total que devolvió la consulta.
  const resumen = `${formatearNumero(total)} ${total === 1 ? 'venta registrada' : 'ventas registradas'}`;

  // Las props de la cáscara son las mismas en carga y en cargado (S4): lo único
  // que cambia es el resumen, para no mostrar «0 ventas» mientras se pide.
  const shellProps = {
    title: "Ventas",
    summary: loading ? "Cargando…" : resumen,
    activeHref: "/ventas",
    sectionActions: {
      "/ventas": [
        { label: "Movimientos de caja", onClick: () => setCashStep("movimientos") },
        { label: "Cierres de caja", href: "/ventas/cierres" },
      ],
    },
    menuItems: (
      <>
        <button
          type="button"
          onClick={() => setCashStep("movimientos")}
          className={CLASE_MENU}
        >
          Movimientos de caja
        </button>
        <Link href="/ventas/cierres" className={CLASE_MENU}>
          Cierres de caja
        </Link>
      </>
    ),
  };

  if (loading) {
    return (
      <AppShell {...shellProps}>
        <VentasLoading />
      </AppShell>
    );
  }

  return (
    <>
      <AppShell {...shellProps}>
        {/* Fila del encabezado del kit (`.main-head`): título y resumen a la
            izquierda; buscador a la derecha. El título grande se pinta acá
            desde `md`; en el celular lo lleva la barra cacao. */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="hidden font-display text-[34px] leading-tight text-ink md:block">
              Ventas
            </h1>
            <p className="hidden text-sm text-ink-muted md:mt-1 md:block">{resumen}</p>
          </div>
          <div className="flex w-full flex-wrap items-center gap-2.5 md:w-auto">
            {/* Píldora de búsqueda: la lupa va adentro, como en el kit. */}
            <div className="flex min-h-[44px] w-full items-center gap-2 rounded-full border border-hairline bg-surface px-3.5 focus-within:ring-2 focus-within:ring-accent/30 md:w-[280px]">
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
                placeholder="Buscar producto..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="min-h-[44px] w-full min-w-0 bg-transparent text-base text-ink placeholder-ink-soft outline-none"
                aria-label="Buscar producto"
                autoComplete="off"
              />
            </div>
          </div>
        </div>

        {/* Acciones de la página en celular: en escritorio viven en la barra
            cacao lateral. */}
        <div className="md:hidden" role="group" aria-label="Acciones de la página">
          <div className="flex gap-3">
            <ActionCard
              label="Caja"
              hint="Movimientos y cierre"
              tone="cacao"
              onClick={() => setCashStep('menu')}
              icon={
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <rect x="2.5" y="6.5" width="19" height="11" rx="2" strokeWidth={2} />
                  <circle cx="12" cy="12" r="2.5" strokeWidth={2} />
                  <path strokeLinecap="round" strokeWidth={2} d="M6.5 12h.01M17.5 12h.01" />
                </svg>
              }
            />
          </div>
        </div>

        {/* Panel del kit: superficie blanca, borde de 1 px y radio de 18 px. */}
        <section className="rounded-[18px] border border-hairline bg-surface p-4 md:p-5">
          {/* Fila de filtros del kit (`.filtros-sis`): la sucursal que estaba en
              el encabezado abre el panel, igual que en /inventario. */}
          <div className="mb-3.5">
            <BranchSelector
              block
              onChange={(id) => setBranchId(id)}
              label="Filtrar por sucursal"
            />
          </div>

          {sales.length === 0 ? (
            <div className="text-center py-12">
              <div className="w-16 h-16 mx-auto mb-4 rounded-full flex items-center justify-center">
                <svg className="w-8 h-8 text-ink-muted" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <rect x="2.5" y="6.5" width="19" height="11" rx="2" strokeWidth={2} />
                  <circle cx="12" cy="12" r="2.5" strokeWidth={2} />
                  <path strokeLinecap="round" strokeWidth={2} d="M6.5 12h.01M17.5 12h.01" />
                </svg>
              </div>
              <p className="text-ink-muted">
                {debouncedSearch ? 'No se encontraron ventas' : 'No hay ventas registradas'}
              </p>
              <p className="text-sm text-ink-muted mt-1">
                {debouncedSearch
                  ? 'Probá con otro producto o código'
                  : 'Toca el botón + para registrar una venta'}
              </p>
            </div>
          ) : (
            <>
              <SalesList sales={sales} />
              {sales.length < total && (
                <div className="mt-6 flex justify-center">
                  <button
                    type="button"
                    onClick={loadMore}
                    disabled={loadingMore}
                    className="btn btn-secondary w-full sm:w-auto"
                  >
                    {loadingMore ? 'Cargando...' : 'Cargar más'}
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </AppShell>
      <AddSaleButton products={products} onSuccess={bump} />
      <OptionsMenuModal
        open={cashStep === 'menu'}
        title="Caja"
        options={OPCIONES_CAJA}
        onClose={() => setCashStep(null)}
        onPick={(step) => setCashStep(step as CashStep)}
      />
      <CashMovementsModal
        open={cashStep === 'movimientos'}
        onClose={() => setCashStep(null)}
        branches={branches}
        onConfirm={bump}
        fixedBranchId={branchId}
      />
      <CashCloseModal
        open={cashStep === 'cierre'}
        onClose={() => setCashStep(null)}
        branches={branches}
        onConfirm={bump}
      />
    </>
  );
}
