/**
 * `/sucursales` en la cáscara cacao (T15, S13): la página lista las sucursales
 * con la disposición del v2 y no pierde nada de lo que ya hacía —alta, edición,
 * activar/desactivar, borrado y el acceso al stock de cada sucursal—.
 *
 * El bloque «Equipo» del archivo no se implementa (el dueño lo excluyó) y los
 * números de la tarjeta (`dl` de ventas/stock/pedidos) tampoco: esta página no
 * los puede calcular con datos reales.
 */
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import type { Branch } from "@prisma/client";
import SucursalesPage from "./page";

const mockGetBranches = jest.fn();
const mockCreateBranch = jest.fn();
const mockUpdateBranch = jest.fn();
const mockDeleteBranch = jest.fn();
const mockSwalFire = jest.fn();

jest.mock("@/app/actions/branch", () => ({
  getBranches: (...args: unknown[]) => mockGetBranches(...args),
  createBranch: (...args: unknown[]) => mockCreateBranch(...args),
  updateBranch: (...args: unknown[]) => mockUpdateBranch(...args),
  deleteBranch: (...args: unknown[]) => mockDeleteBranch(...args),
  getBranchOptions: jest.fn(),
}));

// La cáscara cierra sesión con la acción y navega con el router.
jest.mock("@/actions/auth", () => ({ logout: jest.fn() }));
jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn(), refresh: jest.fn() }),
}));

jest.mock("sweetalert2", () => ({
  fire: (...args: unknown[]) => mockSwalFire(...args),
}));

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

const deposito = {
  id: 2,
  name: "Depósito",
  address: null,
  phone: null,
  email: null,
  isActive: true,
  isPublic: false,
  code: "DEP",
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

const todas = [principal, deposito, ferias];

beforeEach(() => {
  jest.clearAllMocks();
  mockGetBranches.mockResolvedValue({ success: true, data: todas });
});

describe("/sucursales — cáscara cacao (T15)", () => {
  it("monta la cáscara con /sucursales activo y el resumen real", async () => {
    const { container } = render(await SucursalesPage());

    const navSucursales = screen.getByRole("link", { name: "Sucursales" });
    expect(navSucursales).toHaveAttribute("href", "/sucursales");
    expect(navSucursales).toHaveAttribute("aria-current", "page");

    // Dos activas de tres: el subtítulo cuenta lo que hay, no un número fijo.
    expect(screen.getAllByText("2 sucursales activas").length).toBeGreaterThan(0);

    // Sin la herencia (degradé, vidrio, encabezado de píldora).
    expect(container.querySelector(".brand-gradient")).toBeNull();
    expect(container.querySelector("[class*='glass']")).toBeNull();
  });

  it("lista cada sucursal con sus datos, su estado y el acceso a su stock", async () => {
    render(await SucursalesPage());

    expect(screen.getByRole("heading", { name: "Punto Rosa" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Depósito" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Ferias" })).toBeInTheDocument();

    expect(screen.getByText("Mitre 123, Salta Capital")).toBeInTheDocument();
    expect(screen.getByText("387 555 1111")).toBeInTheDocument();
    expect(screen.getByText("rosa@polkalinas.com")).toBeInTheDocument();

    expect(screen.getByText("Principal")).toBeInTheDocument();
    expect(screen.getByText("Pública")).toBeInTheDocument();
    expect(screen.getByText("Inactiva")).toBeInTheDocument();

    expect(screen.getByLabelText("Ver portal de Punto Rosa")).toHaveAttribute(
      "href",
      "/sucursal/1/inventory"
    );
    expect(screen.getByLabelText("Ver portal de Depósito")).toHaveAttribute(
      "href",
      "/sucursal/2/inventory"
    );

    // La principal no se puede borrar; las demás sí.
    expect(screen.queryByLabelText("Eliminar Punto Rosa")).toBeNull();
    expect(screen.getByLabelText("Eliminar Depósito")).toBeInTheDocument();
  });

  it("el alta sigue funcionando desde la acción del encabezado", async () => {
    mockCreateBranch.mockResolvedValue({ success: true, data: { branch: deposito } });
    mockSwalFire.mockResolvedValue({ isConfirmed: true });

    render(await SucursalesPage());

    fireEvent.click(screen.getByRole("button", { name: /Nueva sucursal/ }));

    fireEvent.change(screen.getByLabelText("Nombre"), {
      target: { value: "Sucursal Centro" },
    });
    fireEvent.change(screen.getByLabelText("Código"), { target: { value: "CEN2" } });
    fireEvent.change(screen.getByLabelText("Dirección"), {
      target: { value: "Belgrano 45" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() =>
      expect(mockCreateBranch).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "Sucursal Centro",
          code: "CEN2",
          address: "Belgrano 45",
          isActive: true,
          isPublic: false,
        })
      )
    );
  });

  it("el alta avisa cuando el código ya existe", async () => {
    mockCreateBranch.mockResolvedValue({ success: false, error: "DUPLICATE_CODE" });

    render(await SucursalesPage());

    fireEvent.click(screen.getByRole("button", { name: /Nueva sucursal/ }));
    fireEvent.change(screen.getByLabelText("Nombre"), {
      target: { value: "Sucursal Centro" },
    });
    fireEvent.change(screen.getByLabelText("Código"), { target: { value: "CEN" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    expect(
      await screen.findByText("Ya existe una sucursal con ese código")
    ).toBeInTheDocument();
  });

  it("la edición conserva los campos y permite desactivar", async () => {
    mockUpdateBranch.mockResolvedValue({ success: true, data: deposito });

    render(await SucursalesPage());

    fireEvent.click(screen.getByLabelText("Editar Depósito"));

    expect(screen.getByLabelText("Nombre")).toHaveValue("Depósito");
    // El código no se edita después del alta (es el del portal).
    expect(screen.queryByLabelText("Código")).toBeNull();

    fireEvent.click(screen.getByLabelText("Sucursal activa"));
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() =>
      expect(mockUpdateBranch).toHaveBeenCalledWith(
        expect.objectContaining({ id: 2, name: "Depósito", isActive: false })
      )
    );
  });

  it("borrar pide confirmación antes de llamar a la acción", async () => {
    mockSwalFire.mockResolvedValue({ isConfirmed: true });
    mockDeleteBranch.mockResolvedValue({ success: true, data: { id: 2 } });

    render(await SucursalesPage());

    fireEvent.click(screen.getByLabelText("Eliminar Depósito"));

    await waitFor(() => expect(mockDeleteBranch).toHaveBeenCalledWith({ id: 2 }));
    await waitFor(() =>
      expect(screen.queryByRole("heading", { name: "Depósito" })).toBeNull()
    );
  });

  it("sin sucursales explica qué hacer", async () => {
    mockGetBranches.mockResolvedValue({ success: true, data: [] });

    render(await SucursalesPage());

    expect(screen.getByText("No hay sucursales registradas")).toBeInTheDocument();
    expect(
      screen.getByText("Crea tu primera sucursal para empezar")
    ).toBeInTheDocument();
  });
});
