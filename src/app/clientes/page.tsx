import { getCustomers } from "../actions/customer";
import { ClientesList } from "./components/ClientesList";
import { AddClienteButton } from "./components/AddClienteButton";
import { AppShell } from "@/components/ui/AppShell";
import { formatearMonto, formatearNumero } from "@/lib/format";
import { Customer } from "@prisma/client";

export const dynamic = "force-dynamic";

/**
 * `/clientes` con la cáscara del kit (T3): sidebar cacao, encabezado con el
 * resumen de datos reales y el panel blanco con el buscador y la lista (R1). El
 * alta y el pago siguen viviendo en sus modales, ahora con el estilo del v2.
 */
export default async function ClientesPage() {
  const result = await getCustomers();
  const customers: Customer[] = result.success && result.data ? result.data : [];

  // Resumen de la cáscara con datos reales (R6): recuento, deudores y deuda.
  const conDeuda = customers.filter((c) => Number(c.totalBalance) > 0);
  const deudaTotal = conDeuda.reduce((suma, c) => suma + Number(c.totalBalance), 0);
  const resumen = `${formatearNumero(customers.length)} ${
    customers.length === 1 ? "cliente" : "clientes"
  } · ${formatearNumero(conDeuda.length)} con deuda · ${formatearMonto(deudaTotal)}`;

  return (
    <>
      <AppShell title="Clientes" summary={resumen} activeHref="/clientes">
        {/* Encabezado del kit: el título grande y el resumen viven en escritorio;
            en el celular los lleva la barra cacao de la cáscara. */}
        <div className="hidden md:block">
          <h1 className="font-display text-[34px] leading-tight text-ink">Clientes</h1>
          <p className="mt-1 text-sm text-ink-muted">{resumen}</p>
        </div>

        <ClientesList initialCustomers={customers} />
      </AppShell>

      <AddClienteButton />
    </>
  );
}
