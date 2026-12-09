/**
 * @jest-environment jsdom
 *
 * Control de stock por sucursal (S9): cada diferencia se decide por producto y
 * por defecto queda **pendiente** —el stock del sistema no cambia—; «aceptar»
 * ajusta a lo contado al cerrar. El cierre con ajustes pide el motivo (S10).
 *
 * El selector de sucursal se reemplaza por un botón: `BranchFilterDropdown`
 * tiene su propio comportamiento y acá interesa qué hace la pantalla cuando la
 * sucursal llega.
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import ControlStockPage from "./page";

jest.mock("@/app/actions/stockControl", () => ({
  startStockControl: jest.fn(),
  getStockControl: jest.fn(),
  saveStockControlCounts: jest.fn(),
  closeStockControl: jest.fn(),
  getClosedStockControls: jest.fn(),
}));

jest.mock("@/components/ui/BranchPicker", () => ({
  BranchPicker: ({
    branches,
    onChange,
  }: {
    branches: Array<{ id: number; name: string }>;
    onChange: (id: number) => void;
  }) => (
    <div>
      {branches.map((branch) => (
        <button key={branch.id} type="button" onClick={() => onChange(branch.id)}>
          {branch.name}
        </button>
      ))}
    </div>
  ),
}));

jest.mock("@/app/actions/branch", () => ({
  // Dos sucursales: la lista de controles anteriores las muestra a las dos (S14).
  getBranchOptions: jest.fn(async () => ({
    success: true,
    data: [
      { id: 1, name: "Centro" },
      { id: 2, name: "Depósito" },
    ],
  })),
}));

jest.mock("@/lib/utils/stock-control-pdf", () => ({
  generateStockControlPdf: jest.fn(async () => new Uint8Array([1, 2])),
}));

import {
  closeStockControl,
  getClosedStockControls,
  getStockControl,
  saveStockControlCounts,
  startStockControl,
} from "@/app/actions/stockControl";

const mockAnteriores = getClosedStockControls as jest.MockedFunction<typeof getClosedStockControls>;
const mockIniciar = startStockControl as jest.MockedFunction<typeof startStockControl>;
const mockDetalle = getStockControl as jest.MockedFunction<typeof getStockControl>;
const mockGuardar = saveStockControlCounts as jest.MockedFunction<typeof saveStockControlCounts>;
const mockCerrar = closeStockControl as jest.MockedFunction<typeof closeStockControl>;

const items = [
  { productId: 10, code: "P1", name: "Aguja", price: 100, systemStock: 5, countedStock: 5, decision: "PENDING" as const },
  { productId: 11, code: "P2", name: "Hilo", price: 50, systemStock: 8, countedStock: 8, decision: "PENDING" as const },
];

const control = {
  id: 9,
  branchId: 1,
  branchName: "Centro",
  branchCode: "CE",
  status: "DRAFT" as const,
  startedAt: "2026-01-10T12:00:00.000Z",
  closedAt: null,
  reason: null,
  items,
};

// jsdom no implementa las URLs de objeto: alcanza con que no explote la descarga.
beforeAll(() => {
  Object.defineProperty(URL, "createObjectURL", { writable: true, value: jest.fn(() => "blob:x") });
  Object.defineProperty(URL, "revokeObjectURL", { writable: true, value: jest.fn() });
});

beforeEach(() => {
  jest.clearAllMocks();
  // El orden elegido se recuerda en el navegador: cada caso arranca limpio.
  window.localStorage.clear();
  mockAnteriores.mockResolvedValue({
    success: true,
    data: [
      { id: 4, branchId: 1, branchName: "Centro", closedAt: "2026-01-11T12:00:00.000Z", closedBy: "qa" },
    ],
  } as never);
  mockIniciar.mockResolvedValue({ success: true, data: { controlId: 9, branchId: 1, status: "DRAFT", startedAt: "2026-01-10T12:00:00.000Z", reused: false } } as never);
  mockDetalle.mockResolvedValue({ success: true, data: control } as never);
  mockGuardar.mockResolvedValue({ success: true, data: { saved: 2 } } as never);
});

describe("Control de stock: skeleton del selector (S1)", () => {
  it("mientras cargan las sucursales muestra la forma de la lista y la reemplaza al llegar", async () => {
    const { container } = render(<ControlStockPage />);

    // Primera pintura: la lista de sucursales todavía viaja. Antes se veía el
    // vacío falso «No hay sucursales activas» hasta que llegaba la respuesta.
    expect(container.querySelectorAll(".animate-pulse").length).toBeGreaterThanOrEqual(4);

    expect(await screen.findByRole("button", { name: "Centro" })).toBeInTheDocument();
    expect(container.querySelectorAll(".animate-pulse")).toHaveLength(0);
  });
});

const abrirControl = async () => {
  render(<ControlStockPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Centro" }));
  await screen.findByText("Último control cerrado: 11/01/2026.");
  fireEvent.click(screen.getByRole("button", { name: "Iniciar control" }));
  await screen.findByText("Centro · control #9");
};

const fila = (code: string) => screen.getByText(new RegExp(`^${code} ·`)).closest("li") as HTMLElement;

describe("Control de stock por sucursal", () => {
  it("sin sucursal pide elegir una y no abre ningún control", async () => {
    render(<ControlStockPage />);

    // La página del kit abre con el paso 1 a la vista: elegir la sucursal. Antes
    // el rótulo era «Paso 1 de 2 · Elegí la sucursal», del encabezado viejo.
    expect(screen.getByRole("heading", { name: "Elegí la sucursal" })).toBeInTheDocument();
    // La sucursal se elige en la lista del paso 1, no en un desplegable del encabezado.
    expect(await screen.findByRole("button", { name: "Centro" })).toBeInTheDocument();
    expect(
      screen.getByText(/Elegí una sucursal para contar su mercadería/)
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Iniciar control" })).not.toBeInTheDocument();
    expect(mockIniciar).not.toHaveBeenCalled();
    // La lista de la página se ve desde el primer momento, con o sin sucursal.
    expect(screen.getByRole("heading", { name: "Controles anteriores" })).toBeInTheDocument();
  });

  it("muestra el último control cerrado y abre el borrador de esa sucursal", async () => {
    await abrirControl();

    expect(mockIniciar).toHaveBeenCalledWith({ branchId: 1 });
    expect(mockDetalle).toHaveBeenCalledWith({ controlId: 9 });
    expect(screen.getByText("P1 · Aguja")).toBeInTheDocument();
    expect(within(fila("P1")).getByText("Sistema: 5")).toBeInTheDocument();
    expect(screen.getByText(/2 productos · 0 con diferencia/)).toBeInTheDocument();
  });

  it("marca la diferencia en vivo y la deja pendiente por defecto", async () => {
    await abrirControl();

    fireEvent.change(screen.getByLabelText("Cantidad contada de Aguja"), { target: { value: "3" } });

    expect(within(fila("P1")).getByText("Faltan 2")).toBeInTheDocument();
    expect(within(fila("P1")).getByRole("button", { name: "Pendiente" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByText(/1 con diferencia · 0 a ajustar · 1 pendientes/)).toBeInTheDocument();
  });

  it("el atajo acepta las diferencias y el cierre guarda y manda el motivo", async () => {
    mockCerrar.mockResolvedValue({
      success: true,
      data: {
        receipt: {
          controlId: 9,
          branchId: 1,
          branchName: "Centro",
          branchCode: "CE",
          closedAt: "2026-01-12T12:00:00.000Z",
          reason: "cierre quincenal",
          adjustedCount: 2,
          pendingCount: 0,
          items: [],
        },
      },
    } as never);

    await abrirControl();

    fireEvent.change(screen.getByLabelText("Cantidad contada de Aguja"), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText("Cantidad contada de Hilo"), { target: { value: "10" } });
    expect(within(fila("P2")).getByText("Sobran 2")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Aceptar diferencias" }));
    expect(within(fila("P1")).getByRole("button", { name: "Aceptar ajuste" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(within(fila("P2")).getByRole("button", { name: "Aceptar ajuste" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );

    fireEvent.change(screen.getByLabelText(/Motivo del ajuste/), {
      target: { value: "  cierre quincenal  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Cerrar control" }));

    await waitFor(() =>
      expect(mockGuardar).toHaveBeenCalledWith({
        controlId: 9,
        // El cierre guarda el conteo con su motivo antes de cerrar.
        reason: "cierre quincenal",
        items: [
          { productId: 10, countedStock: 3, decision: "ACCEPTED" },
          { productId: 11, countedStock: 10, decision: "ACCEPTED" },
        ],
      })
    );
    expect(mockCerrar).toHaveBeenCalledWith({ controlId: 9, reason: "cierre quincenal" });
    expect(
      await screen.findByText("Control cerrado: 2 ajustados · 0 pendientes.")
    ).toBeInTheDocument();
  });

  it("si el cierre rechaza el motivo, muestra el error y no da el control por cerrado", async () => {
    mockCerrar.mockResolvedValue({
      success: false,
      error: "El motivo del ajuste es obligatorio",
    } as never);

    await abrirControl();
    fireEvent.change(screen.getByLabelText("Cantidad contada de Aguja"), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: "Aceptar ajuste" }));
    fireEvent.click(screen.getByRole("button", { name: "Cerrar control" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "El motivo del ajuste es obligatorio"
    );
    expect(screen.queryByText(/Control cerrado:/)).not.toBeInTheDocument();
  });

  it("la decisión por producto gana sobre el atajo y no se aplica sola", async () => {
    await abrirControl();

    fireEvent.change(screen.getByLabelText("Cantidad contada de Aguja"), { target: { value: "4" } });
    fireEvent.change(screen.getByLabelText("Cantidad contada de Hilo"), { target: { value: "9" } });
    fireEvent.click(screen.getByRole("button", { name: "Aceptar diferencias" }));
    // Volver una fila a pendiente: el atajo no es irreversible.
    fireEvent.click(within(fila("P2")).getByRole("button", { name: "Pendiente" }));

    fireEvent.click(screen.getByRole("button", { name: "Guardar borrador" }));

    await waitFor(() =>
      expect(mockGuardar).toHaveBeenCalledWith({
        controlId: 9,
        items: [
          { productId: 10, countedStock: 4, decision: "ACCEPTED" },
          { productId: 11, countedStock: 9, decision: "PENDING" },
        ],
      })
    );
    expect(mockCerrar).not.toHaveBeenCalled();
  });

  it("el motivo del ajuste se guarda con el borrador (S10)", async () => {
    await abrirControl();

    fireEvent.change(screen.getByLabelText(/Motivo del ajuste/), {
      target: { value: "  cierre quincenal  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar borrador" }));

    await waitFor(() =>
      expect(mockGuardar).toHaveBeenCalledWith(
        expect.objectContaining({ controlId: 9, reason: "cierre quincenal" })
      )
    );
  });

  it("al retomar un borrador el motivo guardado vuelve al campo", async () => {
    mockDetalle.mockResolvedValue({
      success: true,
      data: { ...control, reason: "cierre quincenal" },
    } as never);

    await abrirControl();

    expect(screen.getByLabelText(/Motivo del ajuste/)).toHaveValue("cierre quincenal");
  });

  it("ordena el conteo por código y cambia a última modificación", async () => {
    mockDetalle.mockResolvedValue({
      success: true,
      data: {
        ...control,
        items: [
          {
            productId: 10,
            code: "AAA001",
            name: "Viejo",
            price: 100,
            systemStock: 5,
            countedStock: 5,
            decision: "PENDING" as const,
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
          {
            productId: 11,
            code: "ZZZ999",
            name: "Nuevo",
            price: 50,
            systemStock: 8,
            countedStock: 8,
            decision: "PENDING" as const,
            updatedAt: "2026-05-01T00:00:00.000Z",
          },
        ],
      },
    } as never);

    await abrirControl();

    const codigos = () =>
      screen
        .getAllByText(/^[A-Z]{3}\d{3} ·/)
        .map((nodo) => nodo.textContent?.split(" ·")[0]);

    expect(codigos()).toEqual(["AAA001", "ZZZ999"]);
    expect(screen.getByRole("group", { name: "Ordenar por" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Última modificación" }));

    expect(codigos()).toEqual(["ZZZ999", "AAA001"]);
  });
});

describe("Control de stock: controles anteriores (S14)", () => {
  it("lista todos los controles cerrados, de todas las sucursales y del más nuevo al más viejo", async () => {
    // El dueño pidió «los controles anteriores»: una sucursal puede tener más de
    // uno y la lista los muestra a todos, no solo al último.
    mockAnteriores.mockResolvedValue({
      success: true,
      data: [
        { id: 7, branchId: 2, branchName: "Depósito", closedAt: "2026-02-20T12:00:00.000Z", closedBy: "duenia" },
        { id: 4, branchId: 1, branchName: "Centro", closedAt: "2026-01-11T12:00:00.000Z", closedBy: "qa" },
        { id: 2, branchId: 1, branchName: "Centro", closedAt: "2025-12-01T12:00:00.000Z", closedBy: "qa" },
      ],
    } as never);

    render(<ControlStockPage />);

    const fechas = await screen.findAllByText(/^\d{2}\/\d{2}\/\d{4}$/);
    expect(fechas.map((nodo) => nodo.textContent)).toEqual([
      "20/02/2026",
      "11/01/2026",
      "01/12/2025",
    ]);
    expect(screen.getByText("Depósito · duenia")).toBeInTheDocument();
    expect(screen.getAllByText("Centro · qa")).toHaveLength(2);
    expect(screen.getAllByText("Cerrado")).toHaveLength(3);
    // El resumen de la cáscara son los datos de la lista (R6).
    expect((await screen.findAllByText("3 controles anteriores")).length).toBeGreaterThan(0);
    // Una sola lectura del historial para todas las sucursales.
    expect(mockAnteriores).toHaveBeenCalledWith({});
    expect(mockAnteriores).toHaveBeenCalledTimes(1);
  });

  it("sin cierres dice que todavía no hay controles anteriores", async () => {
    mockAnteriores.mockResolvedValue({ success: true, data: [] } as never);

    render(<ControlStockPage />);

    expect(await screen.findByText("Todavía no hay controles cerrados.")).toBeInTheDocument();
    expect((await screen.findAllByText("0 controles anteriores")).length).toBeGreaterThan(0);
  });

  it("abre el control de la sucursal elegida, no el de la primera de la lista", async () => {
    render(<ControlStockPage />);

    // El paso 1 sigue siendo elegir la sucursal: el inicio aparece después.
    fireEvent.click(await screen.findByRole("button", { name: "Depósito" }));
    fireEvent.click(await screen.findByRole("button", { name: "Iniciar control" }));

    await waitFor(() => expect(mockIniciar).toHaveBeenCalledWith({ branchId: 2 }));
  });
});

describe("Control de stock: salida de cada vista (S22)", () => {
  it("el listado ya no repite el regreso al inventario que vive en la cáscara", async () => {
    render(<ControlStockPage />);
    await screen.findByRole("button", { name: "Centro" });

    // La navegación de la sección está en el sidebar y en el menú ☰: el botón de
    // abajo del encabezado duplicaba el destino y el dueño pidió sacarlo (S22).
    expect(screen.queryByRole("link", { name: /Volver al inventario/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Volver al inventario/ })).not.toBeInTheDocument();
  });

  it("el conteo vuelve al listado de controles y no al inventario", async () => {
    await abrirControl();

    expect(screen.queryByRole("link", { name: /Volver al inventario/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Volver a los controles" }));

    // El paso anterior real del conteo es el listado, no la página del inventario.
    expect(screen.getByRole("heading", { name: "Controles anteriores" })).toBeInTheDocument();
    expect(screen.queryByText("Centro · control #9")).not.toBeInTheDocument();
  });

  it("no duplica la salida cuando el control ya se cerró", async () => {
    mockCerrar.mockResolvedValue({
      success: true,
      data: {
        receipt: {
          controlId: 9,
          branchId: 1,
          branchName: "Centro",
          branchCode: "CE",
          closedAt: "2026-01-12T12:00:00.000Z",
          reason: null,
          adjustedCount: 0,
          pendingCount: 0,
          items: [],
        },
      },
    } as never);

    await abrirControl();
    fireEvent.click(screen.getByRole("button", { name: "Cerrar control" }));
    await screen.findByText(/Control cerrado:/);

    // Una sola salida a la vista, aunque el panel de cierre ya no tenga la suya.
    expect(screen.getAllByRole("button", { name: /Volver/ })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Volver a los controles" })).toBeInTheDocument();
  });
});

describe("Control de stock: recap de ajustes antes de cerrar", () => {
  const recap = () => screen.queryByRole("list", { name: "Ajustes a aplicar" });

  it("muestra solo la diferencia aceptada con su cantidad y su delta", async () => {
    await abrirControl();

    fireEvent.change(screen.getByLabelText("Cantidad contada de Aguja"), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText("Cantidad contada de Hilo"), { target: { value: "10" } });
    fireEvent.click(within(fila("P1")).getByRole("button", { name: "Aceptar ajuste" }));

    // El cierre aplica lo aceptado: el repaso lo dice antes de cerrar.
    const lista = recap();
    expect(lista).not.toBeNull();
    const filas = within(lista as HTMLElement).getAllByRole("listitem");
    expect(filas).toHaveLength(1);
    expect(within(filas[0]).getByText("Aguja")).toBeInTheDocument();
    expect(within(filas[0]).getByText("×3")).toBeInTheDocument();
    expect(within(filas[0]).getByText("-2")).toBeInTheDocument();
    // Hilo sigue pendiente: no se va a ajustar.
    expect(within(lista as HTMLElement).queryByText("Hilo")).not.toBeInTheDocument();
  });

  it("el atajo deja en el recap todas las diferencias, con los dos signos", async () => {
    await abrirControl();

    fireEvent.change(screen.getByLabelText("Cantidad contada de Aguja"), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText("Cantidad contada de Hilo"), { target: { value: "10" } });
    fireEvent.click(screen.getByRole("button", { name: "Aceptar diferencias" }));

    const lista = recap() as HTMLElement;
    const filas = within(lista).getAllByRole("listitem");
    expect(filas).toHaveLength(2);
    // Faltante y sobrante se leen con su signo contra el teórico.
    expect(within(filas[0]).getByText("-2")).toBeInTheDocument();
    expect(within(filas[1]).getByText("+2")).toBeInTheDocument();
    // El repaso es de lectura: no se decide desde acá.
    expect(within(lista).queryByRole("button")).not.toBeInTheDocument();
  });

  it("sin diferencias aceptadas no hay recap", async () => {
    await abrirControl();

    // Sin diferencias cargadas el panel queda como estaba.
    expect(recap()).toBeNull();

    // Una diferencia pendiente tampoco se lista: todavía no se va a ajustar.
    fireEvent.change(screen.getByLabelText("Cantidad contada de Aguja"), { target: { value: "3" } });
    expect(recap()).toBeNull();
  });
});
