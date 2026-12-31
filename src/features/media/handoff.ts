import { describe, openLibrary, opensAtOnce, type Wanted } from './openLibrary';

type Chosen = ReturnType<typeof openLibrary>;
let pending: Chosen | null = null;

/** Abre la galería desde la portada, sin pasar antes por una pantalla vacía. */
export function chooseAhead(want: Wanted): void {
  pending = opensAtOnce ? openLibrary(want) : null;
}

/** Archivos que ya se tienen: se han soltado en la portada o se han abierto con AutoCut. */
export function bring(files: File[]): void {
  pending = describe(files);
}

/** Lo que se está eligiendo desde la pantalla anterior, si hay algo. Solo se entrega una vez. */
export function takeChosen(): Chosen | null {
  const chosen = pending;
  pending = null;
  return chosen;
}
