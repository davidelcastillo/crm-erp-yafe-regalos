// src/components/ui/BranchManager.tsx
"use client";

import { useState } from "react";
import Link from "next/link";
import {
  createBranch,
  updateBranch,
  deleteBranch,
  getBranches,
} from "@/app/actions/branch";
import { BRANCH_STATUS_TONES } from "@/lib/status-tones";
import type {
  CreateBranchValues,
  UpdateBranchValues,
} from "@/lib/validations/branch";
import Swal from "sweetalert2";

interface Branch {
  id: number;
  name: string;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  isActive: boolean;
  isPublic: boolean;
  code?: string | null;
}

interface BranchForm {
  name: string;
  address: string;
  phone: string;
  email: string;
  isActive: boolean;
  isPublic: boolean;
  code: string;
}

type Mode = "list" | "create" | "edit";

const EMPTY_FORM: BranchForm = {
  name: "",
  address: "",
  phone: "",
  email: "",
  isActive: true,
  isPublic: false,
  code: "",
};

// 16px (`text-base`) es obligatorio: por debajo, iOS hace zoom al enfocar.
const INPUT_CLASS =
  "w-full min-h-[44px] px-4 py-3 bg-surface-soft rounded-xl text-base text-ink focus:outline-none focus:ring-2 focus:ring-accent/30";

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/**
 * Lista y formulario de sucursales. La página que lo hospeda puede tener su
 * propia acción primaria en el encabezado (v2): en ese caso pasa
 * `createRequest` con un número que cambia en cada clic, y el alta que ya vive
 * acá se abre sola. Sin ese prop, el componente dibuja su propio botón, como en
 * `/sucursales/[id]`.
 */
export function BranchManager({
  branches,
  createRequest,
}: {
  branches: Branch[];
  createRequest?: number;
}) {
  const [mode, setMode] = useState<Mode>("list");
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Local optimistic copy so the UI can refresh without a full reload.
  const [list, setList] = useState<Branch[]>(branches);
  const [prevBranches, setPrevBranches] = useState<Branch[]>(branches);
  if (prevBranches !== branches) {
    setPrevBranches(branches);
    setList(branches);
  }

  // El encabezado de la página pide el alta con un número que cambia en cada
  // clic: al verlo distinto se abre el mismo formulario de siempre. Se deriva
  // en el render, como la copia de arriba, para no encadenar renders desde un
  // efecto. Depende solo del pedido, no de `mode`, para no reabrirlo.
  const [pedidoAtendido, setPedidoAtendido] = useState(createRequest);
  if (createRequest !== pedidoAtendido) {
    setPedidoAtendido(createRequest);
    if (createRequest) {
      setForm(EMPTY_FORM);
      setMode("create");
      setError(null);
    }
  }

  function openCreate() {
    setForm(EMPTY_FORM);
    setMode("create");
    setError(null);
  }

  function openEdit(branch: Branch) {
    setForm({
      name: branch.name,
      address: branch.address ?? "",
      phone: branch.phone ?? "",
      email: branch.email ?? "",
      isActive: branch.isActive,
      isPublic: branch.isPublic,
      code: branch.code ?? "",
    });
    setEditingId(branch.id);
    setMode("edit");
    setError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    const payload: Partial<CreateBranchValues> = {
      name: form.name.trim(),
      address: form.address?.trim() || null,
      phone: form.phone?.trim() || null,
      email: form.email?.trim() || null,
      isActive: form.isActive,
      isPublic: form.isPublic,
      ...(mode === "create" && { code: form.code.trim() }),
    };

    let result;
    if (mode === "create") {
      result = await createBranch(payload as unknown as CreateBranchValues);
    } else if (mode === "edit" && editingId !== null) {
      result = await updateBranch({ ...payload, id: editingId } as unknown as UpdateBranchValues);
    } else {
      setSubmitting(false);
      return;
    }

    if (result.success) {
      if (mode === "create" && result.data && "credentials" in result.data) {
        const { branch, credentials } = result.data;
        await Swal.fire({
          title: "Sucursal creada",
          html: `
            <div style="text-align:left;font-size:15px;line-height:1.5;color:#222222;">
              <p style="margin:0 0 12px;">
                La sucursal <strong>${escapeHtml(branch.name)}</strong> se creó correctamente.
              </p>
              <div style="background:#f8f8f8;border-radius:12px;padding:14px;margin-bottom:12px;">
                <p style="margin:0 0 4px;font-size:13px;color:#6a6a6a;">Email de acceso</p>
                <p style="margin:0 0 12px;font-weight:600;color:#222222;word-break:break-all;">${escapeHtml(credentials.email)}</p>
                <p style="margin:0 0 4px;font-size:13px;color:#6a6a6a;">Contraseña temporal</p>
                <p style="margin:0;font-weight:700;color:#222222;word-break:break-all;">${escapeHtml(credentials.password)}</p>
              </div>
              <p style="margin:0;font-size:13px;color:#c13515;">
                Esta contraseña se muestra una sola vez. Cópiala y guárdala antes de cerrar.
              </p>
            </div>
          `,
          icon: "success",
          confirmButtonColor: "var(--palette-brand-action)",
          confirmButtonText: "Entendido",
        });
        const refreshed = await getBranches();
        if (refreshed.success && refreshed.data) {
          setList(refreshed.data);
        }
        setMode("list");
        setSubmitting(false);
        return;
      }
      window.location.reload();
      return;
    }

    if (mode === "create" && result.error === "DUPLICATE_CODE") {
      setError("Ya existe una sucursal con ese código");
    } else {
      setError(result.error ?? "Error al guardar la sucursal");
    }
    setSubmitting(false);
  }

  async function handleDelete(id: number) {
    setSubmitting(true);
    setError(null);
    const result = await deleteBranch({ id });
    if (result.success) {
      const next = list.filter((b) => b.id !== id);
      setList(next);
    } else {
      setError(result.error ?? "Error al eliminar la sucursal");
    }
    setSubmitting(false);
  }

  // ---- Create/Edit Form ----
  if (mode === "create" || mode === "edit") {
    return (
      <div className="max-w-lg">
        <div className="min-w-0">
          <div className="mb-5">
            <h2 className="text-xl font-semibold text-ink">
              {mode === "create" ? "Nueva sucursal" : "Editar sucursal"}
            </h2>
          </div>

          {error && (
            <div className="mb-4 bg-negative/10 border border-negative/30 rounded-lg p-3 text-negative text-sm">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="sucursal-nombre"
                className="block text-sm font-medium text-ink mb-1"
              >
                Nombre
              </label>
              <input
                id="sucursal-nombre"
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
                maxLength={255}
                className={INPUT_CLASS}
                placeholder="Nombre de la sucursal"
              />
            </div>

            {mode === "create" && (
              <div>
                <label
                  htmlFor="sucursal-codigo"
                  className="block text-sm font-medium text-ink mb-1"
                >
                  Código
                </label>
                <input
                  id="sucursal-codigo"
                  type="text"
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value })}
                  required
                  maxLength={10}
                  className={INPUT_CLASS}
                  placeholder="Ej. CEN"
                />
                <p className="mt-1 text-xs text-ink-muted">
                  2-10 letras o números. Se usa para el portal de la sucursal.
                </p>
              </div>
            )}

            <div>
              <label
                htmlFor="sucursal-direccion"
                className="block text-sm font-medium text-ink mb-1"
              >
                Dirección
              </label>
              <input
                id="sucursal-direccion"
                type="text"
                value={form.address ?? ""}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                maxLength={500}
                className={INPUT_CLASS}
                placeholder="Dirección (opcional)"
              />
            </div>

            <div>
              <label
                htmlFor="sucursal-telefono"
                className="block text-sm font-medium text-ink mb-1"
              >
                Teléfono
              </label>
              <input
                id="sucursal-telefono"
                type="text"
                value={form.phone ?? ""}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                maxLength={50}
                className={INPUT_CLASS}
                placeholder="Teléfono (opcional)"
              />
            </div>

            <div>
              <label
                htmlFor="sucursal-email"
                className="block text-sm font-medium text-ink mb-1"
              >
                Email
              </label>
              <input
                id="sucursal-email"
                type="email"
                value={form.email ?? ""}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                maxLength={255}
                className={INPUT_CLASS}
                placeholder="email@ejemplo.com (opcional)"
              />
            </div>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                className="w-5 h-5 rounded"
              />
              <span className="text-sm text-ink">Sucursal activa</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isPublic}
                onChange={(e) => setForm({ ...form, isPublic: e.target.checked })}
                className="w-5 h-5 rounded"
              />
              <span className="text-sm text-ink">Sucursal pública</span>
            </label>

            {/* En celular los botones van apilados: uno al lado del otro no entran. */}
            <div className="flex flex-col gap-3 pt-2 sm:flex-row">
              <button
                type="submit"
                disabled={submitting}
                className="btn btn-primary flex-1"
              >
                {submitting ? "Guardando..." : "Guardar"}
              </button>
              <button
                type="button"
                onClick={() => setMode("list")}
                disabled={submitting}
                className="btn btn-secondary"
              >
                Cancelar
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  // ---- List View ----
  return (
    <div>
      {/* Con acción propia (sin `createRequest`) el botón va acá, arriba de la
          lista: la página que pasa el pedido ya la tiene en su encabezado. */}
      {createRequest === undefined && (
        <div className="mb-4 flex sm:justify-end">
          <button
            onClick={openCreate}
            className="btn btn-primary w-full sm:w-auto"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            Nueva sucursal
          </button>
        </div>
      )}

      {error && (
        <div className="mb-4 bg-negative/10 border border-negative/30 rounded-lg p-3 text-negative text-sm">
          {error}
        </div>
      )}

      {list.length === 0 ? (
        <div className="text-center py-12 text-ink-muted">
          <p>No hay sucursales registradas</p>
          <p className="mt-2 text-sm">Crea tu primera sucursal para empezar</p>
        </div>
      ) : (
        // Grilla del kit: 1 columna en el celular, 2 desde `md` y 3 desde `xl`.
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 md:gap-5 xl:grid-cols-3">
          {list.map((branch) => (
            <li
              key={branch.id}
              // Borde de 1 px y ningún sombreado: borde o sombra, nunca las dos.
              className="flex min-w-0 flex-col gap-3 rounded-[18px] border border-hairline bg-surface p-4 md:p-5"
            >
              {/* Encabezado de la tarjeta: ícono del local, nombre y edición. */}
              <div className="flex items-start gap-3">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-brand-rosa text-ink">
                  <svg
                    className="h-6 w-6"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M3 9l2-5h14l2 5z M4 9v11h16V9 M10 20v-5h4v5" />
                  </svg>
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="truncate font-display text-xl italic text-ink">
                    {branch.name}
                  </h2>
                  <p className="truncate text-sm text-ink-muted">
                    {branch.code ? `Código ${branch.code}` : "Sin código"}
                  </p>
                </div>
                <button
                  onClick={() => openEdit(branch)}
                  aria-label={`Editar ${branch.name}`}
                  className="-mr-2 -mt-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink transition-colors hover:bg-surface-strong"
                >
                  <svg
                    className="h-5 w-5"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M4 20h4L19 9l-4-4L4 16z M13 7l4 4" />
                  </svg>
                </button>
              </div>

              {/* Estado: las tres marcas que la lista ya tenía, cada una con su
                  palabra (el color no es el único portador del estado). */}
              <div className="flex flex-wrap gap-1.5">
                {branch.id === 1 && (
                  <span
                    className="rounded-full px-2.5 py-1 text-xs font-medium"
                    style={{
                      backgroundColor: BRANCH_STATUS_TONES.principal.background,
                      color: BRANCH_STATUS_TONES.principal.color,
                    }}
                  >
                    {BRANCH_STATUS_TONES.principal.label}
                  </span>
                )}
                {!branch.isActive && (
                  <span
                    className="rounded-full px-2.5 py-1 text-xs"
                    style={{
                      backgroundColor: BRANCH_STATUS_TONES.inactive.background,
                      color: BRANCH_STATUS_TONES.inactive.color,
                    }}
                  >
                    {BRANCH_STATUS_TONES.inactive.label}
                  </span>
                )}
                {branch.isPublic === true && (
                  <span
                    className="rounded-full px-2.5 py-1 text-[11px] font-semibold"
                    style={{
                      backgroundColor: BRANCH_STATUS_TONES.public.background,
                      color: BRANCH_STATUS_TONES.public.color,
                    }}
                  >
                    {BRANCH_STATUS_TONES.public.label}
                  </span>
                )}
              </div>

              {/* Datos: dirección, teléfono y email con el ícono del kit. Son
                  `p` y no `li`: la tarjeta ya es el ítem de la lista. */}
              <div className="flex flex-col gap-1.5 text-sm">
                {branch.address && (
                  <p className="flex items-center gap-2">
                    <svg
                      className="h-4 w-4 shrink-0 text-ink-muted"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11z M12 8a2 2 0 1 0 0 4a2 2 0 1 0 0-4z" />
                    </svg>
                    <span className="truncate">{branch.address}</span>
                  </p>
                )}
                {branch.phone && (
                  <p className="flex items-center gap-2">
                    <svg
                      className="h-4 w-4 shrink-0 text-ink-muted"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M3 5a2 2 0 012-2h2l2 5-2 1a11 11 0 006 6l1-2 5 2v2a2 2 0 01-2 2A16 16 0 013 5z" />
                    </svg>
                    <span className="truncate">{branch.phone}</span>
                  </p>
                )}
                {branch.email && (
                  <p className="flex items-center gap-2">
                    <svg
                      className="h-4 w-4 shrink-0 text-ink-muted"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M4 6h16v12H4z M4 7l8 6 8-6" />
                    </svg>
                    <span className="truncate">{branch.email}</span>
                  </p>
                )}
              </div>

              {/* Acciones de la tarjeta: el portal público y lo destructivo.
                  Envuelven en celular chico, sin scroll horizontal. */}
              <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
                <Link
                  href={`/sucursal/${branch.id}/inventory`}
                  aria-label={`Ver portal de ${branch.name}`}
                  className="btn btn-secondary min-h-10 flex-1 px-3.5 text-sm sm:flex-none"
                >
                  Portal
                </Link>

                {branch.id !== 1 && (
                  <button
                    onClick={() => {
                      Swal.fire({
                        title: "Eliminar sucursal",
                        text: "¿Estás seguro de que deseas eliminar esta sucursal? Esta acción no se puede deshacer.",
                        icon: "warning",
                        showCancelButton: true,
                        confirmButtonColor: "var(--palette-brand-action)",
                        cancelButtonColor: "var(--palette-secondary-gray)",
                        confirmButtonText: "Sí, eliminar",
                        cancelButtonText: "Cancelar",
                      }).then((result) => {
                        if (result.isConfirmed) {
                          handleDelete(branch.id);
                        }
                      });
                    }}
                    aria-label={`Eliminar ${branch.name}`}
                    className="btn btn-danger btn-icon"
                  >
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}