"use client";

import { useState } from "react";
import { formatearMonto, formatearNumero } from "@/lib/format";

/**
 * Lista de cierres de caja del kit (`cierres.html`, S15): se agrupa por
 * sucursal y cada corte abre su detalle por medio de pago.
 *
 * El detalle muestra **lo guardado**: el corte firmado no recuerda lo contado,
 * así que no hay columna «contado» ni diferencia — no se inventan datos.
 */
export type CierreDeCaja = {
  id: number;
  /** ISO 8601. */
  closedAt: string;
  closedBy: string;
  cashTotal: number;
  transferTotal: number;
  mixedTotal: number;
  total: number;
  branch: { id: number; name: string } | null;
};

export interface CierresListProps {
  cierres: CierreDeCaja[];
}

/** «dom 7 dic 2026», con la primera letra en mayúscula. */
const fecha = (iso: string) => {
  const texto = new Date(iso).toLocaleDateString("es-AR", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  return texto.charAt(0).toUpperCase() + texto.slice(1);
};

const hora = (iso: string) =>
  new Date(iso).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" });

const Chevron = ({ abierto }: { abierto: boolean }) => (
  <svg
    className={`h-5 w-5 shrink-0 text-ink-muted transition-transform ${abierto ? "rotate-180" : ""}`}
    fill="none"
    viewBox="0 0 24 24"
    stroke="currentColor"
    aria-hidden="true"
  >
    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 9l6 6 6-6" />
  </svg>
);

/**
 * Un grupo por sucursal, respetando el orden de entrada (la consulta ya trae lo
 * más nuevo primero): la sucursal del cierre más reciente abre la lista.
 */
const agruparPorSucursal = (cierres: CierreDeCaja[]) => {
  const grupos: { clave: string; nombre: string; cierres: CierreDeCaja[] }[] = [];

  for (const cierre of cierres) {
    // Un cierre sin sucursal no se descarta: queda en su propio grupo.
    const clave = String(cierre.branch?.id ?? "sin-sucursal");
    let grupo = grupos.find((candidato) => candidato.clave === clave);
    if (!grupo) {
      grupo = { clave, nombre: cierre.branch?.name ?? "Sin sucursal", cierres: [] };
      grupos.push(grupo);
    }
    grupo.cierres.push(cierre);
  }

  return grupos;
};

export const CierresList = ({ cierres }: CierresListProps) => {
  const [abierto, setAbierto] = useState<number | null>(null);

  return (
    <div className="space-y-5">
      {agruparPorSucursal(cierres).map((grupo, posicion) => {
        const titulo = `sucursal-cierres-${posicion}`;
        const total = grupo.cierres.length;

        return (
          <section key={grupo.clave} aria-labelledby={titulo} className="flex flex-col gap-2">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 px-1">
              <h2 id={titulo} className="font-display text-xl italic text-ink">
                {grupo.nombre}
              </h2>
              <p className="text-sm text-ink-muted tabular-nums">
                {formatearNumero(total)} {total === 1 ? "cierre" : "cierres"} · último{" "}
                {fecha(grupo.cierres[0].closedAt)}
              </p>
            </div>

            {/* Borde de 1 px y sin sombra: la lista del kit (R3). */}
            <ul className="divide-y divide-hairline overflow-hidden rounded-[18px] border border-hairline bg-surface">
              {grupo.cierres.map((cierre) => {
                const expandido = abierto === cierre.id;
                const detalleId = `detalle-cierre-${cierre.id}`;
                // Un medio en 0 no se muestra: no hay nada que verificar, la
                // misma regla del modal de cierre.
                const medios = [
                  { etiqueta: "Efectivo", monto: cierre.cashTotal },
                  { etiqueta: "Transferencia", monto: cierre.transferTotal },
                  { etiqueta: "Mixto", monto: cierre.mixedTotal },
                ].filter((medio) => medio.monto !== 0);

                return (
                  <li key={cierre.id}>
                    <button
                      type="button"
                      onClick={() => setAbierto(expandido ? null : cierre.id)}
                      aria-expanded={expandido}
                      aria-controls={detalleId}
                      className="flex min-h-[44px] w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors touch-manipulation hover:bg-surface-soft"
                    >
                      <span className="min-w-0">
                        <span className="block text-[15px] font-semibold text-ink">
                          {fecha(cierre.closedAt)} · {hora(cierre.closedAt)}
                        </span>
                        <span className="block truncate text-[13px] text-ink-muted">
                          Cerró {cierre.closedBy}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        <span className="font-display text-lg italic tabular-nums text-ink">
                          {formatearMonto(cierre.total)}
                        </span>
                        <Chevron abierto={expandido} />
                      </span>
                    </button>

                    {/* El detalle se abre sobre crema, no sobre el blanco de la
                        fila (DESIGN: «Detalle expandido»). */}
                    {expandido && (
                      <div
                        id={detalleId}
                        role="region"
                        aria-label="Detalle del cierre"
                        className="border-t border-hairline bg-background px-4 py-4"
                      >
                        <dl className="space-y-2">
                          {medios.map((medio) => (
                            <div
                              key={medio.etiqueta}
                              className="flex items-baseline justify-between gap-4"
                            >
                              <dt className="text-sm text-ink-body">{medio.etiqueta}</dt>
                              <dd className="text-sm font-semibold tabular-nums text-ink">
                                {formatearMonto(medio.monto)}
                              </dd>
                            </div>
                          ))}

                          {medios.length === 0 && (
                            <p className="text-xs text-ink-muted">
                              El corte se guardó sin plata en ningún medio.
                            </p>
                          )}

                          <div className="flex items-baseline justify-between gap-4 border-t border-hairline pt-2">
                            <dt className="text-sm font-medium text-ink">Total del corte</dt>
                            <dd className="text-base font-semibold tabular-nums text-ink">
                              {formatearMonto(cierre.total)}
                            </dd>
                          </div>
                        </dl>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
};
