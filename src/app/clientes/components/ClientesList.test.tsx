/**
 * @jest-environment jsdom
 *
 * ClientesList — el panel blanco de `/clientes` (T3, R1) abre con su fila de
 * filtros —el buscador— y sigue con la lista. Antes el buscador tenía su propia
 * tarjeta de vidrio suelta; la cáscara no admite vidrio (R2), así que el mismo
 * bloque pasa a ser la primera fila del panel y la búsqueda se conserva.
 */
import { render, screen } from "@testing-library/react";
import type { Customer } from "@prisma/client";
import { ClientesList } from "./ClientesList";

jest.mock("@/app/actions/customer", () => ({
  getCustomerHistory: jest.fn(),
  registerPayment: jest.fn(),
}));

const customers = [
  {
    id: 1,
    name: "Ana",
    surname: "Pérez",
    totalBalance: 0,
    phone: null,
    email: null,
    address: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  },
] as unknown as Customer[];

describe("ClientesList — buscador y lista dentro del panel (T3)", () => {
  it("el buscador abre el panel y las tarjetas viven adentro", () => {
    render(<ClientesList initialCustomers={customers} />);

    const buscador = screen.getByPlaceholderText("Buscar por nombre o apellido...");
    const panel = buscador.closest("[data-panel-clientes]");

    expect(panel).not.toBeNull();
    // La tarjeta del cliente es parte de la misma superficie.
    const card = screen.getByRole("heading", { name: "Ana Pérez" });
    expect(panel?.contains(card)).toBe(true);
  });

  it("no queda vidrio en el panel", () => {
    const { container } = render(<ClientesList initialCustomers={customers} />);

    expect(container.querySelector("[class*='glass']")).toBeNull();
  });
});
