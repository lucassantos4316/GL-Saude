import type { PublicProfessional } from "@/lib/supabaseTypes";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import { listClinicCatalog } from "@/lib/clinicCatalog";
import { trpc } from "@/lib/trpc";
import type { Database } from "@/lib/database.types";
import { isAdult } from "@shared/registration";
import {
  Building2,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FileText,
  LoaderCircle,
  MapPin,
  Search,
  Stethoscope,
} from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";

type Clinic = Pick<
  Database["public"]["Tables"]["clinics"]["Row"],
  | "id"
  | "name"
  | "city"
  | "timezone"
  | "address"
  | "phone"
  | "logo_url"
  | "operating_info"
>;
type Professional = PublicProfessional;
type BookingKind = "consultation" | "exam";
type Modality = "in_person" | "telehealth";
type CoverageType = "private" | "insurance";
type InsurancePlan =
  Database["public"]["Tables"]["clinic_insurance_plans"]["Row"];
type AvailabilitySlot = {
  starts_at: string;
  ends_at: string;
  local_date: string;
  timezone: string;
};
const steps = [
  "Clínica",
  "Especialidade",
  "Profissional",
  "Cobertura",
  "Data e horário",
  "Paciente",
  "Revisão",
];

function dateInTimezone(value: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find(item => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function addCalendarDays(value: string, days: number) {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

function formatLocalDate(
  value: string,
  timezone: string,
  options: Intl.DateTimeFormatOptions
) {
  return new Intl.DateTimeFormat("pt-BR", {
    ...options,
    timeZone: timezone,
  }).format(new Date(value));
}

function normalizeSpecialty(value: string) {
  const normalized = value
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR");

  if (normalized === "cardiologista") return "cardiologia";
  if (normalized === "pediatra") return "pediatria";
  if (normalized === "clinico geral") return "clinica geral";
  return normalized;
}

function downloadReservationCalendarFile(
  id: string,
  start: string,
  end: string,
  summary: string,
  description: string
) {
  const escapeIcsText = (value: string) =>
    value
      .replace(/\\/g, "\\\\")
      .replace(/;/g, "\\;")
      .replace(/,/g, "\\,")
      .replace(/\n/g, "\\n");
  const toUtc = (value: string) =>
    new Date(value)
      .toISOString()
      .replace(/[-:]/g, "")
      .replace(/\.\d{3}/, "");
  const content = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//GL Saude//Agendamento//PT-BR",
    "BEGIN:VEVENT",
    `UID:${id}@glsaude`,
    `DTSTAMP:${toUtc(new Date().toISOString())}`,
    `DTSTART:${toUtc(start)}`,
    `DTEND:${toUtc(end)}`,
    "STATUS:TENTATIVE",
    `SUMMARY:${escapeIcsText(summary)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  const url = URL.createObjectURL(
    new Blob([content], { type: "text/calendar;charset=utf-8" })
  );
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `gl-saude-reserva-${id}.ics`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export default function AppointmentBooking({
  onDone,
  onViewAppointments,
  onManagePatientProfiles,
  initialKind = "consultation",
  initialProfessionalId,
  initialClinicId,
}: {
  onDone: () => void;
  onViewAppointments: () => void;
  onManagePatientProfiles: () => void;
  initialKind?: BookingKind;
  initialProfessionalId?: string;
  initialClinicId?: string;
}) {
  const utils = trpc.useUtils();
  const [clinics, setClinics] = useState<Clinic[]>([]);
  const [clinicsLoading, setClinicsLoading] = useState(isSupabaseConfigured);
  const [clinicsError, setClinicsError] = useState(false);
  const [clinicLoadAttempt, setClinicLoadAttempt] = useState(0);
  const [clinicMetadataUnavailable, setClinicMetadataUnavailable] =
    useState(false);
  const [clinicSearch, setClinicSearch] = useState("");
  const [clinicId, setClinicId] = useState(initialClinicId ?? "");
  const [specialty, setSpecialty] = useState("");
  const [professionalId, setProfessionalId] = useState(
    initialProfessionalId ?? ""
  );
  const [kind, setKind] = useState<BookingKind>(initialKind);
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5 | 6 | 7>(
    initialProfessionalId ? 4 : initialClinicId ? 2 : 1
  );
  const [modality, setModality] = useState<Modality>("in_person");
  const [coverageType, setCoverageType] = useState<CoverageType>("private");
  const [insurancePlanId, setInsurancePlanId] = useState("");
  const [insuranceMemberNumber, setInsuranceMemberNumber] = useState("");
  const [modalities, setModalities] = useState<Modality[]>([]);
  const [modalitiesLoading, setModalitiesLoading] = useState(false);
  const [modalitiesError, setModalitiesError] = useState(false);
  const [catalogRetryKey, setCatalogRetryKey] = useState(0);
  const [insurancePlans, setInsurancePlans] = useState<InsurancePlan[]>([]);
  const [insurancePlansLoading, setInsurancePlansLoading] = useState(false);
  const [patientProfileId, setPatientProfileId] = useState("");
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedStart, setSelectedStart] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [reservationId, setReservationId] = useState<string | null>(null);
  const [reservedSlot, setReservedSlot] = useState<AvailabilitySlot | null>(
    null
  );

  const professionals = trpc.clinic.professionals.useQuery(
    clinicId ? { clinicId } : undefined,
    { enabled: kind === "consultation" }
  );
  const specialtyCatalog = trpc.clinic.specialties.useQuery(undefined, {
    enabled: kind === "consultation",
  });
  const patientProfiles = trpc.patientProfiles.list.useQuery();
  const selectableProfiles = (patientProfiles.data ?? []).filter(
    profile =>
      ["self", "guardian_attested", "verified"].includes(
        profile.authorization_status
      ) &&
      (!profile.is_self ||
        Boolean(profile.birth_date && isAdult(profile.birth_date)))
  );
  const selectedClinic = clinics.find(clinic => clinic.id === clinicId);
  const timezone = selectedClinic?.timezone ?? "America/Sao_Paulo";
  const fromDate = dateInTimezone(new Date(), timezone);
  const toDate = addCalendarDays(fromDate, 13);
  const selectedProfessional = professionals.data?.find(
    professional => professional.id === professionalId
  );
  const selectedPatient = selectableProfiles.find(
    profile => profile.id === patientProfileId
  );
  const selectedInsurancePlan = insurancePlans.find(
    plan => plan.id === insurancePlanId
  );
  const filteredClinics = useMemo(() => {
    const search = clinicSearch.trim().toLocaleLowerCase("pt-BR");
    if (!search) return clinics;
    return clinics.filter(clinic =>
      [clinic.name, clinic.city, clinic.address]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase("pt-BR")
        .includes(search)
    );
  }, [clinicSearch, clinics]);
  const specialties = specialtyCatalog.data ?? [];
  const filteredProfessionals = (professionals.data ?? []).filter(
    professional =>
      !specialty ||
      normalizeSpecialty(professional.specialty) ===
        normalizeSpecialty(specialty)
  );
  const availability = trpc.clinic.availability.useQuery(
    {
      professionalId,
      from: fromDate,
      to: toDate,
      modality,
    },
    {
      enabled:
        kind === "consultation" &&
        Boolean(professionalId) &&
        modalities.includes(modality),
      staleTime: 10_000,
      refetchInterval: 30_000,
      refetchOnWindowFocus: true,
    }
  );
  const availableSlots = availability.data;
  const availableDates = useMemo(
    () =>
      Array.from(new Set((availableSlots ?? []).map(slot => slot.local_date))),
    [availableSlots]
  );
  const selectedSlot = availableSlots?.find(
    slot => slot.starts_at === selectedStart
  );

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let active = true;
    setClinicsLoading(true);
    setClinicsError(false);

    void (async () => {
      try {
        const catalog = await listClinicCatalog();
        if (!active) return;
        setClinics(catalog.clinics);
        setClinicMetadataUnavailable(!catalog.extendedMetadataAvailable);
      } catch (error) {
        if (!active) return;
        console.error("[AppointmentBooking] Could not load clinics:", error);
        setClinicsError(true);
      } finally {
        if (active) setClinicsLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [clinicLoadAttempt]);

  useEffect(() => {
    if (!professionalId || !isSupabaseConfigured) {
      setModalities([]);
      return;
    }
    let active = true;
    setModalitiesLoading(true);
    setModalitiesError(false);
    void (async () => {
      const { data, error } = await supabase
        .from("professional_modalities")
        .select("modality")
        .eq("professional_id", professionalId)
        .eq("active", true);
      if (!active) return;
      if (error) {
        console.error("[AppointmentBooking] Could not load modalities:", error);
        setModalities([]);
        setModalitiesError(true);
      } else {
        setModalitiesError(false);
        const values = Array.from(
          new Set((data ?? []).map(item => item.modality))
        ) as Modality[];
        setModalities(values);
        if (values.length && !values.includes(modality)) {
          setModality(values[0]);
        }
      }
      setModalitiesLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [catalogRetryKey, professionalId]);

  useEffect(() => {
    if (!clinicId || !professionalId || !isSupabaseConfigured) {
      setInsurancePlans([]);
      return;
    }
    let active = true;
    setInsurancePlansLoading(true);
    void (async () => {
      const { data, error } = await supabase
        .from("clinic_insurance_plans")
        .select("*")
        .eq("clinic_id", clinicId)
        .eq("active", true)
        .order("insurer_name")
        .order("plan_name");
      if (!active) return;
      if (error) {
        console.error(
          "[AppointmentBooking] Could not load insurance plans:",
          error
        );
        setInsurancePlans([]);
        setErrorMessage("Não foi possível carregar os convênios habilitados.");
      } else {
        setInsurancePlans(
          (data ?? []).filter(
            plan =>
              plan.professional_id === null ||
              plan.professional_id === professionalId
          )
        );
      }
      setInsurancePlansLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [clinicId, professionalId]);

  useEffect(() => {
    if (!patientProfileId && selectableProfiles.length) {
      setPatientProfileId(selectableProfiles[0].id);
    } else if (
      patientProfileId &&
      !selectableProfiles.some(profile => profile.id === patientProfileId)
    ) {
      setPatientProfileId(selectableProfiles[0]?.id ?? "");
    }
  }, [patientProfileId, selectableProfiles]);

  useEffect(() => {
    if (availableDates.length && !availableDates.includes(selectedDate)) {
      setSelectedDate(availableDates[0]);
      setSelectedStart("");
    }
  }, [availableDates, selectedDate]);

  const createAppointment = trpc.clinic.holdSlot.useMutation({
    onSuccess: async id => {
      await utils.clinic.myAppointments.invalidate();
      setReservationId(id);
      toast.success("Reserva temporária criada.");
    },
    onError: error => setErrorMessage(error.message),
  });
  const submitReservation = trpc.clinic.submitHeld.useMutation({
    onSuccess: async () => {
      await utils.clinic.myAppointments.invalidate();
      toast.success("Solicitação enviada para a clínica.");
    },
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage("");
    if (!selectedProfessional || !selectedPatient || !selectedSlot) {
      setErrorMessage(
        "Confira a unidade, o profissional, o horário e o paciente."
      );
      return;
    }

    const startsAt = new Date(selectedSlot.starts_at);
    const endsAt = new Date(selectedSlot.ends_at);
    if (
      !Number.isFinite(startsAt.getTime()) ||
      !Number.isFinite(endsAt.getTime()) ||
      startsAt <= new Date()
    ) {
      setErrorMessage(
        "Esse horário não está mais disponível. Atualize a disponibilidade."
      );
      void availability.refetch();
      return;
    }

    setReservedSlot(selectedSlot);
    createAppointment.mutate({
      professionalId: selectedProfessional.id,
      clinicId: selectedProfessional.clinic_id,
      kind,
      startsAt,
      endsAt,
      patientProfileId: selectedPatient.id,
      modality,
      coverageType,
      insurancePlanId: coverageType === "insurance" ? insurancePlanId : null,
      insuranceMemberNumber:
        coverageType === "insurance"
          ? insuranceMemberNumber.trim() || null
          : null,
    });
  };

  const updateClinic = (value: string) => {
    setClinicId(value);
    setSpecialty("");
    setProfessionalId("");
    setSelectedDate("");
    setSelectedStart("");
    setStep(2);
  };

  const selectProfessional = (value: string) => {
    setProfessionalId(value);
    setInsurancePlanId("");
    setInsuranceMemberNumber("");
    setCoverageType("private");
    setSelectedDate("");
    setSelectedStart("");
  };

  if (reservationId) {
    const submitted = submitReservation.isSuccess;
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <Card className="border-0 shadow-sm">
          <CardContent className="space-y-5 p-7 sm:p-9">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
              <Check className="h-7 w-7" />
            </div>
            <div className="text-center">
              <h2 className="text-2xl font-bold">
                {submitted
                  ? "Solicitação enviada"
                  : "Horário reservado por 10 minutos"}
              </h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                {submitted
                  ? "A clínica vai analisar e confirmar seu atendimento. Acompanhe o status em Meus agendamentos."
                  : "Confira os dados abaixo e envie a solicitação para a clínica antes que a reserva expire."}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-4 text-sm">
              <p>
                <strong>Protocolo:</strong> {reservationId}
              </p>
              {selectedPatient && (
                <p className="mt-1">
                  <strong>Paciente:</strong> {selectedPatient.full_name}
                </p>
              )}
              {selectedProfessional && (
                <p className="mt-1">
                  <strong>Profissional:</strong>{" "}
                  {selectedProfessional.display_name}
                </p>
              )}
              {selectedClinic && (
                <p className="mt-1">
                  <strong>Clínica:</strong> {selectedClinic.name}
                </p>
              )}
              {reservedSlot && (
                <p className="mt-1">
                  <strong>Horário:</strong>{" "}
                  {formatLocalDate(
                    reservedSlot.starts_at,
                    reservedSlot.timezone,
                    {
                      dateStyle: "long",
                      timeStyle: "short",
                    }
                  )}
                </p>
              )}
              <p className="mt-1">
                <strong>Modalidade:</strong>{" "}
                {modality === "in_person" ? "Presencial" : "Teleconsulta"}
              </p>
              <p className="mt-1">
                <strong>Cobertura:</strong>{" "}
                {coverageType === "private"
                  ? "Particular"
                  : selectedInsurancePlan
                    ? `${selectedInsurancePlan.insurer_name} · ${selectedInsurancePlan.plan_name}`
                    : "Convênio"}
              </p>
            </div>
            {reservedSlot && selectedProfessional && (
              <>
                <p className="rounded-lg bg-amber-50 p-3 text-sm leading-6 text-amber-800">
                  {modality === "in_person"
                    ? `Orientação: compareça à clínica${selectedClinic?.address ? ` em ${selectedClinic.address}` : ""} no horário reservado.`
                    : "Orientação: os dados para acesso à teleconsulta serão enviados após a confirmação da clínica."}{" "}
                  {coverageType === "private"
                    ? "O pagamento é feito diretamente na clínica."
                    : "A clínica confirmará a cobertura do convênio."}
                </p>
                {!submitted && (
                  <>
                    {submitReservation.error && (
                      <p
                        className="rounded-xl bg-red-50 p-3 text-sm text-red-700"
                        role="alert"
                      >
                        {submitReservation.error.message}
                      </p>
                    )}
                    <Button
                      type="button"
                      className="w-full bg-[#2563EB] text-white hover:bg-[#1D4ED8]"
                      disabled={submitReservation.isPending}
                      onClick={() =>
                        submitReservation.mutate({
                          appointmentId: reservationId,
                        })
                      }
                    >
                      {submitReservation.isPending
                        ? "Enviando…"
                        : "Enviar solicitação para a clínica"}
                    </Button>
                  </>
                )}
                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  onClick={() =>
                    downloadReservationCalendarFile(
                      reservationId,
                      reservedSlot.starts_at,
                      reservedSlot.ends_at,
                      `GL Saúde · ${selectedProfessional.display_name}`,
                      `${submitted ? "Aguardando confirmação da clínica" : "Reserva temporária"}. ${selectedClinic?.name ?? ""}. Protocolo: ${reservationId}`
                    )
                  }
                >
                  <CalendarDays className="mr-2 h-4 w-4" />
                  Adicionar ao calendário
                </Button>
              </>
            )}
            <Button
              type="button"
              variant={submitted ? "default" : "outline"}
              onClick={onViewAppointments}
              className={
                submitted
                  ? "w-full bg-[#2563EB] text-white hover:bg-[#1D4ED8]"
                  : "w-full"
              }
            >
              Ver meus agendamentos
            </Button>
            {submitted && (
              <Button
                type="button"
                variant="ghost"
                className="w-full"
                onClick={() => {
                  setReservationId(null);
                  setReservedSlot(null);
                  setSelectedStart("");
                  submitReservation.reset();
                  void availability.refetch();
                }}
              >
                Fazer outro agendamento
              </Button>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-7">
      <div>
        <button
          type="button"
          className="mb-4 text-sm font-semibold text-[#2563EB]"
          onClick={onDone}
        >
          ← Voltar ao painel
        </button>
        <p className="text-sm font-semibold text-[#2563EB]">
          Agendamento online
        </p>
        <h2 className="mt-1 text-3xl font-bold tracking-tight">
          Vamos encontrar seu atendimento
        </h2>
        <p className="mt-2 text-slate-600">
          Escolha uma clínica e veja os horários cadastrados e livres na agenda.
        </p>
      </div>

      <div
        className="grid gap-3 sm:grid-cols-2"
        aria-label="Tipo de atendimento"
      >
        <button
          type="button"
          aria-pressed={kind === "consultation"}
          onClick={() => {
            setKind("consultation");
            setStep(1);
            setErrorMessage("");
          }}
          className={`flex items-center gap-3 rounded-xl border-2 p-4 text-left ${
            kind === "consultation"
              ? "border-[#2563EB] bg-white"
              : "border-transparent bg-white/70"
          }`}
        >
          <Stethoscope className="h-5 w-5 text-[#2563EB]" />
          <span>
            <span className="block font-semibold">Consulta</span>
            <span className="text-xs text-slate-600">
              Agendamento com profissional
            </span>
          </span>
        </button>
        <button
          type="button"
          aria-pressed={kind === "exam"}
          onClick={() => {
            setKind("exam");
            setErrorMessage("");
          }}
          className={`flex items-center gap-3 rounded-xl border-2 p-4 text-left ${
            kind === "exam"
              ? "border-[#2563EB] bg-white"
              : "border-transparent bg-white/70"
          }`}
        >
          <FileText className="h-5 w-5 text-[#2563EB]" />
          <span>
            <span className="block font-semibold">Exame</span>
            <span className="text-xs text-slate-600">Catálogo de exames</span>
          </span>
        </button>
      </div>

      {kind === "exam" ? (
        <Card className="border-0 shadow-sm">
          <CardContent className="space-y-3 p-6">
            <h3 className="font-bold">
              Agendamento de exames ainda não está disponível
            </h3>
            <p className="text-sm leading-6 text-slate-600">
              O sistema ainda não possui um catálogo de exames e unidades
              habilitadas. Para evitar oferecer exames ou horários que não foram
              cadastrados, este fluxo ficará indisponível até a implantação
              desse catálogo.
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={() => setKind("consultation")}
            >
              Agendar uma consulta
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <ol
            className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7"
            aria-label={`Etapa ${step} de ${steps.length}`}
          >
            {steps.map((label, index) => {
              const number = index + 1;
              return (
                <li
                  key={label}
                  className="flex items-center gap-2 text-xs sm:flex-col sm:items-start"
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-bold ${
                      step > number
                        ? "bg-emerald-600 text-white"
                        : step === number
                          ? "bg-[#2563EB] text-white"
                          : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {step > number ? <Check className="h-4 w-4" /> : number}
                  </span>
                  <span
                    className={
                      step === number
                        ? "font-semibold text-[#2563EB]"
                        : "text-slate-600"
                    }
                  >
                    {label}
                  </span>
                </li>
              );
            })}
          </ol>

          <Card className="border-0 shadow-sm">
            <CardContent className="p-6 sm:p-9">
              {step === 1 && (
                <div className="space-y-6">
                  <div>
                    <h3 className="text-xl font-bold">Escolha uma clínica</h3>
                    <p className="mt-1 text-sm text-slate-600">
                      Clínicas e informações cadastradas pela rede.
                    </p>
                  </div>
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-600" />
                    <Input
                      aria-label="Buscar clínica por nome ou localização"
                      placeholder="Buscar clínica por nome ou localização"
                      value={clinicSearch}
                      onChange={event => setClinicSearch(event.target.value)}
                      className="pl-10"
                    />
                  </div>
                  {clinicsLoading ? (
                    <p className="text-sm text-slate-600">
                      Carregando clínicas…
                    </p>
                  ) : clinicsError ? (
                    <div
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-red-50 p-4 text-sm text-red-700"
                      role="alert"
                    >
                      <span>
                        Não foi possível carregar as clínicas cadastradas.
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() =>
                          setClinicLoadAttempt(attempt => attempt + 1)
                        }
                      >
                        Tentar novamente
                      </Button>
                    </div>
                  ) : filteredClinics.length ? (
                    <>
                      {clinicMetadataUnavailable && (
                        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
                          As clínicas estão disponíveis, mas endereço, telefone
                          e outras informações extras ainda não foram
                          configuradas.
                        </p>
                      )}
                      <div className="grid gap-3 sm:grid-cols-2">
                        {filteredClinics.map(clinic => (
                          <button
                            key={clinic.id}
                            type="button"
                            aria-pressed={clinicId === clinic.id}
                            onClick={() => updateClinic(clinic.id)}
                            className={`rounded-xl border p-4 text-left ${
                              clinicId === clinic.id
                                ? "border-[#2563EB] bg-[#2563EB]/5"
                                : "border-slate-200 hover:border-[#2563EB]"
                            }`}
                          >
                            <span className="flex items-start gap-3">
                              {clinic.logo_url ? (
                                <img
                                  src={clinic.logo_url}
                                  alt=""
                                  className="h-12 w-12 rounded-lg object-cover"
                                />
                              ) : (
                                <Building2 className="h-8 w-8 text-[#2563EB]" />
                              )}
                              <span className="min-w-0">
                                <span className="block font-semibold">
                                  {clinic.name}
                                </span>
                                {(clinic.address || clinic.city) && (
                                  <span className="mt-1 flex text-sm text-slate-600">
                                    <MapPin className="mr-1 mt-0.5 h-3.5 w-3.5 shrink-0" />
                                    {[clinic.address, clinic.city]
                                      .filter(Boolean)
                                      .join(" · ")}
                                  </span>
                                )}
                                {clinic.phone && (
                                  <span className="mt-1 block text-xs text-slate-600">
                                    Telefone: {clinic.phone}
                                  </span>
                                )}
                                {clinic.operating_info && (
                                  <span className="mt-1 block text-xs text-slate-600">
                                    {clinic.operating_info}
                                  </span>
                                )}
                              </span>
                            </span>
                          </button>
                        ))}
                      </div>
                    </>
                  ) : (
                    <p className="text-sm text-slate-600">
                      Nenhuma clínica cadastrada corresponde à busca.
                    </p>
                  )}
                </div>
              )}

              {step === 2 && (
                <div className="space-y-6">
                  <div>
                    <h3 className="text-xl font-bold">
                      Escolha a especialidade
                    </h3>
                    <p className="mt-1 text-sm text-slate-600">
                      {selectedClinic?.name} · Especialidades disponíveis no
                      catálogo do GL Saúde.
                    </p>
                  </div>
                  {specialtyCatalog.isLoading ? (
                    <p className="text-sm text-slate-600">
                      Carregando especialidades…
                    </p>
                  ) : specialtyCatalog.isError ? (
                    <div
                      className="flex flex-col gap-3 rounded-xl bg-red-50 p-4 text-sm text-red-800 sm:flex-row sm:items-center sm:justify-between"
                      role="alert"
                    >
                      <span>Não foi possível carregar as especialidades.</span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={specialtyCatalog.isFetching}
                        onClick={() => void specialtyCatalog.refetch()}
                      >
                        Tentar novamente
                      </Button>
                    </div>
                  ) : specialties.length ? (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {specialties.map(item => (
                        <button
                          key={item}
                          type="button"
                          aria-pressed={specialty === item}
                          onClick={() => {
                            setSpecialty(item);
                            setProfessionalId("");
                          }}
                          className={`rounded-xl border p-4 text-left font-semibold ${
                            specialty === item
                              ? "border-[#2563EB] bg-[#2563EB]/5 text-[#2563EB]"
                              : "border-slate-200 hover:border-[#2563EB]"
                          }`}
                        >
                          {item}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-slate-600">
                      Não há profissionais ativos cadastrados nesta clínica.
                    </p>
                  )}
                  <div className="flex gap-3">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setStep(1)}
                      className="flex-1"
                    >
                      <ChevronLeft className="mr-2 h-4 w-4" /> Clínicas
                    </Button>
                    <Button
                      type="button"
                      disabled={!specialty}
                      onClick={() => setStep(3)}
                      className="flex-1 bg-[#2563EB] text-white hover:bg-[#1D4ED8]"
                    >
                      Ver profissionais{" "}
                      <ChevronRight className="ml-2 h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )}

              {step === 3 && (
                <div className="space-y-5">
                  <div>
                    <h3 className="text-xl font-bold">
                      Escolha o profissional
                    </h3>
                    <p className="mt-1 text-sm text-slate-600">
                      {specialty} · {selectedClinic?.name}
                    </p>
                  </div>
                  {professionals.isLoading ? (
                    <p
                      className="flex items-center gap-2 text-sm text-slate-600"
                      role="status"
                    >
                      <LoaderCircle className="h-4 w-4 animate-spin" />{" "}
                      Carregando profissionais…
                    </p>
                  ) : professionals.isError ? (
                    <div
                      className="flex flex-col gap-3 rounded-xl bg-red-50 p-4 text-sm text-red-800 sm:flex-row sm:items-center sm:justify-between"
                      role="alert"
                    >
                      <span>Não foi possível carregar os profissionais.</span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={professionals.isFetching}
                        onClick={() => void professionals.refetch()}
                      >
                        Tentar novamente
                      </Button>
                    </div>
                  ) : filteredProfessionals.length ? (
                    <div className="space-y-3">
                      {filteredProfessionals.map(
                        (professional: Professional) => (
                          <button
                            key={professional.id}
                            type="button"
                            aria-pressed={professionalId === professional.id}
                            onClick={() => selectProfessional(professional.id)}
                            className={`flex w-full items-center gap-4 rounded-xl border p-4 text-left ${
                              professionalId === professional.id
                                ? "border-[#2563EB] bg-[#2563EB]/5"
                                : "border-slate-200 hover:border-[#2563EB]"
                            }`}
                          >
                            <span className="rounded-full bg-[#2563EB]/10 p-3 text-[#2563EB]">
                              {professional.photo_url ? (
                                <img
                                  src={professional.photo_url}
                                  alt=""
                                  className="h-10 w-10 rounded-full object-cover"
                                />
                              ) : (
                                <Stethoscope className="h-5 w-5" />
                              )}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block font-semibold">
                                {professional.display_name}
                              </span>
                              <span className="mt-1 block text-sm text-slate-600">
                                {professional.specialty} · {professional.crm}
                              </span>
                              <span className="mt-1 block text-xs text-slate-600">
                                {selectedClinic?.name} · Atendimento configurado
                                pela clínica
                              </span>
                              {professional.bio && (
                                <span className="mt-1 block text-xs text-slate-600">
                                  {professional.bio}
                                </span>
                              )}
                              <span className="mt-1 block text-xs text-slate-600">
                                Consulta particular: R${" "}
                                {professional.consultation_price
                                  .toFixed(2)
                                  .replace(".", ",")}
                              </span>
                            </span>
                            {professionalId === professional.id && (
                              <Check className="h-5 w-5 text-[#2563EB]" />
                            )}
                          </button>
                        )
                      )}
                    </div>
                  ) : (
                    <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
                      Nenhum profissional ativo está cadastrado para esta
                      especialidade e unidade.
                    </p>
                  )}
                  {selectedProfessional && (
                    <div className="rounded-xl bg-slate-50 p-4">
                      <p className="text-sm font-semibold">Próximos horários</p>
                      <p className="mt-1 text-xs text-slate-600">
                        {modality === "in_person"
                          ? "Presencial"
                          : "Teleconsulta"}
                      </p>
                      {availability.isLoading ? (
                        <p className="mt-2 text-sm text-slate-600">
                          Consultando agenda…
                        </p>
                      ) : availableSlots?.length ? (
                        <div className="mt-2 flex flex-wrap gap-2">
                          {availableSlots.slice(0, 3).map(slot => (
                            <span
                              key={slot.starts_at}
                              className="rounded-lg border bg-white px-3 py-2 text-xs"
                            >
                              {formatLocalDate(slot.starts_at, slot.timezone, {
                                dateStyle: "medium",
                                timeStyle: "short",
                              })}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="mt-2 text-sm text-slate-600">
                          Nenhum horário próximo disponível nesta modalidade.
                        </p>
                      )}
                    </div>
                  )}
                  <div className="flex gap-3">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setStep(2)}
                      className="flex-1"
                    >
                      <ChevronLeft className="mr-2 h-4 w-4" /> Voltar
                    </Button>
                    <Button
                      type="button"
                      disabled={!selectedProfessional}
                      onClick={() => setStep(4)}
                      className="flex-1 bg-[#2563EB] text-white hover:bg-[#1D4ED8]"
                    >
                      Continuar <ChevronRight className="ml-2 h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )}

              {step === 4 && (
                <div className="space-y-6">
                  <div>
                    <h3 className="text-xl font-bold">
                      Modalidade e cobertura
                    </h3>
                    <p className="mt-1 text-sm text-slate-600">
                      Somente opções habilitadas para este profissional são
                      exibidas.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="appointment-modality">Modalidade</Label>
                    {modalitiesLoading ? (
                      <p className="text-sm text-slate-600">
                        Carregando modalidades…
                      </p>
                    ) : modalities.length ? (
                      <Select
                        value={modality}
                        onValueChange={value => {
                          setModality(value as Modality);
                          setSelectedDate("");
                          setSelectedStart("");
                        }}
                      >
                        <SelectTrigger id="appointment-modality">
                          <SelectValue placeholder="Selecione a modalidade" />
                        </SelectTrigger>
                        <SelectContent>
                          {modalities.map(value => (
                            <SelectItem key={value} value={value}>
                              {value === "in_person"
                                ? "Presencial"
                                : "Teleconsulta"}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
                        A clínica ainda não habilitou uma modalidade de
                        atendimento.
                      </p>
                    )}
                    {modalitiesError && (
                      <div
                        className="space-y-3 rounded-lg bg-red-50 p-3 text-sm text-red-700"
                        role="alert"
                      >
                        <p>
                          Não foi possível consultar as modalidades. Confirme se
                          a migração 0006 do catálogo de agendamentos foi
                          aplicada.
                        </p>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setCatalogRetryKey(key => key + 1)}
                        >
                          Tentar novamente
                        </Button>
                      </div>
                    )}
                  </div>
                  <fieldset className="space-y-3">
                    <legend className="text-sm font-medium">
                      Forma de atendimento
                    </legend>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <button
                        type="button"
                        aria-pressed={coverageType === "private"}
                        onClick={() => {
                          setCoverageType("private");
                          setInsurancePlanId("");
                          setInsuranceMemberNumber("");
                        }}
                        className={`rounded-xl border p-4 text-left ${
                          coverageType === "private"
                            ? "border-[#2563EB] bg-[#2563EB]/5"
                            : "border-slate-200"
                        }`}
                      >
                        <strong className="block">Particular</strong>
                        <span className="mt-1 block text-sm text-slate-600">
                          Consulta: R${" "}
                          {(selectedProfessional?.consultation_price ?? 0)
                            .toFixed(2)
                            .replace(".", ",")}
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-pressed={coverageType === "insurance"}
                        disabled={!insurancePlans.length}
                        onClick={() => setCoverageType("insurance")}
                        className={`rounded-xl border p-4 text-left disabled:cursor-not-allowed disabled:opacity-50 ${
                          coverageType === "insurance"
                            ? "border-[#2563EB] bg-[#2563EB]/5"
                            : "border-slate-200"
                        }`}
                      >
                        <strong className="block">Convênio</strong>
                        <span className="mt-1 block text-sm text-slate-600">
                          {insurancePlansLoading
                            ? "Carregando planos…"
                            : insurancePlans.length
                              ? "Planos cadastrados pela clínica"
                              : "Nenhum plano habilitado"}
                        </span>
                      </button>
                    </div>
                  </fieldset>
                  {coverageType === "private" && (
                    <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
                      Pagamento online não está disponível. O valor da consulta
                      é pago diretamente na clínica; esta reserva não inicia
                      nenhuma cobrança.
                    </p>
                  )}
                  {coverageType === "insurance" && (
                    <div className="space-y-4">
                      <div className="space-y-2">
                        <Label htmlFor="appointment-insurance">
                          Operadora e plano
                        </Label>
                        <Select
                          value={insurancePlanId}
                          onValueChange={value => {
                            setInsurancePlanId(value);
                            setInsuranceMemberNumber("");
                          }}
                        >
                          <SelectTrigger id="appointment-insurance">
                            <SelectValue placeholder="Selecione um plano habilitado" />
                          </SelectTrigger>
                          <SelectContent>
                            {insurancePlans.map(plan => (
                              <SelectItem key={plan.id} value={plan.id}>
                                {plan.insurer_name} · {plan.plan_name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      {selectedInsurancePlan?.requires_member_number && (
                        <div className="space-y-2">
                          <Label htmlFor="insurance-member-number">
                            Número da carteirinha
                          </Label>
                          <Input
                            id="insurance-member-number"
                            value={insuranceMemberNumber}
                            onChange={event =>
                              setInsuranceMemberNumber(event.target.value)
                            }
                            maxLength={80}
                            required
                          />
                        </div>
                      )}
                      <p className="rounded-lg bg-amber-50 p-3 text-sm leading-6 text-amber-800">
                        A cobertura e a necessidade de autorização dependem da
                        operadora. A seleção do plano não confirma cobertura.
                      </p>
                    </div>
                  )}
                  <div className="flex gap-3">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setStep(3)}
                      className="flex-1"
                    >
                      <ChevronLeft className="mr-2 h-4 w-4" /> Profissional
                    </Button>
                    <Button
                      type="button"
                      disabled={
                        !modalities.includes(modality) ||
                        (coverageType === "insurance" &&
                          (!selectedInsurancePlan ||
                            (selectedInsurancePlan.requires_member_number &&
                              !insuranceMemberNumber.trim())))
                      }
                      onClick={() => setStep(5)}
                      className="flex-1 bg-[#2563EB] text-white hover:bg-[#1D4ED8]"
                    >
                      Ver horários <ChevronRight className="ml-2 h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )}

              {step === 5 && (
                <div className="space-y-6">
                  <div>
                    <h3 className="text-xl font-bold">
                      Escolha uma data e horário
                    </h3>
                    <p className="mt-1 text-sm text-slate-600">
                      Disponibilidade atualizada a partir da agenda da unidade.
                    </p>
                  </div>
                  {availability.isLoading ? (
                    <p
                      className="flex items-center gap-2 text-sm text-slate-600"
                      role="status"
                    >
                      <LoaderCircle className="h-4 w-4 animate-spin" />{" "}
                      Consultando horários livres…
                    </p>
                  ) : availability.isError ? (
                    <div
                      className="space-y-3 rounded-xl bg-red-50 p-4 text-sm text-red-700"
                      role="alert"
                    >
                      <p>
                        Não foi possível consultar a disponibilidade. Confira se
                        a migração de agenda foi aplicada e tente novamente.
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => void availability.refetch()}
                      >
                        Tentar novamente
                      </Button>
                    </div>
                  ) : availableSlots?.length ? (
                    <>
                      <div>
                        <p className="mb-3 text-sm font-semibold">
                          Dias disponíveis
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {Array.from({ length: 14 }, (_, index) =>
                            addCalendarDays(fromDate, index)
                          ).map(date => {
                            const isAvailable = availableDates.includes(date);
                            return (
                              <button
                                key={date}
                                type="button"
                                disabled={!isAvailable}
                                aria-pressed={selectedDate === date}
                                onClick={() => {
                                  setSelectedDate(date);
                                  setSelectedStart("");
                                }}
                                className={`rounded-lg border px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-40 ${
                                  selectedDate === date
                                    ? "border-[#2563EB] bg-[#2563EB] text-white"
                                    : isAvailable
                                      ? "border-slate-200 bg-white hover:border-[#2563EB]"
                                      : "border-slate-200 bg-slate-50 text-slate-600"
                                }`}
                              >
                                {new Intl.DateTimeFormat("pt-BR", {
                                  weekday: "short",
                                  day: "2-digit",
                                  month: "short",
                                  timeZone: "UTC",
                                }).format(new Date(`${date}T12:00:00Z`))}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <div>
                        <p className="mb-3 flex items-center gap-2 text-sm font-semibold">
                          <Clock3 className="h-4 w-4 text-[#2563EB]" /> Horários
                          livres
                        </p>
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                          {availableSlots
                            .filter(slot => slot.local_date === selectedDate)
                            .map(slot => (
                              <button
                                key={slot.starts_at}
                                type="button"
                                aria-pressed={selectedStart === slot.starts_at}
                                onClick={() => setSelectedStart(slot.starts_at)}
                                className={`rounded-lg border px-3 py-2 text-sm font-semibold ${
                                  selectedStart === slot.starts_at
                                    ? "border-[#2563EB] bg-[#2563EB] text-white"
                                    : "border-slate-200 hover:border-[#2563EB]"
                                }`}
                              >
                                {formatLocalDate(
                                  slot.starts_at,
                                  slot.timezone,
                                  { timeStyle: "short" }
                                )}
                              </button>
                            ))}
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="rounded-xl bg-amber-50 p-4 text-sm leading-6 text-amber-800">
                      Não há horários livres para os próximos 14 dias. A agenda
                      pode não estar configurada ou todos os horários já estão
                      ocupados.
                    </div>
                  )}
                  <div className="flex gap-3">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setStep(4)}
                      className="flex-1"
                    >
                      <ChevronLeft className="mr-2 h-4 w-4" /> Voltar
                    </Button>
                    <Button
                      type="button"
                      disabled={!selectedSlot}
                      onClick={() => setStep(6)}
                      className="flex-1 bg-[#2563EB] text-white hover:bg-[#1D4ED8]"
                    >
                      Identificar paciente{" "}
                      <ChevronRight className="ml-2 h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )}

              {step === 6 && (
                <div className="space-y-5">
                  <div>
                    <h3 className="text-xl font-bold">
                      Quem receberá o atendimento?
                    </h3>
                    <p className="mt-1 text-sm text-slate-600">
                      Apenas perfis com autorização válida podem ser
                      selecionados.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="appointment-patient">Paciente</Label>
                    <Select
                      value={patientProfileId}
                      onValueChange={setPatientProfileId}
                    >
                      <SelectTrigger id="appointment-patient">
                        <SelectValue placeholder="Selecione o paciente" />
                      </SelectTrigger>
                      <SelectContent>
                        {selectableProfiles.map(profile => (
                          <SelectItem key={profile.id} value={profile.id}>
                            {profile.full_name}
                            {profile.is_self
                              ? " · Você"
                              : ` · ${profile.relationship}`}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {patientProfiles.isLoading && (
                      <p className="text-sm text-slate-600">
                        Carregando pacientes autorizados…
                      </p>
                    )}
                    {patientProfiles.isError && (
                      <div
                        className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-red-50 p-3 text-sm text-red-700"
                        role="alert"
                      >
                        <span>
                          Não foi possível carregar os pacientes autorizados.
                        </span>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => void patientProfiles.refetch()}
                        >
                          Tentar novamente
                        </Button>
                      </div>
                    )}
                    {!patientProfiles.isLoading &&
                      !patientProfiles.isError &&
                      !selectableProfiles.length && (
                        <div className="space-y-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
                          <p>
                            Nenhum perfil está autorizado a agendar. Cadastre um
                            dependente ou conclua a verificação de autorização.
                          </p>
                          <Button
                            type="button"
                            variant="outline"
                            onClick={onManagePatientProfiles}
                          >
                            Gerenciar pacientes e dependentes
                          </Button>
                        </div>
                      )}
                  </div>
                  <div className="flex gap-3">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setStep(5)}
                      className="flex-1"
                    >
                      <ChevronLeft className="mr-2 h-4 w-4" /> Voltar
                    </Button>
                    <Button
                      type="button"
                      disabled={!selectedPatient}
                      onClick={() => setStep(7)}
                      className="flex-1 bg-[#2563EB] text-white hover:bg-[#1D4ED8]"
                    >
                      Revisar <ChevronRight className="ml-2 h-4 w-4" />
                    </Button>
                  </div>
                </div>
              )}

              {step === 7 && (
                <form onSubmit={submit} className="space-y-5">
                  <div>
                    <h3 className="text-xl font-bold">Revise sua reserva</h3>
                    <p className="mt-1 text-sm text-slate-600">
                      Confira os dados antes de reservar o horário.
                    </p>
                  </div>
                  {selectedProfessional &&
                    selectedClinic &&
                    selectedPatient &&
                    selectedSlot && (
                      <div className="space-y-3 rounded-xl bg-slate-50 p-5 text-sm">
                        <p>
                          <strong>Paciente:</strong> {selectedPatient.full_name}
                        </p>
                        <p>
                          <strong>Clínica/unidade:</strong>{" "}
                          {selectedClinic.name}
                          {[selectedClinic.address, selectedClinic.city]
                            .filter(Boolean)
                            .map(value => ` · ${value}`)
                            .join("")}
                        </p>
                        <p>
                          <strong>Profissional:</strong>{" "}
                          {selectedProfessional.display_name}
                        </p>
                        <p>
                          <strong>Especialidade:</strong>{" "}
                          {selectedProfessional.specialty}
                        </p>
                        <p>
                          <strong>Data e horário:</strong>{" "}
                          {formatLocalDate(
                            selectedSlot.starts_at,
                            selectedSlot.timezone,
                            { dateStyle: "full", timeStyle: "short" }
                          )}
                        </p>
                        <p>
                          <strong>Modalidade:</strong>{" "}
                          {modality === "in_person"
                            ? "Presencial"
                            : "Teleconsulta"}
                        </p>
                        <p>
                          <strong>Forma de atendimento:</strong>{" "}
                          {coverageType === "private"
                            ? `Particular · R$ ${selectedProfessional.consultation_price
                                .toFixed(2)
                                .replace(".", ",")}`
                            : `${selectedInsurancePlan?.insurer_name ?? ""} · ${selectedInsurancePlan?.plan_name ?? ""}`}
                        </p>
                        {coverageType === "insurance" && (
                          <p>
                            <strong>Carteirinha:</strong>{" "}
                            {insuranceMemberNumber || "Não exigida pelo plano"}
                          </p>
                        )}
                      </div>
                    )}
                  <p className="rounded-lg bg-amber-50 p-3 text-sm leading-6 text-amber-800">
                    Esta ação segura o horário por 10 minutos. Em seguida, envie
                    a solicitação para a clínica, que confirmará o atendimento.
                    Nenhum pagamento é cobrado online.
                  </p>
                  {errorMessage && (
                    <p
                      className="rounded-xl bg-red-50 p-3 text-sm text-red-700"
                      role="alert"
                    >
                      {errorMessage}
                    </p>
                  )}
                  <div className="flex gap-3">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setStep(6)}
                      className="flex-1"
                    >
                      <ChevronLeft className="mr-2 h-4 w-4" /> Voltar
                    </Button>
                    <Button
                      type="submit"
                      disabled={
                        !selectedProfessional ||
                        !selectedPatient ||
                        !selectedSlot ||
                        createAppointment.isPending
                      }
                      className="flex-1 bg-[#2563EB] text-white hover:bg-[#1D4ED8]"
                    >
                      {createAppointment.isPending ? (
                        <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <CalendarDays className="mr-2 h-4 w-4" />
                      )}
                      Reservar por 10 minutos
                    </Button>
                  </div>
                </form>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
