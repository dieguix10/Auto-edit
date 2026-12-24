import { Screen } from '@/ui/Screen';
import { Section } from '@/ui/Section';
import { Text } from '@/ui/Text';

const POINTS = [
  ['Tus vídeos no salen del dispositivo', 'El análisis, el montaje y la exportación se hacen aquí. Esta versión no tiene servidor ni sube archivos a ningún sitio.'],
  ['La inteligencia artificial también es local', 'El modelo que reconoce personas, animales, comida, vehículos y objetos se descarga con la app y se ejecuta aquí. No identifica a nadie: solo dice que hay una persona y dónde está en la imagen. El que escribe los subtítulos se descarga la primera vez que los pides y también escucha aquí.'],
  ['El micrófono, solo al grabar', 'Se abre cuando tocas Grabar en la pestaña Voz y se cierra al parar. La grabación se guarda con el proyecto, en este dispositivo.'],
  ['Aprende de ti, solo aquí', 'Al exportar, cuenta qué tipo de planos has conservado y cuáles has quitado. Son números guardados en este dispositivo, sin imágenes ni nombres. Puedes verlos, apagarlo o borrarlos en Ajustes.'],
  ['Sin cuenta ni seguimiento', 'No pedimos nombre, correo ni registro, y no hay analítica ni publicidad.'],
  ['Solo ve lo que eliges', 'AutoCut recibe únicamente los archivos que marcas en el selector, no tu fototeca. El permiso de Fotos se pide al guardar un vídeo y solo permite añadir.'],
  ['Si algún día hace falta la nube', 'Será una opción apagada por defecto. Antes de enviar nada te diremos qué archivo sale, adónde y para qué, y tendrás que aceptarlo.'],
];

export default function Privacy() {
  return (
    <Screen title="Privacidad">
      {POINTS.map(([title, text]) => (
        <Section key={title} title={title}>
          <Text tone="dim">{text}</Text>
        </Section>
      ))}
    </Screen>
  );
}
