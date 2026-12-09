"use client";

import { useMemo } from "react";
import { Product } from "@prisma/client";
import { InventarioCard, GRILLA_INVENTARIO } from "./InventarioCard";
import { Reveal } from "@/components/ui/Reveal";
import { sumStock, type StockSource } from "@/lib/inventory-stock";
import { sortProducts } from "@/lib/product-order";
import type { InventorySortOption } from "./InventoryFilters";

interface InventarioListProps {
  products: Product[];
  onViewMovements?: (product: Product) => void;
  /** True when the unified (server-side) search is active, to tweak empty states. */
  searchActive?: boolean;
  /** Category options hoisted from the page (shared by all cards, avoids N+1). */
  categories?: Array<{ id: number; name: string }>;
  /** El orden vive en la página, junto al filtro de categoría (mismo control). */
  sortBy: InventorySortOption;
  /** El conmutador de stock bajo vive en la fila de filtros del panel. */
  showOnlyLowStock?: boolean;
}

/** Sum stock across every branch row (inventory[0] alone is wrong for "Todas"). */
function readStock(p: Product): number {
  return sumStock(p as unknown as StockSource);
}

export function InventarioList({ products, onViewMovements, searchActive = false, categories = [], sortBy, showOnlyLowStock = false }: InventarioListProps) {
  // Filter (low stock only) and sort products. Search is handled server-side.
  const filteredProducts = useMemo(() => {
    let result = [...products];

    // Filter by low stock (uses branch stock when available)
    if (showOnlyLowStock) {
      result = result.filter((p) => readStock(p) <= 5);
    }

    // Sort. Por código es el default de todas las listas de productos (S4).
    switch (sortBy) {
      case "name":
        result.sort((a, b) => a.name.localeCompare(b.name));
        break;
      case "stock-asc":
        result.sort((a, b) => readStock(a) - readStock(b));
        break;
      case "stock-desc":
        result.sort((a, b) => readStock(b) - readStock(a));
        break;
      case "updated":
        return sortProducts(result, "updated");
      case "code":
      default:
        return sortProducts(result, "code");
    }

    return result;
  }, [products, sortBy, showOnlyLowStock]);

  // Los recuentos no se pintan acá: subieron al subtítulo del encabezado (barra
  // cacao en el celular, bajo el `h1` en escritorio). Adentro del panel queda la
  // fila de filtros y la lista (tabla o tarjetas).
  return (
    <div>
      {/* Cabecera de la tabla: chica y suave, no grita. Solo escritorio, y con la
          misma agenda de columnas que la fila (S19): las que se esconden por ancho
          sacan su celda de acá y del template, en el mismo orden. La última celda
          es la columna de acciones: queda vacía, con su ancho reservado. */}
      <div
        className={`hidden border-b border-hairline py-3 text-xs font-semibold text-ink-muted ${GRILLA_INVENTARIO}`}
      >
        <span aria-hidden="true" />
        <span>Prenda</span>
        <span>Código</span>
        <span className="hidden 2xl:block">Categoría</span>
        <span className="hidden text-right lg:block">Precio</span>
        <span className="hidden lg:block">Estado</span>
        <span className="hidden xl:block">Stock por sucursal</span>
        <span aria-hidden="true" />
      </div>

      <div className="flex flex-col gap-3 md:gap-0 md:divide-y md:divide-hairline">
        {filteredProducts.length === 0 ? (
          <div className="text-center py-8 text-ink-muted">
            {searchActive || showOnlyLowStock
              ? "No se encontraron productos"
              : "No hay productos en el inventario"}
          </div>
        ) : (
          filteredProducts.map((product, index) => (
            <Reveal key={product.id} index={index}>
              <InventarioCard
                product={product}
                data-product-id={product.id}
                onViewMovements={onViewMovements}
                categories={categories}
              />
            </Reveal>
          ))
        )}
      </div>
    </div>
  );
}
