-- Remarcações passam a validar o horário na mesma modalidade do agendamento
-- (presencial/telemedicina). Antes usavam professional_slot_is_configured,
-- que aceitava qualquer agenda ativa, permitindo mover uma consulta presencial
-- para um horário exclusivo de telemedicina (e vice-versa).
-- As assinaturas não mudam, então os grants existentes são preservados.

create or replace function public.reschedule_held_appointment(
  p_appointment_id uuid,
  p_kind text,
  p_starts_at timestamptz,
  p_ends_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_professional_id uuid;
  current_clinic_id uuid;
  current_modality text;
begin
  if auth.uid() is null or public.current_app_role() is distinct from 'patient' then
    raise exception 'Only authenticated patients can reschedule appointments'
      using errcode = '42501';
  end if;

  if p_kind is distinct from 'consultation' then
    raise exception 'Only consultation bookings are currently available'
      using errcode = '22023';
  end if;

  if p_ends_at <= p_starts_at or p_starts_at <= now() then
    raise exception 'Invalid appointment time' using errcode = '22023';
  end if;

  select professional_id, clinic_id, modality
  into current_professional_id, current_clinic_id, current_modality
  from public.appointments
  where id = p_appointment_id
    and patient_id = auth.uid()
    and status = 'held'
    and hold_expires_at > now();

  if current_professional_id is null then
    raise exception 'Appointment not found or no longer editable'
      using errcode = '42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(current_professional_id::text, 0)
  );

  if not public.professional_slot_is_configured_for_modality(
    current_professional_id, current_clinic_id, current_modality,
    p_starts_at, p_ends_at
  ) then
    raise exception 'The selected time is outside the professional schedule'
      using errcode = '22023';
  end if;

  if exists (
    select 1
    from public.appointments a
    where a.id <> p_appointment_id
      and a.professional_id = current_professional_id
      and a.starts_at < p_ends_at
      and a.ends_at > p_starts_at
      and (
        a.status in ('pending_payment', 'confirmed')
        or (a.status = 'held' and a.hold_expires_at > now())
      )
  ) then
    raise exception 'The selected time is no longer available'
      using errcode = '23P01';
  end if;

  update public.appointments
  set kind = p_kind,
      starts_at = p_starts_at,
      ends_at = p_ends_at
  where id = p_appointment_id
    and patient_id = auth.uid()
    and status = 'held'
    and hold_expires_at > now();

  if not found then
    raise exception 'Appointment not found or no longer editable'
      using errcode = '42501';
  end if;

  return p_appointment_id;
end;
$$;

create or replace function public.request_appointment_change(
  p_appointment_id uuid,
  p_kind text,
  p_reason text,
  p_starts_at timestamptz default null,
  p_ends_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  appointment_row public.appointments%rowtype;
  request_id uuid;
begin
  if auth.uid() is null or public.current_app_role() is distinct from 'patient' then
    raise exception 'Only authenticated patients can request appointment changes'
      using errcode = '42501';
  end if;

  if p_kind is null or p_kind not in ('cancellation', 'reschedule')
    or length(btrim(coalesce(p_reason, ''))) not between 2 and 500 then
    raise exception 'Provide a valid change type and reason'
      using errcode = '22023';
  end if;

  select * into appointment_row
  from public.appointments
  where id = p_appointment_id
    and (patient_id = auth.uid() or booked_by = auth.uid())
  for update;

  if not found then
    raise exception 'Appointment not found'
      using errcode = '42501';
  end if;

  if appointment_row.starts_at <= now()
    or appointment_row.status not in ('held', 'confirmed', 'pending_payment') then
    raise exception 'This appointment can no longer be changed'
      using errcode = '22023';
  end if;

  if p_kind = 'reschedule'
    and appointment_row.status = 'held'
    and (
      appointment_row.hold_expires_at is null
      or appointment_row.hold_expires_at <= now()
    ) then
    raise exception 'This temporary reservation has expired'
      using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(appointment_row.professional_id::text, 0)
  );

  if p_kind = 'cancellation' and appointment_row.status = 'held' then
    perform set_config('gl_saude.change_reason', btrim(p_reason), true);
    update public.appointments
    set status = 'cancelled', hold_expires_at = null
    where id = p_appointment_id
      and status = 'held'
      and (patient_id = auth.uid() or booked_by = auth.uid());
    if not found then
      raise exception 'Appointment is no longer available for cancellation'
        using errcode = '22023';
    end if;
    return jsonb_build_object('status', 'cancelled', 'request_id', null);
  end if;

  if p_kind = 'reschedule' then
    if p_starts_at is null or p_ends_at is null
      or p_starts_at <= now() or p_ends_at <= p_starts_at then
      raise exception 'Select a valid future appointment slot'
        using errcode = '22023';
    end if;

    if not public.professional_slot_is_configured_for_modality(
      appointment_row.professional_id,
      appointment_row.clinic_id,
      appointment_row.modality,
      p_starts_at,
      p_ends_at
    ) then
      raise exception 'The selected time is outside the professional schedule'
        using errcode = '22023';
    end if;

    if exists (
      select 1
      from public.appointments a
      where a.id <> p_appointment_id
        and a.professional_id = appointment_row.professional_id
        and a.starts_at < p_ends_at
        and a.ends_at > p_starts_at
        and (
          a.status in ('pending_payment', 'confirmed')
          or (a.status = 'held' and a.hold_expires_at > now())
        )
    ) then
      raise exception 'The selected time is no longer available'
        using errcode = '23P01';
    end if;

    if appointment_row.status = 'held' then
      perform set_config('gl_saude.change_reason', btrim(p_reason), true);
      update public.appointments
      set starts_at = p_starts_at, ends_at = p_ends_at
      where id = p_appointment_id
        and status = 'held'
        and (patient_id = auth.uid() or booked_by = auth.uid());
      if not found then
        raise exception 'Appointment is no longer available for rescheduling'
          using errcode = '22023';
      end if;
      return jsonb_build_object('status', 'rescheduled', 'request_id', null);
    end if;
  elsif p_kind = 'cancellation' and appointment_row.status = 'held' then
    raise exception 'This reservation has already changed'
      using errcode = '22023';
  end if;

  insert into public.appointment_change_requests (
    appointment_id, requested_by, kind, reason,
    requested_starts_at, requested_ends_at
  )
  values (
    p_appointment_id, auth.uid(), p_kind, btrim(p_reason),
    case when p_kind = 'reschedule' then p_starts_at end,
    case when p_kind = 'reschedule' then p_ends_at end
  )
  returning id into request_id;

  return jsonb_build_object('status', 'pending_review', 'request_id', request_id);
end;
$$;

create or replace function public.resolve_appointment_change_request(
  p_request_id uuid,
  p_approve boolean,
  p_resolution_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  request_row public.appointment_change_requests%rowtype;
  appointment_row public.appointments%rowtype;
begin
  if auth.uid() is null
    or (
      public.current_app_role() is distinct from 'operator'
      and public.current_app_role() is distinct from 'admin'
    ) then
    raise exception 'Clinic staff authorization is required'
      using errcode = '42501';
  end if;

  select r.* into request_row
  from public.appointment_change_requests r
  join public.appointments a on a.id = r.appointment_id
  where r.id = p_request_id
    and r.status = 'pending'
    and (
      public.current_app_role() = 'admin'
      or a.clinic_id = public.current_user_clinic_id()
    )
  for update of r;

  if not found then
    raise exception 'Pending request not found for this clinic'
      using errcode = '42501';
  end if;

  select * into appointment_row
  from public.appointments
  where id = request_row.appointment_id
  for update;

  if appointment_row.status not in ('confirmed', 'pending_payment') then
    raise exception 'Appointment is no longer eligible for review'
      using errcode = '22023';
  end if;

  if p_approve and request_row.kind = 'reschedule' then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(appointment_row.professional_id::text, 0)
    );

    if request_row.requested_starts_at <= now()
      or not public.professional_slot_is_configured_for_modality(
        appointment_row.professional_id,
        appointment_row.clinic_id,
        appointment_row.modality,
        request_row.requested_starts_at,
        request_row.requested_ends_at
      ) then
      raise exception 'Requested time is no longer available'
        using errcode = '23P01';
    end if;

    if exists (
      select 1
      from public.appointments a
      where a.id <> appointment_row.id
        and a.professional_id = appointment_row.professional_id
        and a.starts_at < request_row.requested_ends_at
        and a.ends_at > request_row.requested_starts_at
        and (
          a.status in ('pending_payment', 'confirmed')
          or (a.status = 'held' and a.hold_expires_at > now())
        )
    ) then
      raise exception 'Requested time is no longer available'
        using errcode = '23P01';
    end if;
  end if;

  update public.appointment_change_requests
  set status = case when p_approve then 'approved' else 'rejected' end,
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      resolution_note = nullif(btrim(p_resolution_note), '')
  where id = p_request_id;

  if p_approve and request_row.kind = 'cancellation' then
    perform set_config(
      'gl_saude.change_reason',
      coalesce(nullif(btrim(p_resolution_note), ''), request_row.reason),
      true
    );
    update public.appointments
    set status = 'cancelled', hold_expires_at = null
    where id = appointment_row.id;
  elsif p_approve and request_row.kind = 'reschedule' then
    perform set_config(
      'gl_saude.change_reason',
      coalesce(nullif(btrim(p_resolution_note), ''), request_row.reason),
      true
    );
    update public.appointments
    set starts_at = request_row.requested_starts_at,
        ends_at = request_row.requested_ends_at
    where id = appointment_row.id;
  end if;
end;
$$;

notify pgrst, 'reload schema';
