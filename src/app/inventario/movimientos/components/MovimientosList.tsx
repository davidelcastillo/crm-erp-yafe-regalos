"use client";

import { formatearNumero } from "@/lib/format";

/**
 * Lista de movimientos de stock del kit (`movimientos-stock.html`): se separa
 * por día y, adentro de cada día, por sucursal (S12). El código llega por fuera
 * porque el libro de sucursal solo trae el producto: quien consume pasa el mapa
 * `productId → code`.
 */
export type MovimientoDeStock = {
  id: number;
  /** ISO 8601. */
  createdAt: string;
  movementType: string;
  quantity: number;
  product: { id: number; name: string } | null;
  branch: { id: number; name: string } | null;
};

export interface MovimientosListProps {
  movimientos: MovimientoDeStock[];
  /** id del producto → código, para mostrar y buscar el código (S12). */
  codigos: Record<number, string>;
}

/** Rótulo, color y signo de cada tipo del libro de sucursal. El ajuste trae su
 *  cantidad con el signo puesto: `signo: 0` significa «leelo de la cantidad». */
const TIPOS: Record<string, { etiqueta: string; clase: string; signo: 1 | -1 | 0 }> = {
  ENTRY: { etiqueta: "Entrada", clase: "bg-positive-surface text-positive", signo: 1 },
  TRANSFER_IN: { etiqueta: "Transferencia recibida", clase: "bg-brand-rosa/40 text-ink", signo: 1 },
  EXIT: { etiqueta: "Salida", clase: "bg-neutral-surface text-neutral-ink", signo: -1 },
  TRANSFER_OUT: { etiqueta: "Transferencia enviada", clase: "bg-brand-rosa/40 text-ink", signo: -1 },
  ADJUSTMENT: { etiqueta: "Ajuste", clase: "bg-warning-surface text-warning", signo: 0 },
};
const TIPO_DESCONOCIDO = { etiqueta: "Movimiento", clase: "bg-neutral-surface text-neutral-ink", signo: 0 as const };

type Fila = MovimientoDeStock & { codigo: string };
type GrupoSucursal = { clave: string; nombre: string; filas: Fila[] };
type GrupoDia = { clave: string; titulo: string; sucursales: GrupoSucursal[]; total: number };

/** Mismo día local: el rótulo del kit habla de días, no de instantes. */
const esElMismoDia = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** «Hoy · lunes 8 de diciembre», como el encabezado del archivo del kit. */
const tituloDelDia = (fecha: Date) => {
  const semana = fecha.toLocaleDateString("es-AR", { weekday: "long" });
  const larga = fecha.toLocaleDateString("es-AR", { day: "numeric", month: "long" });
  const texto = `${semana} ${larga}`;
  const capitalizado = texto.charAt(0).toUpperCase() + texto.slice(1);

  const hoy = new Date();
  const ayer = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 1);
  if (esElMismoDia(fecha, hoy)) return `Hoy · ${capitalizado}`;
  if (esElMismoDia(fecha, ayer)) return `Ayer · ${capitalizado}`;
  return capitalizado;
};

const hora = (iso: string) =>
  new Date(iso).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" });

/**
 * Agrupa por día y, adentro, por sucursal. El orden de entrada se respeta (la
 * consulta ya trae lo más nuevo primero): el primer movimiento abre su día y su
 * sucursal.
 */
const agrupar = (filas: Fila[]): GrupoDia[] => {
  const dias: GrupoDia[] = [];

  for (const fila of filas) {
    const fecha = new Date(fila.createdAt);
    const clave = fecha.toDateString();
    let dia = dias.find((candidato) => candidato.clave === clave);
    if (!dia) {
      dia = { clave, titulo: tituloDelDia(fecha), sucursales: [], total: 0 };
      dias.push(dia);
    }

    // Un movimiento sin sucursal no se descarta: queda en su propio grupo.
    const nombreSucursal = fila.branch?.name ?? "Sin sucursal";
    const claveSucursal = String(fila.branch?.id ?? "sin-sucursal");
    let sucursal = dia.sucursales.find((candidato) => candidato.clave === claveSucursal);
    if (!sucursal) {
      sucursal = { clave: claveSucursal, nombre: nombreSucursal, filas: [] };
      dia.sucursales.push(sucursal);
    }

    sucursal.filas.push(fila);
    dia.total += 1;
  }

  return dias;
};

export const MovimientosList = ({ movimientos, codigos }: MovimientosListProps) => {
  const filas: Fila[] = movimientos.map((movimiento) => ({
    ...movimiento,
    codigo: codigos[movimiento.product?.id ?? 0] ?? "—",
  }));

  return (
    <div className="space-y-5">
      {agrupar(filas).map((dia, posicion) => (
        <section
          key={dia.clave}
          aria-labelledby={`dia-mov-${posicion}`}
          className="flex flex-col gap-2"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 px-1">
            <h2 id={`dia-mov-${posicion}`} className="font-display text-xl italic text-ink">
              {dia.titulo}
            </h2>
            <p className="text-sm text-ink-muted tabular-nums">
              {formatearNumero(dia.total)} {dia.total === 1 ? "movimiento" : "movimientos"}
            </p>
          </div>

          {dia.sucursales.map((sucursal) => (
            <div key={sucursal.clave} className="flex flex-col gap-1.5">
              <h3
                id={`sucursal-${posicion}-${sucursal.clave}`}
                className="px-1 text-[13px] font-semibold text-ink-muted"
              >
                {sucursal.nombre} · {formatearNumero(sucursal.filas.length)}
              </h3>
              {/* Borde de 1 px y sin sombra: la lista del kit (R3). */}
              <ul
                aria-labelledby={`sucursal-${posicion}-${sucursal.clave}`}
                className="divide-y divide-hairline overflow-hidden rounded-[18px] border border-hairline bg-surface"
              >
                {sucursal.filas.map((fila) => {
                  const tipo = TIPOS[fila.movementType] ?? TIPO_DESCONOCIDO;
                  const signo = tipo.signo === 0 ? Math.sign(fila.quantity) : tipo.signo;
                  const cantidad = formatearNumero(Math.abs(fila.quantity));

                  return (
                    <li
                      key={fila.id}
                      className="flex items-start justify-between gap-3 px-4 py-3.5"
                    >
                      <div className="min-w-0">
                        <p className="text-[15px] font-semibold text-ink">
                          <span className="tabular-nums text-ink-muted">{hora(fila.createdAt)} · </span>
                          {fila.product?.name ?? "Producto eliminado"}
                        </p>
                        <p className="truncate text-[13px] tabular-nums text-ink-muted">
                          {fila.codigo}
                        </p>
                        <span
                          className={`mt-1.5 inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${tipo.clase}`}
                        >
                          {tipo.etiqueta}
                        </span>
                      </div>
                      {/* El signo y el color dicen lo mismo, y el tipo lo dice con
                          su palabra: ningún estado queda solo en el color. */}
                      <p
                        className={`shrink-0 text-lg font-semibold tabular-nums ${
                          signo < 0 ? "text-negative" : "text-positive"
                        }`}
                      >
                        {signo < 0 ? "−" : "+"}
                        {cantidad}
                      </p>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
};
