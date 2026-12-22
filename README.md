# Chicken Farm Manager

Aplicación web (PWA) para gestionar un gallinero: lotes y previsión de puesta, recogida diaria de huevos, pienso (compras, consumo, existencias, costes), análisis nutricional de etiquetas, cama/paja/compost con balance C/N, calendario inteligente y panel de inicio. Interfaz en español.

**Funciona 100 % en tu dispositivo:** sin cuentas, sin servidor y sin conexión a internet una vez cargada. Los datos se guardan en una base de datos Postgres (PGlite, WebAssembly) dentro del navegador. **Haz copias de seguridad** (menú «Copia de seguridad»): si borras los datos del navegador o pierdes el móvil, se pierden.

**Principios:** los cálculos son funciones puras y probadas (`src/domain`), nunca los hace una IA; todo lo estimado se etiqueta como estimación (`docs/formulas.md`); no hay datos de ejemplo presentados como reales.

## Arranque (ordenador)

Requisitos: Node 22+.

```bash
npm install
npm run dev          # http://localhost:5173
```

No hay nada más que configurar: ni `.env`, ni Docker, ni base de datos externa.

## Probar en el móvil

**A) Misma red Wi‑Fi (rápido).** `npm run dev:lan` y abre en el móvil `http://<IP-de-tu-ordenador>:5173` (p. ej. `http://192.168.1.50:5173`). Si no carga, permite el puerto 5173 en el cortafuegos. Por HTTP el navegador **no instala la app ni funciona sin conexión**, y los datos quedan asociados a esa dirección (si cambia la IP, empiezas con una base vacía; usa la copia de seguridad para llevarte datos).

**B) HTTPS (para usarla de verdad en el móvil).** `npm run build` y sube la carpeta `dist/` a cualquier hosting estático con HTTPS (Netlify, Cloudflare Pages, GitHub Pages, Vercel…). Abre la dirección en el móvil y usa «Añadir a pantalla de inicio»: se instala y arranca sin conexión. Solo se aloja el código; **tus datos nunca salen del móvil**. La primera carga descarga ~5 MB (la base de datos) y se guarda para uso sin conexión. Ver `docs/DEPLOY.md`.

## Scripts

| Comando | Qué hace |
|---|---|
| `npm run dev` / `dev:lan` | Desarrollo (local / accesible desde la red) |
| `npm run build` / `preview` | Build de producción (con comprobación de tipos) y vista previa |
| `npm test` | Unitarias del dominio + integración de repositorios contra la base real (Vitest) |
| `npm run test:e2e` | E2E en Chromium contra la app real (Playwright) |
| `npm run check` | Tipos + lint + todos los tests |

## Módulos

| Ruta | Contenido | Lógica |
|---|---|---|
| `/` | Resumen, avisos, próximas acciones | `domain/eggs`, `domain/feed`, `domain/calendar` |
| `/gallinas` | Lotes, historial de altas/bajas, raza, edad | `domain/eggs` |
| `/huevos` | Recogida diaria, previsto vs real, exportar CSV/Excel | `domain/eggs` |
| `/pienso` | Tipos, compras, consumo, ajustes, existencias, previsión de agotamiento, costes | `domain/feed` |
| `/analisis` | Evaluación nutricional de una etiqueta (entrada manual) | `domain/nutrition` |
| `/cama` | Cama, paja, deyecciones estimadas, balance C/N, compostaje | `domain/compost` |
| `/calendario` | Eventos manuales y calculados, alertas, posponer/completar | `domain/calendar` |
| `/copia` | Exportar/restaurar todos los datos, estado del almacenamiento | `data/local/pg` |

## Limitaciones conocidas

- **Análisis por foto: no disponible.** Necesitaría un servidor con IA (y una clave que no debe vivir en el dispositivo). La entrada manual de la etiqueta evalúa igual.
- Los datos viven solo en un navegador de un dispositivo: no se sincronizan entre móvil y ordenador (se pueden pasar con la copia de seguridad).
- Sin notificaciones push: los avisos se ven al abrir la app.
- Rangos nutricionales, coeficientes de deyecciones y curvas de puesta son estimaciones a contrastar con la guía de tu estirpe o un agrónomo (`docs/formulas.md`).

Más: `docs/ARCHITECTURE.md`, `docs/SECURITY.md`, `docs/TESTING.md`, `docs/DEPLOY.md`.
