import type { PublicProfessional } from "@/lib/supabaseTypes";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { ClinicCatalogEntry } from "@/lib/clinicCatalog";
import type { Database } from "@/lib/database.types";
import { ArrowRight, Building2, MapPin } from "lucide-react";

type Professional = PublicProfessional;

const portraitFallbacks = [
  "/images/doctors/doctor-1.jpg",
  "/images/doctors/doctor-2.jpg",
  "/images/doctors/doctor-3.jpg",
];

export function DoctorTeamGrid({
  professionals,
  clinicById,
  onBook,
  onViewProfile,
}: {
  professionals: Professional[];
  clinicById: Map<string, ClinicCatalogEntry>;
  onBook: (professionalId: string, clinicId: string) => void;
  onViewProfile: (professional: Professional) => void;
}) {
  return (
    <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
      {professionals.map((professional, index) => {
        const clinic = clinicById.get(professional.clinic_id);

        return (
          <Card
            key={professional.id}
            className="group overflow-hidden rounded-2xl border-slate-200 bg-white shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-xl"
          >
            <div className="relative h-72 overflow-hidden bg-slate-100">
              <img
                src={professional.photo_url || portraitFallbacks[index % 3]}
                alt={
                  professional.photo_url
                    ? `Foto de ${professional.display_name}`
                    : "Retrato ilustrativo de profissional de saúde"
                }
                title={
                  professional.photo_url
                    ? undefined
                    : "Imagem ilustrativa; não representa este profissional"
                }
                loading="lazy"
                className="h-full w-full object-cover object-top transition-transform duration-500 group-hover:scale-105"
              />
              <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-slate-950/45 to-transparent" />
              <Badge className="absolute left-4 top-4 border-0 bg-white/95 text-primary-strong shadow-sm hover:bg-white">
                {professional.specialty}
              </Badge>
            </div>

            <CardContent className="flex h-full flex-col p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-bold tracking-tight text-slate-900">
                    {professional.display_name}
                  </h3>
                  <p className="mt-1 text-sm text-slate-600">
                    {professional.crm}
                  </p>
                </div>
                {professional.is_demo && (
                  <span className="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-primary-strong">
                    Perfil demonstrativo
                  </span>
                )}
              </div>

              {professional.bio && (
                <p className="mt-4 line-clamp-3 text-sm leading-6 text-slate-600">
                  {professional.bio}
                </p>
              )}

              <div className="mt-4 space-y-2 text-sm text-slate-600">
                <p className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 font-medium text-slate-700">
                  <Building2 className="h-4 w-4 shrink-0 text-primary" />
                  Atendimento: {clinic?.name ?? "Clínica não informada"}
                </p>
                {clinic?.city && (
                  <p className="flex items-center gap-2">
                    <MapPin className="h-4 w-4 shrink-0 text-slate-600" />
                    {clinic.city}
                  </p>
                )}
                <p>
                  Consulta particular: R${" "}
                  {professional.consultation_price.toFixed(2).replace(".", ",")}
                </p>
              </div>

              <div className="mt-auto grid gap-2 pt-5">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onViewProfile(professional)}
                >
                  Ver perfil
                </Button>
                <Button
                  type="button"
                  onClick={() =>
                    onBook(professional.id, professional.clinic_id)
                  }
                  className="bg-primary text-white hover:bg-primary-strong"
                >
                  Agendar consulta
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}

export default DoctorTeamGrid;
