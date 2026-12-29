# Trader Bot 27 Pro (v1.6.2 — Android PWA)

Analizador multi-activo para Android (PWA) con **motor original blindado**, contexto histórico en el **Hero** para apoyar la lectura de la vela futura, RSI configurable, vibración y audio diferenciado.

## Blindaje del motor original
* `price-action-engine.js`, cálculo de puntaje/RSI, umbrales de precisión (`rapido`, `balanceado`, `pro`, `quirurgico`), evaluación `ACIERTO` / `FALLO` / `DOJI` y disparo al cierre de vela se mantienen intactos.
* El bloque de contexto histórico en el Hero (`#heroContext`) es de lectura y apoyo visual; no altera el score ni la señal emitida.

## Novedades de la v1.6.2
* **Nuevo ícono diferenciador (`app/icon.svg`):** radar/escáner cuantitativo con vela central, anillo punteado y curva de impulso para distinguirlo de otros proyectos.
* **Documentación `README.md`** incluida en el paquete.

## Contexto histórico en el Hero
* **Cinta de velas (`#heroTape`):** últimas 16 velas coloreadas por cuerpo y altura relativa, con borde resaltado en la última cerrada.
* **Tendencia y conteo:** comparación de medias cortas (6) vs. largas (20) (`Alcista`, `Bajista`, `Lateral`) y balance `▲ / ▼ / ◈`.
* **Volatilidad:** rango porcentual promedio (`Baja`, `Media`, `Alta`).
* **Lectura de vela futura:** combina señal, momento y rechazo por mechas.

## Estructura del paquete
* `README.md`
* `app/index.html`
* `app/styles.css`
* `app/app.js`
* `app/price-action-engine.js`
* `app/manifest.json`
* `app/sw.js`
* `app/icon.svg`

## Instalación en Android (Chrome)
1. Descomprime el ZIP y aloja la carpeta `app/` en un servidor local o HTTPS (por ejemplo, GitHub Pages o servidor estático).
2. Abre la URL en Chrome para Android.
3. Toca **Instalar App** o el menú `⋮` → **Instalar aplicación**.
4. Ingresa tu API Key de Twelve Data en **🔑 API Key de Twelve Data** y toca **Conectar y probar**.

## Novedades de la v1.6.2
* **Motor adaptable opcional:** ajuste de umbrales según volatilidad histórica (ATR/rango) y sesgo de velas recientes, manteniendo el modo `Original blindado` por defecto.
* **Filtro de contexto y racha:** indicador de racha consecutiva y confluencia de tendencia/mechas en el Hero.

## Novedades de la v1.6.2
* **Modo adaptativo por defecto (`engineMode: 'adaptive'`):** aplica el ajuste dinámico de umbral por volatilidad y racha directamente sobre el motor original desde el primer análisis, manteniendo la opción `Original blindado` en Parámetros técnicos.

## Novedades de la v1.6.2
* **Score en el Hero:** reemplaza `Confluencia` por `Score` con barra proporcional al umbral activo.
* **Estadísticas arriba de RSI/Patrón:** `ACIERTO / FALLO / DOJI / % ACIERTO` se ubica justo debajo de los controles, antes de `RSI` y `Patrón / Acción del Precio`.
* **Paquete plano:** `README.md` y archivos de la app en la raíz del ZIP.
