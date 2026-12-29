# De Spotify a JDownloader

Pegas un enlace de Spotify (canción, álbum o lista pública) o escribes un cantante o una canción. La web busca cada tema en YouTube y te da un archivo `.dlc` para JDownloader. Para uso personal.

Tiene dos partes, las dos gratuitas:

- **La página** (`web/`), que se publica en GitHub Pages.
- **El motor** (`motor/worker.js`), que se publica en Cloudflare. Lee Spotify y busca en YouTube, porque el navegador no puede hacerlo por su cuenta. No necesita clave de Google.

## 1. Publicar la página en GitHub

1. Crea un repositorio público y vacío. Con una cuenta gratuita, Pages solo funciona en repositorios públicos.
2. En **Settings > Pages**, en **Source**, elige **GitHub Actions**.
3. Pulsa **uploading an existing file** (o **Add file > Upload files**), arrastra todo lo que hay en esta carpeta y pulsa **Commit changes**.
   - Si no ves `.github` en tu ordenador, activa los archivos ocultos (en Linux, Ctrl+H).
   - Si no se sube, usa **Add file > Create new file**, llámalo `.github/workflows/publicar.yml` y pega dentro el contenido de ese archivo.
4. En la pestaña **Actions**, espera a que "Publicar la web" salga en verde. La dirección aparece ahí: `https://TU-USUARIO.github.io/TU-REPOSITORIO/`.

**¿Ya tenías la versión anterior?** Sube estos archivos encima, en el mismo repositorio. La clave de Google ya no se usa: puedes borrarla.

## 2. Publicar el motor en Cloudflare

1. Crea una cuenta gratuita en <https://dash.cloudflare.com/sign-up>.
2. Entra en **Workers & Pages** y pulsa **Create application**.
3. Elige importar un repositorio de GitHub, da permiso solo al tuyo, selecciónalo y pulsa **Deploy**. El archivo `wrangler.jsonc` ya le dice qué publicar.
   - Otra forma, si te ofrece una plantilla **Hello World**: créala, pulsa **Edit code**, borra lo que haya, pega `motor/worker.js` y pulsa **Deploy**.
4. Copia la dirección que te da, terminada en `workers.dev`. Si la abres, debe responder `{"motor":"spotify-a-dlc"}`.

## 3. Unir las dos partes

Abre tu página, pulsa **Ajustes** y pega la dirección del motor. Se guarda en ese navegador.

Para no repetirlo en el móvil o en otro ordenador, escríbela también en `web/config.js`.

## Límites

- **Búsquedas:** no hay cuota de Google. Cloudflare da 100.000 peticiones gratuitas al día, y cada canción gasta una o dos. Si buscas muchísimo seguido, YouTube puede pedir que esperes un rato.
- **Listas de más de 100 canciones:** Spotify solo enseña las 100 primeras. Para el resto, selecciónalas en Spotify para ordenador, pulsa Ctrl+C y pégalas en la web.
- **Listas privadas:** no se pueden leer.
- El motor usa las páginas públicas de Spotify y YouTube Music, no sus API oficiales. Queda fuera de lo que permiten sus condiciones, y puede dejar de funcionar si las cambian.

## Qué recibe cada servicio

| Servicio | Qué recibe |
| --- | --- |
| Tu motor en Cloudflare | El identificador del enlace y lo que buscas |
| Spotify | El identificador del enlace |
| YouTube Music | Artista y título |
| JDownloader | Una clave al azar al publicar la página, nunca tus enlaces |

El motor solo atiende a páginas de `github.io`. Para que solo atienda a la tuya, cambia `PERMITIDAS` al principio de `motor/worker.js`.

## Si algo falla

- **Falta la firma de JDownloader:** en Actions, abre "Publicar la web" y pulsa **Run workflow**.
- **JDownloader no abre el `.dlc`:** usa **Copiar enlaces**. JDownloader los recoge si vigila el portapapeles.
- **Spotify o YouTube dan error siempre:** copia el mensaje; el arreglo suele ir en `motor/worker.js`.

Un `.dlc` no es secreto: quien tenga el archivo puede ver sus enlaces.
