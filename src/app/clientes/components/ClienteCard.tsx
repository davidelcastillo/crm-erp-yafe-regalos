"use client";

import { useState } from "react";
import { Customer } from "@prisma/client";
import { getCustomerHistory } from "@/app/actions/customer";
import { RegistrarPagoModal } from "./RegistrarPagoModal";
import { formatearMonto, formatearNumero } from "@/lib/format";

interface Sale {
  id: number;
  date: string;
  totalAmount: number;
  amountPaid: number;
  pendingBalance: number;
}

interface Payment {
  id: number;
  date: string;
  amount: number;
}

interface CustomerHistory {
  sales: Sale[];
  payments: Payment[];
}

interface ClienteCardProps {
  customer: Customer;
}

export function ClienteCard({ customer }: ClienteCardProps) {
  const [showHistory, setShowHistory] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyData, setHistoryData] = useState<CustomerHistory | null>(null);
  const [activeTab, setActiveTab] = useState<"sales" | "payments">("sales");
  const [pagoOpen, setPagoOpen] = useState(false);

  const balance = Number(customer.totalBalance);
  const hasDebt = balance > 0;

  // Load history when expanded
  const handleToggleHistory = async () => {
    if (!showHistory && !historyData) {
      setLoadingHistory(true);
      const result = await getCustomerHistory({ customerId: customer.id });
      if (result.success && result.data) {
        setHistoryData(result.data as unknown as CustomerHistory);
      }
      setLoadingHistory(false);
    }
    setShowHistory(!showHistory);
  };

  // El pago lo registra `RegistrarPagoModal`; acá solo se refresca la lista,
  // que es un Server Component con la deuda ya recalculada.
  const handlePaid = () => {
    window.location.reload();
  };

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    return date.toLocaleDateString("es-AR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  };

  return (
    <div className="rounded-2xl border border-hairline bg-surface p-4">
      <div className="flex justify-between items-start gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold text-ink break-words">
            {customer.name} {customer.surname}
          </h3>
          <p className="text-sm text-ink-muted">
            Deuda:{" "}
            <span
              className={`font-medium tabular-nums ${
                hasDebt ? "text-negative" : "text-positive"
              }`}
            >
              {formatearMonto(balance)}
            </span>
          </p>
        </div>
        {/* Badge del kit: texto sobre el pastel, y el estado siempre con palabra. */}
        <div
          className={`shrink-0 inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${
            hasDebt
              ? "bg-error-surface text-negative"
              : "bg-positive-surface text-positive"
          }`}
        >
          {hasDebt ? "Deudor" : "Al día"}
        </div>
      </div>

      <div className="flex flex-wrap gap-2 mt-3 pt-3 border-t border-hairline">
        <button
          type="button"
          onClick={handleToggleHistory}
          disabled={loadingHistory}
          className="btn btn-secondary flex-1 whitespace-nowrap"
        >
          {loadingHistory ? "Cargando..." : showHistory ? "Ocultar" : "Ver Historial"}
        </button>
        {hasDebt && (
          <button
            type="button"
            onClick={() => setPagoOpen(true)}
            className="btn btn-primary flex-1 whitespace-nowrap"
          >
            Registrar Pago
          </button>
        )}
      </div>

      {/* El detalle se abre sobre crema, como el v2: el blanco es la tarjeta. */}
      {showHistory && historyData && (
        <div className="mt-3 rounded-2xl border border-hairline bg-background p-3">
          {/* Control segmentado del kit: riel hundido y el elegido en blanco. */}
          <div
            className="mb-3 flex gap-1 rounded-xl bg-surface-track p-1"
            role="group"
            aria-label="Historial del cliente"
          >
            <button
              type="button"
              onClick={() => setActiveTab("sales")}
              aria-pressed={activeTab === "sales"}
              className={`min-h-9 flex-1 rounded-[10px] text-sm font-semibold transition-colors touch-manipulation ${
                activeTab === "sales"
                  ? "bg-surface text-ink ring-1 ring-hairline"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              Ventas ({formatearNumero(historyData.sales.length)})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("payments")}
              aria-pressed={activeTab === "payments"}
              className={`min-h-9 flex-1 rounded-[10px] text-sm font-semibold transition-colors touch-manipulation ${
                activeTab === "payments"
                  ? "bg-surface text-ink ring-1 ring-hairline"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              Pagos ({formatearNumero(historyData.payments.length)})
            </button>
          </div>

          {activeTab === "sales" && (
            <div className="divide-y divide-hairline max-h-48 overflow-y-auto">
              {historyData.sales.length === 0 ? (
                <p className="text-sm text-ink-muted text-center py-2">
                  Sin ventas registradas
                </p>
              ) : (
                historyData.sales.map((sale) => (
                  <div key={sale.id} className="py-2 text-sm">
                    <div className="flex justify-between items-center gap-2">
                      <span className="text-ink-muted">{formatDate(sale.date)}</span>
                      <span className="font-medium tabular-nums shrink-0">
                        {formatearMonto(sale.totalAmount)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center gap-2 text-xs text-ink-muted">
                      <span className="tabular-nums">
                        Pagado: {formatearMonto(sale.amountPaid)}
                      </span>
                      <span
                        className={`shrink-0 tabular-nums ${
                          sale.pendingBalance > 0
                            ? "text-negative"
                            : "text-positive"
                        }`}
                      >
                        Pendiente: {formatearMonto(sale.pendingBalance)}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === "payments" && (
            <div className="divide-y divide-hairline max-h-48 overflow-y-auto">
              {historyData.payments.length === 0 ? (
                <p className="text-sm text-ink-muted text-center py-2">
                  Sin pagos registrados
                </p>
              ) : (
                historyData.payments.map((payment) => (
                  <div
                    key={payment.id}
                    className="py-2 text-sm flex justify-between items-center gap-2"
                  >
                    <span className="text-ink-muted">
                      {formatDate(payment.date)}
                    </span>
                    <span className="font-medium tabular-nums text-positive shrink-0">
                      +{formatearMonto(payment.amount)}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      <RegistrarPagoModal
        open={pagoOpen}
        customer={customer}
        onClose={() => setPagoOpen(false)}
        onPaid={handlePaid}
      />
    </div>
  );
}
