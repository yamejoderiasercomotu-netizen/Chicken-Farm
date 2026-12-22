import { expect, type Page } from '@playwright/test'

/** Espera a que la base local esté abierta (el wasm tarda unos segundos la primera vez). */
export async function openApp(page: Page, path = '/') {
  await page.goto(path)
  await expect(page.locator('main h1').first()).toBeVisible({ timeout: 60_000 })
}

/** Ejecuta SQL en la base local de la página (solo existe en el build E2E). */
export async function sql(page: Page, statements: string) {
  await page.evaluate(async (q) => {
    const w = window as unknown as { __cfm: { getDb: () => Promise<{ exec: (s: string) => Promise<unknown> }> } }
    await (await w.__cfm.getDb()).exec(q)
  }, statements)
}

/** Un lote en puesta con pienso comprado y cama iniciada hace 20 días, y 15 días de huevos. */
export const SEED = `
  insert into feed_types (id, user_id, name, bird_type) values ('00000000-0000-4000-8000-0000000000f1', auth.uid(), 'Pienso ponedoras', 'ponedoras');
  insert into chicken_groups (id, user_id, name, breed, breed_profile, hen_count, birth_date, status, farm_type, bird_type, feed_type_id, feed_grams_per_hen, feed_min_grams, feed_max_grams)
    values ('00000000-0000-4000-8000-0000000000a1', auth.uid(), 'Gallinero principal', 'ISA Brown', 'hibrida_comercial', 10, current_date - 300, 'produccion', 'campera', 'ponedoras',
            '00000000-0000-4000-8000-0000000000f1', 120, 100, 130);
  insert into chickens_history (user_id, group_id, change_date, delta, reason, count_after, notes)
    values (auth.uid(), '00000000-0000-4000-8000-0000000000a1', current_date - 300, 10, 'incorporacion', 10, 'Alta del lote');
  insert into egg_collections (user_id, group_id, collection_date, collected, broken, defective, for_consumption, for_sale)
    select auth.uid(), '00000000-0000-4000-8000-0000000000a1', current_date - i, 7 + (i % 3), 0, 0, 5, 0 from generate_series(1, 15) i;
  select record_feed_purchase('00000000-0000-4000-8000-0000000000f1', current_date - 20, 50, 40, null, 'L1', current_date + 10, null);
  insert into coop_config (user_id, group_id, area_m2, floor_type, thickness_cm, renewal_days, min_days_for_compost, litter_start_date, carbon_material_id, nitrogen_material_id)
    values (auth.uid(), '00000000-0000-4000-8000-0000000000a1', 8, 'tierra', 10, 30, 60, current_date - 20,
            (select id from bedding_materials where kind = 'paja' limit 1), (select id from bedding_materials where kind = 'deyecciones' limit 1));
  insert into bedding_additions (user_id, group_id, material_id, addition_date, quantity_kg, moisture_pct, notes)
    values (auth.uid(), '00000000-0000-4000-8000-0000000000a1', (select id from bedding_materials where kind = 'paja' limit 1), current_date - 20, 30, 12, 'Cama inicial');
`
