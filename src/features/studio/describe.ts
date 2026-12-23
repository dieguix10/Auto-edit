import { isColorChanged, LOOKS } from '@/core/color';
import { STYLES, TRANSITION_NAMES, TRANSITIONS } from '@/core/styles';
import type { EditSettings } from '@/core/types';

/** Una línea por ajuste, para enseñar lo elegido sin abrirlo. */
export const describe = {
  music: ({ music }: EditSettings) => (music ? `${music.name}${music.bpm ? ` · ${Math.round(music.bpm)} ppm` : ''}` : 'Sin música'),
  transitions: ({ transition, transitions }: EditSettings) =>
    transitions === 'none' ? TRANSITION_NAMES.none : `${TRANSITIONS[transition].name} · ${TRANSITION_NAMES[transitions].toLowerCase()}`,
  color: ({ color }: EditSettings) => color.lut?.name ?? (color.look === 'natural' && isColorChanged(color) ? 'A tu gusto' : LOOKS[color.look].name),
  title: ({ title }: EditSettings) => title?.text.trim() || 'Ninguno',
  search: ({ subject, priority }: EditSettings) =>
    [
      { any: null, vehicle: 'Coches y motos', person: 'Personas', animal: 'Animales' }[subject],
      { style: null, action: 'acción', detail: 'detalle', calm: 'calma' }[priority],
    ]
      .filter(Boolean)
      .join(' · ') || 'Automático',
  rhythm: (s: EditSettings) => {
    if (STYLES[s.style].shotLength == null || s.targetDuration == null) return s.silences ? 'Sin pausas' : 'Tomas enteras';
    const pace = s.pace > 1.05 ? 'Más rápido' : s.pace < 0.95 ? 'Más lento' : 'El del estilo';
    return `${pace} · ${{ date: 'por fecha', import: 'como los elegí', mixed: 'alternando', best: 'lo mejor primero' }[s.order]}`;
  },
};
