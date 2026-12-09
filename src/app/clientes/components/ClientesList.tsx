"use client";

import { useMemo, useState } from "react";
import { Customer } from "@prisma/client";
import { ClienteCard } from "./ClienteCard";
import { Reveal } from "@/components/ui/Reveal";
import { formatearMonto, formatearNumero } from "@/lib/format";

interface ClientesListProps {
  initialCustomers: Customer[];
}

/**
 * Panel blanco de `/clientes` (T3, R1): abre con la fila de filtros —acá el
 * buscador— y sigue con los totales y la lista. El buscador vive acá porque la
 * página es un Server Component, así que la búsqueda no puede subir más arriba.
 */
export function ClientesList({ initialCustomers }: ClientesListProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [customers] = useState<Customer[]>(initialCustomers);

  const filteredCustomers = useMemo(() => {
    if (!searchTerm.trim()) return customers;
    const term = searchTerm.toLowerCase();
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(term) ||
        c.surname.toLowerCase().includes(term)
    );
  }, [customers, searchTerm]);

  // Stats
  const stats = useMemo(() => {
    const total = customers.length;
    const withDebt = customers.filter((c) => Number(c.totalBalance) > 0).length;
    const totalDebt = customers.reduce(
      (sum, c) => sum + Number(c.totalBalance),
      0
    );
    return { total, withDebt, totalDebt };
  }, [customers]);

  return (
    <section
      data-panel-clientes
      className="rounded-[18px] border border-hairline bg-surface p-4 md:p-5"
    >
      {/* Fila de filtros del panel: el buscador, con el borde de control del kit
          y 16 px de fuente para que iOS no haga zoom al enfocar. */}
      <div className="mb-3.5">
        <div className="relative w-full">
          <svg
            className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-ink-muted"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M21 21l-4.35-4.35M17 11a6 6 0 11-12 0 6 6 0 0112 0z" />
          </svg>
          <input
            type="text"
            placeholder="Buscar por nombre o apellido..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="min-h-11 w-full rounded-xl border-[1.5px] border-border-gray bg-surface py-2 pl-11 pr-3.5 text-base text-ink placeholder:text-ink-muted focus-visible:border-ink focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-hidden touch-manipulation"
            aria-label="Buscar por nombre o apellido"
            autoComplete="off"
          />
        </div>
      </div>

      {/* Totales: tiles sobre la crema hundida del kit, sin vidrio. */}
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-2xl bg-surface-inset p-3 text-center">
          <div className="font-semibold tabular-nums text-lg text-ink">
            {formatearNumero(stats.total)}
          </div>
          <div className="text-xs text-ink-muted">Clientes</div>
        </div>
        <div className="rounded-2xl bg-surface-inset p-3 text-center">
          <div className="font-semibold tabular-nums text-lg text-warning">
            {formatearNumero(stats.withDebt)}
          </div>
          <div className="text-xs text-ink-muted">Con deuda</div>
        </div>
        <div className="rounded-2xl bg-surface-inset p-3 text-center">
          <div className="truncate font-semibold tabular-nums text-lg text-negative">
            {formatearMonto(stats.totalDebt)}
          </div>
          <div className="text-xs text-ink-muted">Total</div>
        </div>
      </div>

      {/* List */}
      <div className="mt-4 flex flex-col gap-3">
        {filteredCustomers.length === 0 ? (
          <div className="rounded-2xl border border-hairline px-4 py-8 text-center text-ink-muted">
            {searchTerm
              ? "No se encontraron clientes"
              : "No hay clientes aún. Toca + para agregar uno."}
          </div>
        ) : (
          filteredCustomers.map((customer, index) => (
            <Reveal key={customer.id} index={index}>
              <ClienteCard customer={customer} />
            </Reveal>
          ))
        )}
      </div>
    </section>
  );
}
