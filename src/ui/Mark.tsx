import Svg, { Path } from 'react-native-svg';

import { color } from './theme';

/** La marca: un fotograma partido por el corte, con la segunda mitad desplazada. */
export function Mark({ size = 20 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" accessibilityElementsHidden>
      <Path d="M8 18 H34 L22 54 H8 Z" fill={color.text} />
      <Path d="M42 10 H56 V46 H30 Z" fill={color.beam} />
    </Svg>
  );
}
