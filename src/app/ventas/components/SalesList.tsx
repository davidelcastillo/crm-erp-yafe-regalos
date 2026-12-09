"use client";

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { Reveal } from "@/components/ui/Reveal";
import { formatearMonto } from "@/lib/format";
import { transitions } from "@/lib/motion";

interface SaleItem {
  id: number;
  productId: number;
  price: number;
  quantity: number;
  subtotal: number;
  product: {
    id: number;
    name: string;
  };
}

interface Sale {
  id: number;
  date: string;
  totalAmount: number;
  items: SaleItem[];
  paymentMethod?: "EFECTIVO" | "TRANSFERENCIA" | "MIXTO";
  branch?: { id: number; name: string } | null;
  /** Anterior al último cierre de caja de su sucursal (S17). */
  previousCash?: boolean;
}

interface SaleCardProps {
  sale: Sale;
  onExpand?: () => void;
  expanded?: boolean;
}

export function SaleCard({ sale, onExpand, expanded }: SaleCardProps) {
  const formattedDate = new Date(sale.date).toLocaleDateString("es-AR", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const itemCount = sale.items.length;
  const total = sale.totalAmount;

  const paymentMethodColors: Record<string, string> = {
    EFECTIVO: "bg-positive/15 text-positive",
    TRANSFERENCIA: "bg-info/10 text-info",
    MIXTO: "bg-accent/10 text-accent",
  };

  const paymentMethod = sale.paymentMethod ?? "EFECTIVO";
  const deCajaAnterior = sale.previousCash === true;

  return (
    <div
      className={`rounded-2xl border border-hairline ${
        deCajaAnterior ? "bg-surface-strong" : "bg-surface"
      }`}
    >
      <div className="p-4 cursor-pointer" onClick={onExpand}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-semibold text-ink">{itemCount} {itemCount === 1 ? 'producto' : 'productos'}</h3>
            <p className="text-sm text-ink-muted mt-1 break-words">
              {sale.items.map(item => item.product.name).join(', ')}
            </p>
            {sale.branch && (
              <span className="inline-block max-w-full truncate align-top mt-1 px-2 py-0.5 bg-info/10 text-info rounded text-xs font-medium">
                {sale.branch.name}
              </span>
            )}
            {/* El estado no se comunica solo por color: la caja anterior lleva rótulo. */}
            {deCajaAnterior && (
              <span className="inline-block mt-1 ml-1 px-2 py-0.5 bg-ink/10 text-ink-muted rounded text-xs font-medium">
                Caja anterior
              </span>
            )}
          </div>
          <div className="flex shrink-0 flex-col items-end gap-2">
            <span className="text-lg font-bold text-positive">+ {formatearMonto(total)}</span>
            <span className={`px-2 py-0.5 rounded text-xs font-medium ${paymentMethodColors[paymentMethod] || "bg-surface-strong text-ink"}`}>
              {paymentMethod}
            </span>
            <svg className={`w-5 h-5 text-ink-muted transition-transform duration-200 ease-standard ${expanded ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </div>
        </div>
        <div className="mt-3 pt-3 border-t border-hairline-soft flex justify-between items-center">
          <p className="text-xs text-ink-muted">{formattedDate}</p>
          <span className="text-xs text-ink-muted">Toca para ver detalles</span>
        </div>
      </div>

      {/* El detalle entra sin animar alto: sólo opacidad y un desplazamiento corto. */}
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            className="px-4 pb-4 border-t border-hairline-soft bg-background"
            role="region"
            aria-label="Detalle de la venta"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={transitions.surface}
          >
          <div className="mt-3 space-y-3">
            {sale.items.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <p className="text-ink font-medium break-words">{item.product.name}</p>
                  <p className="text-ink-muted text-xs">{item.quantity} x {formatearMonto(item.price)}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-ink font-medium">{formatearMonto(item.subtotal)}</p>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-negative/10 text-negative">-{item.quantity}</span>
                </div>
              </div>
            ))}
            <div className="pt-3 border-t border-hairline flex justify-between items-center">
              <span className="font-semibold text-ink">Total</span>
              <span className="font-bold text-positive">+{formatearMonto(total)}</span>
            </div>
          </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

interface SalesListProps {
  sales: Sale[];
}

export function SalesList({ sales }: SalesListProps) {
  const [expandedId, setExpandedId] = useState<number | null>(null);

  return (
    <div className="space-y-5">
      {/* Divisor del día, del sistema v2: «Jueves 4 de diciembre» y, a la derecha,
          el recuento y el total reales de esas ventas. El orden de entrada se
          respeta: la primera venta de la lista abre su día. */}
      {agruparPorDia(sales).map((dia, posicion) => (
        <section key={dia.clave} aria-labelledby={`dia-${posicion}`} className="flex flex-col gap-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 px-1">
            <h2 id={`dia-${posicion}`} className="font-display text-xl italic text-ink">
              {dia.titulo}
            </h2>
            <p className="text-sm text-ink-muted tabular-nums">
              {dia.ventas.length} {dia.ventas.length === 1 ? 'venta' : 'ventas'} ·{' '}
              <b className="font-semibold text-ink">{formatearMonto(dia.total)}</b>
            </p>
          </div>
          <div className="space-y-4">
            {dia.ventas.map((sale, index) => (
              <Reveal key={sale.id} index={index}>
                <SaleCard
                  sale={sale}
                  expanded={expandedId === sale.id}
                  onExpand={() => setExpandedId(expandedId === sale.id ? null : sale.id)}
                />
              </Reveal>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

/** Un grupo por día local: el rótulo se arma con el mismo `es-AR` del resto de la
 *  página y el total es la suma de lo que se ve, no una consulta aparte. */
const agruparPorDia = (sales: Sale[]) => {
  const dias: { clave: string; titulo: string; ventas: Sale[]; total: number }[] = [];

  for (const sale of sales) {
    const fecha = new Date(sale.date);
    const clave = fecha.toDateString();
    let dia = dias.find((candidato) => candidato.clave === clave);
    if (!dia) {
      const semana = fecha.toLocaleDateString('es-AR', { weekday: 'long' });
      const larga = fecha.toLocaleDateString('es-AR', { day: 'numeric', month: 'long' });
      const texto = `${semana} ${larga}`;
      dia = {
        clave,
        titulo: texto.charAt(0).toUpperCase() + texto.slice(1),
        ventas: [],
        total: 0,
      };
      dias.push(dia);
    }
    dia.ventas.push(sale);
    dia.total += sale.totalAmount;
  }

  return dias;
};