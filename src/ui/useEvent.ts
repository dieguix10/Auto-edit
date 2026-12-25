import { useCallback, useLayoutEffect, useRef } from 'react';

/** Función que siempre es la misma por fuera y la última por dentro: quien la recibe no se vuelve a pintar. */
export function useEvent<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const live = useRef(fn);
  useLayoutEffect(() => {
    live.current = fn;
  });
  return useCallback((...args: A) => live.current(...args), []);
}
