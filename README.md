# Trader Bot 27 Pro (Vanilla JS + PWA)

Plataforma modular en **Vanilla JS (ES Modules)** lista para subir a GitHub y publicar en **GitHub Pages** (sin paso de compilación), con motor multiestrategia de 4 capas (**A. Técnico**, **B. Price Action**, **C. Patrones de velas con contexto**, **D. Estadístico**), auditoría inmutable de predicciones (`ACIERTO` / `FALLO` / `DOJI`), aislamiento estricto de ciclos por `sessionId`, controles mutuamente excluyentes (Manual vs. Auto) y conexión a **Twelve Data**.

## Estructura del repositorio
* `index.html`, `styles.css`, `manifest.json`, `sw.js`, `icon.svg`
* `src/data/twelvedata.js` — Cliente Twelve Data con caché corta y degradación limpia
* `src/data/markets.js` — Estado `ABIERTO` / `CERRADO` / `OTC`, banca por país/zona (`America/Santiago`) y estimación de reapertura
* `src/engine/indicators.js` — EMA (5, 9, 20, 21, 50, 100, 200), SMA, RSI (7, 14, 21), MACD/divergencias, Bollinger, ATR, ADX/DMI, Estocástico/Stoch RSI, CCI, Williams %R, Ichimoku, VWAP (si hay volumen), Momentum/ROC, SAR, Fibonacci, canales
* `src/engine/priceAction.js` — HH/HL/LH/LL, rupturas, falsas rupturas, retesteos, rechazos, oferta/demanda, liquidez/barridos, BOS/CHoCH, consolidaciones, impulsos/retrocesos, presión compradora/vendedora
* `src/engine/candles.js` — 16+ patrones de velas con ubicación, contexto y confirmación
* `src/engine/stats.js` — Probabilidades históricas, sesiones, activo/temporalidad, volatilidad, cuerpos/mechas, correlaciones y filtro de mercado
* `src/engine/consensus.js` — Motor multiestrategia ponderado + Web Worker (`src/engine/worker.js`)
* `src/engine/audit.js` — Registro previo al cierre y evaluación inmutable `ACIERTO` / `FALLO` / `DOJI`
* `src/ui/app.js` — Controles Manual/Auto excluyentes, cambio sugerido con cuenta regresiva, contador, explicabilidad y estadísticas
* `tests/run-tests.mjs` — Pruebas unitarias rápidas (Node) del motor y la auditoría

## Aviso importante
Ningún sistema garantiza el acierto de la siguiente vela. Los pares exóticos o fuera de horario bancario pueden presentar cotización OTC, menor liquidez o diferenciales distintos a los de un bróker.
