# IQ AI Trader — Android PWA

Aplicación instalable para análisis técnico educativo de Forex normal, con velas de 1 minuto y señales CALL / PUT / ESPERAR.

## Qué incluye
- Datos Forex de Twelve Data mediante endpoint `time_series`.
- EMA 9/21, RSI 14, MACD, momentum y rango reciente de soporte/resistencia.
- Motor de señales local basado en reglas técnicas (no es IA predictiva).
- Actualización automática cada 2 minutos y botón de actualización manual.
- Registro local de señales y alerta sonora opcional.
- PWA instalable desde Chrome Android.

## Requisitos
- Cuenta gratuita en https://twelvedata.com/pricing y una API key personal.
- Publicar estos archivos en un sitio HTTPS (GitHub Pages, Netlify o servidor propio).
- El plan Basic indica 800 créditos API diarios. La app consulta cada 2 minutos (aprox. 720 consultas/día si permanece abierta todo el día). El uso real y los límites pueden cambiar según proveedor/endpoint.
- El streaming WebSocket completo para pares reales no está incluido en el plan Basic; por eso esta versión usa consultas REST periódicas. No es tick-a-tick.

## Instalar en Android
1. Descomprime el ZIP.
2. Publica el contenido completo de la carpeta en un hosting HTTPS. No basta con abrir `index.html` como archivo local para instalar la PWA.
3. En Android abre la URL publicada con Chrome.
4. Introduce tu API key y pulsa **Guardar y conectar**.
5. Menú ⋮ de Chrome → **Instalar aplicación** o **Añadir a pantalla de inicio**.

## Privacidad de la clave
La API key se guarda en `localStorage` del navegador de ese dispositivo y se envía directamente a Twelve Data desde el navegador. No se envía a un servidor propio. No compartas el sitio publicado con la clave incluida; cada usuario debe introducir su propia clave. Si el dispositivo es compartido, borra la clave y los datos del navegador al terminar.

## Limitaciones importantes
- La aplicación no inicia sesión ni se conecta a IQ Option y no ejecuta operaciones.
- Usa precios Forex normales; no replica instrumentos OTC ni garantiza igualdad exacta con la cotización de IQ Option.
- CALL/PUT son sesgos de indicadores y no garantizan resultados. Comprueba siempre el precio y la vela en la plataforma demo.
- No se ha probado con una API key real de tu cuenta; la primera conexión depende de tu clave y de los permisos/limites de Twelve Data.

## Archivos
- `index.html`: interfaz, cálculo técnico y conexión API.
- `manifest.webmanifest`: metadatos PWA.
- `sw.js`: caché básica para abrir la app.
- `icon.svg`: icono.
