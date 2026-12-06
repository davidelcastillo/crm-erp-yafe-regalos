/**
 * @jest-environment jsdom
 *
 * Pantalla de taxonomías (T2): la lista de canales de venta muestra también los
 * inactivos —si no, no habría forma de reactivarlos—, el alta usa
 * `createCanalVenta` y el interruptor usa `setCanalVentaActive`.
 *
 * Refs: odd/tasks/centralizar-sucursales-y-canales.md (T2, S2-S3).
 */
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { TaxonomiasModal } from "./TaxonomiasModal";
import {
  createCanalVenta,
  getCanalesVenta,
  setCanalVentaActive,
} from "@/app/actions/prendaTaxonomy";

jest.mock("@/app/actions/prendaTaxonomy", () => ({
  createCanalVenta: jest.fn(),
  getCanalesVenta: jest.fn(),
  setCanalVentaActive: jest.fn(),
}));

const mockGet = getCanalesVenta as jest.MockedFunction<typeof getCanalesVenta>;
const mockCreate = createCanalVenta as jest.MockedFunction<typeof createCanalVenta>;
const mockSetActive = setCanalVentaActive as jest.MockedFunction<
  typeof setCanalVentaActive
>;

const canales = [
  { id: 1, name: "Instagram", active: false },
  { id: 2, name: "Local", active: true },
];

function renderModal() {
  const onClose = jest.fn();
  const view = render(<TaxonomiasModal open onClose={onClose} />);
  return { ...view, onClose };
}

beforeEach(() => jest.clearAllMocks());

it("lista los canales activos y los inactivos al abrir", async () => {
  mockGet.mockResolvedValue({ success: true, data: canales });

  renderModal();

  expect(await screen.findByText("Instagram")).toBeInTheDocument();
  expect(screen.getByText("Local")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Activar Instagram" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Desactivar Local" })).toBeInTheDocument();
});

it("crea un canal y lo suma a la lista", async () => {
  mockGet
    .mockResolvedValueOnce({ success: true, data: [] })
    .mockResolvedValueOnce({
      success: true,
      data: [{ id: 3, name: "TikTok", active: true }],
    });
  mockCreate.mockResolvedValue({
    success: true,
    data: { id: 3, name: "TikTok" },
  });

  renderModal();
  // La carga va diferida (setTimeout 0): primero esperar el listado vacío.
  await screen.findByText("Todavía no hay canales cargados.");

  fireEvent.change(screen.getByLabelText("Nombre del canal"), {
    target: { value: "  TikTok  " },
  });
  fireEvent.click(screen.getByRole("button", { name: "Crear canal" }));

  await waitFor(() =>
    expect(mockCreate).toHaveBeenCalledWith({ name: "TikTok" })
  );
  expect(await screen.findByText("TikTok")).toBeInTheDocument();
  expect(screen.getByLabelText("Nombre del canal")).toHaveValue("");
});

it("desactiva un canal activo sin sacarlo de la lista", async () => {
  mockGet.mockResolvedValue({ success: true, data: canales });
  mockSetActive.mockResolvedValue({
    success: true,
    data: { id: 2, active: false },
  });

  renderModal();

  fireEvent.click(await screen.findByRole("button", { name: "Desactivar Local" }));

  await waitFor(() =>
    expect(mockSetActive).toHaveBeenCalledWith({ id: 2, active: false })
  );
  expect(
    await screen.findByRole("button", { name: "Activar Local" })
  ).toBeInTheDocument();
});

it("muestra el error del servidor cuando el alta falla", async () => {
  mockGet.mockResolvedValue({ success: true, data: [] });
  mockCreate.mockResolvedValue({
    success: false,
    error: "Ya existe un canal de venta con ese nombre",
  });

  renderModal();
  await screen.findByText("Todavía no hay canales cargados.");

  fireEvent.change(screen.getByLabelText("Nombre del canal"), {
    target: { value: "Local" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Crear canal" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("Ya existe");
});
