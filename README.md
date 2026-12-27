# Trader Bot 27

Paquete web/PWA para análisis técnico y seguimiento de señales.

## Archivos principales
- `index.html`: interfaz.
- `app.js`: descarga de datos, indicadores, señal indicativa y estadísticas.
- `styles.css`: diseño adaptable a PC y Android.
- `manifest.json`, `sw.js`, `icon.svg`: instalación PWA y caché.

## Instalación en GitHub Pages
1. Descarga y descomprime el ZIP.
2. Sube el contenido de la carpeta `Trader-Bot-27` a la raíz del repositorio GitHub.
3. Acepta reemplazar `index.html`, `app.js`, `styles.css`, `manifest.json`, `sw.js` e `icon.svg`.
4. Espera la publicación de GitHub Pages.
5. En el navegador, fuerza una recarga o borra los datos del sitio si aparece la versión antigua.

## Datos de mercado
La versión incluye integración directa desde el navegador con Twelve Data. Se requiere una API key de Twelve Data y los límites dependen del plan del proveedor. La clave queda guardada en localStorage del navegador: no es un método seguro para una web pública. Para uso público debe implementarse un backend/proxy que proteja la clave.

## Estadísticas
Las señales CALL/PUT pueden registrarse y luego marcarse manualmente como Acierto o Fallo tras comprobar el resultado en el broker. La efectividad se calcula como:
`aciertos / (aciertos + fallos) * 100`
Las señales pendientes no entran en el cálculo. Los datos quedan en el almacenamiento local del navegador y pueden exportarse a CSV. No se sincronizan entre PC y Android.

## Brokers
- IQ Option: esta aplicación no integra una API oficial de ejecución ni envía órdenes. Se usa como analizador externo y registro manual.
- MetaTrader 5: la integración de ejecución requiere un componente local para Windows, una cuenta demo de un broker compatible y pruebas adicionales. No está habilitada en esta versión.

## Alcance y advertencias
- No contiene OpenAI ni requiere una API de OpenAI.
- Las señales son heurísticas basadas en indicadores, no un sistema de predicción garantizado ni asesoría financiera.
- La latencia mostrada mide el tiempo de respuesta HTTP de Twelve Data, no la latencia de ejecución del broker.
- La última vela puede estar en formación; comprueba el cierre y el horario del broker antes de evaluar el resultado.
- Usar primero en demo.
