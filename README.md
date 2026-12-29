# Trader Bot 27 Pro (v1.6.7 — Android PWA)

Analizador multi-activo para Android (PWA) con motor original, selector efectivo de modo (`Original blindado` vs. `Adaptativo`), umbral estricto sin aproximación forzada y reseteo limpio de análisis al cambiar de modo.

## Novedades de la v1.6.7
* **Activación al cierre real de vela:** al llegar el temporizador a `00:00`, además del contador regresivo en el botón manual (`Analizar en 5s`), se dispara una consulta real a Twelve Data (con 1.2 s de margen para que consolide el cierre) para evaluar señales anteriores contra el cierre real (`ACIERTO` / `FALLO` / `DOJI`) y registrar el nuevo cierre.
* **Mantiene v1.6.6:** contador regresivo en botón manual, ícono con nombre completo, histórico futuro cada 15 s y gráfico dinámico.
