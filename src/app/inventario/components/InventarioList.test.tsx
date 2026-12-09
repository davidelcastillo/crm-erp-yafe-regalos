/**
 * @jest-environment jsdom
 */
import { render, screen, within } from "@testing-library/react";
import type { Product } from "@prisma/client";
import { InventarioList } from "./InventarioList";

jest.mock("sweetalert2", () => ({
  fire: jest.fn().mockResolvedValue({ isConfirmed: true }),
}));

// Las etiquetas cargan pdf-lib/fontkit en el árbol: se mockea para que la lista
// no arrastre fuentes al entorno jsdom (mismo criterio que InventarioCard.test).
jest.mock("@/actions/label-print", () => ({
  generatePrendaLabels: jest.fn(),
  generateProductLabels: jest.fn(),
  generateEntryReceiptWithLabels: jest.fn(),
}));

jest.mock("@/app/actions/product", () => ({
  createProduct: jest.fn(),
  getProductById: jest.fn(),
  updateProduct: jest.fn(),
  deleteProduct: jest.fn(),
  toggleProductActive: jest.fn(),
  updateProductExtended: jest.fn(),
}));

jest.mock("@/app/actions/inventory", () => ({
  adjustProductStock: jest.fn(),
}));

jest.mock("@/app/actions/prenda", () => ({
  createPrenda: jest.fn(),
  updatePrenda: jest.fn(),
  getPrenda: jest.fn(),
}));

jest.mock("@/app/actions/prendaTaxonomy", () => ({
  getCategoriaPrendaOptions: jest.fn(),
  createCategoriaPrenda: jest.fn(),
  getCondicionPrendaOptions: jest.fn(),
  createCondicionPrenda: jest.fn(),
  getEstiloPrendaOptions: jest.fn(),
  createEstiloPrenda: jest.fn(),
  getMedidaTipoOptions: jest.fn(),
}));

jest.mock("@/app/actions/foto", () => ({
  firmarSubidaFoto: jest.fn(),
  confirmarFoto: jest.fn(),
  quitarFoto: jest.fn(),
  getFotosProducto: jest.fn(async () => ({ success: true, data: [] })),
}));

jest.mock("@/components/ui/CategorySelector", () => ({
  CategorySelector: () => <div data-testid="category-selector" />,
}));

jest.mock("@/app/actions/branch", () => ({
  getBranchOptions: jest.fn(async () => ({ success: true, data: [] })),
}));

const producto = (id: number, name: string, code: string, filas: Array<[string, number]>) =>
  ({
    id,
    name,
    code,
    codePrefix: code.slice(0, 2),
    description: "-",
    categoryId: null,
    active: true,
    price: 1000,
    createdAt: new Date(),
    updatedAt: new Date(),
    inventory: filas.map(([branchName, stock], i) => ({
      id: id * 10 + i,
      branchId: id * 10 + i,
      productId: id,
      stock,
      lastUpdated: new Date(),
      branch: { id: id * 10 + i, name: branchName },
    })),
  }) as unknown as Product;

/**
 * La etiqueta de sucursal la dibuja la card con el `inventory` que trae el
 * producto: la lista solo tiene que pasar el producto completo.
 */
describe("InventarioList — etiqueta de sucursales", () => {
  it("muestra las sucursales con stock de cada producto y ninguna del que no tiene", () => {
    render(
      <InventarioList
        products={[
          producto(1, "Jabón de Avena", "JA000", [["Salta", 4], ["Centro", 2]]),
          producto(2, "Jabón de Coco", "JC000", [["Salta", 0]]),
        ]}
        sortBy="code"
      />
    );

    expect(screen.getByLabelText("Stock en Salta: 4 unidades")).toHaveTextContent("Salta · 4");
    expect(screen.getByLabelText("Stock en Centro: 2 unidades")).toHaveTextContent("Centro · 2");
    expect(screen.queryByLabelText("Stock en Salta: 0 unidades")).not.toBeInTheDocument();
  });
});

/**
 * S19: a ~940 px las ocho columnas fijas se aplastaban y el encabezado «Stock por
 * sucursal» se escribía encima del de acciones. La tabla pasa a esconder las
 * columnas secundarias por ancho y a reservar la columna de acciones. jsdom no
 * aplica media queries, así que lo que se fija acá es la agenda de clases: qué
 * celda se esconde en qué breakpoint y que las acciones tengan su celda propia.
 */
describe("InventarioList — tabla en anchos intermedios (S19)", () => {
  const cabecera = () => screen.getByText("Prenda").parentElement as HTMLElement;
  const celda = (texto: string) =>
    screen.getByText(texto).className;

  it("reserva una celda propia y sin texto para la columna de acciones", () => {
    render(
      <InventarioList
        products={[producto(1, "Jabón de Avena", "JA000", [["Salta", 4]])]}
        sortBy="code"
      />
    );

    // Ocho columnas, en el orden del template: la última es la de acciones.
    expect(cabecera().children).toHaveLength(8);
    const acciones = cabecera().children[7] as HTMLElement;
    expect(acciones).toHaveAttribute("aria-hidden", "true");
    expect(acciones).toBeEmptyDOMElement();

    // El ancho de esa columna está fijado en el template, no lo decide el texto.
    expect(cabecera().className).toContain("_3.25rem]");
  });

  it("esconde categoría, precio, estado y stock por ancho, no por aplastarlas", () => {
    render(
      <InventarioList
        products={[producto(1, "Jabón de Avena", "JA000", [["Salta", 4]])]}
        sortBy="code"
      />
    );

    // Cada columna vuelve en su breakpoint: 2xl, lg, lg y xl.
    expect(celda("Categoría")).toContain("hidden 2xl:block");
    expect(celda("Precio")).toContain("hidden");
    expect(celda("Precio")).toContain("lg:block");
    expect(celda("Estado")).toContain("hidden");
    expect(celda("Estado")).toContain("lg:block");
    expect(celda("Stock por sucursal")).toContain("hidden");
    expect(celda("Stock por sucursal")).toContain("xl:block");

    // Las columnas que quedan en el tramo intermedio tienen ancho mínimo real.
    expect(cabecera().className).toContain("md:grid-cols-[2.75rem_minmax(0,1fr)_7rem_3.25rem]");
  });

  it("la fila sigue la misma agenda: precio y estado desde lg, sucursales desde xl", () => {
    const { container } = render(
      <InventarioList
        products={[producto(1, "Jabón de Avena", "JA000", [["Salta", 4]])]}
        sortBy="code"
      />
    );

    const fila = (container.querySelector("[data-acciones-menu]") as HTMLElement)
      .parentElement as HTMLElement;
    // La fila es la grilla del template y las acciones son una celda más de ella,
    // no un bloque por fuera que puede encimarse con la columna anterior.
    expect(fila.className).toContain("md:grid");
    expect(fila.className).toContain("md:grid-cols-[2.75rem_minmax(0,1fr)_7rem_3.25rem]");
    expect(Array.from(fila.children)).toContain(
      container.querySelector("[data-acciones-menu]")
    );
    expect(within(fila).getByText("Jabón de Avena")).toBeInTheDocument();

    const estado = screen.getByText("Stock bajo").parentElement as HTMLElement;
    expect(estado.className).toContain("md:hidden");
    expect(estado.className).toContain("lg:flex");

    const sucursales = screen.getByLabelText("Sucursales con stock");
    expect(sucursales.className).toContain("md:hidden");
    expect(sucursales.className).toContain("xl:flex");
  });
});
