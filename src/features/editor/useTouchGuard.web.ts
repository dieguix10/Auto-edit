import { useEffect, type RefObject } from 'react';
import type { ScrollViewInstance } from 'react-native';

import { useEvent } from '@/ui/useEvent';

/**
 * Evita que el navegador desplace la tira, amplíe la página o vuelva atrás mientras se arrastra un
 * borde, se mueve un clip o se pellizca. React escucha estos eventos sin poder cancelarlos.
 * Con ratón, la rueda desplaza la tira y con Ctrl la acerca.
 */
export function useTouchGuard(scroll: RefObject<ScrollViewInstance | null>, held: RefObject<boolean>, onZoom: (factor: number) => void): void {
  const zoom = useEvent(onZoom);
  useEffect(() => {
    const node = scroll.current?.getScrollableNode() as unknown as HTMLElement | undefined;
    if (!node) return;
    const start = (e: TouchEvent) => {
      if (e.cancelable && (e.touches.length > 1 || (e.target as Element).closest('[data-grip]'))) e.preventDefault();
    };
    const move = (e: TouchEvent) => {
      if (e.cancelable && (held.current || e.touches.length > 1)) e.preventDefault();
    };
    const menu = (e: Event) => e.preventDefault();
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (held.current) return;
      // Firefox cuenta en líneas; los demás, en píxeles.
      const unit = e.deltaMode === 1 ? 16 : 1;
      // Un pellizco en el panel táctil del portátil llega como rueda con Ctrl.
      if (e.ctrlKey || e.metaKey) zoom(Math.exp(-e.deltaY * unit * 0.0022));
      else node.scrollLeft += (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * unit;
    };
    // Con ratón, mantener pulsado levanta el clip en vez de arrastrar la tira.
    node.dataset.hold = 'true';
    const active = { passive: false };
    node.addEventListener('wheel', wheel, active);
    node.addEventListener('touchstart', start, active);
    node.addEventListener('touchmove', move, active);
    node.addEventListener('contextmenu', menu);
    return () => {
      node.removeEventListener('wheel', wheel);
      node.removeEventListener('touchstart', start);
      node.removeEventListener('touchmove', move);
      node.removeEventListener('contextmenu', menu);
    };
  }, [scroll, held, zoom]);
}
