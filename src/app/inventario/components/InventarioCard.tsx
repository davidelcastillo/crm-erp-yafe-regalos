"use client";

import { useEffect, useState } from "react";
import { Product } from "@prisma/client";
import { updateProduct, deleteProduct, toggleProductActive, updateProductExtended } from "@/app/actions/product";
import { urlFoto } from "@/components/ui/FotoUploader";
import { sumStock, type StockSource } from "@/lib/inventory-stock";
import { PrendaForm } from "./PrendaForm";
import { ProductForm } from "@/app/productos/components/ProductForm";
import Swal from "sweetalert2";

interface InventarioCardProps {
  product: Product;
  dataProductId?: string;
  isHighlighted?: boolean;
  onViewMovements?: (product: Product) => void;
  /** Category options hoisted from the page (shared by all cards, avoids N+1). */
  categories?: Array<{ id: number; name: string }>;
}

type SerializedProduct = Omit<Product, "createdAt" | "updatedAt"> & {
  createdAt: string;
  updatedAt: string;
};

/** Fila de `BranchInventory` tal como la devuelve `getProductsWithBranchStock`. */
type BranchStockRow = { stock: number; branch?: { id: number; name: string } | null };
/** Portada (posición 0) y variantes que arma `getProductsWithBranchStock`. */
type ProductExtra = {
  images?: { path: string }[];
  variantes?: { nombre: string }[];
  /** Categorías del producto (N:N): la card las muestra todas. */
  categorias?: { category: { id: number; name: string } }[];
};

const MAX_SUCURSALES_VISIBLES = 3;

/**
 * Columnas de la tabla de escritorio. La cabecera de `InventarioList` y cada
 * fila la comparten: si se cambia acá, las dos se mueven juntas.
 *
 * Cada columna tiene su ancho real y las secundarias se esconden por ancho en vez
 * de aplastarse (S19): con ocho columnas fijas a ~940 px el contenido se pisaba y
 * «Stock por sucursal» terminaba encima de las acciones. El template y las celdas
 * ocultas (`hidden` en la cabecera y en la fila) van de la mano: las dos listas se
 * ordenan igual y una celda oculta saca su columna del template.
 *
 * - `md` (768): miniatura, producto, código y acciones.
 * - `lg` (1024): + precio y estado.
 * - `xl` (1280): + stock por sucursal (el sidebar vuelve a 248 px acá).
 * - `2xl` (1536): + categoría.
 *
 * La última columna (3.25rem) es de las acciones: ancho reservado para el «⋯» de
 * 44 px, así el popover y la cabecera nunca se superponen. */
export const GRILLA_INVENTARIO =
  "md:grid md:items-center md:gap-3 " +
  "md:grid-cols-[2.75rem_minmax(0,1fr)_7rem_3.25rem] " +
  "lg:grid-cols-[2.75rem_minmax(0,1fr)_7rem_6.5rem_7.5rem_3.25rem] " +
  "xl:grid-cols-[2.75rem_minmax(0,1fr)_7rem_6.5rem_7.5rem_minmax(8rem,0.9fr)_3.25rem] " +
  "2xl:grid-cols-[2.75rem_minmax(0,1fr)_7rem_8rem_6.5rem_7.5rem_minmax(8rem,0.9fr)_3.25rem]";

/** Estado del stock en píldora pastel: el texto siempre acompaña al color. */
function getStockStatus(stock: number): { tone: string; label: string } {
  if (stock === 0) {
    return { tone: "bg-negative/10 text-negative", label: "Sin stock" };
  }
  if (stock <= 5) {
    return { tone: "bg-warning/10 text-warning", label: "Stock bajo" };
  }
  return { tone: "bg-positive/10 text-positive", label: "En stock" };
}

export function InventarioCard({ product, dataProductId, isHighlighted, onViewMovements, categories = [] }: InventarioCardProps) {
  const [isEditing, setIsEditing] = useState(false);
  // Un producto normal se edita con el mismo modal del alta: el editor inline
  // de la card quedó sin uso (ver `isEditing`), el dueño decide si se borra.
  const [isEditingProduct, setIsEditingProduct] = useState(false);
  // Una prenda no se edita con el formulario de producto: tiene su ficha (U3).
  const [isEditingPrenda, setIsEditingPrenda] = useState(false);
  // En escritorio los tres accesos de la fila se pliegan detrás del «⋯».
  const [accionesAbiertas, setAccionesAbiertas] = useState(false);

  // Escape cierra el menú de acciones: sin trampa de foco, es un popover.
  useEffect(() => {
    if (!accionesAbiertas) return;
    const cerrar = (event: KeyboardEvent) => {
      if (event.key === "Escape") setAccionesAbiertas(false);
    };
    document.addEventListener("keydown", cerrar);
    return () => document.removeEventListener("keydown", cerrar);
  }, [accionesAbiertas]);

  // Un popover se cierra también al tocar afuera: si no, el único cierre es
  // volver a tocar el mismo «⋯» o apretar Escape, y quedan varios abiertos.
  useEffect(() => {
    if (!accionesAbiertas) return;
    const cerrar = (event: PointerEvent) => {
      const destino = event.target as HTMLElement | null;
      if (!destino?.closest("[data-acciones-menu]")) setAccionesAbiertas(false);
    };
    document.addEventListener("pointerdown", cerrar);
    return () => document.removeEventListener("pointerdown", cerrar);
  }, [accionesAbiertas]);
  // Sum stock across all branch rows: correct for "Todas" and for a single branch.
  const displayStock = sumStock(product as unknown as StockSource);
  const [localName, setLocalName] = useState(product.name);
  const [localDescription, setLocalDescription] = useState(product.description || "");
  const [localPrice, setLocalPrice] = useState(product.price ? Number(product.price) : 0);
  const [localCategoryId, setLocalCategoryId] = useState<number | null>(product.categoryId ?? null);

  // Stock status for badge based on displayed stock (0 if no branch context)
  const status = getStockStatus(displayStock);

  const handleEdit = () => {
    if (product.kind === "PRENDA") {
      setIsEditingPrenda(true);
      return;
    }
    setIsEditingProduct(true);
  };

  const handleCancel = () => {
    setIsEditing(false);
    setLocalName(product.name);
    setLocalDescription(product.description || "");
    setLocalPrice(product.price ? Number(product.price) : 0);
    setLocalCategoryId(product.categoryId ?? null);
  };

   const handleSave = async () => {
     try {
       // 1. Update product fields (name, description, price, categoryId).
       //    El stock NO se toca acá: se cambia solo por movimientos auditables
       //    (Entrada/Salida, Mover Stock) o por compras y ventas (S20).
       const result = await updateProductExtended({
         id: product.id,
         name: localName,
         description: localDescription || null,
         price: localPrice,
         categoryId: localCategoryId,
         // active: product.active, // keep current active state (optional)
       });

       if (!result.success) {
         await Swal.fire({
           title: "Error",
           text: result.error || "No se pudo actualizar",
           icon: "error",
           confirmButtonColor: "#ef4444",
         });
         return;
       }

       await Swal.fire({
         title: "¡Listo!",
         text: "Producto actualizado",
         icon: "success",
         confirmButtonColor: "#22c55e",
         timer: 1500,
         showConfirmButton: false,
       });
       setIsEditing(false);
       // Refresh the page to get updated data
       window.location.reload();
     } catch (error) {
       console.error("Error updating product:", error);
       await Swal.fire({
         title: "Error",
         text: "Error al actualizar el producto",
         icon: "error",
         confirmButtonColor: "#ef4444",
       });
     }
   };

   const handleDelete = async () => {
     const result = await Swal.fire({
       title: '¿Desactivar producto?',
       text: "Esto lo marcará como inactivo pero conservará su stock e historial. ¿Continuar?",
       icon: 'warning',
       showCancelButton: true,
       confirmButtonText: 'Sí, desactivar',
       cancelButtonText: 'Cancelar',
       reverseButtons: true,
     });

     if (result.isConfirmed) {
       try {
         const res = await toggleProductActive({ id: product.id, active: false });
         if (res.success) {
           await Swal.fire({
             title: "¡Desactivado!",
             text: "Producto marcado como inactivo",
             icon: "success",
             confirmButtonColor: "#22c55e",
             timer: 1500,
             showConfirmButton: false,
           });
           window.location.reload();
         } else {
           await Swal.fire({
             title: "Error",
             text: res.error || "No se pudo desactivar",
             icon: "error",
             confirmButtonColor: "#ef4444",
           });
         }
       } catch (error) {
         console.error("Error deactivating product:", error);
         await Swal.fire({
           title: "Error",
           text: "Error al desactivar el producto",
           icon: "error",
           confirmButtonColor: "#ef4444",
         });
       }
     }
   };

  const handleViewMovements = () => {
    if (onViewMovements) {
      onViewMovements(product);
    }
  };

  if (isEditingPrenda) {
    return (
      <PrendaForm
        prenda={product}
        onClose={() => setIsEditingPrenda(false)}
        onSuccess={() => window.location.reload()}
      />
    );
  }

  // Mismo refresh que la prenda: la card se vuelve a leer del servidor.
  if (isEditingProduct) {
    return (
      <ProductForm
        product={product}
        onClose={() => setIsEditingProduct(false)}
        onSuccess={() => window.location.reload()}
      />
    );
  }

   if (isEditing) {
     // Edit mode - show form
     return (
       <div className="bg-surface rounded-2xl p-4 shadow-sm border-2 border-info">
         <div className="flex flex-col gap-3">
           <div>
             <label className="block text-xs text-ink-muted mb-1">Nombre</label>
             <input
               type="text"
               value={localName}
               onChange={(e) => setLocalName(e.target.value)}
               className="w-full px-3 py-2 bg-surface-soft rounded-lg text-ink focus:outline-none focus:ring-2 focus:ring-info/20"
             />
           </div>

           <div>
             <label className="block text-xs text-ink-muted mb-1">Descripción</label>
             <textarea
               value={localDescription}
               onChange={(e) => setLocalDescription(e.target.value)}
               rows={2}
               className="w-full px-3 py-2 bg-surface-soft rounded-lg text-ink focus:outline-none focus:ring-2 focus:ring-info/20 resize-none"
             />
           </div>

           <div>
             <label className="block text-xs text-ink-muted mb-1">Categoría</label>
             <select
               value={localCategoryId ?? ''}
               onChange={(e) => {
                 const val = e.target.value;
                 setLocalCategoryId(val === '' ? null : Number(val));
               }}
               className="w-full px-3 py-2 bg-surface-soft rounded-lg text-ink focus:outline-none focus:ring-2 focus:ring-info/20"
             >
               <option value="">Sin categoría</option>
               {categories.map(cat => (
                 <option key={cat.id} value={cat.id}>
                   {cat.name}
                 </option>
               ))}
             </select>
           </div>

           <div>
             <label className="block text-xs text-ink-muted mb-1">Código</label>
             <input
               type="text"
               value={product.code || ""}
               readOnly
               className="w-full px-3 py-2 bg-surface-strong rounded-lg text-ink font-mono text-sm"
               title="El código no se puede modificar"
             />
           </div>

           <div>
             <label className="block text-xs text-ink-muted mb-1">Prefijo</label>
             <input
               type="text"
               value={product.codePrefix || ""}
               readOnly
               className="w-full px-3 py-2 bg-surface-strong rounded-lg text-ink font-mono text-sm text-uppercase"
               title="El prefijo no se puede modificar"
             />
           </div>

           <div>
             <label className="block text-xs text-ink-muted mb-1">Precio de venta</label>
             <input
               type="number"
               step="0.01"
               min="0"
               value={localPrice}
               onChange={(e) => setLocalPrice(parseFloat(e.target.value) || 0)}
               className="w-full px-3 py-2 bg-surface-soft rounded-lg text-ink focus:outline-none focus:ring-2 focus:ring-info/20"
             />
           </div>

           <div className="flex gap-2 pt-2">
             <button onClick={handleSave} className="btn btn-primary flex-1">
               Guardar
             </button>
             <button onClick={handleCancel} className="btn btn-secondary flex-1">
               Cancelar
             </button>
           </div>
         </div>
       </div>
     );
   }

  const formatPrice = (price: unknown) => {
    let num = 0;
    if (typeof price === "number") num = price;
    else if (typeof price === "string") num = parseFloat(price);
    else if (price && typeof price === "object" && "toNumber" in price) {
      num = (price as { toNumber: () => number }).toNumber();
    }
    return new Intl.NumberFormat("es-AR", {
      style: "currency",
      currency: "ARS",
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(num);
  };

  // Sucursales donde el producto tiene stock > 0: una etiqueta por sucursal.
  const stockBranches = (
    (product as unknown as { inventory?: BranchStockRow[] }).inventory ?? []
  ).filter((row): row is BranchStockRow & { branch: { id: number; name: string } } =>
    row.stock > 0 && !!row.branch
  );
  const visibleBranches = stockBranches.slice(0, MAX_SUCURSALES_VISIBLES);
  const hiddenBranches = stockBranches.length - visibleBranches.length;
  const extra = product as unknown as ProductExtra;
  // Descripción real: vacía, solo espacios o «-» no muestran nada (reporte del dueño).
  const descripcion = product.description?.trim();
  // La primera foto por posición es la portada: la card la muestra en miniatura.
  const portada = extra.images?.[0]?.path ?? null;
  const variantes = extra.variantes ?? [];
  const categorias = extra.categorias ?? [];

// View mode - show product info
// Escritorio: una fila más de la tabla (`GRILLA_INVENTARIO`). Celular: la
// tarjeta de siempre. Es el mismo DOM: el `md:contents` del bloque de nombre
// hace que nombre, código y categorías caigan en sus columnas sin duplicarlos.
   return (
     <div className={`flex flex-wrap items-start gap-3 rounded-2xl border border-hairline bg-surface p-4 ${GRILLA_INVENTARIO} md:rounded-none md:border-0 md:bg-transparent md:px-0 md:py-3 ${isHighlighted ? "ring-2 ring-info" : ""}`} data-product-id={dataProductId}>
           {/* Miniatura de la portada; sin foto, el hueco gris del catálogo. */}
           {portada ? (
             <img
               src={urlFoto(product.id, portada)}
               alt={product.name}
               className="h-20 w-16 shrink-0 rounded-lg border border-hairline-soft object-cover md:h-[50px] md:w-10"
             />
           ) : (
             <div
               aria-hidden="true"
               className="h-20 w-16 shrink-0 rounded-lg border border-hairline-soft bg-surface-strong md:h-[50px] md:w-10"
             />
           )}
         <div className="min-w-0 flex-1 md:contents">
           {/* Dos líneas y el nombre completo en `title`: un nombre largo no aplasta la card. */}
           <h3
             title={product.name}
             className="line-clamp-2 break-words text-base font-semibold text-ink md:line-clamp-1"
           >
             {product.name}
           </h3>
           {/* Celdas condicionales con relleno: si el código falta y no se emite
               la celda, la grilla corre todas las siguientes una columna. */}
           {product.code ? (
             <code className="mt-1 block max-w-full truncate rounded bg-surface-strong px-2 py-0.5 font-mono text-xs text-ink-muted md:mt-0 md:rounded-none md:bg-transparent md:px-0 md:text-[13px]">
               {product.code}
             </code>
           ) : (
             <span aria-hidden="true" className="hidden md:block" />
           )}
           {descripcion && descripcion !== "-" && (
             <p className="mt-1 line-clamp-2 text-sm text-ink-muted md:sr-only">
               {descripcion}
             </p>
           )}
           {(categorias.length > 0 || variantes.length > 0) && (
             // Columna secundaria: recién desde `2xl` hay lugar para ella.
             <div className="mt-2 flex flex-wrap items-center gap-1.5 md:mt-0 md:hidden 2xl:block 2xl:truncate">
               {categorias.length > 0 && (
                 <ul aria-label="Categorías" className="flex flex-wrap gap-1.5 md:inline">
                   {categorias.map((fila) => (
                     <li
                       key={fila.category.id}
                       className="rounded-full bg-surface-strong px-2.5 py-1 text-xs text-ink-muted md:inline md:rounded-none md:bg-transparent md:px-0 md:py-0"
                     >
                       {fila.category.name}
                     </li>
                   ))}
                 </ul>
               )}
               {variantes.length > 0 && (
                 <ul aria-label="Variantes" className="flex flex-wrap gap-1.5 md:ml-1.5 md:inline">
                   {variantes.map((variante) => (
                     <li
                       key={variante.nombre}
                       className="rounded-full bg-surface-strong px-2.5 py-1 text-xs text-ink-muted md:inline md:rounded-none md:bg-transparent md:px-0 md:py-0"
                     >
                       {variante.nombre}
                     </li>
                   ))}
                 </ul>
               )}
             </div>
           )}
           {(categorias.length === 0 && variantes.length === 0) && (
             <span aria-hidden="true" className="hidden 2xl:block" />
           )}
         </div>
         {/* Precio y estado: en celular comparten una fila, en escritorio son
             dos columnas de la tabla (precio a la derecha, números tabulares).
             Las dos entran recién desde `lg`. */}
         <div className="flex w-full items-center justify-between gap-2 md:contents">
           <span className="text-base font-semibold text-ink tabular-nums md:hidden lg:block md:text-right">
             {formatPrice(product.price)}
           </span>
           <span className="flex items-center gap-2 md:hidden lg:flex">
             <span
               className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${status.tone}`}
             >
               {status.label}
             </span>
             <span className="text-xs text-ink-muted tabular-nums">{displayStock} uds</span>
           </span>
         </div>

       {/* Etiquetas de sucursal: en mobile envuelven y el nombre se recorta.
           En escritorio son la columna «Stock por sucursal». */}
       {stockBranches.length > 0 ? (
         <ul className="mt-3 flex flex-wrap gap-1.5 md:mt-0 md:hidden xl:flex xl:flex-nowrap xl:overflow-hidden" aria-label="Sucursales con stock">
           {visibleBranches.map((row) => (
             <li
               key={row.branch.id}
               aria-label={`Stock en ${row.branch.name}: ${row.stock} unidades`}
               className="inline-block max-w-full truncate rounded-full bg-surface-strong px-2.5 py-1 text-xs text-ink-muted md:rounded-none md:bg-transparent md:px-0 md:py-0 md:text-[13px]"
             >
               {row.branch.name} · {row.stock}
             </li>
           ))}
           {hiddenBranches > 0 && (
             <li
               aria-label={`${hiddenBranches} sucursales más`}
               className="inline-block rounded-full bg-surface-strong px-2.5 py-1 text-xs text-ink-muted md:rounded-none md:bg-transparent md:px-0 md:py-0 md:text-[13px]"
             >
               +{hiddenBranches}
             </li>
           )}
         </ul>
       ) : (
         <span aria-hidden="true" className="hidden xl:block" />
       )}

       {/* Los botones se envuelven: en un celular chico no entran los tres en una fila.
           En escritorio quedan detrás del «⋯» de la última columna. */}
       <div className="mt-3 flex w-full flex-wrap gap-2 border-t border-hairline-soft pt-3 md:relative md:mt-0 md:w-auto md:justify-end md:border-0 md:pt-0" data-acciones-menu>
         <button
           type="button"
           onClick={() => setAccionesAbiertas((abiertas) => !abiertas)}
           aria-expanded={accionesAbiertas}
           aria-label={`Más acciones para ${product.code || product.name}`}
           className="hidden h-11 w-11 items-center justify-center rounded-full text-ink-muted hover:bg-surface-strong focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent md:inline-flex"
         >
           <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
             <path d="M5 12h.01M12 12h.01M19 12h.01" />
           </svg>
         </button>
         <div className={accionesAbiertas
           ? "flex w-full flex-wrap gap-2 md:absolute md:right-0 md:top-full md:z-20 md:w-52 md:flex-col md:rounded-xl md:border md:border-hairline md:bg-surface md:p-3 md:shadow-[var(--shadow-card)]"
           : "flex w-full flex-wrap gap-2 md:hidden"}>
         <button onClick={() => { setAccionesAbiertas(false); handleEdit(); }} className="btn btn-secondary flex-1 whitespace-nowrap md:w-full md:flex-none md:text-sm">
           Editar
         </button>
         <button onClick={() => { setAccionesAbiertas(false); handleViewMovements(); }} className="btn btn-primary flex-1 whitespace-nowrap md:w-full md:flex-none md:text-sm">
           Ver Movimientos
         </button>
          <button onClick={() => { setAccionesAbiertas(false); handleDelete(); }} className="btn btn-danger flex-1 whitespace-nowrap md:w-full md:flex-none md:text-sm">
            Desactivar
          </button>
         </div>
       </div>
     </div>
   );
 }