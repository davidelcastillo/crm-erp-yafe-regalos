"use client";

import { useState } from "react";
import Link from "next/link";
import type { Branch } from "@prisma/client";
import { BranchManager } from "@/components/ui/BranchManager";

/**
 * Encabezado y panel de `/sucursales` (T15, S13): el `h1` con el recuento real y
 * la acción primaria del v2, y abajo el panel blanco con la lista.
 *
 * El bloque «Equipo» del archivo del kit no se implementa: el dueño lo excluyó.
 * Los números de la tarjeta del kit (ventas del día, stock, pedidos por
 * sucursal) tampoco: esta página no los puede calcular con datos reales y el
 * resumen no inventa recuentos (R6).
 *
 * El alta vive dentro de `BranchManager` (dueño del formulario y de las
 * acciones), así que el pedido del encabezado viaja como número: cada clic abre
 * el mismo formulario de siempre.
 */
export const SucursalesVista = ({
  branches,
  resumen,
}: {
  branches: Branch[];
  resumen: string;
}) => {
  const [pedidoDeAlta, setPedidoDeAlta] = useState(0);

  return (
    <>
      {/* Encabezado del kit: título y recuento a la izquierda; la acción
          primaria a la derecha. En el celular el título lo lleva la barra cacao
          y acá queda solo la acción. */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="hidden min-w-0 md:block">
          <h1 className="font-display text-[34px] leading-tight text-ink">Sucursales</h1>
          <p className="mt-1 text-sm text-ink-muted">{resumen}</p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2.5 md:w-auto">
          <Link href="/clientes" className="btn btn-secondary hidden md:inline-flex">
            Clientes
          </Link>
          <button
            type="button"
            onClick={() => setPedidoDeAlta((pedido) => pedido + 1)}
            className="btn btn-primary w-full md:w-auto"
          >
            <svg
              className="h-5 w-5 shrink-0"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
            Nueva sucursal
          </button>
        </div>
      </div>

      {/* Panel del kit: superficie blanca, borde de 1 px y radio de 18 px (R3). */}
      <section className="rounded-[18px] border border-hairline bg-surface p-4 md:p-5">
        <BranchManager branches={branches} createRequest={pedidoDeAlta} />
      </section>
    </>
  );
};
