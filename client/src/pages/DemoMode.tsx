import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import {
  Bell,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FileText,
  Search,
  ShieldCheck,
  Stethoscope,
  UserRound,
  Users,
  WalletCards,
  X,
} from "lucide-react";

/**
 * Modo demonstração (sem Supabase configurado): telas com dados ilustrativos,
 * nada é salvo. Carregado sob demanda por Home.tsx só nesse caso, para manter
 * o código de produção livre de dados falsos.
 */

type Role = "patient" | "doctor" | "operator";

const appointments = [
  {
    id: 1,
    day: "18",
    month: "JUN",
    title: "Consulta cardiológica",
    professional: "Dra. Camila Ribeiro",
    time: "09:30",
    status: "Confirmada",
    color: "bg-emerald-50 text-emerald-700",
  },
  {
    id: 2,
    day: "22",
    month: "JUN",
    title: "Exame de imagem",
    professional: "Centro Diagnóstico Vida",
    time: "14:00",
    status: "Pagamento pendente",
    color: "bg-amber-50 text-amber-700",
  },
];

const doctors = [
  {
    name: "Dra. Camila Ribeiro",
    specialty: "Cardiologia",
    crm: "CRM-MS 12458",
    rating: "4,9",
    price: "R$ 280,00",
    initials: "CR",
    accent: "from-primary to-primary",
  },
  {
    name: "Dr. Lucas Andrade",
    specialty: "Clínica geral",
    crm: "CRM-MS 15882",
    rating: "4,8",
    price: "R$ 180,00",
    initials: "LA",
    accent: "from-primary to-primary-strong",
  },
  {
    name: "Dra. Marina Costa",
    specialty: "Dermatologia",
    crm: "CRM-MS 13904",
    rating: "4,9",
    price: "R$ 240,00",
    initials: "MC",
    accent: "from-primary to-primary-strong",
  },
];

function Overview({ role, go }: { role: Role; go: (id: string) => void }) {
  const isPatient = role === "patient";
  const [calendarMonth, setCalendarMonth] = useState(
    () => new Date(2026, 5, 1)
  );
  const [selectedDay, setSelectedDay] = useState(17);
  const monthLabel = new Intl.DateTimeFormat("pt-BR", {
    month: "long",
    year: "numeric",
  }).format(calendarMonth);
  const monthDays = new Date(
    calendarMonth.getFullYear(),
    calendarMonth.getMonth() + 1,
    0
  ).getDate();
  const firstWeekday =
    (new Date(
      calendarMonth.getFullYear(),
      calendarMonth.getMonth(),
      1
    ).getDay() +
      6) %
    7;
  const calendarCells = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: monthDays }, (_, index) => index + 1),
  ];
  const appointmentDays =
    calendarMonth.getFullYear() === 2026 && calendarMonth.getMonth() === 5
      ? appointments.map(item => Number(item.day))
      : [];
  const stats = isPatient
    ? [
        {
          label: "Próxima consulta",
          value: "18 jun",
          hint: "Dra. Camila · 09:30",
          icon: CalendarDays,
          tint: "bg-primary/10 text-primary",
        },
        {
          label: "Consultas realizadas",
          value: "12",
          hint: "+2 este semestre",
          icon: Check,
          tint: "bg-primary-strong/15 text-primary-strong",
        },
        {
          label: "Pagamentos",
          value: "R$ 280",
          hint: "Próximo pagamento",
          icon: WalletCards,
          tint: "bg-amber-50 text-amber-600",
        },
      ]
    : role === "doctor"
      ? [
          {
            label: "Consultas hoje",
            value: "08",
            hint: "2 aguardando confirmação",
            icon: CalendarDays,
            tint: "bg-primary/10 text-primary",
          },
          {
            label: "Pacientes ativos",
            value: "124",
            hint: "+8 neste mês",
            icon: Users,
            tint: "bg-primary-strong/15 text-primary-strong",
          },
          {
            label: "Taxa de presença",
            value: "94%",
            hint: "+6% vs. mês anterior",
            icon: Check,
            tint: "bg-violet-50 text-violet-600",
          },
          {
            label: "Receita mensal",
            value: "R$ 18,4k",
            hint: "Até o momento",
            icon: WalletCards,
            tint: "bg-amber-50 text-amber-600",
          },
        ]
      : [
          {
            label: "Agendamentos hoje",
            value: "32",
            hint: "6 novos desde ontem",
            icon: CalendarDays,
            tint: "bg-primary/10 text-primary",
          },
          {
            label: "Ocupação da agenda",
            value: "86%",
            hint: "Nesta semana",
            icon: Users,
            tint: "bg-primary-strong/15 text-primary-strong",
          },
          {
            label: "Aguardando confirmação",
            value: "06",
            hint: "Requer atenção",
            icon: Clock3,
            tint: "bg-amber-50 text-amber-600",
          },
          {
            label: "Cancelamentos",
            value: "02",
            hint: "Hoje",
            icon: X,
            tint: "bg-red-50 text-red-600",
          },
        ];

  const changeMonth = (amount: number) => {
    setCalendarMonth(
      month => new Date(month.getFullYear(), month.getMonth() + amount, 1)
    );
    setSelectedDay(1);
  };

  const dashboardHeader = (
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div>
        <p className="mb-2 text-sm font-medium text-primary">
          {isPatient
            ? "Quarta-feira, 17 de junho de 2026"
            : "Resumo operacional"}
        </p>
        <h2 className="text-3xl font-bold tracking-[-0.03em]">
          {isPatient
            ? "Seu cuidado em dia."
            : role === "doctor"
              ? "Sua agenda, sob controle."
              : "A clínica em movimento."}
        </h2>
        <p className="mt-2 text-sm text-slate-600">
          {isPatient
            ? "Acompanhe seus próximos passos e cuide do seu tempo."
            : "Veja os principais indicadores de hoje."}
        </p>
      </div>
      {isPatient && (
        <Button
          onClick={() => go("schedule")}
          className="h-10 shrink-0 bg-primary text-white hover:bg-primary-strong"
        >
          <CalendarDays className="mr-2 h-4 w-4" />
          Novo agendamento
        </Button>
      )}
    </div>
  );

  const statsGrid = (
    <div
      className={`grid gap-4 ${isPatient ? "sm:grid-cols-3" : "sm:grid-cols-2 2xl:grid-cols-4"}`}
    >
      {stats.map(item => (
        <Card
          key={item.label}
          className="rounded-xl border-0 bg-white shadow-[0_1px_4px_rgba(15,23,42,0.05)]"
        >
          <CardContent className="flex items-center justify-between gap-3 p-4">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-600">{item.label}</p>
              <p className="mt-1.5 text-2xl font-bold leading-none">
                {item.value}
              </p>
              <p className="mt-2 truncate text-xs text-slate-600">
                {item.hint}
              </p>
            </div>
            <div className={`shrink-0 rounded-full p-2.5 ${item.tint}`}>
              <item.icon className="h-4 w-4" />
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );

  const appointmentsCard = (
    <Card className="flex min-h-[260px] flex-1 flex-col rounded-xl border-0 bg-white shadow-[0_1px_4px_rgba(15,23,42,0.05)]">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 px-5 pb-3 pt-5">
        <div>
          <CardTitle className="text-base">
            {isPatient ? "Próximos cuidados" : "Agenda de hoje"}
          </CardTitle>
          <p className="mt-1 text-xs text-slate-600">
            {isPatient
              ? "Seus próximos compromissos de saúde"
              : "Resumo dos atendimentos"}
          </p>
        </div>
        {isPatient && (
          <button
            type="button"
            onClick={() => go("history")}
            className="text-xs font-semibold text-primary hover:underline"
          >
            Ver todos
          </button>
        )}
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-2 px-5 pb-5">
        {appointments.slice(0, isPatient ? 2 : 1).map(item => (
          <div
            key={item.id}
            className="flex flex-wrap items-center gap-3 rounded-xl bg-background p-3 sm:flex-nowrap"
          >
            <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-secondary text-primary">
              <span className="text-sm font-bold leading-none">{item.day}</span>
              <span className="mt-1 text-[9px] font-bold">{item.month}</span>
            </div>
            <div className="min-w-[130px] flex-1">
              <p className="truncate text-sm font-semibold">{item.title}</p>
              <p className="mt-1 truncate text-xs text-slate-600">
                {item.professional} · {item.time}
              </p>
            </div>
            <div className="ml-auto flex w-full items-center justify-end gap-2 sm:w-auto">
              <Badge
                variant="outline"
                className={`whitespace-nowrap border-0 text-[10px] ${item.color}`}
              >
                {item.status}
              </Badge>
              <Button
                variant="ghost"
                size="sm"
                className="h-8 px-2 text-xs text-primary"
                onClick={() => toast.info("Detalhes do agendamento")}
              >
                Detalhes
              </Button>
            </div>
          </div>
        ))}
        <div className="mt-auto flex items-center gap-2 border-t border-slate-200 pt-3 text-xs text-slate-600">
          <ShieldCheck className="h-4 w-4 text-primary" />
          Seus compromissos estão organizados em um só lugar.
        </div>
      </CardContent>
    </Card>
  );

  if (!isPatient) {
    return (
      <div className="space-y-5">
        {dashboardHeader}
        {statsGrid}
        {appointmentsCard}
      </div>
    );
  }

  return (
    <div className="grid items-stretch gap-5 min-[1200px]:min-h-[calc(100vh-8rem)] min-[1200px]:grid-cols-[minmax(0,2.2fr)_minmax(280px,0.9fr)]">
      <section className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => go("profile")}
            className="h-9 rounded-lg border-slate-200 bg-white px-3 text-xs text-slate-600 hover:border-primary/30 hover:bg-secondary hover:text-primary"
          >
            <UserRound className="mr-1.5 h-4 w-4" />
            Perfil
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => go("my-data")}
            className="h-9 rounded-lg border-slate-200 bg-white px-3 text-xs text-slate-600 hover:border-primary/30 hover:bg-secondary hover:text-primary"
          >
            <FileText className="mr-1.5 h-4 w-4" />
            Meus dados
          </Button>
        </div>
        {dashboardHeader}
        {statsGrid}
        {appointmentsCard}
      </section>

      <aside className="flex min-w-0 flex-col gap-4 min-[1200px]:sticky min-[1200px]:top-24">
        <Card className="rounded-xl border-0 bg-white shadow-[0_1px_4px_rgba(15,23,42,0.05)]">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 px-5 pb-3 pt-5">
            <div>
              <CardTitle className="text-base">Calendário rápido</CardTitle>
              <p className="mt-1 text-xs capitalize text-slate-600">
                {monthLabel}
              </p>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Mês anterior"
                onClick={() => changeMonth(-1)}
                className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Próximo mês"
                onClick={() => changeMonth(1)}
                className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </CardHeader>
          <CardContent className="px-5 pb-5">
            <div className="mb-2 grid grid-cols-7 text-center text-[10px] font-semibold uppercase text-slate-600">
              {["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map(day => (
                <span key={day} className="py-1">
                  {day}
                </span>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-y-1 text-center">
              {calendarCells.map((day, index) =>
                day === null ? (
                  <span key={`empty-${index}`} aria-hidden="true" />
                ) : (
                  <button
                    key={day}
                    type="button"
                    aria-label={`${day} de ${monthLabel}`}
                    aria-pressed={selectedDay === day}
                    onClick={() => setSelectedDay(day)}
                    className={`relative mx-auto flex h-8 w-8 items-center justify-center rounded-full text-xs transition-colors ${
                      selectedDay === day
                        ? "bg-primary font-semibold text-white"
                        : "text-slate-600 hover:bg-secondary hover:text-primary"
                    }`}
                  >
                    {day}
                    {appointmentDays.includes(day) && (
                      <span
                        className={`absolute bottom-0.5 h-1 w-1 rounded-full ${
                          selectedDay === day ? "bg-white" : "bg-primary"
                        }`}
                      />
                    )}
                  </button>
                )
              )}
            </div>
            <div className="mt-3 flex items-center gap-2 rounded-lg bg-background px-3 py-2 text-xs text-slate-600">
              <span className="h-2 w-2 rounded-full bg-primary" />
              {appointmentDays.includes(selectedDay)
                ? `Você tem um cuidado agendado para ${selectedDay} de ${monthLabel}.`
                : `Nenhum agendamento em ${selectedDay} de ${monthLabel}.`}
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-xl border-0 bg-white shadow-[0_1px_4px_rgba(15,23,42,0.05)]">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 px-5 pb-3 pt-5">
            <CardTitle className="text-base">Notificações recentes</CardTitle>
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-secondary text-primary">
              <Bell className="h-3.5 w-3.5" />
            </span>
          </CardHeader>
          <CardContent className="space-y-3 px-5 pb-5">
            <div className="flex gap-3">
              <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-primary" />
              <div>
                <p className="text-xs font-semibold text-slate-600">
                  Consulta confirmada
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Dra. Camila Ribeiro · 18 jun, às 09:30
                </p>
                <p className="mt-1 text-[10px] text-slate-600">Hoje, 09:14</p>
              </div>
            </div>
            <div className="border-t border-slate-200 pt-3">
              <div className="flex gap-3">
                <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-amber-400" />
                <div>
                  <p className="text-xs font-semibold text-slate-600">
                    Pagamento pendente
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    Exame de imagem · vence em 22 jun
                  </p>
                  <p className="mt-1 text-[10px] text-slate-600">
                    Ontem, 16:42
                  </p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </aside>
    </div>
  );
}

function Booking({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState(1);
  const [type, setType] = useState("Consulta médica");
  const [selected, setSelected] = useState(doctors[0].name);
  const [method, setMethod] = useState("Pix");
  const steps = ["Tipo", "Profissional", "Horário", "Pagamento"];
  return (
    <div className="mx-auto max-w-4xl space-y-7">
      <div>
        <button
          className="mb-4 text-sm font-semibold text-primary"
          onClick={onDone}
        >
          Voltar ao painel
        </button>
        <h2 className="text-3xl font-bold tracking-tight">Novo agendamento</h2>
        <p className="mt-2 text-slate-600">
          Escolha o melhor momento para cuidar de você.
        </p>
      </div>
      <div className="flex items-center gap-2 overflow-x-auto pb-2">
        {steps.map((name, index) => (
          <div key={name} className="flex min-w-fit items-center gap-2">
            <div
              className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold ${step > index + 1 ? "bg-primary-strong text-white" : step === index + 1 ? "bg-primary text-white" : "bg-slate-100 text-slate-600"}`}
            >
              {step > index + 1 ? <Check className="h-4 w-4" /> : index + 1}
            </div>
            <span
              className={`text-sm ${step === index + 1 ? "font-bold text-primary" : "text-slate-600"}`}
            >
              {name}
            </span>
            {index < 3 && (
              <div className="mx-2 h-px w-8 bg-slate-200 sm:w-16" />
            )}
          </div>
        ))}
      </div>
      <Card className="border-0 shadow-sm">
        <CardContent className="p-6 sm:p-9">
          {step === 1 && (
            <div className="space-y-6">
              <div>
                <h3 className="text-xl font-bold">O que você precisa?</h3>
                <p className="mt-1 text-sm text-slate-600">
                  Selecione uma opção para começar.
                </p>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                {["Consulta médica", "Exame laboratorial"].map(item => (
                  <button
                    key={item}
                    onClick={() => setType(item)}
                    className={`rounded-2xl border-2 p-6 text-left transition ${type === item ? "border-primary bg-primary/5" : "border-slate-200 hover:border-primary/40"}`}
                  >
                    <div
                      className={`mb-5 flex h-12 w-12 items-center justify-center rounded-xl ${type === item ? "bg-primary text-white" : "bg-slate-100 text-slate-600"}`}
                    >
                      {item.startsWith("Consulta") ? (
                        <Stethoscope className="h-6 w-6" />
                      ) : (
                        <FileText className="h-6 w-6" />
                      )}
                    </div>
                    <p className="font-bold">{item}</p>
                    <p className="mt-1 text-sm text-slate-600">
                      {item.startsWith("Consulta")
                        ? "Encontre o especialista ideal para você."
                        : "Laboratoriais e exames de imagem."}
                    </p>
                  </button>
                ))}
              </div>
              <Button
                onClick={() => setStep(2)}
                className="h-11 w-full bg-primary text-white hover:bg-primary-strong"
              >
                Continuar
              </Button>
            </div>
          )}
          {step === 2 && (
            <div className="space-y-6">
              <div>
                <h3 className="text-xl font-bold">Encontre seu profissional</h3>
                <p className="mt-1 text-sm text-slate-600">
                  Filtre por especialidade, nome ou localização.
                </p>
              </div>
              <div className="relative">
                <Search className="absolute left-3 top-3 h-4 w-4 text-slate-600" />
                <Input
                  className="pl-9"
                  placeholder="Buscar por nome ou especialidade"
                />
              </div>
              <div className="space-y-3">
                {doctors.map(doctor => (
                  <button
                    key={doctor.name}
                    onClick={() => setSelected(doctor.name)}
                    className={`flex w-full items-center gap-4 rounded-2xl border p-4 text-left transition ${selected === doctor.name ? "border-primary bg-primary/5" : "border-slate-200 hover:border-primary/40"}`}
                  >
                    <div
                      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${doctor.accent} text-sm font-bold text-white`}
                    >
                      {doctor.initials}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-bold">{doctor.name}</p>
                      <p className="text-sm text-slate-600">
                        {doctor.specialty} · {doctor.crm}
                      </p>
                      <p className="mt-1 text-xs text-amber-600">
                        ★ {doctor.rating}{" "}
                        <span className="text-slate-600">· {doctor.price}</span>
                      </p>
                    </div>
                    {selected === doctor.name && (
                      <div className="flex h-6 w-6 items-center justify-center rounded-full bg-primary-strong text-white">
                        <Check className="h-4 w-4" />
                      </div>
                    )}
                  </button>
                ))}
              </div>
              <Button
                onClick={() => setStep(3)}
                className="h-11 w-full bg-primary text-white hover:bg-primary-strong"
              >
                Escolher horário
              </Button>
            </div>
          )}
          {step === 3 && (
            <div className="space-y-6">
              <div>
                <h3 className="text-xl font-bold">Escolha o melhor horário</h3>
                <p className="mt-1 text-sm text-slate-600">
                  O horário fica reservado por 10 minutos.
                </p>
              </div>
              <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4 text-sm text-primary">
                <Clock3 className="mr-2 inline h-4 w-4" /> Você terá 10:00
                minutos para concluir a confirmação.
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  "18 jun · 09:30",
                  "18 jun · 11:00",
                  "19 jun · 14:00",
                  "20 jun · 08:30",
                  "20 jun · 10:00",
                  "21 jun · 15:30",
                  "23 jun · 09:00",
                  "23 jun · 16:00",
                ].map(time => (
                  <button
                    key={time}
                    onClick={() => setSelected(time)}
                    className={`rounded-xl border px-3 py-3 text-sm font-semibold transition ${selected === time ? "border-primary bg-primary text-white" : "border-slate-200 hover:border-primary"}`}
                  >
                    {time}
                  </button>
                ))}
              </div>
              <Button
                onClick={() => setStep(4)}
                className="h-11 w-full bg-primary text-white hover:bg-primary-strong"
              >
                Revisar agendamento
              </Button>
            </div>
          )}
          {step === 4 && (
            <div className="space-y-6">
              <div>
                <h3 className="text-xl font-bold">Confirme e pague</h3>
                <p className="mt-1 text-sm text-slate-600">
                  O agendamento será confirmado após o pagamento.
                </p>
              </div>
              <div className="rounded-2xl bg-slate-50 p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-slate-600">{type}</p>
                    <p className="mt-1 font-bold">
                      {selected === doctors[0].name
                        ? doctors[0].name
                        : selected}
                    </p>
                  </div>
                  <Badge className="bg-primary-strong text-white">R$ 280,00</Badge>
                </div>
                <div className="mt-5 grid gap-3 border-t border-slate-200 pt-4 text-sm sm:grid-cols-2">
                  <span>
                    <strong>Data e hora</strong>
                    <br />
                    <span className="text-slate-600">18 de junho, 09:30</span>
                  </span>
                  <span>
                    <strong>Local</strong>
                    <br />
                    <span className="text-slate-600">
                      Clínica saude · Sala 02
                    </span>
                  </span>
                </div>
              </div>
              <div>
                <p className="mb-3 text-sm font-bold">Forma de pagamento</p>
                <div className="grid grid-cols-3 gap-3">
                  <button
                    onClick={() => setMethod("Pix")}
                    className={`rounded-xl border-2 p-4 text-left ${method === "Pix" ? "border-primary bg-primary/5" : "border-slate-200"}`}
                  >
                    <p className="font-bold">Pix</p>
                    <p className="mt-1 text-xs text-slate-600">
                      Aprovação imediata
                    </p>
                  </button>
                  <button
                    onClick={() => setMethod("Cartão de crédito")}
                    className={`rounded-xl border-2 p-4 text-left ${method === "Cartão de crédito" ? "border-primary bg-primary/5" : "border-slate-200"}`}
                  >
                    <p className="font-bold">Cartão de crédito</p>
                    <p className="mt-1 text-xs text-slate-600">
                      Até 6x sem juros
                    </p>
                  </button>
                  <button
                    onClick={() => setMethod("Pagar presencialmente")}
                    className={`rounded-xl border-2 p-4 text-left ${method === "Pagar presencialmente" ? "border-primary bg-primary/5" : "border-slate-200"}`}
                  >
                    <p className="font-bold">Pagar presencialmente</p>
                    <p className="mt-1 text-xs text-slate-600">
                      Pagamento no local
                    </p>
                  </button>
                </div>
              </div>
              <Button
                onClick={() => {
                  if (method === "Pagar presencialmente") {
                    toast.success(
                      "Agendamento confirmado para pagamento presencial."
                    );
                    onDone();
                    return;
                  }
                  toast.success(
                    "Pagamento confirmado e agendamento realizado!"
                  );
                  onDone();
                }}
                className="h-12 w-full bg-primary text-base text-white hover:bg-primary-strong"
              >
                <ShieldCheck className="mr-2 h-4 w-4" />{" "}
                {method === "Pagar presencialmente"
                  ? "Confirmar agendamento"
                  : `Pagar com ${method}`}
              </Button>
              <p className="text-center text-xs text-slate-600">
                Pagamento seguro · Seus dados estão protegidos
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}


function PatientHistory() {
  return (
    <div className="space-y-7">
      <div>
        <h2 className="text-3xl font-bold tracking-tight">Meus agendamentos</h2>
        <p className="mt-2 text-slate-600">
          Acompanhe consultas, exames e pagamentos.
        </p>
      </div>
      <Card className="border-0 shadow-sm">
        <CardContent className="divide-y divide-slate-100 p-0">
          {appointments.map(item => (
            <div
              key={item.id}
              className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center"
            >
              <div
                className={`flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl ${item.color}`}
              >
                <span className="font-bold">{item.day}</span>
                <span className="text-[10px] font-bold">{item.month}</span>
              </div>
              <div className="flex-1">
                <p className="font-bold">{item.title}</p>
                <p className="mt-1 text-sm text-slate-600">
                  {item.professional} · {item.time}
                </p>
                <Badge
                  variant="outline"
                  className="mt-2 border-slate-200 text-slate-600"
                >
                  {item.status}
                </Badge>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  onClick={() =>
                    toast.info(
                      "O reagendamento abrirá os horários deste profissional."
                    )
                  }
                >
                  Reagendar
                </Button>
                <Button
                  variant="outline"
                  className="text-red-600 hover:text-red-700"
                  onClick={() =>
                    toast.success("Solicitação de cancelamento registrada.")
                  }
                >
                  Cancelar
                </Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

function DemoPreviewPage({ title }: { title: string }) {
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-3xl font-bold tracking-tight">{title}</h2>
        <p className="mt-2 text-slate-500">
          Esta página pode ser explorada na demonstração. Conecte o Supabase
          para carregar e salvar dados reais.
        </p>
      </div>
      <Card className="border-0 shadow-sm">
        <CardContent className="p-6 text-sm text-slate-600">
          Os dados e ações desta demonstração são apenas ilustrativos e não são
          persistidos.
        </CardContent>
      </Card>
    </div>
  );
}

const demoTitles: Record<string, string> = {
  profile: "Perfil",
  "edit-profile": "Editar perfil",
  "my-data": "Meus dados",
  dependents: "Pacientes e dependentes",
  patients: "Meus pacientes",
  reports: "Relatórios",
  team: "Equipe",
};

export default function DemoContent({
  role,
  active,
  go,
}: {
  role: Role;
  active: string;
  go: (section: string) => void;
}) {
  if (active === "overview") return <Overview role={role} go={go} />;
  if (active === "schedule" && role === "patient") {
    return <Booking onDone={() => go("overview")} />;
  }
  if (active === "history" && role === "patient") return <PatientHistory />;
  const title =
    active === "agenda"
      ? role === "doctor"
        ? "Minha agenda"
        : "Agenda da clínica"
      : active === "schedule"
        ? "Agendamento em nome do paciente"
        : (demoTitles[active] ?? "Demonstração");
  return <DemoPreviewPage title={title} />;
}
