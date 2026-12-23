import { requireOptionalNativeModule, type NativeModule } from 'expo-modules-core';

type Events = {
  onProgress: (event: { taskId: string; progress: number }) => void;
};

interface NativeProbe {
  duration: number;
  width: number;
  height: number;
  hasAudio: boolean;
  capturedAt: number | null;
  playable: boolean;
  codec: string | null;
}

interface NativeSegment {
  kind: 'video' | 'photo';
  uri: string;
  start: number;
  duration: number;
  fadeIn: number;
  fadeOut: number;
}

declare class AutocutEngineModule extends NativeModule<Events> {
  probe(uri: string): Promise<NativeProbe>;
  analyze(
    uri: string,
    times: number[],
    gridWidth: number,
    gridHeight: number,
    taskId: string,
  ): Promise<{ t: number; luma: number; motion: number; sharpness: number }[]>;
  render(
    job: { width: number; height: number; fps: number; segments: NativeSegment[] },
    taskId: string,
  ): Promise<{ uri: string; duration: number; warnings: string[] }>;
  cancel(taskId: string): void;
}

/** null en Expo Go y en Android: ahí no existe este módulo. */
export default requireOptionalNativeModule<AutocutEngineModule>('AutocutEngine');
