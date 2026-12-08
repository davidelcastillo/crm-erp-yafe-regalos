"use client";

import type { ReactNode } from 'react';
import { FilterSelect } from '@/components/ui/FilterSelect';

export interface InventoryFiltersProps {
  /**
   * Selector de sucursal: la página arma el control (carga sus propias
   * sucursales) y acá abre la fila, como el primer filtro de `.filtros-sis`.
   */
  branchFilter?: ReactNode;
  /**
   * Categorías de prenda y de producto en una sola lista de nombres: son dos
   * tablas distintas, y el nombre es lo único que significa lo mismo en ambas.
   */
  categories: string[];
  selectedCategory: string | null;
  onCategoryChange: (categoryName: string | null) => void;
  sortBy: InventorySortOption;
  onSortChange: (sortBy: InventorySortOption) => void;
  /** Conmutador «Stock bajo (N)»: es binario, por eso botón y no `select`. */
  showOnlyLowStock: boolean;
  onLowStockChange: (showOnlyLowStock: boolean) => void;
  /** Recuento real de productos con stock bajo (los que calcula la página). */
  lowStockCount: number;
}

/**
 * Opciones de orden de las listas de inventario. Nombres y valores en un solo
 * lugar: el filtro de la página y el ordenamiento de `InventarioList` no
 * pueden desincronizarse.
 */
export const INVENTORY_SORT_OPTIONS = [
  { value: 'code', label: 'Código' },
  { value: 'updated', label: 'Última modificación' },
  { value: 'name', label: 'Por nombre' },
  { value: 'stock-asc', label: 'Stock: menor a mayor' },
  { value: 'stock-desc', label: 'Stock: mayor a menor' },
] as const;

export type InventorySortOption = (typeof INVENTORY_SORT_OPTIONS)[number]['value'];

/** Valor del filtro de categoría que significa «sin filtrar». */
const TODAS = '';

/**
 * Píldora del conmutador de stock bajo, con las medidas del kit (`.tab`): alto
 * de 44 px y la activa en cacao con texto crema. En el celular ocupa el ancho
 * de la columna y el texto va a 16 px; desde `md` vuelve al 14 px del kit.
 */
const CLASE_CONMUTADOR =
  'inline-flex min-h-[44px] w-full items-center justify-center rounded-full border-[1.5px] px-3.5 text-base font-semibold whitespace-nowrap transition-colors touch-manipulation md:text-sm';
const CONMUTADOR_ACTIVO = 'border-ink bg-ink text-light-surface';
const CONMUTADOR_INACTIVO =
  'border-hairline bg-surface text-ink hover:bg-surface-strong';

export const InventoryFilters = ({
  branchFilter,
  categories,
  selectedCategory,
  onCategoryChange,
  sortBy,
  onSortChange,
  showOnlyLowStock,
  onLowStockChange,
  lowStockCount,
}: InventoryFiltersProps) => {
  // Sin categorías cargadas no hay nada que elegir: se oculta el selector.
  const hideCategory = categories.length === 0;

  return (
    <div className="space-y-3">
      {/* La fila de filtros del kit (`.filtros-sis`): sucursal, categoría, orden
          y el conmutador de stock bajo, con `FilterSelect` o el desplegable de
          sucursal. En celular van apilados a lo ancho; desde `sm` en dos
          columnas, así el conmutador comparte fila con «Ordenar por» y no queda
          solo como una píldora suelta. El kit no tiene filtro de tipo. */}
      <div className="grid gap-3 sm:grid-cols-2">
        {branchFilter && (
          // «relative»: la lista del filtro se despliega pegada a su botón.
          <div className="relative">
            <span className="field-label">Stock por sucursal</span>
            {branchFilter}
          </div>
        )}
        {!hideCategory && (
          <div>
            <span className="field-label">Categoría</span>
            <FilterSelect
              label="Categoría"
              value={selectedCategory === null ? TODAS : selectedCategory}
              options={[
                { value: TODAS, label: 'Todas las categorías' },
                ...categories.map((name) => ({ value: name, label: name })),
              ]}
              onChange={(value) => onCategoryChange(value === TODAS ? null : value)}
            />
          </div>
        )}
        <div>
          <span className="field-label">Ordenar por</span>
          <FilterSelect
            label="Ordenar por"
            value={sortBy}
            options={[...INVENTORY_SORT_OPTIONS]}
            onChange={(value) => onSortChange(value as InventorySortOption)}
          />
        </div>
        {/* Sin rótulo arriba: el nombre del conmutador ya dice qué filtra. Se
            alinea con la base de los `select` de su misma fila. */}
        <div className="flex items-end">
          <button
            type="button"
            aria-pressed={showOnlyLowStock}
            onClick={() => onLowStockChange(!showOnlyLowStock)}
            className={`${CLASE_CONMUTADOR} ${
              showOnlyLowStock ? CONMUTADOR_ACTIVO : CONMUTADOR_INACTIVO
            }`}
          >
            Stock bajo ({lowStockCount})
          </button>
        </div>
      </div>
    </div>
  );
};
