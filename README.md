# Trader Bot 27 Pro (v1.6.8 — Android PWA)

Analizador multi-activo para Android (PWA) con motor original, selector efectivo de modo (`Original blindado` vs. `Adaptativo`), umbral estricto sin aproximación forzada y reseteo limpio de análisis al cambiar de modo.

## Novedades de la v1.6.8
* **Análisis manual programado a una sola vela:** al pulsar **Analizar vela actual**, el botón se deshabilita y muestra la cuenta regresiva (`Disparo en Xs`) hasta el cierre de la vela actual; dispara `analyzeNow()` una sola vez sin quedar en bucle automático.
* **Desbloqueo con Reset:** pulsar **Limpiar** (reset) cancela cualquier cuenta regresiva manual pendiente y restaura el botón manual.
* **Sincronización con Auto:** al activar **Auto: ON**, el botón manual se deshabilita (`Auto activo`); al pasar a **Auto: OFF**, vuelve a su estado normal.
