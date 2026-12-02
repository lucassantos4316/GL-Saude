import { TRPCError } from "@trpc/server";

type DatabaseErrorLike = {
  code?: string;
  message?: string;
};

/**
 * Mensagens das exceções levantadas pelas funções SQL (raise exception),
 * traduzidas para o usuário final. A chave é o texto exato usado no SQL.
 */
const KNOWN_MESSAGES: Record<string, string> = {
  "Adult dependent not found or not eligible for verification":
    "Dependente adulto não encontrado ou não elegível para verificação.",
  "Appointment is no longer available for cancellation":
    "Este agendamento não pode mais ser cancelado.",
  "Appointment is no longer available for rescheduling":
    "Este agendamento não pode mais ser remarcado.",
  "Appointment is no longer eligible for review":
    "Este agendamento não pode mais ser analisado.",
  "Appointment not found or no longer editable":
    "Agendamento não encontrado ou não pode mais ser alterado.",
  "Appointment not found": "Agendamento não encontrado.",
  "Availability cannot be requested for past dates":
    "Não é possível consultar horários em datas passadas.",
  "Availability range must be between 1 and 31 days":
    "O período de consulta deve ter entre 1 e 31 dias.",
  "Clinic staff authorization is required":
    "Esta ação é restrita à equipe da clínica.",
  "Insurance member number is required":
    "Informe o número da carteirinha do convênio.",
  "Invalid appointment coverage type": "Tipo de cobertura inválido.",
  "Invalid appointment time": "Horário de agendamento inválido.",
  "Invalid appointment time or kind": "Horário ou tipo de agendamento inválido.",
  "Only administrators can verify adult dependent authorization":
    "Somente administradores podem verificar dependentes adultos.",
  "Only authenticated patients can book appointments":
    "Somente pacientes autenticados podem agendar.",
  "Only authenticated patients can request appointment changes":
    "Somente pacientes autenticados podem solicitar alterações.",
  "Only authenticated patients can reschedule appointments":
    "Somente pacientes autenticados podem remarcar.",
  "Only authenticated patients can view professional availability":
    "Entre como paciente para ver os horários disponíveis.",
  "Only consultation bookings are currently available":
    "No momento, apenas consultas podem ser agendadas.",
  "Patient CPF is invalid": "CPF do paciente inválido.",
  "Patient profile is not available for this account":
    "Este perfil de paciente não está disponível para agendamento nesta conta.",
  "Pending request not found for this clinic":
    "Solicitação pendente não encontrada para esta clínica.",
  "Private bookings cannot include insurance details":
    "Agendamentos particulares não podem incluir dados de convênio.",
  "Professional is unavailable at the selected clinic":
    "Profissional indisponível nesta clínica.",
  "Professional is unavailable for this modality":
    "Profissional indisponível nesta modalidade.",
  "Professional is unavailable": "Profissional indisponível.",
  "Provide a valid change type and reason":
    "Informe um tipo de alteração e um motivo válidos.",
  "Requested time is no longer available":
    "O horário solicitado não está mais disponível.",
  "Select a valid future appointment slot":
    "Selecione um horário futuro válido.",
  "The selected time is no longer available":
    "O horário selecionado não está mais disponível.",
  "The selected time is outside the professional schedule":
    "O horário selecionado está fora da agenda do profissional.",
  "This appointment can no longer be changed":
    "Este agendamento não pode mais ser alterado.",
  "This insurance plan is not enabled for the selected professional":
    "Este convênio não está habilitado para o profissional selecionado.",
  "This reservation has already changed": "Esta reserva já foi alterada.",
  "This temporary reservation has expired":
    "Esta reserva temporária expirou.",
  "Unsupported appointment modality": "Modalidade de atendimento inválida.",
  "Only authenticated patients can submit appointments":
    "Somente pacientes autenticados podem enviar a solicitação.",
  "This reservation can no longer be submitted":
    "Esta reserva não pode mais ser enviada para a clínica.",
  "Only appointments awaiting confirmation can be confirmed":
    "Somente agendamentos aguardando confirmação podem ser confirmados.",
  "Only clinic staff can record payments":
    "Somente a equipe da clínica pode registrar pagamentos.",
  "Only confirmed appointments can be completed":
    "Somente agendamentos confirmados podem ser concluídos.",
  "Appointments cannot be completed before they start":
    "O atendimento só pode ser concluído após o horário de início.",
  "Report range must be between 1 and 367 days":
    "O período do relatório deve ter no máximo 1 ano.",
  "Clinic administrator authorization is required":
    "Esta ação é restrita à administração da clínica.",
  "Unsupported team role": "Papel de equipe inválido.",
  "Only global administrators can appoint clinic administrators":
    "Somente o administrador geral pode nomear administradores de clínica.",
  "No account was found for this email":
    "Nenhuma conta encontrada com este e-mail. Peça para a pessoa criar a conta primeiro.",
  "You cannot change your own role": "Você não pode alterar o seu próprio papel.",
  "Global administrators cannot be changed here":
    "Administradores gerais não podem ser alterados por aqui.",
  "This account already belongs to another clinic team":
    "Esta conta já faz parte da equipe de outra clínica.",
  "Team member not found for this clinic":
    "Membro da equipe não encontrado nesta clínica.",
  "Team member must be a doctor or health professional of this clinic":
    "O membro precisa ser médico ou profissional de saúde desta clínica.",
  "Provide name, specialty, registration and price":
    "Informe nome, especialidade, registro profissional e valor da consulta.",
  "Only global administrators can create clinics":
    "Somente o administrador geral pode cadastrar clínicas.",
  "Provide the clinic name": "Informe o nome da clínica.",
  "Unsupported timezone": "Fuso horário inválido.",
  "Adult dependents require their own email for consent verification":
    "Dependentes adultos precisam de um e-mail próprio, diferente do e-mail da conta.",
  "An adult dependent cannot be changed to a minor":
    "A data de nascimento de um dependente adulto não pode ser alterada para a de um menor.",
  "Too many appointments requested":
    "Muitos agendamentos solicitados de uma vez.",
};

const FALLBACK_BY_CODE: Record<
  string,
  { code: TRPCError["code"]; message: string }
> = {
  "42501": {
    code: "FORBIDDEN",
    message: "Você não tem permissão para esta operação.",
  },
  "22023": { code: "BAD_REQUEST", message: "Os dados informados são inválidos." },
  "22P02": { code: "BAD_REQUEST", message: "Os dados informados são inválidos." },
  "22007": { code: "BAD_REQUEST", message: "Data ou horário inválido." },
  "22008": { code: "BAD_REQUEST", message: "Data ou horário inválido." },
  "23514": { code: "BAD_REQUEST", message: "Os dados informados são inválidos." },
  "23P01": {
    code: "CONFLICT",
    message: "O horário selecionado não está mais disponível.",
  },
  "23505": {
    code: "CONFLICT",
    message: "Já existe um cadastro com esses dados.",
  },
  "23503": {
    code: "CONFLICT",
    message: "Este registro está vinculado a outros dados e não pode ser alterado.",
  },
  PGRST116: { code: "NOT_FOUND", message: "Registro não encontrado." },
};

/**
 * Converte um erro do Supabase/PostgREST em TRPCError com mensagem segura em
 * português. Detalhes internos (SQL, constraints, hints) ficam apenas no log.
 */
export function toTRPCError(error: unknown): TRPCError {
  if (error instanceof TRPCError) return error;

  const { code, message } = (error ?? {}) as DatabaseErrorLike;
  const fallback = code ? FALLBACK_BY_CODE[code] : undefined;
  const known = message ? KNOWN_MESSAGES[message] : undefined;

  if (fallback) {
    return new TRPCError({
      code: fallback.code,
      message: known ?? fallback.message,
      cause: error,
    });
  }

  console.error("[Database] Unexpected error:", error);
  return new TRPCError({
    code: "INTERNAL_SERVER_ERROR",
    message: "Não foi possível concluir a operação. Tente novamente.",
    cause: error,
  });
}
