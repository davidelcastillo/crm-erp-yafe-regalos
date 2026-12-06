"use client";

import { useCallback, useEffect, useState } from "react";
import {
  createCanalVenta,
  getCanalesVenta,
  setCanalVentaActive,
} from "@/app/actions/prendaTaxonomy";
import { CANALES_VENTA } from "@/lib/canales";

/**
 * Pantalla de canales de venta (T2/S3 de
 * `odd/tasks/centralizar-sucursales-y-canales.md`): es la única forma de
 * administrar `CanalVenta` sin SQL. Lista activos e inactivos, crea y
 * activa/desactiva con las mismas acciones que ya usan los selectores, así el
 * alta de pedidos ve el cambio en el acto.
 *
 * Nunca borra: hay pedidos que referencian el canal.
 */
export interface TaxonomiasModalProps {
  open: boolean;
  onClose: () => void;
}

type Canal = { id: number; name: string; active: boolean };

const campo =
  "mt-1 w-full min-h-[44px] rounded-xl border border-hairline bg-surface px-3 py-3 text-base text-ink focus:border-accent focus:ring-2 focus:ring-accent/30 outline-none transition-all touch-manipulation";

export const TaxonomiasModal = ({ open, onClose }: TaxonomiasModalProps) => {
  const [canales, setCanales] = useState<Canal[]>([]);
  const [nombre, setNombre] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    setError(null);
    setCargando(true);
    const resultado = await getCanalesVenta();
    setCargando(false);
    if (!resultado.success) {
      setError(resultado.error);
      return;
    }
    setCanales(resultado.data);
  }, []);

  // El listado se pide al abrir. El setState va diferido: un effect no puede
  // escribir estado sincrónicamente (misma lección que `PedidoForm`).
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => void cargar(), 0);
    return () => clearTimeout(timer);
  }, [open, cargar]);

  useEffect(() => {
    if (!open) return;

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const crear = async (event: React.FormEvent) => {
    event.preventDefault();
    const limpio = nombre.trim();
    if (!limpio || guardando) return;

    setGuardando(true);
    setError(null);
    const resultado = await createCanalVenta({ name: limpio });
    setGuardando(false);

    if (!resultado.success) {
      setError(resultado.error);
      return;
    }

    setNombre("");
    await cargar();
  };

  const alternar = async (canal: Canal) => {
    setError(null);
    const resultado = await setCanalVentaActive({
      id: canal.id,
      active: !canal.active,
    });

    if (!resultado.success) {
      setError(resultado.error);
      return;
    }

    setCanales((actuales) =>
      actuales.map((c) =>
        c.id === canal.id ? { ...c, active: !canal.active } : c
      )
    );
  };

  const titleId = "taxonomias-title";

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-scrim backdrop-blur-md md:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-t-3xl bg-surface p-6 animate-scale-in md:max-w-lg md:rounded-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id={titleId} className="text-xl font-semibold text-ink">
              Canales de venta
            </h2>
            <p className="mt-1 text-sm text-ink-muted">
              De dónde vino el pedido. Los inactivos no aparecen en el alta.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn btn-icon btn-round text-ink-muted hover:bg-surface-strong"
            aria-label="Cerrar"
          >
            <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {error && (
          <p role="alert" className="mt-4 rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger">
            {error}
          </p>
        )}

        {cargando ? (
          <p className="mt-5 text-sm text-ink-muted">Cargando canales…</p>
        ) : canales.length === 0 ? (
          <p className="mt-5 text-sm text-ink-muted">
            Todavía no hay canales cargados.
          </p>
        ) : (
          <ul className="mt-5 grid gap-2">
            {canales.map((canal) => (
              <li
                key={canal.id}
                className="flex min-h-[56px] items-center justify-between gap-3 rounded-2xl border border-hairline bg-surface-soft px-4 py-2"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="text-base font-medium text-ink">{canal.name}</span>
                  <span className="text-xs text-ink-muted">
                    {canal.active ? "Activo" : "Inactivo"}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => void alternar(canal)}
                  aria-label={`${canal.active ? "Desactivar" : "Activar"} ${canal.name}`}
                  className="btn btn-ghost whitespace-nowrap"
                >
                  {canal.active ? "Desactivar" : "Activar"}
                </button>
              </li>
            ))}
          </ul>
        )}

        <form onSubmit={crear} className="mt-5">
          <label htmlFor="canal-nombre" className="block text-sm font-medium text-ink">
            Nombre del canal
          </label>
          <input
            id="canal-nombre"
            value={nombre}
            onChange={(event) => setNombre(event.target.value)}
            maxLength={100}
            placeholder={CANALES_VENTA.join(", ")}
            className={campo}
          />
          <button
            type="submit"
            disabled={guardando || !nombre.trim()}
            className="btn btn-primary mt-3 w-full"
          >
            Crear canal
          </button>
        </form>
      </div>
    </div>
  );
};
