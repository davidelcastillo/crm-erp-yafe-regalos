"use client";

import { useMemo, useState } from "react";
import type { StockMovementReceipt } from "@/lib/stock-movement-receipt";
import { StockMovementReceiptPanel } from "./StockMovementReceiptPanel";
import {
  adjustBranchStockBatch,
  getProductsWithBranchStock,
  getCombinacionesDisponibles,
} from "@/app/actions/inventory";
import { getUser } from "@/actions/auth";
import { BranchPicker } from "@/components/ui/BranchPicker";
import { ProductSortToggle } from "@/components/ui/ProductSortToggle";
import { useProductSortMode } from "@/lib/hooks/useProductSortMode";
import { sortProducts } from "@/lib/product-order";

/**
 * Entrada o salida de stock de un LOTE de productos en UNA sucursal: la forma
 * auditable de corregir stock (cada línea deja su `BranchMovement`
 * `ENTRY`/`EXIT`, con el actor y el motivo).
 *
 * Es hermana de `MoveStockModal`, que mueve entre DOS sucursales
 * (`TRANSFER_OUT` + `TRANSFER_IN`): acá la sucursal es una sola y el sentido lo
 * elige el usuario. Tres pasos: sucursal y sentido → productos → confirmación.
 */
export interface StockAdjustmentModalProps {
  open: boolean;
  onClose: () => void;
  branches: Array<{ id: number; name: string }>;
  onConfirm: () => void;
}

type Tipo = "ENTRY" | "EXIT";
type Step = 1 | 2 | 3;

type Fila = {
  id: number;
  name: string;
  code: string;
  stock: number;
  updatedAt?: string | Date | null;
};

/** Combinación (talle + variante) con el stock del producto, no el de la sucursal. */
type Combinacion = { talle: string; variante?: string | null; stock: number };

const claveCombo = (productId: number, c: Combinacion) =>
  `${productId}:${c.talle}:${c.variante ?? ""}`;

const nombreCombo = (c: Combinacion) =>
  c.variante ? `Talle ${c.talle} · ${c.variante}` : `Talle ${c.talle}`;

const numero = (valor: string | undefined) => parseInt(valor ?? "", 10) || 0;

const TIPOS: Array<{ value: Tipo; label: string; ayuda: string }> = [
  { value: "ENTRY", label: "Entrada", ayuda: "Suma unidades al stock" },
  { value: "EXIT", label: "Salida", ayuda: "Resta unidades del stock" },
];

export const StockAdjustmentModal = ({
  open,
  onClose,
  branches,
  onConfirm,
}: StockAdjustmentModalProps) => {
  const [step, setStep] = useState<Step>(1);
  const [receipt, setReceipt] = useState<StockMovementReceipt | null>(null);
  const [branchId, setBranchId] = useState<number | null>(null);
  const [tipo, setTipo] = useState<Tipo>("ENTRY");
  const [filas, setFilas] = useState<Fila[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState("");
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [quantities, setQuantities] = useState<Record<number, string>>({});
  /** Por producto: sus combinaciones. Vacío = prenda sin talles (campo único). */
  const [combinaciones, setCombinaciones] = useState<Record<number, Combinacion[]>>({});
  const [comboCantidades, setComboCantidades] = useState<Record<string, string>>({});
  const [motivo, setMotivo] = useState("");
  const [pending, setPending] = useState(false);
  // Mismo control y misma memoria que el resto de las listas de productos.
  const [sortMode, setSortMode] = useProductSortMode();

  // Los productos se cargan en el handler (no en un effect): misma forma que
  // MoveStockModal, y evita el setState sincrónico dentro de un effect.
  //  - Entrada: todos los activos (aunque no tengan fila en la sucursal: el
  //    upsert la crea).
  //  - Salida: solo los que tienen stock > 0 en la sucursal.
  const cargarProductos = async (branch: number, sentido: Tipo) => {
    setLoading(true);
    setError(null);

    const result =
      sentido === "EXIT"
        ? await getProductsWithBranchStock({ branchId: branch, onlyWithStock: true })
        : await getProductsWithBranchStock({});

    setLoading(false);

    if (!result?.success || !Array.isArray(result.data)) {
      setError(result?.error ?? "Error al obtener los productos");
      setFilas([]);
      return;
    }

    setFilas(
      (result.data as Array<{
        id: number;
        name: string;
        code: string;
        updatedAt?: string | Date | null;
        inventory?: Array<{ branchId: number; stock: number }>;
      }>).map((p) => ({
        id: p.id,
        name: p.name,
        code: p.code,
        stock: p.inventory?.find((i) => i.branchId === branch)?.stock ?? 0,
        updatedAt: p.updatedAt ?? null,
      }))
    );
  };

  const handleContinue = () => {
    if (branchId === null) return;
    setSelectedIds([]);
    setQuantities({});
    setCombinaciones({});
    setComboCantidades({});
    setBusqueda("");
    setStep(2);
    void cargarProductos(branchId, tipo);
  };

  const visibles = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    const filtradas = texto
      ? filas.filter(
          (f) =>
            f.name.toLowerCase().includes(texto) ||
            f.code.toLowerCase().includes(texto)
        )
      : filas;
    return sortProducts(filtradas, sortMode);
  }, [filas, busqueda, sortMode]);

  const seleccionadas = useMemo(
    () => filas.filter((f) => selectedIds.includes(f.id)),
    [filas, selectedIds]
  );

  const totalUnidades = seleccionadas.reduce((acc, f) => acc + cantidadDe(f), 0);

  /** Unidades de la fila: por combinación si la prenda tiene talles, si no la cantidad única. */
  function cantidadDe(fila: Fila) {
    const combos = combinaciones[fila.id] ?? [];
    if (combos.length === 0) return numero(quantities[fila.id]);
    return combos.reduce(
      (acc, c) => acc + numero(comboCantidades[claveCombo(fila.id, c)]),
      0
    );
  }

  /** Error inline por fila: cantidad obligatoria, mayor a 0 y, en salida, ≤ stock. */
  const rowErrors = useMemo(() => {
    const errors: Record<number, string> = {};
    for (const fila of seleccionadas) {
      const combos = combinaciones[fila.id] ?? [];
      if (combos.length > 0) {
        const pedidas = combos.filter(
          (c) => numero(comboCantidades[claveCombo(fila.id, c)]) > 0
        );
        if (pedidas.length === 0) {
          errors[fila.id] = "Poné la cantidad de al menos un talle";
          continue;
        }
        // La salida no puede sacar más unidades que las del talle elegido.
        const excedida = pedidas.find(
          (c) => tipo === "EXIT" && numero(comboCantidades[claveCombo(fila.id, c)]) > c.stock
        );
        if (excedida) {
          errors[fila.id] = `La combinación "${nombreCombo(excedida)}" no tiene stock suficiente (${excedida.stock})`;
          continue;
        }
        const total = pedidas.reduce(
          (acc, c) => acc + numero(comboCantidades[claveCombo(fila.id, c)]),
          0
        );
        if (tipo === "EXIT" && total > fila.stock) {
          errors[fila.id] = `La cantidad supera el stock disponible (${fila.stock})`;
        }
        continue;
      }
      const valor = quantities[fila.id];
      if (valor === undefined || valor === "") {
        errors[fila.id] = "Ingresá una cantidad";
        continue;
      }
      const cantidad = parseInt(valor, 10);
      if (!Number.isInteger(cantidad) || cantidad < 1) {
        errors[fila.id] = "Cantidad inválida";
        continue;
      }
      if (tipo === "EXIT" && cantidad > fila.stock) {
        errors[fila.id] = `La cantidad supera el stock disponible (${fila.stock})`;
      }
    }
    return errors;
  }, [seleccionadas, quantities, combinaciones, comboCantidades, tipo]);

  const isValid =
    seleccionadas.length > 0 &&
    seleccionadas.every((f) => !rowErrors[f.id]);

  const selectedBranchName =
    branches.find((b) => b.id === branchId)?.name ?? "-";

  // Repaso de lo elegido con su cantidad, dentro del resumen. Se reusa en el
  // paso 2 y en el paso 3 (nunca se ven a la vez). Sin selección no hay lista:
  // el estado vacío del resumen queda como estaba.
  const listaResumen = seleccionadas.length > 0 && (
    <ul
      aria-label="Productos seleccionados"
      className="mt-3 space-y-1 border-t border-hairline pt-3"
    >
      {seleccionadas.map((f) => (
        <li
          key={f.id}
          className="flex items-baseline justify-between gap-3 text-sm text-ink-body"
        >
          <span className="min-w-0 truncate">{f.name}</span>
          <span className="shrink-0 tabular-nums">
            ×{cantidadDe(f)}
          </span>
        </li>
      ))}
    </ul>
  );

  const reset = () => {
    setStep(1);
    setBranchId(null);
    setTipo("ENTRY");
    setFilas([]);
    setError(null);
    setBusqueda("");
    setSelectedIds([]);
    setQuantities({});
    setCombinaciones({});
    setComboCantidades({});
    setMotivo("");
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const toggleSelection = (id: number) => {
    const seleccionada = selectedIds.includes(id);
    setSelectedIds((prev) =>
      seleccionada ? prev.filter((x) => x !== id) : [...prev, id]
    );
    if (seleccionada) {
      setComboCantidades((prev) =>
        Object.fromEntries(
          Object.entries(prev).filter(([clave]) => !clave.startsWith(`${id}:`))
        )
      );
      return;
    }
    void cargarCombinaciones(id);
  };

  /**
   * Las combinaciones se piden al elegir el producto. La lectura es por producto
   * (no por sucursal), así que el stock que devuelve es el del sistema: la UI no
   * lo atribuye a la sucursal.
   */
  const cargarCombinaciones = async (productId: number) => {
    if (branchId === null || combinaciones[productId]) return;
    const res = await getCombinacionesDisponibles({ branchId, productId });
    setCombinaciones((prev) => ({
      ...prev,
      [productId]: res.success ? (res.data as Combinacion[]) : [],
    }));
    if (!res.success) setError(res.error ?? "Error al obtener las combinaciones del producto");
  };

  const handleComboCantidad = (productId: number, c: Combinacion, value: string) => {
    setComboCantidades((prev) => ({ ...prev, [claveCombo(productId, c)]: value }));
  };

  const handleQuantityChange = (id: number, value: string) => {
    setQuantities((prev) => ({ ...prev, [id]: value }));
  };

  const handleSubmit = async () => {
    if (!isValid || branchId === null) return;

    setPending(true);
    const user = await getUser();
    const result = await adjustBranchStockBatch({
      branchId,
      movementType: tipo,
      items: seleccionadas.flatMap((f) => {
        const combos = combinaciones[f.id] ?? [];
        if (combos.length === 0) {
          return [{ productId: f.id, quantity: numero(quantities[f.id]) }];
        }
        // Una fila del lote por combinación con cantidad (producto+talle+variante es la clave).
        return combos
          .map((c) => ({
            productId: f.id,
            quantity: numero(comboCantidades[claveCombo(f.id, c)]),
            talle: c.talle,
            variante: c.variante || undefined,
          }))
          .filter((item) => item.quantity > 0);
      }),
      ...(motivo.trim() ? { reference: motivo.trim() } : {}),
      ...(user?.email ? { performedBy: user.email } : {}),
    });
    setPending(false);

    if (result.success && result.data) {
      setReceipt(result.data.receipt);
      onConfirm();
      return;
    }

    setError(result.error ?? "Error al ajustar el stock");
  };

  if (!open) return null;
  if (receipt) {
    return <StockMovementReceiptPanel receipt={receipt} onClose={() => { setReceipt(null); handleClose(); }} />;
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-scrim p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="stock-adjustment-title"
    >
      {/* Cáscara del kit: blanco, radio de modal y velo suave de 2 px. */}
      <div
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-[22px] bg-surface p-6 shadow-[0_24px_48px_-16px_rgba(74,44,42,0.45)] animate-scale-in md:max-h-[85vh] md:max-w-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2
            id="stock-adjustment-title"
            className="font-display text-2xl italic leading-tight text-ink"
          >
            Entrada / salida de stock
          </h2>
          <button
            type="button"
            onClick={handleClose}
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

        <p className="mb-4 text-xs font-semibold uppercase tracking-[.12em] text-ink-muted">
          Paso {step} de 3
        </p>

        {/* Paso 1: la sucursal a la izquierda y el sentido con la acción a la
            derecha desde `md`; en celular se apilan en ese mismo orden. */}
        {step === 1 && (
          <div className="md:grid md:grid-cols-2 md:gap-5 md:items-start">
            <section>
              <p className="block text-xs text-ink-muted mb-2">Sucursal</p>
              <BranchPicker
                branches={branches}
                value={branchId}
                onChange={(id) => {
                  setBranchId(id);
                  setError(null);
                }}
                label="Sucursal"
              />
            </section>

            <section className="mt-4 rounded-2xl border border-hairline bg-surface-strong p-4 md:mt-0 md:sticky md:top-4">
              <h3 className="text-xs font-semibold uppercase tracking-[.12em] text-ink-muted">
                ¿Suma o resta stock?
              </h3>

              {/* Control segmentado del kit: riel hundido y un solo segmento activo. */}
              <div className="mt-3 flex gap-1 rounded-xl bg-surface-track p-1">
                {TIPOS.map((opcion) => (
                  <button
                    key={opcion.value}
                    type="button"
                    onClick={() => setTipo(opcion.value)}
                    aria-pressed={tipo === opcion.value}
                    className={`btn ${tipo === opcion.value ? "btn-active" : "btn-ghost"} flex-1 rounded-[10px]`}
                  >
                    {opcion.label}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs text-ink-muted">
                {TIPOS.find((t) => t.value === tipo)?.ayuda}
              </p>

              {error && <p className="mt-2 text-sm text-error">{error}</p>}

              <button
                type="button"
                onClick={handleContinue}
                disabled={branchId === null}
                className="btn btn-primary mt-4 w-full md:w-auto"
              >
                Continuar
              </button>
            </section>
          </div>
        )}

        {/* Paso 2: la lista se opera a la izquierda y el resumen con la acción va
            a la derecha desde `md`; en celular se apilan en ese mismo orden. */}
        {step === 2 && (
          <div className="md:grid md:grid-cols-2 md:gap-5 md:items-start">
            <section>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-base font-semibold text-ink">
                  {tipo === "ENTRY" ? "Productos que entran" : "Productos que salen"}
                </h3>
                <span className="text-sm font-medium text-brand-rosa-texto">
                  {seleccionadas.length} seleccionados
                </span>
              </div>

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

              {loading && (
                <p className="py-8 text-center text-sm text-ink-muted">
                  Cargando productos...
                </p>
              )}

              {!loading && error && (
                <p className="py-8 text-center text-sm text-error">{error}</p>
              )}

              {!loading && !error && visibles.length === 0 && (
                <p className="py-8 text-center text-sm text-ink-muted">
                  {tipo === "EXIT"
                    ? "No hay productos con stock en esta sucursal"
                    : "No hay productos activos"}
                </p>
              )}

              {!loading && !error && visibles.length > 0 && (
                <div
                  role="group"
                  aria-label="Productos"
                  className="space-y-2 max-h-60 overflow-y-auto"
                >
                  {visibles.map((fila) => {
                    const combos = combinaciones[fila.id] ?? [];
                    return (
                    <div
                      key={fila.id}
                      className="rounded-xl p-3 transition-colors hover:bg-surface-inset"
                    >
                      <div className="flex items-center gap-3 min-h-[44px]">
                        <input
                          type="checkbox"
                          id={`sa-check-${fila.id}`}
                          checked={selectedIds.includes(fila.id)}
                          onChange={() => toggleSelection(fila.id)}
                          aria-label={`Seleccionar ${fila.name}`}
                          className="w-5 h-5 accent-accent"
                        />
                        <div className="flex-1 min-w-0">
                          <label
                            htmlFor={`sa-check-${fila.id}`}
                            className="block text-sm font-medium text-ink truncate cursor-pointer"
                          >
                            {fila.name}
                          </label>
                          <span className="block text-xs text-ink-muted">
                            {fila.code} · Stock: {fila.stock}
                          </span>
                          {rowErrors[fila.id] && (
                            <span className="block text-xs text-error mt-1">
                              {rowErrors[fila.id]}
                            </span>
                          )}
                        </div>
                        {combos.length === 0 && (
                          <input
                            type="number"
                            min={1}
                            max={tipo === "EXIT" ? fila.stock : undefined}
                            value={quantities[fila.id] ?? ""}
                            onChange={(e) => handleQuantityChange(fila.id, e.target.value)}
                            disabled={!selectedIds.includes(fila.id) || pending}
                            aria-label={`Cantidad ${fila.name}`}
                            placeholder="0"
                            className="w-20 rounded-xl border border-border-gray px-3 py-3 text-base tabular-nums text-right outline-none transition-all focus:border-accent focus:ring-2 focus:ring-accent/30 disabled:opacity-40 disabled:cursor-not-allowed"
                          />
                        )}
                      </div>

                      {/* Prenda con talles: una cantidad por combinación. El stock es
                          el del producto en todo el sistema, no el de la sucursal. */}
                      {combos.length > 0 && (
                        <div className="mt-2 ml-8 space-y-1">
                          <p className="text-xs text-ink-muted">
                            Elegí la cantidad de cada talle. El stock por talle es el total del
                            producto, no de esta sucursal.
                          </p>
                          {combos.map((c) => (
                            <div
                              key={claveCombo(fila.id, c)}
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
                                max={tipo === "EXIT" ? c.stock : undefined}
                                value={comboCantidades[claveCombo(fila.id, c)] ?? ""}
                                onChange={(e) =>
                                  handleComboCantidad(fila.id, c, e.target.value)
                                }
                                disabled={!selectedIds.includes(fila.id) || pending}
                                aria-label={`Cantidad ${nombreCombo(c)} de ${fila.name}`}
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

            <section className="mt-6 rounded-2xl border border-hairline bg-surface-strong p-4 md:mt-0 md:sticky md:top-4">
              <h3 className="text-xs font-semibold uppercase tracking-[.12em] text-ink-muted">
                Resumen
              </h3>

              {/* El resumen en el amarillo del kit (S8). */}
              <div className="mt-3 flex items-baseline justify-between gap-4 rounded-xl bg-warning-surface px-3 py-2">
                <span className="text-sm font-semibold text-warning">Unidades</span>
                <span className="font-display text-2xl tabular-nums text-warning">
                  {totalUnidades}
                </span>
              </div>

              {listaResumen}

              <div className="mt-4 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="btn btn-secondary"
                >
                  Volver
                </button>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  disabled={!isValid}
                  className="btn btn-primary flex-1 md:flex-none"
                >
                  Siguiente
                </button>
              </div>
            </section>
          </div>
        )}

        {/* Paso 3: el motivo a la izquierda y el detalle con el total de unidades
            a la derecha desde `md`; en celular se apilan en ese mismo orden. */}
        {step === 3 && (
          <div>
            <h3 className="text-base font-semibold text-ink mb-3">
              Confirmar {tipo === "ENTRY" ? "entrada" : "salida"}
            </h3>

            <div className="md:grid md:grid-cols-2 md:gap-5 md:items-start">
              <section>
                <label className="block text-xs text-ink-muted mb-2" htmlFor="sa-motivo">
                  Motivo (opcional)
                </label>
                <input
                  id="sa-motivo"
                  type="text"
                  value={motivo}
                  onChange={(e) => setMotivo(e.target.value)}
                  maxLength={200}
                  placeholder="Ej.: conteo físico, rotura, corrección"
                  className="w-full px-3 py-3 min-h-[48px] rounded-xl border border-border-gray text-base focus:border-accent focus:ring-2 focus:ring-accent/30 outline-none transition-all touch-manipulation"
                />

                {error && <p className="mt-3 text-sm text-error">{error}</p>}
              </section>

              <section className="mt-4 rounded-2xl border border-hairline bg-surface-strong p-4 md:mt-0 md:sticky md:top-4">
                <h3 className="text-xs font-semibold uppercase tracking-[.12em] text-ink-muted">
                  Detalle
                </h3>

                <dl className="mt-3 space-y-2">
                  <div className="flex items-baseline justify-between gap-4">
                    <dt className="text-sm text-ink-muted">Sucursal</dt>
                    <dd className="text-sm font-semibold text-ink break-words">
                      {selectedBranchName}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-4">
                    <dt className="text-sm text-ink-muted">Movimiento</dt>
                    <dd className="text-sm font-semibold text-ink">
                      {tipo === "ENTRY" ? "Entrada" : "Salida"}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-4">
                    <dt className="text-sm text-ink-muted">Productos</dt>
                    <dd className="text-sm font-semibold text-ink tabular-nums">
                      {seleccionadas.length}
                    </dd>
                  </div>
                </dl>

                {/* El número que importa, en el amarillo del resumen. */}
                <div className="mt-3 flex items-baseline justify-between gap-4 rounded-xl bg-warning-surface px-3 py-2">
                  <span className="text-sm font-semibold text-warning">Unidades</span>
                  <span className="font-display text-2xl tabular-nums text-warning">
                    {totalUnidades}
                  </span>
                </div>

                {listaResumen}
              </section>
            </div>

            <div className="flex items-center justify-between gap-3 mt-6 md:justify-center">
              <button
                type="button"
                onClick={() => setStep(2)}
                disabled={pending}
                className="btn btn-secondary"
              >
                Volver
              </button>
              <button
                type="button"
                onClick={handleSubmit}
                disabled={pending}
                className="btn btn-primary flex-1 md:flex-none"
              >
                {pending
                  ? "Guardando…"
                  : tipo === "ENTRY"
                    ? "Registrar entrada"
                    : "Registrar salida"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
