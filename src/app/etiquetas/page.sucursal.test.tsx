/**
 * @jest-environment jsdom
 *
 * /etiquetas (S11, T12): el dueño no podía elegir la sucursal — el desplegable
 * arrancaba en «Todas las sucursales» y la página quedaba clavada en «Elegí una
 * sucursal para empezar».
 *
 * `page.test.tsx` reemplaza `BranchSelector` por un `<select>`, así que nunca
 * mira el selector real. Acá se monta el de verdad con el `BranchProvider` de la
 * cáscara: la sucursal se elige y sus productos y cantidades aparecen.
 */
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { BranchProvider } from "@/lib/context/BranchContext";
import EtiquetasPage from "./page";

jest.mock("next/navigation", () => ({
  useRouter: jest.fn(() => ({ push: jest.fn(), refresh: jest.fn() })),
  usePathname: jest.fn(() => "/etiquetas"),
}));

jest.mock("@/app/actions/branch", () => ({
  getBranchOptions: jest.fn(),
}));

jest.mock("@/app/actions/inventory", () => ({
  getBranchProductsForExport: jest.fn(),
}));

jest.mock("@/app/actions/prenda", () => ({ getPrenda: jest.fn() }));

jest.mock("@/actions/label-print", () => ({
  detectPrendaProducts: jest.fn(),
  generateProductLabels: jest.fn(),
}));

jest.mock("@/actions/auth", () => ({ logout: jest.fn() }));

import { getBranchProductsForExport } from "@/app/actions/inventory";
import { detectPrendaProducts } from "@/actions/label-print";

const mockProductos = getBranchProductsForExport as jest.MockedFunction<
  typeof getBranchProductsForExport
>;
const mockDetectar = detectPrendaProducts as jest.MockedFunction<
  typeof detectPrendaProducts
>;

const SUCURSALES = [
  { id: 1, name: "Principal" },
  { id: 2, name: "Centro" },
];

const filas = [
  { id: 11, code: "PR-0412", name: "Remera lunares", stock: 3, price: 14000 },
  { id: 12, code: "CO-0088", name: "Llavero frutilla", stock: 24, price: 3500 },
];

const montar = () =>
  render(
    <BranchProvider initialBranches={SUCURSALES}>
      <EtiquetasPage />
    </BranchProvider>
  );

/** Abre el desplegable real del selector de sucursal. */
const abrirSucursales = async () => {
  fireEvent.click(screen.getByRole("button", { name: /elegí una sucursal/i }));
  return screen.findByRole("listbox");
};

beforeEach(() => {
  jest.clearAllMocks();
  mockProductos.mockResolvedValue({ success: true, data: filas });
  mockDetectar.mockResolvedValue({ success: true, data: { prendaIds: [11] } });
});

describe("Etiquetas: la sucursal se elige con el selector real (S11)", () => {
  it("el botón pide elegir una sucursal: la hoja sale de una sucursal concreta", async () => {
    montar();

    const lista = await abrirSucursales();

    // Sin la opción agregada, cualquier elección avanza; era el estado muerto
    // que dejaba la página en «Elegí una sucursal para empezar».
    expect(within(lista).queryByRole("option", { name: "Todas las sucursales" })).toBeNull();
    expect(within(lista).getByRole("option", { name: "Principal" })).toBeInTheDocument();
    expect(within(lista).getByRole("option", { name: "Centro" })).toBeInTheDocument();
  });

  it("elegir una sucursal concreta carga sus productos y sus cantidades", async () => {
    montar();

    const lista = await abrirSucursales();
    fireEvent.click(within(lista).getByRole("option", { name: "Principal" }));

    await waitFor(() => expect(mockProductos).toHaveBeenCalledWith({ branchId: 1 }));
    expect(await screen.findByLabelText("Seleccionar Llavero frutilla")).toBeInTheDocument();
    expect(screen.queryByText("Elegí una sucursal para empezar")).toBeNull();
    expect(screen.getAllByText("2 productos con stock").length).toBeGreaterThan(0);
    // Las cantidades que propone la página son el stock de esa sucursal.
    fireEvent.click(screen.getByLabelText("Seleccionar Llavero frutilla"));
    expect(screen.getByLabelText("Cantidad Llavero frutilla")).toHaveValue(24);
  });
});

/**
 * S24, T26: la lista de precios deja el botón «Imprimir» de `/inventario` y pasa
 * a vivir acá. Es una acción de la página (R1: banda de ActionCards en el
 * celular, acción del encabezado en escritorio) y no un cuarto paso: la lista no
 * comparte ni el tipo ni el tamaño de la etiqueta, y abrirla no puede exigir
 * elegir una prenda. La generación del PDF es la misma que ya existía.
 */
describe("Etiquetas: la lista de precios vive acá (S24, R1)", () => {
  it("la acción abre el exportador de precios sin duplicarse entre celular y escritorio", async () => {
    montar();

    // Celular: ActionCard en la banda. Escritorio: acción del encabezado. Son
    // la misma acción, y cada una se esconde en el ancho de la otra (T24).
    const acciones = screen.getAllByRole("button", { name: /Lista de precios/ });
    expect(acciones).toHaveLength(2);
    expect(acciones.filter((boton) => boton.className.includes("md:inline-flex"))).toHaveLength(
      1
    );
    expect(
      screen.getByRole("group", { name: "Acciones de la página" }).className
    ).toContain("md:hidden");

    // La banda es una grilla de una columna: con una sola acción la tarjeta
    // ocupa el ancho de la banda y no queda pegada a un costado (DESIGN).
    const banda = screen.getByRole("group", { name: "Acciones de la página" });
    expect(banda.firstElementChild?.className).toContain("grid-cols-1");

    fireEvent.click(acciones[0]);

    // El modal es el exportador que ya existía: el mismo paso de sucursal, la
    // misma consulta y el mismo PDF, sin un segundo camino.
    expect(
      await screen.findByRole("dialog", { name: "Exportar productos" })
    ).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Sucursal a exportar" })).toBeInTheDocument();
  });
});
