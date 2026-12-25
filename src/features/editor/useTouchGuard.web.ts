import { useEffect, type RefObject } from 'react';
import type { ScrollViewInstance } from 'react-native';

/**
 * Evita que el navegador desplace la tira, amplíe la página o vuelva atrás mientras se arrastra un
 * borde, se mueve un clip o se pellizca. React escucha estos eventos sin poder cancelarlos.
 */
export function useTouchGuard(scroll: RefObject<ScrollViewInstance | null>, held: RefObject<boolean>): void {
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
    const active = { passive: false };
    node.addEventListener('touchstart', start, active);
    node.addEventListener('touchmove', move, active);
    node.addEventListener('contextmenu', menu);
    return () => {
      node.removeEventListener('touchstart', start);
      node.removeEventListener('touchmove', move);
      node.removeEventListener('contextmenu', menu);
    };
  }, [scroll, held]);
}
