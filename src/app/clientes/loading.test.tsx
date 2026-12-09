/**
 * Carga de `/clientes` (R4): la cáscara real —sidebar cacao, header del celular
 * con su resumen y la navegación— está desde el primer frame, y abajo van las
 * formas del buscador y de las tarjetas que van a llegar. Nunca un relleno vacío.
 */
import { render, screen } from "@testing-library/react";
import Loading from "./loading";

jest.mock("@/actions/auth", () => ({ logout: jest.fn() }));
jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn(), refresh: jest.fn() }),
}));

describe("/clientes — carga con la cáscara puesta", () => {
  it("la cáscara dibuja el título desde el primer frame", () => {
    render(<Loading />);

    expect(screen.getAllByRole("heading", { level: 1, name: "Clientes" })[0]).toBeInTheDocument();
  });

  it("el resumen dice que está cargando, sin inventar recuentos", () => {
    render(<Loading />);

    expect(screen.getAllByText("Cargando…").length).toBeGreaterThan(0);
  });

  it("mantiene la ruedita y no trae la herencia de vidrio ni el degradé", () => {
    const { container } = render(<Loading />);

    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.getByText("Cargando clientes...")).toBeInTheDocument();
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(container.querySelector(".brand-gradient")).toBeNull();
    expect(container.querySelector("[class*='glass']")).toBeNull();
  });
});
