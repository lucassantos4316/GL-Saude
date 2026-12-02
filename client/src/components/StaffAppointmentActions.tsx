import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import type { Tables } from "@/lib/supabaseTypes";
import { Check, CheckCheck, X } from "lucide-react";
import { useId, useState } from "react";
import { toast } from "sonner";

type Appointment = Pick<
  Tables<"appointments">,
  "id" | "status" | "starts_at" | "coverage_type"
>;

/**
 * Ações da equipe sobre um agendamento da agenda.
 * - "operator" (recepção e administradores): confirmar, cancelar e concluir,
 *   registrando o pagamento feito na clínica.
 * - "doctor": concluir o próprio atendimento.
 * As regras definitivas ficam nas funções SQL; aqui só escondemos o que não
 * se aplica ao status atual.
 */
export function StaffAppointmentActions({
  appointment,
  role,
}: {
  appointment: Appointment;
  role: "operator" | "doctor";
}) {
  const utils = trpc.useUtils();
  const reasonId = useId();
  const paymentId = useId();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [paymentReceived, setPaymentReceived] = useState(false);

  const refresh = async () => {
    await Promise.all([
      utils.operator.clinicAgenda.invalidate(),
      utils.doctor.agenda.invalidate(),
    ]);
  };
  const onError = (error: { message: string }) => toast.error(error.message);

  const confirm = trpc.operator.confirmAppointment.useMutation({
    onSuccess: async () => {
      await refresh();
      toast.success("Agendamento confirmado.");
    },
    onError,
  });
  const cancel = trpc.operator.cancelAppointment.useMutation({
    onSuccess: async result => {
      await refresh();
      setCancelOpen(false);
      setReason("");
      toast.success(
        result.refund_required
          ? "Agendamento cancelado. Há pagamento recebido: providencie o reembolso."
          : "Agendamento cancelado."
      );
    },
    onError,
  });
  const completeAsStaff = trpc.operator.completeAppointment.useMutation({
    onSuccess: async () => {
      await refresh();
      toast.success("Atendimento concluído.");
    },
    onError,
  });
  const completeAsDoctor = trpc.doctor.completeAppointment.useMutation({
    onSuccess: async () => {
      await refresh();
      toast.success("Atendimento concluído.");
    },
    onError,
  });

  const pending =
    confirm.isPending ||
    cancel.isPending ||
    completeAsStaff.isPending ||
    completeAsDoctor.isPending;
  const hasStarted = new Date(appointment.starts_at).getTime() <= Date.now();
  const isOperator = role === "operator";
  const canConfirm = isOperator && appointment.status === "pending_payment";
  const canCancel =
    isOperator &&
    ["held", "pending_payment", "confirmed"].includes(appointment.status);
  const canComplete = appointment.status === "confirmed" && hasStarted;
  const showPaymentOption =
    isOperator && canComplete && appointment.coverage_type === "private";

  if (!canConfirm && !canCancel && !canComplete) return null;

  return (
    <div className="w-full space-y-3 border-t border-slate-100 pt-3">
      <div className="flex flex-wrap items-center gap-2">
        {canConfirm && (
          <Button
            type="button"
            size="sm"
            className="bg-primary text-white hover:bg-primary-strong"
            disabled={pending}
            onClick={() => confirm.mutate({ appointmentId: appointment.id })}
          >
            <Check className="mr-1.5 h-4 w-4" />
            Confirmar
          </Button>
        )}
        {canComplete && (
          <>
            {showPaymentOption && (
              <label
                htmlFor={paymentId}
                className="flex items-center gap-2 text-sm text-slate-700"
              >
                <input
                  id={paymentId}
                  type="checkbox"
                  className="h-4 w-4 accent-primary"
                  checked={paymentReceived}
                  onChange={event => setPaymentReceived(event.target.checked)}
                />
                Pagamento recebido na clínica
              </label>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() =>
                isOperator
                  ? completeAsStaff.mutate({
                      appointmentId: appointment.id,
                      paymentReceived: showPaymentOption && paymentReceived,
                    })
                  : completeAsDoctor.mutate({ appointmentId: appointment.id })
              }
            >
              <CheckCheck className="mr-1.5 h-4 w-4" />
              Concluir atendimento
            </Button>
          </>
        )}
        {canCancel && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="text-red-700 hover:text-red-800"
            disabled={pending}
            aria-expanded={cancelOpen}
            onClick={() => setCancelOpen(current => !current)}
          >
            <X className="mr-1.5 h-4 w-4" />
            Cancelar
          </Button>
        )}
      </div>
      {cancelOpen && (
        <form
          className="space-y-2"
          onSubmit={event => {
            event.preventDefault();
            if (reason.trim().length < 2) {
              toast.error("Informe o motivo do cancelamento.");
              return;
            }
            cancel.mutate({
              appointmentId: appointment.id,
              reason: reason.trim(),
            });
          }}
        >
          <Label htmlFor={reasonId}>Motivo do cancelamento</Label>
          <Textarea
            id={reasonId}
            value={reason}
            maxLength={500}
            onChange={event => setReason(event.target.value)}
            placeholder="Ex.: profissional indisponível nesta data."
          />
          <div className="flex gap-2">
            <Button
              type="submit"
              size="sm"
              variant="destructive"
              disabled={pending}
            >
              Confirmar cancelamento
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setCancelOpen(false)}
            >
              Voltar
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
