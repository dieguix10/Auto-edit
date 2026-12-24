/* Abre fotos HEIC con libheif (LGPL 3.0, heic-license.txt) en el propio dispositivo. Funciona en un hilo aparte y, si no se puede, en la página. */
(() => {
  const alone = typeof document === 'undefined';
  if (alone) importScripts('heic-decoder.js');
  let ready;

  self.decodeHeic = async (buffer) => {
    ready ??= Promise.resolve(self.libheif());
    const lib = await ready;
    const images = new lib.HeifDecoder().decode(new Uint8Array(buffer));
    if (!images.length) throw new Error('HEIC');
    const image = images.find((i) => i.is_primary?.()) ?? images[0];
    try {
      const pixels = new ImageData(image.get_width(), image.get_height());
      await new Promise((resolve, reject) => image.display(pixels, (done) => (done ? resolve() : reject(new Error('HEIC')))));
      return pixels;
    } finally {
      for (const i of images) i.free?.();
    }
  };

  if (alone) {
    self.onmessage = async ({ data: { id, buffer } }) => {
      try {
        const pixels = await self.decodeHeic(buffer);
        self.postMessage({ id, pixels }, [pixels.data.buffer]);
      } catch (error) {
        self.postMessage({ id, error: String(error?.message ?? error) });
      }
    };
  }
})();
