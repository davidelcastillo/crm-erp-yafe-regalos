/**
 * Detalle de sucursal en la cáscara cacao (R1-R4): la ruta hereda el estilo y la
 * disposición del kit que ya tiene `/sucursales`, y no pierde nada de lo que
 * hacía —datos, edición, portal público, estado y borrado—.
 *
 * La ruta no inventa un detalle: hoy reusa el mismo `BranchManager` que la
 * lista (edición en línea de cualquier sucursal), así que el contenido es el
 * mismo y solo cambia la cáscara.
 */
import { render, screen } from "@testing-library/react";
import type { Branch } from "@prisma/client";
import BranchDetailPage from "./page";

const mockGetBranches = jest.fn();
const mockRedirect = jest.fn();

jest.mock("@/app/actions/branch", () => ({
  getBranches: (...args: unknown[]) => mockGetBranches(...args),
  createBranch: jest.fn(),
  updateBranch: jest.fn(),
  deleteBranch: jest.fn(),
  getBranchOptions: jest.fn(),
}));

jest.mock("@/actions/auth", () => ({ logout: jest.fn() }));
jest.mock("next/navigation", () => ({
  redirect: (...args: unknown[]) => mockRedirect(...args),
  useRouter: () => ({ push: jest.fn(), refresh: jest.fn() }),
}));
jest.mock("sweetalert2", () => ({ fire: jest.fn() }));

const principal = {
  id: 1,
  name: "Punto Rosa",
  address: "Mitre 123, Salta Capital",
  phone: "387 555 1111",
  email: "rosa@polkalinas.com",
  isActive: true,
  isPublic: true,
  code: "CEN",
} as unknown as Branch;

const ferias = {
  id: 3,
  name: "Ferias",
  address: null,
  phone: null,
  email: null,
  isActive: false,
  isPublic: false,
  code: "FER",
} as unknown as Branch;

beforeEach(() => {
  jest.clearAllMocks();
  mockGetBranches.mockResolvedValue({ success: true, data: [principal, ferias] });
});

describe("/sucursales/[id] — cáscara cacao", () => {
  it("monta la cáscara con /sucursales activo y el resumen real, sin la herencia", async () => {
    const { container } = render(await BranchDetailPage({ params: Promise.resolve({ id: "1" }) }));

    expect(screen.getByRole("link", { name: "Sucursales" })).toHaveAttribute(
      "aria-current",
      "page"
    );

    // Una activa de dos: el subtítulo cuenta lo que hay, no un número fijo.
    expect(screen.getAllByText("1 sucursal activa").length).toBeGreaterThan(0);

    // Fuera el degradé, el vidrio y el encabezado de píldora (R2).
    expect(container.querySelector(".brand-gradient")).toBeNull();
    expect(container.querySelector("[class*='glass']")).toBeNull();
  });

  it("conserva los datos, el estado y las acciones de cada sucursal", async () => {
    render(await BranchDetailPage({ params: Promise.resolve({ id: "1" }) }));

    expect(screen.getByRole("heading", { name: "Punto Rosa" })).toBeInTheDocument();
    expect(screen.getByText("Mitre 123, Salta Capital")).toBeInTheDocument();
    expect(screen.getByText("Principal")).toBeInTheDocument();
    expect(screen.getByText("Pública")).toBeInTheDocument();
    expect(screen.getByText("Inactiva")).toBeInTheDocument();

    expect(screen.getByLabelText("Ver portal de Punto Rosa")).toHaveAttribute(
      "href",
      "/sucursal/1/inventory"
    );
    expect(screen.getByLabelText("Editar Ferias")).toBeInTheDocument();
    expect(screen.getByLabelText("Eliminar Ferias")).toBeInTheDocument();
  });

  it("un id que no es número vuelve a la lista", async () => {
    // `redirect` corta el render lanzando, como en Next.
    mockRedirect.mockImplementation(() => {
      throw new Error("NEXT_REDIRECT");
    });

    await expect(
      BranchDetailPage({ params: Promise.resolve({ id: "abc" }) })
    ).rejects.toThrow("NEXT_REDIRECT");
    expect(mockRedirect).toHaveBeenCalledWith("/sucursales");
    expect(mockGetBranches).not.toHaveBeenCalled();
  });
});
