"use client";

import { useState } from "react";
import Swal from "sweetalert2";
import { AltaClienteModal } from "./AltaClienteModal";

interface AddClienteButtonProps {
  /** Opcional: si no se pasa, refresca la página al terminar. */
  onAdd?: () => void;
}

export function AddClienteButton({ onAdd }: AddClienteButtonProps) {
  const [altaOpen, setAltaOpen] = useState(false);

  // El formulario es el modal del kit (`AltaClienteModal`); SweetAlert queda solo
  // para el aviso de alta, con el tema del sistema que ya aplica `globals.css`
  // (por eso no se pasan `background` ni `color`: como estilo inline, ganaban).
  const estiloSwal = {
    width: 'min(92vw, 22rem)',
    buttonsStyling: false,
    customClass: {
      popup: 'rounded-[22px]',
      confirmButton: 'btn btn-primary',
      cancelButton: 'btn btn-secondary',
    },
  };

  // Mismo cierre que antes del cambio de estética: refrescar la lista para que
  // llegue con la deuda ya recalculada por el servidor.
  const handleCreado = async (nombreCompleto: string) => {
    await Swal.fire({
      ...estiloSwal,
      title: "¡Cliente creado!",
      text: `${nombreCompleto} fue agregado`,
      icon: "success",
      timer: 1500,
      showConfirmButton: false,
    });
    if (onAdd) onAdd();
    else window.location.reload();
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setAltaOpen(true)}
        className="btn-fab fixed bottom-24 right-6 z-40"
        aria-label="Agregar cliente"
      >
        <svg
          className="w-6 h-6"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M12 4v16m8-8H4"
          />
        </svg>
        {/* El nombre visible repite el `aria-label` (WCAG 2.5.3). */}
        <span>Agregar cliente</span>
      </button>

      <AltaClienteModal
        open={altaOpen}
        onClose={() => setAltaOpen(false)}
        onCreado={handleCreado}
      />
    </>
  );
}
