import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useEffect } from 'react';

/**
 * Impide que la pantalla se apague durante un trabajo largo.
 * Es una mejora, no un requisito: si el sistema la niega, el trabajo sigue.
 */
export function useStayAwake(tag: string): void {
  useEffect(() => {
    const active = activateKeepAwakeAsync(tag).then(
      () => true,
      () => false,
    );
    return () => {
      void active.then((held) => (held ? deactivateKeepAwake(tag) : undefined));
    };
  }, [tag]);
}
