/**
 * @jest-environment jsdom
 *
 * Alta de cliente (S8): modal del kit, sin SweetAlert para el formulario. La
 * regla de negocio no cambia: nombre y apellido obligatorios, y el alta la sigue
 * validando y guardando `createCustomer`. Al cerrar, el modal solo avisa.
 */
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { AltaClienteModal } from "./AltaClienteModal";
import { createCustomer } from "@/app/actions/customer";

jest.mock("@/app/actions/customer", () => ({
  createCustomer: jest.fn(),
}));

const mockCreateCustomer = createCustomer as jest.MockedFunction<typeof createCustomer>;

const renderModal = (props: Partial<Parameters<typeof AltaClienteModal>[0]> = {}) =>
  render(<AltaClienteModal open onClose={jest.fn()} onCreado={jest.fn()} {...props} />);

const completar = (name: string, surname: string) => {
  fireEvent.change(screen.getByLabelText("Nombre"), { target: { value: name } });
  fireEvent.change(screen.getByLabelText("Apellido"), { target: { value: surname } });
};

describe("AltaClienteModal", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCreateCustomer.mockResolvedValue({ success: true, data: {} } as never);
  });

  it("no llama al servidor si falta el nombre o el apellido", async () => {
    renderModal();

    fireEvent.click(screen.getByRole("button", { name: "Crear cliente" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Complete todos los campos");
    expect(mockCreateCustomer).not.toHaveBeenCalled();
  });

  it("crea el cliente con los datos del formulario y avisa al padre", async () => {
    const onCreado = jest.fn();
    const onClose = jest.fn();
    renderModal({ onCreado, onClose });

    completar("Ana", "Pérez");
    fireEvent.click(screen.getByRole("button", { name: "Crear cliente" }));

    await waitFor(() => {
      expect(mockCreateCustomer).toHaveBeenCalledWith({ name: "Ana", surname: "Pérez" });
    });
    expect(onCreado).toHaveBeenCalledWith("Ana Pérez");
    expect(onClose).toHaveBeenCalled();
  });

  it("muestra el error del servidor dentro del modal, sin cerrar", async () => {
    mockCreateCustomer.mockResolvedValue({ success: false, error: "Ya existe" } as never);
    const onCreado = jest.fn();
    renderModal({ onCreado });

    completar("Ana", "Pérez");
    fireEvent.click(screen.getByRole("button", { name: "Crear cliente" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Ya existe");
    expect(onCreado).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("se cierra con Escape y con Cancelar", () => {
    const onClose = jest.fn();
    renderModal({ onClose });

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(mockCreateCustomer).not.toHaveBeenCalled();
  });

  it("no se cierra al tocar el fondo (es un modal con datos)", () => {
    const onClose = jest.fn();
    renderModal({ onClose });

    fireEvent.click(screen.getByRole("dialog"));

    expect(onClose).not.toHaveBeenCalled();
  });
});
