// src/app/inventario/page.tsx
'use client';

import { getProductsWithBranchStock } from "../actions/inventory";
import { getBranchOptions } from "../actions/branch";
import { getCategoryOptions, createCategory } from "../actions/category";
import { InventarioList } from "./components/InventarioList";
import {
  InventoryFilters,
  type InventorySortOption,
} from "./components/InventoryFilters";
import { getCategoriaPrendaOptions } from "../actions/prendaTaxonomy";
import { MovementsModal } from "@/components/ui/MovementsModal";
import { BranchFilterDropdown } from "@/components/ui/BranchFilterDropdown";
import { OptionsMenuModal, type MenuOption } from "@/components/ui/OptionsMenuModal";
import { Spinner } from "@/components/ui/Spinner";
import { CardSkeleton, Skeleton } from "@/components/ui/Skeleton";
import { AddProductButton } from "../productos/components/AddProductButton";
import { ProductForm } from "../productos/components/ProductForm";
import { BulkProductForm } from "../productos/components/BulkProductForm";
import { PrendaForm } from "./components/PrendaForm";
import { AppShell, CLASE_MENU } from "@/components/ui/AppShell";
import Link from "next/link";
import { useEffect, useState, useCallback, useMemo } from 'react';
import { useReloadKey } from '@/lib/hooks/useReloadKey';
import { sumStock, type StockSource } from '@/lib/inventory-stock';
import { Product } from "@prisma/client";
import Swal from "sweetalert2";

type BranchOption = { id: number; name: string };
type CategoryOption = { id: number; name: string };

/** Producto con la categoría que trae `getProductsWithBranchStock` (búsqueda por nombre de categoría).
 *  En una prenda la categoría es la de prenda (`prenda.categoria`), no `categoryId`. */
type InventoryProduct = Product & {
  category: { id: number; name: string } | null;
  /** Categorías del producto (N:N): el filtro coincide con cualquiera. */
  categorias?: { category: { id: number; name: string } }[];
  prenda?: {
    categoriaId: number;
    categoria: { id: number; name: string } | null;
  } | null;
};

/** Paso previo del alta (S5): un producto, varios o una prenda en el mismo modal. */
type AltaStep = 'menu' | 'unico' | 'masivo' | 'prenda';

/** Opciones del paso 1 del alta; los ids son los modales de abajo. */
const OPCIONES_ALTA: MenuOption[] = [
  { id: 'unico', label: 'Un producto', hint: 'Alta de a uno, con descripción' },
  { id: 'masivo', label: 'Varios productos', hint: 'Hasta 50 en una sola carga' },
  { id: 'prenda', label: 'Prenda', hint: 'Ropa second hand o nueva' },
];

/**
 * Recuentos reales del catálogo cargado (la sucursal elegida ya viene aplicada
 * en `products`): alimentan el subtítulo del encabezado y el conmutador de
 * stock bajo. No hay números inventados ni agrupaciones que la app no tenga.
 */
type InventoryStats = { total: number; lowStock: number; totalUnits: number };

/** La línea de recuentos del kit: una sola, en dos lugares según el ancho. */
const resumenDeCatalogo = (stats: InventoryStats) =>
  `${stats.total} productos · ${stats.lowStock} con stock bajo · ${stats.totalUnits} unidades`;

/**
 * Carga: las formas de la fila del encabezado y la hoja blanca, con las
 * medidas de la lista que va a llegar, para que nada salte al terminar
 * (S2). Va adentro de la misma cáscara que el estado cargado, así el sidebar y
 * el submenú están desde el primer frame (S3); la barra cacao del celular la
 * pinta la cáscara con el resumen «Cargando…», y la separación entre bloques la
 * pone la cáscara, igual que en el estado cargado.
 */
const InventarioLoading = () => (
  <>
    <Skeleton className="h-[20px] w-[240px] rounded-lg" />
    {/* Encabezado: buscador y acción primaria (`.head-actions` del kit). */}
    <div className="flex flex-wrap gap-2.5">
      <Skeleton className="h-[44px] rounded-full md:w-[280px]" />
      <Skeleton className="h-[44px] w-[180px] rounded-full" />
    </div>
    <section className="rounded-[18px] border border-hairline bg-surface p-4 md:p-5">
      <Spinner label="Cargando inventario..." />
      {/* Fila de filtros del panel: sucursal, categoría, orden y stock bajo. */}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Skeleton className="h-[44px] rounded-xl" />
        <Skeleton className="h-[44px] rounded-xl" />
        <Skeleton className="h-[44px] rounded-xl" />
        <Skeleton className="h-[44px] rounded-full" />
      </div>
      <div className="mt-6 space-y-4">
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
      </div>
    </section>
  </>
);

export default function InventarioPage() {
  const [products, setProducts] = useState<InventoryProduct[]>([]);
  const [reloadKey, bumpReloadKey] = useReloadKey();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [movementsModalOpen, setMovementsModalOpen] = useState(false);
  const [selectedProductForMovements, setSelectedProductForMovements] = useState<Product | null>(null);
  const [branchId, setBranchId] = useState<number | null>(null);

  // Phase 3: opciones de sucursal y categoría para la fila de filtros.
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  // Las prendas se catalogan con `CategoriaPrenda`, no con `Category`: el
  // selector de categoría junta las dos listas y las compara por nombre.
  const [prendaCategories, setPrendaCategories] = useState<CategoryOption[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  // Un solo acceso al alta (S5): el paso previo elige un producto o varios.
  const [altaStep, setAltaStep] = useState<AltaStep | null>(null);

  // Task 4.6: unified search that drives the in-memory filter of the loaded
  // catalog (M3: antes cada término disparaba una consulta al servidor).
  const [search, setSearch] = useState('');
  // Pestaña «Stock bajo» de la fila de arriba del panel: el mismo conmutador
  // que antes vivía dentro de la lista, ahora a la vista de toda la página.
  const [showOnlyLowStock, setShowOnlyLowStock] = useState(false);
  // El orden vive acá, junto a la categoría: los dos selectores de la lista
  // comparten contenedor y control (S2).
  const [sortBy, setSortBy] = useState<InventorySortOption>('code');

  const fetchProducts = useCallback(async (bId: number | null) => {
    const result = await getProductsWithBranchStock({
      branchId: bId ?? undefined,
      activeOnly: true,
    });
    if (!result.success) {
      throw new Error(result.error ?? 'Failed to load products');
    }
    return result.data as InventoryProduct[];
  }, []);

  // Load the catalog whenever the branch changes or a mutation asks for it.
  // The cancelled-flag prevents a stale response from overwriting a newer one.
  useEffect(() => {
    let cancelled = false;
    fetchProducts(branchId)
      .then((data) => {
        if (cancelled) return;
        setProducts(data);
        setError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Error al cargar productos');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [branchId, reloadKey, fetchProducts]);

  // Búsqueda y categoría se filtran en memoria, como en los modales de stock:
  // el catálogo se pide una vez por sucursal, no una vez por letra.
  const visibleProducts = useMemo(() => {
    const term = search.trim().toLowerCase();
    const byTerm = term
      ? products.filter(
          (p) =>
            p.name.toLowerCase().includes(term) ||
            p.code.toLowerCase().includes(term) ||
            (p.description ?? '').toLowerCase().includes(term) ||
            (p.category?.name ?? '').toLowerCase().includes(term)
        )
      : products;
    if (selectedCategory === null) return byTerm;
    // Una prenda lleva su categoría en la ficha; un producto, en el puente
    // (varias, todas equivalentes): alcanza con que una coincida. Se compara
    // por nombre porque `CategoriaPrenda` y `Category` son tablas distintas y
    // sus ids se pisan (1..n en las dos).
    return byTerm.filter(
      (p) =>
        p.prenda?.categoria?.name === selectedCategory ||
        (p.categorias ?? []).some((fila) => fila.category.name === selectedCategory)
    );
  }, [products, search, selectedCategory]);

  // `Tipo` ya no se elige: el selector de categoría junta las dos listas,
  // prenda y producto, y deduplica por nombre.
  const categoryOptions = useMemo(() => {
    const nombres = [...prendaCategories, ...categories].map((categoria) => categoria.name);
    return [...new Set(nombres)];
  }, [prendaCategories, categories]);

  // Recuentos honestos del catálogo cargado (la sucursal elegida ya viene
  // aplicada en `products`): alimentan el subtítulo y el conmutador de stock
  // bajo. Una sola línea, dos lugares del kit: la barra cacao en el celular y
  // el `h1` en escritorio.
  const stats = useMemo<InventoryStats>(() => {
    const read = (p: InventoryProduct) => sumStock(p as unknown as StockSource);
    return {
      total: products.length,
      lowStock: products.filter((p) => read(p) <= 5).length,
      totalUnits: products.reduce((sum, p) => sum + read(p), 0),
    };
  }, [products]);
  const resumen = resumenDeCatalogo(stats);

  // Load branch + category options once on mount (for the filters and the
  // Move Stock modal, which needs the branch list to choose origen/destino).
  useEffect(() => {
    (async () => {
      const [branchRes, categoryRes, prendaCategoryRes] = await Promise.all([
        getBranchOptions(),
        getCategoryOptions(),
        getCategoriaPrendaOptions(),
      ]);
      if (branchRes.success && branchRes.data) setBranches(branchRes.data as BranchOption[]);
      if (categoryRes.success && categoryRes.data) setCategories(categoryRes.data as CategoryOption[]);
      if (prendaCategoryRes.success && prendaCategoryRes.data) {
        setPrendaCategories(prendaCategoryRes.data as CategoryOption[]);
      }
    })();
  }, []);

  // Refetch tras crear un producto desde el FAB. Los filtros activos (sucursal,
  // categoría y búsqueda) no se resetean: los dos últimos son locales (M3).
  const handleProductCreated = () => {
    bumpReloadKey();
  };

  // "Nueva categoría" del header — patrón Swal exacto de CategorySelector
  // (input text, maxlength 100, validación vacío/>100). Ante éxito refresca
  // getCategoryOptions → setCategories (alimenta InventoryFilters); ante
  // error (incluido P2002) muestra Swal error y NO muta la lista local.
  const handleCreateCategory = async () => {
    const modal = await Swal.fire({
      title: "Nueva categoría",
      input: "text",
      inputLabel: "Nombre",
      inputPlaceholder: "Ej: Limpieza, Alimentos…",
      inputAttributes: { maxlength: "100", autocapitalize: "on" },
      showCancelButton: true,
      confirmButtonText: "Crear",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "var(--palette-brand-action)",
      cancelButtonColor: "var(--palette-secondary-gray)",
      inputValidator: (value) => {
        if (!value || !value.trim()) return "El nombre es requerido";
        if (value.length > 100) return "Máximo 100 caracteres";
        return null;
      },
    });

    if (!modal.isConfirmed) return;

    const result = await createCategory({ name: modal.value.trim() });
    if (result.success && result.data) {
      const categoryRes = await getCategoryOptions();
      if (categoryRes.success && categoryRes.data) {
        setCategories(categoryRes.data as CategoryOption[]);
      }
      await Swal.fire({
        title: "Categoría creada",
        text: `Se creó "${result.data.name}"`,
        icon: "success",
        confirmButtonColor: "var(--palette-brand-action)",
        confirmButtonText: "Aceptar",
      });
    } else {
      await Swal.fire({
        title: "Error",
        text: result.error ?? "No se pudo crear la categoría",
        icon: "error",
        confirmButtonColor: "var(--danger)",
        confirmButtonText: "Aceptar",
      });
    }
  };

  // Las props de la cáscara son las mismas en carga y en cargado (S4): lo único
  // que cambia es el resumen, para no mostrar recuentos en cero mientras se pide.
  const shellProps = {
    title: "Inventario",
    summary: loading ? "Cargando…" : resumen,
    activeHref: "/inventario",
    sectionActions: {
      "/inventario": [
        {
          label: "Inactivos",
          icon: "M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14",
          href: "/inventario/inactivos",
        },
      ],
    },
    menuItems: (
      <>
        <Link href="/inventario/inactivos" className={CLASE_MENU}>
          Inactivos
        </Link>
        <Link href="/categorias" className={CLASE_MENU}>
          Categorías
        </Link>
        {/* «Nueva categoría»: la celda que abre carga sus propias sucursales. */}
        <button type="button" onClick={handleCreateCategory} className={CLASE_MENU}>
          Nueva categoría
        </button>
      </>
    ),
  };

  if (loading) {
    return (
      <AppShell {...shellProps}>
        <InventarioLoading />
      </AppShell>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-background pb-20">
        <main className="px-6 py-8">
          <div className="bg-negative/10 border border-negative/30 rounded-lg p-4">
            <p className="text-negative">{error}</p>
            <button
              onClick={() => window.location.reload()}
              className="btn btn-secondary mt-2"
            >
              Reintentar
            </button>
          </div>
        </main>
      </div>
    );
  }

  return (
    <AppShell {...shellProps}>
      {/* Fila del encabezado del kit (`.main-head`): título y recuentos a la
          izquierda; buscador y acción primaria a la derecha (`.head-actions`).
          El título grande se pinta acá desde `md`; en el celular lo lleva la
          barra cacao, con el mismo resumen adentro. */}
      <div data-inventario-head className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="hidden font-display text-[34px] leading-tight text-ink md:block">
            Inventario
          </h1>
          {/* Recuentos reales del catálogo cargado: no hay número inventado. En
              el celular esta línea va adentro de la barra cacao (el kit). */}
          <p className="hidden text-sm text-ink-muted md:mt-1 md:block">
            {resumen}
          </p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2.5 md:w-auto">
          {/* Píldora de búsqueda: la lupa va adentro, como en el kit. */}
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
              placeholder="Buscar producto..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="min-h-[44px] w-full min-w-0 bg-transparent text-base text-ink placeholder-ink-soft outline-none"
              aria-label="Buscar producto"
              autoComplete="off"
            />
          </div>
          {/* Acción primaria del kit: el mismo nodo que en el celular flota
              abajo a la derecha, acá queda inline al lado del buscador. Uno
              solo, no dos: un duplicado rompe el acceso por `aria-label`. */}
          <AddProductButton
            open={altaStep !== null}
            onOpenChange={(abierto) => setAltaStep(abierto ? 'menu' : null)}
            onSuccess={handleProductCreated}
          />
        </div>
      </div>

      {/* Panel del kit: superficie blanca, borde de 1 px y radio de 18 px. */}
      <section data-inventario-panel className="rounded-[18px] border border-hairline bg-surface p-4 md:p-5">

        {/* Fila de filtros del kit (`.filtros-sis`): la sucursal que estaba en el
            encabezado abre la fila, y el conmutador de stock bajo cierra. */}
        <div className="mb-3.5">
          <InventoryFilters
            branchFilter={
              <BranchFilterDropdown
                selectedId={branchId}
                onValueChange={setBranchId}
              />
            }
            categories={categoryOptions}
            selectedCategory={selectedCategory}
            onCategoryChange={setSelectedCategory}
            sortBy={sortBy}
            onSortChange={setSortBy}
            showOnlyLowStock={showOnlyLowStock}
            onLowStockChange={setShowOnlyLowStock}
            lowStockCount={stats.lowStock}
          />
        </div>

        <InventarioList 
          products={visibleProducts} 
          searchActive={search.trim() !== ''}
          categories={categories}
          sortBy={sortBy}
          showOnlyLowStock={showOnlyLowStock}
          onViewMovements={(product) => {
            setSelectedProductForMovements(product);
            setMovementsModalOpen(true);
          }}
        />

      </section>

      {/* Movements Modal */}
      {selectedProductForMovements && (
        <MovementsModal
          product={selectedProductForMovements}
          branchId={branchId}
          isOpen={movementsModalOpen}
          onClose={() => {
            setMovementsModalOpen(false);
            setSelectedProductForMovements(null);
          }}
        />
      )}

      {/* Al paso previo del alta lo abre la acción primaria del encabezado; los
          modales de cada camino viven acá. Scrim propio z-[60] de cada modal,
          SIN wrapper z-[70]: la píldora (z-40) queda cubierta por el scrim. */}
      <OptionsMenuModal
        open={altaStep === 'menu'}
        title="Nuevo producto"
        subtitle="¿Cuántos productos vas a cargar?"
        options={OPCIONES_ALTA}
        onClose={() => setAltaStep(null)}
        onPick={(id) => setAltaStep(id as AltaStep)}
      />
      {altaStep === 'unico' && (
        <ProductForm
          product={null}
          branches={branches}
          onSuccess={handleProductCreated}
          onClose={() => setAltaStep(null)}
        />
      )}
      {altaStep === 'masivo' && (
        <BulkProductForm
          branches={branches}
          onSuccess={handleProductCreated}
          onClose={() => setAltaStep(null)}
        />
      )}
      {altaStep === 'prenda' && (
        <PrendaForm
          branches={branches}
          onSuccess={handleProductCreated}
          onClose={() => setAltaStep(null)}
        />
      )}
    </AppShell>
  );
}