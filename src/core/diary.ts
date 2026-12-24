/**
 * Diario técnico de la sesión, para poder diagnosticar un fallo en un móvil que no tenemos delante.
 * Vive solo en memoria y no sale del dispositivo: lo copia el usuario si quiere. Nunca lleva nombres de archivo.
 */
const lines: string[] = [];
const MAX = 40;
const start = Date.now();

export function note(text: string): void {
  lines.push(`${((Date.now() - start) / 1000).toFixed(1)}s ${text}`);
  if (lines.length > MAX) lines.shift();
}

export function noteError(where: string, error: unknown): void {
  note(`${where}: ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`.slice(0, 300));
}

export function readDiary(): string {
  return lines.join('\n');
}
