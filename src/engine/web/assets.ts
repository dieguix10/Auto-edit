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

/** Carga un programa de `public/` que solo hace falta a veces. */
export function loadScript(name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tag = document.createElement('script');
    tag.src = assetUrl(name);
    tag.onload = () => resolve();
    tag.onerror = () => reject(new Error('No se ha podido cargar el decodificador'));
    document.head.appendChild(tag);
  });
}
