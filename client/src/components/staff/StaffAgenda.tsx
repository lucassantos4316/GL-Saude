import { StaffAppointmentActions } from "@/components/StaffAppointmentActions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { appointmentStatusLabel } from "@/lib/appointmentStatus";
import { trpc } from "@/lib/trpc";
import { CalendarDays, Phone, RefreshCw } from "lucide-react";
import { useMemo, useState } from "react";
import {
  DEFAULT_TIMEZONE,
  dayKey,
  formatDayHeading,
  formatPhone,
  formatTime,
  shiftDay,
  todayKey,
} from "./staffFormat";

type Period = "today" | "week" | "month" | "past";
type StatusFilter =
  | "active"
  | "pending_payment"
  | "confirmed"
  | "completed"
  | "cancelled"
  | "all";

const periodLabels: Record<Period, string> = {
  today: "Hoje",
  week: "Próximos 7 dias",
  month: "Próximos 30 dias",
  past: "Últimos 30 dias",
};

const statusFilterLabels: Record<StatusFilter, string> = {
  active: "Em aberto (aguardando e confirmados)",
  pending_payment: "Aguardando confirmação",
  confirmed: "Confirmados",
  completed: "Concluídos",
  cancelled: "Cancelados",
  all: "Todos",
};

const statusTone: Record<string, string> = {
  held: "bg-slate-100 text-slate-700",
  pending_payment: "bg-amber-100 text-amber-900",
  confirmed: "bg-emerald-100 text-emerald-900",
  completed: "bg-blue-100 text-blue-900",
  cancelled: "bg-red-100 text-red-900",
  expired: "bg-slate-100 text-slate-500",
};

function periodRange(period: Period, timezone: string) {
  const today = todayKey(timezone);
  const shift = (days: number) => shiftDay(today, days);
  switch (period) {
    case "today":
      return { from: today, to: today };
    case "week":
      return { from: today, to: shift(6) };
    case "month":
      return { from: today, to: shift(29) };
    case "past":
      return { from: shift(-30), to: shift(-1) };
  }
}

export function StaffAgenda({
  role,
  clinicId,
}: {
  role: "doctor" | "operator";
  clinicId?: string;
}) {
  const [period, setPeriod] = useState<Period>("week");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("active");
  const [professionalFilter, setProfessionalFilter] = useState("all");
  const timezone = DEFAULT_TIMEZONE;

  const doctorAgenda = trpc.doctor.agenda.useQuery(undefined, {
    enabled: role === "doctor",
  });
  const operatorAgenda = trpc.operator.clinicAgenda.useQuery(
    clinicId ? { clinicId } : undefined,
    { enabled: role === "operator" }
  );
  const agenda = role === "doctor" ? doctorAgenda : operatorAgenda;
  const professionals = trpc.clinic.professionals.useQuery(
    clinicId ? { clinicId } : undefined,
    { enabled: role === "operator" }
  );
  const professionalNames = useMemo(
    () =>
      new Map(
        (professionals.data ?? []).map(item => [item.id, item.display_name])
      ),
    [professionals.data]
  );

  const filtered = useMemo(() => {
    const { from, to } = periodRange(period, timezone);
    return (agenda.data ?? [])
      .filter(item => {
        const key = dayKey(item.starts_at, timezone);
        if (key < from || key > to) return false;
        if (item.status === "held" || item.status === "expired") {
          return statusFilter === "all";
        }
        if (statusFilter === "active") {
          return ["pending_payment", "confirmed"].includes(item.status);
        }
        if (statusFilter !== "all" && item.status !== statusFilter) {
          return false;
        }
        return true;
      })
      .filter(
        item =>
          professionalFilter === "all" ||
          item.professional_id === professionalFilter
      )
      .sort((left, right) =>
        period === "past"
          ? right.starts_at.localeCompare(left.starts_at)
          : left.starts_at.localeCompare(right.starts_at)
      );
  }, [agenda.data, period, statusFilter, professionalFilter, timezone]);

  const groups = useMemo(() => {
    const byDay = new Map<string, typeof filtered>();
    for (const item of filtered) {
      const key = dayKey(item.starts_at, timezone);
      byDay.set(key, [...(byDay.get(key) ?? []), item]);
    }
    return Array.from(byDay.entries());
  }, [filtered, timezone]);

  const pendingCount = (agenda.data ?? []).filter(
    item => item.status === "pending_payment"
  ).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">
            {role === "doctor" ? "Minha agenda" : "Agenda da clínica"}
          </h2>
          <p className="mt-2 text-slate-600">
            {role === "doctor"
              ? "Seus atendimentos por dia. Conclua a consulta após o atendimento."
              : "Confirme solicitações, cancele ou conclua atendimentos."}
          </p>
        </div>
        {role === "operator" && pendingCount > 0 && (
          <Badge className="bg-amber-100 text-amber-900 hover:bg-amber-100">
            {pendingCount} aguardando confirmação
          </Badge>
        )}
      </div>

      <Card className="border-0 shadow-sm">
        <CardContent className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-2">
            <Label htmlFor="agenda-period">Período</Label>
            <Select
              value={period}
              onValueChange={value => setPeriod(value as Period)}
            >
              <SelectTrigger id="agenda-period">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(periodLabels) as Period[]).map(value => (
                  <SelectItem key={value} value={value}>
                    {periodLabels[value]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="agenda-status">Situação</Label>
            <Select
              value={statusFilter}
              onValueChange={value => setStatusFilter(value as StatusFilter)}
            >
              <SelectTrigger id="agenda-status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(statusFilterLabels) as StatusFilter[]).map(
                  value => (
                    <SelectItem key={value} value={value}>
                      {statusFilterLabels[value]}
                    </SelectItem>
                  )
                )}
              </SelectContent>
            </Select>
          </div>
          {role === "operator" && (
            <div className="space-y-2">
              <Label htmlFor="agenda-professional">Profissional</Label>
              <Select
                value={professionalFilter}
                onValueChange={setProfessionalFilter}
              >
                <SelectTrigger id="agenda-professional">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos</SelectItem>
                  {(professionals.data ?? []).map(item => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.display_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="flex items-end">
            <Button
              type="button"
              variant="outline"
              className="w-full"
              disabled={agenda.isFetching}
              onClick={() => void agenda.refetch()}
            >
              <RefreshCw
                className={`mr-2 h-4 w-4 ${agenda.isFetching ? "animate-spin" : ""}`}
              />
              Atualizar
            </Button>
          </div>
        </CardContent>
      </Card>

      {agenda.isError && (
        <p
          className="rounded-xl bg-red-50 p-4 text-sm text-red-800"
          role="alert"
        >
          {agenda.error.message}
        </p>
      )}
      {agenda.isLoading && (
        <p className="text-sm text-slate-600" role="status">
          Carregando agenda…
        </p>
      )}
      {!agenda.isLoading && !agenda.isError && groups.length === 0 && (
        <Card className="border-0 shadow-sm">
          <CardContent className="p-6 text-sm text-slate-600">
            Nenhum atendimento encontrado com estes filtros.
          </CardContent>
        </Card>
      )}

      {groups.map(([day, items]) => (
        <section key={day} className="space-y-3">
          <h3 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-600">
            <CalendarDays className="h-4 w-4" aria-hidden="true" />
            {formatDayHeading(day)}
            <span className="font-normal normal-case text-slate-500">
              · {items.length} {items.length === 1 ? "atendimento" : "atendimentos"}
            </span>
          </h3>
          <Card className="border-0 shadow-sm">
            <CardContent className="divide-y divide-slate-100 p-0">
              {items.map(item => (
                <article
                  key={item.id}
                  className="flex flex-wrap items-start gap-4 p-4"
                >
                  <div className="w-16 shrink-0 text-lg font-bold text-[#2563EB]">
                    {formatTime(item.starts_at, timezone)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">
                      {item.patient_name ?? "Paciente não identificado"}
                    </p>
                    <p className="mt-1 text-sm text-slate-600">
                      {role === "operator" &&
                        `${professionalNames.get(item.professional_id) ?? "Profissional"} · `}
                      {item.modality === "telehealth"
                        ? "Teleconsulta"
                        : "Presencial"}
                      {" · "}
                      {item.coverage_type === "insurance"
                        ? "Convênio"
                        : "Particular"}
                    </p>
                    {item.patient_phone && (
                      <a
                        href={`tel:+55${item.patient_phone}`}
                        className="mt-1 inline-flex items-center gap-1 text-sm text-slate-600 underline-offset-2 hover:underline"
                      >
                        <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                        {formatPhone(item.patient_phone)}
                      </a>
                    )}
                  </div>
                  <Badge
                    variant="outline"
                    className={`border-0 ${statusTone[item.status] ?? ""}`}
                  >
                    {appointmentStatusLabel(item.status)}
                  </Badge>
                  <StaffAppointmentActions appointment={item} role={role} />
                </article>
              ))}
            </CardContent>
          </Card>
        </section>
      ))}
    </div>
  );
}
