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
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";
import { Stethoscope, UserMinus, UserPlus } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { toast } from "sonner";

type TeamRole = "doctor" | "health_professional" | "receptionist" | "clinic_admin";

const roleLabels: Record<string, string> = {
  doctor: "Médico(a)",
  health_professional: "Profissional de saúde",
  receptionist: "Recepção",
  clinic_admin: "Administração da clínica",
};

type TeamMember = {
  user_id: string;
  name: string | null;
  email: string | null;
  role: string;
  professional_id: string | null;
  professional_display_name: string | null;
  professional_specialty: string | null;
  professional_active: boolean | null;
};

function ProfessionalForm({
  member,
  clinicId,
  onSaved,
}: {
  member: TeamMember;
  clinicId?: string;
  onSaved: () => void;
}) {
  const formId = useId();
  const specialties = trpc.clinic.specialties.useQuery();
  const professionals = trpc.clinic.professionals.useQuery(
    clinicId ? { clinicId } : undefined
  );
  const current = professionals.data?.find(
    item => item.id === member.professional_id
  );
  const upsert = trpc.staff.upsertProfessional.useMutation({
    onSuccess: () => {
      toast.success("Cadastro profissional salvo.");
      onSaved();
    },
    onError: error => toast.error(error.message),
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    upsert.mutate({
      clinicId,
      userId: member.user_id,
      displayName: String(data.get("display_name") ?? ""),
      specialty: String(data.get("specialty") ?? ""),
      crm: String(data.get("crm") ?? ""),
      consultationPrice: Number(
        String(data.get("price") ?? "0").replace(",", ".")
      ),
      bio: String(data.get("bio") ?? ""),
    });
  };

  return (
    <form
      // Remonta quando o cadastro atual carrega, para preencher os campos.
      key={current?.id ?? (professionals.isLoading ? "loading" : "new")}
      onSubmit={submit}
      className="grid gap-4 rounded-xl bg-slate-50 p-4 sm:grid-cols-2"
    >
      <div className="space-y-2">
        <Label htmlFor={`${formId}-name`}>Nome de exibição</Label>
        <Input
          id={`${formId}-name`}
          name="display_name"
          required
          minLength={3}
          defaultValue={
            member.professional_display_name ?? member.name ?? ""
          }
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${formId}-specialty`}>Especialidade</Label>
        <Input
          id={`${formId}-specialty`}
          name="specialty"
          required
          minLength={2}
          list={`${formId}-specialties`}
          defaultValue={member.professional_specialty ?? ""}
        />
        <datalist id={`${formId}-specialties`}>
          {(specialties.data ?? []).map(name => (
            <option key={name} value={name} />
          ))}
        </datalist>
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${formId}-crm`}>Registro (CRM/conselho)</Label>
        <Input
          id={`${formId}-crm`}
          name="crm"
          required
          minLength={3}
          defaultValue={current?.crm ?? ""}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${formId}-price`}>Valor da consulta (R$)</Label>
        <Input
          id={`${formId}-price`}
          name="price"
          inputMode="decimal"
          required
          defaultValue={current ? String(current.consultation_price) : ""}
        />
      </div>
      <div className="space-y-2 sm:col-span-2">
        <Label htmlFor={`${formId}-bio`}>Apresentação (opcional)</Label>
        <Textarea
          id={`${formId}-bio`}
          name="bio"
          maxLength={1000}
          defaultValue={current?.bio ?? ""}
        />
      </div>
      <div className="sm:col-span-2">
        <Button
          type="submit"
          className="bg-primary text-white hover:bg-primary-strong"
          disabled={upsert.isPending}
        >
          {upsert.isPending ? "Salvando…" : "Salvar cadastro profissional"}
        </Button>
        <p className="mt-2 text-xs text-slate-500">
          O atendimento presencial é habilitado automaticamente. Horários,
          teleconsulta e convênios ficam em “Configurar agendamentos”.
        </p>
      </div>
    </form>
  );
}

function CreateClinicForm() {
  const formId = useId();
  const createClinic = trpc.staff.createClinic.useMutation({
    onSuccess: () =>
      toast.success(
        "Clínica cadastrada. Use “Trocar unidade” para acessá-la."
      ),
    onError: error => toast.error(error.message),
  });

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    createClinic.mutate(
      {
        name: String(data.get("name") ?? ""),
        city: String(data.get("city") ?? "") || null,
        address: String(data.get("address") ?? "") || null,
        phone: String(data.get("phone") ?? "") || null,
        timezone: "America/Sao_Paulo",
      },
      { onSuccess: () => form.reset() }
    );
  };

  return (
    <Card className="border-0 shadow-sm">
      <CardHeader>
        <CardTitle className="text-lg">Nova clínica</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor={`${formId}-name`}>Nome</Label>
            <Input id={`${formId}-name`} name="name" required minLength={3} />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${formId}-city`}>Cidade</Label>
            <Input id={`${formId}-city`} name="city" />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${formId}-address`}>Endereço</Label>
            <Input id={`${formId}-address`} name="address" />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${formId}-phone`}>Telefone</Label>
            <Input id={`${formId}-phone`} name="phone" inputMode="tel" />
          </div>
          <div className="sm:col-span-2">
            <Button
              type="submit"
              variant="outline"
              disabled={createClinic.isPending}
            >
              {createClinic.isPending ? "Cadastrando…" : "Cadastrar clínica"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

/**
 * Equipe da clínica: vincula contas existentes por e-mail, define o papel,
 * mantém o cadastro profissional e remove membros. O administrador geral
 * também cadastra novas clínicas.
 */
export function ClinicTeamManager({
  clinicId,
  clinicName,
  isGlobalAdmin,
}: {
  clinicId?: string;
  clinicName?: string;
  isGlobalAdmin: boolean;
}) {
  const formId = useId();
  const utils = trpc.useUtils();
  const team = trpc.staff.team.useQuery(clinicId ? { clinicId } : undefined);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<TeamRole>("doctor");
  const [editing, setEditing] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);

  const refresh = async () => {
    await Promise.all([
      utils.staff.team.invalidate(),
      utils.clinic.professionals.invalidate(),
    ]);
  };

  const assign = trpc.staff.assignRole.useMutation({
    onSuccess: async () => {
      toast.success("Membro adicionado à equipe.");
      setEmail("");
      await refresh();
    },
    onError: error => toast.error(error.message),
  });
  const remove = trpc.staff.removeMember.useMutation({
    onSuccess: async () => {
      toast.success("Membro removido da equipe.");
      setRemoving(null);
      await refresh();
    },
    onError: error => toast.error(error.message),
  });

  const roleOptions: TeamRole[] = isGlobalAdmin
    ? ["doctor", "health_professional", "receptionist", "clinic_admin"]
    : ["doctor", "health_professional", "receptionist"];

  return (
    <div className="max-w-4xl space-y-5">
      <div>
        <h2 className="text-3xl font-bold tracking-tight">Equipe</h2>
        <p className="mt-2 text-slate-600">
          {clinicName ? `${clinicName}: ` : ""}médicos, recepção e
          administração com acesso aos painéis.
        </p>
      </div>

      <Card className="border-0 shadow-sm">
        <CardHeader>
          <CardTitle className="text-lg">Adicionar membro</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={event => {
              event.preventDefault();
              assign.mutate({ clinicId, email, role });
            }}
          >
            <div className="min-w-[240px] flex-1 space-y-2">
              <Label htmlFor={`${formId}-email`}>E-mail da conta</Label>
              <Input
                id={`${formId}-email`}
                type="email"
                required
                autoComplete="off"
                value={email}
                onChange={event => setEmail(event.target.value)}
                placeholder="pessoa@exemplo.com"
              />
            </div>
            <div className="w-56 space-y-2">
              <Label htmlFor={`${formId}-role`}>Papel</Label>
              <Select value={role} onValueChange={value => setRole(value as TeamRole)}>
                <SelectTrigger id={`${formId}-role`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {roleOptions.map(value => (
                    <SelectItem key={value} value={value}>
                      {roleLabels[value]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button
              type="submit"
              className="bg-primary text-white hover:bg-primary-strong"
              disabled={assign.isPending}
            >
              <UserPlus className="mr-2 h-4 w-4" />
              Adicionar
            </Button>
          </form>
          <p className="mt-3 text-xs text-slate-500">
            A pessoa precisa criar a própria conta antes. Ao entrar de novo, ela
            verá o painel correspondente ao papel.
          </p>
        </CardContent>
      </Card>

      <Card className="border-0 shadow-sm">
        <CardHeader>
          <CardTitle className="text-lg">Membros</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {team.isLoading && (
            <p className="text-sm text-slate-600" role="status">
              Carregando equipe…
            </p>
          )}
          {team.isError && (
            <p className="text-sm text-red-700" role="alert">
              {team.error.message}
            </p>
          )}
          {team.data?.length === 0 && (
            <p className="text-sm text-slate-600">Nenhum membro cadastrado.</p>
          )}
          {team.data?.map(member => {
            const isClinician =
              member.role === "doctor" || member.role === "health_professional";
            return (
              <div
                key={member.user_id}
                className="space-y-3 rounded-xl border border-slate-200 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold">{member.name ?? "Sem nome"}</p>
                    <p className="truncate text-sm text-slate-600">
                      {member.email}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">
                      {roleLabels[member.role] ?? member.role}
                    </Badge>
                    {isClinician && (
                      <Badge
                        className={
                          member.professional_id && member.professional_active
                            ? "bg-emerald-100 text-emerald-900 hover:bg-emerald-100"
                            : "bg-amber-100 text-amber-900 hover:bg-amber-100"
                        }
                      >
                        {member.professional_id && member.professional_active
                          ? `Atende: ${member.professional_specialty}`
                          : "Sem cadastro profissional"}
                      </Badge>
                    )}
                    {isClinician && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        aria-expanded={editing === member.user_id}
                        onClick={() =>
                          setEditing(current =>
                            current === member.user_id ? null : member.user_id
                          )
                        }
                      >
                        <Stethoscope className="mr-1.5 h-4 w-4" />
                        Cadastro profissional
                      </Button>
                    )}
                    {(member.role !== "clinic_admin" || isGlobalAdmin) && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="text-red-700 hover:text-red-800"
                        onClick={() => setRemoving(member.user_id)}
                      >
                        <UserMinus className="mr-1.5 h-4 w-4" />
                        Remover
                      </Button>
                    )}
                  </div>
                </div>
                {removing === member.user_id && (
                  <div
                    className="flex flex-wrap items-center gap-3 rounded-lg bg-red-50 p-3 text-sm text-red-900"
                    role="alert"
                  >
                    <span className="flex-1">
                      Remover {member.name ?? member.email} da equipe? A conta
                      volta a ser de paciente e o cadastro profissional deixa de
                      aparecer para agendamento.
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      disabled={remove.isPending}
                      onClick={() =>
                        remove.mutate({ clinicId, userId: member.user_id })
                      }
                    >
                      Confirmar remoção
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setRemoving(null)}
                    >
                      Cancelar
                    </Button>
                  </div>
                )}
                {editing === member.user_id && isClinician && (
                  <ProfessionalForm
                    member={member}
                    clinicId={clinicId}
                    onSaved={() => {
                      setEditing(null);
                      void refresh();
                    }}
                  />
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>

      {isGlobalAdmin && <CreateClinicForm />}
    </div>
  );
}
