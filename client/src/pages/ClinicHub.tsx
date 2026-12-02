import { useEffect, useMemo, useState } from "react";
import { Building2, HeartPulse, MapPin, RefreshCw, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { BrandLogo } from "@/components/BrandLogo";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import { listClinicCatalog } from "@/lib/clinicCatalog";

export type HealthcareUnit = {
  id: string;
  name: string;
  city: string | null;
  address: string | null;
  phone: string | null;
  logo_url: string | null;
  operating_info: string | null;
  specialties: string[];
};

export default function ClinicHub({
  userName,
  onSelect,
  onBackToLogin,
}: {
  userName: string;
  onSelect: (unit: HealthcareUnit) => void;
  onBackToLogin: () => void;
}) {
  const [query, setQuery] = useState("");
  const [units, setUnits] = useState<HealthcareUnit[]>([]);
  const [loading, setLoading] = useState(isSupabaseConfigured);
  const [loadError, setLoadError] = useState(false);
  const [metadataUnavailable, setMetadataUnavailable] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let active = true;
    setLoading(true);
    setLoadError(false);
    void (async () => {
      try {
        const [catalog, professionalResult] = await Promise.all([
          listClinicCatalog(),
          supabase
            .from("professionals")
            .select("clinic_id, specialty")
            .eq("active", true),
        ]);
        if (!active) return;
        if (professionalResult.error) throw professionalResult.error;
        setMetadataUnavailable(!catalog.extendedMetadataAvailable);
        const specialtiesByClinic = new Map<string, Set<string>>();
        for (const professional of professionalResult.data ?? []) {
          const specialties =
            specialtiesByClinic.get(professional.clinic_id) ??
            new Set<string>();
          specialties.add(professional.specialty);
          specialtiesByClinic.set(professional.clinic_id, specialties);
        }
        setUnits(
          catalog.clinics.map(clinic => ({
            ...clinic,
            specialties: Array.from(
              specialtiesByClinic.get(clinic.id) ?? []
            ).sort((left, right) => left.localeCompare(right, "pt-BR")),
          }))
        );
      } catch (error) {
        if (!active) return;
        console.error("[ClinicHub] Could not load clinics:", error);
        setLoadError(true);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadAttempt]);

  const filteredUnits = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase("pt-BR");
    if (!normalizedQuery) return units;
    return units.filter(unit =>
      [unit.name, unit.city, unit.address, ...unit.specialties]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase("pt-BR")
        .includes(normalizedQuery)
    );
  }, [query, units]);

  return (
    <div className="min-h-screen bg-background text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-[76px] max-w-7xl items-center justify-between px-5 sm:px-8">
          <BrandLogo />
          <div className="flex items-center gap-3">
            <div className="hidden items-center gap-2 rounded-full bg-secondary px-4 py-2 text-sm font-medium text-primary sm:flex">
              <HeartPulse className="h-4 w-4" />
              Cuidado conectado
            </div>
            <Button
              onClick={onBackToLogin}
              className="h-10 bg-primary px-4 text-white hover:bg-primary-strong"
            >
              Voltar ao login
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-5 pb-16 pt-10 sm:px-8 sm:pt-14">
        <section className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-primary-strong via-primary to-primary px-6 py-9 text-white shadow-[0_24px_70px_rgba(37, 99, 235,0.18)] sm:px-10 sm:py-12">
          <div className="absolute -right-20 -top-32 h-80 w-80 rounded-full bg-white/10 blur-3xl" />
          <div className="absolute -bottom-36 right-1/4 h-72 w-72 rounded-full bg-primary-strong/20 blur-3xl" />
          <div className="relative max-w-2xl">
            <Badge className="mb-5 border-white/20 bg-white/10 text-white hover:bg-white/10">
              <Building2 className="mr-2 h-3.5 w-3.5" />
              Sua rede de cuidado
            </Badge>
            <p className="text-sm font-medium text-white/75">Olá, {userName}</p>
            <h1 className="mt-2 text-3xl font-bold tracking-[-0.04em] sm:text-4xl">
              Onde você quer ser cuidado?
            </h1>
            <p className="mt-3 max-w-xl leading-relaxed text-white/75">
              Escolha uma clínica cadastrada para acessar as informações e os
              atendimentos habilitados pela unidade.
            </p>
          </div>
          <div className="relative mt-8 flex flex-wrap gap-5 text-sm text-white/80">
            <span className="flex items-center gap-2">
              <MapPin className="h-4 w-4" />
              Clínicas cadastradas na rede
            </span>
          </div>
        </section>

        <section className="mt-10">
          <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-sm font-semibold uppercase tracking-[0.14em] text-primary">
                Unidades disponíveis
              </p>
              <h2 className="mt-1 text-2xl font-bold tracking-tight">
                Encontre seu próximo atendimento
              </h2>
            </div>
            <div className="relative w-full sm:max-w-xs">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-600" />
              <Input
                aria-label="Buscar clínica ou localização"
                placeholder="Buscar clínica ou localização"
                value={query}
                onChange={event => setQuery(event.target.value)}
                className="h-11 border-slate-200 bg-white pl-10"
              />
            </div>
          </div>

          {loading ? (
            <p className="rounded-2xl bg-white p-8 text-center text-sm text-slate-600">
              Carregando clínicas cadastradas…
            </p>
          ) : loadError ? (
            <div
              className="flex flex-col items-center gap-4 rounded-2xl bg-red-50 p-8 text-center text-sm text-red-700"
              role="alert"
            >
              <p>Não foi possível carregar as clínicas cadastradas.</p>
              <Button
                type="button"
                variant="outline"
                onClick={() => setLoadAttempt(attempt => attempt + 1)}
              >
                <RefreshCw className="mr-2 h-4 w-4" />
                Tentar novamente
              </Button>
            </div>
          ) : filteredUnits.length ? (
            <>
              {metadataUnavailable && (
                <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
                  As clínicas foram carregadas, mas endereço, telefone e outras
                  informações ainda não estão disponíveis no banco.
                </p>
              )}
              <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
                {filteredUnits.map(unit => (
                  <Card
                    key={unit.id}
                    className="group flex h-full flex-col overflow-hidden border-0 shadow-[0_8px_30px_rgba(23,52,58,0.06)] transition-all hover:-translate-y-1 hover:shadow-[0_18px_40px_rgba(37, 99, 235,0.13)]"
                  >
                    <CardContent className="flex h-full flex-col p-5">
                      <div className="flex items-start justify-between gap-3">
                        {unit.logo_url ? (
                          <img
                            src={unit.logo_url}
                            alt={`Logo de ${unit.name}`}
                            className="h-12 w-12 rounded-2xl object-cover"
                          />
                        ) : (
                          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-primary text-white shadow-md">
                            <Building2 className="h-6 w-6" aria-hidden="true" />
                          </div>
                        )}
                        <Badge
                          variant="outline"
                          className={
                            unit.specialties.length
                              ? "border-secondary bg-secondary text-primary-strong"
                              : "border-slate-200 bg-slate-50 text-slate-600"
                          }
                        >
                          {unit.specialties.length
                            ? "Profissionais ativos"
                            : "Sem profissionais disponíveis"}
                        </Badge>
                      </div>
                      <h3 className="mt-5 text-lg font-bold leading-snug">
                        {unit.name}
                      </h3>
                      {(unit.address || unit.city) && (
                        <p className="mt-2 flex items-start gap-1.5 text-sm text-slate-600">
                          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          {[unit.address, unit.city]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      )}
                      {unit.phone && (
                        <p className="mt-2 text-sm text-slate-600">
                          Telefone: {unit.phone}
                        </p>
                      )}
                      {unit.operating_info && (
                        <p className="mt-3 min-h-[3rem] text-sm leading-relaxed text-slate-600">
                          {unit.operating_info}
                        </p>
                      )}
                      <div className="mt-4 flex flex-wrap gap-2">
                        {unit.specialties.map(specialty => (
                          <span
                            key={specialty}
                            className="rounded-full bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600"
                          >
                            {specialty}
                          </span>
                        ))}
                      </div>
                      <Button
                        onClick={() => onSelect(unit)}
                        className="mt-auto h-11 w-full bg-primary px-4 text-white transition-transform hover:scale-[1.03] hover:bg-primary-strong"
                      >
                        Acessar unidade
                      </Button>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-6 py-12 text-center">
              <Building2 className="mx-auto h-8 w-8 text-slate-300" />
              <p className="mt-3 font-semibold">Nenhuma unidade encontrada</p>
              <p className="mt-1 text-sm text-slate-600">
                {units.length
                  ? "Tente buscar por outra unidade ou especialidade."
                  : "Nenhuma clínica foi cadastrada no sistema."}
              </p>
            </div>
          )}
        </section>

        <p className="mt-10 text-center text-xs text-slate-600">
          Seus dados são protegidos e compartilhados somente com a unidade
          selecionada.
        </p>
      </main>
    </div>
  );
}
