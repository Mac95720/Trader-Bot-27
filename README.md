# Trader Bot 27 Pro (v1.6.11 — Android PWA)

## Novedades de la v1.6.11
* **Confirmación doble de cierre (t y t+1):** tras el disparo adelantado (1 s antes), se confirma el cierre efectivo de la vela `t` en el Hero, snapshot y `refClosePrice` del trade, y se programa una segunda verificación al cierre de `t+1` para registrar el resultado real (`ACIERTO` / `FALLO` / `DOJI`) y su delta en la estadística.
* **Mantiene v1.6.10:** filtro estricto de Doji (6% del rango + umbral por temporalidad/activo) y disparo adelantado de 1 segundo.
