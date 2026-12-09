// src/app/inventario/inactivos/page.tsx
'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { getInactiveProducts, reactivateProduct } from '@/app/actions/product';
import type { Product } from '@prisma/client';
import Swal from 'sweetalert2';
import { AppShell } from '@/components/ui/AppShell';
import { ProductSortToggle } from '@/components/ui/ProductSortToggle';
import { sortProducts, type ProductSortMode } from '@/lib/product-order';
import { Spinner } from '@/components/ui/Spinner';
import { CardSkeleton, Skeleton } from '@/components/ui/Skeleton';
import { formatearMonto, formatearNumero } from '@/lib/format';

type InactiveProduct = Product & { category: { id: number; name: string } | null };

const DEBOUNCE_MS = 300;

/** Resumen de la cáscara (R6): recuento real de la lista que se está viendo. */
const resumenDeInactivos = (total: number) =>
  `${formatearNumero(total)} ${total === 1 ? 'producto inactivo' : 'productos inactivos'}`;

/**
 * Carga: la forma del encabezado, el buscador con el regreso y la fila de orden
 * del panel, adentro de la misma cáscara que el estado cargado (R4), así el
 * sidebar y el header cacao están desde el primer frame.
 */
const InactivosLoading = () => (
  <>
    <Skeleton className="h-[20px] w-[240px]" />
    <div className="flex flex-wrap gap-2.5">
      <Skeleton className="h-[44px] rounded-full md:w-[280px]" />
      <Skeleton className="h-[44px] w-[180px] rounded-full" />
    </div>
    <section className="rounded-[18px] border border-hairline bg-surface p-4 md:p-5">
      <Spinner label="Cargando inactivos..." />
      <div className="mt-4">
        <Skeleton className="h-[52px] w-[260px] rounded-xl" />
      </div>
      <div className="mt-6 space-y-4">
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
      </div>
    </section>
  </>
);

export default function InactivosPage() {
  const [products, setProducts] = useState<InactiveProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  // S4: el default de todas las listas es por código.
  const [sortMode, setSortMode] = useState<ProductSortMode>('code');

  const loadProducts = async () => {
    setLoading(true);
    try {
      const result = await getInactiveProducts();
      if (result.success) {
        setProducts(result.data as InactiveProduct[]);
        setError(null);
      } else {
        setError(result.error || 'Error loading products');
      }
    } catch {
      setError('Error loading products');
    } finally {
      setLoading(false);
    }
  };

  const handleReactivate = async (id: number) => {
    const confirm = await Swal.fire({
      title: 'Reactivar producto',
      text: 'El producto volverá a estar disponible en los selectores de compras y ventas.',
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: "var(--palette-brand-action)",
      cancelButtonColor: '#6a6a6a',
      confirmButtonText: 'Sí, reactivar',
    });
    if (!confirm.isConfirmed) return;

    const result = await reactivateProduct({ id });
    if (result.success) {
      await Swal.fire({
        title: 'Producto reactivado',
        text: 'El producto ha sido reactivado correctamente.',
        icon: 'success',
        confirmButtonColor: "var(--palette-brand-action)",
      });
      await loadProducts();
    } else {
      await Swal.fire({
        title: 'Error',
        text: result.error || 'Error al reactivar el producto',
        icon: 'error',
        confirmButtonColor: '#dc2626',
      });
    }
  };

  // La lista se carga una sola vez: el filtro es local, así que escribir no golpea el servidor.
  useEffect(() => {
    loadProducts();
  }, []);

  // Igual que en /ventas y /inventario: el filtro se aplica 300 ms después de la última tecla.
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim().toLowerCase()), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search]);

  // El orden se aplica sobre la lista ya cargada, con el helper compartido (S4).
  const visibleProducts = sortProducts(
    debouncedSearch
      ? products.filter(
          (p) =>
            p.name.toLowerCase().includes(debouncedSearch) ||
            (p.code && p.code.toLowerCase().includes(debouncedSearch))
        )
      : products,
    sortMode
  );

  const resumen = resumenDeInactivos(visibleProducts.length);

  // Mismas props de la cáscara en carga y en cargado: cambia solo el resumen.
  // La sección activa es Inventario: los inactivos cuelgan de ahí y así el
  // sidebar no queda sin destino marcado.
  const shellProps = {
    title: 'Productos inactivos',
    summary: loading ? 'Cargando…' : resumen,
    activeHref: '/inventario',
  };

  if (loading) {
    return (
      <AppShell {...shellProps}>
        <InactivosLoading />
      </AppShell>
    );
  }

  return (
    <AppShell {...shellProps}>
      {/* Encabezado del kit: título y recuento real a la izquierda; buscador y
          regreso a la derecha. En el celular el título va en la barra cacao. */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="hidden min-w-0 md:block">
          <h1 className="font-display text-[34px] leading-tight text-ink">Productos inactivos</h1>
          <p className="mt-1 text-sm text-ink-muted">{resumen}</p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2.5 md:w-auto">
          {/* Píldora de búsqueda del kit: la lupa va adentro. */}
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
              placeholder="Buscar por nombre o código..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="min-h-[44px] w-full min-w-0 bg-transparent text-base text-ink placeholder-ink-soft outline-none"
              aria-label="Buscar producto"
              autoComplete="off"
            />
          </div>
          {/* El regreso sigue a la vista —el dueño lo pidió fuera del ☰— pero
              ahora es el botón secundario del kit: borde de cacao, sin relleno. */}
          <Link
            href="/inventario"
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border-2 border-ink px-5 text-sm font-semibold text-ink transition-colors hover:bg-surface-soft touch-manipulation"
          >
            <svg className="h-[18px] w-[18px] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            Volver a inventario
          </Link>
        </div>
      </div>

      {/* Panel del kit: abre con su fila de filtros —acá el orden— y sigue con
          la lista. Los filtros no quedan sueltos fuera del panel (R1). */}
      <section
        data-inactivos-panel
        className="rounded-[18px] border border-hairline bg-surface p-4 md:p-5"
      >
        <div className="mb-3.5">
          <span className="field-label">Ordenar por</span>
          <ProductSortToggle value={sortMode} onChange={setSortMode} />
        </div>

        {error && (
          <p
            role="alert"
            className="rounded-xl border border-hairline bg-error-surface px-4 py-3 text-sm text-error-ink"
          >
            {error}
          </p>
        )}

        {visibleProducts.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-ink-muted">
              {search.trim()
                ? 'Ningún producto coincide con la búsqueda'
                : 'No hay productos inactivos'}
            </p>
          </div>
        ) : (
          <ul className="space-y-4">
            {visibleProducts.map((product) => (
              <li key={product.id} className="rounded-2xl border border-hairline bg-surface p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <h2 className="text-base font-semibold text-ink break-words">
                      {product.name}
                    </h2>
                    <p className="mt-0.5 text-sm text-ink-muted break-words">
                      Código: {product.code ?? '-'}
                    </p>
                    <p className="mt-1 text-base font-semibold text-ink">
                      {formatearMonto(Number(product.price ?? 0))}
                    </p>
                  </div>

                  {/* La columna de acción no se encoge: el nombre es el que envuelve. */}
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleReactivate(product.id)}
                      className="btn btn-primary whitespace-nowrap"
                    >
                      Activar
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </AppShell>
  );
}
