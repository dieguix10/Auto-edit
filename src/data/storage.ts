import AsyncStorage from '@react-native-async-storage/async-storage';

/** Lectura tolerante: un dato corrupto no debe impedir que la app arranque. */
export async function readJson<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

const pending = new Map<string, { value: () => unknown; timer: ReturnType<typeof setTimeout> }>();

/** Agrupa escrituras seguidas: arrastrar un recorte cambia el proyecto muchas veces por segundo. */
export function writeJsonSoon(key: string, value: () => unknown): void {
  const waiting = pending.get(key);
  if (waiting) clearTimeout(waiting.timer);
  const timer = setTimeout(() => {
    pending.delete(key);
    AsyncStorage.setItem(key, JSON.stringify(value())).catch(() => {});
  }, 250);
  pending.set(key, { value, timer });
}

/** Escribe ya lo que estuviera en espera, por ejemplo al pasar a segundo plano. */
export function flushWrites(): void {
  for (const [key, { value, timer }] of pending) {
    clearTimeout(timer);
    AsyncStorage.setItem(key, JSON.stringify(value())).catch(() => {});
  }
  pending.clear();
}
