import Constants from 'expo-constants';
import { useState } from 'react';

import { readDiary } from '@/core/diary';
import { plural } from '@/core/format';
import { canCopy, copyText, environment } from '@/data/copyText';
import { Button } from '@/ui/Button';
import { Notice } from '@/ui/Notice';

/** Archivos que no han entrado, por qué, y un informe para pedir ayuda desde un móvil. */
export function Trouble({ count, lines }: { count: number; lines: string[] }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  const copy = async () => {
    // Los avisos llevan el nombre del archivo; el informe no lo necesita.
    setCopied(await copyText([`AutoCut ${Constants.expoConfig?.version ?? ''}`, environment, readDiary()].join('\n')));
  };
  return (
    <>
      <Notice kind="error" title={count === 1 ? 'Un archivo no se ha añadido' : `${plural(count, 'archivo', 'archivos')} no se han añadido`}>
        {lines.join('\n')}
      </Notice>
      {canCopy ? (
        <Button label={copied ? 'Detalles copiados' : copied === false ? 'No se ha podido copiar' : 'Copiar los detalles del fallo'} kind="secondary" onPress={() => void copy()} />
      ) : null}
    </>
  );
}
