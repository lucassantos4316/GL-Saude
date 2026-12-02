-- Fecha o ciclo do agendamento:
--   held (10 min) --paciente envia--> pending_payment --clínica confirma--> confirmed
--   confirmed --clínica ou profissional--> completed
--   held vencido --> expired (função expire_stale_holds)
--   clínica pode cancelar held/pending_payment/confirmed.
-- Pagamento online ainda não existe: particular fica como "pagamento na
-- clínica" (on_site) e convênio como "insurance". Um provedor (Pix/cartão)
-- poderá depois confirmar o pagamento pelos mesmos registros em payments.

-- 1. Novos estados -----------------------------------------------------------

alter table public.appointments drop constraint if exists appointments_status_check;
alter table public.appointments
  add constraint appointments_status_check
  check (status in (
    'held', 'pending_payment', 'confirmed', 'cancelled', 'completed', 'expired'
  ));

alter table public.payments drop constraint if exists payments_method_check;
alter table public.payments
  add constraint payments_method_check
  check (method in ('pix', 'credit_card', 'on_site', 'insurance'));

alter table public.payments drop constraint if exists payments_status_check;
alter table public.payments
  add constraint payments_status_check
  check (status in ('pending', 'confirmed', 'failed', 'refunded', 'cancelled'));

create unique index if not exists payments_one_open_per_appointment
  on public.payments (appointment_id)
  where status in ('pending', 'confirmed');

alter table public.appointment_history
  drop constraint if exists appointment_history_action_check;
alter table public.appointment_history
  add constraint appointment_history_action_check
  check (action in (
    'created',
    'rescheduled',
    'cancelled',
    'cancellation_requested',
    'reschedule_requested',
    'change_request_approved',
    'change_request_rejected',
    'submitted',
    'confirmed',
    'completed',
    'expired'
  ));

create index if not exists appointments_held_expiry_idx
  on public.appointments (hold_expires_at)
  where status = 'held';

create index if not exists appointments_clinic_schedule_idx
  on public.appointments (clinic_id, starts_at);

-- 2. Histórico registra as novas transições ------------------------------------

create or replace function public.record_appointment_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  event_action text;
  event_reason text;
begin
  event_reason := nullif(current_setting('gl_saude.change_reason', true), '');

  if tg_op = 'INSERT' then
    insert into public.appointment_history (
      appointment_id, actor_id, action, new_status, new_starts_at, reason
    )
    values (
      new.id, auth.uid(), 'created', new.status, new.starts_at, event_reason
    );
    return new;
  end if;

  if old.starts_at is distinct from new.starts_at
    or old.ends_at is distinct from new.ends_at then
    event_action := 'rescheduled';
  elsif old.status is distinct from new.status then
    event_action := case new.status
      when 'cancelled' then 'cancelled'
      when 'pending_payment' then 'submitted'
      when 'confirmed' then 'confirmed'
      when 'completed' then 'completed'
      when 'expired' then 'expired'
    end;
    if event_action is null then
      return new;
    end if;
  else
    return new;
  end if;

  insert into public.appointment_history (
    appointment_id, actor_id, action, previous_status, new_status,
    previous_starts_at, new_starts_at, reason
  )
  values (
    new.id, auth.uid(), event_action, old.status, new.status,
    old.starts_at, new.starts_at, event_reason
  );
  return new;
end;
$$;

-- Agendamento cancelado ou expirado encerra pagamentos ainda em aberto
-- (inclusive cancelamentos aprovados via appointment_change_requests).
-- Pagamentos já recebidos (pix, cartão, na clínica) não são alterados.
create or replace function public.close_open_payments_for_appointment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status in ('cancelled', 'expired')
    and old.status is distinct from new.status then
    update public.payments
    set status = 'cancelled'
    where appointment_id = new.id
      and (status = 'pending' or (status = 'confirmed' and method = 'insurance'));
  end if;
  return new;
end;
$$;

revoke all on function public.close_open_payments_for_appointment()
  from public, anon, authenticated;

drop trigger if exists appointments_close_open_payments on public.appointments;
create trigger appointments_close_open_payments
after update of status on public.appointments
for each row execute function public.close_open_payments_for_appointment();

-- 3. Permissão da equipe sobre um agendamento ----------------------------------

create or replace function public.can_manage_clinic_appointments(p_clinic_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and (
      public.current_app_role() = 'admin'
      or (
        public.current_app_role() = 'operator'
        and p_clinic_id is not distinct from public.current_user_clinic_id()
        and p_clinic_id is not null
      )
    );
$$;

revoke all on function public.can_manage_clinic_appointments(uuid)
  from public, anon, authenticated;

-- 4. Expiração de reservas temporárias -----------------------------------------

create or replace function public.expire_stale_holds()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  expired_count integer;
begin
  perform set_config('gl_saude.change_reason', 'Reserva temporária expirada', true);
  update public.appointments
  set status = 'expired'
  where status = 'held'
    and hold_expires_at is not null
    and hold_expires_at <= now();
  get diagnostics expired_count = row_count;
  perform set_config('gl_saude.change_reason', '', true);
  return expired_count;
end;
$$;

-- Idempotente e só afeta reservas já vencidas: seguro para qualquer usuário
-- autenticado. O servidor chama antes de listar agendas.
revoke all on function public.expire_stale_holds() from public, anon;
grant execute on function public.expire_stale_holds() to authenticated;

-- 5. Paciente envia a reserva para a clínica -----------------------------------

create or replace function public.submit_held_appointment(p_appointment_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  appointment_row public.appointments%rowtype;
  professional_price numeric(10, 2);
  payment_method text;
begin
  if auth.uid() is null or public.current_app_role() is distinct from 'patient' then
    raise exception 'Only authenticated patients can submit appointments'
      using errcode = '42501';
  end if;

  select * into appointment_row
  from public.appointments
  where id = p_appointment_id
    and (patient_id = auth.uid() or booked_by = auth.uid())
  for update;

  if not found then
    raise exception 'Appointment not found' using errcode = '42501';
  end if;

  if appointment_row.status <> 'held' then
    raise exception 'This reservation can no longer be submitted'
      using errcode = '22023';
  end if;

  if appointment_row.hold_expires_at is null
    or appointment_row.hold_expires_at <= now()
    or appointment_row.starts_at <= now() then
    raise exception 'This temporary reservation has expired'
      using errcode = '22023';
  end if;

  select p.consultation_price into professional_price
  from public.professionals p
  where p.id = appointment_row.professional_id;

  payment_method := case appointment_row.coverage_type
    when 'insurance' then 'insurance'
    else 'on_site'
  end;

  update public.appointments
  set status = 'pending_payment',
      hold_expires_at = null
  where id = appointment_row.id;

  insert into public.payments (appointment_id, method, status, amount)
  values (
    appointment_row.id,
    payment_method,
    'pending',
    case when payment_method = 'insurance' then 0 else coalesce(professional_price, 0) end
  );

  return jsonb_build_object(
    'status', 'pending_payment',
    'payment_method', payment_method
  );
end;
$$;

revoke all on function public.submit_held_appointment(uuid) from public, anon;
grant execute on function public.submit_held_appointment(uuid) to authenticated;

-- 6. Clínica confirma ------------------------------------------------------------

create or replace function public.confirm_appointment(p_appointment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  appointment_row public.appointments%rowtype;
begin
  select * into appointment_row
  from public.appointments
  where id = p_appointment_id
  for update;

  if not found or not public.can_manage_clinic_appointments(appointment_row.clinic_id) then
    raise exception 'Clinic staff authorization is required'
      using errcode = '42501';
  end if;

  if appointment_row.status <> 'pending_payment' then
    raise exception 'Only appointments awaiting confirmation can be confirmed'
      using errcode = '22023';
  end if;

  if appointment_row.starts_at <= now() then
    raise exception 'This appointment can no longer be changed'
      using errcode = '22023';
  end if;

  update public.appointments
  set status = 'confirmed'
  where id = appointment_row.id;

  -- Convênio: a confirmação da clínica equivale à autorização da cobertura.
  update public.payments
  set status = 'confirmed', confirmed_at = now()
  where appointment_id = appointment_row.id
    and method = 'insurance'
    and status = 'pending';
end;
$$;

revoke all on function public.confirm_appointment(uuid) from public, anon;
grant execute on function public.confirm_appointment(uuid) to authenticated;

-- 7. Clínica cancela -------------------------------------------------------------

create or replace function public.cancel_appointment_by_staff(
  p_appointment_id uuid,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  appointment_row public.appointments%rowtype;
  has_confirmed_payment boolean;
begin
  select * into appointment_row
  from public.appointments
  where id = p_appointment_id
  for update;

  if not found or not public.can_manage_clinic_appointments(appointment_row.clinic_id) then
    raise exception 'Clinic staff authorization is required'
      using errcode = '42501';
  end if;

  if length(btrim(coalesce(p_reason, ''))) not between 2 and 500 then
    raise exception 'Provide a valid change type and reason'
      using errcode = '22023';
  end if;

  if appointment_row.status not in ('held', 'pending_payment', 'confirmed') then
    raise exception 'This appointment can no longer be changed'
      using errcode = '22023';
  end if;

  perform set_config('gl_saude.change_reason', btrim(p_reason), true);

  update public.appointments
  set status = 'cancelled', hold_expires_at = null
  where id = appointment_row.id;

  update public.appointment_change_requests
  set status = 'rejected',
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      resolution_note = 'Agendamento cancelado pela clínica.'
  where appointment_id = appointment_row.id
    and status = 'pending';

  -- Pagamentos em aberto são encerrados pelo gatilho
  -- appointments_close_open_payments; pagamento já recebido exige reembolso.
  select exists (
    select 1 from public.payments
    where appointment_id = appointment_row.id
      and status = 'confirmed'
      and method <> 'insurance'
  ) into has_confirmed_payment;

  perform set_config('gl_saude.change_reason', '', true);

  return jsonb_build_object(
    'status', 'cancelled',
    'refund_required', has_confirmed_payment
  );
end;
$$;

revoke all on function public.cancel_appointment_by_staff(uuid, text) from public, anon;
grant execute on function public.cancel_appointment_by_staff(uuid, text) to authenticated;

-- 8. Conclusão do atendimento ----------------------------------------------------

create or replace function public.complete_appointment(
  p_appointment_id uuid,
  p_payment_received boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  appointment_row public.appointments%rowtype;
  is_staff boolean;
  is_assigned_professional boolean;
begin
  select * into appointment_row
  from public.appointments
  where id = p_appointment_id
  for update;

  if not found then
    raise exception 'Appointment not found' using errcode = '42501';
  end if;

  is_staff := public.can_manage_clinic_appointments(appointment_row.clinic_id);
  is_assigned_professional := exists (
    select 1
    from public.professionals p
    where p.id = appointment_row.professional_id
      and p.user_id = auth.uid()
  ) and public.current_app_role() = 'doctor';

  if not (is_staff or is_assigned_professional) then
    raise exception 'Clinic staff authorization is required'
      using errcode = '42501';
  end if;

  if p_payment_received and not is_staff then
    raise exception 'Only clinic staff can record payments'
      using errcode = '42501';
  end if;

  if appointment_row.status <> 'confirmed' then
    raise exception 'Only confirmed appointments can be completed'
      using errcode = '22023';
  end if;

  if appointment_row.starts_at > now() then
    raise exception 'Appointments cannot be completed before they start'
      using errcode = '22023';
  end if;

  update public.appointments
  set status = 'completed'
  where id = appointment_row.id;

  if p_payment_received then
    update public.payments
    set status = 'confirmed', confirmed_at = now()
    where appointment_id = appointment_row.id
      and method = 'on_site'
      and status = 'pending';
  end if;
end;
$$;

revoke all on function public.complete_appointment(uuid, boolean) from public, anon;
grant execute on function public.complete_appointment(uuid, boolean) to authenticated;

-- 9. Agendamento automático da expiração (somente se pg_cron estiver ativo) ----

do $$
begin
  if exists (select 1 from pg_catalog.pg_extension where extname = 'pg_cron') then
    perform cron.schedule(
      'gl-saude-expire-holds',
      '* * * * *',
      'select public.expire_stale_holds()'
    );
  else
    raise notice 'pg_cron não está habilitado; reservas vencidas serão expiradas pelo servidor ao listar agendas.';
  end if;
exception when others then
  raise notice 'Não foi possível agendar a expiração automática: %', sqlerrm;
end;
$$;

-- Expira imediatamente o que já estiver vencido.
select public.expire_stale_holds();

notify pgrst, 'reload schema';
