# Publicar la app (solo el código)

La app es estática: no hay backend. `npm run build` genera `dist/`. Súbela a un hosting estático **con HTTPS** (necesario para instalarla como app y para el modo sin conexión):

1. `npm run build`
2. Sube `dist/` (Netlify Drop, Cloudflare Pages, GitHub Pages, Vercel…).
3. Configura **fallback a `index.html`** para las rutas (`/pienso`, `/cama`…). En Netlify: archivo `_redirects` con `/* /index.html 200`.
4. (Recomendado) Cabeceras: `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, `Content-Security-Policy: frame-ancestors 'none'`.
5. Abre la URL en el móvil → «Añadir a pantalla de inicio».

## Qué se guarda y dónde
Todo en IndexedDB del navegador del dispositivo (`cfm-local`). El hosting nunca recibe tus datos. Cada **dirección** (dominio) tiene su propia base: si cambias de dominio, empiezas vacío → exporta antes y restaura después.

## Actualizaciones
El service worker actualiza la app solo (`autoUpdate`). Las migraciones de base de datos nuevas se aplican automáticamente al abrir la app con la nueva versión, conservando tus datos.

## Copias de seguridad
Menú «Copia de seguridad» → «Descargar copia». Guarda el archivo fuera del dispositivo. La app avisa en el inicio si hace más de 14 días de la última copia.
