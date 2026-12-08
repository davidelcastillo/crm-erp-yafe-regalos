/**
 * @jest-environment jsdom
 */

/**
 * S17 del usuario (L23): en el listado de ventas, las ventas de la caja anterior
 * llevan el fondo **oscurecido** y el rótulo «Caja anterior», y las nuevas
 * (posteriores al cierre) quedan en blanco, resaltadas como «activas».
 */
import { fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { SalesList } from "./SalesList";

type Venta = ComponentProps<typeof SalesList>["sales"][number];

const ventaBase: Venta = {
  id: 1,
  date: "2026-03-04T12:00:00.000Z",
  totalAmount: 100,
  paymentMethod: "EFECTIVO",
  items: [
    {
      id: 10,
      productId: 5,
      price: 100,
      quantity: 1,
      subtotal: 100,
      product: { id: 5, name: "Producto QA" },
    },
  ],
};

/** La card es el bloque con forma de tarjeta que contiene el título de la venta;
 *  puede estar envuelta por `Reveal`, así que se busca desde el título hacia arriba. */
const cardDe = () => screen.getByRole("heading", { level: 3 }).closest("div.rounded-2xl") as HTMLElement;

describe("SalesList: marca de la caja anterior (S17)", () => {
  it("muestra el rótulo y el fondo oscurecido en una venta de la caja anterior", () => {
    render(<SalesList sales={[{ ...ventaBase, previousCash: true }]} />);

    expect(screen.getByText("Caja anterior")).toBeInTheDocument();
    expect(cardDe().className).toContain("bg-surface-strong");
  });

  it("no muestra el rótulo y deja el fondo claro en una venta sin caja anterior", () => {
    render(<SalesList sales={[ventaBase]} />);

    expect(screen.queryByText("Caja anterior")).not.toBeInTheDocument();
    // Superficie normal (token `bg-surface`), no la oscurecida de la caja anterior.
    expect(cardDe().className).toContain("bg-surface");
    expect(cardDe().className).not.toContain("bg-surface-strong");
  });
});

describe("SalesList: divisor por día (S7)", () => {
  const resumenDe = (cantidad: number) =>
    screen.getByText((_texto, elemento) => {
      if (elemento?.tagName !== "P") return false;
      const palabra = cantidad === 1 ? "venta" : "ventas";
      return (elemento.textContent ?? "").startsWith(`${cantidad} ${palabra} ·`);
    });

  it("agrupa las ventas por día y suma el total de cada día", () => {
    render(
      <SalesList
        sales={[
          { ...ventaBase, id: 1, date: "2026-12-04T13:52:00.000Z", totalAmount: 17500 },
          { ...ventaBase, id: 2, date: "2026-12-04T18:10:00.000Z", totalAmount: 5000 },
          { ...ventaBase, id: 3, date: "2026-12-03T14:00:00.000Z", totalAmount: 900 },
        ]}
      />
    );

    const dias = screen
      .getAllByRole("heading", { level: 2 })
      .map((titulo) => titulo.textContent);
    expect(dias).toEqual(["Viernes 4 de diciembre", "Jueves 3 de diciembre"]);
    expect(resumenDe(2)).toHaveTextContent("22500.00");
    expect(resumenDe(1)).toHaveTextContent("900.00");
  });

  it("abre el detalle sobre crema, no sobre el blanco de la tarjeta", () => {
    render(<SalesList sales={[ventaBase]} />);

    expect(screen.queryByRole("region", { name: "Detalle de la venta" })).toBeNull();
    fireEvent.click(screen.getByText("Toca para ver detalles"));

    const detalle = screen.getByRole("region", { name: "Detalle de la venta" });
    expect(detalle.className).toContain("bg-background");
  });
});
