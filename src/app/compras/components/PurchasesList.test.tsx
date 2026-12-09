/**
 * S21: la lista de compras se agrupa por día local, con el mismo divisor de
 * /ventas —«Jueves 4 de diciembre» en serif itálica y, a la derecha, el recuento
 * y el total de ese día—. El total es la suma de lo que se ve.
 */
import { render, screen } from "@testing-library/react";
import { PurchasesList } from "./PurchasesList";

const item = (id: number, nombre: string, precio: number) => ({
  id,
  productId: id,
  price: precio,
  quantity: 1,
  subtotal: precio,
  product: { id, name: nombre },
});

const compra = (id: number, fecha: string, total: number) => ({
  id,
  date: fecha,
  totalAmount: total,
  branch: { id: 1, name: "Principal" },
  items: [item(id, `Producto ${id}`, total)],
});

// Horas locales: 2026-04-16 a las 10 y a las 22 siguen siendo el mismo día.
const manana = new Date(2026, 3, 16, 10, 0).toISOString();
const noche = new Date(2026, 3, 16, 22, 0).toISOString();
const diaAnterior = new Date(2026, 3, 15, 9, 0).toISOString();

describe("PurchasesList: agrupación por día (S21)", () => {
  it("junta las compras del mismo día, separa la de otro día y suma el total de cada uno", () => {
    render(
      <PurchasesList
        purchases={[
          compra(1, manana, 500),
          compra(2, noche, 200),
          compra(3, diaAnterior, 300),
        ]}
      />
    );

    const dias = screen
      .getAllByRole("heading", { level: 2 })
      .map((titulo) => titulo.textContent);
    expect(dias).toEqual(["Jueves 16 de abril", "Miércoles 15 de abril"]);

    // El recuento y el total son los del día, no los de la lista entera.
    const [hoy, ayer] = screen.getAllByRole("region");
    expect(hoy).toHaveTextContent("2 compras · $ 700");
    expect(ayer).toHaveTextContent("1 compra · $ 300");
  });
});
