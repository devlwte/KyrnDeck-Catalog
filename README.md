# Catálogo de KyrnDeck

`catalog.json` es el índice de aplicaciones que KyrnDeck muestra para descargar. Cada entrada identifica una versión concreta y apunta a su carpeta bajo `apps`. Esa carpeta contiene el código fuente, el manifiesto, las versiones fijadas de npm y las instrucciones de uso.

Para preparar una actualización, cambia primero el código y la versión de la aplicación. Después actualiza la ficha del catálogo y revisa que el identificador, la versión y las dependencias coincidan con su manifiesto.

Por ahora, KyrnDeck arma un ZIP con los archivos de la carpeta que eliges. Puedes extraerlo y seleccionar esa carpeta en el instalador de aplicaciones del host. El repositorio queda preparado para sustituir ese paso por un descargador de carpetas Git cuando se defina su contrato.
