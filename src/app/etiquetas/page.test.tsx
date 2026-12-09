/**
 * @jest-environment jsdom
 *
 * /etiquetas (S11, T12): la página arranca por el selector de sucursal, sigue
 * con los tres pasos del kit —qué etiquetas, tamaño y cómo va a salir— y el
 * selector de tipo (productos normales / ropa / peluches) decide qué etiqueta
 * específica se imprime. La impresión la sigue resolviendo la Server Action que
 * ya existía: la página solo le pasa el tipo elegido.
 */
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import EtiquetasPage from "./page";

jest.mock("@/app/actions/inventory", () => ({
  getBranchProductsForExport: jest.fn(),
}));

jest.mock("@/actions/label-print", () => ({
  detectPrendaProducts: jest.fn(),
  generateProductLabels: jest.fn(),
}));

jest.mock("@/app/actions/prenda", () => ({ getPrenda: jest.fn() }));

jest.mock("@/actions/auth", () => ({ logout: jest.fn() }));

// El selector de sucursal real es un desplegable con contexto; acá importa qué
// le pide la página cuando la sucursal cambia.
jest.mock("@/components/ui/BranchSelector", () => ({
  BranchSelector: ({
    label,
    onChange,
  }: {
    label: string;
    onChange: (id: number | null) => void;
  }) => (
    <select
      aria-label={label}
      onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}
    >
      <option value="">Elegí una sucursal</option>
      <option value="1">Principal</option>
      <option value="2">Centro</option>
    </select>
  ),
}));

import { getBranchProductsForExport } from "@/app/actions/inventory";
import { getPrenda } from "@/app/actions/prenda";
import { detectPrendaProducts, generateProductLabels } from "@/actions/label-print";

const mockPrenda = getPrenda as jest.MockedFunction<typeof getPrenda>;

const mockProductos = getBranchProductsForExport as jest.MockedFunction<
  typeof getBranchProductsForExport
>;
const mockDetectar = detectPrendaProducts as jest.MockedFunction<
  typeof detectPrendaProducts
>;
const mockGenerar = generateProductLabels as jest.MockedFunction<
  typeof generateProductLabels
>;

// Una prenda (la que lleva talle y variante) y un producto normal.
const filas = [
  { id: 11, code: "PR-0412", name: "Remera lunares", stock: 3, price: 14000 },
  { id: 12, code: "CO-0088", name: "Llavero frutilla", stock: 24, price: 3500 },
];

beforeAll(() => {
  Object.defineProperty(URL, "createObjectURL", {
    writable: true,
    value: jest.fn(() => "blob:etiquetas"),
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    writable: true,
    value: jest.fn(),
  });
});

beforeEach(() => {
  jest.clearAllMocks();
  mockProductos.mockResolvedValue({ success: true, data: filas });
  mockDetectar.mockResolvedValue({ success: true, data: { prendaIds: [11] } });
  mockGenerar.mockResolvedValue({
    success: true,
    data: { pdfBase64: "UERG", filename: "etiquetas.pdf" },
  });
  // La etiqueta de ropa imprime talle y variante (la tela): la página los pide
  // a la prenda, igual que el PDF, que saca una etiqueta por talle.
  mockPrenda.mockResolvedValue({
    success: true,
    data: {
      esUnica: false,
      talles: [{ talle: "M", variante: "Lino", cantidad: 1, fotoPosition: null }],
    },
  } as unknown as Awaited<ReturnType<typeof getPrenda>>);
});

/** Elige la sucursal y espera a que el paso 1 tenga productos. */
const elegirSucursal = async () => {
  fireEvent.change(screen.getByLabelText("Sucursal"), { target: { value: "1" } });
  await waitFor(() => expect(mockProductos).toHaveBeenCalledWith({ branchId: 1 }));
  await screen.findByLabelText("Seleccionar Llavero frutilla");
};

const grupo = (nombre: string) => screen.getByRole("group", { name: nombre });

describe("Etiquetas: primero la sucursal y la cáscara real (S11, R1, R4, R6)", () => {
  it("sin sucursal no hay productos ni impresión, y el resumen es de datos reales", async () => {
    render(<EtiquetasPage />);

    // La navegación está desde el primer frame: no hay relleno vacío (R4).
    expect(screen.getByRole("navigation", { name: "Secciones" })).toBeInTheDocument();
    // La sucursal abre el paso 1, antes de cualquier producto.
    expect(screen.getByLabelText("Sucursal")).toBeInTheDocument();
    expect(screen.getByText("Elegí una sucursal para empezar")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Imprimir 0 etiquetas" })).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Sucursal"), { target: { value: "1" } });

    await waitFor(() => expect(mockProductos).toHaveBeenCalledWith({ branchId: 1 }));
    // Qué es prenda lo dice el servidor (`kind`), no el prefijo del código.
    expect(mockDetectar).toHaveBeenCalledWith({ productIds: [11, 12] });
    expect(await screen.findByLabelText("Seleccionar Llavero frutilla")).toBeInTheDocument();
    // El resumen de la cáscara son datos reales de la página (R6).
    expect(await screen.findAllByText("2 productos con stock")).toHaveLength(2);
  });
});

describe("Etiquetas: los 3 tipos del sistema (S11)", () => {
  it("el selector de tipo decide qué productos se ofrecen y qué etiqueta sale", async () => {
    render(<EtiquetasPage />);
    await elegirSucursal();

    // Por defecto, productos normales: la prenda no se ofrece.
    expect(screen.queryByLabelText("Seleccionar Remera lunares")).toBeNull();
    expect(
      within(grupo("Tipo de etiqueta")).getByRole("button", { name: /Productos normales/ })
    ).toHaveAttribute("aria-pressed", "true");
    // Piso táctil de 44 px en el celular.
    expect(
      within(grupo("Tipo de etiqueta")).getByRole("button", { name: /Ropa/ }).className
    ).toContain("min-h-[44px]");

    fireEvent.click(within(grupo("Tipo de etiqueta")).getByRole("button", { name: /Ropa/ }));

    expect(await screen.findByLabelText("Seleccionar Remera lunares")).toBeInTheDocument();
    expect(screen.queryByLabelText("Seleccionar Llavero frutilla")).toBeNull();
    // La ropa es la única con dos tamaños, y son el mismo diseño a otra medida:
    // el dueño los quiere ver distintos, no dos botones iguales.
    const grande = within(grupo("Tamaño de la etiqueta")).getByRole("button", { name: /Grande/ });
    const mediana = within(grupo("Tamaño de la etiqueta")).getByRole("button", {
      name: /Mediana/,
    });
    expect(grande).toHaveTextContent("50 × 80 mm");
    expect(mediana).toHaveTextContent("35 × 58 mm");
    expect(grande.textContent).not.toBe(mediana.textContent);
  });

  it("peluches: imprime con la etiqueta chica y no pide tamaño de prenda", async () => {
    render(<EtiquetasPage />);
    await elegirSucursal();

    fireEvent.click(within(grupo("Tipo de etiqueta")).getByRole("button", { name: /Peluches/ }));
    fireEvent.click(await screen.findByLabelText("Seleccionar Llavero frutilla"));

    // La cantidad arranca en el stock de esa sucursal.
    expect(screen.getByLabelText("Cantidad Llavero frutilla")).toHaveValue(24);
    // El paso 3 cuenta con la grilla del peluche: 36 por hoja.
    expect(screen.getByText("Usás 24 de 36 lugares.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Imprimir 24 etiquetas" }));

    await waitFor(() =>
      expect(mockGenerar).toHaveBeenCalledWith({
        branchId: 1,
        selections: [{ productId: 12, quantity: 24 }],
        pelucheIds: [12],
      })
    );
    expect(URL.createObjectURL).toHaveBeenCalled();
  });

  it("ropa mediana: imprime con el tamaño elegido y cuenta 20 lugares por hoja", async () => {
    render(<EtiquetasPage />);
    await elegirSucursal();

    fireEvent.click(within(grupo("Tipo de etiqueta")).getByRole("button", { name: /Ropa/ }));
    fireEvent.click(
      within(grupo("Tamaño de la etiqueta")).getByRole("button", { name: /Mediana/ })
    );
    fireEvent.click(await screen.findByLabelText("Seleccionar Remera lunares"));

    expect(screen.getByText("Usás 3 de 20 lugares.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Imprimir 3 etiquetas" }));

    await waitFor(() =>
      expect(mockGenerar).toHaveBeenCalledWith({
        branchId: 1,
        selections: [{ productId: 11, quantity: 3 }],
        prendaTamano: "mediana",
      })
    );
  });
});

describe("Etiquetas: errores y cantidades sin perder la selección", () => {
  it("muestra el error de la impresión y conserva lo elegido para reintentar", async () => {
    mockGenerar.mockResolvedValue({ success: false, error: "Error al generar las etiquetas" });

    render(<EtiquetasPage />);
    await elegirSucursal();

    fireEvent.click(await screen.findByLabelText("Seleccionar Llavero frutilla"));
    // Lo escrito manda sobre la cantidad que propone el stock.
    fireEvent.change(screen.getByLabelText("Cantidad Llavero frutilla"), {
      target: { value: "2" },
    });
    expect(screen.getByRole("button", { name: "Imprimir 2 etiquetas" })).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "Imprimir 2 etiquetas" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Error al generar las etiquetas"
    );
    // El error no borra la selección: se puede reintentar sin volver a tildar.
    expect(screen.getByLabelText("Cantidad Llavero frutilla")).toHaveValue(2);
    expect(screen.getByRole("button", { name: "Imprimir 2 etiquetas" })).toBeEnabled();
  });

  it("la sucursal sin stock lo dice en vez de dejar la página muerta", async () => {
    mockProductos.mockResolvedValue({ success: true, data: [] });
    mockDetectar.mockResolvedValue({ success: true, data: { prendaIds: [] } });

    render(<EtiquetasPage />);

    fireEvent.change(screen.getByLabelText("Sucursal"), { target: { value: "1" } });
    await waitFor(() => expect(mockProductos).toHaveBeenCalledWith({ branchId: 1 }));

    // Antes decía «no hay productos de este tipo», que no explica nada cuando la
    // sucursal entera está vacía.
    expect(
      await screen.findByText("Esta sucursal no tiene productos con stock para imprimir")
    ).toBeInTheDocument();
  });
});

/**
 * El paso 3 decía «Elegí un producto para verlo» sobre un cartel de relleno. El
 * dueño espera la etiqueta que imprime el sistema: la geometría de
 * `label-layout` / `label-prenda-layout` / `label-chica-layout`, con el código en
 * su cápsula y el importe real.
 */
describe("Etiquetas: el paso 3 es la etiqueta de verdad (S11)", () => {
  const vista = (tipo: string) => {
    const etiqueta = document.querySelector(`[data-etiqueta="${tipo}"]`);
    expect(etiqueta).not.toBeNull();
    return within(etiqueta as HTMLElement);
  };

  it("producto normal: código en su cápsula e importe como lo imprime el PDF", async () => {
    render(<EtiquetasPage />);
    await elegirSucursal();

    fireEvent.click(await screen.findByLabelText("Seleccionar Llavero frutilla"));

    const etiqueta = vista("precio");
    expect(etiqueta.getByText("CO-0088")).toBeInTheDocument();
    // El importe lleva los dos decimales del `formatPrice` de la etiqueta.
    expect(etiqueta.getByText("3.500,00")).toBeInTheDocument();
    expect(etiqueta.getByText("$")).toBeInTheDocument();
    expect(etiqueta.getByText("Polkalina's")).toBeInTheDocument();
    // La etiqueta no imprime el nombre del producto: va como leyenda debajo.
    expect(etiqueta.queryByText("Llavero frutilla")).toBeNull();
  });

  it("ropa: bloque vertical con código, talle, tela e importe, y cambia de tamaño", async () => {
    render(<EtiquetasPage />);
    await elegirSucursal();

    fireEvent.click(within(grupo("Tipo de etiqueta")).getByRole("button", { name: /Ropa/ }));
    fireEvent.click(await screen.findByLabelText("Seleccionar Remera lunares"));

    const etiqueta = vista("prenda");
    expect(await waitFor(() => etiqueta.getByText("Talle: M"))).toBeInTheDocument();
    expect(etiqueta.getByText("Código: PR-0412")).toBeInTheDocument();
    expect(etiqueta.getByText("Variante: Lino")).toBeInTheDocument();
    expect(etiqueta.getByText("$ 14.000,00")).toBeInTheDocument();

    // Grande y mediana son el mismo diseño a otra medida: la vista cambia de tamaño.
    const grande = document.querySelector('[data-etiqueta="prenda"]') as HTMLElement;
    const anchoGrande = grande.style.width;
    const altoGrande = grande.style.height;

    fireEvent.click(
      within(grupo("Tamaño de la etiqueta")).getByRole("button", { name: /Mediana/ })
    );

    const mediana = document.querySelector('[data-etiqueta="prenda"]') as HTMLElement;
    expect(mediana.style.width).not.toBe(anchoGrande);
    expect(mediana.style.height).not.toBe(altoGrande);
  });

  it("peluche: la chica con el código y el importe", async () => {
    render(<EtiquetasPage />);
    await elegirSucursal();

    fireEvent.click(within(grupo("Tipo de etiqueta")).getByRole("button", { name: /Peluches/ }));
    fireEvent.click(await screen.findByLabelText("Seleccionar Llavero frutilla"));

    const etiqueta = vista("peluche");
    expect(etiqueta.getByText("Código: CO-0088")).toBeInTheDocument();
    expect(etiqueta.getByText("$ 3.500,00")).toBeInTheDocument();
  });
});
