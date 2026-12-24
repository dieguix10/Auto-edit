import { isColorChanged, LOOKS } from '@/core/color';
import { LOG_LUTS } from '@/core/log';
import { AMBIENCES, AMOUNT_ORDER, AMOUNTS, ATMOSPHERES, FRAMES } from '@/core/effects';
import { STYLES, TRANSITION_NAMES, transitionName } from '@/core/styles';
import type { EditSettings } from '@/core/types';

/** Una línea por ajuste, para enseñar lo elegido sin abrirlo. */
export const describe = {
  music: ({ music }: EditSettings) => (music ? `${music.name}${music.bpm ? ` · ${Math.round(music.bpm)} ppm` : ''}` : 'Sin música'),
  transitions: ({ transition, transitions }: EditSettings) =>
    transitions === 'none' ? TRANSITION_NAMES.none : `${transitionName(transition)} · ${TRANSITION_NAMES[transitions].toLowerCase()}`,
  color: ({ color }: EditSettings) =>
    (color.log && `Log ${LOG_LUTS[color.log.id].name}${color.look === 'natural' ? '' : ` · ${LOOKS[color.look].name}`}`) ??
    color.lut?.name ??
    (color.look === 'natural' && isColorChanged(color) ? 'A tu gusto' : LOOKS[color.look].name),
  effects: ({ effects: e }: EditSettings) =>
    [e.frame && FRAMES[e.frame], e.atmosphere && ATMOSPHERES[e.atmosphere], ...AMOUNT_ORDER.filter((id) => e[id] > 0).map((id) => AMOUNTS[id].name)].filter(Boolean).join(' · ') || 'Ninguno',
  sound: ({ design: d }: EditSettings) =>
    [d.moves && 'Barridos', d.hits && 'golpes', d.rise && 'subida', d.ambience && AMBIENCES[d.ambience].toLowerCase()].filter(Boolean).join(' · ') || 'Ninguno',
  title: ({ title }: EditSettings) => title?.text.trim() || 'Ninguno',
  search: ({ subject, priority }: EditSettings) =>
    [
      { any: null, person: 'Personas', animal: 'Animales', food: 'Comida', vehicle: 'Vehículos', object: 'Objetos' }[subject],
      { style: null, action: 'acción', detail: 'detalle', calm: 'calma' }[priority],
    ]
      .filter(Boolean)
      .join(' · ') || 'Automático',
  rhythm: (s: EditSettings) => {
    if (STYLES[s.style].shotLength == null || s.targetDuration == null) return s.silences ? 'Sin pausas' : 'Tomas enteras';
    const pace = s.pace > 1.05 ? 'Más rápido' : s.pace < 0.95 ? 'Más lento' : 'El del estilo';
    return `${pace} · ${{ story: 'como una historia', date: 'por fecha', import: 'como los elegí', mixed: 'alternando', best: 'lo mejor primero' }[s.order]}`;
  },
};
