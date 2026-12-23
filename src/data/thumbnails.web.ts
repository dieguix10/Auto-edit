import { ALL_FORMATS, BlobSource, CanvasSink, Input } from 'mediabunny';

import { blobForUri } from './blobRegistry';

export type ThumbnailSource = string;

export async function extractFrame(uri: string, time: number): Promise<ThumbnailSource> {
  const blob = blobForUri(uri);
  if (!blob) throw new Error('Archivo no disponible');
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Error('Sin vídeo');
    const landscape = (await track.getDisplayWidth()) >= (await track.getDisplayHeight());
    const sink = new CanvasSink(track, landscape ? { width: 480 } : { height: 480 });
    const frame = await sink.getCanvas(Math.max(time, await track.getFirstTimestamp()));
    if (!frame) throw new Error('Sin fotograma');
    const canvas = frame.canvas as HTMLCanvasElement;
    return canvas.toDataURL('image/jpeg', 0.8);
  } finally {
    input.dispose();
  }
}
