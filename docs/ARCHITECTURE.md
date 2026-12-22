# Arquitectura

## Elección de stack
**Vite + React 19 + TypeScript (estricto)**, no Next.js: la app es una SPA/PWA 100 % cliente (sin servidor ni SSR). Menos piezas, build estático, despliegue en cualquier hosting.
Tailwind v4 (tokens en `src/index.css`), TanStack Query, React Router, React Hook Form + Zod, Recharts, `write-excel-file`. Calendario propio (rejilla mensual + agenda) en vez de FullCalendar: las necesidades (mes, agenda, filtros) cubren con poco código y sin una dependencia pesada.

## Capas
```
src/domain/*      Lógica pura y determinista (sin React, sin red). Toda la matemática. Probada en tests/unit.
src/data/*        Tipos, esquemas Zod, repositorios y base local (data/local). Traduce errores a español.
src/services/*    Estado del análisis por foto (no disponible).
src/features/*    Pantallas y hooks que unen datos + dominio.
src/data/migrations  Migraciones SQL (esquema, restricciones, triggers, funciones).
```
Regla: **un número que se muestra sale de `src/domain`**. Las pantallas solo formatean.

## Datos: Postgres local (PGlite)
La base es **Postgres real compilado a WebAssembly (PGlite)**, persistido en IndexedDB (`idb://cfm-local`). Se eligió frente a una base clave-valor porque permite reutilizar tal cual el esquema, las restricciones, los triggers y las funciones SQL ya validadas, y probarlas con Postgres de verdad.
- `src/data/migrations/*.sql`: única fuente del esquema. Se embeben en el build y se aplican al abrir la app, en orden y una sola vez (`app_meta.migrations`). Una versión nueva con migraciones nuevas migra los datos existentes.
- `src/data/local/pg.ts`: abre la base, crea los esquemas `auth`/`storage` mínimos que las migraciones referencian, crea el **usuario local único** (su alta dispara los ajustes y materiales de referencia), fija la zona horaria del dispositivo (para `current_date`), copia de seguridad (`dumpDataDir`/`loadDataDir`) y el bloqueo multi-pestaña.
- `src/data/local/client.ts`: mini constructor de consultas (`from/select/eq/order/insert/update/delete/upsert/single/rpc`) sobre la base. Mantiene la forma de las consultas de los repositorios. Los tipos salen como en una API REST (numéricos como `number`, fechas como texto ISO).
- Inventario de pienso: libro de movimientos **inmutable** (compra/consumo/ajuste/pérdida) con contraasientos. Operaciones de varios pasos como funciones SQL atómicas (`record_feed_purchase`, `record_feed_consumption`, `start_new_litter`, `complete_calendar_event`…).
- RLS sigue definido en las migraciones, pero no actúa (un solo usuario, conexión propietaria): la protección es el aislamiento del navegador, no la base.

## Calendario inteligente
`generateEvents` (puro) convierte el estado de la granja en eventos deseados con una **clave de ciclo**; `planSync` los compara con los guardados. `CalendarSync` (montado en el Layout) aplica el plan solo cuando todos los datos han cargado sin error. Lo completado/pospuesto/manual no se toca. Detalle en `docs/formulas.md` §6.

## Funcionamiento sin conexión
La app **no necesita red**: datos y lógica son locales. El service worker (`vite-plugin-pwa`) precachea el código y la base de datos (~16 MB sin comprimir) en la primera visita por HTTPS; después arranca sin conexión (probado en E2E). Las consultas y escrituras usan `networkMode: 'always'`.

## Rendimiento
Rutas con `lazy` y fragmentos manuales (`charts`, `supabase`, `framework`): el paquete de entrada es ~190 kB (60 kB gzip); Recharts (~470 kB) solo se descarga al abrir pantallas con gráficas.

## Límites (a propósito)
- Un único usuario y un único dispositivo/navegador por base: sin sincronización entre dispositivos (se traspasa con copia de seguridad).
- Sin notificaciones push ni correo: los avisos se ven al abrir la app. Las tablas `notifications` y `manure_estimates` existen pero no se usan.
- Análisis por foto: no disponible (necesitaría servidor con IA).
- Si en el futuro se quisiera volver a un backend (Supabase u otro), los repositorios (`src/data/repositories.ts`) son la única capa que habría que sustituir; el esquema SQL ya es compatible con Postgres.
