-- Fase 6: calendario. Tareas recurrentes y completado atómico.
alter table public.calendar_events
  add column recurrence_days int check (recurrence_days is null or recurrence_days > 0),
  add column completed_at timestamptz,
  add constraint recurrence_only_manual check (recurrence_days is null or origin = 'manual'),
  add constraint calculated_has_key check (origin = 'manual' or source_key is not null);

create index on public.calendar_events (user_id, status, event_date);

-- Completa un evento; si es una tarea manual recurrente, crea la siguiente ocurrencia.
-- La siguiente fecha parte de la mayor entre la prevista y hoy, para no acumular tareas atrasadas.
create or replace function public.complete_calendar_event(p_id uuid)
returns uuid language plpgsql as $$
declare v_uid uuid := auth.uid(); e public.calendar_events%rowtype; v_next uuid;
begin
  if v_uid is null then raise exception 'Sesión no válida'; end if;
  select * into e from public.calendar_events where id = p_id and user_id = v_uid for update;
  if not found then raise exception 'Evento no encontrado'; end if;
  if e.status = 'completado' then raise exception 'El evento ya está completado'; end if;
  update public.calendar_events set status = 'completado', completed_at = now() where id = e.id;
  if e.origin = 'manual' and e.recurrence_days is not null then
    insert into public.calendar_events
      (user_id, title, description, category, origin, status, is_alert, event_date, recurrence_days)
    values (v_uid, e.title, e.description, e.category, 'manual', 'pendiente', e.is_alert,
            greatest(e.event_date, current_date) + e.recurrence_days, e.recurrence_days)
    returning id into v_next;
  end if;
  return v_next;
end $$;

-- Pospone un evento conservando la fecha original la primera vez.
create or replace function public.postpone_calendar_event(p_id uuid, p_new_date date)
returns void language plpgsql as $$
declare v_uid uuid := auth.uid(); e public.calendar_events%rowtype;
begin
  select * into e from public.calendar_events where id = p_id and user_id = v_uid for update;
  if not found then raise exception 'Evento no encontrado'; end if;
  if e.status = 'completado' then raise exception 'No se puede posponer un evento completado'; end if;
  update public.calendar_events
     set status = 'pospuesto', event_date = p_new_date, postponed_from = coalesce(e.postponed_from, e.event_date)
   where id = e.id;
end $$;

-- Reabre un evento completado (por error al marcarlo).
create or replace function public.reopen_calendar_event(p_id uuid)
returns void language plpgsql as $$
declare v_uid uuid := auth.uid();
begin
  update public.calendar_events set status = 'pendiente', completed_at = null
   where id = p_id and user_id = v_uid and status = 'completado';
  if not found then raise exception 'Evento no encontrado o no completado'; end if;
end $$;
