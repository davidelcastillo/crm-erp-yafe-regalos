"use client";

import { useEffect, useState } from "react";
import { registerPayment } from "@/app/actions/customer";
import { formatearMonto } from "@/lib/format";

/**
 * Pago de un cliente (S5, S8). Modal del kit: fondo cacao con el blur suave del
 * v2, sábana en el celular y diálogo centrado en escritorio, y el resumen en el
 * amarillo de advertencia del kit.
 *
 * No hay campo de monto: los pagos parciales ya no se aceptan, así que se cobra
 * la deuda completa. La regla del servidor no cambia (`registerPayment` sigue
 * validando monto positivo y el tope de la deuda); esto es solo la interfaz.
 *
 * Sigue el patrón de modales del proyecto: no se cierra al tocar el fondo (es un
 * modal con datos), sí con Escape, con el botón ✕ o con «Cancelar».
 */
export interface RegistrarPagoModalProps {
  open: boolean;
  customer: { id: number; name: string; surname: string; totalBalance: unknown };
  onClose: () => void;
  /** Se llama una sola vez, cuando el servidor confirmó el pago. */
  onPaid: () => void;
}

export const RegistrarPagoModal = ({
  open,
  customer,
  onClose,
  onPaid,
}: RegistrarPagoModalProps) => {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [registrado, setRegistrado] = useState(false);

  const deuda = Number(customer.totalBalance);

  // Cada apertura arranca limpia: el modal se reusa entre clientes.
  useEffect(() => {
    if (!open) {
      setPending(false);
      setError(null);
      setRegistrado(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !pending) onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, pending, onClose]);

  if (!open) return null;

  const handlePagar = async () => {
    if (pending) return;
    setPending(true);
    setError(null);

    try {
      const result = await registerPayment({ customerId: customer.id, amount: deuda });
      if (!result.success) {
        setError(result.error ?? "No se pudo registrar el pago");
        return;
      }
      setRegistrado(true);
      onPaid();
    } catch {
      setError("Error al registrar el pago");
    } finally {
      setPending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-scrim backdrop-blur-[2px] md:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="registrar-pago-title"
    >
      <div className="flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-[22px] bg-surface shadow-[0_24px_48px_-16px_rgba(74,44,42,0.45)] md:max-w-md md:rounded-[22px]">
        {/* Asa del sheet: solo en el celular, como el v2. */}
        <span
          className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-hairline-strong md:hidden"
          aria-hidden="true"
        />

        <div className="flex items-start justify-between gap-3 px-5 pt-3 md:px-6 md:pt-6">
          <div className="min-w-0">
            <h2
              id="registrar-pago-title"
              className="font-display text-2xl italic leading-tight text-ink"
            >
              Registrar pago
            </h2>
            <p className="mt-0.5 text-sm text-ink-muted">Cobro de la deuda completa</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={pending}
            aria-label="Cerrar"
            className="-mr-2 -mt-1 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-ink transition-colors hover:bg-surface-inset disabled:opacity-50 touch-manipulation"
          >
            <svg
              className="size-6 shrink-0"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-4 pb-5 md:px-6">
          {/* Resumen en el amarillo del kit: cliente y deuda a cobrar. */}
          <div className="rounded-2xl bg-warning-surface p-4">
            <dl className="flex flex-col gap-2.5">
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-xs font-semibold uppercase tracking-[.12em] text-warning">
                  Cliente
                </dt>
                <dd className="min-w-0 truncate text-sm font-semibold text-ink">
                  {customer.name} {customer.surname}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <dt className="text-xs font-semibold uppercase tracking-[.12em] text-warning">
                  Deuda
                </dt>
                <dd className="font-display text-2xl italic tabular-nums text-warning">
                  {formatearMonto(deuda)}
                </dd>
              </div>
            </dl>
            <p className="mt-3 text-sm text-warning">
              Se registra el pago completo de la deuda. No se aceptan pagos parciales.
            </p>
          </div>

          {error && (
            <p
              role="alert"
              className="mt-4 rounded-xl bg-error-surface px-4 py-3 text-sm text-error-ink"
            >
              {error}
            </p>
          )}

          {registrado && (
            <p
              role="status"
              className="mt-4 rounded-xl bg-positive-surface px-4 py-3 text-sm text-positive"
            >
              Pago registrado: {formatearMonto(deuda)} acreditados a la deuda de{" "}
              {customer.name}.
            </p>
          )}
        </div>

        <div className="flex flex-col-reverse gap-2.5 border-t border-hairline bg-surface px-5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:flex-row sm:justify-end md:px-6 md:pb-5">
          {registrado ? (
            <button type="button" onClick={onClose} className="btn btn-primary w-full sm:w-auto">
              Cerrar
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                disabled={pending}
                className="btn btn-secondary w-full sm:w-auto"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handlePagar}
                disabled={pending}
                className="btn btn-primary w-full sm:w-auto"
              >
                {pending ? "Registrando…" : "Registrar pago"}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
