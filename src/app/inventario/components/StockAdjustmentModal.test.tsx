/**
 * @jest-environment jsdom
 */

/**
 * Entrada/salida de stock por lote (S13 del usuario): wizard de 3 pasos, hermano
 * del de traslado entre sucursales. Cubre las reglas: la sucursal es
 * obligatoria, la entrada lista todos los activos (aunque no tengan fila en la
 * sucursal) y la salida solo los que tienen stock, una salida no puede superar
 * el stock disponible y el lote se manda con el motivo y el actor.
 */
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { StockAdjustmentModal } from "./StockAdjustmentModal";

jest.mock("sweetalert2", () => ({
  fire: jest.fn().mockResolvedValue({ isConfirmed: true }),
}));

jest.mock("@/app/actions/inventory", () => ({
  adjustBranchStockBatch: jest.fn(),
  getProductsWithBranchStock: jest.fn(),
  getCombinacionesDisponibles: jest.fn(),
}));

jest.mock("@/actions/auth", () => ({ getUser: jest.fn() }));

import {
  adjustBranchStockBatch,
  getProductsWithBranchStock,
  getCombinacionesDisponibles,
} from "@/app/actions/inventory";
import { getUser } from "@/actions/auth";

const mockAjustar = adjustBranchStockBatch as jest.MockedFunction<
  typeof adjustBranchStockBatch
>;
const mockProductos = getProductsWithBranchStock as jest.MockedFunction<
  typeof getProductsWithBranchStock
>;
const mockGetUser = getUser as jest.MockedFunction<typeof getUser>;
const mockGetCombos = getCombinacionesDisponibles as jest.MockedFunction<
  typeof getCombinacionesDisponibles
>;

const branches = [
  { id: 1, name: "Principal" },
  { id: 2, name: "Centro" },
];

// Producto B sin stock en la sucursal y Producto C sin fila: los dos tienen que
// poder entrar, pero no salir.
const productos = [
  { id: 1, name: "Producto A", code: "PR001", inventory: [{ branchId: 1, stock: 10 }] },
  { id: 2, name: "Producto B", code: "PR002", inventory: [{ branchId: 1, stock: 0 }] },
  { id: 3, name: "Producto C", code: "PR003", inventory: [] },
];

const renderModal = () =>
  render(
    <StockAdjustmentModal open branches={branches} onClose={jest.fn()} onConfirm={jest.fn()} />
  );

const checkboxes = () =>
  within(screen.getByRole("group", { name: "Productos" })).getAllByRole("checkbox");

async function irAlPaso2(tipo: "Entrada" | "Salida" = "Entrada") {
  fireEvent.click(screen.getByRole("button", { name: "Principal" }));
  fireEvent.click(screen.getByRole("button", { name: tipo }));
  fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
  await waitFor(() =>
    expect(screen.queryByText("Cargando productos...")).not.toBeInTheDocument()
  );
}

const seleccionar = (nombre: string, cantidad: number) => {
  fireEvent.click(screen.getByRole("checkbox", { name: `Seleccionar ${nombre}` }));
  fireEvent.change(screen.getByLabelText(`Cantidad ${nombre}`), {
    target: { value: String(cantidad) },
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  // El orden elegido se recuerda en el navegador: cada caso arranca limpio.
  window.localStorage.clear();
  mockProductos.mockResolvedValue({ success: true, data: productos } as never);
  // Sin talles (lista vacía) la fila conserva el campo de cantidad de siempre.
  mockGetCombos.mockResolvedValue({ success: true, data: [] } as never);
  mockAjustar.mockResolvedValue({ success: true, data: { receipt: { movementType: "ENTRY", date: "2026-08-06T18:30:00.000Z", branchName: "Principal", branchCode: "PRI", reference: "Conteo físico", rows: [] } } } as never);
  mockGetUser.mockResolvedValue({ email: "admin@feriaconexx.com" });
});

describe("StockAdjustmentModal", () => {
  it("no deja continuar sin sucursal", () => {
    renderModal();

    const continuar = screen.getByRole("button", { name: "Continuar" });
    expect(continuar).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Principal" }));
    expect(continuar).toBeEnabled();
  });

  it("en entrada lista todos los activos, incluso los que no tienen fila en la sucursal", async () => {
    renderModal();
    await irAlPaso2("Entrada");

    expect(mockProductos).toHaveBeenCalledWith({});
    expect(checkboxes()).toHaveLength(3);
    expect(screen.getByText(/PR003 · Stock: 0/)).toBeInTheDocument();
  });

  it("al pasar al paso 2 el bloque del paso 1 ya no se renderiza", async () => {
    renderModal();
    await irAlPaso2();

    expect(screen.queryByRole("group", { name: "Sucursal" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Principal" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Entrada" })).not.toBeInTheDocument();
  });

  it("en salida pide solo los que tienen stock en la sucursal", async () => {
    renderModal();
    await irAlPaso2("Salida");

    expect(mockProductos).toHaveBeenCalledWith({ branchId: 1, onlyWithStock: true });
  });

  it("no deja avanzar una salida mayor al stock disponible", async () => {
    renderModal();
    await irAlPaso2("Salida");

    seleccionar("Producto A", 11);

    expect(
      screen.getByText("La cantidad supera el stock disponible (10)")
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Siguiente" })).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Cantidad Producto A"), {
      target: { value: "3" },
    });
    expect(screen.getByRole("button", { name: "Siguiente" })).toBeEnabled();
  });

  it("manda el lote con la sucursal, el sentido, el motivo y el actor", async () => {
    renderModal();
    await irAlPaso2("Entrada");

    seleccionar("Producto A", 4);
    seleccionar("Producto B", 2);
    fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));

    fireEvent.change(screen.getByLabelText("Motivo (opcional)"), {
      target: { value: "Conteo físico" },
    });
    // El resumen se muestra antes de confirmar.
    expect(screen.getByText("6")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Registrar entrada" }));

    await waitFor(() => {
      expect(mockAjustar).toHaveBeenCalledWith({
        branchId: 1,
        movementType: "ENTRY",
        items: [
          { productId: 1, quantity: 4 },
          { productId: 2, quantity: 2 },
        ],
        reference: "Conteo físico",
        performedBy: "admin@feriaconexx.com",
      });
    });
    expect(await screen.findByRole("button", { name: "Descargar comprobante" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Registrar entrada" })).not.toBeInTheDocument();
    expect(mockAjustar).toHaveBeenCalledTimes(1);
  });

  it("no cierra al tocar el fondo del modal", () => {
    // S2: el click afuera no cierra los modales con datos, para no perder lo cargado.
    const onClose = jest.fn();
    render(
      <StockAdjustmentModal open branches={branches} onClose={onClose} onConfirm={jest.fn()} />
    );

    fireEvent.click(screen.getByRole("dialog"));

    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("StockAdjustmentModal — productos elegidos en el resumen", () => {
  const listaResumen = () =>
    screen.getByRole("list", { name: "Productos seleccionados" });
  const filasResumen = () =>
    within(listaResumen())
      .getAllByRole("listitem")
      .map((fila) => fila.textContent ?? "");

  it("lista cada producto elegido con su cantidad", async () => {
    renderModal();
    await irAlPaso2("Entrada");

    seleccionar("Producto A", 4);
    seleccionar("Producto B", 2);

    expect(filasResumen()).toHaveLength(2);
    expect(filasResumen()[0]).toMatch(/Producto A\s*×4/);
    expect(filasResumen()[1]).toMatch(/Producto B\s*×2/);
    // Las filas son un repaso, no un editor: no traen controles propios.
    expect(within(listaResumen()).queryAllByRole("button")).toHaveLength(0);
    expect(within(listaResumen()).queryAllByRole("spinbutton")).toHaveLength(0);
  });

  it("actualiza la cantidad del producto en el resumen", async () => {
    renderModal();
    await irAlPaso2("Entrada");

    seleccionar("Producto A", 4);
    expect(filasResumen()[0]).toMatch(/Producto A\s*×4/);

    fireEvent.change(screen.getByLabelText("Cantidad Producto A"), {
      target: { value: "9" },
    });

    expect(filasResumen()[0]).toMatch(/Producto A\s*×9/);
    expect(filasResumen()[0]).not.toMatch(/×4/);
  });

  it("sin productos elegidos el resumen no lista filas", async () => {
    renderModal();
    await irAlPaso2("Entrada");

    expect(screen.getByText("Resumen")).toBeInTheDocument();
    expect(
      screen.queryByRole("list", { name: "Productos seleccionados" })
    ).not.toBeInTheDocument();
  });

  it("el detalle del paso 3 repite los productos con sus cantidades", async () => {
    renderModal();
    await irAlPaso2("Entrada");

    seleccionar("Producto A", 4);
    seleccionar("Producto B", 2);
    fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));

    expect(filasResumen()).toHaveLength(2);
    expect(filasResumen()[0]).toMatch(/Producto A\s*×4/);
    expect(filasResumen()[1]).toMatch(/Producto B\s*×2/);
  });
});

describe("StockAdjustmentModal — orden de la lista", () => {
  it("arranca por código y cambia a última modificación desde el control de orden", async () => {
    mockProductos.mockResolvedValue({
      success: true,
      data: [
        {
          id: 1,
          name: "Viejo",
          code: "AAA001",
          updatedAt: "2026-01-01T00:00:00.000Z",
          inventory: [{ branchId: 1, stock: 10 }],
        },
        {
          id: 2,
          name: "Nuevo",
          code: "ZZZ999",
          updatedAt: "2026-05-01T00:00:00.000Z",
          inventory: [{ branchId: 1, stock: 10 }],
        },
      ],
    } as never);

    renderModal();
    await irAlPaso2();

    const nombres = () =>
      checkboxes().map((checkbox) => checkbox.getAttribute("aria-label"));

    expect(nombres()).toEqual(["Seleccionar Viejo", "Seleccionar Nuevo"]);
    expect(screen.getByRole("group", { name: "Ordenar por" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Última modificación" }));

    expect(nombres()).toEqual(["Seleccionar Nuevo", "Seleccionar Viejo"]);
  });
});

/**
 * S2 del dueño: una prenda con talles no puede entrar ni salir sin decir de qué
 * combinación salen las unidades. La prenda sin talles sigue igual.
 */
describe("StockAdjustmentModal — prendas con talles", () => {
  const combinaciones = [
    { talle: "20", variante: null, stock: 4 },
    { talle: "24", variante: "rojo", stock: 2 },
  ];

  beforeEach(() => {
    mockGetCombos.mockImplementation(async (data: unknown) => {
      const { productId } = data as { productId: number };
      return { success: true, data: productId === 1 ? combinaciones : [] } as never;
    });
  });

  it("pide la cantidad por combinación y manda talle y variante", async () => {
    renderModal();
    await irAlPaso2("Entrada");

    fireEvent.click(screen.getByRole("checkbox", { name: "Seleccionar Producto A" }));
    expect(mockGetCombos).toHaveBeenCalledWith({ branchId: 1, productId: 1 });

    fireEvent.change(await screen.findByLabelText("Cantidad Talle 20 de Producto A"), {
      target: { value: "3" },
    });
    fireEvent.change(screen.getByLabelText("Cantidad Talle 24 · rojo de Producto A"), {
      target: { value: "1" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
    fireEvent.click(screen.getByRole("button", { name: "Registrar entrada" }));

    await waitFor(() => {
      expect(mockAjustar).toHaveBeenCalledWith(
        expect.objectContaining({
          branchId: 1,
          movementType: "ENTRY",
          items: [
            { productId: 1, quantity: 3, talle: "20", variante: undefined },
            { productId: 1, quantity: 1, talle: "24", variante: "rojo" },
          ],
        })
      );
    });
  });

  it("muestra el stock por talle sin atribuirlo a la sucursal", async () => {
    renderModal();
    await irAlPaso2("Entrada");

    fireEvent.click(screen.getByRole("checkbox", { name: "Seleccionar Producto A" }));

    expect(await screen.findByLabelText("Cantidad Talle 20 de Producto A")).toBeInTheDocument();
    expect(screen.getByText(/total del producto, no de esta sucursal/i)).toBeInTheDocument();
    // La prenda sin talles conserva el campo de cantidad de siempre.
    fireEvent.click(screen.getByRole("checkbox", { name: "Seleccionar Producto B" }));
    expect(screen.getByLabelText("Cantidad Producto B")).toBeInTheDocument();
  });

  it("en salida no deja pedir más unidades que las de la combinación", async () => {
    renderModal();
    await irAlPaso2("Salida");

    fireEvent.click(screen.getByRole("checkbox", { name: "Seleccionar Producto A" }));
    fireEvent.change(await screen.findByLabelText("Cantidad Talle 24 · rojo de Producto A"), {
      target: { value: "3" },
    });

    expect(
      screen.getByText(/la combinación "talle 24 · rojo" no tiene stock suficiente \(2\)/i)
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Siguiente" })).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Cantidad Talle 24 · rojo de Producto A"), {
      target: { value: "2" },
    });
    expect(screen.getByRole("button", { name: "Siguiente" })).toBeEnabled();
  });

  it("sin cantidad en ninguna combinación no deja avanzar", async () => {
    renderModal();
    await irAlPaso2("Entrada");

    fireEvent.click(screen.getByRole("checkbox", { name: "Seleccionar Producto A" }));

    expect(await screen.findByText(/poné la cantidad de al menos un talle/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Siguiente" })).toBeDisabled();
  });
});

// S8: el modal adopta la cáscara del kit —velo suave de 2 px, nada de vidrio— y el
// resumen de unidades va en el amarillo del sistema.
describe("StockAdjustmentModal — estilo del kit", () => {
  it("usa el velo suave de 2 px y el resumen en el amarillo", async () => {
    renderModal();
    await irAlPaso2("Entrada");

    expect(screen.getByRole("dialog")).toHaveClass("backdrop-blur-[2px]");
    expect(screen.getByRole("dialog")).not.toHaveClass("backdrop-blur-md");

    const resumen = screen.getByText("Unidades").closest(".bg-warning-surface");
    expect(resumen).not.toBeNull();
    expect(resumen).toHaveClass("bg-warning-surface");
  });
});
