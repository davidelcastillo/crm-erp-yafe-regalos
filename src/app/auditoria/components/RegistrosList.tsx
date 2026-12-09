"use client";

import { formatearMonto, formatearNumero } from "@/lib/format";
import {
  CLASE_ORIGEN,
  ETIQUETA_ORIGEN,
  claveDeDia,
  type RegistroDeAuditoria,
} from "../registros";

/**
 * Lista de la auditoría (`auditoria.html` del kit): un bloque por día y adentro
 * los registros de los cuatro orígenes, del más nuevo al más viejo. Es de solo
 * lectura: una fila se lee, no se abre ni se edita.
 */
export interface RegistrosListProps {
  registros: RegistroDeAuditoria[];
}

type GrupoDia = { clave: string; titulo: string; registros: RegistroDeAuditoria[] };

/** «Hoy · lunes 8 de diciembre», como el encabezado del archivo del kit. */
const tituloDelDia = (fecha: Date) => {
  const texto = `${fecha.toLocaleDateString("es-AR", { weekday: "long" })} ${fecha.toLocaleDateString(
    "es-AR",
    { day: "numeric", month: "long" }
  )}`;
  const capitalizado = texto.charAt(0).toUpperCase() + texto.slice(1);

  const hoy = new Date();
  const ayer = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 1);
  if (claveDeDia(fecha) === claveDeDia(hoy)) return `Hoy · ${capitalizado}`;
  if (claveDeDia(fecha) === claveDeDia(ayer)) return `Ayer · ${capitalizado}`;
  return capitalizado;
};

const hora = (iso: string) =>
  new Date(iso).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" });

/** La entrada ya viene ordenada: el primer registro abre su día. */
const agrupar = (registros: RegistroDeAuditoria[]): GrupoDia[] => {
  const dias: GrupoDia[] = [];

  for (const registro of registros) {
    const fecha = new Date(registro.fecha);
    const clave = claveDeDia(fecha);
    let dia = dias.find((candidato) => candidato.clave === clave);
    if (!dia) {
      dia = { clave, titulo: tituloDelDia(fecha), registros: [] };
      dias.push(dia);
    }
    dia.registros.push(registro);
  }

  return dias;
};

export const RegistrosList = ({ registros }: RegistrosListProps) => (
  <div className="space-y-5">
    {agrupar(registros).map((dia, posicion) => (
      <section key={dia.clave} aria-labelledby={`dia-auditoria-${posicion}`} className="flex flex-col gap-2">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 px-1">
          <h2 id={`dia-auditoria-${posicion}`} className="font-display text-xl italic text-ink">
            {dia.titulo}
          </h2>
          <p className="text-sm text-ink-muted tabular-nums">
            {formatearNumero(dia.registros.length)}{" "}
            {dia.registros.length === 1 ? "registro" : "registros"}
          </p>
        </div>

        {/* Borde de 1 px y sin sombra: la lista del kit (R3). */}
        <ul
          aria-labelledby={`dia-auditoria-${posicion}`}
          className="divide-y divide-hairline overflow-hidden rounded-[18px] border border-hairline bg-surface"
        >
          {dia.registros.map((registro) => (
            <li key={registro.clave} className="flex items-start justify-between gap-3 px-4 py-3.5">
              <div className="min-w-0">
                <p className="text-[15px] font-semibold text-ink">
                  <span className="tabular-nums text-ink-muted">{hora(registro.fecha)} · </span>
                  {registro.titulo}
                </p>
                <p className="truncate text-[13px] text-ink-muted">{registro.detalle}</p>
                {/* Ventas y compras no guardan autor: se dice, no se inventa. */}
                <p className="truncate text-[13px] text-ink-muted">
                  {registro.sucursal} · {registro.autor ?? "sin autor registrado"}
                </p>
                <span
                  className={`mt-1.5 inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${CLASE_ORIGEN[registro.origen]}`}
                >
                  {ETIQUETA_ORIGEN[registro.origen]}
                </span>
              </div>
              {/* El stock no tiene monto: su cantidad ya va en el detalle. */}
              {registro.monto !== null && (
                <p
                  className={`shrink-0 font-semibold tabular-nums ${
                    registro.monto < 0 ? "text-negative" : "text-positive"
                  }`}
                >
                  {registro.monto < 0 ? "−" : "+"}
                  {formatearMonto(Math.abs(registro.monto))}
                </p>
              )}
            </li>
          ))}
        </ul>
      </section>
    ))}
  </div>
);
