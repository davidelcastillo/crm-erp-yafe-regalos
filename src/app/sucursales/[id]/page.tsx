// src/app/sucursales/[id]/page.tsx
import { redirect } from "next/navigation";
import Link from "next/link";
import { getBranches } from "@/app/actions/branch";
import { AppShell, CLASE_MENU } from "@/components/ui/AppShell";
import type { Branch } from "@prisma/client";
import { resumenDeSucursales } from "../components/resumen";
import { SucursalesVista } from "../components/SucursalesVista";

export const dynamic = "force-dynamic";

/**
 * Detalle de una sucursal. No duplica la UI de gestión: la vista del kit que ya
 * usa `/sucursales` (encabezado con `h1` y recuento real, acción primaria y el
 * panel con `BranchManager`) sirve igual acá, porque la edición es en línea y
 * para cualquier sucursal.
 *
 * El `id` se valida como siempre; no filtra la lista ni inventa un detalle que
 * los datos actuales no sostengan.
 */
export default async function BranchDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  // Un id que no es número vuelve a la lista, como antes de la migración.
  if (Number.isNaN(Number.parseInt(id, 10))) {
    redirect("/sucursales");
  }

  const result = await getBranches();
  const branches: Branch[] = result.success && result.data ? result.data : [];

  // Resumen de la cáscara (R6): lo que devolvió la consulta, nunca un número fijo.
  const resumen = resumenDeSucursales(branches);

  return (
    <AppShell
      title="Sucursales"
      summary={resumen}
      activeHref="/sucursales"
      // `/clientes` no está en la barra inferior: en el celular se entra por el
      // menú ☰, igual que desde `/sucursales`.
      menuItems={
        <Link href="/clientes" className={CLASE_MENU}>
          Clientes
        </Link>
      }
    >
      <SucursalesVista branches={branches} resumen={resumen} />
    </AppShell>
  );
}
