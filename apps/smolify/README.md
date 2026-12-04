# Smolify

Smolify sirve para reducir el peso de varias fotos o ilustraciones sin perder de vista el resultado. Añade archivos, elige cómo quieres procesarlos y compara la salida con el original arrastrando la línea sobre la imagen. La app indica cuánto pesa cada versión y permite descargar los resultados uno por uno.

## Instalar en KyrnDeck

Descarga y extrae la carpeta `smolify`. En **Home → Instalar aplicación**, selecciona la carpeta que contiene `manifest.json`. Revisa el paquete y después el plan de dependencias. Kyrn CLI instala Sharp 0.35.5 y su binario para Windows x64 con scripts de npm desactivados.

Cuando termine, abre Smolify desde Home. También puedes entrar a `app://smolify/`.

## Elegir una compresión

- **Optimizar sin pérdida** intenta reducir el peso sin degradar visualmente la imagen. Si el resultado no es más pequeño, Smolify conserva el archivo original.
- **Búsqueda avanzada en PNG** prueba varios filtros, una paleta y una pasada intermedia por WebP. Solo usa una salida PNG más pequeña si conserva los píxeles, las dimensiones y la orientación. Admite PNG de 8 bits de una sola imagen y hasta 12 megapíxeles.
- **JPEG, WebP y PNG** son conversiones explícitas. JPEG y WebP permiten ajustar la calidad. En JPEG, las áreas transparentes se rellenan de blanco. En una animación, la conversión usa el primer cuadro.

Smolify abre JPEG, PNG, WebP, AVIF y GIF. Un lote admite hasta 64 imágenes o 256 MB en total, con un máximo de 40 MB y 40 megapíxeles por imagen. Los archivos se procesan en el equipo mediante el servidor que KyrnDeck inicia para la app.

## Código fuente

`app.mjs` registra las rutas y llama a Sharp. `index.html`, `studio.css` y `studio.js` forman la interfaz. `manifest.json` describe el paquete para KyrnDeck y `package-lock.json` fija las versiones que instala Kyrn CLI.
