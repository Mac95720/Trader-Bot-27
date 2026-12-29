# Trader Bot 27 Pro (v1.6.3 — Android PWA)

Analizador multi-activo para Android (PWA) con motor original, selector efectivo de modo (`Original blindado` vs. `Adaptativo`), umbral estricto sin aproximación forzada y reseteo limpio de análisis al cambiar de modo.

## Novedades de la v1.6.3
* **Umbral estricto (sin aproximación forzada):** solo emite `COMPRA` si `score >= threshold` o `VENTA` si `score <= -threshold`; en cualquier otro caso queda en `ESPERAR`.
* **Modo efectivo y persistente:** `engineMode` (`original` o `adaptive`) se guarda de inmediato en `bt27_params_v1` y en `bt27_engine_mode_v1`, y se aplica de forma real en el motor:
  * En `original`: usa el umbral base de precisión sin escalado por volatilidad ni bono por racha.
  * En `adaptive`: aplica el ajuste dinámico por volatilidad y racha sobre el umbral/score.
* **Reset automático al cambiar de modo:** al cambiar o guardar un modo distinto (`original` ↔ `adaptive`), limpia historial/estadísticas (`bt27_trades_v1`) y snapshot previo (`bt27_last_snap_v1`) para que los análisis reflejen únicamente el modo activo.
* **Paquete plano:** `README.md` y archivos de la app en la raíz del ZIP.
