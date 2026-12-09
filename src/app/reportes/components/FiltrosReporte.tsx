"use client";

import { useRouter } from "next/navigation";
import { BranchSelector } from "@/components/ui/BranchSelector";

import { PERIODOS, type Periodo } from "@/lib/periodos-reporte";

export type { Periodo };

/**
 * Los dos filtros de `/reportes` viven en la URL (`?periodo=&sucursal=`): la
 * página es un Server Component y cada cambio vuelve a pedir los datos.
 *
 * Los tabs son botones —y no links— para poder marcar el elegido con
 * `aria-pressed`, como el mockup: sobre un `<a>` ese atributo es ARIA inválida.
 */
/** Fila de filtros del kit: en el celular apila, desde `sm` va en una línea. */
const FILA = "flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center";

/** Control segmentado del v2: el elegido se despega del track y sube a la
 *  superficie con un anillo, sin cambiar de tamaño ni de lugar. */
const TRACK = "flex gap-1 rounded-xl bg-surface-track p-1";
const SEGMENTO =
  "min-h-10 flex-1 whitespace-nowrap rounded-[10px] px-3 text-[13px] font-semibold text-ink-muted transition-colors aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:ring-1 aria-pressed:ring-hairline touch-manipulation";

/**
 * Los dos filtros de `/reportes` viven en la URL (`?periodo=&sucursal=`): la
 * página es un Server Component y cada cambio vuelve a pedir los datos.
 *
 * Los tabs son botones —y no links— para poder marcar el elegido con
 * `aria-pressed`, como el mockup: sobre un `<a>` ese atributo es ARIA inválida.
 */
export function FiltrosReporte({
  periodo,
  sucursal,
}: {
  periodo: Periodo;
  sucursal: number | null;
}) {
  const router = useRouter();

  const ir = (siguiente: Periodo, branchId: number | null) => {
    const query = new URLSearchParams({ periodo: siguiente });
    if (branchId !== null) query.set("sucursal", String(branchId));
    router.push(`/reportes?${query.toString()}`);
  };

  return (
    <div data-testid="reportes-filtros" className={FILA}>
      <div role="group" aria-label="Período" className={TRACK}>
        {PERIODOS.map((opt) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => ir(opt.value, sucursal)}
            aria-pressed={periodo === opt.value}
            className={SEGMENTO}
          >
            {opt.label}
          </button>
        ))}
      </div>
      <BranchSelector
        value={sucursal}
        label="Filtrar por sucursal"
        onChange={(id) => ir(periodo, id)}
      />
    </div>
  );
}
