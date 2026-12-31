import type { RefObject } from 'react';
import type { ScrollViewInstance } from 'react-native';

/** Solo hace falta en el navegador, que también quiere los gestos para él. */
export function useTouchGuard(_scroll: RefObject<ScrollViewInstance | null>, _held: RefObject<boolean>, _onZoom: (factor: number) => void): void {}
