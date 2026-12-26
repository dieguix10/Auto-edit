import type { PhotoStudioEngine } from './photoTypes';
import { Lab } from './web/photo/lab';
import { canColor } from './web/painter';

export const photoStudio: PhotoStudioEngine = {
  get available() {
    return canColor();
  },
  open: (uri, canvas) => Lab.open(uri, canvas),
};
