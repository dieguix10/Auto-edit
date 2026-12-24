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
- **Subtítulos automáticos y 4K** aparecen como pendientes y no se pueden activar.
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

**Apple Log.** `core/log.ts` guarda la curva publicada por Apple y las nueve recetas, y calcula con ellas una tabla de 33 puntos por lado. Se aplica antes que todo lo demás y solo a los planos marcados como Log; dentro van también la exposición y la temperatura del usuario, que así actúan sobre la luz de la escena. Un archivo se reconoce por sus metadatos (Rec. 2020 con la curva sin declarar) y se puede marcar a mano. Cada navegador entrega esos colores a su manera: `engine/web/logCast.ts` lo mide con una carta conocida de 2 kB y la tabla lo deshace. La imagen se procesa a 8 bits por canal.

### Cómo se decide un montaje

1. **Comprobar**: el archivo existe y se puede leer.
2. **Mirar y escuchar**: hasta 3 fotogramas por segundo, reducidos a 48 × 27. De cada uno salen luz, contraste, color, movimiento, temblor, nitidez y composición. Una vez por segundo, el modelo busca personas, animales, comida, vehículos y objetos. Del sonido se mide el volumen, para encontrar pausas.
3. **Elegir**: cada estilo define duración de plano, ritmo y qué valora más, y el usuario puede cambiarlo todo. Se puntúan ventanas, se descartan las que cruzan un corte y se penalizan las que repiten composición.
4. **Dar estructura** (`core/story.ts`): apertura, desarrollo, momento fuerte y cierre. El momento fuerte cae donde rompe la música; ahí van los planos con más acción, y más cortos. Entre dos planos seguidos se busca cambiar de toma y de escala. Cada clip guarda su papel y sus motivos, y la app los enseña.
5. **Montar**: se llevan los cortes al golpe o al compás de la música y se encuadra al sujeto principal, siempre el mismo dentro de cada plano.
6. **Vestir**: transiciones según el momento, igualado de luz y tono entre tomas (`core/match.ts`), y barridos, subidas y golpes colocados sobre los cortes (`core/soundscape.ts`).
7. **Aprender** (`core/taste.ts`): al exportar se compara lo propuesto con lo que quedó. Lo que se conserva suma y lo que se borra resta, con un tope pequeño. Se puede ver, apagar y borrar en Ajustes.

Con las mismas medidas y la misma semilla sale siempre el mismo montaje, así que se puede probar sin vídeo. «Otra versión» solo cambia la semilla.

### Datos y privacidad

Los proyectos se guardan en el dispositivo y los originales no se modifican. No hay cuentas ni analítica. El modelo de reconocimiento, su motor y la música se sirven desde la propia web: no se llama a ningún otro servidor. Si una función futura necesitara la nube, sería opcional, apagada por defecto y con confirmación archivo por archivo.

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
  core/           Reglas de montaje, sin interfaz ni plataforma
  engine/         Contrato del motor y sus implementaciones
  pipeline/       Flujos de montaje y exportación
  data/           Proyectos, preferencias, archivos y miniaturas
  features/       Piezas de una función: importar, reproductor, editor, estudio
  ui/             Sistema visual reutilizable
modules/
  autocut-engine/ Motor de iOS en Swift
tests/            Pruebas de reglas y flujos
public/           Música, ilustraciones, modelo de reconocimiento e iconos
scripts/          Versión web instalable y versión de archivos sueltos
tools/            Generadores de la música y de las ilustraciones
.github/          Publicación automática en GitHub Pages
```

Un archivo terminado en `.web.ts` sustituye al del mismo nombre en el navegador.

**Para añadir una función:** cambia su estado en `core/features.ts`, amplía `Montage` si afecta al vídeo, impleméntala en los dos motores y muéstrala.

## 5. Plan por fases

| Fase | Contenido | Tipo |
| --- | --- | --- |
| **1. Hecha** | Unir, recortar, ordenar, elegir tramos, evitar cortes, fundidos, exportar a 720p y 1080p | Edición y reglas |
| **2. Hecha en la web** | Música y cortes a ritmo, pausas, color, LUT y Apple Log, títulos, transiciones, velocidad, encuadre, reconocimiento de sujetos | Edición, reglas e IA local |
| **3. Hecha en la web** | Estructura del montaje, motivos y aprendizaje, efectos, partículas, marcos, capas, diseño de sonido, ambientes, cambios de velocidad, igualado de tomas y un solo color | Edición y reglas |
| **3b. Siguiente** | Compilar el motor Swift, probarlo en un iPhone y corregir lo que aparezca | Validación |
| **4** | Llevar las fases 2 y 3 al motor Swift (AVVideoComposition, Core Image, Vision) y 4K | Edición |
| **5** | Subtítulos con reconocimiento de voz local | IA local |
| **6** | Entender qué pasa en la escena, no solo qué aparece. Si necesita la nube: opcional, apagado y con permiso | IA |

La 3b va antes que la 4: todo lo demás se apoya en ese motor.

## Estado de verificación

| Parte | Comprobado | Sin comprobar |
| --- | --- | --- |
| Reglas y flujos | 138 pruebas, tipos y lint | |
| Efectos, transiciones, letras y colores | Dibujados uno a uno con el compositor real y revisados. Coste por fotograma medido sin tarjeta gráfica | Rendimiento y batería en un móvil real |
| Versión web | Recorridos completos en Chromium para Linux a 320 y 390 px, 720p y 1080p, con vídeos sintéticos y fotos reales animadas. Fotos JPEG, PNG, WebP, AVIF y HEIC, giradas y de 48 megapíxeles. Vídeos H.264 hasta 4K y HEVC de 8 y 10 bits, HDR y girado, convertidos sin perder fotogramas. Tres grabaciones originales de iPhone y iPad con HDR y Dolby Vision, leídas en Chromium. Sincronía medida. Sin WebGL y sin decodificador de audio | Safari y iPhone reales, Chrome y Edge en Windows, vídeos reales, archivos largos |
| Apple Log | Curva contra una referencia publicada. Color exportado contra la misma LUT aplicada con ffmpeg, sin desvío. Importar, montar y exportar en Chromium y en WebKitGTK, con H.264 y HEVC de 10 bits. Mezcla y fundido con vídeo normal | Un original en Apple Log de un iPhone, ProRes y el color de Safari en iOS: el material de prueba son grabaciones HDR de iPhone pasadas a Log |
| Música y efectos de sonido | Pulso, volumen, equilibrio de frecuencias, bucles y colocación, medidos | Escucharlos |
| App de iOS | El paquete JavaScript y el proyecto nativo se generan | Abrirla en un iPhone o en Expo Go |
| Motor Swift | Sintaxis, y tipos contra declaraciones escritas a mano | **Compilación con el SDK de Apple y ejecución** |
