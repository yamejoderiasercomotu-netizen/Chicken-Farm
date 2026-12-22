-- RLS: cada usuario solo accede a sus propios datos.
do $$
declare t text;
begin
  for t in
    select table_name from information_schema.columns
    where table_schema = 'public' and column_name = 'user_id'
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "propietario_select" on public.%I for select using (user_id = (select auth.uid()))', t);
    execute format(
      'create policy "propietario_insert" on public.%I for insert with check (user_id = (select auth.uid()))', t);
    execute format(
      'create policy "propietario_update" on public.%I for update using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format(
      'create policy "propietario_delete" on public.%I for delete using (user_id = (select auth.uid()))', t);
  end loop;
end $$;

-- Las filas hijas no pueden apuntar a registros de otro usuario.
create or replace function public.assert_same_owner()
returns trigger language plpgsql as $$
declare ref_owner uuid;
begin
  if tg_argv[0] is not null and (to_jsonb(new) ->> tg_argv[1]) is not null then
    execute format('select user_id from public.%I where id = $1', tg_argv[0])
      into ref_owner using ((to_jsonb(new) ->> tg_argv[1])::uuid);
    if ref_owner is distinct from new.user_id then
      raise exception 'La referencia % no pertenece al usuario', tg_argv[1];
    end if;
  end if;
  return new;
end $$;

create trigger owner_group before insert or update on public.egg_collections
  for each row execute function public.assert_same_owner('chicken_groups', 'group_id');
create trigger owner_group before insert or update on public.chickens_history
  for each row execute function public.assert_same_owner('chicken_groups', 'group_id');
create trigger owner_feed before insert or update on public.feed_purchases
  for each row execute function public.assert_same_owner('feed_types', 'feed_type_id');
create trigger owner_feed before insert or update on public.feed_inventory_movements
  for each row execute function public.assert_same_owner('feed_types', 'feed_type_id');
create trigger owner_material before insert or update on public.bedding_additions
  for each row execute function public.assert_same_owner('bedding_materials', 'material_id');

-- Storage: bucket privado para fotos de etiquetas; cada usuario solo su carpeta {uid}/...
insert into storage.buckets (id, name, public)
values ('feed-labels', 'feed-labels', false)
on conflict (id) do nothing;

create policy "etiquetas_propietario_select" on storage.objects for select
  using (bucket_id = 'feed-labels' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "etiquetas_propietario_insert" on storage.objects for insert
  with check (bucket_id = 'feed-labels' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "etiquetas_propietario_delete" on storage.objects for delete
  using (bucket_id = 'feed-labels' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Valores iniciales por usuario nuevo: ajustes y materiales ORIENTATIVOS (is_estimate = true).
-- Son rangos típicos de literatura técnica; el usuario debe revisarlos y ajustarlos.
create or replace function public.seed_user_defaults()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.settings (user_id) values (new.id);
  insert into public.bedding_materials
    (user_id, name, kind, dry_matter_pct, carbon_pct_dm, nitrogen_pct_dm, bulk_density_kg_m3, is_estimate, source_note)
  values
    (new.id, 'Paja de cereal', 'paja', 88, 45, 0.6, 60, true, 'Valor orientativo (C/N típico 60-100). Editar con análisis propio.'),
    (new.id, 'Viruta de madera', 'viruta', 90, 48, 0.1, 110, true, 'Valor orientativo (C/N muy alto, >300). Editar si se conoce.'),
    (new.id, 'Serrín', 'serrin', 85, 48, 0.12, 200, true, 'Valor orientativo. Editar si se conoce.'),
    (new.id, 'Hojas secas', 'hojas', 85, 45, 1.0, 80, true, 'Valor orientativo (C/N típico 40-80). Editar si se conoce.'),
    (new.id, 'Gallinaza (deyecciones de ponedora)', 'deyecciones', 25, 35, 4.5, null, true,
      'Valor orientativo sobre materia seca (N típico 3-6 %). Muy variable; editar con análisis propio.');
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.seed_user_defaults();
