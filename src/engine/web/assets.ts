declare global {
  /** Carpeta de la que cuelgan los archivos estáticos. La fija index.html cuando la web no está en la raíz. */
  var __ASSETS__: string | undefined;
}

/** Dirección de un archivo de `public/`. */
export function assetUrl(name: string): string {
  // Sin plantilla de texto a propósito: build:flat sustituye la dirección dentro de las comillas.
  const base = globalThis.__ASSETS__ ?? location.origin + (process.env.EXPO_BASE_URL ?? '') + '/';
  return new URL(name, base).href;
}
