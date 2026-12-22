-- Fase 4: análisis nutricional. Nombre del producto, etapa validada y guardado atómico.
alter table public.feed_analyses
  add column product_name text not null default 'Sin nombre',
  add constraint feed_analyses_stage_ok check (target_stage in ('puesta', 'prepuesta', 'recria', 'pollitas'));

create trigger owner_feed before insert or update on public.feed_analyses
  for each row execute function public.assert_same_owner('feed_types', 'feed_type_id');

-- Guarda el análisis y sus ingredientes en una sola transacción.
create or replace function public.save_feed_analysis(
  p_product_name text, p_stage text, p_feed_type_id uuid, p_source text,
  p_extracted jsonb, p_score numeric, p_category nutrition_category, p_findings jsonb,
  p_ingredients jsonb default '[]'::jsonb, p_image_path text default null
) returns uuid language plpgsql as $$
declare v_uid uuid := auth.uid(); v_id uuid; ing jsonb; i int := 0;
begin
  if v_uid is null then raise exception 'Sesión no válida'; end if;
  insert into public.feed_analyses
    (user_id, product_name, target_stage, feed_type_id, source, extracted, score, category, findings, image_path)
  values (v_uid, p_product_name, p_stage, p_feed_type_id, p_source, p_extracted, p_score, p_category, p_findings, p_image_path)
  returning id into v_id;
  for ing in select * from jsonb_array_elements(p_ingredients) loop
    i := i + 1;
    insert into public.feed_analysis_ingredients (user_id, analysis_id, name, inclusion_pct, origin, position)
    values (v_uid, v_id, ing->>'name', nullif(ing->>'inclusion_pct', '')::numeric, (ing->>'origin')::data_origin, i);
  end loop;
  return v_id;
end $$;
