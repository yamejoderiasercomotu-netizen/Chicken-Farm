# Seguridad y privacidad

## Modelo
- **Sin servidor, sin cuentas, sin red:** la app no hace peticiones a ningún servicio (CSP `connect-src 'self'`). Los datos no salen del dispositivo. No hay claves ni secretos en el código.
- Quien tenga acceso al dispositivo desbloqueado y al navegador puede ver los datos: no hay contraseña en la app. Protege el dispositivo (bloqueo de pantalla). Las copias de seguridad **no están cifradas**: guárdalas donde guardarías cualquier dato personal.
- Integridad: restricciones `check`, claves foráneas y triggers en la propia base (el inventario es un libro inmutable con contraasientos). La validación de formularios (Zod) es una capa adicional, no la única.
- XSS: React escapa por defecto; no hay `dangerouslySetInnerHTML`, `innerHTML` ni `eval` en el código de la app (la librería PGlite contiene `eval` en rutas que la app no usa; la CSP, sin `unsafe-eval`, los bloquearía y los E2E pasan con ella activa). CSP: `script-src 'self' 'wasm-unsafe-eval'` (el segundo es imprescindible para ejecutar la base de datos WebAssembly; no habilita `eval` de JavaScript).
- Exportaciones CSV: se neutralizan celdas que empiezan por `= + - @` (inyección de fórmulas).
- Restaurar una copia: se valida el archivo en una base temporal **antes** de tocar los datos actuales; si no es válido, no se modifica nada.
- Doble pestaña: Web Locks impide abrir la misma base en dos pestañas a la vez (corrompería el almacenamiento). Solo disponible en HTTPS/localhost.
- Dependencias: `npm audit --omit=dev` sin vulnerabilidades conocidas en la última revisión.

## Riesgos propios del almacenamiento local
- **Pérdida de datos**: borrar datos del sitio, desinstalar la PWA, modo privado, o que el navegador libere espacio si no concede almacenamiento persistente. La pantalla «Copia de seguridad» muestra si está concedido y permite solicitarlo.
- iOS/Safari puede borrar datos de sitios sin uso durante semanas si la app no está instalada en la pantalla de inicio.
- Los datos están ligados al dominio/IP desde el que se abrió la app.

## Si algún día se añade un servidor o IA
La clave del proveedor nunca puede ir en el cliente: haría falta un backend que la guarde, exija autenticación, limite uso y valide la respuesta del modelo como dato no fiable.
