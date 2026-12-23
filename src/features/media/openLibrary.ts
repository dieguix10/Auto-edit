import * as ImagePicker from 'expo-image-picker';

import { LIMITS } from '@/core/validation';

/** Selector de Fotos del sistema. null si se cancela. */
export async function openLibrary(): Promise<ImagePicker.ImagePickerAsset[] | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['videos', 'images'],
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
