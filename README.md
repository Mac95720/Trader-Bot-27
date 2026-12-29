# Bot Trading 27 Pro • v1.0.0

Proyecto derivado de la base `v9.6.7` (aviso único de sonido y vibración pre-cierre con confirmación post-cierre silenciosa), ahora con identidad, almacenamiento y paleta visual propios para no confundirse con **Fx Pulse Signal Pro**.

## Qué incluye esta versión
- **Branding propio:** **Bot Trading 27 Pro** (`v1.0.0`) en `index.html`, `manifest.json`, `sw.js` y `README.md`.
- **Paleta diferenciada:** fondo violeta/índigo oscuro (`#0b0816`) con acentos violeta (`#a78bfa`), cian (`#22d3ee`), compra turquesa (`#2dd4bf`) y venta coral (`#fb7185`).
- **Aislamiento total:** nuevas claves `bt27_*` en `localStorage` y caché `bot-trading-27-pro-v1.0.0` para convivir sin chocar con Fx Pulse Signal Pro.
- **Stub para puente local PC:** incluye la función `emitSignalWebhook(payload)` en `app.js` (desactivada por defecto) lista para conectarse en el futuro a un script local en PC.
