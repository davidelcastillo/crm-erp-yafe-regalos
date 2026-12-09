/**
 * Carga de `/sucursales` (T15, R4): la cáscara real —sidebar cacao, header del
 * celular con su resumen y la navegación— está desde el primer frame, y abajo
 * van las formas de las tarjetas que van a llegar. Nunca un relleno vacío.
 */
import { render, screen } from "@testing-library/react";
import Loading from "./loading";

jest.mock("@/actions/auth", () => ({ logout: jest.fn() }));
jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn(), refresh: jest.fn() }),
}));

describe("/sucursales — carga con la cáscara puesta", () => {
  it("la navegación está desde el primer frame, con /sucursales activo", () => {
    render(<Loading />);

    const navSucursales = screen.getByRole("link", { name: "Sucursales" });
    expect(navSucursales).toHaveAttribute("aria-current", "page");
  });

  it("el resumen dice que está cargando, sin inventar recuentos", () => {
    render(<Loading />);

    expect(screen.getAllByText("Cargando…").length).toBeGreaterThan(0);
  });

  it("dibuja las formas de las tarjetas y no la herencia de vidrio", () => {
    const { container } = render(<Loading />);

    // Tres tarjetas: la grilla de la página tiene 1, 2 o 3 columnas.
    expect(container.querySelectorAll("[data-esqueleto-tarjeta]")).toHaveLength(3);
    expect(container.querySelector(".brand-gradient")).toBeNull();
    expect(container.querySelector("[class*='glass']")).toBeNull();
  });
});
