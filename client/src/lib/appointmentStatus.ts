import type { Tables } from "./supabaseTypes";

export type AppointmentStatus = Tables<"appointments">["status"];

export const appointmentStatusLabels: Record<AppointmentStatus, string> = {
  held: "Reserva temporária",
  pending_payment: "Aguardando confirmação da clínica",
  confirmed: "Confirmado",
  cancelled: "Cancelado",
  completed: "Concluído",
  expired: "Reserva expirada",
};

export function appointmentStatusLabel(status: string) {
  return appointmentStatusLabels[status as AppointmentStatus] ?? status;
}
