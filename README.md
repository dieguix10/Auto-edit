# AutoCut AI

Editor de vídeo automático para todo tipo de contenido: viajes, redes, recuerdos, eventos, comida, deporte, producto o vídeos hablados. Eliges las tomas, mira y escucha cada una, monta con estructura y a ritmo de la música, y te deja retocarlo todo. Se procesa en el dispositivo.

Las decisiones técnicas y el plan por fases están en [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md).

## Publicarla como web

Cada cambio en `main` se comprueba, se compila y se guarda en la rama `gh-pages`, que es la que sirve GitHub Pages. No hay que hacer nada más. Si algún día no se publica, en **Settings › Pages** debe estar **Deploy from a branch**, rama `gh-pages`, carpeta `/ (root)`.

Con una cuenta gratuita, el repositorio tiene que ser público. Es público el código, no tus vídeos: se procesan en el móvil y no se suben.

Para publicarla en otro sitio, `npm run build:flat` deja en `dist-flat/` la web en archivos sueltos, que funciona en cualquier dirección.

La dirección es <https://dieguix10.github.io/Auto-edit/>. Para tenerla como app: en iPhone, Safari › Compartir › **Añadir a pantalla de inicio**; en Android, Chrome › menú › **Añadir a pantalla de inicio**.

Los proyectos se guardan en ese móvil. Si borras la app o los datos del navegador, se pierden.

## Empezar en Windows

Necesitas [Node.js](https://nodejs.org) 22 o posterior y Chrome o Edge.

```powershell
npm install
npm run web
```

Se abre en el navegador y ahí funciona todo el flujo, incluida la exportación a MP4.

Si un vídeo del iPhone no se puede leer, seguramente es HEVC. Graba con Ajustes › Cámara › Formatos › Más compatible, o prueba con otro navegador.

## Verla en el iPhone

**Rápido, con Expo Go.** `npm start` y escanea el código con la cámara. Podrás montar y previsualizar, pero no analizar ni exportar, porque Expo Go no incluye el motor propio. Si Expo Go avisa de que la versión del proyecto no es compatible, pasa a la opción siguiente.

**Completa, con el motor de vídeo.** Necesitas una cuenta gratuita de Expo y una de pago de Apple Developer.

1. Cambia `bundleIdentifier` en `app.json` por uno tuyo, por ejemplo `com.tunombre.autocut`.
2. Guarda el proyecto en Git (`git init`, `git add .`, `git commit -m "Primera versión"`).
3. Compila en la nube:

```powershell
npx eas-cli@latest login
npx eas-cli@latest init
npx eas-cli@latest device:create
npx eas-cli@latest build --profile development --platform ios
```

4. Instala la app con el enlace que te da y arranca con `npm start`.

El motor Swift todavía no se ha compilado con las herramientas de Apple, así que la primera compilación puede dar errores. Guarda el registro: dice el archivo y la línea.

## Comandos

| Comando | Qué hace |
| --- | --- |
| `npm run web` | Abre la app en el navegador |
| `npm start` | Servidor de desarrollo para el iPhone |
| `npm test` | Pruebas |
| `npm run typecheck` | Comprueba los tipos |
| `npm run lint` | Revisa el código |
| `npm run build:web` | Genera la versión web instalable en `dist/` |
| `npm run build:flat` | Genera la web en archivos sueltos en `dist-flat/` |
| `python tools/compose_music.py` | Vuelve a sintetizar la música (necesita numpy, scipy y ffmpeg) |
| `python tools/render_art.py` | Vuelve a dibujar las ilustraciones de la portada |

## Licencias de terceros

| Pieza | Licencia |
| --- | --- |
| Modelo EfficientDet-Lite0 y MediaPipe Tasks (`public/ai-*`) | Apache 2.0, Google |
| Mediabunny y su codificador AAC | MPL 2.0. El codificador incluye código de FFmpeg (LGPL 2.1) |
| libheif, para abrir fotos HEIC (`public/heic-*`) | LGPL 3.0. Es [libheif-js](https://github.com/catdad-experiments/libheif-js) 1.23.7 sin cambios |
| hevc.js, para convertir vídeos HEVC (`public/hevc-*`) | MIT. Es [@hevcjs/mediabunny-plugin](https://github.com/lid-labs/hevc.js) 0.2.0, empaquetado en un archivo. Las patentes de HEVC van aparte: revísalas antes de vender la app con esta pieza |
| Geist, Anton, Caveat, Instrument Serif y Space Mono (tipografías) | SIL Open Font License |
| Lucide (iconos) | ISC |
