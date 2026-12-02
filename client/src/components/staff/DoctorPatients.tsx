import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc";
import { Users } from "lucide-react";
import { useMemo, useState } from "react";
import { ageFrom, formatDateTime } from "./staffFormat";

type PatientRow = {
  key: string;
  name: string;
  age: number | null;
  total: number;
  completed: number;
  lastVisit: string | null;
  nextVisit: string | null;
};

/**
 * Pacientes atendidos pelo profissional, derivados da agenda dele. O banco
 * só devolve nome e nascimento (get_appointment_patient_summaries); dados de
 * contato e documentos ficam com a equipe da clínica.
 */
export function DoctorPatients() {
  const agenda = trpc.doctor.agenda.useQuery();
  const [search, setSearch] = useState("");

  const patients = useMemo(() => {
    const now = Date.now();
    const rows = new Map<string, PatientRow>();
    for (const item of agenda.data ?? []) {
      if (!item.patient_name) continue;
      if (["held", "expired", "cancelled"].includes(item.status)) continue;
      const key = `${item.patient_name}|${item.patient_birth_date ?? ""}`;
      const row = rows.get(key) ?? {
        key,
        name: item.patient_name,
        age: ageFrom(item.patient_birth_date),
        total: 0,
        completed: 0,
        lastVisit: null,
        nextVisit: null,
      };
      row.total += 1;
      const startsAt = new Date(item.starts_at).getTime();
      if (item.status === "completed") {
        row.completed += 1;
        if (!row.lastVisit || startsAt > new Date(row.lastVisit).getTime()) {
          row.lastVisit = item.starts_at;
        }
      } else if (startsAt >= now) {
        if (!row.nextVisit || startsAt < new Date(row.nextVisit).getTime()) {
          row.nextVisit = item.starts_at;
        }
      }
      rows.set(key, row);
    }
    const term = search.trim().toLocaleLowerCase("pt-BR");
    return Array.from(rows.values())
      .filter(row => !term || row.name.toLocaleLowerCase("pt-BR").includes(term))
      .sort((left, right) => left.name.localeCompare(right.name, "pt-BR"));
  }, [agenda.data, search]);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-3xl font-bold tracking-tight">Pacientes</h2>
        <p className="mt-2 text-slate-600">
          Pessoas com atendimento agendado ou realizado com você.
        </p>
      </div>

      <div className="max-w-sm space-y-2">
        <Label htmlFor="doctor-patient-search">Buscar paciente</Label>
        <Input
          id="doctor-patient-search"
          value={search}
          onChange={event => setSearch(event.target.value)}
          placeholder="Nome do paciente"
        />
      </div>

      {agenda.isError && (
        <p className="rounded-xl bg-red-50 p-4 text-sm text-red-800" role="alert">
          {agenda.error.message}
        </p>
      )}
      {agenda.isLoading && (
        <p className="text-sm text-slate-600" role="status">
          Carregando pacientes…
        </p>
      )}

      {!agenda.isLoading && !agenda.isError && (
        <Card className="border-0 shadow-sm">
          <CardContent className="p-0">
            {patients.length === 0 ? (
              <div className="flex items-center gap-3 p-6 text-sm text-slate-600">
                <Users className="h-5 w-5" aria-hidden="true" />
                {search
                  ? "Nenhum paciente encontrado com este nome."
                  : "Nenhum paciente agendado ainda."}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-sm">
                  <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-600">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Paciente</th>
                      <th className="px-4 py-3 font-semibold">Idade</th>
                      <th className="px-4 py-3 font-semibold">Atendimentos</th>
                      <th className="px-4 py-3 font-semibold">Último</th>
                      <th className="px-4 py-3 font-semibold">Próximo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {patients.map(row => (
                      <tr key={row.key}>
                        <td className="px-4 py-3 font-medium">{row.name}</td>
                        <td className="px-4 py-3 text-slate-600">
                          {row.age === null ? "—" : `${row.age} anos`}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {row.completed} concluído(s) de {row.total}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {row.lastVisit ? formatDateTime(row.lastVisit) : "—"}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {row.nextVisit ? formatDateTime(row.nextVisit) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
