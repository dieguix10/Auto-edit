/** Lo que hace cada tecla: 'space', 's', 'left', 'shift+left', 'mod+z'… `mod` es Ctrl, o Cmd en un Mac. */
export type Keys = Record<string, () => void>;

/** Los atajos son para el teclado de un ordenador. */
export function useKeys(_keys: Keys): void {}
