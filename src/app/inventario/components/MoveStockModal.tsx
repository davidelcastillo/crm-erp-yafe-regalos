"use client";

import { useMemo, useState } from "react";
import {
  moveStockBatchBetweenBranches,
  getBranchInventory,
  getCombinacionesDisponibles,
} from "@/app/actions/inventory";
import Swal from "sweetalert2";
import { BranchPicker } from "@/components/ui/BranchPicker";
import { ProductSortToggle } from "@/components/ui/ProductSortToggle";
import { useProductSortMode } from "@/lib/hooks/useProductSortMode";
import { sortProducts } from "@/lib/product-order";
import type { StockMovementReceipt } from "@/lib/stock-movement-receipt";
import { StockMovementReceiptPanel } from "./StockMovementReceiptPanel";

export interface MoveStockModalProps {
  open: boolean;
  onClose: () => void;
  productId: number; // This prop is no longer used but kept for compatibility
  branches: Array<{ id: number; name: string }>;
  onConfirm: () => void;
}

type MovableProduct = {
  id: number;
  name: string;
  code: string;
  stock: number;
  updatedAt?: string | null;
};
type Step = 1 | 2;

/** Combinación (talle + variante) con el stock del producto, no el de la sucursal. */
type Combinacion = { talle: string; variante?: string | null; stock: number };

const claveCombo = (productId: number, c: Combinacion) =>
  `${productId}:${c.talle}:${c.variante ?? ""}`;

const nombreCombo = (c: Combinacion) =>
  c.variante ? `Talle ${c.talle} · ${c.variante}` : `Talle ${c.talle}`;

const numero = (valor: string | undefined) => parseInt(valor ?? "", 10) || 0;

export const MoveStockModal = ({
  open,
  onClose,
  productId,
  branches,
  onConfirm,
}: MoveStockModalProps) => {
  const [step, setStep] = useState<Step>(1);
  const [receipt, setReceipt] = useState<StockMovementReceipt | null>(null);
  const [sourceBranchId, setSourceBranchId] = useState<number | null>(null);
  const [destBranchId, setDestBranchId] = useState<number | null>(null);
  const [productOptions, setProductOptions] = useState<MovableProduct[]>([]);
  const [busqueda, setBusqueda] = useState("");
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [quantities, setQuantities] = useState<Record<number, string>>({});
  /** Por producto: sus combinaciones. Vacío = prenda sin talles (campo único). */
  const [combinaciones, setCombinaciones] = useState<Record<number, Combinacion[]>>({});
  const [comboCantidades, setComboCantidades] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [loadingOrigin, setLoadingOrigin] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Mismo control y misma memoria que el resto de las listas de productos.
  const [sortMode, setSortMode] = useProductSortMode();

  const selectedRows = useMemo(
    () => productOptions.filter((p) => selectedIds.includes(p.id)),    [productOptions, selectedIds]
  );

  /** Filtro local del paso 2: por nombre o por código, como en Entrada/Salida. */
  const visibles = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    const filtrados = texto
      ? productOptions.filter(
          (p) =>
            p.name.toLowerCase().includes(texto) ||
            (p.code ?? "").toLowerCase().includes(texto)
        )
      : productOptions;
    return sortProducts(filtrados, sortMode);
  }, [productOptions, busqueda, sortMode]);

  const summary = useMemo(
    () => ({
      count: selectedRows.length,
      total: selectedRows.reduce((acc, p) => acc + cantidadDe(p), 0),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `cantidadDe` lee estos mismos estados
    [selectedRows, quantities, combinaciones, comboCantidades]
  );

  const summaryText = `${summary.count} ${
    summary.count === 1 ? "producto" : "productos"
  } · ${summary.total} unidades`;

  /** Error inline por fila (derivado de quantities + stock de la fila). */
  const rowErrors = useMemo(() => {
    const errors: Record<number, string> = {};
    for (const p of selectedRows) {
      const combos = combinaciones[p.id] ?? [];
      if (combos.length > 0) {
        // Prenda con talles: la cantidad va por combinación.
        const pedidas = combos.filter(
          (c) => numero(comboCantidades[claveCombo(p.id, c)]) > 0
        );
        if (pedidas.length === 0) {
          errors[p.id] = "Poné la cantidad de al menos un talle";
          continue;
        }
        const excedida = pedidas.find(
          (c) => numero(comboCantidades[claveCombo(p.id, c)]) > c.stock
        );
        if (excedida) {
          errors[p.id] = `La combinación "${nombreCombo(excedida)}" no tiene stock suficiente (${excedida.stock})`;
          continue;
        }
        const total = pedidas.reduce(
          (acc, c) => acc + numero(comboCantidades[claveCombo(p.id, c)]),
          0
        );
        if (total > p.stock) {
          errors[p.id] = `Las cantidades superan el stock de la sucursal (${p.stock})`;
        }
        continue;
      }
      const q = quantities[p.id];
      if (q === undefined || q === "") {
        errors[p.id] = "Ingresá una cantidad";
        continue;
      }
      const num = parseInt(q, 10);
      if (!Number.isInteger(num) || num < 1) {
        errors[p.id] = "Cantidad inválida";
        continue;
      }
      if (num > p.stock) {
        errors[p.id] = `La cantidad supera el stock disponible (${p.stock})`;
      }
    }
    return errors;
  }, [selectedRows, quantities, combinaciones, comboCantidades]);

  const isValid =
    selectedRows.length > 0 &&
    selectedRows.every((p) => !rowErrors[p.id]);

  /** Carga los productos de la sucursal origen; el avance al paso 2 lo confirma «Siguiente». */
  const handleOriginChange = async (branchId: number | null) => {
    setSourceBranchId(branchId);
    setError(null);
    if (branchId === null) {
      setProductOptions([]);
      setSelectedIds([]);
      setQuantities({});
      setBusqueda("");
      setStep(1);
      return;
    }
    setLoadingOrigin(true);
    try {
      const res = await getBranchInventory({ branchId });
      if (res.success) {
        setProductOptions(res.data as MovableProduct[]);
        setSelectedIds([]);
        setQuantities({});
        setBusqueda("");
      } else {
        setError(res.error || "Error al cargar productos");
      }
    } finally {
      setLoadingOrigin(false);
    }
  };

  const toggleSelection = (id: number) => {
    const isSelected = selectedIds.includes(id);
    if (isSelected) {
      setSelectedIds(selectedIds.filter((x) => x !== id));
      setQuantities((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      setComboCantidades((prev) =>
        Object.fromEntries(
          Object.entries(prev).filter(([clave]) => !clave.startsWith(`${id}:`))
        )
      );
    } else {
      setSelectedIds([...selectedIds, id]);
      void cargarCombinaciones(id);
    }
  };

  /**
   * Las combinaciones se piden al elegir el producto. La lectura es por producto
   * (no por sucursal), así que el stock que devuelve es el del sistema: la UI no
   * lo atribuye a la sucursal.
   */
  const cargarCombinaciones = async (productId: number) => {
    if (sourceBranchId === null || combinaciones[productId]) return;
    const res = await getCombinacionesDisponibles({ branchId: sourceBranchId, productId });
    setCombinaciones((prev) => ({
      ...prev,
      [productId]: res.success ? (res.data as Combinacion[]) : [],
    }));
    if (!res.success) setError(res.error ?? "Error al obtener las combinaciones del producto");
  };

  const handleComboCantidad = (productId: number, c: Combinacion, value: string) => {
    setComboCantidades((prev) => ({ ...prev, [claveCombo(productId, c)]: value }));
  };

  /** Unidades de la fila: por combinación si la prenda tiene talles, si no la cantidad única. */
  function cantidadDe(p: MovableProduct) {
    const combos = combinaciones[p.id] ?? [];
    if (combos.length === 0) return numero(quantities[p.id]);
    return combos.reduce(
      (acc, c) => acc + numero(comboCantidades[claveCombo(p.id, c)]),
      0
    );
  }

  const handleQuantityChange = (id: number, value: string) => {
    setQuantities((prev) => ({ ...prev, [id]: value }));
  };

  const handleSubmit = async () => {
    if (sourceBranchId === null || destBranchId === null || !isValid) return;

    const confirm = await Swal.fire({
      title: "¿Mover stock?",
      html: `<p>${summaryText}</p>`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "var(--palette-brand-action)",
      cancelButtonColor: "var(--palette-secondary-gray)",
      confirmButtonText: "Sí, mover",
      cancelButtonText: "Cancelar",
    });
    if (!confirm.isConfirmed) return;

    setPending(true);
    setError(null);
    try {
      const payload = {
        sourceBranchId,
        destBranchId,
        performedBy: "admin", // TODO: desde auth context (igual que el código actual)
        items: selectedRows.flatMap((p) => {
          const combos = combinaciones[p.id] ?? [];
          if (combos.length === 0) {
            return [{ productId: p.id, quantity: numero(quantities[p.id]) }];
          }
          // Una fila del lote por combinación con cantidad (producto+talle+variante es la clave).
          return combos
            .map((c) => ({
              productId: p.id,
              quantity: numero(comboCantidades[claveCombo(p.id, c)]),
              talle: c.talle,
              variante: c.variante || undefined,
            }))
            .filter((item) => item.quantity > 0);
        }),
      };
      const res = await moveStockBatchBetweenBranches(payload);
      if (res.success && res.data) {
        setReceipt(res.data.receipt);
        onConfirm();
      } else {
        await Swal.fire({
          title: "Error",
          text: res.error || "Error al mover stock",
          icon: "error",
          confirmButtonColor: "var(--danger)",
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al mover stock");
    } finally {
      setPending(false);
    }
  };

  if (!open) {
    return null;
  }

  if (receipt) {
    return <StockMovementReceiptPanel receipt={receipt} onClose={() => { setReceipt(null); onClose(); }} />;
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-scrim p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="move-stock-title"
    >
      {/* Cáscara del kit: blanco, radio de modal y velo suave de 2 px. */}
      <div
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-[22px] bg-surface p-6 shadow-[0_24px_48px_-16px_rgba(74,44,42,0.45)] animate-scale-in md:max-h-[85vh] md:max-w-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2
            id="move-stock-title"
            className="font-display text-2xl italic leading-tight text-ink"
          >
            Mover Stock
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="btn btn-icon btn-round text-ink-muted hover:bg-surface-inset"
            aria-label="Cerrar"
          >
            <svg
              className="w-6 h-6 text-ink-muted"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>

        {error && <p className="mb-4 text-sm text-error">{error}</p>}

        {/* Paso 1: es un solo bloque, así que desde `md` las cards de sucursal van
            en dos columnas y la acción deja de estirarse a lo ancho del panel. */}
        {step === 1 && (
          <div>
            <p className="block text-xs text-ink-muted mb-2">Sucursal origen</p>
            <BranchPicker
              branches={branches}
              value={sourceBranchId}
              onChange={handleOriginChange}
              label="Sucursal origen"
              emptyLabel="No hay sucursales activas"
              columns={2}
            />
            <div className="md:flex md:justify-center">
              <button
                type="button"
                onClick={() => setStep(2)}
                disabled={sourceBranchId === null || loadingOrigin || error !== null || pending}
                className="btn btn-primary w-full mt-6 md:w-auto"
              >
                Siguiente
              </button>
            </div>
          </div>
        )}

        {/* Desde `md` la lista se opera a la izquierda y el resumen con la acción
            va a la derecha; en celular se apilan en ese mismo orden. */}
        {step === 2 && (
          <div>
            <p className="block text-xs text-ink-muted mb-2">Sucursal destino</p>
            <BranchPicker
              branches={branches}
              value={destBranchId}
              onChange={setDestBranchId}
              disabledIds={sourceBranchId === null ? [] : [sourceBranchId]}
              label="Sucursal destino"
              emptyLabel="No hay sucursales activas"
              columns={2}
            />

            <div className="md:grid md:grid-cols-2 md:gap-5 md:items-start">
              <section className="mt-4">
                <p className="block text-xs text-ink-muted mb-2">
                  Productos con stock en la sucursal de origen
                </p>

                <input
                  type="search"
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  placeholder="Buscar por nombre o código"
                  aria-label="Buscar producto"
                  className="mb-3 min-h-[48px] w-full rounded-xl border border-border-gray px-3 py-3 text-base outline-none transition-all focus:border-accent focus:ring-2 focus:ring-accent/30 touch-manipulation"
                />

                <div className="flex justify-center mb-3">
                  <ProductSortToggle value={sortMode} onChange={setSortMode} />
                </div>

                {productOptions.length === 0 ? (
                  <p className="py-8 text-center text-sm text-ink-muted">
                    No hay productos con stock en esta sucursal
                  </p>
                ) : visibles.length === 0 ? (
                  <p className="py-8 text-center text-sm text-ink-muted">
                    No encontramos productos con ese nombre o código
                  </p>
                ) : (
                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {visibles.map((p) => {
                      const combos = combinaciones[p.id] ?? [];
                      return (
                      <div
                        key={p.id}
                        className="rounded-xl p-3 transition-colors hover:bg-surface-inset"
                      >
                        <div className="flex items-center gap-3 min-h-[44px]">
                          <input
                            type="checkbox"
                            id={`ms-check-${p.id}`}
                            checked={selectedIds.includes(p.id)}
                            onChange={() => toggleSelection(p.id)}
                            aria-label={`Seleccionar ${p.name}`}
                            className="w-5 h-5 accent-accent"
                          />
                          <div className="flex-1 min-w-0">
                            <label
                              htmlFor={`ms-check-${p.id}`}
                              className="block text-sm font-medium text-ink truncate cursor-pointer"
                            >
                              {p.name}
                            </label>
                            <span className="block text-xs text-ink-muted">
                              Stock: {p.stock}
                            </span>
                            {rowErrors[p.id] && (
                              <span className="block text-xs text-error mt-1">
                                {rowErrors[p.id]}
                              </span>
                            )}
                          </div>
                          {combos.length === 0 && (
                            <input
                              type="number"
                              min={1}
                              max={p.stock}
                              value={quantities[p.id] ?? ""}
                              onChange={(e) =>
                                handleQuantityChange(p.id, e.target.value)
                              }
                              disabled={!selectedIds.includes(p.id) || pending}
                              aria-label={`Cantidad ${p.name}`}
                              className="w-20 rounded-xl border border-border-gray px-3 py-3 text-base tabular-nums text-right outline-none transition-all focus:border-accent focus:ring-2 focus:ring-accent/30 disabled:opacity-40 disabled:cursor-not-allowed"
                            />
                          )}
                        </div>

                        {/* Prenda con talles: una cantidad por combinación. El stock
                            es el del producto en todo el sistema, no el de la sucursal. */}
                        {combos.length > 0 && (
                          <div className="mt-2 ml-8 space-y-1">
                            <p className="text-xs text-ink-muted">
                              Elegí la cantidad de cada talle. El stock por talle es el total del
                              producto, no de esta sucursal.
                            </p>
                            {combos.map((c) => (
                              <div
                                key={claveCombo(p.id, c)}
                                className="flex items-center gap-3 min-h-[44px]"
                              >
                                <span className="flex-1 min-w-0 truncate text-sm text-ink-body">
                                  {nombreCombo(c)}
                                </span>
                                <span className="text-xs text-ink-muted tabular-nums">
                                  {c.stock} u.
                                </span>
                                <input
                                  type="number"
                                  min={0}
                                  max={c.stock}
                                  value={comboCantidades[claveCombo(p.id, c)] ?? ""}
                                  onChange={(e) =>
                                    handleComboCantidad(p.id, c, e.target.value)
                                  }
                                  disabled={!selectedIds.includes(p.id) || pending}
                                  aria-label={`Cantidad ${nombreCombo(c)} de ${p.name}`}
                                  className="w-20 rounded-xl border border-border-gray px-3 py-3 text-base tabular-nums text-right outline-none transition-all focus:border-accent focus:ring-2 focus:ring-accent/30 disabled:opacity-40 disabled:cursor-not-allowed"
                                />
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className="mt-4 rounded-2xl border border-hairline bg-surface-strong p-4 md:sticky md:top-4">
                <h3 className="text-xs font-semibold uppercase tracking-[.12em] text-ink-muted">
                  Resumen
                </h3>
                <p className="mt-2 text-sm text-ink-body tabular-nums">
                  {summaryText}
                </p>

                {/* Repaso de lo elegido con su cantidad; sin selección no hay
                    filas y el resumen queda como estaba. */}
                {selectedRows.length > 0 && (
                  <ul
                    aria-label="Productos seleccionados"
                    className="mt-3 space-y-1 border-t border-hairline pt-3"
                  >
                    {selectedRows.map((p) => (
                      <li
                        key={p.id}
                        className="flex items-baseline justify-between gap-3 text-sm text-ink-body"
                      >
                        <span className="min-w-0 truncate">{p.name}</span>
                        <span className="shrink-0 tabular-nums">
                          ×{cantidadDe(p)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}

                {/* El resumen en el amarillo del kit (S8). */}
                <div className="mt-3 flex items-baseline justify-between gap-4 rounded-xl bg-warning-surface px-3 py-2">
                  <span className="text-sm font-semibold text-warning">
                    Unidades a mover
                  </span>
                  <span className="font-display text-2xl tabular-nums text-warning">
                    {summary.total}
                  </span>
                </div>

                <div className="mt-4 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="btn btn-secondary"
                    disabled={pending}
                  >
                    Volver
                  </button>
                  <button
                    type="button"
                    onClick={handleSubmit}
                    disabled={!isValid || pending}
                    className="btn btn-primary flex-1 md:flex-none"
                  >
                    {pending ? "Moviendo…" : "Mover Stock"}
                  </button>
                </div>
              </section>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
