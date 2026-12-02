export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

type Table<Row, Insert, Update> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

export type Database = {
  public: {
    Tables: {
      clinics: Table<
        {
          id: string;
          name: string;
          city: string | null;
          address: string | null;
          phone: string | null;
          logo_url: string | null;
          operating_info: string | null;
          timezone: string;
          created_at: string;
        },
        {
          id?: string;
          name: string;
          city?: string | null;
          address?: string | null;
          phone?: string | null;
          logo_url?: string | null;
          operating_info?: string | null;
          timezone?: string;
          created_at?: string;
        },
        {
          id?: string;
          name?: string;
          city?: string | null;
          address?: string | null;
          phone?: string | null;
          logo_url?: string | null;
          operating_info?: string | null;
          timezone?: string;
          created_at?: string;
        }
      >;
      medical_specialties: Table<
        {
          id: string;
          name: string;
          active: boolean;
          created_at: string;
        },
        {
          id?: string;
          name: string;
          active?: boolean;
          created_at?: string;
        },
        {
          id?: string;
          name?: string;
          active?: boolean;
          created_at?: string;
        }
      >;
      profiles: Table<
        {
          id: string;
          name: string | null;
          email: string | null;
          role:
            | "patient"
            | "doctor"
            | "health_professional"
            | "receptionist"
            | "clinic_admin"
            | "global_admin";
          clinic_id: string | null;
          created_at: string;
          updated_at: string;
          last_signed_in_at: string;
        },
        {
          id: string;
          name?: string | null;
          email?: string | null;
          role?:
            | "patient"
            | "doctor"
            | "health_professional"
            | "receptionist"
            | "clinic_admin"
            | "global_admin";
          clinic_id?: string | null;
          created_at?: string;
          updated_at?: string;
          last_signed_in_at?: string;
        },
        {
          id?: string;
          name?: string | null;
          email?: string | null;
          role?:
            | "patient"
            | "doctor"
            | "health_professional"
            | "receptionist"
            | "clinic_admin"
            | "global_admin";
          clinic_id?: string | null;
          created_at?: string;
          updated_at?: string;
          last_signed_in_at?: string;
        }
      >;
      patient_profiles: Table<
        {
          id: string;
          owner_user_id: string;
          is_self: boolean;
          full_name: string;
          cpf: string | null;
          birth_date: string | null;
          phone: string | null;
          sex: "female" | "male" | "intersex" | "unspecified" | null;
          relationship: string;
          consent_email: string | null;
          legal_guardian_confirmed: boolean;
          authorization_status:
            | "self"
            | "guardian_attested"
            | "pending"
            | "verified"
            | "revoked";
          verified_by: string | null;
          verified_at: string | null;
          postal_code: string | null;
          street: string | null;
          street_number: string | null;
          complement: string | null;
          district: string | null;
          city: string | null;
          state: string | null;
          active: boolean;
          created_at: string;
          updated_at: string;
        },
        {
          id?: string;
          owner_user_id: string;
          is_self?: boolean;
          full_name: string;
          cpf?: string | null;
          birth_date?: string | null;
          phone?: string | null;
          sex?: "female" | "male" | "intersex" | "unspecified" | null;
          relationship?: string;
          consent_email?: string | null;
          legal_guardian_confirmed?: boolean;
          authorization_status?:
            | "self"
            | "guardian_attested"
            | "pending"
            | "verified"
            | "revoked";
          verified_by?: string | null;
          verified_at?: string | null;
          postal_code?: string | null;
          street?: string | null;
          street_number?: string | null;
          complement?: string | null;
          district?: string | null;
          city?: string | null;
          state?: string | null;
          active?: boolean;
          created_at?: string;
          updated_at?: string;
        },
        {
          id?: string;
          owner_user_id?: string;
          is_self?: boolean;
          full_name?: string;
          cpf?: string | null;
          birth_date?: string | null;
          phone?: string | null;
          sex?: "female" | "male" | "intersex" | "unspecified" | null;
          relationship?: string;
          consent_email?: string | null;
          legal_guardian_confirmed?: boolean;
          authorization_status?:
            | "self"
            | "guardian_attested"
            | "pending"
            | "verified"
            | "revoked";
          verified_by?: string | null;
          verified_at?: string | null;
          postal_code?: string | null;
          street?: string | null;
          street_number?: string | null;
          complement?: string | null;
          district?: string | null;
          city?: string | null;
          state?: string | null;
          active?: boolean;
          created_at?: string;
          updated_at?: string;
        }
      >;
      account_consents: Table<
        {
          user_id: string;
          terms_version: string;
          privacy_version: string;
          terms_accepted_at: string;
          privacy_accepted_at: string;
          created_at: string;
        },
        {
          user_id: string;
          terms_version: string;
          privacy_version: string;
          terms_accepted_at: string;
          privacy_accepted_at: string;
          created_at?: string;
        },
        {
          user_id?: string;
          terms_version?: string;
          privacy_version?: string;
          terms_accepted_at?: string;
          privacy_accepted_at?: string;
          created_at?: string;
        }
      >;
      professionals: Table<
        {
          id: string;
          user_id: string;
          clinic_id: string;
          display_name: string;
          specialty: string;
          crm: string;
          rating: number;
          consultation_price: number;
          photo_url: string | null;
          bio: string | null;
          is_demo: boolean;
          active: boolean;
          created_at: string;
        },
        {
          id?: string;
          user_id: string;
          clinic_id: string;
          display_name: string;
          specialty: string;
          crm: string;
          rating?: number;
          consultation_price: number;
          photo_url?: string | null;
          bio?: string | null;
          is_demo?: boolean;
          active?: boolean;
          created_at?: string;
        },
        {
          id?: string;
          user_id?: string;
          clinic_id?: string;
          display_name?: string;
          specialty?: string;
          crm?: string;
          rating?: number;
          consultation_price?: number;
          photo_url?: string | null;
          bio?: string | null;
          is_demo?: boolean;
          active?: boolean;
          created_at?: string;
        }
      >;
      appointments: Table<
        {
          id: string;
          patient_id: string;
          patient_profile_id: string | null;
          booked_by: string | null;
          professional_id: string;
          clinic_id: string;
          kind: "consultation" | "exam";
          status:
            | "held"
            | "pending_payment"
            | "confirmed"
            | "cancelled"
            | "completed"
            | "expired";
          starts_at: string;
          ends_at: string;
          modality: "in_person" | "telehealth";
          coverage_type: "private" | "insurance";
          insurance_plan_id: string | null;
          insurance_member_number: string | null;
          hold_expires_at: string | null;
          cancellation_policy: string | null;
          created_at: string;
        },
        {
          id?: string;
          patient_id: string;
          patient_profile_id?: string | null;
          booked_by?: string | null;
          professional_id: string;
          clinic_id: string;
          kind: "consultation" | "exam";
          status?:
            | "held"
            | "pending_payment"
            | "confirmed"
            | "cancelled"
            | "completed"
            | "expired";
          starts_at: string;
          ends_at: string;
          modality?: "in_person" | "telehealth";
          coverage_type?: "private" | "insurance";
          insurance_plan_id?: string | null;
          insurance_member_number?: string | null;
          hold_expires_at?: string | null;
          cancellation_policy?: string | null;
          created_at?: string;
        },
        {
          id?: string;
          patient_id?: string;
          patient_profile_id?: string | null;
          booked_by?: string | null;
          professional_id?: string;
          clinic_id?: string;
          kind?: "consultation" | "exam";
          status?:
            | "held"
            | "pending_payment"
            | "confirmed"
            | "cancelled"
            | "completed"
            | "expired";
          starts_at?: string;
          ends_at?: string;
          modality?: "in_person" | "telehealth";
          coverage_type?: "private" | "insurance";
          insurance_plan_id?: string | null;
          insurance_member_number?: string | null;
          hold_expires_at?: string | null;
          cancellation_policy?: string | null;
          created_at?: string;
        }
      >;
      appointment_history: Table<
        {
          id: string;
          appointment_id: string;
          actor_id: string | null;
          action:
            | "created"
            | "rescheduled"
            | "cancelled"
            | "cancellation_requested"
            | "reschedule_requested"
            | "change_request_approved"
            | "change_request_rejected"
            | "submitted"
            | "confirmed"
            | "completed"
            | "expired";
          previous_status: string | null;
          new_status: string | null;
          previous_starts_at: string | null;
          new_starts_at: string | null;
          reason: string | null;
          created_at: string;
        },
        {
          id?: string;
          appointment_id: string;
          actor_id?: string | null;
          action:
            | "created"
            | "rescheduled"
            | "cancelled"
            | "cancellation_requested"
            | "reschedule_requested"
            | "change_request_approved"
            | "change_request_rejected"
            | "submitted"
            | "confirmed"
            | "completed"
            | "expired";
          previous_status?: string | null;
          new_status?: string | null;
          previous_starts_at?: string | null;
          new_starts_at?: string | null;
          reason?: string | null;
          created_at?: string;
        },
        {
          id?: string;
          appointment_id?: string;
          actor_id?: string | null;
          action?:
            | "created"
            | "rescheduled"
            | "cancelled"
            | "cancellation_requested"
            | "reschedule_requested"
            | "change_request_approved"
            | "change_request_rejected"
            | "submitted"
            | "confirmed"
            | "completed"
            | "expired";
          previous_status?: string | null;
          new_status?: string | null;
          previous_starts_at?: string | null;
          new_starts_at?: string | null;
          reason?: string | null;
          created_at?: string;
        }
      >;
      appointment_change_requests: Table<
        {
          id: string;
          appointment_id: string;
          requested_by: string;
          kind: "cancellation" | "reschedule";
          status: "pending" | "approved" | "rejected";
          reason: string;
          requested_starts_at: string | null;
          requested_ends_at: string | null;
          reviewed_by: string | null;
          reviewed_at: string | null;
          resolution_note: string | null;
          created_at: string;
        },
        {
          id?: string;
          appointment_id: string;
          requested_by: string;
          kind: "cancellation" | "reschedule";
          status?: "pending" | "approved" | "rejected";
          reason: string;
          requested_starts_at?: string | null;
          requested_ends_at?: string | null;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          resolution_note?: string | null;
          created_at?: string;
        },
        {
          id?: string;
          appointment_id?: string;
          requested_by?: string;
          kind?: "cancellation" | "reschedule";
          status?: "pending" | "approved" | "rejected";
          reason?: string;
          requested_starts_at?: string | null;
          requested_ends_at?: string | null;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          resolution_note?: string | null;
          created_at?: string;
        }
      >;
      payments: Table<
        {
          id: string;
          appointment_id: string;
          method: "pix" | "credit_card" | "on_site" | "insurance";
          status: "pending" | "confirmed" | "failed" | "refunded" | "cancelled";
          amount: number;
          gateway_reference: string | null;
          confirmed_at: string | null;
          created_at: string;
        },
        {
          id?: string;
          appointment_id: string;
          method: "pix" | "credit_card" | "on_site" | "insurance";
          status?: "pending" | "confirmed" | "failed" | "refunded" | "cancelled";
          amount: number;
          gateway_reference?: string | null;
          confirmed_at?: string | null;
          created_at?: string;
        },
        {
          id?: string;
          appointment_id?: string;
          method?: "pix" | "credit_card" | "on_site" | "insurance";
          status?: "pending" | "confirmed" | "failed" | "refunded" | "cancelled";
          amount?: number;
          gateway_reference?: string | null;
          confirmed_at?: string | null;
          created_at?: string;
        }
      >;
      clinical_documents: Table<
        {
          id: string;
          patient_id: string;
          patient_profile_id: string | null;
          professional_id: string;
          appointment_id: string | null;
          type: "record" | "report" | "prescription" | "exam_request";
          title: string;
          content: string;
          created_at: string;
        },
        {
          id?: string;
          patient_id: string;
          patient_profile_id?: string | null;
          professional_id: string;
          appointment_id?: string | null;
          type: "record" | "report" | "prescription" | "exam_request";
          title: string;
          content: string;
          created_at?: string;
        },
        {
          id?: string;
          patient_id?: string;
          patient_profile_id?: string | null;
          professional_id?: string;
          appointment_id?: string | null;
          type?: "record" | "report" | "prescription" | "exam_request";
          title?: string;
          content?: string;
          created_at?: string;
        }
      >;
      notifications: Table<
        {
          id: string;
          user_id: string;
          appointment_id: string | null;
          channel: "email" | "whatsapp";
          event:
            | "confirmation"
            | "cancellation"
            | "reminder_24h"
            | "reminder_1h"
            | "access_link";
          status: "queued" | "sent" | "failed";
          scheduled_for: string;
          sent_at: string | null;
          provider_reference: string | null;
          created_at: string;
        },
        {
          id?: string;
          user_id: string;
          appointment_id?: string | null;
          channel: "email" | "whatsapp";
          event:
            | "confirmation"
            | "cancellation"
            | "reminder_24h"
            | "reminder_1h"
            | "access_link";
          status?: "queued" | "sent" | "failed";
          scheduled_for: string;
          sent_at?: string | null;
          provider_reference?: string | null;
          created_at?: string;
        },
        {
          id?: string;
          user_id?: string;
          appointment_id?: string | null;
          channel?: "email" | "whatsapp";
          event?:
            | "confirmation"
            | "cancellation"
            | "reminder_24h"
            | "reminder_1h"
            | "access_link";
          status?: "queued" | "sent" | "failed";
          scheduled_for?: string;
          sent_at?: string | null;
          provider_reference?: string | null;
          created_at?: string;
        }
      >;
      professional_modalities: Table<
        {
          id: string;
          professional_id: string;
          clinic_id: string;
          modality: "in_person" | "telehealth";
          active: boolean;
          created_at: string;
        },
        {
          id?: string;
          professional_id: string;
          clinic_id: string;
          modality: "in_person" | "telehealth";
          active?: boolean;
          created_at?: string;
        },
        {
          id?: string;
          professional_id?: string;
          clinic_id?: string;
          modality?: "in_person" | "telehealth";
          active?: boolean;
          created_at?: string;
        }
      >;
      clinic_insurance_plans: Table<
        {
          id: string;
          clinic_id: string;
          professional_id: string | null;
          insurer_name: string;
          plan_name: string;
          requires_member_number: boolean;
          active: boolean;
          created_at: string;
        },
        {
          id?: string;
          clinic_id: string;
          professional_id?: string | null;
          insurer_name: string;
          plan_name: string;
          requires_member_number?: boolean;
          active?: boolean;
          created_at?: string;
        },
        {
          id?: string;
          clinic_id?: string;
          professional_id?: string | null;
          insurer_name?: string;
          plan_name?: string;
          requires_member_number?: boolean;
          active?: boolean;
          created_at?: string;
        }
      >;
      professional_schedules: Table<
        {
          id: string;
          professional_id: string;
          clinic_id: string;
          weekday: number;
          starts_at: string;
          ends_at: string;
          slot_duration_minutes: number;
          effective_from: string;
          effective_until: string | null;
          active: boolean;
          modality: "in_person" | "telehealth";
          created_at: string;
        },
        {
          id?: string;
          professional_id: string;
          clinic_id: string;
          weekday: number;
          starts_at: string;
          ends_at: string;
          slot_duration_minutes: number;
          effective_from?: string;
          effective_until?: string | null;
          active?: boolean;
          modality?: "in_person" | "telehealth";
          created_at?: string;
        },
        {
          id?: string;
          professional_id?: string;
          clinic_id?: string;
          weekday?: number;
          starts_at?: string;
          ends_at?: string;
          slot_duration_minutes?: number;
          effective_from?: string;
          effective_until?: string | null;
          active?: boolean;
          modality?: "in_person" | "telehealth";
          created_at?: string;
        }
      >;
      professional_schedule_exceptions: Table<
        {
          id: string;
          professional_id: string;
          clinic_id: string;
          starts_at: string;
          ends_at: string;
          reason: string | null;
          created_at: string;
        },
        {
          id?: string;
          professional_id: string;
          clinic_id: string;
          starts_at: string;
          ends_at: string;
          reason?: string | null;
          created_at?: string;
        },
        {
          id?: string;
          professional_id?: string;
          clinic_id?: string;
          starts_at?: string;
          ends_at?: string;
          reason?: string | null;
          created_at?: string;
        }
      >;
    };
    Views: Record<string, never>;
    Functions: {
      create_held_appointment: {
        Args: {
          p_professional_id: string;
          p_clinic_id: string;
          p_kind: "consultation" | "exam";
          p_starts_at: string;
          p_ends_at: string;
          p_patient_profile_id: string;
          p_modality: "in_person" | "telehealth";
          p_coverage_type: "private" | "insurance";
          p_insurance_plan_id: string | null;
          p_insurance_member_number: string | null;
        };
        Returns: string;
      };
      verify_adult_dependent: {
        Args: { p_patient_profile_id: string };
        Returns: undefined;
      };
      list_pending_adult_dependents: {
        Args: Record<string, never>;
        Returns: Array<{
          patient_profile_id: string;
          patient_name: string;
          patient_birth_date: string;
          consent_email: string;
          relationship: string;
          account_owner_name: string;
          account_owner_email: string | null;
          requested_at: string;
        }>;
      };
      has_current_account_consent: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      record_current_account_consent: {
        Args: Record<string, never>;
        Returns: undefined;
      };
      reschedule_held_appointment: {
        Args: {
          p_appointment_id: string;
          p_kind: "consultation" | "exam";
          p_starts_at: string;
          p_ends_at: string;
        };
        Returns: string;
      };
      get_professional_availability: {
        Args: {
          p_professional_id: string;
          p_from: string;
          p_to: string;
          p_modality: "in_person" | "telehealth";
        };
        Returns: Array<{
          starts_at: string;
          ends_at: string;
          local_date: string;
          timezone: string;
        }>;
      };
      request_appointment_change: {
        Args: {
          p_appointment_id: string;
          p_kind: "cancellation" | "reschedule";
          p_reason: string;
          p_starts_at?: string | null;
          p_ends_at?: string | null;
        };
        Returns: Json;
      };
      resolve_appointment_change_request: {
        Args: {
          p_request_id: string;
          p_approve: boolean;
          p_resolution_note?: string | null;
        };
        Returns: undefined;
      };
      get_appointment_patient_summaries: {
        Args: { p_appointment_ids: string[] };
        Returns: {
          appointment_id: string;
          patient_name: string | null;
          patient_birth_date: string | null;
          patient_phone: string | null;
        }[];
      };
      is_global_admin: {
        Args: Record<string, never>;
        Returns: boolean;
      };
      is_clinic_admin: {
        Args: { p_clinic_id: string };
        Returns: boolean;
      };
      is_assigned_professional: {
        Args: { p_professional_id: string };
        Returns: boolean;
      };
      find_patient_profiles_by_cpf: {
        Args: { p_cpf: string };
        Returns: {
          patient_profile_id: string;
          full_name: string;
          birth_date: string | null;
          is_self: boolean;
          bookable: boolean;
        }[];
      };
      create_appointment_by_staff: {
        Args: {
          p_professional_id: string;
          p_starts_at: string;
          p_ends_at: string;
          p_patient_profile_id: string;
          p_modality: "in_person" | "telehealth";
          p_coverage_type: "private" | "insurance";
          p_insurance_plan_id: string | null;
          p_insurance_member_number: string | null;
        };
        Returns: string;
      };
      get_appointment_report: {
        Args: { p_clinic_id: string | null; p_from: string; p_to: string };
        Returns: Json;
      };
      list_clinic_team: {
        Args: { p_clinic_id: string };
        Returns: {
          user_id: string;
          name: string | null;
          email: string | null;
          role: string;
          professional_id: string | null;
          professional_display_name: string | null;
          professional_specialty: string | null;
          professional_active: boolean | null;
        }[];
      };
      assign_clinic_role: {
        Args: { p_email: string; p_role: string; p_clinic_id: string };
        Returns: string;
      };
      remove_clinic_member: {
        Args: { p_user_id: string; p_clinic_id: string };
        Returns: undefined;
      };
      upsert_clinic_professional: {
        Args: {
          p_user_id: string;
          p_clinic_id: string;
          p_display_name: string;
          p_specialty: string;
          p_crm: string;
          p_consultation_price: number;
          p_bio: string | null;
        };
        Returns: string;
      };
      create_clinic: {
        Args: {
          p_name: string;
          p_city: string | null;
          p_address: string | null;
          p_phone: string | null;
          p_timezone: string;
        };
        Returns: string;
      };
      expire_stale_holds: {
        Args: Record<string, never>;
        Returns: number;
      };
      submit_held_appointment: {
        Args: { p_appointment_id: string };
        Returns: Json;
      };
      confirm_appointment: {
        Args: { p_appointment_id: string };
        Returns: undefined;
      };
      cancel_appointment_by_staff: {
        Args: { p_appointment_id: string; p_reason: string };
        Returns: Json;
      };
      complete_appointment: {
        Args: { p_appointment_id: string; p_payment_received?: boolean };
        Returns: undefined;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
