/**
 * @jest-environment jsdom
 */

/**
 * Piloto de /ventas (T2 de `odd/tasks/ui-ux-motion.md`):
 * - S4: «Caja» y «Cerrar caja» eran dos accesos a lo mismo; ahora hay una sola
 *   acción de caja que abre un menú de pasos.
 * - S2: mientras carga, la página muestra la forma de su encabezado.
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

jest.mock("../actions/product", () => ({
  getProducts: jest.fn(async () => ({ success: true, data: [] })),
}));
jest.mock("../actions/sale", () => ({
  getSales: jest.fn(async () => ({ success: true, data: { items: [], total: 0 } })),
}));
jest.mock("../actions/branch", () => ({
  getBranchOptions: jest.fn(async () => ({
    success: true,
    data: [{ id: 1, name: "Punto Rosa" }],
  })),
}));
// `AddSaleButton` carga clientes y usuario al abrirse: se mockean para no tocar
// Prisma desde un test de interfaz.
jest.mock("@/app/actions/customer", () => ({
  getCustomers: jest.fn(async () => ({ success: true, data: [] })),
}));
jest.mock("@/actions/auth", () => ({
  getUser: jest.fn(async () => null),
  logout: jest.fn(),
}));
// Prisma no se toca desde un test de interfaz: el cliente queda vacío y las
// acciones que la página importa nunca llegan a consultar.
jest.mock("@/lib/prisma", () => ({ prisma: {} }));
// La sucursal vive en un contexto de la app: se stubea igual que en el resto de
// los tests de página, y el selector no aporta nada a lo que este test fija.
jest.mock("@/lib/context/BranchContext", () => ({
  useBranch: () => ({
    branchId: null,
    branch: null,
    branches: [],
    ready: true,
    setBranchId: jest.fn(),
    refreshBranches: jest.fn(),
  }),
}));
jest.mock("@/components/ui/BranchSelector", () => ({ BranchSelector: () => null }));

import VentasPage from "./page";

const esperarCarga = async () =>
  waitFor(() => expect(screen.queryByText("Cargando ventas...")).not.toBeInTheDocument());

describe("Ventas: un solo acceso a la caja (S4)", () => {
  it("la tarjeta «Caja» del celular abre el menú de pasos y nada queda suelto en el sidebar", async () => {
    render(<VentasPage />);
    await esperarCarga();

    expect(screen.queryByRole("button", { name: /Cerrar caja/i })).not.toBeInTheDocument();
    // El submenú de Ventas en escritorio lista los dos pasos, sin íconos (S6).
    expect(screen.getByRole("button", { name: "Movimientos de caja" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cierres de caja" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Caja/ }));

    expect(await screen.findByRole("dialog", { name: "Caja" })).toBeInTheDocument();
  });

  it("al elegir el paso de cierre abre el modal de cierre y no deja dos diálogos", async () => {
    render(<VentasPage />);
    await esperarCarga();

    fireEvent.click(screen.getByRole("button", { name: /^Caja/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Cerrar caja/ }));

    const cierre = await screen.findByRole("dialog", { name: "Cerrar caja" });
    expect(cierre).toHaveAttribute("aria-modal", "true");
    expect(screen.queryByRole("dialog", { name: "Caja" })).not.toBeInTheDocument();
  });

  it("el submenú de la cáscara abre el modal de movimientos en un paso", async () => {
    render(<VentasPage />);
    await esperarCarga();

    fireEvent.click(screen.getByRole("button", { name: "Movimientos de caja" }));

    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    // No pasa por el menú intermedio de pasos: el submenú ya eligió el paso.
    expect(screen.queryByRole("dialog", { name: "Caja" })).not.toBeInTheDocument();
  });
});

describe("Ventas: cáscara compartida con /inventario (S2/S4)", () => {
  it("marca «Ventas» como la sección activa del sidebar, y solo esa", async () => {
    render(<VentasPage />);
    await esperarCarga();

    expect(screen.getByRole("link", { name: "Ventas" })).toHaveAttribute(
      "aria-current",
      "page"
    );
    const otras = screen.getAllByRole("link", {
      name: /^(Dashboard|Compras|Pedidos|Inventario|Reportes)$/,
    });
    expect(otras).toHaveLength(5);
    expect(otras.filter((n) => n.getAttribute("aria-current") === "page")).toHaveLength(0);
  });

  it("los accesos de caja del menú ☰ abren su paso y cierran la barra", async () => {
    render(<VentasPage />);
    await esperarCarga();

    fireEvent.click(screen.getByLabelText("Abrir menú"));
    const menu = screen.getByLabelText("Menú de Ventas");
    fireEvent.click(within(menu).getByRole("button", { name: "Movimientos de caja" }));

    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.queryByLabelText("Menú de Ventas")).toBeNull();
  });
});

describe("Ventas: esqueleto del encabezado (S2)", () => {
  it("mientras carga muestra la forma del encabezado y la reemplaza al terminar", async () => {
    const { container } = render(<VentasPage />);

    expect(screen.getByText("Cargando ventas...")).toBeInTheDocument();
    // La cáscara está montada desde el primer frame (S3): el ítem activo del
    // sidebar y el acceso «Caja» del submenú ya existen en carga.
    expect(screen.getByRole("link", { name: "Ventas" })).toHaveAttribute(
      "aria-current",
      "page"
    );
    expect(screen.getByRole("button", { name: "Movimientos de caja" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cierres de caja" })).toBeInTheDocument();
    // La forma del encabezado: píldora, banda de acciones y buscador, con las
    // medidas de la página real. Sin esto, la hoja salta al terminar la carga.
    const esqueleto = (altura: string) =>
      container.querySelector(`[aria-hidden='true'] .h-\\[${altura}\\]`);
    expect(esqueleto("60px")).not.toBeNull();
    expect(esqueleto("72px")).not.toBeNull();
    expect(esqueleto("68px")).not.toBeNull();

    await esperarCarga();

    // Dos `h1` con el mismo nombre: el de la barra cacao del celular y el de la
    // fila de escritorio, igual que /inventario (cáscara compartida). El menú ☰
    // cerrado no agrega otro.
    expect(screen.getAllByRole("heading", { level: 1, name: "Ventas" })).toHaveLength(2);
    expect(container.querySelector("[aria-hidden='true'] .animate-pulse")).toBeNull();
  });
});
