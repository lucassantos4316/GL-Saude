import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import type { Database } from "@/lib/database.types";
import { toast } from "sonner";

type Clinic = Database["public"]["Tables"]["clinics"]["Row"];
type Professional = Database["public"]["Tables"]["professionals"]["Row"];
type ModalityRow =
  Database["public"]["Tables"]["professional_modalities"]["Row"];
type Schedule = Database["public"]["Tables"]["professional_schedules"]["Row"];
type ScheduleException =
  Database["public"]["Tables"]["professional_schedule_exceptions"]["Row"];
type InsurancePlan =
  Database["public"]["Tables"]["clinic_insurance_plans"]["Row"];
type Modality = ModalityRow["modality"];

const weekDays = [
  "Domingo",
  "Segunda-feira",
  "Terça-feira",
  "Quarta-feira",
  "Quinta-feira",
  "Sexta-feira",
  "Sábado",
];

function dateTimeInTimezone(value: string, timezone: string) {
  const [datePart, timePart] = value.split("T");
  const [year, month, day] = datePart.split("-").map(Number);
  const [hour, minute] = timePart.split(":").map(Number);
  const requestedWallTime = Date.UTC(year, month - 1, day, hour, minute);
  let timestamp = requestedWallTime;
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const parts = formatter.formatToParts(new Date(timestamp));
    const part = (type: Intl.DateTimeFormatPartTypes) =>
      Number(parts.find(item => item.type === type)?.value ?? 0);
    const representedWallTime = Date.UTC(
      part("year"),
      part("month") - 1,
      part("day"),
      part("hour"),
      part("minute")
    );
    timestamp += requestedWallTime - representedWallTime;
  }
  return new Date(timestamp);
}

export default function ClinicBookingSettings({
  clinicId,
}: {
  clinicId: string;
}) {
  const [clinic, setClinic] = useState<Clinic | null>(null);
  const [professionals, setProfessionals] = useState<Professional[]>([]);
  const [modalities, setModalities] = useState<ModalityRow[]>([]);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [exceptions, setExceptions] = useState<ScheduleException[]>([]);
  const [plans, setPlans] = useState<InsurancePlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [savingClinic, setSavingClinic] = useState(false);
  const [savingPlan, setSavingPlan] = useState(false);

  const loadData = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      setLoadError(true);
      return;
    }
    setLoading(true);
    setLoadError(false);
    const [
      clinicResult,
      professionalsResult,
      modalitiesResult,
      schedulesResult,
      exceptionsResult,
      plansResult,
    ] = await Promise.all([
      supabase.from("clinics").select("*").eq("id", clinicId).maybeSingle(),
      supabase
        .from("professionals")
        .select("*")
        .eq("clinic_id", clinicId)
        .eq("active", true)
        .order("display_name"),
      supabase
        .from("professional_modalities")
        .select("*")
        .eq("clinic_id", clinicId),
      supabase
        .from("professional_schedules")
        .select("*")
        .eq("clinic_id", clinicId)
        .order("weekday")
        .order("starts_at"),
      supabase
        .from("professional_schedule_exceptions")
        .select("*")
        .eq("clinic_id", clinicId)
        .order("starts_at"),
      supabase
        .from("clinic_insurance_plans")
        .select("*")
        .eq("clinic_id", clinicId)
        .order("insurer_name")
        .order("plan_name"),
    ]);
    const error =
      clinicResult.error ??
      professionalsResult.error ??
      modalitiesResult.error ??
      schedulesResult.error ??
      exceptionsResult.error ??
      plansResult.error;
    if (error) {
      console.error(
        "[ClinicBookingSettings] Could not load configuration:",
        error
      );
      setLoadError(true);
    } else {
      setClinic(clinicResult.data);
      setProfessionals(professionalsResult.data ?? []);
      setModalities(modalitiesResult.data ?? []);
      setSchedules(schedulesResult.data ?? []);
      setExceptions(exceptionsResult.data ?? []);
      setPlans(plansResult.data ?? []);
    }
    setLoading(false);
  }, [clinicId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const updateClinic = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!clinic) return;
    const data = new FormData(event.currentTarget);
    setSavingClinic(true);
    const { data: updated, error } = await supabase
      .from("clinics")
      .update({
        address: String(data.get("address") ?? "").trim() || null,
        phone: String(data.get("phone") ?? "").trim() || null,
        logo_url: String(data.get("logo_url") ?? "").trim() || null,
        operating_info: String(data.get("operating_info") ?? "").trim() || null,
      })
      .eq("id", clinic.id)
      .select("id")
      .maybeSingle();
    setSavingClinic(false);
    if (error || !updated) {
      console.error("[ClinicBookingSettings] Could not save clinic:", error);
      toast.error("Não foi possível salvar os dados da clínica.");
      return;
    }
    toast.success("Dados da clínica atualizados.");
    await loadData();
  };

  const toggleModality = async (
    professional: Professional,
    modality: Modality,
    enabled: boolean
  ) => {
    const result = enabled
      ? await supabase
          .from("professional_modalities")
          .upsert(
            {
              professional_id: professional.id,
              clinic_id: professional.clinic_id,
              modality,
              active: true,
            },
            { onConflict: "professional_id,modality" }
          )
          .select("id")
          .maybeSingle()
      : await supabase
          .from("professional_modalities")
          .update({ active: false })
          .eq("professional_id", professional.id)
          .eq("modality", modality)
          .select("id")
          .maybeSingle();
    if (result.error || !result.data) {
      console.error(
        "[ClinicBookingSettings] Could not update modality:",
        result.error
      );
      toast.error("Não foi possível atualizar a modalidade.");
      return;
    }
    await loadData();
  };

  const saveProfessional = async (
    event: FormEvent<HTMLFormElement>,
    professional: Professional
  ) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const photoUrl = String(data.get("photo_url") ?? "").trim();
    if (photoUrl) {
      try {
        if (!["http:", "https:"].includes(new URL(photoUrl).protocol)) {
          throw new Error("Unsupported photo URL");
        }
      } catch {
        toast.error("Informe uma URL válida para a foto.");
        return;
      }
    }
    const { data: updated, error } = await supabase
      .from("professionals")
      .update({
        photo_url: photoUrl || null,
        bio: String(data.get("bio") ?? "").trim() || null,
      })
      .eq("id", professional.id)
      .eq("clinic_id", clinicId)
      .select("id")
      .maybeSingle();
    if (error || !updated) {
      console.error(
        "[ClinicBookingSettings] Could not save professional:",
        error
      );
      toast.error("Não foi possível salvar o perfil profissional.");
      return;
    }
    toast.success("Perfil profissional atualizado.");
    await loadData();
  };

  const addSchedule = async (
    event: FormEvent<HTMLFormElement>,
    professional: Professional
  ) => {
    event.preventDefault();
    // Captura o formulário antes do await: o React zera currentTarget após o dispatch.
    const form = event.currentTarget;
    const data = new FormData(form);
    const modality = String(data.get("modality")) as Modality;
    const { error } = await supabase.from("professional_schedules").insert({
      professional_id: professional.id,
      clinic_id: clinicId,
      weekday: Number(data.get("weekday")),
      starts_at: String(data.get("starts_at")),
      ends_at: String(data.get("ends_at")),
      slot_duration_minutes: Number(data.get("duration")),
      effective_from: String(data.get("effective_from")),
      modality,
    });
    if (error) {
      console.error("[ClinicBookingSettings] Could not add schedule:", error);
      toast.error(
        "Não foi possível salvar o horário. Confira início, fim e duração."
      );
      return;
    }
    // Um horário só aparece para o paciente se a modalidade estiver ativa.
    const { error: modalityError } = await supabase
      .from("professional_modalities")
      .upsert(
        {
          professional_id: professional.id,
          clinic_id: professional.clinic_id,
          modality,
          active: true,
        },
        { onConflict: "professional_id,modality" }
      );
    if (modalityError) {
      console.error(
        "[ClinicBookingSettings] Could not enable modality:",
        modalityError
      );
      toast.warning(
        "Horário salvo, mas não foi possível habilitar a modalidade. Ative-a manualmente."
      );
    }
    form.reset();
    toast.success("Horário de atendimento cadastrado.");
    await loadData();
  };

  const removeSchedule = async (schedule: Schedule) => {
    const { data: removed, error } = await supabase
      .from("professional_schedules")
      .delete()
      .eq("id", schedule.id)
      .eq("clinic_id", clinicId)
      .select("id")
      .maybeSingle();
    if (error || !removed) {
      console.error(
        "[ClinicBookingSettings] Could not remove schedule:",
        error
      );
      toast.error("Não foi possível remover o horário.");
      return;
    }
    await loadData();
  };

  const addScheduleException = async (
    event: FormEvent<HTMLFormElement>,
    professional: Professional
  ) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const startsAt = dateTimeInTimezone(
      String(data.get("block-start")),
      clinic?.timezone ?? "America/Sao_Paulo"
    );
    const endsAt = dateTimeInTimezone(
      String(data.get("block-end")),
      clinic?.timezone ?? "America/Sao_Paulo"
    );
    if (
      !Number.isFinite(startsAt.getTime()) ||
      !Number.isFinite(endsAt.getTime()) ||
      endsAt <= startsAt
    ) {
      toast.error("Informe um intervalo de bloqueio válido.");
      return;
    }
    const { error } = await supabase
      .from("professional_schedule_exceptions")
      .insert({
        professional_id: professional.id,
        clinic_id: clinicId,
        starts_at: startsAt.toISOString(),
        ends_at: endsAt.toISOString(),
        reason: String(data.get("reason") ?? "").trim() || null,
      });
    if (error) {
      console.error(
        "[ClinicBookingSettings] Could not add schedule block:",
        error
      );
      toast.error("Não foi possível bloquear esse intervalo.");
      return;
    }
    form.reset();
    toast.success("Intervalo bloqueado na agenda.");
    await loadData();
  };

  const removeScheduleException = async (exception: ScheduleException) => {
    const { data: removed, error } = await supabase
      .from("professional_schedule_exceptions")
      .delete()
      .eq("id", exception.id)
      .eq("clinic_id", clinicId)
      .select("id")
      .maybeSingle();
    if (error || !removed) {
      console.error(
        "[ClinicBookingSettings] Could not remove schedule block:",
        error
      );
      toast.error("Não foi possível remover o bloqueio.");
      return;
    }
    await loadData();
  };

  const savePlan = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setSavingPlan(true);
    const { error } = await supabase.from("clinic_insurance_plans").insert({
      clinic_id: clinicId,
      professional_id: String(data.get("professional_id") ?? "") || null,
      insurer_name: String(data.get("insurer_name") ?? "").trim(),
      plan_name: String(data.get("plan_name") ?? "").trim(),
      requires_member_number: data.get("requires_member_number") === "on",
    });
    setSavingPlan(false);
    if (error) {
      console.error(
        "[ClinicBookingSettings] Could not save insurance plan:",
        error
      );
      toast.error("Não foi possível cadastrar o convênio.");
      return;
    }
    form.reset();
    toast.success("Convênio cadastrado para esta clínica.");
    await loadData();
  };

  const togglePlan = async (plan: InsurancePlan) => {
    const { data: updated, error } = await supabase
      .from("clinic_insurance_plans")
      .update({ active: !plan.active })
      .eq("id", plan.id)
      .eq("clinic_id", clinicId)
      .select("id")
      .maybeSingle();
    if (error || !updated) {
      console.error(
        "[ClinicBookingSettings] Could not update insurance plan:",
        error
      );
      toast.error("Não foi possível atualizar o convênio.");
      return;
    }
    await loadData();
  };

  if (loading) {
    return <p className="text-sm text-slate-600">Carregando configurações…</p>;
  }
  if (loadError || !clinic) {
    return (
      <Card>
        <CardContent className="space-y-3 p-6">
          <p className="text-sm text-red-700" role="alert">
            Não foi possível carregar as configurações desta clínica.
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() => void loadData()}
          >
            Tentar novamente
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold">Configuração de agendamentos</h2>
        <p className="mt-1 text-sm text-slate-600">
          As opções abaixo são exibidas aos pacientes somente quando
          habilitadas.
        </p>
      </div>

      <Card>
        <CardContent className="p-6">
          <form onSubmit={updateClinic} className="space-y-4">
            <h3 className="text-lg font-semibold">Dados da clínica</h3>
            <p className="text-sm text-slate-600">{clinic.name}</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="clinic-address">Endereço</Label>
                <Input
                  id="clinic-address"
                  name="address"
                  defaultValue={clinic.address ?? ""}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="clinic-phone">Telefone</Label>
                <Input
                  id="clinic-phone"
                  name="phone"
                  defaultValue={clinic.phone ?? ""}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="clinic-logo">URL da logo</Label>
                <Input
                  id="clinic-logo"
                  name="logo_url"
                  type="url"
                  defaultValue={clinic.logo_url ?? ""}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="clinic-hours">Informações de atendimento</Label>
                <Input
                  id="clinic-hours"
                  name="operating_info"
                  defaultValue={clinic.operating_info ?? ""}
                  placeholder="Ex.: Segunda a sexta, das 8h às 18h"
                />
              </div>
            </div>
            <Button type="submit" disabled={savingClinic}>
              {savingClinic ? "Salvando…" : "Salvar dados"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-5 p-6">
          <div>
            <h3 className="text-lg font-semibold">Convênios habilitados</h3>
            <p className="mt-1 text-sm text-slate-600">
              Um plano só será apresentado depois de cadastrado e ativado.
            </p>
          </div>
          <form onSubmit={savePlan} className="grid gap-3 sm:grid-cols-2">
            <Input
              name="insurer_name"
              required
              minLength={2}
              maxLength={120}
              placeholder="Operadora"
            />
            <Input
              name="plan_name"
              required
              minLength={2}
              maxLength={120}
              placeholder="Nome do plano"
            />
            <select
              name="professional_id"
              defaultValue=""
              className="h-10 rounded-md border bg-white px-3 text-sm"
              aria-label="Aplicar plano a profissional"
            >
              <option value="">
                Disponível para profissionais habilitados
              </option>
              {professionals.map(professional => (
                <option key={professional.id} value={professional.id}>
                  {professional.display_name} · {professional.specialty}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input
                name="requires_member_number"
                type="checkbox"
                defaultChecked
              />
              Exigir número da carteirinha
            </label>
            <Button
              type="submit"
              disabled={savingPlan}
              className="sm:col-span-2"
            >
              {savingPlan ? "Salvando…" : "Cadastrar plano"}
            </Button>
          </form>
          {plans.length ? (
            <div className="space-y-2">
              {plans.map(plan => (
                <div
                  key={plan.id}
                  className="flex items-center justify-between gap-3 rounded-lg border p-3"
                >
                  <span className="text-sm">
                    <strong>{plan.insurer_name}</strong> · {plan.plan_name}
                    {plan.professional_id
                      ? " · Profissional específico"
                      : " · Clínica"}
                    {!plan.active ? " · Desativado" : ""}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void togglePlan(plan)}
                  >
                    {plan.active ? "Desativar" : "Ativar"}
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-600">
              Nenhum convênio cadastrado.
            </p>
          )}
        </CardContent>
      </Card>

      {professionals.map(professional => {
        const professionalModalities = modalities.filter(
          item => item.professional_id === professional.id && item.active
        );
        const professionalSchedules = schedules.filter(
          item => item.professional_id === professional.id
        );
        const professionalExceptions = exceptions.filter(
          item => item.professional_id === professional.id
        );
        return (
          <Card key={professional.id}>
            <CardContent className="space-y-5 p-6">
              <div>
                <h3 className="text-lg font-semibold">
                  {professional.display_name}
                </h3>
                <p className="text-sm text-slate-600">
                  {professional.specialty} · {professional.crm}
                </p>
              </div>
              <form
                onSubmit={event => void saveProfessional(event, professional)}
                className="grid gap-3 sm:grid-cols-2"
              >
                <div className="space-y-2">
                  <Label htmlFor={`photo-${professional.id}`}>Foto (URL)</Label>
                  <Input
                    id={`photo-${professional.id}`}
                    name="photo_url"
                    type="url"
                    defaultValue={professional.photo_url ?? ""}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`bio-${professional.id}`}>
                    Perfil validado pela clínica
                  </Label>
                  <Input
                    id={`bio-${professional.id}`}
                    name="bio"
                    maxLength={1000}
                    defaultValue={professional.bio ?? ""}
                  />
                </div>
                <Button
                  type="submit"
                  variant="outline"
                  className="sm:col-span-2"
                >
                  Salvar perfil
                </Button>
              </form>

              <fieldset className="space-y-2">
                <legend className="font-medium">Modalidades habilitadas</legend>
                <div className="flex flex-wrap gap-4">
                  {(["in_person", "telehealth"] as const).map(modality => (
                    <label
                      key={modality}
                      className="flex items-center gap-2 text-sm"
                    >
                      <input
                        type="checkbox"
                        checked={professionalModalities.some(
                          item => item.modality === modality
                        )}
                        onChange={event =>
                          void toggleModality(
                            professional,
                            modality,
                            event.target.checked
                          )
                        }
                      />
                      {modality === "in_person" ? "Presencial" : "Teleconsulta"}
                    </label>
                  ))}
                </div>
              </fieldset>

              <div className="space-y-3">
                <h4 className="font-medium">Horários semanais</h4>
                {professionalSchedules.map(schedule => (
                  <div
                    key={schedule.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm"
                  >
                    <span>
                      {weekDays[schedule.weekday]} ·{" "}
                      {schedule.starts_at.slice(0, 5)}–
                      {schedule.ends_at.slice(0, 5)}
                      {" · "}
                      {schedule.slot_duration_minutes} min
                      {" · "}
                      {schedule.modality === "in_person"
                        ? "Presencial"
                        : "Teleconsulta"}
                      {!schedule.active ? " · Inativo" : ""}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void removeSchedule(schedule)}
                    >
                      Remover
                    </Button>
                  </div>
                ))}
                <form
                  onSubmit={event => void addSchedule(event, professional)}
                  className="grid gap-3 rounded-lg bg-slate-50 p-4 sm:grid-cols-4"
                >
                  <select
                    name="weekday"
                    className="h-10 rounded-md border bg-white px-3 text-sm"
                    aria-label="Dia da semana"
                  >
                    {weekDays.map((day, index) => (
                      <option key={day} value={index}>
                        {day}
                      </option>
                    ))}
                  </select>
                  <select
                    name="modality"
                    className="h-10 rounded-md border bg-white px-3 text-sm"
                    aria-label="Modalidade"
                    required
                    disabled={!professionalModalities.length}
                  >
                    {professionalModalities.map(item => (
                      <option key={item.modality} value={item.modality}>
                        {item.modality === "in_person"
                          ? "Presencial"
                          : "Teleconsulta"}
                      </option>
                    ))}
                  </select>
                  <Input
                    name="starts_at"
                    type="time"
                    required
                    aria-label="Início"
                  />
                  <Input name="ends_at" type="time" required aria-label="Fim" />
                  <Input
                    name="duration"
                    type="number"
                    min={10}
                    max={240}
                    step={5}
                    defaultValue={30}
                    required
                    aria-label="Duração em minutos"
                  />
                  <Input
                    name="effective_from"
                    type="date"
                    defaultValue={new Date().toISOString().slice(0, 10)}
                    required
                    aria-label="Vigente a partir de"
                  />
                  <Button
                    type="submit"
                    disabled={!professionalModalities.length}
                    className="sm:col-span-2"
                  >
                    Adicionar horário
                  </Button>
                </form>
              </div>
              <div className="space-y-3">
                <h4 className="font-medium">Pausas e bloqueios</h4>
                {professionalExceptions.map(exception => (
                  <div
                    key={exception.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm"
                  >
                    <span>
                      {new Date(exception.starts_at).toLocaleString("pt-BR")} –{" "}
                      {new Date(exception.ends_at).toLocaleString("pt-BR")}
                      {exception.reason ? ` · ${exception.reason}` : ""}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void removeScheduleException(exception)}
                    >
                      Remover
                    </Button>
                  </div>
                ))}
                <form
                  onSubmit={event =>
                    void addScheduleException(event, professional)
                  }
                  className="grid gap-3 rounded-lg bg-slate-50 p-4 sm:grid-cols-2"
                >
                  <div className="space-y-1">
                    <Label htmlFor={`block-start-${professional.id}`}>
                      Início do bloqueio ({clinic.timezone})
                    </Label>
                    <Input
                      id={`block-start-${professional.id}`}
                      name="block-start"
                      type="datetime-local"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`block-end-${professional.id}`}>
                      Fim do bloqueio ({clinic.timezone})
                    </Label>
                    <Input
                      id={`block-end-${professional.id}`}
                      name="block-end"
                      type="datetime-local"
                      required
                    />
                  </div>
                  <Input
                    name="reason"
                    maxLength={200}
                    placeholder="Motivo (opcional)"
                  />
                  <Button type="submit">Adicionar bloqueio</Button>
                </form>
              </div>
            </CardContent>
          </Card>
        );
      })}
      {!professionals.length && (
        <p className="rounded-lg bg-amber-50 p-4 text-sm text-amber-800">
          Cadastre profissionais nesta unidade antes de configurar modalidades e
          agendas.
        </p>
      )}
    </div>
  );
}
