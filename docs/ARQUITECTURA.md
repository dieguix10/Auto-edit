# AutoCut AI: requisitos, arquitectura y plan

## 1. Análisis de requisitos

El producto es un flujo, no un catálogo de herramientas: **elegir vídeos → montar solo → retocar → exportar**. Todo lo demás se cuelga de ahí. Los requisitos que más condicionan el diseño son cuatro.

| Requisito | Consecuencia |
| --- | --- |
| Desarrollar desde Windows, publicar en iPhone | La interfaz y la lógica no pueden depender de Xcode. Lo nativo se aísla en un módulo pequeño que se compila en la nube. |
| Procesar en local | El motor de vídeo vive en el dispositivo: AVFoundation en iPhone, WebCodecs en el navegador. No hay servidor. |
| No simular funciones | Un único registro (`src/core/features.ts`) dice qué está hecho. La interfaz lee de ahí. |
| Crecer sin reconstruir | Interfaz, reglas de montaje y motor de vídeo son capas separadas, unidas por un contrato (`src/engine/types.ts`). |

Decisiones que tomé donde el encargo dejaba margen:

- **La IA reconoce; las reglas eligen.** Un modelo local dice si hay personas, animales, comida, vehículos u otros objetos y dónde están. Con eso se encuadra y se prioriza. Elegir tramos, cortar a ritmo y quitar pausas son mediciones y reglas, y la app lo dice.
- **Sirve para todo tipo de contenido.** Hay diez estilos y veinte plantillas, y ninguno es el principal. Si el usuario no quiere elegir, la app propone un estilo por lo que hay en las tomas y dice en qué se ha basado.
- **La web va por delante del iPhone.** Música, sonido, color, efectos, capas, títulos, transiciones nuevas, velocidad y reconocimiento funcionan hoy en el motor web. En el motor Swift están pendientes, y la app nativa los muestra así.
- **Subtítulos automáticos, voz en off y 4K** ya funcionan en la web. En la app nativa siguen pendientes y no se pueden activar. El 4K solo se ofrece si el dispositivo dice que puede codificarlo.
- **La música es propia.** `tools/compose_music.py` sintetiza las doce pistas nota a nota, sin muestras de terceros. Los efectos de sonido y los ambientes se generan en el propio dispositivo (`core/sfx.ts`), y las ilustraciones salen de `tools/render_art.py`.

## 2. Arquitectura técnica

### Comparativa

| Opción | Desde Windows | Acceso a AVFoundation | Código compartido | Valoración |
| --- | --- | --- | --- | --- |
| **React Native + Expo** | Interfaz y lógica en el navegador o Expo Go; la parte nativa, en la nube | Módulo propio en Swift | Todo menos el motor | **Elegida** |
| Flutter | Interfaz sí; iOS necesita un Mac o un servicio en la nube | Canal de plataforma en Swift | Todo menos el motor | Viable. Dibuja sus propios controles y no aporta una ventaja clara aquí |
| Swift + SwiftUI | No: Xcode solo existe en macOS | Directo | Nada fuera de Apple | La mejor si tuvieras un Mac |
| Kotlin Multiplatform | Compilar iOS exige macOS | Posible | Lógica, e interfaz con Compose | Más fricción desde Windows |
| Web empaquetada (Capacitor) | Sí | Solo con un plugin propio | Todo | Se nota que es una web, y el vídeo sufre |

Sobre FFmpeg: `ffmpeg-kit`, la vía habitual en React Native, está retirado y su continuación se distribuye solo como código fuente. AVFoundation usa el codificador del iPhone y no añade peso a la app.

### Capas

```
Pantallas (src/app)  ·  Componentes (src/ui, src/features)
            │
Flujos (src/pipeline)      montar, exportar, cancelar, progreso
      ┌─────┴──────┐
Reglas (src/core)  Contrato VideoEngine (src/engine/types.ts)
TypeScript puro          ┌──────────┴───────────┐
con pruebas        engine.web.ts            engine.ts
                   WebCodecs                modules/autocut-engine
                   (navegador)              Swift + AVFoundation (iPhone)
```

El motor sabe hacer cuatro cosas: `probe` (qué es este archivo), `analyze` (medir imagen y sonido, y reconocer sujetos), `readMusic` (duración y pulso de una canción) y `render` (exportar un montaje). No conoce estilos ni pantallas. `canCompose` y `canColor` dicen qué admite cada motor, y la interfaz solo ofrece eso.

**Una sola descripción de la imagen.** `core/scene.ts` dice qué se ve en cada instante: plano, encuadre, movimiento, transición, texto y capas. La vista previa y la exportación dibujan esa misma escena con el mismo compositor (WebGL 2), así que lo que ves es lo que sale. El reloj de la vista previa es el del sonido: si el móvil se retrasa, salta fotogramas, no se desincroniza.

**Apple Log.** `core/log.ts` guarda la curva publicada por Apple y las nueve recetas, y calcula con ellas una tabla de 33 puntos por lado. Se aplica antes que todo lo demás y solo a los planos marcados como Log; dentro van también la exposición y la temperatura del usuario, que así actúan sobre la luz de la escena. Un archivo se reconoce por sus metadatos (Rec. 2020 con la curva sin declarar) y se puede marcar a mano. Cada navegador entrega esos colores a su manera: `engine/web/logCast.ts` lo mide con una carta conocida de 2 kB y la tabla lo deshace. La imagen se procesa a 8 bits por canal. Las doce LUT de la comunidad (`core/openLuts.ts`) vienen ya calculadas en `public/log-luts.bin`, que genera `tools/bake_log_luts.py` a partir de fuentes con licencia libre; se descargan al abrir esa pestaña o al usar una y pasan por el mismo camino que las importadas.

### Cómo se decide un montaje

1. **Comprobar**: el archivo existe y se puede leer.
2. **Mirar y escuchar**: hasta 3 fotogramas por segundo, reducidos a 48 × 27. De cada uno salen luz, contraste, color, movimiento, temblor, nitidez y composición. Una vez por segundo, el modelo busca personas, animales, comida, vehículos y objetos, y otro busca caras para encuadrarlas. Del sonido se mide el volumen, para encontrar pausas.
3. **Elegir**: cada estilo define duración de plano, ritmo y qué valora más, y el usuario puede cambiarlo todo. Se puntúan ventanas, se descartan las que cruzan un corte y se penalizan las que repiten composición.
4. **Dar estructura** (`core/story.ts`): apertura, desarrollo, momento fuerte y cierre. El momento fuerte cae donde rompe la música; ahí van los planos con más acción, y más cortos. Entre dos planos seguidos se busca cambiar de toma y de escala. Cada clip guarda su papel y sus motivos, y la app los enseña.
5. **Montar**: se llevan los cortes al golpe o al compás de la música y se encuadra al sujeto principal, por la cara si se ve, siempre el mismo dentro de cada plano.
6. **Vestir**: transiciones según el momento, igualado de luz y tono entre tomas (`core/match.ts`), y barridos, subidas y golpes colocados sobre los cortes (`core/soundscape.ts`).
7. **Escribir lo que se dice** (`core/speech.ts`, `core/captions.ts`), si se piden subtítulos: solo se escuchan las tomas usadas. Las palabras se guardan en cada archivo con su instante, así que siguen a los cortes, y borrar una frase corta el vídeo.
8. **Aprender** (`core/taste.ts`): al exportar se compara lo propuesto con lo que quedó. Lo que se conserva suma y lo que se borra resta, con un tope pequeño. Se puede ver, apagar y borrar en Ajustes.

Con las mismas medidas y la misma semilla sale siempre el mismo montaje, así que se puede probar sin vídeo. «Otra versión» solo cambia la semilla.

### Cadencia y conversión

- **Ningún fotograma perdido al convertir** (`core/cadence.ts`, `engine/web/replay.ts`). Cuando el navegador no sabe leer un vídeo se convierte reproduciéndolo, y un reproductor se salta imágenes en cuanto va justo. Cada imagen se compara con el índice del archivo: si falta alguna se vuelve atrás, más despacio, y en el peor caso se buscan una a una. Quedan al menos 30 por segundo si el original las tiene.
- **Cámara lenta con imágenes de sobra.** El montaje automático solo frena un plano si en el punto más lento quedan 24 imágenes por segundo. A mano se puede, y el editor avisa.
- **Exportar a la cadencia del original.** Si casi todo está grabado a 24 o 25, se propone eso en vez de 30, que repetiría imágenes.
- **Vista previa.** De un vídeo a 60 se decodifica todo, pero solo se dibuja lo que se va a ver. Si aun así no llega, baja la resolución del lienzo, nunca la de la exportación.

### Estudio de fotos

- **Los ajustes son datos.** `core/photo/types.ts` describe una edición entera (tono, curvas, mezcla, ruedas, recorte, selecciones y parches) y la foto original no se toca. Deshacer, copiar a otra foto, los estilos guardados y la exportación usan esa misma descripción.
- **Un solo revelado.** `engine/web/photo/lab.ts` pinta la vista previa y el archivo final con el mismo sombreador. Al guardar trabaja por cuadros, porque un móvil no puede con 24 megapíxeles de una vez.
- **Color amplio.** Si la pantalla y el navegador lo permiten, trabaja en Display P3 y lo comprueba con un color de ida y vuelta antes de fiarse; si no, en sRGB.
- **Selecciones.** El modelo devuelve una mancha aproximada y `core/photo/guides.ts` la ajusta a los bordes reales de la foto. Se guarda como imagen aparte, junto a los trazos del usuario.
- **Contrato.** `engine/photoTypes.ts`. En el iPhone nativo todavía no existe y la entrada no se muestra.

### Versión de ordenador

- **La misma web.** `useWide()` (`ui/wide.ts`) decide según la ventana: desde 900 × 500 px. Un móvil tumbado es ancho pero no llega de alto, así que nunca la ve.
- **Mismas piezas, otra colocación.** `Screen` admite `side`: en el móvil va encima del resto y en un ordenador en su propia columna. `Strip` pasa de fila deslizable a varias filas y `Sheet`, de hoja a diálogo.
- **Ratón y teclado.** `ui/mouse.web.ts`, `ui/keys.web.ts` y `ui/drop.web.ts`. Los estilos del ratón están dentro de `(hover: hover) and (pointer: fine)`: en una pantalla táctil no se aplican.
- **Instalada.** Se instala como programa desde Chrome o Edge. El manifiesto la ofrece en «Abrir con» para vídeos y fotos, y `OpenWith.web.tsx` los recoge. No hay copia sin conexión: hace falta internet para abrirla.

### Datos y privacidad

Los proyectos se guardan en el dispositivo y los originales no se modifican. No hay cuentas ni analítica. Los modelos de reconocimiento y de voz, sus motores y la música se sirven desde la propia web: no se llama a ningún otro servidor. El de voz ocupa 78 MB con su motor, se descarga la primera vez que se piden subtítulos y se puede borrar en Ajustes › Almacenamiento. Si una función futura necesitara la nube, sería opcional, apagada por defecto y con confirmación archivo por archivo.

## 3. Límites de desarrollar para iOS desde Windows

| Tarea | ¿En Windows? |
| --- | --- |
| Interfaz, navegación, lógica y pruebas | Sí |
| Montar y exportar vídeo de verdad | Sí, en Chrome o Edge |
| Ver la app en un iPhone con Expo Go | Sí, pero **sin analizar ni exportar**: Expo Go no incluye módulos propios |
| Compilar el módulo Swift | No. Se hace con EAS Build, que usa Macs en la nube |
| Instalar tu compilación en un iPhone | Con EAS Build y una **cuenta de pago de Apple Developer** |
| Simulador de iPhone | No. Solo existe en macOS |
| Depurar Swift con puntos de ruptura o Instruments | No. Hace falta un Mac, propio o alquilado |

Además:

- **El navegador no predice el rendimiento del iPhone.** Memoria, temperatura y tiempos de exportación hay que medirlos en el teléfono.
- **HEVC en Windows.** El iPhone graba en HEVC por defecto y que se pueda leer depende del navegador y del equipo. Si no se puede, la app lo explica. Para probar, graba con Ajustes › Cámara › Formatos › Más compatible.
- **Cada cambio en Swift exige una compilación nueva.** Los cambios de TypeScript se ven al momento.

## 4. Estructura de carpetas

```
src/
  app/            Pantallas (cada archivo es una ruta)
    (tabs)/       Inicio, Plantillas, Ajustes
    project/      Nuevo, automático, procesamiento, editor, exportar
    exported/     Vídeo terminado
    photo/        Estudio de fotos
  core/           Reglas de montaje, sin interfaz ni plataforma
  engine/         Contrato del motor y sus implementaciones
  pipeline/       Flujos de montaje y exportación
  data/           Proyectos, preferencias, archivos y miniaturas
  features/       Piezas de una función: importar, reproductor, editor, estudio
  ui/             Sistema visual reutilizable
modules/
  autocut-engine/ Motor de iOS en Swift
tests/            Pruebas de reglas y flujos
public/           Música, fotos (autores en docs/FOTOS.md), modelo de reconocimiento e iconos
scripts/          Versión web instalable, versión de archivos sueltos y presentación de arranque (splash.mjs)
tools/            Generadores de la música, de las LUT y de las portadas
.github/          Publicación automática en GitHub Pages
```

Un archivo terminado en `.web.ts` sustituye al del mismo nombre en el navegador.

**El paso entre pantallas** (`ui/nav.web.ts`). La pila de expo-router no se anima en la web, así que lo hace el navegador con View Transitions: fotografía la pantalla que se va y mueve las dos. Por eso `router` se importa de `@/ui/nav` y no de `expo-router`. Una foto pasada a `lift` antes de navegar viaja hasta la que lleve `nativeID={LANDING}` y vuelve a su sitio al regresar. Lo que ocupa el móvil por completo, como abrir una foto grande, espera a `landed()`. Donde no hay soporte o se pide menos movimiento, la pantalla cambia sin más.

**Las portadas** de plantillas y estilos vienen pintadas en `public/cover-*.jpg` por el propio compositor (`tools/bake_covers.mjs`). Hay que repetirlas si cambian sus ajustes o su foto; `tests/covers.test.ts` avisa.

**La línea de tiempo** (`features/editor/Timeline.tsx`) recorta arrastrando los bordes del clip. Mientras dura el gesto solo se mueve la copia local (`useTrimDrag.ts`), y el proyecto se guarda como mucho cada 60 ms; al soltar, la tira se recoloca sin saltos. Las cuentas están en `core/timeline.ts` y los fotogramas en `film.ts`, anclados al original. En el navegador, `useTouchGuard.web.ts` impide que el gesto desplace la página o vuelva atrás.

**Para añadir una función:** cambia su estado en `core/features.ts`, amplía `Montage` si afecta al vídeo, impleméntala en los dos motores y muéstrala.

## 5. Plan por fases

| Fase | Contenido | Tipo |
| --- | --- | --- |
| **1. Hecha** | Unir, recortar, ordenar, elegir tramos, evitar cortes, fundidos, exportar a 720p y 1080p | Edición y reglas |
| **2. Hecha en la web** | Música y cortes a ritmo, pausas, color, LUT y Apple Log, títulos, transiciones, velocidad, encuadre, reconocimiento de sujetos | Edición, reglas e IA local |
| **3. Hecha en la web** | Estructura del montaje, motivos y aprendizaje, efectos, partículas, marcos, capas, diseño de sonido, ambientes, cambios de velocidad, igualado de tomas, un solo color, voz en off y 4K | Edición y reglas |
| **3a. Hecha en la web** | Subtítulos con reconocimiento de voz local, encuadre por la cara | IA local |
| **3b. Siguiente** | Compilar el motor Swift, probarlo en un iPhone y corregir lo que aparezca | Validación |
| **4** | Llevar las fases 2, 3 y 5 al motor Swift (AVVideoComposition, Core Image, Vision, Speech), con 4K | Edición |
| **5. Hecha en la web** | Estudio de fotos: revelado, selecciones, borrado, recorte y guardado por lotes | Edición, reglas e IA local |
| **6** | Entender qué pasa en la escena, no solo qué aparece. Si necesita la nube: opcional, apagado y con permiso | IA |

La 3b va antes que la 4: todo lo demás se apoya en ese motor.

## Estado de verificación

| Parte | Comprobado | Sin comprobar |
| --- | --- | --- |
| Reglas y flujos | 242 pruebas, tipos y lint | |
| Efectos, transiciones, letras y colores | Dibujados uno a uno con el compositor real y revisados. Coste por fotograma medido sin tarjeta gráfica | Rendimiento y batería en un móvil real |
| Versión de ordenador | Recorridos con ratón y teclado en Chromium para Linux a 1280 × 600, 1440 × 860 y 1920 × 1080, exportación incluida. La instalación y «Abrir con» se han probado simulando los avisos del navegador. **Sin probar en un Windows real.** |
| Versión web | Recorridos completos en Chromium para Linux a 320 y 390 px, 720p y 1080p, con vídeos sintéticos y fotos reales animadas. Fotos JPEG, PNG, WebP, AVIF y HEIC, giradas y de 48 megapíxeles. Vídeos H.264 hasta 4K y HEVC de 8 y 10 bits, HDR y girado. Conversión a 60 fps con un codificador lento y con la reproducción bloqueada: sin huecos mayores de 33 ms y cada imagen en su instante. En WebKitGTK, una grabación de iPhone a 60 fps conserva sus 244 fotogramas. Exportación en 4K. Tres grabaciones originales de iPhone y iPad con HDR y Dolby Vision, leídas en Chromium. Sincronía medida. Sin WebGL y sin decodificador de audio | Safari y iPhone reales, Chrome y Edge en Windows, vídeos reales, archivos largos |
| Apple Log | Curva contra una referencia publicada. Color exportado contra la misma LUT aplicada con ffmpeg, sin desvío. Importar, montar y exportar en Chromium y en WebKitGTK, con H.264 y HEVC de 10 bits. Mezcla y fundido con vídeo normal | Un original en Apple Log de un iPhone, ProRes y el color de Safari en iOS: el material de prueba son grabaciones HDR de iPhone pasadas a Log |
| Estudio de fotos | Cada ajuste, selección, recorte y borrado, en Chromium con gestos táctiles simulados y fotos reales. Sin tocar nada, el archivo guardado es idéntico al original salvo un nivel de 255. Fotos HEIC, giradas y de 24 megapíxeles. Abrir, ajustar, seleccionar con IA y guardar, también en WebKitGTK | Rendimiento, memoria y color en un iPhone real; pelo suelto y objetos finos en las selecciones |
| Subtítulos y voz en off | Frases sintéticas en español, limpias, con ruido y con música: entre un 5 y un 7 % de palabras mal. Tiempos, cortes por frase y mezcla con la música, medidos | Personas reales hablando, acentos, audio largo |
| Música y efectos de sonido | Pulso, volumen, equilibrio de frecuencias, bucles y colocación, medidos | Escucharlos |
| App de iOS | El paquete JavaScript y el proyecto nativo se generan | Abrirla en un iPhone o en Expo Go |
| Motor Swift | Sintaxis, y tipos contra declaraciones escritas a mano | **Compilación con el SDK de Apple y ejecución** |
