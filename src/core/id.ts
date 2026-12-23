let counter = 0;

/** Identificador local. No necesita ser imprevisible, solo único en el dispositivo. */
export function createId(prefix: string): string {
  counter = (counter + 1) % 46656;
  const time = Date.now().toString(36);
  const random = Math.floor(Math.random() * 1e9).toString(36);
  return `${prefix}_${time}${counter.toString(36)}${random}`;
}
