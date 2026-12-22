-- Campos necesarios para el modelo de puesta (Fase 2).
alter table public.chicken_groups
  add column breed_profile text not null default 'hibrida_comercial'
    check (breed_profile in ('hibrida_comercial', 'ligera', 'rustica_mixta', 'pesada')),
  add column unproductive_count int not null default 0 check (unproductive_count >= 0),
  add column condition_factor numeric(4,3) not null default 1 check (condition_factor between 0 and 1),
  add column birth_date_estimated boolean not null default false,
  add constraint unproductive_le_total check (unproductive_count <= hen_count);

alter table public.settings
  add column latitude numeric(6,3) not null default 40.4 check (latitude between -90 and 90);
