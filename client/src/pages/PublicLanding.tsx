import type { PublicProfessional } from "@/lib/supabaseTypes";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ClinicBentoGallery } from "@/components/blocks/clinic-bento-gallery";
import { DoctorTeamGrid } from "@/components/blocks/doctor-team-grid";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { BrandLogo } from "@/components/BrandLogo";
import { isSupabaseConfigured } from "@/lib/supabase";
import {
  listClinicCatalog,
  type ClinicCatalogEntry,
} from "@/lib/clinicCatalog";
import { trpc } from "@/lib/trpc";
import type { Database } from "@/lib/database.types";
import {
  ArrowRight,
  Building2,
  CalendarDays,
  CheckCircle2,
  Clock3,
  FileText,
  HeartPulse,
  LoaderCircle,
  MapPin,
  Menu,
  Search,
  ShieldCheck,
  Stethoscope,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";

type Clinic = ClinicCatalogEntry;
type BookingKind = "consultation" | "exam";
type Professional = PublicProfessional;

const faq = [
  {
    question: "Como faço para agendar?",
    answer:
      "Escolha consulta ou exame, entre ou crie sua conta e siga as etapas do agendamento. As reservas são vinculadas ao seu perfil.",
  },
  {
    question: "Posso marcar para um familiar?",
    answer:
      "Sim. Cadastre o perfil do familiar na sua conta. Dependentes só podem ser selecionados quando a autorização necessária estiver registrada.",
  },
  {
    question: "Como vejo ou altero meus atendimentos?",
    answer:
      "Acesse Meus agendamentos para consultar suas reservas. Alterações dependem do status do atendimento e das regras da clínica.",
  },
  {
    question: "Meus dados de saúde ficam protegidos?",
    answer:
      "O acesso aos dados é controlado pela sua conta e pelas permissões do sistema. Compartilhe seus dados de acesso apenas com você.",
  },
];

export default function PublicLanding({
  onLogin,
  onRegister,
  onAppointments,
  onBook,
}: {
  onLogin: () => void;
  onRegister: () => void;
  onAppointments: () => void;
  onBook: (
    kind: BookingKind,
    professionalId?: string,
    clinicId?: string
  ) => void;
}) {
  const [search, setSearch] = useState("");
  const [clinics, setClinics] = useState<Clinic[]>([]);
  const [clinicsLoading, setClinicsLoading] = useState(isSupabaseConfigured);
  const [clinicsError, setClinicsError] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileProfessional, setProfileProfessional] =
    useState<Professional | null>(null);
  const professionals = trpc.clinic.professionals.useQuery();

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let active = true;

    void (async () => {
      try {
        const catalog = await listClinicCatalog();
        if (!active) return;
        setClinics(catalog.clinics);
      } catch (error) {
        if (!active) return;
        console.error("[PublicLanding] Could not load clinics:", error);
        setClinicsError(true);
      } finally {
        if (active) setClinicsLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const clinicById = useMemo(
    () => new Map(clinics.map(clinic => [clinic.id, clinic])),
    [clinics]
  );
  const specialties = useMemo(
    () =>
      Array.from(
        new Set(
          (professionals.data ?? []).map(professional => professional.specialty)
        )
      )
        .filter(Boolean)
        .sort((left, right) => left.localeCompare(right, "pt-BR")),
    [professionals.data]
  );
  const normalizedSearch = search.trim().toLocaleLowerCase("pt-BR");
  const matchingProfessionals = useMemo(() => {
    const results = (professionals.data ?? []).filter(professional => {
      const clinic = clinicById.get(professional.clinic_id);
      const searchable = [
        professional.display_name,
        professional.specialty,
        professional.crm,
        clinic?.name,
        clinic?.city,
      ]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase("pt-BR");
      return !normalizedSearch || searchable.includes(normalizedSearch);
    });
    return results.slice(0, 3);
  }, [clinicById, normalizedSearch, professionals.data]);

  const matchingClinics = useMemo(() => {
    const results = clinics.filter(clinic => {
      const searchable =
        `${clinic.name} ${clinic.city ?? ""} ${clinic.address ?? ""}`.toLocaleLowerCase(
          "pt-BR"
        );
      return !normalizedSearch || searchable.includes(normalizedSearch);
    });
    return results.slice(0, 4);
  }, [clinics, normalizedSearch]);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-8">
          <a href="/" aria-label="GGL Saúde — início">
            <BrandLogo />
          </a>
          <nav
            aria-label="Navegação principal"
            className="hidden items-center gap-5 text-sm font-medium text-slate-600 xl:flex"
          >
            <a href="#inicio" className="hover:text-[#2563EB]">
              Início
            </a>
            <a href="#especialidades" className="hover:text-[#2563EB]">
              Consultas
            </a>
            <a href="#exames" className="hover:text-[#2563EB]">
              Exames
            </a>
            <a href="#busca" className="hover:text-[#2563EB]">
              Profissionais
            </a>
            <a href="#unidades" className="hover:text-[#2563EB]">
              Unidades
            </a>
          </nav>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={onAppointments}
              className="hidden sm:inline-flex"
            >
              Meus agendamentos
            </Button>
            <Button type="button" variant="outline" onClick={onLogin}>
              Entrar
            </Button>
            <Button
              type="button"
              onClick={onRegister}
              className="hidden bg-[#2563EB] text-white hover:bg-[#1D4ED8] md:inline-flex"
            >
              Criar conta
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="xl:hidden"
              aria-label={mobileMenuOpen ? "Fechar menu" : "Abrir menu"}
              aria-expanded={mobileMenuOpen}
              aria-controls="public-mobile-navigation"
              onClick={() => setMobileMenuOpen(open => !open)}
            >
              {mobileMenuOpen ? (
                <X className="h-5 w-5" />
              ) : (
                <Menu className="h-5 w-5" />
              )}
            </Button>
          </div>
        </div>
        {mobileMenuOpen && (
          <nav
            id="public-mobile-navigation"
            aria-label="Navegação principal"
            className="border-t border-slate-200 bg-white p-3 shadow-lg xl:hidden"
          >
            <div className="mx-auto grid max-w-7xl gap-1">
              {[
                ["Início", "#inicio"],
                ["Consultas", "#especialidades"],
                ["Exames", "#exames"],
                ["Profissionais", "#busca"],
                ["Unidades de atendimento", "#unidades"],
                ["Como funciona", "#como-funciona"],
              ].map(([label, href]) => (
                <a
                  key={href}
                  href={href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-xl px-3 py-3 text-sm font-medium text-slate-600 hover:bg-[#EFF6FF] hover:text-[#2563EB]"
                >
                  {label}
                  {href === "#exames" && (
                    <span className="ml-2 text-xs text-slate-600">
                      em breve
                    </span>
                  )}
                </a>
              ))}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onRegister();
                }}
                className="rounded-xl px-3 py-3 text-left text-sm font-semibold text-[#2563EB] hover:bg-[#EFF6FF]"
              >
                Criar conta
              </button>
            </div>
          </nav>
        )}
      </header>

      <main>
        <section
          id="inicio"
          className="relative scroll-mt-24 overflow-hidden bg-gradient-to-br from-[#0F172A] via-[#2563EB] to-[#2563EB] text-white"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-32 -top-40 h-[34rem] w-[34rem] rounded-full border border-white/10 bg-white/5 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-48 left-1/3 h-96 w-96 rounded-full bg-[#1D4ED8]/15 blur-3xl"
          />
          <div className="relative mx-auto grid max-w-7xl gap-12 px-5 py-16 sm:px-8 sm:py-24 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
            <div className="relative z-10">
              <Badge className="mb-6 border-white/20 bg-white/10 text-white hover:bg-white/10">
                Cuidado conectado, no seu ritmo
              </Badge>
              <h1 className="max-w-2xl text-4xl font-extrabold leading-tight tracking-[-0.04em] sm:text-6xl">
                Seu cuidado com a saúde começa aqui.
              </h1>
              <p className="mt-5 max-w-xl text-lg leading-8 text-white/80">
                Agende consultas, acompanhe seus atendimentos e tenha suas
                informações de saúde em um só lugar.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Button
                  type="button"
                  onClick={() => onBook("consultation")}
                  className="h-12 bg-white px-5 font-semibold text-[#2563EB] hover:bg-slate-100"
                >
                  <Stethoscope className="mr-2 h-4 w-4" />
                  Agendar consulta
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled
                  title="O agendamento de exames ainda não está disponível"
                  className="h-12 border-white/30 bg-white/5 px-5 font-semibold text-white/70"
                >
                  <FileText className="mr-2 h-4 w-4" />
                  Exames em breve
                </Button>
              </div>
              <div className="mt-8 flex flex-wrap gap-x-6 gap-y-3 text-sm text-white/80">
                <span className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4" /> Conta protegida
                </span>
                <span className="flex items-center gap-2">
                  <HeartPulse className="h-4 w-4" /> Cuidado mais próximo
                </span>
              </div>
            </div>

            <Card className="relative border-0 bg-white text-slate-900 shadow-2xl">
              <CardContent className="space-y-5 p-6 sm:p-8">
                <div>
                  <p className="text-sm font-semibold text-[#2563EB]">
                    Encontre atendimento
                  </p>
                  <h2 className="mt-1 text-2xl font-bold tracking-tight">
                    Por onde você quer começar?
                  </h2>
                </div>
                <label htmlFor="public-search" className="sr-only">
                  Buscar profissional, especialidade ou clínica
                </label>
                <div className="relative">
                  <Search
                    className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-600"
                    aria-hidden="true"
                  />
                  <Input
                    id="public-search"
                    value={search}
                    onChange={event => setSearch(event.target.value)}
                    placeholder="Especialidade, profissional ou cidade"
                    className="h-12 pl-10"
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => onBook("consultation")}
                    className="flex items-center gap-3 rounded-xl border border-slate-200 p-4 text-left hover:border-[#2563EB] hover:bg-[#2563EB]/5"
                  >
                    <span className="rounded-lg bg-[#2563EB]/10 p-2 text-[#2563EB]">
                      <Stethoscope className="h-5 w-5" />
                    </span>
                    <span>
                      <span className="block font-semibold">Consultas</span>
                      <span className="text-xs text-slate-600">
                        Encontre um profissional
                      </span>
                    </span>
                    <ArrowRight className="ml-auto h-4 w-4 text-slate-600" />
                  </button>
                  <button
                    type="button"
                    disabled
                    title="O agendamento de exames ainda não está disponível"
                    className="flex cursor-not-allowed items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-left opacity-70"
                  >
                    <span className="rounded-lg bg-[#2563EB]/10 p-2 text-[#2563EB]">
                      <FileText className="h-5 w-5" />
                    </span>
                    <span>
                      <span className="block font-semibold">Exames</span>
                      <span className="text-xs text-slate-600">
                        Agendamento em breve
                      </span>
                    </span>
                    <ArrowRight className="ml-auto h-4 w-4 text-slate-600" />
                  </button>
                </div>
                <p className="text-xs leading-5 text-slate-600">
                  Os serviços e locais exibidos dependem do cadastro e da
                  disponibilidade de cada clínica.
                </p>
              </CardContent>
            </Card>
          </div>
        </section>

        <ClinicBentoGallery />

        <section
          id="especialidades"
          className="mx-auto max-w-7xl scroll-mt-24 px-5 py-16 sm:px-8"
        >
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <p className="text-sm font-semibold text-[#2563EB]">
                Explore cuidados
              </p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight">
                Encontre sua especialidade
              </h2>
              <p className="mt-2 text-slate-600">
                Opções exibidas conforme os profissionais cadastrados.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => onBook("consultation")}
            >
              Ver profissionais <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          </div>
          {professionals.isLoading ? (
            <p
              className="mt-6 flex items-center gap-2 text-sm text-slate-600"
              role="status"
            >
              <LoaderCircle className="h-4 w-4 animate-spin" /> Carregando
              especialidades…
            </p>
          ) : professionals.isError ? (
            <p
              className="mt-6 rounded-xl bg-amber-50 p-4 text-sm text-amber-800"
              role="alert"
            >
              Não foi possível carregar as especialidades. Tente novamente mais
              tarde.
            </p>
          ) : specialties.length ? (
            <div className="mt-6 flex flex-wrap gap-3">
              {specialties.map(specialty => (
                <button
                  key={specialty}
                  type="button"
                  onClick={() => {
                    setSearch(specialty);
                    document
                      .getElementById("busca")
                      ?.scrollIntoView({ behavior: "smooth" });
                  }}
                  className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 hover:border-[#2563EB] hover:text-[#2563EB]"
                >
                  {specialty}
                </button>
              ))}
            </div>
          ) : (
            <p className="mt-6 rounded-xl bg-white p-5 text-sm text-slate-600">
              As especialidades aparecerão aqui quando os profissionais forem
              cadastrados.
            </p>
          )}
        </section>

        <section
          id="busca"
          className="mx-auto max-w-7xl scroll-mt-24 px-5 pb-16 sm:px-8"
        >
          <div className="mb-5 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-2xl font-bold tracking-tight">
                {normalizedSearch
                  ? `Resultados para “${search.trim()}”`
                  : "Equipe médica"}
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Profissionais vinculados às unidades cadastradas no GL Saúde.
              </p>
              {!normalizedSearch &&
                matchingProfessionals.some(
                  professional => professional.is_demo
                ) && (
                  <p className="mt-2 text-xs text-slate-600">
                    Os perfis demonstrativos usam nomes, registros CRM, valores
                    e imagens fictícios.
                  </p>
                )}
            </div>
            {normalizedSearch && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => setSearch("")}
              >
                Limpar busca
              </Button>
            )}
          </div>
          {professionals.isLoading ? (
            <p className="text-sm text-slate-600">Carregando profissionais…</p>
          ) : professionals.isError ? (
            <p
              className="rounded-xl bg-red-50 p-4 text-sm text-red-700"
              role="alert"
            >
              Não foi possível pesquisar profissionais. Atualize a página ou
              tente novamente mais tarde.
            </p>
          ) : matchingProfessionals.length ? (
            <>
              <DoctorTeamGrid
                professionals={matchingProfessionals}
                clinicById={clinicById}
                onBook={(professionalId, clinicId) =>
                  onBook("consultation", professionalId, clinicId)
                }
                onViewProfile={setProfileProfessional}
              />
              {profileProfessional && (
                <Dialog
                  open
                  onOpenChange={open => {
                    if (!open) setProfileProfessional(null);
                  }}
                >
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>
                        {profileProfessional.display_name}
                      </DialogTitle>
                      <DialogDescription>
                        Perfil demonstrativo; nome e registro profissional são
                        fictícios.
                      </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-3 text-sm text-slate-600">
                      <p className="font-semibold text-[#2563EB]">
                        {profileProfessional.specialty} ·{" "}
                        {profileProfessional.crm}
                      </p>
                      <p className="leading-6">
                        {profileProfessional.bio ??
                          "A unidade ainda não cadastrou uma apresentação profissional."}
                      </p>
                      <p>
                        Atendimento:{" "}
                        {clinicById.get(profileProfessional.clinic_id)?.name ??
                          "Clínica não informada"}
                      </p>
                      <p>
                        Consulta particular: R${" "}
                        {profileProfessional.consultation_price
                          .toFixed(2)
                          .replace(".", ",")}
                      </p>
                    </div>
                    <Button
                      type="button"
                      onClick={() =>
                        onBook(
                          "consultation",
                          profileProfessional.id,
                          profileProfessional.clinic_id
                        )
                      }
                      className="bg-[#2563EB] text-white hover:bg-[#1D4ED8]"
                    >
                      Agendar consulta
                      <ArrowRight className="ml-2 h-4 w-4" />
                    </Button>
                  </DialogContent>
                </Dialog>
              )}
            </>
          ) : (
            <p className="rounded-xl bg-white p-5 text-sm text-slate-600">
              {normalizedSearch
                ? "Nenhum profissional corresponde à busca. Experimente outro nome, especialidade ou cidade."
                : "Nenhum profissional está disponível no catálogo neste momento."}
            </p>
          )}
        </section>

        <section id="unidades" className="scroll-mt-24 bg-white py-16">
          <div className="mx-auto max-w-7xl px-5 sm:px-8">
            <div className="max-w-2xl">
              <p className="text-sm font-semibold text-[#2563EB]">
                Rede de atendimento
              </p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight">
                Clínicas e unidades
              </h2>
              <p className="mt-2 text-slate-600">
                Consulte os locais cadastrados na plataforma.
              </p>
            </div>
            {clinicsLoading ? (
              <p
                className="mt-6 flex items-center gap-2 text-sm text-slate-600"
                role="status"
              >
                <LoaderCircle className="h-4 w-4 animate-spin" /> Carregando
                unidades…
              </p>
            ) : clinicsError ? (
              <p
                className="mt-6 rounded-xl bg-red-50 p-4 text-sm text-red-700"
                role="alert"
              >
                Não foi possível carregar as unidades. Tente novamente mais
                tarde.
              </p>
            ) : matchingClinics.length ? (
              <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {matchingClinics.map(clinic => (
                  <Card
                    key={clinic.id}
                    className="border border-slate-200 shadow-none"
                  >
                    <CardContent className="p-5">
                      {clinic.logo_url ? (
                        <img
                          src={clinic.logo_url}
                          alt={`Logo de ${clinic.name}`}
                          className="h-12 w-12 rounded-2xl object-cover"
                        />
                      ) : (
                        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#2563EB] to-[#2563EB] text-white">
                          <Building2 className="h-6 w-6" />
                        </div>
                      )}
                      <h3 className="mt-4 font-bold">{clinic.name}</h3>
                      <p className="mt-2 flex items-center gap-2 text-sm text-slate-600">
                        <MapPin className="h-4 w-4 shrink-0" />{" "}
                        {[clinic.address, clinic.city]
                          .filter(Boolean)
                          .join(" · ") || "Localização não informada"}
                      </p>
                      {clinic.phone && (
                        <p className="mt-2 text-sm text-slate-600">
                          Telefone: {clinic.phone}
                        </p>
                      )}
                      <Button
                        type="button"
                        variant="link"
                        onClick={() =>
                          onBook("consultation", undefined, clinic.id)
                        }
                        className="mt-3 h-auto p-0 text-[#2563EB]"
                      >
                        Explorar profissionais{" "}
                        <ArrowRight className="ml-1 h-4 w-4" />
                      </Button>
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : (
              <p className="mt-6 rounded-xl bg-[#F8FAFC] p-5 text-sm text-slate-600">
                {normalizedSearch
                  ? "Nenhuma clínica corresponde à busca informada."
                  : "As clínicas serão exibidas aqui assim que forem cadastradas no GL Saúde."}
              </p>
            )}
          </div>
        </section>

        <section
          id="exames"
          className="scroll-mt-24 mx-auto max-w-7xl px-5 py-12 sm:px-8"
        >
          <div className="flex flex-col items-start justify-between gap-5 rounded-3xl border border-[#E2E8F0] bg-gradient-to-br from-white to-[#EFF6FF] p-6 sm:flex-row sm:items-center sm:p-8">
            <div className="flex items-start gap-4">
              <div className="rounded-2xl bg-[#2563EB]/10 p-3 text-[#2563EB]">
                <FileText className="h-6 w-6" />
              </div>
              <div>
                <Badge
                  variant="outline"
                  className="mb-2 border-[#E2E8F0] bg-white text-[#2563EB]"
                >
                  Em breve
                </Badge>
                <h2 className="text-xl font-bold">Agendamento de exames</h2>
                <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-600">
                  O catálogo e a disponibilidade de exames ainda não estão
                  habilitados. Esta área será ativada quando as unidades
                  cadastrarem os serviços e horários.
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              disabled
              title="O agendamento de exames ainda não está disponível"
            >
              Exames em breve
            </Button>
          </div>
        </section>

        <section
          id="como-funciona"
          className="mx-auto max-w-7xl scroll-mt-24 px-5 py-16 sm:px-8"
        >
          <div className="text-center">
            <p className="text-sm font-semibold text-[#2563EB]">
              Simples do começo ao fim
            </p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight">
              Como funciona
            </h2>
          </div>
          <div className="mt-9 grid gap-4 md:grid-cols-3">
            {[
              {
                number: "01",
                icon: Search,
                title: "Encontre",
                text: "Pesquise profissionais e unidades cadastrados na plataforma.",
              },
              {
                number: "02",
                icon: CalendarDays,
                title: "Escolha",
                text: "Entre na sua conta para selecionar o paciente e informar a data desejada.",
              },
              {
                number: "03",
                icon: CheckCircle2,
                title: "Acompanhe",
                text: "Consulte o status da reserva e seus próximos atendimentos no painel.",
              },
            ].map(item => (
              <Card key={item.number} className="border-0 shadow-sm">
                <CardContent className="p-6">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-bold text-[#2563EB]">
                      {item.number}
                    </span>
                    <item.icon className="h-5 w-5 text-[#2563EB]" />
                  </div>
                  <h3 className="mt-5 text-lg font-bold">{item.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-slate-600">
                    {item.text}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        <section id="funcionalidades" className="bg-[#EFF6FF] py-14">
          <div className="mx-auto max-w-7xl px-5 sm:px-8">
            <div className="mb-8 max-w-2xl">
              <p className="text-sm font-semibold text-[#2563EB]">
                Ferramentas para sua jornada
              </p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight">
                Cuidado organizado em um só lugar
              </h2>
              <p className="mt-2 text-slate-600">
                Recursos disponíveis conforme os cadastros e serviços
                habilitados na plataforma.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {[
                {
                  icon: CalendarDays,
                  title: "Agendamento online",
                  text: "Consulte profissionais, unidades e horários cadastrados.",
                  status: "Disponível",
                },
                {
                  icon: Clock3,
                  title: "Acompanhamento de consultas",
                  text: "Confira o status das reservas e os próximos atendimentos.",
                  status: "Disponível",
                },
                {
                  icon: CheckCircle2,
                  title: "Histórico de atendimentos",
                  text: "Acesse consultas e reservas vinculadas ao seu perfil.",
                  status: "Disponível",
                },
                {
                  icon: FileText,
                  title: "Exames e documentos",
                  text: "Documentos associados a atendimentos aparecem quando disponíveis e autorizados.",
                  status: "Parcial",
                },
                {
                  icon: HeartPulse,
                  title: "Comunicação com profissionais",
                  text: "Mensagens diretas ainda não estão habilitadas; use os canais da unidade.",
                  status: "Em desenvolvimento",
                },
                {
                  icon: ShieldCheck,
                  title: "Gestão de agendamentos",
                  text: "Solicite alterações conforme o status e as regras da clínica.",
                  status: "Disponível",
                },
              ].map(item => (
                <Card
                  key={item.title}
                  className="border border-slate-200 bg-white shadow-[0_8px_28px_rgba(23,52,58,0.04)]"
                >
                  <CardContent className="h-full p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="rounded-xl bg-[#2563EB]/10 p-3 text-[#2563EB]">
                        <item.icon className="h-5 w-5" />
                      </div>
                      <Badge
                        variant="outline"
                        className={`border ${
                          item.status === "Disponível"
                            ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                            : item.status === "Parcial"
                              ? "border-amber-200 bg-amber-50 text-amber-800"
                              : "border-indigo-200 bg-indigo-50 text-indigo-700"
                        }`}
                      >
                        {item.status}
                      </Badge>
                    </div>
                    <h3 className="mt-5 font-bold">{item.title}</h3>
                    <p className="mt-2 text-sm leading-6 text-slate-600">
                      {item.text}
                    </p>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>
        </section>

        <section
          id="duvidas"
          className="mx-auto max-w-4xl scroll-mt-24 px-5 py-16 sm:px-8"
        >
          <div className="text-center">
            <p className="text-sm font-semibold text-[#2563EB]">
              Estamos aqui para ajudar
            </p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight">
              Perguntas frequentes
            </h2>
          </div>
          <div className="mt-7 divide-y divide-slate-200 rounded-2xl bg-white px-5">
            {faq.map(item => (
              <details key={item.question} className="group py-4">
                <summary className="cursor-pointer list-none pr-6 font-semibold marker:hidden">
                  {item.question}
                </summary>
                <p className="mt-3 text-sm leading-6 text-slate-600">
                  {item.answer}
                </p>
              </details>
            ))}
          </div>
        </section>
      </main>

      <footer id="contato" className="bg-[#0F172A] text-white">
        <div className="mx-auto grid max-w-7xl gap-8 px-5 py-10 sm:px-8 md:grid-cols-3">
          <div>
            <BrandLogo className="[&_div]:text-white" />
            <p className="mt-4 max-w-sm text-sm leading-6 text-white/65">
              Plataforma para conectar pessoas, profissionais e serviços de
              saúde.
            </p>
          </div>
          <div>
            <h2 className="font-bold">Acesso rápido</h2>
            <div className="mt-3 flex flex-col items-start gap-2 text-sm text-white/70">
              <button
                type="button"
                onClick={onAppointments}
                className="hover:text-white"
              >
                Meus agendamentos
              </button>
              <button
                type="button"
                onClick={() => onBook("consultation")}
                className="hover:text-white"
              >
                Agendar consulta
              </button>
              <span>Agendamento de exames em breve</span>
            </div>
          </div>
          <div>
            <h2 className="font-bold">Informações</h2>
            <div className="mt-3 flex flex-col items-start gap-2 text-sm text-white/70">
              {import.meta.env.VITE_TERMS_URL ? (
                <a
                  href={import.meta.env.VITE_TERMS_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="hover:text-white"
                >
                  Termos de uso
                </a>
              ) : (
                <span>Termos de uso: consulte a clínica responsável</span>
              )}
              {import.meta.env.VITE_PRIVACY_URL ? (
                <a
                  href={import.meta.env.VITE_PRIVACY_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="hover:text-white"
                >
                  Política de privacidade
                </a>
              ) : (
                <span>Privacidade: consulte a clínica responsável</span>
              )}
              {import.meta.env.VITE_SUPPORT_EMAIL ? (
                <a
                  href={`mailto:${import.meta.env.VITE_SUPPORT_EMAIL}`}
                  className="hover:text-white"
                >
                  {import.meta.env.VITE_SUPPORT_EMAIL}
                </a>
              ) : (
                <span>
                  Contato: consulte a clínica responsável pelo atendimento
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="border-t border-white/10 px-5 py-4 text-center text-xs text-white/50">
          © {new Date().getFullYear()} GGL Saúde. Cuidado conectado.
        </div>
      </footer>
    </div>
  );
}
