# Pruebas

| Nivel | Dónde | Qué cubre | Ejecutar |
|---|---|---|---|
| Unitarias (dominio) | `tests/unit` | Fórmulas de puesta, pienso/inventario, nutrición, balance C/N y compost, generación/sincronización del calendario, costes | `npm test` |
| Integración (base real) | `tests/integration` | Los repositorios de la app contra **Postgres (PGlite) con las migraciones reales**: arranque, lotes, huevos, inventario inmutable, consumo, análisis, cama, calendario (recurrencia, posponer, idempotencia), copia de seguridad y restauración | `npm test` |
| E2E (navegador real) | `tests/e2e` | Chromium móvil 360 px contra la app real y su base en IndexedDB: arranque vacío, 8 pantallas sin errores ni desbordes, barra de 7 secciones, persistencia al recargar, calendario, copia → borrar → restaurar, rechazo de archivo inválido, bloqueo de segunda pestaña, **arranque sin conexión** | `npm run test:e2e` |

Los E2E usan un build con `VITE_E2E=1`, que expone un gancho para sembrar datos de prueba; el build de producción no lo incluye.

## Qué NO está probado
- **Dispositivos reales** (iOS Safari, Android Chrome distintos): solo Chromium emulando un Pixel 7. En particular el comportamiento de almacenamiento persistente y la expulsión de datos en iOS.
- Instalación de la PWA desde un hosting HTTPS real (se prueba el service worker y el arranque sin conexión en `localhost`).
- Rendimiento con años de datos (miles de registros): no medido.
- Rangos nutricionales, coeficientes de deyecciones y curvas de puesta: escritos desde conocimiento general y marcados como estimación; no contrastados con las guías oficiales.
- Migraciones futuras sobre datos reales de usuario: el mecanismo existe y se prueba con las migraciones actuales, pero no hay aún ninguna migración sobre una base ya poblada.
