-- CHICKEN FARM MANAGER — esquema base
-- Todas las tablas de datos llevan user_id (propietario), created_at y updated_at.


-- ---------- utilidades ----------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ---------- enums ----------
create type farm_type as enum ('ecologica', 'campera', 'suelo', 'convencional');
create type flock_status as enum ('produccion', 'recria', 'descanso');
create type flock_change_reason as enum ('incorporacion', 'baja', 'mortalidad', 'ajuste');
create type inventory_movement_type as enum ('compra', 'consumo', 'ajuste', 'perdida');
create type data_origin as enum ('declarado', 'inferido', 'desconocido');
create type nutrition_category as enum ('optimo', 'aceptable', 'incompleto', 'no_recomendado');
create type material_kind as enum ('paja', 'viruta', 'serrin', 'hojas', 'deyecciones', 'otro');
create type event_category as enum ('alimentacion', 'cama_compost', 'produccion', 'mantenimiento');
create type event_origin as enum ('manual', 'calculado');
create type event_status as enum ('pendiente', 'completado', 'pospuesto');

-- ---------- settings ----------
create table public.settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  feed_margin_days int not null default 7 check (feed_margin_days >= 0),
  feed_delivery_days int not null default 2 check (feed_delivery_days >= 0),
  feed_cover_days int not null default 30 check (feed_cover_days > 0),
  feed_price_per_kg numeric(10,4) check (feed_price_per_kg >= 0),
  cn_target_min numeric(5,2) not null default 25 check (cn_target_min > 0),
  cn_target_max numeric(5,2) not null default 30 check (cn_target_max >= cn_target_min),
  alert_days_before int not null default 5 check (alert_days_before >= 0),
  laying_rate_manual numeric(5,4) check (laying_rate_manual between 0 and 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- gallinas ----------
create table public.chicken_groups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  breed text not null,
  hen_count int not null default 0 check (hen_count >= 0),
  birth_date date,
  joined_date date,
  laying_start_date date,
  farm_type farm_type not null default 'campera',
  status flock_status not null default 'produccion',
  avg_weight_kg numeric(5,2) check (avg_weight_kg > 0),
  laying_rate_manual numeric(5,4) check (laying_rate_manual between 0 and 1),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.chickens_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  group_id uuid not null references public.chicken_groups(id) on delete cascade,
  change_date date not null,
  delta int not null,
  reason flock_change_reason not null,
  count_after int not null check (count_after >= 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.egg_collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  group_id uuid not null references public.chicken_groups(id) on delete cascade,
  collection_date date not null,
  collected int not null check (collected >= 0),
  broken int not null default 0 check (broken >= 0),
  defective int not null default 0 check (defective >= 0),
  for_consumption int not null default 0 check (for_consumption >= 0),
  for_sale int not null default 0 check (for_sale >= 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- sin duplicados por día; un día sin fila = "sin registro", con fila y 0 = producción cero
  unique (group_id, collection_date),
  check (broken + defective <= collected)
);

-- ---------- alimentación ----------
create table public.feed_types (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  bird_type text not null default 'ponedoras',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.feed_purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  feed_type_id uuid not null references public.feed_types(id) on delete restrict,
  purchase_date date not null,
  quantity_kg numeric(10,2) not null check (quantity_kg > 0),
  total_price numeric(10,2) not null check (total_price >= 0),
  price_per_kg numeric(10,4) generated always as (total_price / quantity_kg) stored,
  supplier text,
  lot text,
  expiry_date date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Libro de movimientos: el stock es la suma de kg. Auditable; se corrige con contra-asientos.
create table public.feed_inventory_movements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  feed_type_id uuid not null references public.feed_types(id) on delete restrict,
  movement_date date not null,
  movement_type inventory_movement_type not null,
  quantity_kg numeric(10,2) not null check (quantity_kg <> 0),
  purchase_id uuid references public.feed_purchases(id) on delete restrict,
  notes text,
  client_op_id uuid unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- compras suman; consumos y pérdidas restan; ajustes pueden ir en ambos sentidos
  check (
    (movement_type = 'compra' and quantity_kg > 0) or
    (movement_type in ('consumo', 'perdida') and quantity_kg < 0) or
    (movement_type = 'ajuste')
  )
);

create table public.feed_consumption (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  group_id uuid not null references public.chicken_groups(id) on delete cascade,
  feed_type_id uuid not null references public.feed_types(id) on delete restrict,
  consumption_date date not null,
  grams_per_hen numeric(6,1) not null check (grams_per_hen > 0),
  total_kg numeric(10,3) not null check (total_kg >= 0),
  movement_id uuid references public.feed_inventory_movements(id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (group_id, feed_type_id, consumption_date)
);

create table public.feed_analyses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  feed_type_id uuid references public.feed_types(id) on delete set null,
  image_path text,
  source text not null default 'manual' check (source in ('foto', 'manual')),
  target_stage text not null default 'puesta',
  extracted jsonb not null default '{}'::jsonb, -- cada campo: {valor, origen}
  score numeric(5,2) check (score between 0 and 100),
  category nutrition_category,
  findings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.feed_analysis_ingredients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  analysis_id uuid not null references public.feed_analyses(id) on delete cascade,
  name text not null,
  inclusion_pct numeric(5,2) check (inclusion_pct between 0 and 100),
  origin data_origin not null default 'declarado',
  position int,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- cama y compost ----------
create table public.bedding_materials (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  kind material_kind not null,
  dry_matter_pct numeric(5,2) not null check (dry_matter_pct > 0 and dry_matter_pct <= 100),
  carbon_pct_dm numeric(5,2) not null check (carbon_pct_dm between 0 and 100),
  nitrogen_pct_dm numeric(5,3) not null check (nitrogen_pct_dm > 0 and nitrogen_pct_dm <= 100),
  bulk_density_kg_m3 numeric(7,2) check (bulk_density_kg_m3 > 0),
  is_estimate boolean not null default true,
  source_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.bedding_additions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  group_id uuid references public.chicken_groups(id) on delete set null,
  material_id uuid not null references public.bedding_materials(id) on delete restrict,
  addition_date date not null,
  quantity_kg numeric(10,2) not null check (quantity_kg > 0), -- masa húmeda
  moisture_pct numeric(5,2) check (moisture_pct between 0 and 100),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.bedding_conditions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  group_id uuid references public.chicken_groups(id) on delete set null,
  measured_on date not null,
  moisture_pct numeric(5,2) check (moisture_pct between 0 and 100),
  temperature_c numeric(5,1),
  odor text check (odor in ('ninguno', 'tierra', 'amoniaco_leve', 'amoniaco_fuerte', 'putrido')),
  compaction text check (compaction in ('suelta', 'normal', 'compactada')),
  wet_zones boolean,
  decomposition text check (decomposition in ('ninguna', 'inicial', 'avanzada')),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.manure_estimates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  group_id uuid not null references public.chicken_groups(id) on delete cascade,
  period_start date not null,
  period_end date not null,
  dry_matter_kg numeric(10,3) not null,
  carbon_kg numeric(10,3) not null,
  nitrogen_kg numeric(10,4) not null,
  moisture_kg numeric(10,3),
  coefficients jsonb not null default '{}'::jsonb,
  nitrogen_kg_min numeric(10,4),
  nitrogen_kg_max numeric(10,4),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (period_end >= period_start)
);

create table public.compost_batches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  started_on date,
  source_notes text,
  status text not null default 'planificado' check (status in ('planificado', 'activo', 'maduracion', 'terminado')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.compost_measurements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  batch_id uuid not null references public.compost_batches(id) on delete cascade,
  measured_on date not null,
  temperature_c numeric(5,1),
  moisture_pct numeric(5,2) check (moisture_pct between 0 and 100),
  turned boolean not null default false,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- calendario y notificaciones ----------
create table public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  description text,
  category event_category not null,
  origin event_origin not null default 'manual',
  status event_status not null default 'pendiente',
  is_alert boolean not null default false,
  event_date date not null,
  postponed_from date,
  source_key text, -- identifica eventos calculados para regenerarlos
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, source_key)
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  body text,
  severity text not null default 'info' check (severity in ('info', 'aviso', 'critica')),
  read_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- índices ----------
create index on public.chicken_groups (user_id);
create index on public.chickens_history (user_id, group_id, change_date);
create index on public.egg_collections (user_id, collection_date);
create index on public.feed_types (user_id);
create index on public.feed_purchases (user_id, purchase_date);
create index on public.feed_purchases (feed_type_id);
create index on public.feed_inventory_movements (user_id, feed_type_id, movement_date);
create index on public.feed_consumption (user_id, consumption_date);
create index on public.feed_analyses (user_id, created_at desc);
create index on public.feed_analysis_ingredients (analysis_id);
create index on public.bedding_materials (user_id);
create index on public.bedding_additions (user_id, addition_date);
create index on public.bedding_conditions (user_id, measured_on);
create index on public.manure_estimates (user_id, period_start);
create index on public.compost_batches (user_id);
create index on public.compost_measurements (batch_id, measured_on);
create index on public.calendar_events (user_id, event_date);
create index on public.notifications (user_id, created_at desc);

-- ---------- triggers updated_at ----------
do $$
declare t text;
begin
  for t in
    select table_name from information_schema.columns
    where table_schema = 'public' and column_name = 'updated_at'
  loop
    execute format(
      'create trigger set_updated_at before update on public.%I
       for each row execute function public.set_updated_at()', t);
  end loop;
end $$;
