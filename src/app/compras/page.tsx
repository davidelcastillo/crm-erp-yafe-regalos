// src/app/compras/page.tsx
'use client';

import { getProducts } from '../actions/product';
import { getPurchases } from '../actions/purchase';
import { PurchasesList } from './components/PurchasesList';
import { AddPurchaseButton } from './components/AddPurchaseButton';
import { BranchSelector } from '@/components/ui/BranchSelector';
import { AppShell } from '@/components/ui/AppShell';
import { Spinner } from '@/components/ui/Spinner';
import { CardSkeleton, Skeleton } from '@/components/ui/Skeleton';
import { useReloadKey } from '@/lib/hooks/useReloadKey';
import { useEffect, useState } from 'react';

/**
 * Carga: la forma del encabezado y la de la lista que va a llegar, adentro de la
 * misma cáscara que el estado cargado (S3, R4), así el sidebar y el header cacao
 * están desde el primer frame. La página no tiene buscador ni banda de acciones,
 * así que el esqueleto tampoco los inventa.
 */
const ComprasLoading = () => (
  <>
    <div aria-hidden="true">
      <Skeleton className="h-[60px] rounded-2xl" />
    </div>
    <section className="rounded-[18px] border border-hairline bg-surface p-4 md:p-5">
      <Spinner label="Cargando compras..." />
      <div className="mt-6 space-y-4">
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
      </div>
    </section>
  </>
);

export default function ComprasPage() {
  const [reloadKey, bump] = useReloadKey();
  const [products, setProducts] = useState<never[]>([]);
  const [purchases, setPurchases] = useState<never[]>([]);
  const [loading, setLoading] = useState(true);
  const [branchId, setBranchId] = useState<number | null>(null);

  // Resumen honesto de la barra cacao: el recuento que devolvió la consulta.
  const resumen = `${purchases.length} ${
    purchases.length === 1 ? 'compra registrada' : 'compras registradas'
  }`;

  // Las props de la cáscara son las mismas en carga y en cargado (R4): lo único
  // que cambia es el resumen, para no mostrar «0 compras» mientras se pide.
  const shellProps = {
    title: 'Compras',
    summary: loading ? 'Cargando…' : resumen,
    activeHref: '/compras',
  };

  useEffect(() => {
    let cancelled = false;
    const branchParam = branchId ?? undefined;
    (async () => {
      const [productsResult, purchasesResult] = await Promise.all([
        // Para cargar una compra se ofrecen todos los productos activos: la compra
        // es la que crea el stock en la sucursal, no al revés (bug 2 del usuario).
        getProducts(),
        getPurchases({ branchId: branchParam }),
      ]);
      if (cancelled) return;
      setProducts(productsResult.success && productsResult.data ? productsResult.data as never[] : []);
      setPurchases(purchasesResult.success && purchasesResult.data ? purchasesResult.data as never[] : []);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [branchId, reloadKey]);

  if (loading) {
    return (
      <AppShell {...shellProps}>
        <ComprasLoading />
      </AppShell>
    );
  }

  return (
    <>
      <AppShell {...shellProps}>
        {/* Encabezado del kit: título y resumen de datos reales. El título
            grande se pinta desde `md`; en el celular lo lleva la barra cacao. */}
        <div className="hidden md:block">
          <h1 className="font-display text-[34px] leading-tight text-ink">Compras</h1>
          <p className="mt-1 text-sm text-ink-muted">{resumen}</p>
        </div>

        {/* Panel del kit: la sucursal abre la fila de filtros, adentro del panel
            y nunca suelta entre el encabezado y la lista (R1). */}
        <section className="rounded-[18px] border border-hairline bg-surface p-4 md:p-5">
          <div className="mb-3.5">
            <BranchSelector
              block
              onChange={(id) => setBranchId(id)}
              label="Filtrar por sucursal"
            />
          </div>

          {purchases.length === 0 ? (
            <div className="text-center py-12">
              <div className="w-16 h-16 mx-auto mb-4 rounded-full flex items-center justify-center">
                <svg className="w-8 h-8 text-ink-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 11-4 0 2 2 0 014 0z" />
                </svg>
              </div>
              <p className="text-ink-muted">No hay compras registradas</p>
              <p className="text-sm text-ink-muted mt-1">Toca el botón + para registrar una compra</p>
            </div>
          ) : (
            <PurchasesList purchases={purchases} />
          )}
        </section>
      </AppShell>

      <AddPurchaseButton products={products} onSuccess={bump} />
    </>
  );
}
