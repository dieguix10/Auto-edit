import { View } from 'react-native';

import type { StageProps } from './stage';

/** En el iPhone nativo todavía no hay motor de fotos: la pantalla lo dice antes de llegar aquí. */
export function PhotoStage(_props: StageProps) {
  return <View style={{ flex: 1 }} />;
}
