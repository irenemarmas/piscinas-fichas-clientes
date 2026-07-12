# Mis Piscinas

App personal offline para gestionar fichas de mantenimiento de piscinas. Sin cuentas, sin nube: todo se guarda en el propio móvil (IndexedDB).

## Probarla ahora mismo (ordenador)

```
cd piscinas-app
python3 -m http.server 8934
```

Abre `http://localhost:8934` en el navegador.

## Instalarla en el móvil Android (uso real)

Necesitas que el navegador del móvil pueda abrir estos archivos una vez por HTTPS para poder "instalarla". Después de esa primera vez, funciona 100% sin internet.

Opción más simple, sin cuentas ni conocimientos técnicos:

1. Ve a [app.netlify.com/drop](https://app.netlify.com/drop) desde el ordenador.
2. Arrastra la carpeta `piscinas-app` completa a la página.
3. Te dará una URL (tipo `algo.netlify.app`). Ábrela en Chrome del móvil.
4. Menú de Chrome (⋮) → "Añadir a pantalla de inicio" / "Instalar app".
5. Ya tienes el icono en tu móvil como una app normal. A partir de ahí no necesita internet.

(También puedes usar GitHub Pages si ya lo usas para otras cosas.)

## Copia de seguridad (exportar / importar)

En la pantalla principal, arriba a la derecha, hay dos botones:
- 📤 **Exportar**: descarga un archivo `.json` con todas tus piscinas (incluidas las fotos). Guárdalo en Google Drive, email a ti mismo, etc.
- 📥 **Importar**: restaura las piscinas desde un archivo exportado antes. Útil si cambias de móvil, desinstalas la app o quieres pasar los datos a otro dispositivo.

Los datos viven solo en ese navegador/móvil, así que:
- No borres nunca datos de navegación/almacenamiento de Chrome para este sitio.
- Haz una exportación de vez en cuando (por ejemplo, una vez al mes) y guarda el archivo en un sitio seguro, ya que es tu única copia de seguridad.

## Guardar una ficha

Cada campo se guarda automáticamente según lo vas rellenando (no hace falta pulsar nada). Aun así, al final de cada ficha hay un botón **💾 Guardar ficha** que confirma el guardado, muestra un aviso y te devuelve al listado — úsalo cuando quieras estar seguro de que todo ha quedado guardado antes de irte.
