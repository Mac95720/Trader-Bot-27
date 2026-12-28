# Trader Bot 27

PWA estática para GitHub Pages. Analiza pares Forex, muestra velas dinámicas y evalúa automáticamente una predicción cuando cierra la vela siguiente a la vela de referencia.

## Archivos
- `index.html`: interfaz adaptable a Android y PC.
- `styles.css`: estilos responsivos.
- `app.js`: actualización del gráfico, conexión al proveedor, ciclo de predicción, estadísticas y sonidos.
- `core.js`: indicadores técnicos y reglas de evaluación, sin dependencias de interfaz.
- `manifest.json`, `manifest.webmanifest`, `sw.js`, `icon.svg`: instalación PWA y caché.
- `tests/core.test.cjs`: pruebas de cálculos principales.

## Publicar en GitHub Pages
1. Descarga el ZIP y descomprímelo.
2. Sube el contenido de esta carpeta a la raíz de `Mac95720/Trader-Bot-27`, reemplazando los archivos de la aplicación.
3. Espera la publicación de GitHub Pages y recarga la aplicación. Si se muestra una versión antigua, cierra la PWA y fuerza la recarga para actualizar el service worker.

## Datos de mercado
Se usa Twelve Data desde el navegador. La plataforma ofrece un plan Basic gratuito (actualmente 8 créditos/minuto y 800 solicitudes/día), sujeto a límites y disponibilidad por símbolo. No se requiere OpenAI ni una API de pago o suscripción. **Licencia importante:** el plan Basic es para uso personal/interno; Twelve Data indica que si los datos se muestran a usuarios externos, clientes o al público desde una web/app, puede requerirse un plan comercial. GitHub Pages es público: verifica las condiciones del proveedor antes de compartir la página. El usuario debe obtener su propia clave gratuita en https://twelvedata.com/ y guardarla al final de la aplicación. La clave queda en `localStorage` de ese navegador; no es un secreto seguro en una aplicación pública.

El gráfico consulta datos automáticamente cada 30 segundos. Esta actualización no ejecuta el análisis. Solo el botón **ANALIZAR** inicia una evaluación. El proveedor puede entregar datos retrasados o incompletos; verifica la hora y el precio de tu broker.

## Predicciones y estadísticas
- Solo puede existir una predicción pendiente.
- La referencia es la última vela completamente cerrada al momento de pulsar ANALIZAR.
- Se espera el cierre de la vela inmediatamente siguiente. CALL acierta si su cierre es superior al cierre de referencia; PUT acierta si es inferior; un cierre igual se registra como empate.
- Los resultados se registran automáticamente. La efectividad es `aciertos / (aciertos + fallos) * 100`; los empates no entran en el denominador.
- El historial y la predicción activa se guardan en el almacenamiento local del dispositivo. No se sincronizan entre Android y PC.
- Se emiten sonidos distintos para aciertos y fallos; el sonido puede depender de los permisos del navegador.

## Seguridad y alcance
No ejecuta órdenes, no guarda credenciales de IQ Option/MetaTrader 5 y no opera con dinero real. CALL/PUT son indicaciones para operaciones manuales en una cuenta demo. Los indicadores y reglas son heurísticos, no garantizan resultados ni constituyen asesoría financiera.

## Pruebas
Con Node.js 18 o superior:

```bash
node tests/core.test.cjs
```
