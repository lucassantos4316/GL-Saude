import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Database } from "@/lib/database.types";
import { supabase } from "@/lib/supabase";
import { trpc } from "@/lib/trpc";
import { onlyDigits } from "@shared/registration";
import { Check, Search } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import {
  ageFrom,
  formatCurrency,
  formatDayHeading,
  formatTime,
  shiftDay,
  todayKey,
} from "./staffFormat";

type Modality = "in_person" | "telehealth";
type InsurancePlan =
  Database["public"]["Tables"]["clinic_insurance_plans"]["Row"];
type AvailabilitySlot = {
  starts_at: string;
  ends_at: string;
  local_date: string;
  timezone: string;
};
type PatientMatch = {
  patient_profile_id: string;
  full_name: string;
  birth_date: string | null;
  is_self: boolean;
  bookable: boolean;
};

const modalityLabels: Record<Modality, string> = {
  in_person: "Presencial",
  telehealth: "Teleconsulta",
};

function formatCpf(value: string) {
  return onlyDigits(value)
    .slice(0, 11)
    .replace(/^(\d{3})(\d)/, "$1.$2")
    .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d{1,2})$/, ".$1-$2");
}

/**
 * Agendamento feito pela recepção em nome de um paciente já cadastrado.
 * O paciente é localizado pelo CPF (cada busca fica registrada) e o
 * agendamento nasce confirmado.
 */
export function StaffBooking({
  clinicId,
  onViewAgenda,
}: {
  clinicId?: string;
  onViewAgenda: () => void;
}) {
  const utils = trpc.useUtils();
  const [cpf, setCpf] = useState("");
  const [patient, setPatient] = useState<PatientMatch | null>(null);
  const [professionalId, setProfessionalId] = useState("");
  const [modalities, setModalities] = useState<Modality[]>([]);
  const [modality, setModality] = useState<Modality>("in_person");
  const [plans, setPlans] = useState<InsurancePlan[]>([]);
  const [coverageType, setCoverageType] = useState<"private" | "insurance">(
    "private"
  );
  const [planId, setPlanId] = useState("");
  const [memberNumber, setMemberNumber] = useState("");
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedStart, setSelectedStart] = useState("");
  const [createdId, setCreatedId] = useState<string | null>(null);

  const findPatients = trpc.staff.findPatients.useMutation({
    onSuccess: results => {
      setPatient(null);
      if (!results?.length) {
        toast.info("Nenhum paciente encontrado com este CPF.");
      }
    },
    onError: error => toast.error(error.message),
  });
  const professionals = trpc.clinic.professionals.useQuery(
    clinicId ? { clinicId } : undefined
  );
  const professional = professionals.data?.find(
    item => item.id === professionalId
  );
  // Chave estável: novas buscas da lista não devem apagar as escolhas.
  const professionalKey = professional
    ? `${professional.id}|${professional.clinic_id}`
    : "";

  useEffect(() => {
    setModalities([]);
    setPlans([]);
    setSelectedDate("");
    setSelectedStart("");
    setCoverageType("private");
    setPlanId("");
    if (!professionalKey) return;
    const [selectedId, selectedClinicId] = professionalKey.split("|");
    let active = true;
    void (async () => {
      const [modalityResult, planResult] = await Promise.all([
        supabase
          .from("professional_modalities")
          .select("modality")
          .eq("professional_id", selectedId)
          .eq("active", true),
        supabase
          .from("clinic_insurance_plans")
          .select("*")
          .eq("clinic_id", selectedClinicId)
          .eq("active", true)
          .order("insurer_name"),
      ]);
      if (!active) return;
      if (modalityResult.error || planResult.error) {
        toast.error("Não foi possível carregar as opções do profissional.");
        return;
      }
      const enabled = (modalityResult.data ?? []).map(
        item => item.modality as Modality
      );
      setModalities(enabled);
      if (enabled.length) setModality(enabled[0]);
      setPlans(
        (planResult.data ?? []).filter(
          plan =>
            !plan.professional_id || plan.professional_id === selectedId
        )
      );
    })();
    return () => {
      active = false;
    };
  }, [professionalKey]);

  const from = todayKey();
  const to = shiftDay(from, 13);
  const availability = trpc.clinic.availability.useQuery(
    { professionalId, from, to, modality },
    { enabled: Boolean(professionalId && modalities.includes(modality)) }
  );
  const slots = (availability.data ?? []) as AvailabilitySlot[];
  const dates = useMemo(
    () => Array.from(new Set(slots.map(slot => slot.local_date))),
    [slots]
  );
  const daySlots = slots.filter(slot => slot.local_date === selectedDate);
  const selectedSlot = slots.find(slot => slot.starts_at === selectedStart);
  const selectedPlan = plans.find(plan => plan.id === planId);

  useEffect(() => {
    if (dates.length && !dates.includes(selectedDate)) {
      setSelectedDate(dates[0]);
      setSelectedStart("");
    }
  }, [dates, selectedDate]);

  const createAppointment = trpc.staff.createAppointment.useMutation({
    onSuccess: async id => {
      setCreatedId(id);
      await utils.operator.clinicAgenda.invalidate();
      toast.success("Agendamento confirmado.");
    },
    onError: error => {
      toast.error(error.message);
      void availability.refetch();
    },
  });

  const reset = () => {
    setCpf("");
    setPatient(null);
    setProfessionalId("");
    setSelectedStart("");
    setMemberNumber("");
    setCreatedId(null);
    findPatients.reset();
    createAppointment.reset();
  };

  const search = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (onlyDigits(cpf).length !== 11) {
      toast.error("Informe os 11 dígitos do CPF.");
      return;
    }
    findPatients.mutate({ cpf });
  };

  const canSubmit =
    patient &&
    professional &&
    selectedSlot &&
    (coverageType === "private" ||
      (selectedPlan &&
        (!selectedPlan.requires_member_number || memberNumber.trim())));

  const submit = () => {
    if (!patient || !professional || !selectedSlot) return;
    createAppointment.mutate({
      professionalId: professional.id,
      startsAt: new Date(selectedSlot.starts_at),
      endsAt: new Date(selectedSlot.ends_at),
      patientProfileId: patient.patient_profile_id,
      modality,
      coverageType,
      insurancePlanId: coverageType === "insurance" ? planId : null,
      insuranceMemberNumber:
        coverageType === "insurance" ? memberNumber.trim() || null : null,
    });
  };

  if (createdId && patient && professional && selectedSlot) {
    return (
      <Card className="mx-auto max-w-xl border-0 shadow-sm">
        <CardContent className="space-y-5 p-7 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
            <Check className="h-7 w-7" />
          </div>
          <div>
            <h2 className="text-2xl font-bold">Agendamento confirmado</h2>
            <p className="mt-2 text-sm text-slate-600">
              {patient.full_name} com {professional.display_name},{" "}
              {formatDayHeading(selectedSlot.local_date)} às{" "}
              {formatTime(selectedSlot.starts_at, selectedSlot.timezone)}.
            </p>
            <p className="mt-1 text-xs text-slate-500">Protocolo: {createdId}</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button type="button" variant="outline" className="flex-1" onClick={reset}>
              Novo agendamento
            </Button>
            <Button
              type="button"
              className="flex-1 bg-primary text-white hover:bg-primary-strong"
              onClick={onViewAgenda}
            >
              Ver agenda
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h2 className="text-3xl font-bold tracking-tight">
          Agendar para paciente
        </h2>
        <p className="mt-2 text-slate-600">
          Localize o paciente pelo CPF. O agendamento feito pela recepção já
          nasce confirmado.
        </p>
      </div>

      <Card className="border-0 shadow-sm">
        <CardHeader>
          <CardTitle className="text-lg">1. Paciente</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={search} className="flex flex-wrap items-end gap-3">
            <div className="min-w-[220px] flex-1 space-y-2">
              <Label htmlFor="staff-booking-cpf">CPF do paciente</Label>
              <Input
                id="staff-booking-cpf"
                inputMode="numeric"
                autoComplete="off"
                value={cpf}
                onChange={event => setCpf(formatCpf(event.target.value))}
                placeholder="000.000.000-00"
              />
            </div>
            <Button type="submit" variant="outline" disabled={findPatients.isPending}>
              <Search className="mr-2 h-4 w-4" />
              {findPatients.isPending ? "Buscando…" : "Buscar"}
            </Button>
          </form>
          <p className="text-xs text-slate-500">
            Cada busca fica registrada para auditoria. O paciente precisa ter
            conta no GGL saude (titular ou dependente cadastrado).
          </p>
          {findPatients.data?.map(match => (
            <button
              key={match.patient_profile_id}
              type="button"
              disabled={!match.bookable}
              aria-pressed={patient?.patient_profile_id === match.patient_profile_id}
              onClick={() => setPatient(match)}
              className={`flex w-full items-center justify-between gap-3 rounded-xl border p-4 text-left disabled:cursor-not-allowed disabled:opacity-60 ${
                patient?.patient_profile_id === match.patient_profile_id
                  ? "border-primary bg-primary/5"
                  : "border-slate-200"
              }`}
            >
              <span>
                <strong className="block">{match.full_name}</strong>
                <span className="text-sm text-slate-600">
                  {match.is_self ? "Titular da conta" : "Dependente"}
                  {ageFrom(match.birth_date) !== null &&
                    ` · ${ageFrom(match.birth_date)} anos`}
                </span>
              </span>
              {!match.bookable && (
                <Badge variant="outline">Aguardando autorização</Badge>
              )}
            </button>
          ))}
        </CardContent>
      </Card>

      {patient && (
        <Card className="border-0 shadow-sm">
          <CardHeader>
            <CardTitle className="text-lg">2. Profissional e horário</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="staff-booking-professional">Profissional</Label>
                <Select value={professionalId} onValueChange={setProfessionalId}>
                  <SelectTrigger id="staff-booking-professional">
                    <SelectValue placeholder="Selecione" />
                  </SelectTrigger>
                  <SelectContent>
                    {(professionals.data ?? []).map(item => (
                      <SelectItem key={item.id} value={item.id}>
                        {item.display_name} · {item.specialty}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="staff-booking-modality">Modalidade</Label>
                <Select
                  value={modality}
                  disabled={!modalities.length}
                  onValueChange={value => {
                    setModality(value as Modality);
                    setSelectedStart("");
                  }}
                >
                  <SelectTrigger id="staff-booking-modality">
                    <SelectValue
                      placeholder={
                        professional ? "Nenhuma habilitada" : "Escolha o profissional"
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {modalities.map(value => (
                      <SelectItem key={value} value={value}>
                        {modalityLabels[value]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {professional && availability.isLoading && (
              <p className="text-sm text-slate-600" role="status">
                Carregando horários…
              </p>
            )}
            {availability.isError && (
              <p className="text-sm text-red-700" role="alert">
                {availability.error.message}
              </p>
            )}
            {professional && !availability.isLoading && dates.length === 0 && (
              <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
                Sem horários livres nos próximos 14 dias.
              </p>
            )}
            {dates.length > 0 && (
              <div className="space-y-3">
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {dates.map(date => (
                    <Button
                      key={date}
                      type="button"
                      size="sm"
                      variant={date === selectedDate ? "default" : "outline"}
                      className={
                        date === selectedDate
                          ? "shrink-0 bg-primary text-white hover:bg-primary-strong"
                          : "shrink-0"
                      }
                      onClick={() => {
                        setSelectedDate(date);
                        setSelectedStart("");
                      }}
                    >
                      {formatDayHeading(date)}
                    </Button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                  {daySlots.map(slot => (
                    <Button
                      key={slot.starts_at}
                      type="button"
                      size="sm"
                      variant={slot.starts_at === selectedStart ? "default" : "outline"}
                      className={
                        slot.starts_at === selectedStart
                          ? "bg-primary text-white hover:bg-primary-strong"
                          : ""
                      }
                      aria-pressed={slot.starts_at === selectedStart}
                      onClick={() => setSelectedStart(slot.starts_at)}
                    >
                      {formatTime(slot.starts_at, slot.timezone)}
                    </Button>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {patient && selectedSlot && professional && (
        <Card className="border-0 shadow-sm">
          <CardHeader>
            <CardTitle className="text-lg">3. Cobertura e confirmação</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                aria-pressed={coverageType === "private"}
                onClick={() => {
                  setCoverageType("private");
                  setPlanId("");
                }}
                className={`rounded-xl border p-4 text-left ${
                  coverageType === "private"
                    ? "border-primary bg-primary/5"
                    : "border-slate-200"
                }`}
              >
                <strong className="block">Particular</strong>
                <span className="text-sm text-slate-600">
                  {formatCurrency(professional.consultation_price)} · pagamento
                  na clínica
                </span>
              </button>
              <button
                type="button"
                disabled={!plans.length}
                aria-pressed={coverageType === "insurance"}
                onClick={() => setCoverageType("insurance")}
                className={`rounded-xl border p-4 text-left disabled:cursor-not-allowed disabled:opacity-50 ${
                  coverageType === "insurance"
                    ? "border-primary bg-primary/5"
                    : "border-slate-200"
                }`}
              >
                <strong className="block">Convênio</strong>
                <span className="text-sm text-slate-600">
                  {plans.length ? "Planos da clínica" : "Nenhum plano habilitado"}
                </span>
              </button>
            </div>
            {coverageType === "insurance" && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="staff-booking-plan">Plano</Label>
                  <Select value={planId} onValueChange={setPlanId}>
                    <SelectTrigger id="staff-booking-plan">
                      <SelectValue placeholder="Selecione" />
                    </SelectTrigger>
                    <SelectContent>
                      {plans.map(plan => (
                        <SelectItem key={plan.id} value={plan.id}>
                          {plan.insurer_name} · {plan.plan_name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {selectedPlan?.requires_member_number && (
                  <div className="space-y-2">
                    <Label htmlFor="staff-booking-member">
                      Número da carteirinha
                    </Label>
                    <Input
                      id="staff-booking-member"
                      maxLength={80}
                      value={memberNumber}
                      onChange={event => setMemberNumber(event.target.value)}
                    />
                  </div>
                )}
              </div>
            )}
            <div className="rounded-xl bg-slate-50 p-4 text-sm leading-6">
              <p>
                <strong>Paciente:</strong> {patient.full_name}
              </p>
              <p>
                <strong>Profissional:</strong> {professional.display_name}
              </p>
              <p>
                <strong>Horário:</strong> {formatDayHeading(selectedSlot.local_date)}{" "}
                às {formatTime(selectedSlot.starts_at, selectedSlot.timezone)} ·{" "}
                {modalityLabels[modality]}
              </p>
            </div>
            <Button
              type="button"
              className="w-full bg-primary text-white hover:bg-primary-strong"
              disabled={!canSubmit || createAppointment.isPending}
              onClick={submit}
            >
              {createAppointment.isPending ? "Agendando…" : "Confirmar agendamento"}
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
