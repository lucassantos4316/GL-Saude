import * as React from "react";
import { useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import AppointmentBooking from "@/components/AppointmentBooking";
import OverviewDashboard from "@/components/OverviewDashboard";
import PatientAppointments from "@/components/PatientAppointments";
import PatientProfilesManager from "@/components/PatientProfilesManager";
import AdultAuthorizationReview from "@/components/AdultAuthorizationReview";
import AppointmentChangeRequests from "@/components/AppointmentChangeRequests";
import ClinicBookingSettings from "@/components/ClinicBookingSettings";
import SupabaseLogin from "@/components/SupabaseLogin";
import { StaffAgenda } from "@/components/staff/StaffAgenda";
import { DoctorPatients } from "@/components/staff/DoctorPatients";
import { AppointmentReports } from "@/components/staff/AppointmentReports";
import { StaffBooking } from "@/components/staff/StaffBooking";
import { ClinicTeamManager } from "@/components/staff/ClinicTeamManager";
import PublicLanding from "@/pages/PublicLanding";
import { trpc } from "@/lib/trpc";
// Dados ilustrativos só para quando o Supabase não está configurado.
const DemoContent = React.lazy(() => import("@/pages/DemoMode"));
import { ProfileNavigation, ProfilePage } from "@/components/ProfilePages";
import type { ProfileSection } from "@/components/ProfilePages";
import { clearAuthState } from "@shared/authFlow";
import { CURRENT_CONSENT_VERSION } from "@shared/registration";
import { BrandLogo } from "@/components/BrandLogo";
import ClinicHub, { type HealthcareUnit } from "@/pages/ClinicHub";
import { listClinicCatalog } from "@/lib/clinicCatalog";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import {
  Bell,
  Building2,
  CalendarDays,
  ChevronLeft,
  Clock3,
  FileText,
  LayoutDashboard,
  LoaderCircle,
  LogOut,
  Menu,
  ShieldCheck,
  UserRound,
  Users,
  X,
} from "lucide-react";

type Role = "patient" | "doctor" | "operator";
const roleLabels: Record<Role, string> = {
  patient: "Usuário comum / Paciente",
  doctor: "Médico",
  operator: "Operador",
};

function Shell({
  role,
  userName,
  onExit,
  onChangeUnit,
  isAdmin,
  canManageBooking,
  children,
  active,
  setActive,
}: {
  role: Role;
  userName: string;
  onExit: () => void | Promise<void>;
  onChangeUnit: () => void;
  isAdmin: boolean;
  canManageBooking: boolean;
  children: React.ReactNode;
  active: string;
  setActive: (value: string) => void;
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [desktopMenuOpen, setDesktopMenuOpen] = useState(false);
  const [desktopMenuPinned, setDesktopMenuPinned] = useState(false);
  const nav =
    role === "patient"
      ? [
          { id: "overview", label: "Visão geral", icon: LayoutDashboard },
          { id: "schedule", label: "Novo agendamento", icon: CalendarDays },
          { id: "history", label: "Meus agendamentos", icon: Clock3 },
          { id: "dependents", label: "Pacientes e dependentes", icon: Users },
          { id: "profile", label: "Meu perfil", icon: UserRound },
        ]
      : role === "doctor"
        ? [
            { id: "overview", label: "Visão geral", icon: LayoutDashboard },
            { id: "agenda", label: "Minha agenda", icon: CalendarDays },
            { id: "patients", label: "Pacientes", icon: Users },
            { id: "reports", label: "Relatórios", icon: FileText },
            { id: "profile", label: "Meu perfil", icon: UserRound },
          ]
        : [
            { id: "overview", label: "Visão geral", icon: LayoutDashboard },
            { id: "agenda", label: "Agenda da clínica", icon: CalendarDays },
            { id: "requests", label: "Solicitações", icon: Bell },
            { id: "schedule", label: "Agendar para paciente", icon: UserRound },
            { id: "reports", label: "Relatórios", icon: FileText },
            { id: "profile", label: "Meu perfil", icon: UserRound },
            ...(isAdmin
              ? [
                  {
                    id: "adult-authorizations",
                    label: "Autorizações",
                    icon: ShieldCheck,
                  },
                ]
              : []),
            ...(canManageBooking
              ? [
                  {
                    id: "booking-settings",
                    label: "Configurar agendamentos",
                    icon: Building2,
                  },
                  { id: "team", label: "Equipe", icon: Users },
                ]
              : []),
          ];
  const initials =
    userName
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map(part => part.charAt(0).toUpperCase())
      .join("") || "U";
  const toggleDesktopMenu = () => {
    if (desktopMenuPinned) {
      setDesktopMenuPinned(false);
      setDesktopMenuOpen(false);
      return;
    }

    setDesktopMenuPinned(true);
    setDesktopMenuOpen(true);
  };

  return (
    <div className="min-h-screen bg-background text-slate-900">
      <aside
        id="desktop-primary-navigation"
        onMouseLeave={() => {
          if (!desktopMenuPinned) setDesktopMenuOpen(false);
        }}
        className={`fixed inset-y-0 left-0 z-30 hidden border-r border-slate-200/80 bg-white transition-[width] duration-300 ease-in-out lg:flex lg:flex-col ${
          desktopMenuOpen ? "w-64" : "w-16"
        }`}
      >
        <div
          className={`flex h-20 items-center border-b border-slate-200 ${
            desktopMenuOpen ? "justify-start px-5" : "justify-center px-2"
          }`}
        >
          <BrandLogo compact={!desktopMenuOpen} />
        </div>
        <div
          className={`flex h-14 shrink-0 items-center ${
            desktopMenuOpen ? "px-3" : "justify-center px-2"
          }`}
        >
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={
              desktopMenuPinned
                ? "Recolher menu lateral"
                : desktopMenuOpen
                  ? "Manter menu lateral aberto"
                  : "Abrir menu lateral"
            }
            aria-expanded={desktopMenuOpen}
            aria-pressed={desktopMenuPinned}
            aria-controls="desktop-primary-navigation"
            onMouseEnter={() => setDesktopMenuOpen(true)}
            onFocus={() => setDesktopMenuOpen(true)}
            onClick={toggleDesktopMenu}
            className="h-10 w-10 shrink-0 rounded-xl bg-primary text-white transition-colors hover:bg-primary-strong hover:text-white"
          >
            <Menu className="h-5 w-5" />
          </Button>
        </div>
        <div className="px-2 py-4">
          {desktopMenuOpen && (
            <p className="mb-3 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-600">
              Menu principal
            </p>
          )}
          <nav className="space-y-1">
            {nav.map(item => (
              <button
                key={item.id}
                type="button"
                title={!desktopMenuOpen ? item.label : undefined}
                aria-label={item.label}
                onClick={() => {
                  setActive(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`flex w-full items-center rounded-xl py-3 text-sm transition-all ${
                  active === item.id
                    ? "bg-primary font-semibold text-white shadow-sm hover:bg-primary-strong"
                    : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                } ${desktopMenuOpen ? "gap-3 px-3" : "justify-center px-2"}`}
              >
                <item.icon className="h-[18px] w-[18px]" />
                <span
                  aria-hidden={!desktopMenuOpen}
                  className={`overflow-hidden whitespace-nowrap transition-all duration-200 ${
                    desktopMenuOpen
                      ? "max-w-48 translate-x-0 opacity-100"
                      : "max-w-0 -translate-x-2 opacity-0"
                  }`}
                >
                  {item.label}
                </span>
              </button>
            ))}
          </nav>
        </div>
        <div
          className={`mt-auto border-t border-slate-200 ${
            desktopMenuOpen ? "p-4" : "p-2"
          }`}
        >
          <div
            title={!desktopMenuOpen ? userName : undefined}
            className={`mb-3 flex items-center rounded-xl bg-slate-50 ${
              desktopMenuOpen ? "gap-3 p-3" : "justify-center p-2"
            }`}
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-primary to-primary-strong text-xs font-bold text-white">
              {initials}
            </div>
            {desktopMenuOpen && (
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{userName}</p>
                <p className="text-xs text-slate-600">{roleLabels[role]}</p>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onChangeUnit}
            title={!desktopMenuOpen ? "Trocar unidade" : undefined}
            aria-label="Trocar unidade"
            className={`mb-2 flex w-full items-center rounded-lg py-2 text-sm text-primary hover:bg-primary hover:text-white ${
              desktopMenuOpen ? "gap-3 px-3" : "justify-center px-2"
            }`}
          >
            <Building2 className="h-4 w-4" />
            {desktopMenuOpen && "Trocar unidade"}
          </button>
          <button
            type="button"
            onClick={onExit}
            title={!desktopMenuOpen ? "Sair da conta" : undefined}
            aria-label="Sair da conta"
            className={`flex w-full items-center rounded-lg py-2 text-sm text-slate-600 hover:bg-red-50 hover:text-red-700 ${
              desktopMenuOpen ? "gap-3 px-3" : "justify-center px-2"
            }`}
          >
            <LogOut className="h-4 w-4" />
            {desktopMenuOpen && "Sair da conta"}
          </button>
        </div>
      </aside>
      <div
        className={`transition-[padding] duration-200 ${desktopMenuPinned ? "lg:pl-64" : "lg:pl-16"}`}
      >
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200/80 bg-white/90 px-4 backdrop-blur-md sm:h-20 sm:px-8">
          <div className="flex items-center gap-3 lg:hidden">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={mobileMenuOpen ? "Fechar menu" : "Abrir menu"}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-primary-navigation"
              onClick={() => setMobileMenuOpen(open => !open)}
              className="rounded-xl bg-primary text-white hover:bg-primary-strong"
            >
              {mobileMenuOpen ? (
                <X className="h-5 w-5" />
              ) : (
                <Menu className="h-5 w-5" />
              )}
            </Button>
            <BrandLogo compact />
          </div>
          <div className="ml-auto flex items-center">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="Abrir opções da conta"
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-primary text-sm font-bold text-white shadow-sm transition hover:bg-primary-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
                >
                  {initials}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="truncate">
                  {userName}
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => setActive("profile")}>
                  <UserRound className="h-4 w-4" />
                  Perfil da conta
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setActive("edit-profile")}>
                  <FileText className="h-4 w-4" />
                  Editar perfil
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setActive("my-data")}>
                  <ShieldCheck className="h-4 w-4" />
                  Meus dados
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={onChangeUnit}>
                  <Building2 className="h-4 w-4" />
                  Trocar unidade
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={onExit}
                  className="text-red-700 focus:text-red-700"
                >
                  <LogOut className="h-4 w-4 text-red-700" />
                  Sair da conta
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
        {mobileMenuOpen && (
          <nav
            id="mobile-primary-navigation"
            aria-label="Navegação principal"
            className="border-b border-slate-200 bg-white p-3 shadow-lg lg:hidden"
          >
            <div className="grid gap-1">
              {nav.map(item => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActive(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`flex min-h-11 items-center gap-3 rounded-xl px-3 text-left text-sm ${
                    active === item.id
                      ? "bg-primary font-semibold text-white shadow-sm"
                      : "text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  <item.icon className="h-[18px] w-[18px]" />
                  {item.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onExit();
                }}
                className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-left text-sm text-slate-600 hover:bg-red-50 hover:text-red-700"
              >
                <LogOut className="h-[18px] w-[18px]" />
                Sair da conta
              </button>
            </div>
          </nav>
        )}
        <main className="mx-auto max-w-[1440px] p-4 sm:p-8">{children}</main>
      </div>
    </div>
  );
}

function WorkspacePanel({
  role,
  active,
  selectedUnit,
  isAdmin,
  canManageBooking,
  go,
}: {
  role: Role;
  active: string;
  selectedUnit: HealthcareUnit | null;
  isAdmin: boolean;
  canManageBooking: boolean;
  go: (section: string) => void;
}) {
  const staffRole = role === "doctor" ? "doctor" : "operator";
  const clinicId = selectedUnit?.id;
  if (active === "agenda") {
    return <StaffAgenda role={staffRole} clinicId={clinicId} />;
  }
  if (active === "patients" && role === "doctor") {
    return <DoctorPatients />;
  }
  if (active === "reports") {
    return <AppointmentReports role={staffRole} clinicId={clinicId} />;
  }
  if (active === "schedule" && role === "operator") {
    return (
      <StaffBooking clinicId={clinicId} onViewAgenda={() => go("agenda")} />
    );
  }
  if (active === "team" && canManageBooking) {
    return (
      <ClinicTeamManager
        clinicId={clinicId}
        clinicName={selectedUnit?.name}
        isGlobalAdmin={isAdmin}
      />
    );
  }
  return (
    <Card className="border-0 shadow-sm">
      <CardContent className="p-6 text-sm text-slate-600">
        Esta seção não está disponível para o seu perfil.
      </CardContent>
    </Card>
  );
}

function AppContent({
  role,
  userName,
  onExit,
  onChangeUnit,
  selectedUnit,
  isAdmin,
  canManageBooking,
  demoMode = false,
}: {
  role: Role;
  userName: string;
  onExit: () => void;
  onChangeUnit: () => void;
  selectedUnit: HealthcareUnit | null;
  isAdmin: boolean;
  canManageBooking: boolean;
  demoMode?: boolean;
}) {
  const [entryRequest] = useState(() => {
    if (typeof window === "undefined") return null;
    const requestedSection = sessionStorage.getItem("ggl-saude-entry-section");
    const requestedKind = sessionStorage.getItem("ggl-saude-booking-kind");
    const requestedProfessional = sessionStorage.getItem(
      "ggl-saude-booking-professional"
    );
    const requestedClinic = sessionStorage.getItem("ggl-saude-booking-clinic");
    sessionStorage.removeItem("ggl-saude-entry-section");
    sessionStorage.removeItem("ggl-saude-booking-kind");
    sessionStorage.removeItem("ggl-saude-booking-professional");
    sessionStorage.removeItem("ggl-saude-booking-clinic");
    return {
      section:
        requestedSection === "history"
          ? "history"
          : requestedSection === "schedule"
            ? "schedule"
            : null,
      kind:
        requestedKind === "exam"
          ? ("exam" as const)
          : ("consultation" as const),
      professionalId: requestedProfessional ?? undefined,
      clinicId: requestedClinic ?? undefined,
    };
  });
  const [active, setActive] = useState(entryRequest?.section ?? "overview");
  const [returnToBooking, setReturnToBooking] = useState(false);
  const content = useMemo(() => active, [active]);
  const scheduleView =
    role === "patient" ? (
      <div className={content === "schedule" ? "" : "hidden"}>
        <AppointmentBooking
          onDone={() => setActive("overview")}
          onViewAppointments={() => setActive("history")}
          onManagePatientProfiles={() => {
            setReturnToBooking(true);
            setActive("dependents");
          }}
          initialKind={entryRequest?.kind}
          initialProfessionalId={entryRequest?.professionalId}
          initialClinicId={entryRequest?.clinicId ?? selectedUnit?.id}
        />
      </div>
    ) : null;
  const profileSections: ProfileSection[] = [
    "profile",
    "edit-profile",
    "my-data",
  ];
  const profileSection = profileSections.includes(content as ProfileSection)
    ? (content as ProfileSection)
    : null;
  const view = demoMode ? (
    <React.Suspense
      fallback={
        <p className="text-sm text-slate-600" role="status">
          Carregando demonstração…
        </p>
      }
    >
      <DemoContent role={role} active={content} go={setActive} />
    </React.Suspense>
  ) : profileSection ? (
    <ProfilePage section={profileSection} />
  ) : content === "overview" ? (
    <OverviewDashboard
      role={role}
      userName={userName}
      isGlobalAdmin={isAdmin}
      selectedUnitId={selectedUnit?.id}
      selectedUnitName={selectedUnit?.name}
      go={setActive}
    />
  ) : content === "history" ? (
    <PatientAppointments />
  ) : content === "schedule" && role === "patient" ? null : content ===
      "dependents" && role === "patient" ? (
    <div className="space-y-5">
      {returnToBooking && (
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setReturnToBooking(false);
            setActive("schedule");
          }}
        >
          <ChevronLeft className="mr-2 h-4 w-4" />
          Voltar ao agendamento
        </Button>
      )}
      <PatientProfilesManager />
    </div>
  ) : content === "adult-authorizations" && isAdmin ? (
    <AdultAuthorizationReview />
  ) : content === "booking-settings" && canManageBooking && selectedUnit ? (
    <ClinicBookingSettings clinicId={selectedUnit.id} />
  ) : content === "requests" && (role === "operator" || isAdmin) ? (
    <AppointmentChangeRequests />
  ) : (
    <WorkspacePanel
      role={role}
      active={content}
      selectedUnit={selectedUnit}
      isAdmin={isAdmin}
      canManageBooking={canManageBooking}
      go={setActive}
    />
  );

  return (
    <Shell
      role={role}
      userName={userName}
      onExit={onExit}
      onChangeUnit={onChangeUnit}
      isAdmin={isAdmin}
      canManageBooking={canManageBooking}
      active={active}
      setActive={setActive}
    >
      {demoMode ? (
        <p
          className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
          role="status"
        >
          Demonstração: dados de exemplo. Nenhuma alteração será salva.
        </p>
      ) : (
        scheduleView
      )}
      {profileSection && (
        <ProfileNavigation
          active={profileSection}
          onSelect={section => setActive(section)}
        />
      )}
      {view}
    </Shell>
  );
}

function AccountConsentGate({
  pending,
  error,
  onAccept,
}: {
  pending: boolean;
  error?: string;
  onAccept: () => void;
}) {
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const termsUrl = import.meta.env.VITE_TERMS_URL?.trim();
  const privacyUrl = import.meta.env.VITE_PRIVACY_URL?.trim();

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-5">
      <Card className="w-full max-w-xl border-0 shadow-sm">
        <CardHeader>
          <CardTitle>Revise os consentimentos da sua conta</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <p className="text-sm leading-6 text-slate-600">
            Para continuar, confirme que teve acesso aos documentos legais
            vigentes da clínica. O consentimento será registrado para esta
            versão: {CURRENT_CONSENT_VERSION}.
          </p>
          {(!termsUrl || !privacyUrl) && (
            <p
              className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800"
              role="status"
            >
              Configure VITE_TERMS_URL e VITE_PRIVACY_URL com os documentos
              aprovados pela clínica antes de usar este fluxo em produção.
            </p>
          )}
          <div className="space-y-3">
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={termsAccepted}
                onChange={event => setTermsAccepted(event.target.checked)}
                className="mt-1 accent-primary"
              />
              <span>
                Li e aceito{" "}
                {termsUrl ? (
                  <a
                    href={termsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-primary underline"
                  >
                    os Termos de Uso
                  </a>
                ) : (
                  <strong>os Termos de Uso</strong>
                )}
                .
              </span>
            </label>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={privacyAccepted}
                onChange={event => setPrivacyAccepted(event.target.checked)}
                className="mt-1 accent-primary"
              />
              <span>
                Li e aceito{" "}
                {privacyUrl ? (
                  <a
                    href={privacyUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-primary underline"
                  >
                    a Política de Privacidade
                  </a>
                ) : (
                  <strong>a Política de Privacidade</strong>
                )}
                .
              </span>
            </label>
          </div>
          {error && (
            <p className="text-sm text-red-700" role="alert">
              {error}
            </p>
          )}
          <Button
            type="button"
            disabled={pending || !termsAccepted || !privacyAccepted}
            onClick={onAccept}
            className="w-full bg-primary hover:bg-primary-strong"
          >
            {pending && <LoaderCircle className="mr-2 h-4 w-4 animate-spin" />}
            Confirmar consentimentos
          </Button>
        </CardContent>
      </Card>
    </main>
  );
}

export default function Home() {
  const [location, navigate] = useLocation();
  const routePath = location.split("?")[0];
  const { user, logout, loading, error, hasSession, refresh } = useAuth();
  const [demoRole, setDemoRole] = useState<Role | null>(null);
  const utils = trpc.useUtils();
  const accountConsent = trpc.accountConsent.current.useQuery(undefined, {
    enabled: Boolean(user),
    retry: false,
  });
  const acceptAccountConsent = trpc.accountConsent.accept.useMutation({
    onSuccess: async () => {
      await utils.accountConsent.current.invalidate();
    },
  });
  const forceLogin =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).has("loggedOut");
  const recoveringPassword =
    typeof window !== "undefined" &&
    window.location.hash.includes("type=recovery");
  const [showHub, setShowHub] = useState(
    () => !localStorage.getItem("GGL saude-unit")
  );
  const [selectedUnit, setSelectedUnit] = useState<HealthcareUnit | null>(null);
  const [selectedUnitLoaded, setSelectedUnitLoaded] = useState(
    () => !localStorage.getItem("GGL saude-unit")
  );
  useEffect(() => {
    const unitId = localStorage.getItem("GGL saude-unit");
    if (!unitId) return;
    let active = true;
    void (async () => {
      try {
        const [catalog, professionalsResult] = await Promise.all([
          listClinicCatalog(),
          supabase
            .from("professionals")
            .select("clinic_id, specialty")
            .eq("clinic_id", unitId)
            .eq("active", true),
        ]);
        if (!active) return;
        if (professionalsResult.error) throw professionalsResult.error;
        const clinic = catalog.clinics.find(item => item.id === unitId);
        if (!clinic) {
          localStorage.removeItem("GGL saude-unit");
          setShowHub(true);
          return;
        }
        setSelectedUnit({
          ...clinic,
          specialties: Array.from(
            new Set(
              (professionalsResult.data ?? []).map(item => item.specialty)
            )
          ),
        });
      } catch (error) {
        if (!active) return;
        console.error("[Home] Could not restore selected clinic:", error);
        localStorage.removeItem("GGL saude-unit");
        setShowHub(true);
      } finally {
        if (active) setSelectedUnitLoaded(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);
  const role: Role | null = user
    ? user.role === "doctor" || user.role === "health_professional"
      ? "doctor"
      : user.role === "receptionist" ||
          user.role === "clinic_admin" ||
          user.role === "global_admin"
        ? "operator"
        : "patient"
    : null;

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-slate-600">
        Verificando sua sessão…
      </div>
    );
  }

  if (!isSupabaseConfigured && demoRole) {
    const demoNames: Record<Role, string> = {
      patient: "Paciente demonstração",
      doctor: "Médico demonstração",
      operator: "Operador demonstração",
    };
    return (
      <AppContent
        role={demoRole}
        userName={demoNames[demoRole]}
        selectedUnit={null}
        isAdmin={false}
        canManageBooking={false}
        demoMode
        onChangeUnit={() => toast.info("A seleção de unidade estará disponível com a configuração do Supabase.")}
        onExit={() => setDemoRole(null)}
      />
    );
  }

  if (hasSession && error) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background p-5">
        <Card className="w-full max-w-xl border-0 shadow-sm">
          <CardHeader>
            <CardTitle>Não foi possível carregar seu perfil</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm leading-6 text-slate-600">
              Sua sessão Supabase está ativa, mas o perfil do aplicativo não
              respondeu. Verifique se as migrações do banco foram aplicadas e
              tente novamente.
            </p>
            <details className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
              <summary className="cursor-pointer font-semibold">
                Detalhes técnicos
              </summary>
              <pre className="mt-2 whitespace-pre-wrap break-words">
                {error.message}
              </pre>
            </details>
            <div className="flex flex-wrap gap-3">
              <Button
                type="button"
                onClick={() => void refresh()}
                className="bg-primary hover:bg-primary-strong"
              >
                Tentar novamente
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={async () => {
                  try {
                    await logout();
                    navigate("/");
                  } catch (logoutError) {
                    console.error(
                      "[Auth] Failed to sign out after profile error:",
                      logoutError
                    );
                    toast.error(
                      "Não foi possível sair da conta. Tente novamente."
                    );
                  }
                }}
              >
                Sair da conta
              </Button>
            </div>
          </CardContent>
        </Card>
      </main>
    );
  }

  if (forceLogin || recoveringPassword || !user || !role) {
    if (
      (!user || !role) &&
      routePath === "/" &&
      !forceLogin &&
      !recoveringPassword
    ) {
      return (
        <PublicLanding
          onLogin={() => navigate("/entrar")}
          onRegister={() => navigate("/cadastro")}
          onAppointments={() => {
            sessionStorage.setItem("ggl-saude-entry-section", "history");
            navigate("/entrar");
          }}
          onBook={(kind, professionalId, clinicId) => {
            sessionStorage.setItem("ggl-saude-entry-section", "schedule");
            sessionStorage.setItem("ggl-saude-booking-kind", kind);
            if (professionalId) {
              sessionStorage.setItem(
                "ggl-saude-booking-professional",
                professionalId
              );
            } else {
              sessionStorage.removeItem("ggl-saude-booking-professional");
            }
            if (clinicId) {
              sessionStorage.setItem("ggl-saude-booking-clinic", clinicId);
            } else {
              sessionStorage.removeItem("ggl-saude-booking-clinic");
            }
            navigate("/cadastro");
          }}
        />
      );
    }

    return (
      <SupabaseLogin
        key={routePath}
        initialMode={routePath === "/cadastro" ? "sign_up" : "sign_in"}
        onBackToHome={() => navigate("/")}
        onEnterDemo={setDemoRole}
      />
    );
  }
  if (accountConsent.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-slate-600">
        Verificando suas autorizações…
      </div>
    );
  }
  if (accountConsent.isError) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background p-5">
        <Card className="w-full max-w-xl border-0 shadow-sm">
          <CardHeader>
            <CardTitle>
              Não foi possível verificar seus consentimentos
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm leading-6 text-slate-600">
              A verificação de consentimento não respondeu. Confirme se a
              migração de dependentes e consentimentos foi aplicada.
            </p>
            <Button
              type="button"
              onClick={() => void accountConsent.refetch()}
              className="bg-primary hover:bg-primary-strong"
            >
              Tentar novamente
            </Button>
          </CardContent>
        </Card>
      </main>
    );
  }
  if (!accountConsent.data) {
    return (
      <AccountConsentGate
        pending={acceptAccountConsent.isPending}
        error={acceptAccountConsent.error?.message}
        onAccept={() => acceptAccountConsent.mutate()}
      />
    );
  }
  if (!selectedUnitLoaded) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-slate-600">
        Carregando a clínica selecionada…
      </div>
    );
  }
  if (showHub)
    return (
      <ClinicHub
        userName={user?.name ?? "João"}
        onSelect={unit => {
          localStorage.setItem("GGL saude-unit", unit.id);
          setSelectedUnit(unit);
          setShowHub(false);
          navigate(`/dashboard/${role}`);
        }}
        onBackToLogin={async () => {
          try {
            await logout();
            setSelectedUnit(null);
            setShowHub(false);
            localStorage.removeItem("GGL saude-unit");
            navigate(clearAuthState(localStorage));
          } catch (error) {
            console.error(
              "[Auth] Failed to sign out from clinic selection:",
              error
            );
            toast.error("Não foi possível sair da conta. Tente novamente.");
          }
        }}
      />
    );
  return (
    <AppContent
      role={role}
      userName={user.name?.trim() || "Usuário"}
      selectedUnit={selectedUnit}
      isAdmin={user.role === "global_admin"}
      canManageBooking={
        user.role === "clinic_admin" || user.role === "global_admin"
      }
      onChangeUnit={() => {
        setShowHub(true);
        navigate("/");
      }}
      onExit={async () => {
        await logout();
        setSelectedUnit(null);
        localStorage.removeItem("GGL saude-unit");
        navigate(clearAuthState(localStorage));
      }}
    />
  );
}
