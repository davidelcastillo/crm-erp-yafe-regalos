/**
 * @jest-environment jsdom
 */
import React from "react";
import { render, screen } from "@testing-library/react";
import BottomNav from "./BottomNav";
import { ICONO_DE_RUTA } from "@/components/ui/navIcons";
// Mock usePathname
jest.mock("next/navigation", () => ({
  usePathname: jest.fn(),
}));
import { usePathname } from "next/navigation";

describe("BottomNav", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("renders all primary nav items", () => {
    (usePathname as jest.Mock).mockReturnValue("/dashboard");
    render(React.createElement(BottomNav));

    // 5 destinos: «Reportes» y «Sucursales» se entran desde el dashboard.
    const navLinks = screen.getAllByRole("link");
    expect(navLinks).toHaveLength(5);
    expect(navLinks.map((l) => l.textContent)).toEqual(
      expect.arrayContaining([
        "Dashboard",
        "Compras",
        "Ventas",
        "Pedidos",
        "Inventario",
      ])
    );
    expect(screen.queryByRole("link", { name: /reportes/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /clientes/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /productos/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /inactivos/i })).not.toBeInTheDocument();
  });

  it("usa el vidrio con tinte de marca, no blanco pelado sobre la hoja blanca", () => {
    // Detrás de la barra está el fondo blanco de la página (los wrappers de las
    // páginas son `bg-white`), así que un vidrio blanco sin tinte se lee como
    // blanco sólido salvo donde justo pasa contenido con color por debajo.
    (usePathname as jest.Mock).mockReturnValue("/dashboard");
    render(React.createElement(BottomNav));

    const nav = screen.getByRole("navigation");
    expect(nav.className).toContain("glass-nav");
    expect(nav.className).not.toContain("bg-white/70");
  });

  it("highlights active link", () => {
    (usePathname as jest.Mock).mockReturnValue("/inventario");
    render(React.createElement(BottomNav));
    const activo = screen.getByRole("link", { name: /inventario/i });
    // El activo se marca con el circulo de marca detras del icono, no con el rojo viejo.
    expect(activo.querySelector(".brand-gradient")).toBeInTheDocument();
    expect(activo).toHaveAttribute("aria-current", "page");
    expect(activo.className).not.toContain("#ff385c");
  });

  it("dibuja el mismo ícono que el sidebar para cada destino (un solo juego de trazos)", () => {
    (usePathname as jest.Mock).mockReturnValue("/dashboard");
    render(React.createElement(BottomNav));

    for (const enlace of screen.getAllByRole("link")) {
      const href = enlace.getAttribute("href") as string;
      const svg = enlace.querySelector("svg");
      expect(svg?.getAttribute("viewBox")).toBe("0 0 24 24");
      expect(svg?.getAttribute("stroke-width")).toBe("2");
      // El mismo `d` que pinta la cáscara: el ícono no cambia de forma según el ancho.
      expect(svg?.querySelector("path")?.getAttribute("d")).toBe(ICONO_DE_RUTA[href]);
    }
  });

  it("renders nothing on branch portal routes", () => {
    (usePathname as jest.Mock).mockReturnValue("/sucursal/210/inventory");
    const { container } = render(React.createElement(BottomNav));

    expect(screen.queryByRole("link")).toBeNull();
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing on the login page", () => {
    (usePathname as jest.Mock).mockReturnValue("/login");
    const { container } = render(React.createElement(BottomNav));

    expect(screen.queryByRole("link")).toBeNull();
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing on the public vidriera", () => {
    (usePathname as jest.Mock).mockReturnValue("/polkalinas");
    const { container } = render(React.createElement(BottomNav));

    expect(screen.queryByRole("link")).toBeNull();
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing on a vidriera product page", () => {
    (usePathname as jest.Mock).mockReturnValue("/polkalinas/3");
    const { container } = render(React.createElement(BottomNav));

    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing on the unauthorized page", () => {
    (usePathname as jest.Mock).mockReturnValue("/unauthorized");
    const { container } = render(React.createElement(BottomNav));

    expect(screen.queryByRole("link")).toBeNull();
    expect(container).toBeEmptyDOMElement();
  });
});