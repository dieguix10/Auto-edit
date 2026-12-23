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
  { id: 'recognize', name: 'Reconocer coches, personas y animales', kind: 'ai', status: 'ready', phase: 2, web: true, detail: 'Un modelo que se ejecuta en tu dispositivo. Puede fallar con sujetos pequeños, tapados o de noche.' },
  { id: 'reframe', name: 'Encuadrar al protagonista', kind: 'ai', status: 'ready', phase: 2, web: true, detail: 'Al pasar de horizontal a vertical, mantiene dentro lo que ha reconocido.' },
  { id: 'moments', name: 'Selección de tramos', kind: 'rules', status: 'ready', phase: 1, detail: 'Mide movimiento, nitidez, luz, color y temblor. No juzga si un plano es bonito.' },
  { id: 'variety', name: 'Evitar planos repetidos', kind: 'rules', status: 'ready', phase: 2, web: true, detail: 'Compara la composición de cada tramo.' },
  { id: 'beat', name: 'Cortes al ritmo de la música', kind: 'rules', status: 'ready', phase: 2, web: true, detail: 'También busca el ritmo de las canciones que importes.' },
  { id: 'silence', name: 'Quitar pausas', kind: 'rules', status: 'ready', phase: 2, web: true, detail: 'Por volumen. No entiende lo que se dice.' },
  { id: 'music', name: 'Música de fondo', kind: 'edit', status: 'ready', phase: 2, web: true, detail: 'Ocho pistas incluidas o una tuya. Baja sola cuando alguien habla.' },
  { id: 'color', name: 'Color y LUT', kind: 'edit', status: 'ready', phase: 2, web: true, detail: 'Ocho aspectos, ajustes finos y archivos .cube.' },
  { id: 'titles', name: 'Títulos y textos', kind: 'edit', status: 'ready', phase: 2, web: true, detail: 'Al empezar y sobre cada clip.' },
  { id: 'transitions', name: 'Transiciones', kind: 'edit', status: 'ready', phase: 2, web: true, detail: 'Negro, encadenado, destello y zoom.' },
  { id: 'speed', name: 'Velocidad, volumen y encuadre', kind: 'edit', status: 'ready', phase: 2, web: true, detail: 'Clip a clip. Al cambiar la velocidad también cambia el tono del sonido.' },
  { id: 'merge', name: 'Unión, recorte y orden', kind: 'edit', status: 'ready', phase: 1, detail: 'Vídeos y fotos en un solo archivo, sin tocar los originales.' },
  { id: 'subtitles', name: 'Subtítulos automáticos', kind: 'ai', status: 'planned', phase: 4, detail: 'Hace falta un modelo de voz. De momento puedes escribir texto en cada clip.' },
  { id: '4k', name: 'Exportación en 4K', kind: 'edit', status: 'planned', phase: 3, detail: 'Pendiente de medir memoria y temperatura en un iPhone real.' },
  { id: 'highlights', name: 'Entender la escena', kind: 'ai', status: 'planned', phase: 5, detail: 'Saber qué está pasando, no solo qué aparece.' },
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
