# Trader Bot 27 Pro (v1.6.9 — Android PWA)

Analizador multi-activo para Android (PWA) con motor original, selector efectivo de modo (`Original blindado` vs. `Adaptativo`), umbral estricto sin aproximación forzada y reseteo limpio de análisis al cambiar de modo.

## Novedades de la v1.6.9
* **Disparo 1 segundo antes del cierre:** tanto en el botón manual programado como en modo `Auto: ON` (`candle_close`), el disparo ocurre exactamente **1 segundo antes** de que cierre la vela para darte tiempo de operar en el broker.
* **Registro del cierre efectivo real de Twelve Data (~2.2 s después):** el valor previo al cierre **no se guarda como referencia estadística**. Tras consolidar el cierre, la app consulta Twelve Data, actualiza el **Hero**, el snapshot y el `refClosePrice` real del trade (`closeConfirmed: true`) para que la estadística contra la siguiente vela sea 100% precisa.
