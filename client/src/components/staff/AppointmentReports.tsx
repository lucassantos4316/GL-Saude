import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc";
import { useMemo, useState } from "react";
import {
  formatCurrency,
  formatShortDay,
  shiftDay,
  todayKey,
} from "./staffFormat";

const presets = [
  { id: "7", label: "7 dias", days: 7 },
  { id: "30", label: "30 dias", days: 30 },
  { id: "90", label: "90 dias", days: 90 },
] as const;

function percent(part: number, total: number) {
  if (!total) return "0%";
  return `${Math.round((part / total) * 100)}%`;
}

/**
 * Relatório de atendimentos. Equipe: toda a clínica selecionada.
 * Médico/profissional: apenas os próprios atendimentos.
 */
export function AppointmentReports({
  role,
  clinicId,
}: {
  role: "doctor" | "operator";
  clinicId?: string;
}) {
  const today = todayKey();
  const [from, setFrom] = useState(() => shiftDay(today, -29));
  const [to, setTo] = useState(today);
  const validRange = Boolean(from && to && from <= to);
  const report = trpc.staff.report.useQuery(
    { from, to, clinicId },
    { enabled: validRange }
  );
  const data = report.data;
  const maxDaily = useMemo(
    () => Math.max(1, ...(data?.by_day ?? []).map(day => day.total)),
    [data]
  );

  const totals = data?.totals;
  const cards = totals
    ? [
        { label: "Atendimentos", value: String(totals.total) },
        { label: "Concluídos", value: String(totals.completed) },
        {
          label: "Cancelamentos",
          value: `${totals.cancelled} (${percent(totals.cancelled, totals.total)})`,
        },
        { label: "Pacientes únicos", value: String(totals.unique_patients) },
        {
          label: "Recebido na clínica",
          value: formatCurrency(Number(data?.revenue.received ?? 0)),
        },
        {
          label: "A receber",
          value: formatCurrency(Number(data?.revenue.expected ?? 0)),
        },
      ]
    : [];

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-3xl font-bold tracking-tight">Relatórios</h2>
        <p className="mt-2 text-slate-600">
          {role === "doctor"
            ? "Indicadores dos seus atendimentos."
            : "Indicadores de atendimentos da clínica selecionada."}
        </p>
      </div>

      <Card className="border-0 shadow-sm">
        <CardContent className="flex flex-wrap items-end gap-4 p-5">
          <div className="space-y-2">
            <Label htmlFor="report-from">De</Label>
            <Input
              id="report-from"
              type="date"
              value={from}
              max={to}
              onChange={event => setFrom(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="report-to">Até</Label>
            <Input
              id="report-to"
              type="date"
              value={to}
              min={from}
              onChange={event => setTo(event.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {presets.map(preset => (
              <Button
                key={preset.id}
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setFrom(shiftDay(today, -(preset.days - 1)));
                  setTo(today);
                }}
              >
                {preset.label}
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>

      {!validRange && (
        <p className="text-sm text-red-700" role="alert">
          A data inicial deve ser anterior à final.
        </p>
      )}
      {report.isError && (
        <p className="rounded-xl bg-red-50 p-4 text-sm text-red-800" role="alert">
          {report.error.message}
        </p>
      )}
      {report.isLoading && validRange && (
        <p className="text-sm text-slate-600" role="status">
          Calculando indicadores…
        </p>
      )}

      {data && totals && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {cards.map(card => (
              <Card key={card.label} className="border-0 shadow-sm">
                <CardContent className="p-5">
                  <p className="text-sm text-slate-600">{card.label}</p>
                  <p className="mt-2 text-2xl font-bold">{card.value}</p>
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="border-0 shadow-sm">
              <CardHeader>
                <CardTitle className="text-lg">Distribuição</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                {[
                  ["Aguardando confirmação", totals.awaiting_confirmation],
                  ["Confirmados", totals.confirmed],
                  ["Concluídos", totals.completed],
                  ["Cancelados", totals.cancelled],
                  ["Presencial", totals.in_person],
                  ["Teleconsulta", totals.telehealth],
                  ["Particular", totals.private],
                  ["Convênio", totals.insurance],
                ].map(([label, value]) => (
                  <div
                    key={String(label)}
                    className="flex justify-between border-b border-slate-100 pb-2 last:border-0"
                  >
                    <span className="text-slate-600">{label}</span>
                    <span className="font-semibold">{value}</span>
                  </div>
                ))}
                <p className="pt-2 text-xs text-slate-500">
                  Reservas expiradas sem envio no período: {totals.expired}
                </p>
              </CardContent>
            </Card>

            <Card className="border-0 shadow-sm">
              <CardHeader>
                <CardTitle className="text-lg">Atendimentos por dia</CardTitle>
              </CardHeader>
              <CardContent>
                {data.by_day.length === 0 ? (
                  <p className="text-sm text-slate-600">
                    Nenhum atendimento no período.
                  </p>
                ) : (
                  <ul className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
                    {data.by_day.map(day => (
                      <li
                        key={day.date}
                        className="grid grid-cols-[3.5rem_1fr_2rem] items-center gap-2 text-sm"
                      >
                        <span className="text-slate-600">
                          {formatShortDay(day.date)}
                        </span>
                        <span
                          className="h-3 rounded-full bg-slate-100"
                          aria-hidden="true"
                        >
                          <span
                            className="block h-3 rounded-full bg-[#2563EB]"
                            style={{
                              width: `${(day.total / maxDaily) * 100}%`,
                            }}
                          />
                        </span>
                        <span className="text-right font-semibold">
                          {day.total}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>

          {role === "operator" && (
            <Card className="border-0 shadow-sm">
              <CardHeader>
                <CardTitle className="text-lg">Por profissional</CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto p-0">
                <table className="w-full min-w-[520px] text-sm">
                  <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-600">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Profissional</th>
                      <th className="px-4 py-3 font-semibold">Especialidade</th>
                      <th className="px-4 py-3 text-right font-semibold">Total</th>
                      <th className="px-4 py-3 text-right font-semibold">Concluídos</th>
                      <th className="px-4 py-3 text-right font-semibold">Cancelados</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.by_professional.length === 0 ? (
                      <tr>
                        <td className="px-4 py-4 text-slate-600" colSpan={5}>
                          Nenhum atendimento no período.
                        </td>
                      </tr>
                    ) : (
                      data.by_professional.map(row => (
                        <tr key={row.professional_id}>
                          <td className="px-4 py-3 font-medium">{row.name}</td>
                          <td className="px-4 py-3 text-slate-600">
                            {row.specialty}
                          </td>
                          <td className="px-4 py-3 text-right">{row.total}</td>
                          <td className="px-4 py-3 text-right">
                            {row.completed}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {row.cancelled}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
