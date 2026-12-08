/**
 * Unit tests for AddSaleButton: asistente de pasos y medios de pago (pedido L30).
 *
 * Covers:
 *   - Paso 1: las sucursales activas se eligen tocando una card; «Siguiente» avanza
 *     al paso 2 y queda deshabilitado hasta que haya una sucursal elegida.
 *   - Paso 2: la sucursal elegida se muestra como etiqueta, sin selector.
 *   - EFECTIVO/TRANSFERENCIA cobran el total y no piden efectivo/transferencia.
 *   - MIXTO no se ofrece en la UI (el código sigue vivo, solo inalcanzable).
 */
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { AddSaleButton } from "./AddSaleButton";
import { registerSale } from "@/app/actions/sale";
import { getUser } from "@/actions/auth";
import { getCombinacionesDisponibles } from "@/app/actions/inventory";
import { Product } from "@prisma/client";

jest.mock("sweetalert2", () => ({
  fire: jest.fn().mockResolvedValue({ isConfirmed: true }),
}));

jest.mock("@/app/actions/sale", () => ({
  registerSale: jest.fn(),
}));

jest.mock("@/app/actions/customer", () => ({
  getCustomers: jest.fn().mockResolvedValue({ success: true, data: [] }),
}));

jest.mock("@/actions/auth", () => ({ getUser: jest.fn() }));

jest.mock("@/app/actions/inventory", () => ({
  getCombinacionesDisponibles: jest.fn(),
}));

let mockBranchId: number | null = 1;

// Sucursales activas que ya vienen del hook (no se agregaron llamadas nuevas).
const mockBranches = [
  { id: 1, name: "Principal" },
  { id: 2, name: "Centro" },
];

const mockGetUser = getUser as jest.MockedFunction<typeof getUser>;
const mockGetCombos = getCombinacionesDisponibles as jest.MockedFunction<
  typeof getCombinacionesDisponibles
>;

// Por defecto los productos no tienen talles: la fila conserva el campo de
// cantidad de siempre. Los casos de prendas con talles lo sobreescriben.
beforeEach(() => {
  mockGetCombos.mockResolvedValue({ success: true, data: [] } as never);
});

jest.mock("@/lib/context/BranchContext", () => ({
  useBranch: () => ({
    branchId: mockBranchId,
    branch: mockBranchId ? { id: mockBranchId, name: "Principal" } : null,
    branches: mockBranches,
    ready: true,
  }),
}));

jest.mock("@/components/ProductSearch", () => ({
  ProductSearch: (props: {
    onSelect: (p: {
      id: number;
      name: string;
      code: string;
      price: number;
    }) => void;
    products?: MockSearchCatalog[];
  }) => {
    mockProductSearchProps = props;
    return (
      <button
        type="button"
        onClick={() =>
          props.onSelect({ id: 1, name: "Producto A", code: "P1", price: 100 })
        }
      >
        mock-select-product
      </button>
    );
  },
}));

type MockSearchCatalog = {
  id: number;
  code: string;
  name: string;
  price: number;
  stock: number;
};

// Últimas props recibidas por el buscador: el catálogo va inyectado (M3).
let mockProductSearchProps: { products?: MockSearchCatalog[] } = {};

const PRODUCTS = [
  { id: 1, name: "Producto A", code: "P1", price: 100, stock: 10 },
] as unknown as Product[];

function setup() {
  return render(<AddSaleButton products={PRODUCTS} />);
}

/**
 * Paso 1 → paso 2: la sucursal se elige tocando su card y se confirma con
 * «Siguiente».
 */
function abrirPaso2(nombreSucursal = "Principal") {
  fireEvent.click(screen.getByRole("button", { name: "Registrar venta" }));
  fireEvent.click(screen.getByRole("button", { name: nombreSucursal }));
  fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));
}

async function openAndFillSale() {
  abrirPaso2();
  fireEvent.click(
    screen.getByRole("button", { name: "mock-select-product" })
  );
  const quantityInput = screen.getByPlaceholderText("0");
  fireEvent.change(quantityInput, { target: { value: "1" } });
}

describe("AddSaleButton: pasos y medios de pago (pedido L30)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockBranchId = 1;
    (registerSale as jest.Mock).mockResolvedValue({ success: true });
  });

  // Pedido L30: el paso 1 elige la sucursal tocando una card.
  it("el paso 1 lista las sucursales activas en cards y marca la elegida", () => {
    mockBranchId = null;
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Registrar venta" }));

    const principal = screen.getByRole("button", { name: "Principal" });
    const centro = screen.getByRole("button", { name: "Centro" });
    expect(principal).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(centro);

    expect(centro).toHaveAttribute("aria-pressed", "true");
    expect(principal).toHaveAttribute("aria-pressed", "false");
  });

  it("no pide Monto Pagado ni muestra efectivo/transferencia para EFECTIVO", () => {
    setup();
    abrirPaso2();

    expect(screen.queryByLabelText("Monto Pagado")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Efectivo")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Transferencia")).not.toBeInTheDocument();
  });

  // Pedido L30 (#3): el paso 2 ya no repite el selector de sucursal.
  it("el paso 2 muestra la sucursal elegida como etiqueta, sin selector", () => {
    setup();
    abrirPaso2("Centro");

    expect(screen.getByText("Sucursal: Centro")).toBeInTheDocument();
    expect(
      screen.queryByRole("combobox", { name: /sucursal/i })
    ).not.toBeInTheDocument();
  });

  // Triangulación: lo que se manda al servidor es la sucursal de la card tocada.
  it("manda al servidor la sucursal elegida en la card, no la del contexto", async () => {
    setup();
    abrirPaso2("Centro");
    fireEvent.click(screen.getByRole("button", { name: "mock-select-product" }));
    fireEvent.change(screen.getByPlaceholderText("0"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar Venta" }));

    await waitFor(() => {
      expect(registerSale).toHaveBeenCalledWith(
        expect.objectContaining({ branchId: 2 })
      );
    });
  });

  // Pedido L30 (#2): MIXTO desactivado en la UI; el código sigue (payment.test.ts).
  it("no ofrece MIXTO entre los medios de pago", () => {
    setup();
    abrirPaso2();

    expect(screen.queryByRole("button", { name: "MIXTO" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "EFECTIVO" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "TRANSFERENCIA" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Efectivo")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Transferencia")).not.toBeInTheDocument();
  });

  // Bug 8.3 del usuario: el total es el monto pagado, y una transferencia es
  // plata cobrada (no deuda).
  it("con TRANSFERENCIA manda el total como monto pagado", async () => {
    setup();
    abrirPaso2();
    fireEvent.click(screen.getByRole("button", { name: "mock-select-product" }));
    fireEvent.change(screen.getAllByPlaceholderText("0")[0], { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "TRANSFERENCIA" }));
    fireEvent.click(screen.getByRole("button", { name: "Registrar Venta" }));

    await waitFor(() => {
      expect(registerSale).toHaveBeenCalledWith(
        expect.objectContaining({
          paymentMethod: "TRANSFERENCIA",
          amountPaid: 200,
        })
      );
    });
  });

  // T15: el movimiento de la venta en el libro de la sucursal necesita el actor.
  it("manda performedBy (de getUser) con la venta", async () => {
    mockGetUser.mockResolvedValue({ email: "admin@feriaconexx.com" });
    setup();
    await openAndFillSale();

    fireEvent.click(screen.getByRole("button", { name: "Registrar Venta" }));

    await waitFor(() => {
      expect(registerSale).toHaveBeenCalledWith(
        expect.objectContaining({ performedBy: "admin@feriaconexx.com" })
      );
    });
  });

  it("muestra Efectivo/Transferencia solo como código: MIXTO no es alcanzable", () => {
    setup();
    abrirPaso2();

    // El bloque de desglose existe en el código pero no hay forma de llegar a él.
    expect(screen.queryByLabelText("Efectivo")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Transferencia")).not.toBeInTheDocument();
    expect(
      screen.queryByText(/se requiere una cantidad en efectivo o transferencia/i)
    ).not.toBeInTheDocument();
  });

  // S7.2 del usuario: primero la sucursal y después todo lo demás.
  it("sin sucursal elegida «Siguiente» está deshabilitado y el paso 2 carga al avanzar", () => {
    mockBranchId = null;
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Registrar venta" }));

    expect(screen.getByText(/primero elegí la sucursal/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /seleccionar producto/i })).not.toBeInTheDocument();

    const siguiente = screen.getByRole("button", { name: "Siguiente" });
    expect(siguiente).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Principal" }));
    expect(siguiente).toBeEnabled();

    fireEvent.click(siguiente);

    expect(screen.getByRole("button", { name: /seleccionar producto/i })).toBeInTheDocument();
  });

  it("shows the 'sección Inventario' copy when there are 0 registered products", () => {
    render(<AddSaleButton products={[]} />);

    abrirPaso2();

    expect(screen.getByText(/no hay productos registrados/i)).toBeInTheDocument();
    expect(screen.getByText(/sección Inventario/i)).toBeInTheDocument();
  });

  // M3: el buscador recibe el catálogo que la página ya cargó y filtra en memoria.
  it("pasa el catálogo cargado al buscador para filtrar en memoria", () => {
    mockProductSearchProps = {};
    setup();

    expect(mockProductSearchProps.products).toHaveLength(1);
    expect(mockProductSearchProps.products?.[0]).toMatchObject({
      id: 1,
      code: "P1",
      name: "Producto A",
      price: 100,
    });
  });

  // Bug 7.1 del usuario: al cambiar el producto de una fila se agregaba una fila
  // N+1 con el mismo código en lugar de reemplazarlo en la fila clickeada.
  it("cambiar el producto de una fila no agrega una fila nueva", () => {
    setup();
    abrirPaso2();

    // Fila 1: se elige el producto.
    fireEvent.click(screen.getByRole("button", { name: "mock-select-product" }));
    expect(screen.getAllByText("Producto A (P1) - $100.00")).toHaveLength(1);

    // Se vuelve a abrir el selector de esa misma fila para cambiarlo.
    fireEvent.click(screen.getByText("Producto A (P1) - $100.00"));
    fireEvent.click(screen.getByRole("button", { name: "mock-select-product" }));

    expect(screen.getAllByText("Producto A (P1) - $100.00")).toHaveLength(1);
  });

  // Mismo bug, otra causa: las filas nuevas se identificaban con Date.now(), así
  // que dos filas agregadas en el mismo milisegundo compartían id y se editaban
  // juntas.
  it("las filas nuevas tienen ids únicos: editar una no cambia la otra", () => {
    const nowSpy = jest.spyOn(Date, "now").mockReturnValue(999);

    setup();
    abrirPaso2();
    fireEvent.click(screen.getByRole("button", { name: "Agregar otro producto" }));
    fireEvent.click(screen.getByRole("button", { name: "Agregar otro producto" }));

    const cantidades = screen.getAllByPlaceholderText("0");
    expect(cantidades).toHaveLength(3);

    fireEvent.change(cantidades[2], { target: { value: "5" } });

    const conCinco = screen
      .getAllByPlaceholderText("0")
      .filter((input) => (input as HTMLInputElement).value === "5");
    expect(conCinco).toHaveLength(1);

    nowSpy.mockRestore();
  });
});

// El sistema de botones vive en `globals.css`: el componente elige la variante y
// el base pone la forma. Acá se fija qué variante usa cada acción del asistente.
describe("AddSaleButton: variantes del sistema de botones", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockBranchId = 1;
    (registerSale as jest.Mock).mockResolvedValue({ success: true });
  });

  it("«Siguiente» usa el primario del sistema y no repite la forma del base", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Registrar venta" }));

    const siguiente = screen.getByRole("button", { name: "Siguiente" });
    expect(siguiente).toHaveClass("btn", "btn-primary");
    // El alto táctil, las esquinas y la tipografía los da el base: no se repiten.
    expect(siguiente).not.toHaveClass("min-h-[44px]");
    expect(siguiente).not.toHaveClass("rounded-xl");
    expect(siguiente).not.toHaveClass("brand-gradient");
  });

  it("«Registrar Venta» usa el primario del paso 2", () => {
    setup();
    abrirPaso2();

    expect(screen.getByRole("button", { name: "Registrar Venta" })).toHaveClass(
      "btn",
      "btn-primary"
    );
  });

  it("el medio de pago elegido va btn-active y el otro btn-ghost", () => {
    setup();
    abrirPaso2();

    const efectivo = screen.getByRole("button", { name: "EFECTIVO" });
    const transferencia = screen.getByRole("button", { name: "TRANSFERENCIA" });

    expect(efectivo).toHaveClass("btn", "btn-active");
    expect(transferencia).toHaveClass("btn", "btn-ghost");

    fireEvent.click(transferencia);

    expect(transferencia).toHaveClass("btn", "btn-active");
    expect(efectivo).toHaveClass("btn", "btn-ghost");
  });

  it("«Eliminar» de una fila usa la variante destructiva", () => {
    setup();
    abrirPaso2();
    fireEvent.click(screen.getByRole("button", { name: "Agregar otro producto" }));

    expect(screen.getAllByRole("button", { name: "Eliminar" })[0]).toHaveClass(
      "btn",
      "btn-danger"
    );
  });

  it("el ✕ del modal es el cuadrado redondo transparente del sistema", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Registrar venta" }));

    expect(screen.getByRole("button", { name: "Cerrar" })).toHaveClass(
      "btn",
      "btn-icon",
      "btn-round"
    );
  });
});

// Layout de escritorio: en celular el modal sigue siendo la hoja de una columna;
// recién desde `md` el panel crece, el paso 1 reparte las sucursales en dos
// columnas y el paso 2 abre buscador | pago. Es el patrón de `CashCloseModal`.
describe("AddSaleButton — layout de escritorio", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockBranchId = 1;
    (registerSale as jest.Mock).mockResolvedValue({ success: true });
  });

  it("el panel se acota en celular y crece desde `md`", () => {
    const { container } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Registrar venta" }));

    const panel = container.querySelector('[class*="md:max-w-4xl"]');
    expect(panel).not.toBeNull();
    expect(panel).toHaveClass("max-w-lg", "max-h-[90vh]", "md:max-h-[85vh]");
  });

  it("el paso 1 usa una columna de sucursales en celular y dos desde `md`", () => {
    setup();
    fireEvent.click(screen.getByRole("button", { name: "Registrar venta" }));

    expect(
      screen.getByRole("group", { name: "Sucursal de la venta" })
    ).toHaveClass("grid-cols-1", "md:grid-cols-2");
  });

  it("el paso 2 apila en celular y abre dos columnas desde `md`", () => {
    const { container } = setup();
    abrirPaso2();

    const dosColumnas = container.querySelector('[class*="md:grid-cols-2"]');
    expect(dosColumnas).not.toBeNull();
    // Celular: sigue apilado, sin grid.
    expect(dosColumnas?.className).not.toMatch(/(^|\s)grid(\s|$)/);
    expect(dosColumnas?.className).toContain("md:grid");
  });

  it("el paso 2 no deja visible el contenido del paso 1", () => {
    setup();
    abrirPaso2();

    expect(
      screen.queryByText(/primero elegí la sucursal/i)
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Siguiente" })
    ).not.toBeInTheDocument();
  });
});

/**
 * S2 del dueño: la venta de una prenda con talles tiene que decir de qué
 * combinación sale cada unidad; el servidor la rechaza si falta.
 */
describe("AddSaleButton — prendas con talles", () => {
  const combinaciones = [
    { talle: "20", variante: null, stock: 4 },
    { talle: "24", variante: "rojo", stock: 2 },
  ];

  beforeEach(() => {
    jest.clearAllMocks();
    mockBranchId = 1;
    (registerSale as jest.Mock).mockResolvedValue({ success: true });
    mockGetCombos.mockImplementation(async (data: unknown) => {
      const { productId } = data as { productId: number };
      return { success: true, data: productId === 1 ? combinaciones : [] } as never;
    });
  });

  it("pide la cantidad por talle y manda la combinación con la venta", async () => {
    setup();
    abrirPaso2();
    fireEvent.click(screen.getByRole("button", { name: "mock-select-product" }));

    expect(mockGetCombos).toHaveBeenCalledWith({ branchId: 1, productId: 1 });

    const talle20 = await screen.findByLabelText("Cantidad Talle 20 de Producto A");
    // La prenda con talles ya no tiene un único campo de cantidad.
    expect(screen.queryByPlaceholderText("0")).not.toBeInTheDocument();

    fireEvent.change(talle20, { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Cantidad Talle 24 · rojo de Producto A"), {
      target: { value: "1" },
    });

    // El subtotal suma las combinaciones: 3 unidades × $100 (subtotal y total).
    expect(screen.getAllByText("$300.00").length).toBeGreaterThanOrEqual(2);

    fireEvent.click(screen.getByRole("button", { name: "Registrar Venta" }));

    await waitFor(() => {
      expect(registerSale).toHaveBeenCalledWith(
        expect.objectContaining({
          branchId: 1,
          items: [
            { productId: 1, price: 100, quantity: 2, talle: "20", variante: undefined },
            { productId: 1, price: 100, quantity: 1, talle: "24", variante: "rojo" },
          ],
          amountPaid: 300,
        })
      );
    });
  });

  it("muestra el stock por talle sin atribuirlo a la sucursal", async () => {
    setup();
    abrirPaso2();
    fireEvent.click(screen.getByRole("button", { name: "mock-select-product" }));

    expect(await screen.findByLabelText("Cantidad Talle 20 de Producto A")).toBeInTheDocument();
    expect(screen.getByText(/total del producto, no de esta sucursal/i)).toBeInTheDocument();
    expect(screen.getByText("4 u.")).toBeInTheDocument();
  });

  it("las tres filas de totales siguen con sus etiquetas y valores", () => {
    setup();
    abrirPaso2();

    // La presentación cambió (tarjeta suave + barra cacao), pero las tres filas
    // que el usuario lee para saber si la venta queda en deuda siguen ahí.
    expect(screen.getByText("Total Venta")).toBeInTheDocument();
    expect(screen.getByText("Monto Pagado")).toBeInTheDocument();
    expect(screen.getByText("Saldo Pendiente")).toBeInTheDocument();
  });

  it("sin cantidad en ninguna combinación no registra la venta", async () => {
    setup();
    abrirPaso2();
    fireEvent.click(screen.getByRole("button", { name: "mock-select-product" }));
    await screen.findByLabelText("Cantidad Talle 20 de Producto A");

    fireEvent.click(screen.getByRole("button", { name: "Registrar Venta" }));

    await waitFor(() => {
      expect(registerSale).not.toHaveBeenCalled();
    });
  });
});
