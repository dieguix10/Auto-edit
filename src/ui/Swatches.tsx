import { View } from 'react-native';

import { tick } from './haptics';
import { Icon } from './Icon';
import { Strip } from './Strip';
import { Tap } from './Tap';
import { color, space } from './theme';

const SIZE = 34;

/** Una opción entre varios colores. `none` añade la de no elegir ninguno. */
export function Swatches<T>({ label, options, value, onChange, none }: { label: string; options: { value: T; name: string; color: string }[]; value: T | null; onChange: (value: T | null) => void; none?: string }) {
  const dot = (key: string, name: string, active: boolean, fill: string | null, press: () => void) => (
    <Tap
      key={key}
      accessibilityRole="radio"
      accessibilityState={{ checked: active }}
      accessibilityLabel={name}
      onPress={() => {
        tick();
        press();
      }}
      style={{ width: SIZE + 8, height: SIZE + 8, borderRadius: SIZE, borderWidth: 2, padding: 2, borderColor: active ? color.beam : 'transparent' }}
    >
      <View style={{ flex: 1, borderRadius: SIZE, alignItems: 'center', justifyContent: 'center', backgroundColor: fill ?? color.raised, borderWidth: 1, borderColor: color.line }}>
        {fill ? null : <Icon name="close" size={15} tint={color.dim} />}
      </View>
    </Tap>
  );
  return (
    <Strip role="radiogroup" label={label} gap={space.xs}>
      {none ? dot('none', none, value == null, null, () => onChange(null)) : null}
      {options.map((o) => dot(o.name, o.name, o.value === value, o.color, () => onChange(o.value)))}
    </Strip>
  );
}
