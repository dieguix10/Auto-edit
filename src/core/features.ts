/**
 * Registro único de lo que la app hace y lo que todavía no.
 * La interfaz lee de aquí: si algo no está en `ready`, no puede ofrecerse como disponible.
 */
export type FeatureStatus = 'ready' | 'planned';
/** `rules` = mediciones y reglas; `ai` = modelo de aprendizaje automático. */
export type FeatureKind = 'edit' | 'rules' | 'ai';

export interface Feature {
  id: string;
  name: string;
  kind: FeatureKind;
  status: FeatureStatus;
  phase: number;
  detail: string;
  /** Hecha en la web y pendiente en el motor del iPhone. */
  web?: boolean;
}

export const FEATURES: Feature[] = [
  { id: 'recognize', name: 'Reconocer lo que aparece', kind: 'ai', status: 'ready', phase: 2, web: true, detail: 'Personas, animales, comida, vehículos y objetos, con un modelo que se ejecuta en tu dispositivo. Puede fallar con lo pequeño, lo tapado o de noche.' },
  { id: 'reframe', name: 'Encuadrar al protagonista', kind: 'ai', status: 'ready', phase: 2, web: true, detail: 'Al pasar de horizontal a vertical, mantiene dentro lo que ha reconocido.' },
  { id: 'photo-select', name: 'Selecciones en fotos', kind: 'ai', status: 'ready', phase: 5, web: true, detail: 'Encuentra al protagonista o lo que toques, y separa el fondo. Se corrige con el dedo. Falla más con el pelo suelto y con lo muy fino.' },
  { id: 'subtitles', name: 'Subtítulos automáticos', kind: 'ai', status: 'ready', phase: 5, web: true, detail: 'Un modelo de voz escribe lo que se dice en español, inglés, francés o alemán. Se corrigen frase a frase. Falla más con ruido, música alta o nombres propios.' },
  { id: 'moments', name: 'Selección de tramos', kind: 'rules', status: 'ready', phase: 1, detail: 'Mide movimiento, nitidez, luz, color y temblor. No juzga si un plano es bonito.' },
  { id: 'autostyle', name: 'Elegir el estilo', kind: 'rules', status: 'ready', phase: 3, web: true, detail: 'Por lo que aparece, cuánto se mueve y si alguien habla. Te dice en qué se ha basado.' },
  { id: 'story', name: 'Estructura del montaje', kind: 'rules', status: 'ready', phase: 3, detail: 'Apertura, desarrollo, momento fuerte y cierre, colocados según la música. Explica por qué está cada plano.' },
  { id: 'taste', name: 'Aprender de tus cambios', kind: 'rules', status: 'ready', phase: 3, detail: 'Cuenta qué planos conservas y cuáles quitas. Hacen falta varios montajes para que se note.' },
  { id: 'variety', name: 'Evitar planos repetidos', kind: 'rules', status: 'ready', phase: 2, web: true, detail: 'Compara la composición de cada tramo.' },
  { id: 'beat', name: 'Cortes al ritmo de la música', kind: 'rules', status: 'ready', phase: 2, web: true, detail: 'También busca el ritmo y el momento fuerte de las canciones que importes.' },
  { id: 'silence', name: 'Quitar pausas', kind: 'rules', status: 'ready', phase: 2, web: true, detail: 'Por volumen. No entiende lo que se dice.' },
  { id: 'match', name: 'Igualar tomas', kind: 'rules', status: 'ready', phase: 3, web: true, detail: 'Acerca la luz y el tono de tomas distintas a partir de su color medio.' },
  { id: 'photo', name: 'Estudio de fotos', kind: 'edit', status: 'ready', phase: 5, web: true, detail: 'Luz, color, curvas, mezcla por colores, etalonaje, selecciones, perspectiva, borrar objetos pequeños y nueve películas. No abre RAW ni conserva el HDR.' },
  { id: 'photo-auto', name: 'Ajuste automático de fotos', kind: 'rules', status: 'ready', phase: 5, web: true, detail: 'Mide la luz y el color de la foto y corrige lo que se sale de lo normal. También endereza el horizonte.' },
  { id: 'music', name: 'Música de fondo', kind: 'edit', status: 'ready', phase: 2, web: true, detail: 'Doce pistas incluidas o una tuya. Baja sola cuando alguien habla.' },
  { id: 'sound', name: 'Efectos de sonido y ambientes', kind: 'edit', status: 'ready', phase: 3, web: true, detail: 'Barridos, golpes y subidas que se colocan solos, y seis ambientes. Están sintetizados, no grabados.' },
  { id: 'effects', name: 'Efectos, partículas y marcos', kind: 'edit', status: 'ready', phase: 3, web: true, detail: 'Ocho tipos de partículas, siete marcos, siete efectos para todo el vídeo y siete por clip.' },
  { id: 'layers', name: 'Textos, emojis, dibujos e imágenes', kind: 'edit', status: 'ready', phase: 3, web: true, detail: 'Se arrastran sobre el vídeo. No siguen a lo que se mueve en la imagen.' },
  { id: 'color', name: 'Color y LUT', kind: 'edit', status: 'ready', phase: 2, web: true, detail: 'Dieciséis aspectos, veintiuna LUT para Apple Log (doce de la comunidad), ajustes finos, un solo color y archivos .cube.' },
  { id: 'titles', name: 'Títulos y textos', kind: 'edit', status: 'ready', phase: 2, web: true, detail: 'Diez estilos de letra y cinco animaciones.' },
  { id: 'transitions', name: 'Transiciones', kind: 'edit', status: 'ready', phase: 2, web: true, detail: 'Diez tipos, o variadas según lo fuerte que sea cada corte.' },
  { id: 'speed', name: 'Velocidad, volumen y encuadre', kind: 'edit', status: 'ready', phase: 2, web: true, detail: 'Clip a clip, con cámara lenta progresiva. Al cambiar la velocidad también cambia el tono del sonido.' },
  { id: 'voice', name: 'Voz en off', kind: 'edit', status: 'ready', phase: 5, web: true, detail: 'Grabas con el micrófono mientras ves el montaje. Lo demás baja solo.' },
  { id: '4k', name: 'Exportación en 4K', kind: 'edit', status: 'ready', phase: 4, web: true, detail: 'Solo aparece si tu dispositivo sabe codificarlo. En un iPhone aún no se ha medido cuánta memoria gasta.' },
  { id: 'merge', name: 'Unión, recorte y orden', kind: 'edit', status: 'ready', phase: 1, detail: 'En la propia línea de tiempo: arrastras los bordes de un clip, o lo mantienes pulsado para moverlo. Los originales no se tocan.' },
  { id: 'track', name: 'Textos que siguen a un objeto', kind: 'ai', status: 'planned', phase: 5, detail: 'Las capas se quedan donde las pones.' },
  { id: 'highlights', name: 'Entender la escena', kind: 'ai', status: 'planned', phase: 6, detail: 'Saber qué está pasando, no solo qué aparece. Podrías pedirle cambios escribiendo.' },
];

export function feature(id: string): Feature {
  const found = FEATURES.find((f) => f.id === id);
  if (!found) throw new Error(`Función desconocida: ${id}`);
  return found;
}

/** Estado real en esta plataforma: lo que solo funciona en la web está pendiente en el resto. */
export function isReady(f: Feature, canCompose: boolean): boolean {
  return f.status === 'ready' && (canCompose || !f.web);
}
