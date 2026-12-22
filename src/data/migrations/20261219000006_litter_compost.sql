-- Fase 5: configuración del gallinero, higiene de la cama y retirada de cama.

create table public.coop_config (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  group_id uuid not null unique references public.chicken_groups(id) on delete cascade,
  area_m2 numeric(8,2) check (area_m2 > 0),
  floor_type text check (floor_type in ('tierra', 'hormigon', 'madera', 'rejilla', 'otro')),
  thickness_cm numeric(5,1) check (thickness_cm > 0),
  renewal_days int not null default 30 check (renewal_days > 0),
  min_days_for_compost int not null default 60 check (min_days_for_compost > 0),
  litter_start_date date not null,
  carbon_material_id uuid references public.bedding_materials(id) on delete set null,
  nitrogen_material_id uuid references public.bedding_materials(id) on delete set null,
  cn_target numeric(5,2) check (cn_target > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.coop_config (user_id);

alter table public.coop_config enable row level security;
create policy "propietario_select" on public.coop_config for select using (user_id = (select auth.uid()));
create policy "propietario_insert" on public.coop_config for insert with check (user_id = (select auth.uid()));
create policy "propietario_update" on public.coop_config for update using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "propietario_delete" on public.coop_config for delete using (user_id = (select auth.uid()));

create trigger set_updated_at before update on public.coop_config for each row execute function public.set_updated_at();
create trigger owner_group before insert or update on public.coop_config
  for each row execute function public.assert_same_owner('chicken_groups', 'group_id');
create trigger owner_cmat before insert or update on public.coop_config
  for each row execute function public.assert_same_owner('bedding_materials', 'carbon_material_id');
create trigger owner_nmat before insert or update on public.coop_config
  for each row execute function public.assert_same_owner('bedding_materials', 'nitrogen_material_id');

-- Integridad entre propietarios en tablas de la Fase 1 que aún no la validaban.
create trigger owner_group before insert or update on public.bedding_additions
  for each row execute function public.assert_same_owner('chicken_groups', 'group_id');
create trigger owner_group before insert or update on public.bedding_conditions
  for each row execute function public.assert_same_owner('chicken_groups', 'group_id');
create trigger owner_group before insert or update on public.manure_estimates
  for each row execute function public.assert_same_owner('chicken_groups', 'group_id');
create trigger owner_batch before insert or update on public.compost_measurements
  for each row execute function public.assert_same_owner('compost_batches', 'batch_id');

alter table public.bedding_conditions
  add column hygiene text check (hygiene in ('buena', 'regular', 'mala'));

-- Una medición por lote y día evita duplicados.
create unique index bedding_conditions_one_per_day on public.bedding_conditions (group_id, measured_on);

-- Aportación inicial o retirada de cama: fija la fecha de inicio y registra el material de partida en una transacción.
create or replace function public.start_new_litter(
  p_group_id uuid, p_date date, p_material_id uuid, p_wet_kg numeric, p_moisture_pct numeric default null
) returns void language plpgsql as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Sesión no válida'; end if;
  update public.coop_config set litter_start_date = p_date where group_id = p_group_id and user_id = v_uid;
  if not found then raise exception 'Configura primero el gallinero de este lote'; end if;
  insert into public.bedding_additions (user_id, group_id, material_id, addition_date, quantity_kg, moisture_pct, notes)
  values (v_uid, p_group_id, p_material_id, p_date, p_wet_kg, p_moisture_pct, 'Cama inicial');
end $$;
