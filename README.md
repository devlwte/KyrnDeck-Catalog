# Catálogo de KyrnDeck

`catalog.json` es el índice de aplicaciones que KyrnDeck muestra para descargar. Cada entrada identifica una versión concreta y apunta a su carpeta bajo `apps`. Esa carpeta contiene el código fuente, el manifiesto, las versiones fijadas de npm y las instrucciones de uso.

Para preparar una actualización, cambia primero el código y la versión de la aplicación. Después actualiza la ficha del catálogo y revisa que el identificador, la versión y las dependencias coincidan con su manifiesto. En `source.files`, registra la ruta relativa, el tamaño en bytes y el SHA-256 de cada archivo tal como se guardará en Git.

KyrnDeck lee el catálogo público, descarga los archivos de la aplicación que eliges, comprueba sus hashes y arma un ZIP. Puedes extraerlo y seleccionar esa carpeta en el instalador de aplicaciones del host.
