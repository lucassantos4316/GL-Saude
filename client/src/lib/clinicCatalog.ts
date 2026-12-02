import { supabase } from "@/lib/supabase";
import type { Database } from "@/lib/database.types";

type ClinicRow = Database["public"]["Tables"]["clinics"]["Row"];

export type ClinicCatalogEntry = Pick<ClinicRow, "id" | "name" | "city"> &
  Pick<
    ClinicRow,
    "timezone" | "address" | "phone" | "logo_url" | "operating_info"
  >;

function isMissingCatalogColumns(error: { code?: string; message: string }) {
  const mentionsCatalogColumn =
    /address|phone|logo_url|operating_info|timezone/i.test(error.message);
  return (
    error.code === "42703" ||
    (error.code === "PGRST204" && mentionsCatalogColumn)
  );
}

export async function listClinicCatalog(): Promise<{
  clinics: ClinicCatalogEntry[];
  extendedMetadataAvailable: boolean;
}> {
  const { data: baseClinics, error: baseError } = await supabase
    .from("clinics")
    .select("id, name, city")
    .order("name");
  if (baseError) throw baseError;
  if (!baseClinics?.length) {
    return { clinics: [], extendedMetadataAvailable: true };
  }

  const { data: metadata, error: metadataError } = await supabase
    .from("clinics")
    .select("id, timezone, address, phone, logo_url, operating_info")
    .in(
      "id",
      baseClinics.map(clinic => clinic.id)
    );
  if (metadataError && !isMissingCatalogColumns(metadataError)) {
    throw metadataError;
  }

  const metadataById = new Map(
    (metadata ?? []).map(clinic => [clinic.id, clinic])
  );
  return {
    clinics: baseClinics.map(clinic => {
      const details = metadataById.get(clinic.id);
      return {
        ...clinic,
        timezone: details?.timezone ?? "America/Sao_Paulo",
        address: details?.address ?? null,
        phone: details?.phone ?? null,
        logo_url: details?.logo_url ?? null,
        operating_info: details?.operating_info ?? null,
      };
    }),
    extendedMetadataAvailable: !metadataError,
  };
}
