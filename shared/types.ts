export type AppRole =
  | "patient"
  | "doctor"
  | "health_professional"
  | "receptionist"
  | "clinic_admin"
  | "global_admin";

export type PatientSex = "female" | "male" | "intersex" | "unspecified";

export type User = {
  id: string;
  name: string | null;
  email: string | null;
  role: AppRole;
  clinicId: string | null;
  createdAt: Date;
  updatedAt: Date;
  lastSignedIn: Date;
};

export * from "./_core/errors";
