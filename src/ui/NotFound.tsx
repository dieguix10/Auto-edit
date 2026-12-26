import { Button } from './Button';
import { router } from './nav';
import { Screen } from './Screen';
import { Text } from './Text';

export function NotFound({ what = 'Este proyecto' }: { what?: string }) {
  return (
    <Screen title="No encontrado">
      <Text tone="dim">{what} ya no existe en este dispositivo.</Text>
      <Button label="Ir al inicio" kind="secondary" onPress={() => router.replace('/')} />
    </Screen>
  );
}
