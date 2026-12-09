"use client";

import Link from "next/link";
import type { ReactNode } from "react";

/**
 * Acción de página como tarjeta: la forma de tener las acciones a la vista en
 * mobile, donde el encabezado va en una sola fila (ver `PageHeader`).
 * Desde desktop las mismas acciones se pasan a `PageHeader` como botones.
 *
 * Con `href` la tarjeta es un link real (navegación); sin `href`, una acción.
 *
 * `tone` pinta la tarjeta entera. El vidrio (`glass`) es el default y no cambia
 * para el resto de las páginas; `cacao` y `frutilla` son los dos rellenos de la
 * paleta con el texto en crema (crema sobre cacao 11,69:1, sobre frutilla
 * 4,95:1: los dos pasan AA).
 */
export type ActionCardTone = "glass" | "cacao" | "frutilla";

export interface ActionCardProps {
  label: string;
  hint?: string;
  icon?: ReactNode;
  onClick?: () => void;
  href?: string;
  /** Relleno de la tarjeta. Default: el vidrio de siempre. */
  tone?: ActionCardTone;
}

const CARD_BASE =
  "flex flex-1 min-w-0 min-h-[72px] items-center gap-3 rounded-2xl px-4 py-3 text-left transition-colors touch-manipulation";

const TONOS: Record<
  ActionCardTone,
  { card: string; icono: string; label: string; hint: string }
> = {
  glass: {
    card: "glass hover:bg-surface/80",
    icono: "text-ink",
    label: "text-ink",
    hint: "text-ink-muted",
  },
  cacao: {
    card: "bg-ink hover:brightness-110",
    icono: "text-light-surface",
    label: "text-light-surface",
    hint: "text-light-surface",
  },
  frutilla: {
    card: "bg-brand-rosa-fuerte hover:brightness-110",
    icono: "text-light-surface",
    label: "text-light-surface",
    hint: "text-light-surface",
  },
};

export const ActionCard = ({
  label,
  hint,
  icon,
  onClick,
  href,
  tone = "glass",
}: ActionCardProps) => {
  const tono = TONOS[tone];
  const clase = `${CARD_BASE} ${tono.card}`;

  const contenido = (
    <>
      {icon && (
        <span className={tono.icono} aria-hidden="true">
          {icon}
        </span>
      )}
      <span className="flex min-w-0 flex-col">
        <span className={`text-sm font-medium break-words ${tono.label}`}>{label}</span>
        {hint && <span className={`text-xs ${tono.hint}`}>{hint}</span>}
      </span>
    </>
  );

  if (href) {
    return (
      <Link href={href} className={clase}>
        {contenido}
      </Link>
    );
  }

  return (
    <button type="button" onClick={onClick} className={clase}>
      {contenido}
    </button>
  );
};
