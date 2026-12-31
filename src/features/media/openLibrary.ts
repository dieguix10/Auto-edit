import * as ImagePicker from 'expo-image-picker';

import { LIMITS } from '@/core/validation';

export type Wanted = 'all' | 'photos' | 'videos';

/** Selector de Fotos del sistema. null si se cancela. */
export async function openLibrary(want: Wanted): Promise<ImagePicker.ImagePickerAsset[] | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: want === 'photos' ? ['images'] : want === 'videos' ? ['videos'] : ['videos', 'images'],
    allowsMultipleSelection: true,
    orderedSelection: true,
    selectionLimit: LIMITS.files,
    exif: true,
    quality: 1,
    // El original tal cual: pedir una versión «compatible» haría que iOS recodificara cada vídeo.
    preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Current,
  });
  return result.canceled || result.assets.length === 0 ? null : result.assets;
}

/** Solo un ordenador deja soltar archivos en la app. */
export const describe = async (_files: File[]): Promise<ImagePicker.ImagePickerAsset[] | null> => null;

/** Solo Safari hace esperar a la página mientras prepara un vídeo; el selector nativo lo enseña él. */
export const preparesVideos = false;

/** El selector nativo se presenta sobre una pantalla quieta, no en mitad de un cambio. */
export const opensAtOnce = false;
