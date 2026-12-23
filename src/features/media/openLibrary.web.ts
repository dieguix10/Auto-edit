import type { ImagePickerAsset } from 'expo-image-picker';

const VIDEO = /\.(mp4|m4v|mov|webm|mkv)$/i;
const PHOTO = /\.(jpe?g|png|webp|heic|heif|gif|avif)$/i;

/**
 * Selector del navegador. No usa el de expo-image-picker porque ese abre todos los vídeos a la vez
 * en etiquetas <video> y espera sin límite; en un móvil puede no responder nunca.
 * La duración y el tamaño de los vídeos los lee después el motor.
 */
export async function openLibrary(): Promise<ImagePickerAsset[] | null> {
  const files = await chooseFiles();
  if (files.length === 0) return null;
  const assets: ImagePickerAsset[] = [];
  for (const file of files) {
    const type = kindOf(file);
    const uri = type === 'image' ? URL.createObjectURL(file) : '';
    const size = type === 'image' ? await photoSize(uri) : { width: 0, height: 0 };
    if (uri) URL.revokeObjectURL(uri);
    assets.push({ uri: '', file, fileName: file.name, fileSize: file.size, type, ...size });
  }
  return assets;
}

function chooseFiles(): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'video/*,image/*';
    input.multiple = true;
    input.style.display = 'none';
    const finish = () => {
      input.remove();
      resolve(Array.from(input.files ?? []));
    };
    input.addEventListener('change', finish, { once: true });
    input.addEventListener('cancel', finish, { once: true });
    document.body.appendChild(input);
    input.click();
  });
}

/** Algunos móviles entregan el archivo sin tipo: entonces decide la extensión. */
function kindOf(file: File): 'video' | 'image' | undefined {
  if (file.type.startsWith('video/') || (!file.type && VIDEO.test(file.name))) return 'video';
  if (file.type.startsWith('image/') || (!file.type && PHOTO.test(file.name))) return 'image';
  return undefined;
}

function photoSize(uri: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const image = new Image();
    const done = () => resolve({ width: image.naturalWidth, height: image.naturalHeight });
    image.onload = done;
    image.onerror = done;
    setTimeout(done, 8000);
    image.src = uri;
  });
}
