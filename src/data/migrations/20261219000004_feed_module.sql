-- Fase 3: alimentación. Configuración por lote, inventario inmutable y operaciones atómicas.

alter table public.chicken_groups
  add column bird_type text not null default 'ponedoras' check (bird_type in ('ponedoras', 'recria', 'pollitas')),
  add column feed_type_id uuid references public.feed_types(id) on delete set null,
  add column feed_grams_per_hen numeric(6,1) check (feed_grams_per_hen > 0),
  add column feed_min_grams numeric(6,1) check (feed_min_grams > 0),
  add column feed_max_grams numeric(6,1) check (feed_max_grams > 0),
  add constraint feed_range_ok check (feed_min_grams is null or feed_max_grams is null or feed_min_grams <= feed_max_grams);

alter table public.feed_purchases add column voided_at timestamptz;

-- El libro de movimientos es inmutable: las correcciones se hacen con contra-asientos.
-- (Los borrados en cascada por baja de usuario, dentro de otro trigger, sí se permiten.)
create or replace function public.forbid_movement_changes()
returns trigger language plpgsql as $$
begin
  if pg_trigger_depth() > 1 then
    return coalesce(old, new);
  end if;
  raise exception 'Los movimientos de inventario no se pueden modificar ni borrar; registra un ajuste.';
end $$;

create trigger movements_immutable before update or delete on public.feed_inventory_movements
  for each row execute function public.forbid_movement_changes();

-- ---------- compra: compra + movimiento en una sola transacción ----------
create or replace function public.record_feed_purchase(
  p_feed_type_id uuid, p_date date, p_quantity_kg numeric, p_total_price numeric,
  p_supplier text default null, p_lot text default null, p_expiry date default null, p_notes text default null
) returns uuid language plpgsql as $$
declare v_uid uuid := auth.uid(); v_id uuid;
begin
  if v_uid is null then raise exception 'Sesión no válida'; end if;
  insert into public.feed_purchases
    (user_id, feed_type_id, purchase_date, quantity_kg, total_price, supplier, lot, expiry_date, notes)
  values (v_uid, p_feed_type_id, p_date, p_quantity_kg, p_total_price, p_supplier, p_lot, p_expiry, p_notes)
  returning id into v_id;
  insert into public.feed_inventory_movements (user_id, feed_type_id, movement_date, movement_type, quantity_kg, purchase_id, notes)
  values (v_uid, p_feed_type_id, p_date, 'compra', p_quantity_kg, v_id, p_notes);
  return v_id;
end $$;

-- ---------- anular compra: contra-asiento, sin borrar nada ----------
create or replace function public.void_feed_purchase(p_purchase_id uuid, p_reason text default null)
returns void language plpgsql as $$
declare v_uid uuid := auth.uid(); p public.feed_purchases%rowtype;
begin
  select * into p from public.feed_purchases where id = p_purchase_id and user_id = v_uid for update;
  if not found then raise exception 'Compra no encontrada'; end if;
  if p.voided_at is not null then raise exception 'La compra ya está anulada'; end if;
  update public.feed_purchases set voided_at = now() where id = p.id;
  insert into public.feed_inventory_movements (user_id, feed_type_id, movement_date, movement_type, quantity_kg, purchase_id, notes)
  values (v_uid, p.feed_type_id, current_date, 'ajuste', -p.quantity_kg, p.id, coalesce('Anulación de compra: ' || p_reason, 'Anulación de compra'));
end $$;

-- ---------- consumo diario: un registro por lote, pienso y día; editarlo contra-asienta el anterior ----------
create or replace function public.record_feed_consumption(
  p_group_id uuid, p_feed_type_id uuid, p_date date, p_grams_per_hen numeric, p_total_kg numeric, p_notes text default null
) returns uuid language plpgsql as $$
declare v_uid uuid := auth.uid(); c public.feed_consumption%rowtype; v_mov uuid; v_id uuid; v_exists boolean;
begin
  if v_uid is null then raise exception 'Sesión no válida'; end if;
  select * into c from public.feed_consumption
   where group_id = p_group_id and feed_type_id = p_feed_type_id and consumption_date = p_date and user_id = v_uid for update;
  v_exists := found; -- FOUND se reinicia con cada INSERT; se guarda aquí
  if v_exists then
    insert into public.feed_inventory_movements (user_id, feed_type_id, movement_date, movement_type, quantity_kg, notes)
    values (v_uid, c.feed_type_id, p_date, 'ajuste', c.total_kg, 'Corrección de consumo del ' || p_date);
  end if;
  if p_total_kg > 0 then
    insert into public.feed_inventory_movements (user_id, feed_type_id, movement_date, movement_type, quantity_kg, notes)
    values (v_uid, p_feed_type_id, p_date, 'consumo', -p_total_kg, p_notes) returning id into v_mov;
  end if;
  if v_exists then
    update public.feed_consumption
       set grams_per_hen = p_grams_per_hen, total_kg = p_total_kg, movement_id = v_mov, notes = p_notes
     where id = c.id returning id into v_id;
  else
    insert into public.feed_consumption (user_id, group_id, feed_type_id, consumption_date, grams_per_hen, total_kg, movement_id, notes)
    values (v_uid, p_group_id, p_feed_type_id, p_date, p_grams_per_hen, p_total_kg, v_mov, p_notes) returning id into v_id;
  end if;
  return v_id;
end $$;

-- ---------- borrar un consumo: devuelve el pienso al stock con un ajuste ----------
create or replace function public.delete_feed_consumption(p_id uuid)
returns void language plpgsql as $$
declare v_uid uuid := auth.uid(); c public.feed_consumption%rowtype;
begin
  select * into c from public.feed_consumption where id = p_id and user_id = v_uid for update;
  if not found then raise exception 'Consumo no encontrado'; end if;
  if c.total_kg > 0 then
    insert into public.feed_inventory_movements (user_id, feed_type_id, movement_date, movement_type, quantity_kg, notes)
    values (v_uid, c.feed_type_id, c.consumption_date, 'ajuste', c.total_kg, 'Eliminación de consumo del ' || c.consumption_date);
  end if;
  delete from public.feed_consumption where id = c.id;
end $$;

-- ---------- ajustes y pérdidas manuales ----------
create or replace function public.record_feed_adjustment(
  p_feed_type_id uuid, p_date date, p_kind text, p_quantity_kg numeric, p_notes text default null
) returns uuid language plpgsql as $$
declare v_uid uuid := auth.uid(); v_id uuid; v_kg numeric;
begin
  if v_uid is null then raise exception 'Sesión no válida'; end if;
  if p_kind not in ('ajuste', 'perdida') then raise exception 'Tipo no válido'; end if;
  if p_quantity_kg = 0 then raise exception 'La cantidad no puede ser 0'; end if;
  v_kg := case when p_kind = 'perdida' then -abs(p_quantity_kg) else p_quantity_kg end;
  insert into public.feed_inventory_movements (user_id, feed_type_id, movement_date, movement_type, quantity_kg, notes)
  values (v_uid, p_feed_type_id, p_date, p_kind::inventory_movement_type, v_kg, p_notes) returning id into v_id;
  return v_id;
end $$;

-- Integridad entre propietarios en las tablas nuevas.
create trigger owner_group before insert or update on public.feed_consumption
  for each row execute function public.assert_same_owner('chicken_groups', 'group_id');
create trigger owner_feed before insert or update on public.feed_consumption
  for each row execute function public.assert_same_owner('feed_types', 'feed_type_id');
create trigger owner_feed before insert or update on public.chicken_groups
  for each row execute function public.assert_same_owner('feed_types', 'feed_type_id');
