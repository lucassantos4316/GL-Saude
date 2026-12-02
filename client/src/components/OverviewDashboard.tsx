import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  ChartContainer,
  ChartLegendContent,
  ChartTooltipContent,
} from "@/components/ui/chart";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  listClinicCatalog,
  type ClinicCatalogEntry,
} from "@/lib/clinicCatalog";
import { trpc } from "@/lib/trpc";
import type { Tables } from "@/lib/supabaseTypes";
import {
  ArrowRight,
  CalendarDays,
  Building2,
  Check,
  Clock3,
  HeartPulse,
  LoaderCircle,
  Stethoscope,
  WalletCards,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

type Role = "patient" | "doctor" | "operator";
type DashboardPeriod = "30d" | "6m" | "12m" | "custom";
type AppointmentRecord = Pick<
  Tables<"appointments">,
  | "id"
  | "patient_id"
  | "professional_id"
  | "clinic_id"
  | "patient_profile_id"
  | "kind"
  | "status"
  | "starts_at"
  | "hold_expires_at"
> & {
  professional?: Pick<
    Tables<"professionals">,
    "display_name" | "specialty"
  > | null;
  clinic?: Pick<Tables<"clinics">, "name" | "city"> | null;
};
type DateRange = { start: Date; endExclusive: Date };
type TrendPoint = {
  label: string;
  consultations: number;
  completed: number;
  cancelled: number;
  scheduled: number;
};

const trendConfig = {
  consultations: { label: "Consultas concluídas", color: "#2563EB" },
  completed: { label: "Realizados", color: "#2563EB" },
  cancelled: { label: "Cancelados", color: "#dc4b5b" },
  scheduled: { label: "Confirmados", color: "#2563EB" },
};

function localDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function resolveDateRange(
  period: DashboardPeriod,
  customStart: string,
  customEnd: string
): DateRange | null {
  const today = startOfDay(new Date());
  let start: Date;
  let end = today;

  if (period === "custom") {
    if (!customStart || !customEnd) return null;
    start = new Date(`${customStart}T00:00:00`);
    end = new Date(`${customEnd}T00:00:00`);
    if (
      Number.isNaN(start.getTime()) ||
      Number.isNaN(end.getTime()) ||
      start > end
    ) {
      return null;
    }
  } else if (period === "30d") {
    start = new Date(today);
    start.setDate(start.getDate() - 29);
  } else {
    const months = period === "6m" ? 5 : 11;
    start = new Date(today.getFullYear(), today.getMonth() - months, 1);
  }

  end.setDate(end.getDate() + 1);
  return { start, endExclusive: end };
}

function previousDateRange(range: DateRange | null): DateRange | null {
  if (!range) return null;
  const duration = range.endExclusive.getTime() - range.start.getTime();
  return {
    start: new Date(range.start.getTime() - duration),
    endExclusive: new Date(range.start),
  };
}

function isWithinRange(value: string, range: DateRange | null) {
  if (!range) return false;
  const time = new Date(value).getTime();
  return time >= range.start.getTime() && time < range.endExclusive.getTime();
}

function buildTrendData(
  appointments: AppointmentRecord[],
  range: DateRange | null
): TrendPoint[] {
  if (!range) return [];
  const durationDays = Math.ceil(
    (range.endExclusive.getTime() - range.start.getTime()) / 86_400_000
  );
  const interval: "week" | "month" = durationDays <= 45 ? "week" : "month";
  const buckets: TrendPoint[] = [];
  let cursor =
    interval === "month"
      ? new Date(range.start.getFullYear(), range.start.getMonth(), 1)
      : new Date(range.start);

  while (cursor < range.endExclusive) {
    const next = new Date(cursor);
    if (interval === "week") {
      next.setDate(next.getDate() + 7);
    } else {
      next.setMonth(next.getMonth() + 1);
    }
    const startTime = Math.max(cursor.getTime(), range.start.getTime());
    const endTime = Math.min(next.getTime(), range.endExclusive.getTime());
    const included = appointments.filter(appointment => {
      const time = new Date(appointment.starts_at).getTime();
      return time >= startTime && time < endTime;
    });
    const label =
      interval === "week"
        ? new Intl.DateTimeFormat("pt-BR", {
            day: "2-digit",
            month: "short",
          }).format(new Date(startTime))
        : new Intl.DateTimeFormat("pt-BR", {
            month: "short",
            year: "2-digit",
          }).format(cursor);

    buckets.push({
      label,
      consultations: included.filter(
        appointment =>
          appointment.kind === "consultation" &&
          appointment.status === "completed"
      ).length,
      completed: included.filter(
        appointment => appointment.status === "completed"
      ).length,
      cancelled: included.filter(
        appointment => appointment.status === "cancelled"
      ).length,
      scheduled: included.filter(
        appointment => appointment.status === "confirmed"
      ).length,
    });
    cursor = next;
  }

  return buckets;
}

const statusLabels: Record<string, string> = {
  held: "Reserva temporária",
  pending_payment: "Pagamento pendente",
  confirmed: "Confirmado",
  cancelled: "Cancelado",
  completed: "Concluído",
};

export default function OverviewDashboard({
  role,
  userName,
  isGlobalAdmin,
  selectedUnitId,
  selectedUnitName,
  go,
}: {
  role: Role;
  userName: string;
  isGlobalAdmin: boolean;
  selectedUnitId?: string;
  selectedUnitName?: string;
  go: (section: string) => void;
}) {
  const [period, setPeriod] = useState<DashboardPeriod>("6m");
  const [customStart, setCustomStart] = useState(() => {
    const date = new Date();
    date.setDate(date.getDate() - 29);
    return localDateKey(date);
  });
  const [customEnd, setCustomEnd] = useState(() => localDateKey(new Date()));
  const [adminClinicFilter, setAdminClinicFilter] = useState(
    selectedUnitId ?? "all"
  );
  const [adminProfessionalFilter, setAdminProfessionalFilter] = useState("");
  const [adminSpecialtyFilter, setAdminSpecialtyFilter] = useState("");
  const [clinicOptions, setClinicOptions] = useState<ClinicCatalogEntry[]>([]);
  const [clinicOptionsError, setClinicOptionsError] = useState(false);
  const patientAppointments = trpc.clinic.myAppointments.useQuery(undefined, {
    enabled: role === "patient",
  });
  const doctorAgenda = trpc.doctor.agenda.useQuery(undefined, {
    enabled: role === "doctor",
  });
  const operatorAgenda = trpc.operator.clinicAgenda.useQuery(
    isGlobalAdmin && adminClinicFilter !== "all"
      ? { clinicId: adminClinicFilter }
      : undefined,
    { enabled: role === "operator" }
  );
  const professionalCatalog = trpc.clinic.professionals.useQuery(undefined, {
    enabled: role !== "patient",
  });
  useEffect(() => {
    if (role === "patient") return;
    let active = true;
    void listClinicCatalog()
      .then(catalog => {
        if (active) setClinicOptions(catalog.clinics);
      })
      .catch(error => {
        if (!active) return;
        console.error(
          "[OverviewDashboard] Could not load clinic filters:",
          error
        );
        setClinicOptionsError(true);
      });
    return () => {
      active = false;
    };
  }, [role]);
  useEffect(() => {
    setAdminProfessionalFilter("");
    setAdminSpecialtyFilter("");
  }, [adminClinicFilter]);
  const query =
    role === "patient"
      ? patientAppointments
      : role === "doctor"
        ? doctorAgenda
        : operatorAgenda;
  const rows: AppointmentRecord[] = [...(query.data ?? [])].sort(
    (left, right) =>
      new Date(left.starts_at).getTime() - new Date(right.starts_at).getTime()
  );
  const dateRange = useMemo(
    () => resolveDateRange(period, customStart, customEnd),
    [period, customEnd, customStart]
  );
  const previousRange = useMemo(
    () => previousDateRange(dateRange),
    [dateRange]
  );
  const professionalsById = useMemo(
    () =>
      new Map(
        (professionalCatalog.data ?? []).map(professional => [
          professional.id,
          professional,
        ])
      ),
    [professionalCatalog.data]
  );
  const clinicsById = useMemo(
    () => new Map(clinicOptions.map(clinic => [clinic.id, clinic])),
    [clinicOptions]
  );
  const unitContextLabel =
    role === "operator" && isGlobalAdmin
      ? adminClinicFilter === "all"
        ? "Todas as unidades"
        : (clinicsById.get(adminClinicFilter)?.name ?? selectedUnitName)
      : selectedUnitName;
  const filteredRows = useMemo(() => {
    if (role !== "operator") return rows;
    return rows.filter(appointment => {
      const professional = professionalsById.get(appointment.professional_id);
      return (
        (!adminProfessionalFilter ||
          appointment.professional_id === adminProfessionalFilter) &&
        (!adminSpecialtyFilter ||
          professional?.specialty === adminSpecialtyFilter)
      );
    });
  }, [
    adminProfessionalFilter,
    adminSpecialtyFilter,
    professionalsById,
    role,
    rows,
  ]);
  const upcoming = filteredRows.filter(appointment => {
    const startsAt = new Date(appointment.starts_at).getTime();
    const isActiveReservation =
      appointment.status === "held" &&
      appointment.hold_expires_at !== null &&
      new Date(appointment.hold_expires_at).getTime() > Date.now();
    return (
      startsAt >= Date.now() &&
      (appointment.status === "confirmed" ||
        appointment.status === "pending_payment" ||
        isActiveReservation)
    );
  });
  const isPatient = role === "patient";
  const firstName = userName.trim().split(/\s+/)[0] || "Usuário";
  const patientRows = patientAppointments.data ?? [];
  const patientConsultations = patientRows.filter(
    appointment =>
      appointment.kind === "consultation" && appointment.status === "completed"
  );
  const patientConfirmedUpcoming = patientRows.filter(
    appointment =>
      appointment.kind === "consultation" &&
      appointment.status === "confirmed" &&
      new Date(appointment.starts_at).getTime() >= Date.now()
  );
  const currentMonthStart = new Date();
  currentMonthStart.setDate(1);
  currentMonthStart.setHours(0, 0, 0, 0);
  const currentMonthEnd = new Date(
    currentMonthStart.getFullYear(),
    currentMonthStart.getMonth() + 1,
    1
  );
  const patientConsultationsThisMonth = patientConsultations.filter(
    appointment => {
      const startsAt = new Date(appointment.starts_at);
      return startsAt >= currentMonthStart && startsAt < currentMonthEnd;
    }
  ).length;
  const completedDates = patientConsultations
    .map(appointment => new Date(appointment.starts_at).getTime())
    .sort((left, right) => left - right);
  const averageIntervalDays =
    completedDates.length > 1
      ? Math.round(
          completedDates
            .slice(1)
            .reduce(
              (total, date, index) => total + date - completedDates[index],
              0
            ) /
            (completedDates.length - 1) /
            86_400_000
        )
      : null;
  const averageFrequencyLabel =
    averageIntervalDays === null
      ? completedDates.length
        ? "Dados insuficientes"
        : "Sem histórico"
      : averageIntervalDays < 1
        ? "Mais de 1 por dia"
        : `A cada ${averageIntervalDays} dias`;
  const professionalsInScope = (professionalCatalog.data ?? []).filter(
    professional =>
      !(
        role === "operator" &&
        (isGlobalAdmin
          ? adminClinicFilter !== "all" &&
            professional.clinic_id !== adminClinicFilter
          : selectedUnitId && professional.clinic_id !== selectedUnitId)
      )
  );
  const availableAdminSpecialties = Array.from(
    new Set(professionalsInScope.map(professional => professional.specialty))
  ).sort((left, right) => left.localeCompare(right, "pt-BR"));
  const rowsInRange = filteredRows.filter(appointment =>
    isWithinRange(appointment.starts_at, dateRange)
  );
  const todayKey = localDateKey(new Date());
  const appointmentsToday = filteredRows.filter(
    appointment =>
      localDateKey(new Date(appointment.starts_at)) === todayKey &&
      appointment.kind === "consultation" &&
      appointment.status !== "cancelled"
  );
  const confirmedConsultationsUpcoming = filteredRows.filter(
    appointment =>
      appointment.kind === "consultation" &&
      appointment.status === "confirmed" &&
      new Date(appointment.starts_at).getTime() >= Date.now()
  );
  const cancelledInRange = rowsInRange.filter(
    appointment => appointment.status === "cancelled"
  );
  const uniquePatientsInRange = new Set(
    rowsInRange
      .filter(appointment => appointment.status !== "cancelled")
      .map(
        appointment => appointment.patient_profile_id ?? appointment.patient_id
      )
  ).size;
  const completedInRange = rowsInRange.filter(
    appointment => appointment.status === "completed"
  ).length;
  const completedConsultationsInRange = rowsInRange.filter(
    appointment =>
      appointment.kind === "consultation" && appointment.status === "completed"
  ).length;
  const trendData = buildTrendData(rowsInRange, dateRange);
  const patientTrendData = buildTrendData(patientConsultations, dateRange);
  const currentPeriodConsultations = patientConsultations.filter(appointment =>
    isWithinRange(appointment.starts_at, dateRange)
  ).length;
  const previousPeriodConsultations = patientConsultations.filter(appointment =>
    isWithinRange(appointment.starts_at, previousRange)
  ).length;
  const specialtyData = Array.from(
    patientConsultations
      .filter(appointment => isWithinRange(appointment.starts_at, dateRange))
      .reduce((counts, appointment) => {
        const specialty =
          appointment.professional?.specialty ?? "Especialidade não informada";
        counts.set(specialty, (counts.get(specialty) ?? 0) + 1);
        return counts;
      }, new Map<string, number>())
      .entries()
  )
    .map(([specialty, count]) => ({ specialty, count }))
    .sort((left, right) => right.count - left.count)
    .slice(0, 8);
  const metrics = isPatient
    ? [
        {
          label: "Consultas realizadas",
          value: String(patientConsultations.length),
          icon: CalendarDays,
        },
        {
          label: "Consultas agendadas",
          value: String(patientConfirmedUpcoming.length),
          icon: Clock3,
        },
        {
          label: "Consultas neste mês",
          value: String(patientConsultationsThisMonth),
          icon: Check,
        },
        {
          label: "Frequência média",
          value: averageFrequencyLabel,
          icon: WalletCards,
        },
      ]
    : role === "doctor"
      ? [
          {
            label: "Consultas hoje",
            value: String(appointmentsToday.length),
            icon: CalendarDays,
          },
          {
            label: "Próximas consultas confirmadas",
            value: String(confirmedConsultationsUpcoming.length),
            icon: Clock3,
          },
          {
            label: "Consultas realizadas no período",
            value: String(completedConsultationsInRange),
            icon: Check,
          },
          {
            label: "Canceladas no período",
            value: String(cancelledInRange.length),
            icon: WalletCards,
          },
        ]
      : [
          {
            label: "Agendamentos no período",
            value: String(rowsInRange.length),
            icon: CalendarDays,
          },
          {
            label: "Pacientes com agendamento",
            value: String(uniquePatientsInRange),
            icon: HeartPulse,
          },
          {
            label: "Atendimentos concluídos",
            value: String(completedInRange),
            icon: Check,
          },
          {
            label: "Cancelados no período",
            value: String(cancelledInRange.length),
            icon: WalletCards,
          },
        ];

  const metricsCards = (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {metrics.map(metric => (
        <Card
          key={metric.label}
          className="overflow-hidden border border-slate-200/80 shadow-[0_8px_28px_rgba(23,52,58,0.04)]"
        >
          <CardContent className="flex items-start justify-between p-5 sm:p-6">
            <div>
              <p className="text-sm text-slate-600">{metric.label}</p>
              <p className="mt-2 text-xl font-bold">
                {query.isLoading ? "…" : metric.value}
              </p>
            </div>
            <div className="rounded-2xl bg-gradient-to-br from-[#2563EB]/10 to-[#2563EB]/15 p-3 text-[#2563EB]">
              <metric.icon className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
  const dateFilters = (
    <Card className="border border-slate-200/80 shadow-[0_8px_28px_rgba(23,52,58,0.04)]">
      <CardContent className="grid gap-4 p-4 sm:p-5 lg:grid-cols-2">
        <div className="space-y-2">
          <label
            htmlFor="dashboard-period"
            className="text-sm font-semibold text-slate-600"
          >
            Período
          </label>
          <Select
            value={period}
            onValueChange={value => setPeriod(value as DashboardPeriod)}
          >
            <SelectTrigger id="dashboard-period">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="30d">Últimos 30 dias</SelectItem>
              <SelectItem value="6m">Últimos 6 meses</SelectItem>
              <SelectItem value="12m">Últimos 12 meses</SelectItem>
              <SelectItem value="custom">Período personalizado</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {period === "custom" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <label
                htmlFor="dashboard-period-start"
                className="text-sm font-semibold text-slate-600"
              >
                De
              </label>
              <Input
                id="dashboard-period-start"
                type="date"
                value={customStart}
                max={customEnd || undefined}
                onChange={event => setCustomStart(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <label
                htmlFor="dashboard-period-end"
                className="text-sm font-semibold text-slate-600"
              >
                Até
              </label>
              <Input
                id="dashboard-period-end"
                type="date"
                value={customEnd}
                min={customStart || undefined}
                max={localDateKey(new Date())}
                onChange={event => setCustomEnd(event.target.value)}
              />
            </div>
          </div>
        )}
        {role === "operator" && (
          <div
            className={`grid gap-3 ${
              isGlobalAdmin ? "sm:grid-cols-3 lg:col-span-2" : "sm:grid-cols-2"
            }`}
          >
            {isGlobalAdmin && (
              <div className="space-y-2">
                <label
                  htmlFor="dashboard-clinic-filter"
                  className="text-sm font-semibold text-slate-600"
                >
                  Unidade
                </label>
                <Select
                  value={adminClinicFilter}
                  onValueChange={setAdminClinicFilter}
                >
                  <SelectTrigger id="dashboard-clinic-filter">
                    <SelectValue placeholder="Todas as unidades" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todas as unidades</SelectItem>
                    {clinicOptions.map(clinic => (
                      <SelectItem key={clinic.id} value={clinic.id}>
                        {clinic.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-2">
              <label
                htmlFor="dashboard-professional-filter"
                className="text-sm font-semibold text-slate-600"
              >
                Profissional
              </label>
              <Select
                value={adminProfessionalFilter || "all"}
                onValueChange={value =>
                  setAdminProfessionalFilter(value === "all" ? "" : value)
                }
              >
                <SelectTrigger id="dashboard-professional-filter">
                  <SelectValue placeholder="Todos os profissionais" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos os profissionais</SelectItem>
                  {professionalsInScope.map(professional => (
                    <SelectItem key={professional.id} value={professional.id}>
                      {professional.display_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <label
                htmlFor="dashboard-specialty-filter"
                className="text-sm font-semibold text-slate-600"
              >
                Especialidade
              </label>
              <Select
                value={adminSpecialtyFilter || "all"}
                onValueChange={value =>
                  setAdminSpecialtyFilter(value === "all" ? "" : value)
                }
              >
                <SelectTrigger id="dashboard-specialty-filter">
                  <SelectValue placeholder="Todas as especialidades" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas as especialidades</SelectItem>
                  {availableAdminSpecialties.map(specialty => (
                    <SelectItem key={specialty} value={specialty}>
                      {specialty}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        )}
        {period === "custom" && !dateRange && (
          <p className="text-sm text-red-700 sm:col-span-2" role="alert">
            Informe um período válido, com a data inicial anterior à final.
          </p>
        )}
        {clinicOptionsError && role !== "patient" && (
          <p className="text-sm text-amber-800 sm:col-span-2" role="alert">
            Não foi possível carregar os nomes das unidades. Os dados exibidos
            continuam limitados às permissões da sua conta.
          </p>
        )}
        {professionalCatalog.isError && role !== "patient" && (
          <p className="text-sm text-amber-800 sm:col-span-2" role="alert">
            Não foi possível carregar o catálogo de profissionais para
            apresentar nomes e especialidades.
          </p>
        )}
      </CardContent>
    </Card>
  );
  const patientTrendChart = (
    <Card className="border border-slate-200/80 shadow-[0_8px_28px_rgba(23,52,58,0.04)]">
      <CardHeader>
        <CardTitle className="text-lg">Frequência de consultas</CardTitle>
        <p className="text-sm text-slate-600">
          Consultas concluídas no período selecionado.
        </p>
        {dateRange && (
          <div className="grid gap-3 pt-2 sm:grid-cols-2">
            <div className="rounded-xl bg-[#2563EB]/5 p-3">
              <p className="text-xs text-slate-600">Período selecionado</p>
              <p className="mt-1 font-semibold text-[#2563EB]">
                {currentPeriodConsultations}{" "}
                {currentPeriodConsultations === 1 ? "consulta" : "consultas"}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-xs text-slate-600">
                Período anterior de mesma duração
              </p>
              <p className="mt-1 font-semibold text-slate-600">
                {previousPeriodConsultations}{" "}
                {previousPeriodConsultations === 1 ? "consulta" : "consultas"}
              </p>
            </div>
          </div>
        )}
      </CardHeader>
      <CardContent>
        {query.isLoading ? (
          <div
            className="flex h-[280px] items-center justify-center gap-2 text-sm text-slate-600"
            role="status"
          >
            <LoaderCircle className="h-4 w-4 animate-spin" />
            Carregando histórico…
          </div>
        ) : !dateRange ? (
          <p className="flex h-[280px] items-center justify-center text-sm text-slate-600">
            Escolha um período válido para visualizar o gráfico.
          </p>
        ) : patientTrendData.some(point => point.consultations > 0) ? (
          <ChartContainer
            config={trendConfig}
            className="h-[280px] w-full aspect-auto"
          >
            <BarChart data={patientTrendData} accessibilityLayer>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="label" tickLine={false} axisLine={false} />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} />
              <Tooltip content={<ChartTooltipContent />} />
              <Bar
                dataKey="consultations"
                fill="var(--color-consultations)"
                radius={[5, 5, 0, 0]}
              />
            </BarChart>
          </ChartContainer>
        ) : (
          <p className="flex h-[280px] items-center justify-center rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-600">
            Não há consultas concluídas neste período para exibir.
          </p>
        )}
      </CardContent>
    </Card>
  );
  const specialtyChart = (
    <Card className="border border-slate-200/80 shadow-[0_8px_28px_rgba(23,52,58,0.04)]">
      <CardHeader>
        <CardTitle className="text-lg">Consultas por especialidade</CardTitle>
        <p className="text-sm text-slate-600">
          Distribuição baseada no histórico concluído.
        </p>
      </CardHeader>
      <CardContent>
        {query.isLoading ? (
          <div
            className="flex h-[280px] items-center justify-center gap-2 text-sm text-slate-600"
            role="status"
          >
            <LoaderCircle className="h-4 w-4 animate-spin" />
            Carregando especialidades…
          </div>
        ) : !dateRange ? (
          <p className="flex h-[280px] items-center justify-center text-sm text-slate-600">
            Escolha um período válido para visualizar o gráfico.
          </p>
        ) : specialtyData.length ? (
          <ChartContainer
            config={{ count: { label: "Consultas", color: "#2563EB" } }}
            className="h-[280px] w-full aspect-auto"
          >
            <BarChart
              data={specialtyData}
              layout="vertical"
              accessibilityLayer
              margin={{ left: 8, right: 12 }}
            >
              <CartesianGrid horizontal={false} />
              <XAxis type="number" allowDecimals={false} hide />
              <YAxis
                type="category"
                dataKey="specialty"
                width={132}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip content={<ChartTooltipContent />} />
              <Bar
                dataKey="count"
                fill="var(--color-count)"
                radius={[0, 5, 5, 0]}
              />
            </BarChart>
          </ChartContainer>
        ) : (
          <p className="flex h-[280px] items-center justify-center rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-600">
            Não há especialidades registradas nas consultas concluídas deste
            período.
          </p>
        )}
      </CardContent>
    </Card>
  );
  const activityChart = (
    <Card className="border border-slate-200/80 shadow-[0_8px_28px_rgba(23,52,58,0.04)]">
      <CardHeader>
        <CardTitle className="text-lg">
          {role === "doctor"
            ? "Atendimentos ao longo do tempo"
            : "Atividade da unidade"}
        </CardTitle>
        <p className="text-sm text-slate-600">
          Consultas e exames registrados no período selecionado.
        </p>
      </CardHeader>
      <CardContent>
        {query.isLoading ? (
          <div
            className="flex h-[280px] items-center justify-center gap-2 text-sm text-slate-600"
            role="status"
          >
            <LoaderCircle className="h-4 w-4 animate-spin" />
            Carregando atendimentos…
          </div>
        ) : !dateRange ? (
          <p className="flex h-[280px] items-center justify-center text-sm text-slate-600">
            Escolha um período válido para visualizar o gráfico.
          </p>
        ) : trendData.some(
            point => point.completed + point.cancelled + point.scheduled > 0
          ) ? (
          <ChartContainer
            config={trendConfig}
            className="h-[280px] w-full aspect-auto"
          >
            <BarChart data={trendData} accessibilityLayer>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="label" tickLine={false} axisLine={false} />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} />
              <Tooltip content={<ChartTooltipContent />} />
              <Legend content={<ChartLegendContent />} />
              <Bar
                dataKey="completed"
                fill="var(--color-completed)"
                radius={[4, 4, 0, 0]}
              />
              <Bar
                dataKey="scheduled"
                fill="var(--color-scheduled)"
                radius={[4, 4, 0, 0]}
              />
              <Bar
                dataKey="cancelled"
                fill="var(--color-cancelled)"
                radius={[4, 4, 0, 0]}
              />
            </BarChart>
          </ChartContainer>
        ) : (
          <p className="flex h-[280px] items-center justify-center rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-600">
            Não há atendimentos registrados no período selecionado.
          </p>
        )}
      </CardContent>
    </Card>
  );
  const getProfessional = (appointment: AppointmentRecord) =>
    appointment.professional ??
    professionalsById.get(appointment.professional_id) ??
    null;
  const getClinicName = (appointment: AppointmentRecord) =>
    appointment.clinic?.name ??
    clinicsById.get(appointment.clinic_id)?.name ??
    (appointment.clinic_id === selectedUnitId ? selectedUnitName : undefined) ??
    "Unidade não informada";
  const appointmentsCard = (
    <Card className="border border-slate-200/80 shadow-[0_8px_28px_rgba(23,52,58,0.04)]">
      <CardHeader className="pb-3">
        <CardTitle className="text-lg">Próximos atendimentos</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {upcoming.slice(0, 5).map(appointment => (
          <div
            key={appointment.id}
            className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:flex-row sm:items-center"
          >
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#2563EB]/10 text-[#2563EB]">
              <CalendarDays className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">
                {getProfessional(appointment)?.display_name ??
                  (appointment.kind === "consultation" ? "Consulta" : "Exame")}
              </p>
              <p className="mt-1 text-sm text-slate-600">
                {appointment.kind === "consultation"
                  ? (getProfessional(appointment)?.specialty ??
                    "Especialidade não informada")
                  : "Exame"}
                {" · "}
                {getClinicName(appointment)}
              </p>
              <p className="mt-1 text-sm text-slate-600">
                {new Intl.DateTimeFormat("pt-BR", {
                  dateStyle: "long",
                  timeStyle: "short",
                }).format(new Date(appointment.starts_at))}
              </p>
            </div>
            <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end">
              <Badge
                variant="outline"
                className="border-[#E2E8F0] bg-white text-[#2563EB]"
              >
                {statusLabels[appointment.status] ?? appointment.status}
              </Badge>
              <Button
                type="button"
                variant="link"
                className="h-auto p-0 text-[#2563EB]"
                onClick={() => go(isPatient ? "history" : "agenda")}
              >
                Ver detalhes
              </Button>
            </div>
          </div>
        ))}
        {!query.isLoading && !query.isError && upcoming.length === 0 && (
          <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
            Nenhum atendimento futuro foi encontrado.
          </p>
        )}
      </CardContent>
    </Card>
  );
  const recentVisits = [...patientConsultations]
    .sort(
      (left, right) =>
        new Date(right.starts_at).getTime() - new Date(left.starts_at).getTime()
    )
    .slice(0, 5);
  const recentVisitsCard = (
    <Card className="border border-slate-200/80 shadow-[0_8px_28px_rgba(23,52,58,0.04)]">
      <CardHeader className="flex flex-row items-center justify-between gap-3">
        <div>
          <CardTitle className="text-lg">Últimas consultas</CardTitle>
          <p className="mt-1 text-sm text-slate-600">
            Atendimentos concluídos registrados na sua conta.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() => go("history")}
          className="hidden sm:inline-flex"
        >
          Ver histórico completo
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {query.isLoading ? (
          <p className="text-sm text-slate-600">Carregando histórico…</p>
        ) : recentVisits.length ? (
          recentVisits.map(appointment => (
            <div
              key={appointment.id}
              className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:flex-row sm:items-center"
            >
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#2563EB]/10 text-[#2563EB]">
                <Stethoscope className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {getProfessional(appointment)?.display_name ??
                    "Profissional não informado"}
                </p>
                <p className="mt-1 text-sm text-slate-600">
                  {getProfessional(appointment)?.specialty ??
                    "Especialidade não informada"}
                  {" · "}
                  {getClinicName(appointment)}
                </p>
                <p className="mt-1 text-sm text-slate-600">
                  {new Intl.DateTimeFormat("pt-BR", {
                    dateStyle: "long",
                  }).format(new Date(appointment.starts_at))}
                </p>
              </div>
              <Badge
                variant="outline"
                className="border-[#E2E8F0] bg-white text-[#2563EB]"
              >
                Concluída
              </Badge>
            </div>
          ))
        ) : (
          <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
            Ainda não há consultas concluídas para apresentar.
          </p>
        )}
        <Button
          type="button"
          variant="outline"
          onClick={() => go("history")}
          className="sm:hidden"
        >
          Ver histórico completo
        </Button>
      </CardContent>
    </Card>
  );
  const queryError = query.isError && (
    <div
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-red-50 p-4 text-sm text-red-700"
      role="alert"
    >
      <span>Não foi possível consultar seus atendimentos.</span>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => void query.refetch()}
      >
        Tentar novamente
      </Button>
    </div>
  );

  if (isPatient) {
    const today = new Intl.DateTimeFormat("pt-BR", {
      dateStyle: "full",
    }).format(new Date());
    const nextAppointment = upcoming[0];

    return (
      <div className="-mx-4 -mt-4 space-y-8 sm:-mx-8 sm:-mt-8">
        <section className="relative overflow-hidden bg-gradient-to-br from-[#0F172A] via-[#2563EB] to-[#2563EB] text-white">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-32 -top-40 h-[34rem] w-[34rem] rounded-full border border-white/10 bg-white/5 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-48 left-1/3 h-96 w-96 rounded-full bg-[#1D4ED8]/15 blur-3xl"
          />
          <div className="relative mx-auto grid max-w-7xl gap-10 px-5 py-12 sm:px-8 sm:py-16 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
            <div className="relative z-10">
              <Badge className="mb-5 border-white/20 bg-white/10 text-white hover:bg-white/10">
                <HeartPulse className="mr-2 h-3.5 w-3.5" />
                Painel do paciente
              </Badge>
              <p className="text-sm font-medium text-white/75">{today}</p>
              <h2 className="mt-3 max-w-2xl text-4xl font-extrabold leading-tight tracking-[-0.04em] sm:text-5xl">
                Olá, {firstName}!
              </h2>
              <p className="mt-5 max-w-xl text-lg leading-8 text-white/80">
                Acompanhe seus atendimentos e mantenha sua saúde em dia.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Button
                  type="button"
                  onClick={() => go("schedule")}
                  className="h-12 bg-white px-5 font-semibold text-[#2563EB] hover:bg-slate-100"
                >
                  <CalendarDays className="mr-2 h-4 w-4" />
                  Agendar novo atendimento
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => go("history")}
                  className="h-12 border-white/50 bg-transparent px-5 font-semibold text-white hover:bg-white/10 hover:text-white"
                >
                  Meus agendamentos
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </div>
            </div>

            <Card className="relative border-0 bg-white text-slate-900 shadow-2xl">
              <CardContent className="space-y-5 p-6 sm:p-8">
                <div>
                  <p className="text-sm font-semibold text-[#2563EB]">
                    Acompanhe sua jornada
                  </p>
                  <h3 className="mt-1 text-2xl font-bold tracking-tight">
                    {nextAppointment
                      ? "Seu próximo atendimento"
                      : "Por onde você quer começar?"}
                  </h3>
                </div>
                {query.isLoading ? (
                  <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
                    Carregando seus atendimentos…
                  </p>
                ) : nextAppointment ? (
                  <div className="rounded-2xl border border-[#E2E8F0] bg-[#EFF6FF] p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold text-slate-900">
                          {getProfessional(nextAppointment)?.display_name ??
                            (nextAppointment.kind === "consultation"
                              ? "Consulta"
                              : "Exame")}
                        </p>
                        <p className="mt-1 text-sm text-slate-600">
                          {nextAppointment.kind === "consultation"
                            ? (getProfessional(nextAppointment)?.specialty ??
                              "Especialidade não informada")
                            : "Exame"}
                          {" · "}
                          {getClinicName(nextAppointment)}
                        </p>
                        <p className="mt-2 text-sm leading-6 text-slate-600">
                          {new Intl.DateTimeFormat("pt-BR", {
                            dateStyle: "full",
                            timeStyle: "short",
                          }).format(new Date(nextAppointment.starts_at))}
                        </p>
                      </div>
                      <CalendarDays className="h-5 w-5 shrink-0 text-[#2563EB]" />
                    </div>
                    <Badge
                      variant="outline"
                      className="mt-3 border-[#E2E8F0] bg-white text-[#2563EB]"
                    >
                      {statusLabels[nextAppointment.status] ??
                        nextAppointment.status}
                    </Badge>
                  </div>
                ) : (
                  <p className="rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-600">
                    {query.isError
                      ? "Não foi possível carregar seus atendimentos. Você pode tentar novamente abaixo."
                      : "Você ainda não tem atendimentos futuros. Confira os profissionais e horários disponíveis."}
                  </p>
                )}
                <div className="grid gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => go("schedule")}
                    className="flex min-h-16 items-center gap-3 rounded-xl border border-slate-200 p-4 text-left hover:border-[#2563EB] hover:bg-[#2563EB]/5"
                  >
                    <span className="rounded-lg bg-[#2563EB]/10 p-2 text-[#2563EB]">
                      <CalendarDays className="h-5 w-5" />
                    </span>
                    <span className="font-semibold">Nova consulta</span>
                    <ArrowRight className="ml-auto h-4 w-4 text-slate-600" />
                  </button>
                  <button
                    type="button"
                    onClick={() => go("history")}
                    className="flex min-h-16 items-center gap-3 rounded-xl border border-slate-200 p-4 text-left hover:border-[#2563EB] hover:bg-[#2563EB]/5"
                  >
                    <span className="rounded-lg bg-[#2563EB]/10 p-2 text-[#2563EB]">
                      <Clock3 className="h-5 w-5" />
                    </span>
                    <span className="font-semibold">Ver histórico</span>
                    <ArrowRight className="ml-auto h-4 w-4 text-slate-600" />
                  </button>
                </div>
              </CardContent>
            </Card>
          </div>
        </section>

        <div className="mx-auto max-w-7xl space-y-8 px-4 sm:px-8">
          {queryError}
          {dateFilters}
          {metricsCards}
          <div className="grid gap-5 xl:grid-cols-2">
            {patientTrendChart}
            {specialtyChart}
          </div>
          <div className="grid gap-5 xl:grid-cols-2">
            {appointmentsCard}
            {recentVisitsCard}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="-mx-4 -mt-4 space-y-8 sm:-mx-8 sm:-mt-8">
      <section className="relative overflow-hidden bg-gradient-to-br from-[#0F172A] via-[#2563EB] to-[#2563EB] text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-32 -top-40 h-[34rem] w-[34rem] rounded-full border border-white/10 bg-white/5 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-48 left-1/3 h-96 w-96 rounded-full bg-[#1D4ED8]/15 blur-3xl"
        />
        <div className="relative mx-auto grid max-w-7xl gap-10 px-5 py-12 sm:px-8 sm:py-16 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
          <div className="relative z-10">
            <Badge className="mb-5 border-white/20 bg-white/10 text-white hover:bg-white/10">
              <HeartPulse className="mr-2 h-3.5 w-3.5" />
              {role === "doctor"
                ? "Painel do profissional"
                : "Painel administrativo"}
            </Badge>
            <p className="text-sm font-medium text-white/75">
              {new Intl.DateTimeFormat("pt-BR", {
                dateStyle: "full",
              }).format(new Date())}
            </p>
            <h2 className="mt-3 max-w-2xl text-4xl font-extrabold leading-tight tracking-[-0.04em] sm:text-5xl">
              Olá, {firstName}!
            </h2>
            <p className="mt-5 max-w-xl text-lg leading-8 text-white/80">
              {role === "doctor"
                ? "Acompanhe sua agenda e os atendimentos registrados para o seu perfil."
                : "Acompanhe os indicadores e a atividade das unidades conforme suas permissões."}
            </p>
            <Button
              type="button"
              onClick={() => go("agenda")}
              className="mt-8 h-12 bg-white px-5 font-semibold text-[#2563EB] hover:bg-slate-100"
            >
              <CalendarDays className="mr-2 h-4 w-4" />
              {role === "doctor" ? "Abrir minha agenda" : "Abrir agenda"}
            </Button>
          </div>
          <Card className="relative border-0 bg-white text-slate-900 shadow-2xl">
            <CardContent className="space-y-5 p-6 sm:p-8">
              <div>
                <p className="text-sm font-semibold text-[#2563EB]">
                  {role === "doctor"
                    ? "Agenda profissional"
                    : "Visão da unidade"}
                </p>
                <h3 className="mt-1 text-2xl font-bold tracking-tight">
                  {upcoming.length
                    ? "Próximo atendimento"
                    : "Nenhum horário futuro"}
                </h3>
              </div>
              {query.isLoading ? (
                <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
                  Carregando agenda autorizada…
                </p>
              ) : upcoming[0] ? (
                <div className="rounded-2xl border border-[#E2E8F0] bg-[#EFF6FF] p-4">
                  <p className="font-semibold">
                    {getProfessional(upcoming[0])?.display_name ??
                      (upcoming[0].kind === "consultation"
                        ? "Consulta"
                        : "Exame")}
                  </p>
                  <p className="mt-1 text-sm text-slate-600">
                    {upcoming[0].kind === "consultation"
                      ? (getProfessional(upcoming[0])?.specialty ??
                        "Especialidade não informada")
                      : "Exame"}
                    {" · "}
                    {getClinicName(upcoming[0])}
                  </p>
                  <p className="mt-2 text-sm text-slate-600">
                    {new Intl.DateTimeFormat("pt-BR", {
                      dateStyle: "full",
                      timeStyle: "short",
                    }).format(new Date(upcoming[0].starts_at))}
                  </p>
                  <Badge
                    variant="outline"
                    className="mt-3 border-[#E2E8F0] bg-white text-[#2563EB]"
                  >
                    {statusLabels[upcoming[0].status] ?? upcoming[0].status}
                  </Badge>
                </div>
              ) : (
                <p className="rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-600">
                  {query.isError
                    ? "Não foi possível carregar a agenda."
                    : "Não há atendimentos futuros disponíveis para este perfil e período."}
                </p>
              )}
              {role === "operator" && unitContextLabel && (
                <div className="flex items-center gap-2 text-sm text-slate-600">
                  <Building2 className="h-4 w-4 text-[#2563EB]" />
                  {isGlobalAdmin ? "Filtro de unidade:" : "Unidade:"}{" "}
                  {unitContextLabel}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </section>

      <div className="mx-auto max-w-7xl space-y-8 px-4 sm:px-8">
        {queryError}
        {dateFilters}
        {metricsCards}
        <div className="grid gap-5 xl:grid-cols-2">
          {activityChart}
          {appointmentsCard}
        </div>
      </div>
    </div>
  );
}
