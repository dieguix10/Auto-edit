import { useEffect } from 'react';

import { useAddPhotos } from '@/features/photo/useAddPhotos';
import { router } from '@/ui/nav';
import { useEvent } from '@/ui/useEvent';

import { bring } from './handoff';

interface Launch {
  files?: { getFile: () => Promise<File> }[];
}
declare global {
  interface Window {
    /** Chrome y Edge, con la app instalada. */
    launchQueue?: { setConsumer: (take: (launch: Launch) => void) => void };
  }
}

const PHOTO = /\.(jpe?g|png|webp|heic|heif|avif)$/i;

/** Recoge los archivos que se abren con AutoCut desde el Explorador: las fotos van al estudio y lo demás a un montaje nuevo. */
export function OpenWith() {
  const { add, route } = useAddPhotos();
  const take = useEvent(async ({ files }: Launch) => {
    if (!files?.length) return;
    const opened = await Promise.all(files.map((f) => f.getFile()));
    if (opened.every((f) => PHOTO.test(f.name))) {
      const next = route(await add(opened));
      if (next) router.push(next);
      return;
    }
    bring(opened);
    router.push('/project/new?start=auto');
  });
  useEffect(() => window.launchQueue?.setConsumer((launch) => void take(launch)), [take]);
  return null;
}
