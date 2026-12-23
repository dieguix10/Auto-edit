import { createVideoPlayer, type VideoThumbnail } from 'expo-video';

export type ThumbnailSource = VideoThumbnail | string;

/** Fotograma de un vídeo, extraído por el sistema. */
export async function extractFrame(uri: string, time: number): Promise<ThumbnailSource> {
  const player = createVideoPlayer(uri);
  try {
    const [frame] = await player.generateThumbnailsAsync([time], { maxWidth: 480, maxHeight: 480 });
    if (!frame) throw new Error('Sin fotograma');
    return frame;
  } finally {
    player.release();
  }
}
