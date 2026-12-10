"use client";

import { Download, Printer, TrendingDown, TrendingUp } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import type { GeneratedReport } from "@/application/reports/ports";
import { ScrollTable } from "@/components/ui/scroll-table";
import type { ReportPreset } from "@/domain/reports/report-metrics";

const currency = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
const formatPesos = (cents: number) => currency.format(cents / 100);

type DetailTab = "ingresos" | "pasajeros" | "viajes" | "vehiculos";

function DeltaBadge({ delta }: { delta: number | null }) {
  if (delta === null) {
    return <span className="text-ink-muted text-xs">Sin datos previos</span>;
  }
  const positive = delta >= 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-bold tabular-nums ${
        positive ? "bg-success-bg text-success-ink" : "bg-danger-bg text-danger-ink"
      }`}
    >
      {positive ? (
        <TrendingUp className="size-3" aria-hidden="true" />
      ) : (
        <TrendingDown className="size-3" aria-hidden="true" />
      )}
      {positive ? "+" : ""}
      {delta}% vs periodo anterior
    </span>
  );
}

export function ReportsView({ report }: { report: GeneratedReport }) {
  const router = useRouter();
  const [tab, setTab] = useState<DetailTab>("ingresos");
  const [customFrom, setCustomFrom] = useState(report.range.fromDateKey);
  const [customTo, setCustomTo] = useState(report.range.toDateKey);
  const [showCustom, setShowCustom] = useState(report.range.preset === "custom");

  function navigateWith(next: {
    preset: ReportPreset;
    from?: string;
    to?: string;
    dockId?: string | null;
  }) {
    const params = new URLSearchParams();
    params.set("preset", next.preset);
    if (next.preset === "custom" && next.from && next.to) {
      params.set("from", next.from);
      params.set("to", next.to);
    }
    const dock = next.dockId !== undefined ? next.dockId : report.scope.dockId;
    if (report.scope.canSelectDock && dock) {
      params.set("dockId", dock);
    }
    router.push(`/superadmin/reportes?${params.toString()}`);
  }

  const exportParams = new URLSearchParams({ preset: report.range.preset });
  if (report.range.preset === "custom") {
    exportParams.set("from", report.range.fromDateKey);
    exportParams.set("to", report.range.toDateKey);
  }
  if (report.scope.canSelectDock && report.scope.dockId) {
    exportParams.set("dockId", report.scope.dockId);
  }
  const exportUrl = `/api/superadmin/reportes/export.csv?${exportParams.toString()}`;

  const presets: Array<{ id: ReportPreset; label: string }> = [
    { id: "today", label: "Hoy" },
    { id: "7d", label: "Últimos 7 días" },
    { id: "month", label: "Este mes" },
    { id: "custom", label: "Otro periodo" },
  ];

  const tabs: Array<{ id: DetailTab; label: string }> = [
    { id: "ingresos", label: "Ingresos por día" },
    { id: "pasajeros", label: "Pasajeros por categoría" },
    { id: "viajes", label: "Viajes y ocupación" },
    { id: "vehiculos", label: "Vehículos en transbordador" },
  ];

  // Datos para gráfica de ingresos netos por día (si algún día tuvo más devoluciones que ventas, la barra queda en 0)
  const maxDayRevenue = Math.max(1, ...report.byDay.map((d) => Math.max(0, d.totalRevenueCents)));

  // Datos para gráfica de pasajeros por hora (05:00 a 22:00 o horas con actividad)
  const visibleHours = report.byHour.filter(
    (h) => (h.hour >= 6 && h.hour <= 22) || h.passengers > 0,
  );
  const maxHourPassengers = Math.max(1, ...visibleHours.map((h) => h.passengers));

  // Datos para barras apiladas por forma de pago (montos no negativos para la proporción visual)
  const positiveBalance = Math.max(0, report.kpis.balanceRevenueCents);
  const positiveCash = Math.max(0, report.kpis.cashTicketRevenueCents);
  const paymentTotal = positiveBalance + positiveCash + report.kpis.onlineTopUpCents;
  const paymentSegments = [
    {
      label: "Saldo (QR) neto",
      cents: report.kpis.balanceRevenueCents,
      barCents: positiveBalance,
      color: "var(--brand)",
      pct: paymentTotal > 0 ? Math.round((positiveBalance / paymentTotal) * 100) : 0,
    },
    {
      label: "Efectivo taquilla neto",
      cents: report.kpis.cashTicketRevenueCents,
      barCents: positiveCash,
      color: "var(--brand-accent)",
      pct: paymentTotal > 0 ? Math.round((positiveCash / paymentTotal) * 100) : 0,
    },
    {
      label: "Recargas en línea",
      cents: report.kpis.onlineTopUpCents,
      barCents: report.kpis.onlineTopUpCents,
      color: "var(--sea)",
      pct: paymentTotal > 0 ? Math.round((report.kpis.onlineTopUpCents / paymentTotal) * 100) : 0,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Encabezado y acciones */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-brand-accent text-xs font-bold tracking-wider uppercase">
            Análisis · {report.scope.dockName}
          </p>
          <h1 className="font-heading text-ink mt-0.5 text-2xl font-bold tracking-tight sm:text-3xl">
            Reportes
          </h1>
          <p className="text-ink-muted mt-0.5 text-sm">
            Periodo: <strong className="text-ink">{report.range.label}</strong> (
            {report.range.fromDateKey} a {report.range.toDateKey} · hora de México)
          </p>
        </div>

        <div className="flex flex-wrap gap-2 print:hidden">
          <a
            href={exportUrl}
            className="border-line-strong text-ink hover:bg-surface inline-flex min-h-11 items-center gap-2 rounded-xl border bg-white px-4 text-sm font-bold"
          >
            <Download className="size-4" aria-hidden="true" />
            Exportar CSV
          </a>
          <button
            type="button"
            onClick={() => window.print()}
            className="border-line-strong text-ink hover:bg-surface inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border bg-white px-4 text-sm font-bold"
          >
            <Printer className="size-4" aria-hidden="true" />
            Imprimir
          </button>
        </div>
      </header>

      {/* Barra de filtros */}
      <section
        aria-label="Filtros del reporte"
        className="border-line flex flex-col gap-3 rounded-2xl border bg-white p-4 shadow-xs print:hidden"
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1.5">
            <span className="text-ink block text-xs font-bold uppercase">Periodo</span>
            <div role="group" aria-label="Periodo del reporte" className="flex flex-wrap gap-1.5">
              {presets.map((p) => {
                const active =
                  p.id === "custom" ? showCustom : !showCustom && report.range.preset === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      if (p.id === "custom") {
                        setShowCustom(true);
                      } else {
                        setShowCustom(false);
                        navigateWith({ preset: p.id });
                      }
                    }}
                    className={`min-h-10 cursor-pointer rounded-full px-4 text-sm font-bold transition-colors ${
                      active
                        ? "bg-brand text-white"
                        : "border-line-strong text-ink hover:bg-surface border bg-white"
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          {report.scope.canSelectDock && (
            <div className="space-y-1.5">
              <label htmlFor="report-dock" className="text-ink block text-xs font-bold uppercase">
                Muelle
              </label>
              <select
                id="report-dock"
                value={report.scope.dockId ?? "ALL"}
                onChange={(e) =>
                  navigateWith({
                    preset: report.range.preset,
                    from: report.range.fromDateKey,
                    to: report.range.toDateKey,
                    dockId: e.target.value === "ALL" ? null : e.target.value,
                  })
                }
                className="border-line-strong text-ink min-h-10 rounded-xl border bg-white px-3 text-sm font-semibold"
              >
                <option value="ALL">Ambos muelles</option>
                {report.scope.docks.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {showCustom && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              navigateWith({ preset: "custom", from: customFrom, to: customTo });
            }}
            className="border-line flex flex-wrap items-end gap-3 border-t pt-3"
          >
            <div>
              <label htmlFor="report-from" className="text-ink block text-xs font-bold">
                Desde
              </label>
              <input
                id="report-from"
                type="date"
                required
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="border-line-strong text-ink mt-1 min-h-10 rounded-xl border bg-white px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="report-to" className="text-ink block text-xs font-bold">
                Hasta
              </label>
              <input
                id="report-to"
                type="date"
                required
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="border-line-strong text-ink mt-1 min-h-10 rounded-xl border bg-white px-3 text-sm"
              />
            </div>
            <button
              type="submit"
              className="bg-brand hover:bg-brand-hover min-h-10 cursor-pointer rounded-xl px-4 text-sm font-bold text-white"
            >
              Aplicar rango
            </button>
          </form>
        )}
      </section>

      {/* Tarjetas KPI */}
      <section
        aria-label="Indicadores principales"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <div className="border-line flex flex-col justify-between gap-2 rounded-2xl border bg-white p-4 shadow-xs">
          <div>
            <p className="text-ink-muted text-xs font-semibold">Pasajeros transportados</p>
            <p className="font-heading text-ink mt-1 text-3xl font-bold tabular-nums">
              {report.kpis.passengers.toLocaleString("es-MX")}
            </p>
            <p className="text-ink-muted mt-0.5 text-xs">
              + {report.kpis.vehicles.toLocaleString("es-MX")} vehículos en transbordador
            </p>
          </div>
          <DeltaBadge delta={report.kpis.passengersDeltaPct} />
        </div>

        <div className="border-line flex flex-col justify-between gap-2 rounded-2xl border bg-white p-4 shadow-xs">
          <div>
            <p className="text-ink-muted text-xs font-semibold">Ingreso neto</p>
            <p className="font-heading text-ink mt-1 text-3xl font-bold tabular-nums">
              {formatPesos(report.kpis.revenueCents)}
            </p>
            <p className="text-ink-muted mt-0.5 text-xs tabular-nums">
              Bruto {formatPesos(report.kpis.grossRevenueCents)} · Devoluciones −
              {formatPesos(report.kpis.refundsCents)}
            </p>
            <p className="text-ink-muted mt-0.5 text-xs tabular-nums">
              Saldo {formatPesos(report.kpis.balanceRevenueCents)} · Efectivo{" "}
              {formatPesos(report.kpis.cashTicketRevenueCents)}
            </p>
          </div>
          <DeltaBadge delta={report.kpis.revenueDeltaPct} />
        </div>

        <div className="border-line flex flex-col justify-between gap-2 rounded-2xl border bg-white p-4 shadow-xs">
          <div>
            <p className="text-ink-muted text-xs font-semibold">Viajes realizados</p>
            <p className="font-heading text-ink mt-1 text-3xl font-bold tabular-nums">
              {report.kpis.tripsCompleted.toLocaleString("es-MX")}
            </p>
            <p className="text-ink-muted mt-0.5 text-xs">
              {report.kpis.tripsCancelled}{" "}
              {report.kpis.tripsCancelled === 1 ? "salida cancelada" : "salidas canceladas"}
            </p>
          </div>
          <DeltaBadge delta={report.kpis.tripsDeltaPct} />
        </div>

        <div className="border-line flex flex-col justify-between gap-2 rounded-2xl border bg-white p-4 shadow-xs">
          <div>
            <p className="text-ink-muted text-xs font-semibold">Ocupación promedio</p>
            <p className="font-heading text-ink mt-1 text-3xl font-bold tabular-nums">
              {report.kpis.avgOccupancyPct} %
            </p>
            <p className="text-ink-muted mt-0.5 text-xs">
              {report.kpis.avgCrossingMinutes !== null
                ? `Cruce promedio: ${report.kpis.avgCrossingMinutes} min`
                : "Sin cruces finalizados en el rango"}
            </p>
          </div>
          <div className="text-ink-muted space-y-0.5 text-xs tabular-nums">
            <p>
              Devoluciones:{" "}
              <strong className="text-danger-ink">{formatPesos(report.kpis.refundsCents)}</strong>{" "}
              (Saldo {formatPesos(report.kpis.balanceRefundsCents)} · Efectivo{" "}
              {formatPesos(report.kpis.cashRefundsCents)})
            </p>
            {report.kpis.pendingCashRefundsCount > 0 && (
              <p className="text-warning-ink font-semibold">
                Pendientes de entregar en caja: {report.kpis.pendingCashRefundsCount} (
                {formatPesos(report.kpis.pendingCashRefundsCents)})
              </p>
            )}
            <p>
              Cancelados sin devolución: {report.kpis.cancelledWithoutRefundCount} (
              {formatPesos(report.kpis.cancelledWithoutRefundCents)})
            </p>
          </div>
        </div>
      </section>

      {/* Gráficas SVG propias + tablas equivalentes para lectores de pantalla */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* 1. Barras por día */}
        <section className="border-line flex flex-col gap-3 rounded-2xl border bg-white p-5 shadow-xs">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-heading text-ink text-lg font-bold">Ingresos netos por día</h2>
            <span className="text-ink-muted text-xs">Ventas menos devoluciones</span>
          </div>

          {report.byDay.length === 0 ? (
            <p className="text-ink-muted py-8 text-center text-sm">
              Sin ingresos registrados en este periodo.
            </p>
          ) : (
            <>
              <div className="overflow-x-auto">
                <svg
                  role="img"
                  aria-label="Gráfica de barras de ingresos diarios en pesos mexicanos"
                  viewBox={`0 0 ${Math.max(360, report.byDay.length * 56)} 200`}
                  className="h-52 w-full min-w-[320px]"
                >
                  {report.byDay.map((day, idx) => {
                    const barW = 32;
                    const gap = 24;
                    const x = 16 + idx * (barW + gap);
                    const positiveNet = Math.max(0, day.totalRevenueCents);
                    const totalH =
                      positiveNet > 0
                        ? Math.max(4, Math.round((positiveNet / maxDayRevenue) * 140))
                        : 2;
                    const posBalance = Math.max(0, day.balanceCents);
                    const posCash = Math.max(0, day.cashCents);
                    const posSum = posBalance + posCash;
                    const cashH = posSum > 0 ? Math.round((posCash / posSum) * totalH) : 0;
                    const balanceH = Math.max(0, totalH - cashH);
                    const yTop = 165 - totalH;
                    return (
                      <g key={day.dateKey}>
                        <rect
                          x={x}
                          y={yTop}
                          width={barW}
                          height={balanceH}
                          rx={4}
                          fill="var(--brand)"
                        >
                          <title>{`${day.label}: Saldo ${formatPesos(day.balanceCents)}`}</title>
                        </rect>
                        {cashH > 0 && (
                          <rect
                            x={x}
                            y={yTop + balanceH}
                            width={barW}
                            height={cashH}
                            rx={3}
                            fill="var(--sea)"
                          >
                            <title>{`${day.label}: Efectivo ${formatPesos(day.cashCents)}`}</title>
                          </rect>
                        )}
                        <text
                          x={x + barW / 2}
                          y={yTop - 5}
                          textAnchor="middle"
                          fontSize="10"
                          fontWeight="700"
                          fill="#0f2433"
                        >
                          ${Math.round(day.totalRevenueCents / 100)}
                        </text>
                        <text
                          x={x + barW / 2}
                          y={184}
                          textAnchor="middle"
                          fontSize="10"
                          fill="#4a5b68"
                        >
                          {day.dateKey.slice(5)}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
              <div className="text-ink-muted flex flex-wrap gap-4 text-xs">
                <span className="inline-flex items-center gap-1.5">
                  <span className="bg-brand inline-block size-3 rounded-sm" aria-hidden="true" />
                  Saldo (QR)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="bg-sea inline-block size-3 rounded-sm" aria-hidden="true" />
                  Efectivo taquilla
                </span>
              </div>
              <table className="sr-only">
                <caption>Tabla de ingresos por día</caption>
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th>Saldo QR neto</th>
                    <th>Efectivo neto</th>
                    <th>Ingreso bruto</th>
                    <th>Devoluciones</th>
                    <th>Ingreso neto</th>
                  </tr>
                </thead>
                <tbody>
                  {report.byDay.map((d) => (
                    <tr key={d.dateKey}>
                      <td>{d.dateKey}</td>
                      <td>{formatPesos(d.balanceCents)}</td>
                      <td>{formatPesos(d.cashCents)}</td>
                      <td>{formatPesos(d.grossRevenueCents)}</td>
                      <td>{formatPesos(d.refundsCents)}</td>
                      <td>{formatPesos(d.totalRevenueCents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </section>

        {/* 2. Barras por hora (horas pico) */}
        <section className="border-line flex flex-col gap-3 rounded-2xl border bg-white p-5 shadow-xs">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-heading text-ink text-lg font-bold">
              Pasajeros por hora (horas pico)
            </h2>
            <span className="text-ink-muted text-xs">Hora de México</span>
          </div>

          {report.peakHours.length === 0 ? (
            <p className="text-ink-muted py-8 text-center text-sm">
              Sin abordajes registrados por hora en este periodo.
            </p>
          ) : (
            <>
              <div className="overflow-x-auto">
                <svg
                  role="img"
                  aria-label="Gráfica de barras de pasajeros transportados por hora del día"
                  viewBox={`0 0 ${Math.max(360, visibleHours.length * 32)} 200`}
                  className="h-52 w-full min-w-[320px]"
                >
                  {visibleHours.map((h, idx) => {
                    const barW = 20;
                    const gap = 12;
                    const x = 12 + idx * (barW + gap);
                    const barH =
                      h.passengers > 0
                        ? Math.max(6, Math.round((h.passengers / maxHourPassengers) * 140))
                        : 2;
                    const y = 165 - barH;
                    const isPeak = report.peakHours[0]?.hour === h.hour;
                    return (
                      <g key={h.hour}>
                        <rect
                          x={x}
                          y={y}
                          width={barW}
                          height={barH}
                          rx={4}
                          fill={isPeak ? "var(--sun)" : "var(--brand-accent)"}
                        >
                          <title>{`${h.label}: ${h.passengers} pasajeros (${h.trips} salidas)`}</title>
                        </rect>
                        {h.passengers > 0 && (
                          <text
                            x={x + barW / 2}
                            y={y - 4}
                            textAnchor="middle"
                            fontSize="9"
                            fontWeight="700"
                            fill="#0f2433"
                          >
                            {h.passengers}
                          </text>
                        )}
                        <text
                          x={x + barW / 2}
                          y={184}
                          textAnchor="middle"
                          fontSize="9"
                          fill="#4a5b68"
                        >
                          {String(h.hour).padStart(2, "0")}h
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
              <div className="text-ink-muted flex flex-wrap items-center justify-between gap-2 text-xs">
                <span>
                  Hora pico:{" "}
                  <strong className="text-ink">
                    {report.peakHours[0].label} ({report.peakHours[0].passengers} pasajeros)
                  </strong>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="bg-sun inline-block size-3 rounded-sm" aria-hidden="true" />
                  Mayor demanda
                </span>
              </div>
              <table className="sr-only">
                <caption>Tabla de pasajeros por hora</caption>
                <thead>
                  <tr>
                    <th>Hora</th>
                    <th>Pasajeros</th>
                    <th>Salidas</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleHours.map((h) => (
                    <tr key={h.hour}>
                      <td>{h.label}</td>
                      <td>{h.passengers}</td>
                      <td>{h.trips}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </section>
      </div>

      {/* 3. Forma de pago (barra apilada SVG) + Por muelle */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="border-line flex flex-col gap-4 rounded-2xl border bg-white p-5 shadow-xs">
          <h2 className="font-heading text-ink text-lg font-bold">
            Distribución por forma de pago y recargas
          </h2>

          <svg
            role="img"
            aria-label="Barra apilada de distribución de ingresos por forma de pago"
            viewBox="0 0 400 32"
            className="h-8 w-full overflow-hidden rounded-xl"
          >
            {paymentTotal === 0 ? (
              <rect x={0} y={0} width={400} height={32} fill="#e4ebf0" />
            ) : (
              (() => {
                let offset = 0;
                return paymentSegments.map((seg) => {
                  const width = (seg.barCents / paymentTotal) * 400;
                  const x = offset;
                  offset += width;
                  return (
                    <rect key={seg.label} x={x} y={0} width={width} height={32} fill={seg.color}>
                      <title>{`${seg.label}: ${formatPesos(seg.cents)} (${seg.pct}%)`}</title>
                    </rect>
                  );
                });
              })()
            )}
          </svg>

          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
            {paymentSegments.map((seg) => (
              <div key={seg.label} className="bg-surface rounded-xl p-3">
                <dt className="text-ink-muted flex items-center gap-1.5 text-xs font-semibold">
                  <span
                    className="inline-block size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: seg.color }}
                    aria-hidden="true"
                  />
                  {seg.label}
                </dt>
                <dd className="font-heading text-ink mt-1 text-lg font-bold tabular-nums">
                  {formatPesos(seg.cents)}
                </dd>
                <span className="text-ink-muted text-xs tabular-nums">{seg.pct} %</span>
              </div>
            ))}
          </dl>

          <div className="border-line flex flex-col gap-1.5 border-t pt-3 text-xs">
            <div className="flex flex-wrap justify-between gap-2">
              <span className="text-ink-muted">
                Recargas en efectivo en taquilla:{" "}
                <strong className="text-ink tabular-nums">
                  {formatPesos(report.kpis.cashTopUpCents)}
                </strong>
              </span>
              <span className="text-ink-muted">
                Devoluciones totales:{" "}
                <strong className="text-danger-ink tabular-nums">
                  {formatPesos(report.kpis.refundsCents)}
                </strong>{" "}
                (Saldo {formatPesos(report.kpis.balanceRefundsCents)} · Efectivo{" "}
                {formatPesos(report.kpis.cashRefundsCents)})
              </span>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <span className="text-ink-muted tabular-nums">
                Cancelados sin devolución:{" "}
                <strong className="text-ink">
                  {report.kpis.cancelledWithoutRefundCount} (
                  {formatPesos(report.kpis.cancelledWithoutRefundCents)})
                </strong>
              </span>
              {report.kpis.pendingCashRefundsCount > 0 && (
                <span className="text-warning-ink font-semibold tabular-nums">
                  Efectivo pendiente de entregar: {report.kpis.pendingCashRefundsCount} (
                  {formatPesos(report.kpis.pendingCashRefundsCents)})
                </span>
              )}
            </div>
          </div>
        </section>

        <section className="border-line flex flex-col gap-3 rounded-2xl border bg-white p-5 shadow-xs">
          <h2 className="font-heading text-ink text-lg font-bold">
            Resumen por muelle (salidas desde ahí)
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-line text-ink-muted border-b text-left text-xs font-bold uppercase">
                  <th className="py-2 pr-3">Muelle</th>
                  <th className="py-2 pr-3 text-right">Pasajeros</th>
                  <th className="py-2 pr-3 text-right">Viajes</th>
                  <th className="py-2 text-right">Ingresos</th>
                </tr>
              </thead>
              <tbody className="divide-line divide-y">
                {report.byDock.map((dock) => (
                  <tr key={dock.dockId}>
                    <td className="text-ink py-2.5 pr-3 font-semibold">{dock.dockName}</td>
                    <td className="text-ink py-2.5 pr-3 text-right tabular-nums">
                      {dock.passengers.toLocaleString("es-MX")}
                    </td>
                    <td className="text-ink py-2.5 pr-3 text-right tabular-nums">
                      {dock.trips.toLocaleString("es-MX")}
                    </td>
                    <td className="text-ink py-2.5 text-right font-bold tabular-nums">
                      {formatPesos(dock.revenueCents)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Tabla de detalle con pestañas */}
      <section className="border-line flex flex-col gap-4 rounded-2xl border bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-heading text-ink text-xl font-bold">Detalle del periodo</h2>
          <div
            role="group"
            aria-label="Tipo de desglose"
            className="flex flex-wrap gap-1.5 print:hidden"
          >
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`min-h-10 cursor-pointer rounded-full px-3.5 text-xs font-bold transition-colors sm:text-sm ${
                  tab === t.id
                    ? "bg-brand text-white"
                    : "border-line-strong text-ink hover:bg-surface border bg-white"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <ScrollTable label="Detalle del periodo">
          {tab === "ingresos" && (
            <table className="w-full min-w-[720px] border-collapse text-sm">
              <thead>
                <tr className="border-line text-ink-muted border-b text-left text-xs font-bold uppercase">
                  <th className="py-2 pr-3">Día</th>
                  <th className="py-2 pr-3 text-right">Con saldo (neto)</th>
                  <th className="py-2 pr-3 text-right">Efectivo (neto)</th>
                  <th className="py-2 pr-3 text-right">Ingreso bruto</th>
                  <th className="py-2 pr-3 text-right">Devoluciones</th>
                  <th className="py-2 pr-3 text-right">Recargas en línea</th>
                  <th className="py-2 text-right">Ingreso neto</th>
                </tr>
              </thead>
              <tbody className="divide-line divide-y">
                {report.byDay.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-ink-muted py-6 text-center">
                      Sin movimientos registrados en este periodo.
                    </td>
                  </tr>
                ) : (
                  report.byDay.map((d) => (
                    <tr key={d.dateKey}>
                      <td className="text-ink py-2.5 pr-3 font-medium capitalize">{d.label}</td>
                      <td className="text-ink py-2.5 pr-3 text-right tabular-nums">
                        {formatPesos(d.balanceCents)}
                      </td>
                      <td className="text-ink py-2.5 pr-3 text-right tabular-nums">
                        {formatPesos(d.cashCents)}
                      </td>
                      <td className="text-ink py-2.5 pr-3 text-right tabular-nums">
                        {formatPesos(d.grossRevenueCents)}
                      </td>
                      <td className="text-danger-ink py-2.5 pr-3 text-right tabular-nums">
                        {d.refundsCents > 0 ? `−${formatPesos(d.refundsCents)}` : formatPesos(0)}
                      </td>
                      <td className="text-ink py-2.5 pr-3 text-right tabular-nums">
                        {formatPesos(d.onlineTopUpCents)}
                      </td>
                      <td className="text-ink py-2.5 text-right font-bold tabular-nums">
                        {formatPesos(d.totalRevenueCents)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {tab === "pasajeros" && (
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-line text-ink-muted border-b text-left text-xs font-bold uppercase">
                  <th className="py-2 pr-3">Categoría</th>
                  <th className="py-2 pr-3 text-right">Abordajes</th>
                  <th className="py-2 text-right">Ingresos</th>
                </tr>
              </thead>
              <tbody className="divide-line divide-y">
                {report.byCategory.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="text-ink-muted py-6 text-center">
                      Sin abordajes registrados en este periodo.
                    </td>
                  </tr>
                ) : (
                  report.byCategory.map((c) => (
                    <tr key={c.category}>
                      <td className="text-ink py-2.5 pr-3 font-semibold">{c.label}</td>
                      <td className="text-ink py-2.5 pr-3 text-right tabular-nums">
                        {c.count.toLocaleString("es-MX")}
                      </td>
                      <td className="text-ink py-2.5 text-right font-bold tabular-nums">
                        {formatPesos(c.revenueCents)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {tab === "viajes" && (
            <table className="w-full min-w-[540px] border-collapse text-sm">
              <thead>
                <tr className="border-line text-ink-muted border-b text-left text-xs font-bold uppercase">
                  <th className="py-2 pr-3">Día</th>
                  <th className="py-2 pr-3 text-right">Pasajeros</th>
                  <th className="py-2 pr-3 text-right">Salidas</th>
                  <th className="py-2 pr-3 text-right">Canceladas</th>
                  <th className="py-2 text-right">Ocupación promedio</th>
                </tr>
              </thead>
              <tbody className="divide-line divide-y">
                {report.byDay.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-ink-muted py-6 text-center">
                      Sin viajes registrados en este periodo.
                    </td>
                  </tr>
                ) : (
                  report.byDay.map((d) => (
                    <tr key={d.dateKey}>
                      <td className="text-ink py-2.5 pr-3 font-medium capitalize">{d.label}</td>
                      <td className="text-ink py-2.5 pr-3 text-right tabular-nums">
                        {d.passengers.toLocaleString("es-MX")}
                      </td>
                      <td className="text-ink py-2.5 pr-3 text-right tabular-nums">{d.trips}</td>
                      <td className="text-ink py-2.5 pr-3 text-right tabular-nums">
                        {d.cancelledTrips}
                      </td>
                      <td className="text-ink py-2.5 text-right font-bold tabular-nums">
                        {d.avgOccupancyPct} %
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {tab === "vehiculos" && (
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-line text-ink-muted border-b text-left text-xs font-bold uppercase">
                  <th className="py-2 pr-3">Tipo de vehículo</th>
                  <th className="py-2 pr-3 text-right">Cruces</th>
                  <th className="py-2 text-right">Ingresos</th>
                </tr>
              </thead>
              <tbody className="divide-line divide-y">
                {report.byVehicleType.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="text-ink-muted py-6 text-center">
                      Sin cruces de vehículos en transbordador durante este periodo.
                    </td>
                  </tr>
                ) : (
                  report.byVehicleType.map((v) => (
                    <tr key={v.vehicleTypeName}>
                      <td className="text-ink py-2.5 pr-3 font-semibold">{v.vehicleTypeName}</td>
                      <td className="text-ink py-2.5 pr-3 text-right tabular-nums">
                        {v.count.toLocaleString("es-MX")}
                      </td>
                      <td className="text-ink py-2.5 text-right font-bold tabular-nums">
                        {formatPesos(v.revenueCents)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </ScrollTable>
      </section>
    </div>
  );
}
