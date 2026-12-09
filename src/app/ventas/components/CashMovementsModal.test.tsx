/**
 * @jest-environment jsdom
 */

/**
 * Plata de caja en `/ventas` (S14 del usuario): pide la sucursal primero, muestra
 * el libro de esa sucursal con sus totales y registra ingresos y egresos con
 * **fecha propia** (S18) y el actor de la sesión. Un monto no positivo no se manda.
 */
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { CashMovementsModal } from "./CashMovementsModal";

jest.mock("sweetalert2", () => ({
  fire: jest.fn().mockResolvedValue({ isConfirmed: true }),
}));

jest.mock("@/app/actions/cash", () => ({
  getCashMovements: jest.fn(),
  registerCashMovement: jest.fn(),
}));

jest.mock("@/actions/auth", () => ({ getUser: jest.fn() }));

import { getCashMovements, registerCashMovement } from "@/app/actions/cash";
import { getUser } from "@/actions/auth";

const mockListar = getCashMovements as jest.MockedFunction<typeof getCashMovements>;
const mockRegistrar = registerCashMovement as jest.MockedFunction<
  typeof registerCashMovement
>;
const mockGetUser = getUser as jest.MockedFunction<typeof getUser>;

const branches = [
  { id: 1, name: "Principal" },
  { id: 2, name: "Centro" },
];

const libro = {
  items: [
    {
      id: 9,
      type: "INGRESO" as const,
      method: "EFECTIVO",
      amount: 100,
      date: "2026-03-04T00:00:00.000Z",
      description: "Conteo de caja",
    },
  ],
  totals: { ingresos: 100, egresos: 40, balance: 60 },
};

const onConfirm = jest.fn();

const renderModal = () =>
  render(
    <CashMovementsModal
      open
      branches={branches}
      onClose={jest.fn()}
      onConfirm={onConfirm}
    />
  );

const elegirSucursal = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Principal" }));
  await waitFor(() => expect(screen.getByText("Conteo de caja")).toBeInTheDocument());
};

beforeEach(() => {
  jest.clearAllMocks();
  mockListar.mockResolvedValue({ success: true, data: libro } as never);
  mockRegistrar.mockResolvedValue({ success: true, data: { id: 10 } } as never);
  mockGetUser.mockResolvedValue({ email: "admin@feriaconexx.com" });
});

describe("CashMovementsModal", () => {
  it("no deja registrar plata sin elegir la sucursal", () => {
    renderModal();

    expect(screen.getByText(/Elegí la sucursal/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Monto")).not.toBeInTheDocument();
    expect(mockListar).not.toHaveBeenCalled();
  });

  it("muestra el libro y los totales de la sucursal elegida", async () => {
    renderModal();
    await elegirSucursal();

    expect(mockListar).toHaveBeenCalledWith({ branchId: 1 });
    expect(screen.getByText("$ 100")).toBeInTheDocument();
    expect(screen.getByText("$ 40")).toBeInTheDocument();
    expect(screen.getByText("$ 60")).toBeInTheDocument();
  });

  it("rotula el medio mixto del libro y no lo ofrece en el formulario", async () => {
    // `MIXTO` ya es un medio del libro y del corte, pero el formulario todavía no
    // lo ofrece: no tiene que mostrarse como si fuera una transferencia.
    mockListar.mockResolvedValue({
      success: true,
      data: {
        items: [{ ...libro.items[0], id: 11, method: "MIXTO", amount: 50 }],
        totals: libro.totals,
      },
    } as never);

    renderModal();
    await elegirSucursal();

    expect(screen.getByText(/Mixto/)).toBeInTheDocument();

    const medio = screen.getByLabelText("Medio") as HTMLSelectElement;
    expect(Array.from(medio.options).map((opcion) => opcion.value)).toEqual([
      "EFECTIVO",
      "TRANSFERENCIA",
    ]);
  });

  it("registra el ingreso con la fecha propia, el detalle y el actor", async () => {
    renderModal();
    await elegirSucursal();

    fireEvent.change(screen.getByLabelText("Monto"), { target: { value: "250" } });
    fireEvent.change(screen.getByLabelText("Fecha"), { target: { value: "2026-03-04" } });
    fireEvent.change(screen.getByLabelText(/Detalle/), {
      target: { value: "Reposición de cambio" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Registrar ingreso" }));

    await waitFor(() =>
      expect(mockRegistrar).toHaveBeenCalledWith({
        branchId: 1,
        type: "INGRESO",
        method: "EFECTIVO",
        amount: 250,
        date: "2026-03-04",
        description: "Reposición de cambio",
        performedBy: "admin@feriaconexx.com",
      })
    );
    // El libro se vuelve a leer para mostrar el movimiento nuevo.
    await waitFor(() => expect(mockListar).toHaveBeenCalledTimes(2));
    expect(onConfirm).toHaveBeenCalled();
  });

  it("registra un egreso por transferencia y no manda un monto inválido", async () => {
    renderModal();
    await elegirSucursal();

    fireEvent.click(screen.getByRole("button", { name: "Egreso" }));
    fireEvent.change(screen.getByLabelText("Medio"), { target: { value: "TRANSFERENCIA" } });
    fireEvent.change(screen.getByLabelText("Monto"), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar egreso" }));

    expect(await screen.findByText("El monto debe ser mayor a 0")).toBeInTheDocument();
    expect(mockRegistrar).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Monto"), { target: { value: "75" } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar egreso" }));

    await waitFor(() =>
      expect(mockRegistrar).toHaveBeenCalledWith(
        expect.objectContaining({ type: "EGRESO", method: "TRANSFERENCIA", amount: 75 })
      )
    );
  });

  it("no cierra al tocar el fondo del modal", () => {
    // S2: el click afuera no cierra los modales con datos, para no perder lo cargado.
    const onClose = jest.fn();
    render(
      <CashMovementsModal open branches={branches} onClose={onClose} onConfirm={jest.fn()} />
    );

    fireEvent.click(screen.getByRole("dialog"));

    expect(onClose).not.toHaveBeenCalled();
  });
});

// Sistema de botones (`globals.css`): el control segmentado marca la opción
// elegida con `btn-active` y la otra va `btn-ghost` (blanco con borde, porque el control vive
// dentro de un panel gris); el ✕ es el ícono cuadrado.
describe("CashMovementsModal — variantes del sistema de botones", () => {
  it("la opción elegida de «¿Entra o sale plata?» va btn-active y la otra btn-ghost", async () => {
    renderModal();
    await elegirSucursal();

    const ingreso = screen.getByRole("button", { name: "Ingreso" });
    const egreso = screen.getByRole("button", { name: "Egreso" });

    expect(ingreso).toHaveClass("btn", "btn-active");
    expect(egreso).toHaveClass("btn", "btn-ghost");

    fireEvent.click(egreso);

    expect(egreso).toHaveClass("btn", "btn-active");
    expect(ingreso).toHaveClass("btn", "btn-ghost");
  });

  it("«Registrar ingreso» es el primario y el ✕ el ícono redondo", async () => {
    renderModal();

    expect(screen.getByRole("button", { name: "Cerrar" })).toHaveClass(
      "btn",
      "btn-icon",
      "btn-round"
    );

    await elegirSucursal();

    expect(screen.getByRole("button", { name: "Registrar ingreso" })).toHaveClass(
      "btn",
      "btn-primary"
    );
  });
});

// Layout: en celular el modal queda apilado en una columna; recién desde `md` el
// panel crece y el registro y el libro de la sucursal van en dos columnas
// (`DESIGN.md`, «Modales en escritorio»).
describe("CashMovementsModal — layout de escritorio", () => {
  it("deja una sola columna en celular y abre dos columnas desde `md`", async () => {
    const { container } = renderModal();

    const panel = container.querySelector('[class*="md:max-w-3xl"]');
    expect(panel).not.toBeNull();
    expect(panel).toHaveClass("max-w-xl", "max-h-[90vh]", "md:max-h-[85vh]");

    await elegirSucursal();

    const columnas = screen
      .getByRole("button", { name: "Registrar ingreso" })
      .closest("form")?.parentElement;
    expect(columnas).not.toBeUndefined();
    // Celular: sigue apilado, sin grid.
    expect(columnas?.className).not.toMatch(/(^|\s)grid(\s|$)/);
    expect(columnas).toHaveClass("md:grid", "md:grid-cols-2", "md:gap-5", "md:items-start");
  });

  it("el registro y el libro van cada uno en su panel, sin `glass`", async () => {
    const { container } = renderModal();
    await elegirSucursal();

    const registro = screen
      .getByRole("button", { name: "Registrar ingreso" })
      .closest("form");
    expect(registro).toHaveClass("rounded-2xl", "border-hairline", "bg-surface-strong", "p-4");

    const libro = screen.getByText(/Últimos movimientos de Principal/).closest("section");
    expect(libro).toHaveClass(
      "rounded-2xl",
      "border-hairline",
      "bg-surface-strong",
      "p-4",
      "md:mt-0"
    );

    // El vidrio necesita el degradé detrás: sobre el modal blanco no se distingue.
    expect(container.querySelector(".glass")).toBeNull();
  });

  it("«Registrar ingreso» no se estira a lo ancho del panel desde `md`", async () => {
    renderModal();
    await elegirSucursal();

    expect(screen.getByRole("button", { name: "Registrar ingreso" })).toHaveClass(
      "w-full",
      "md:w-auto"
    );
  });

  // S8: velo suave de 2 px y el saldo del libro en el amarillo del sistema.
  it("el fondo es el velo suave y el saldo va en el amarillo del kit", async () => {
    renderModal();
    await elegirSucursal();

    expect(screen.getByRole("dialog")).toHaveClass("backdrop-blur-[2px]");
    expect(screen.getByRole("dialog")).not.toHaveClass("backdrop-blur-md");

    const saldo = screen.getByText("Saldo").closest(".bg-warning-surface");
    expect(saldo).not.toBeNull();
    expect(saldo).toHaveClass("bg-warning-surface");
    expect(screen.getByText("$ 60")).toHaveClass("text-warning");
  });

  it("con la sucursal fijada desde el paso previo no vuelve a pedirla", async () => {
    render(
      <CashMovementsModal
        open
        branches={branches}
        onClose={jest.fn()}
        onConfirm={onConfirm}
        fixedBranchId={2}
      />
    );

    // M2: la página ya eligió «Centro» en su selector; la caja abre fija ahí y
    // no se muestra el selector de sucursales otra vez.
    expect(await screen.findByText("Conteo de caja")).toBeInTheDocument();
    expect(mockListar).toHaveBeenCalledWith({ branchId: 2 });
    expect(screen.queryByRole("group", { name: "Sucursal" })).not.toBeInTheDocument();
    expect(screen.getByText(/Caja de Centro/)).toBeInTheDocument();
    expect(screen.getByLabelText("Monto")).toBeInTheDocument();
  });
});
