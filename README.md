# Trader Bot 27 Pro (Vanilla JS + PWA — Estructura Plana en Raíz)

Todos los archivos del proyecto están en el directorio raíz para facilitar su subida directa a GitHub y publicación en GitHub Pages.

## Archivos en raíz
* `index.html`, `styles.css`, `manifest.json`, `sw.js`, `icon.svg`, `.gitignore`, `README.md`
* `app.js` — Controlador UI, controles Manual/Auto excluyentes, aislamiento por `sessionId`, contador y cambio sugerido
* `markets.js` — Estado `ABIERTO` / `CERRADO / OTC`, referencia bancaria y reapertura (`America/Santiago`)
* `twelvedata.js` — Cliente Twelve Data con caché corta y degradación limpia
* `indicators.js`, `priceAction.js`, `candles.js`, `stats.js`, `consensus.js`, `worker.js` — Motor multiestrategia en 4 capas + Web Worker
* `audit.js` — Registro previo al cierre y auditoría inmutable (`ACIERTO` / `FALLO` / `DOJI`)
* `run-tests.mjs` — Prueba unitaria rápida en Node (`node run-tests.mjs`)
