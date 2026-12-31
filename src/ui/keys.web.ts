import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';

import type { Keys } from './keys';
import { useEvent } from './useEvent';

const NAMES: Record<string, string> = { ' ': 'space', arrowleft: 'left', arrowright: 'right', backspace: 'delete' };

function nameOf(e: KeyboardEvent): string {
  const key = e.key.toLowerCase();
  // En «+» y «?» la mayúscula es parte de la tecla.
  const shift = e.shiftKey && (key.length > 1 || /[a-z]/.test(key));
  return `${e.ctrlKey || e.metaKey ? 'mod+' : ''}${shift ? 'shift+' : ''}${NAMES[key] ?? key}`;
}

/** Atajos de la pantalla que se está viendo. Callan al escribir y con un diálogo abierto. */
export function useKeys(keys: Keys): void {
  const press = useEvent((e: KeyboardEvent) => {
    if (e.altKey || e.isComposing) return;
    if ((e.target as Element | null)?.closest?.('input, textarea, [contenteditable=true]')) return;
    if (document.querySelector('[aria-modal=true]')) return;
    const name = nameOf(e);
    const run = keys[name];
    if (!run) return;
    // Quien recorre la app con el tabulador usa la barra espaciadora para pulsar lo que tiene marcado.
    if (name === 'space' && 'tabbing' in document.documentElement.dataset && document.activeElement?.matches('[data-tap]')) return;
    e.preventDefault();
    // Sin esto, la barra espaciadora también pulsaría el último botón que se tocó con el ratón.
    e.stopPropagation();
    if (e.repeat && !/left|right|\+$|^-$/.test(name)) return;
    run();
  });
  useFocusEffect(
    useCallback(() => {
      window.addEventListener('keydown', press, true);
      return () => window.removeEventListener('keydown', press, true);
    }, [press]),
  );
}
