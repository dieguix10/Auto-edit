import type { PhotoStudioEngine } from './photoTypes';

/** En el iPhone nativo todavía no existe: el revelado está hecho sobre la tarjeta gráfica del navegador. */
export const photoStudio: PhotoStudioEngine = {
  available: false,
  open: () => Promise.reject(new Error('El estudio de fotos solo está en la versión web.')),
};
