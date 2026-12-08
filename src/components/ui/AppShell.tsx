"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { logout } from "@/actions/auth";
import { ICONO_NAV } from "./navIcons";

/**
 * Estructura del kit (`polkalinas-html` → `prendas.html`), compartida por las
 * páginas internas: barra cacao a la izquierda en escritorio, barra cacao arriba
 * en el celular, y el contenido sobre crema. Es solo la cáscara: las acciones,
 * los datos y los modales los sigue manejando la página.
 *
 * No reusa `PageHeader` porque su encabezado es de vidrio sobre degradé: acá el
 * encabezado es la franja cacao del kit.
 */

/** Secciones del sistema v2, agrupadas como las divide el kit: General (lo del
 *  día a día), Ventas, Stock y Negocio. Los grupos son solo un encabezado de
 *  texto: no se pliegan ni tienen estado, igual que en el archivo.
 *
 *  Todavía no están `Control de stock`, `Movimientos de stock`, `Etiquetas` ni
 *  `Auditoría`: son páginas que el dueño va a diseñar después (hoy viven como
 *  modales). Un ítem entra acá cuando su página existe, no antes. */
const GRUPOS = [
  {
    titulo: "General",
    items: [{ href: "/dashboard", label: "Dashboard", icon: ICONO_NAV.dashboard }],
  },
  {
    titulo: "Ventas",
    items: [
      { href: "/ventas", label: "Ventas", icon: ICONO_NAV.ventas },
      { href: "/ventas/pedidos", label: "Pedidos", icon: ICONO_NAV.pedidos },
    ],
  },
  {
    titulo: "Stock",
    items: [
      { href: "/inventario", label: "Inventario", icon: ICONO_NAV.inventario },
      { href: "/compras", label: "Compras", icon: ICONO_NAV.compras },
    ],
  },
  {
    titulo: "Negocio",
    items: [
      { href: "/reportes", label: "Reportes", icon: ICONO_NAV.reportes },
      { href: "/sucursales", label: "Sucursales", icon: ICONO_NAV.sucursales },
    ],
  },
];

/** Ítem de navegación lateral (`min-height` 44 px, radio 12 px, 15 px medium). */
export const CLASE_NAV =
  "flex min-h-[44px] items-center gap-3 rounded-xl px-3.5 text-[15px] font-medium transition-colors touch-manipulation";
/** El color va por estado, no heredado del ítem base: con las dos clases juntas
 *  ganaba la del texto crema y la página activa quedaba en blanco sobre rosa.
 *  Cacao sobre rosa da 8,05:1, el mismo par invertido del kit. */
export const CLASE_NAV_INACTIVA = "text-light-surface hover:bg-surface/10";
export const CLASE_NAV_ACTIVA = "bg-brand-rosa font-semibold text-ink hover:bg-brand-rosa";
/** El botón de la barra cacao: círculo de 44 px, igual en la barra y en el menú. */
const CLASE_ICONO =
  "flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-light-surface transition-colors hover:bg-surface/10 touch-manipulation";
/** Fila del menú ☰, sobre cacao: alto táctil y texto crema. */
export const CLASE_MENU =
  "flex min-h-[48px] items-center rounded-xl px-3 py-3 text-left text-sm font-medium text-light-surface transition-colors hover:bg-surface/10 touch-manipulation";

/** Ícono de trazo a 20 px: la página arma sus acciones con el mismo. */
export const Icono = ({ d, className }: { d: string; className?: string }) => (
  <svg
    className={className}
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={d} />
  </svg>
);

/** Acción propia de una sección: la página aporta el control y su efecto. */
export interface ShellAction {
  label: string;
  /** Opcional: el v2 dibuja el submenú solo con texto. */
  icon?: string;
  onClick?: () => void;
  href?: string;
}

/** Fila del submenú de sección: sobre cacao, texto crema al 80 % (≈ 6,57:1,
 *  pasa AA) y guía a la izquierda. */
const CLASE_ACCION_SECCION =
  "flex min-h-[44px] items-center gap-2.5 rounded-lg px-2 text-sm text-light-surface/80 transition-colors hover:bg-surface/10 touch-manipulation";

export interface AppShellProps {
  /** Título de la página: `h1` del celular, encabezado del menú ☰. */
  title: string;
  /** Recuentos reales de la página: subtítulo de la barra cacao. */
  summary: string;
  /** Ruta de esta página: decide el ítem activo del sidebar. */
  activeHref: string;
  /** Acciones propias por sección (la clave es el `href` de la sección): en
   *  escritorio se pintan como submenú, siempre visible, de su sección. */
  sectionActions?: Record<string, ShellAction[]>;
  /** Ítems del menú ☰ del celular, antes de «Cerrar sesión». */
  menuItems?: ReactNode;
  children: ReactNode;
}

export const AppShell = ({
  title,
  summary,
  activeHref,
  sectionActions,
  menuItems,
  children,
}: AppShellProps) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const router = useRouter();

  // Escape cierra el menú, igual que los otros overlays.
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  const handleLogout = async () => {
    setMenuOpen(false);
    await logout();
    router.push("/login");
  };

  return (
    <div className="min-h-screen bg-background pb-20 md:grid md:grid-cols-[248px_minmax(0,1fr)] md:items-start md:pb-0">
      {/* Escritorio: la barra cacao del kit, fija a la izquierda. La marca y el
          bloque de sesión quedan fijos; lo del medio (secciones y acciones) es lo
          único que scrollea, así el pie no se recorta en pantallas bajas. */}
      <aside className="sticky top-0 hidden h-screen flex-col gap-4 overflow-hidden bg-ink px-3.5 py-[22px] text-light-surface md:flex">
        <div className="flex shrink-0 items-center gap-2.5 px-1.5">
          <Image
            src="/polkalina-alt.webp"
            alt=""
            width={34}
            height={34}
            unoptimized
            className="h-[34px] w-[34px] shrink-0 rounded-full object-contain"
          />
          <div className="min-w-0">
            <b className="block truncate font-display text-[22px] font-normal italic leading-none">
              Polkalina&apos;s
            </b>
            <small className="text-xs uppercase tracking-[0.14em] text-brand-rosa">
              Sistema web
            </small>
          </div>
        </div>

        <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-1">
          <nav className="flex flex-col gap-1" aria-label="Secciones">
            {GRUPOS.map((grupo) => (
              <div key={grupo.titulo} className="flex flex-col gap-1">
                {/* Encabezado de grupo del v2: 11 px, versalitas, rosa de marca. */}
                <p className="px-3 pt-3 pb-1 text-[11px] font-semibold uppercase tracking-[.14em] text-brand-rosa">
                  {grupo.titulo}
                </p>
            {grupo.items.map((seccion) => {
              const activa = seccion.href === activeHref;
              const acciones = sectionActions?.[seccion.href];
              const claseLink = `${CLASE_NAV} ${activa ? CLASE_NAV_ACTIVA : CLASE_NAV_INACTIVA}`;

              // Sin acciones propias la sección se pinta como siempre.
              if (!acciones?.length) {
                return (
                  <Link
                    key={seccion.href}
                    href={seccion.href}
                    aria-current={activa ? "page" : undefined}
                    className={claseLink}
                  >
                    <Icono d={seccion.icon} className="shrink-0" />
                    {seccion.label}
                  </Link>
                );
              }

              // Con acciones, la sección va arriba de su submenú: siempre
              // visible, sin chevron ni estado; el destino sigue siendo el link.
              return (
                <div key={seccion.href}>
                  <Link
                    href={seccion.href}
                    aria-current={activa ? "page" : undefined}
                    className={claseLink}
                  >
                    <Icono d={seccion.icon} className="shrink-0" />
                    {seccion.label}
                  </Link>
                  <div className="ml-[26px] flex flex-col gap-0.5 border-l border-brand-rosa pb-1.5 pl-3">
                    {acciones.map((accion) =>
                      accion.href ? (
                        <Link
                          key={accion.label}
                          href={accion.href}
                          className={CLASE_ACCION_SECCION}
                        >
                          {accion.icon && <Icono d={accion.icon} className="h-[18px] w-[18px] shrink-0" />}
                          {accion.label}
                        </Link>
                      ) : (
                        <button
                          key={accion.label}
                          type="button"
                          onClick={accion.onClick}
                          className={`${CLASE_ACCION_SECCION} w-full text-left`}
                        >
                          {accion.icon && <Icono d={accion.icon} className="h-[18px] w-[18px] shrink-0" />}
                          {accion.label}
                        </button>
                      )
                    )}
                  </div>
                </div>
              );
            })}
              </div>
            ))}
          </nav>
        </div>

        {/* Bloque de sesión: la app no expone nombre ni rol en el cliente, así
            que va solo la acción real, sin inventar un avatar. */}
        <div className="shrink-0 rounded-[14px] bg-surface/10 p-3">
          <button
            type="button"
            onClick={handleLogout}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border-[1.5px] border-surface/40 px-4 text-sm font-semibold text-light-surface transition-colors hover:bg-surface/10 touch-manipulation"
          >
            <Icono
              d="M10 4H4v16h6 M15 8l4 4-4 4 M19 12H9"
              className="shrink-0"
            />
            Cerrar sesión
          </button>
        </div>
      </aside>

      {/* Celular: la barra cacao pegajosa del kit (`.mob-head`). El ☰ abre la
          barra porque el menú entra desde la izquierda; después van la marca y
          el título, con el subtítulo adentro como el `<small>` del kit. */}
      <header className="sticky top-0 z-20 flex items-center gap-2.5 bg-ink px-4 py-3 text-light-surface md:hidden">
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-label="Abrir menú"
          aria-expanded={menuOpen}
          className={CLASE_ICONO}
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
        <Image
          src="/polkalina-alt.webp"
          alt=""
          width={28}
          height={28}
          unoptimized
          className="h-7 w-7 shrink-0 rounded-full object-contain"
        />
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-display text-xl leading-none">{title}</h1>
          {/* Rosa de marca sobre cacao: 8,04:1, pasa AA a 12 px como el kit. */}
          <p className="mt-0.5 truncate text-xs text-brand-rosa">{summary}</p>
        </div>
      </header>

      <main className="flex min-w-0 flex-col gap-3.5 px-4 py-4 md:gap-[22px] md:px-8 md:pt-[26px] md:pb-10">
        {children}
      </main>

      {/* El menú va al `body`: adentro del árbol cualquier ancestro con
          `transform` o `isolation` lo encierra en su contexto de apilado. */}
      {menuOpen && typeof document !== "undefined" && createPortal(
        <div
          className="fixed inset-0 z-50 flex md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label={`Menú de ${title}`}
        >
          <div
            className="fixed inset-0 bg-scrim backdrop-blur-sm animate-fade-in"
            onClick={() => setMenuOpen(false)}
          />
          <div className="relative flex h-full w-64 flex-col bg-ink px-4 pt-6 text-light-surface shadow-2xl animate-fade-in-right">
            <div className="mb-6 flex items-start justify-between">
              <h2 className="font-display text-xl leading-none">{title}</h2>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label="Cerrar menú"
                className={CLASE_ICONO}
              >
                <svg
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Cualquier ítem cierra el menú al usarse: la página solo aporta
                el control y su acción, sin conocer el estado de la cáscara. */}
            <nav
              className="flex flex-col gap-1"
              aria-label="Secciones"
              onClick={() => setMenuOpen(false)}
            >
              {GRUPOS.map((grupo) => (
                <div key={grupo.titulo} className="flex flex-col gap-0.5">
                  <p className="px-3 pt-3 pb-1 text-[11px] font-semibold uppercase tracking-[.14em] text-brand-rosa">
                    {grupo.titulo}
                  </p>
                  {grupo.items.map((item) => {
                    const activa = item.href === activeHref;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        aria-current={activa ? "page" : undefined}
                        className={`flex min-h-[48px] items-center gap-2.5 rounded-xl px-3 text-sm font-medium transition-colors touch-manipulation ${
                          activa
                            ? "bg-brand-rosa font-semibold text-ink"
                            : "text-light-surface hover:bg-surface/10"
                        }`}
                      >
                        <Icono d={item.icon} className="h-[18px] w-[18px] shrink-0" />
                        {item.label}
                      </Link>
                    );
                  })}
                </div>
              ))}
              {menuItems}
              <button
                type="button"
                onClick={handleLogout}
                className={`${CLASE_MENU} text-brand-rosa`}
              >
                Cerrar sesión
              </button>
            </nav>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
};
