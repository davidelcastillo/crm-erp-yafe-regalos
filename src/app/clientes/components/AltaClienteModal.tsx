"use client";

import { useEffect, useState } from "react";
import { createCustomer } from "@/app/actions/customer";

/**
 * Alta de cliente (S8) con el modal del kit: sábana en el celular, diálogo
 * centrado en escritorio, fondo cacao con el blur suave del v2 y los campos de
 * 44 px del sistema.
 *
 * La regla de negocio la sigue teniendo `createCustomer`: acá solo se exige que
 * nombre y apellido no estén vacíos, igual que antes del cambio de estética.
 * `onCreado` avisa al padre para que refresque y muestre la confirmación.
 */
export interface AltaClienteModalProps {
  open: boolean;
  onClose: () => void;
  /** Se llama una sola vez, cuando el servidor confirmó el alta. */
  onCreado: (nombreCompleto: string) => void;
}

export const AltaClienteModal = ({ open, onClose, onCreado }: AltaClienteModalProps) => {
  const [name, setName] = useState("");
  const [surname, setSurname] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Cada apertura arranca limpia: el modal se reusa.
  useEffect(() => {
    if (!open) {
      setName("");
      setSurname("");
      setPending(false);
      setError(null);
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

  const handleCrear = async () => {
    if (pending) return;
    if (!name.trim() || !surname.trim()) {
      setError("Complete todos los campos");
      return;
    }
    setPending(true);
    setError(null);

    try {
      const result = await createCustomer({ name, surname });
      if (!result.success) {
        setError(result.error ?? "No se pudo crear el cliente");
        return;
      }
      onCreado(`${name} ${surname}`);
      onClose();
    } catch {
      setError("Error al crear el cliente");
    } finally {
      setPending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-scrim backdrop-blur-[2px] md:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="alta-cliente-title"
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
              id="alta-cliente-title"
              className="font-display text-2xl italic leading-tight text-ink"
            >
              Nuevo cliente
            </h2>
            <p className="mt-0.5 text-sm text-ink-muted">
              Nombre y apellido, nada más
            </p>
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
          <div className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-semibold text-ink">Nombre</span>
              <input
                type="text"
                value={name}
                onChange={(event) => setName(event.target.value)}
                autoComplete="off"
                className="min-h-11 w-full rounded-xl border-[1.5px] border-border-gray bg-surface px-3.5 text-base text-ink placeholder:text-ink-muted focus-visible:border-ink focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-hidden"
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-semibold text-ink">Apellido</span>
              <input
                type="text"
                value={surname}
                onChange={(event) => setSurname(event.target.value)}
                autoComplete="off"
                className="min-h-11 w-full rounded-xl border-[1.5px] border-border-gray bg-surface px-3.5 text-base text-ink placeholder:text-ink-muted focus-visible:border-ink focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-hidden"
              />
            </label>
          </div>

          {error && (
            <p
              role="alert"
              className="mt-4 rounded-xl bg-error-surface px-4 py-3 text-sm text-error-ink"
            >
              {error}
            </p>
          )}
        </div>

        <div className="flex flex-col-reverse gap-2.5 border-t border-hairline bg-surface px-5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:flex-row sm:justify-end md:px-6 md:pb-5">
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
            onClick={handleCrear}
            disabled={pending}
            className="btn btn-primary w-full sm:w-auto"
          >
            {pending ? "Creando…" : "Crear cliente"}
          </button>
        </div>
      </div>
    </div>
  );
};
