import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Icon, type IconName } from './Icon';
import { Loader } from './Loader';
import { Tap } from './Tap';
import { Text } from './Text';
import { color, radius } from './theme';

interface ButtonProps {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'plain' | 'danger';
  icon?: IconName;
  disabled?: boolean;
  /** Trabajando: no se puede pulsar y lo enseña. */
  busy?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Button({ label, onPress, kind = 'primary', icon, disabled: off, busy, style }: ButtonProps) {
  const disabled = off || busy;
  const onLight = kind === 'primary' && !disabled;
  const tone = busy ? 'dim' : disabled ? 'faint' : onLight ? 'onLight' : kind === 'danger' ? 'danger' : 'text';
  return (
    <Tap
      onPress={onPress}
      disabled={disabled}
      look={onLight ? 'main' : undefined}
      style={[
        styles.button,
        kind === 'primary' && { backgroundColor: disabled ? color.raised : color.text },
        (kind === 'secondary' || kind === 'danger') && { backgroundColor: color.raised },
        style,
      ]}
    >
      {busy ? <Loader size={18} label={label} /> : icon ? <Icon name={icon} size={18} tint={color[tone]} /> : null}
      <Text variant="label" tone={tone} style={styles.label} numberOfLines={1}>
        {label}
      </Text>
    </Tap>
  );
}

export function IconButton({
  icon,
  label,
  onPress,
  disabled,
  filled,
  size = 20,
  keys,
  style,
}: {
  icon: IconName;
  /** Lo que lee VoiceOver. */
  label: string;
  onPress: () => void;
  disabled?: boolean;
  filled?: boolean;
  size?: number;
  keys?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Tap look="round" keys={keys} onPress={onPress} disabled={disabled} accessibilityLabel={label} hitSlop={4} style={[styles.icon, style]}>
      <View style={{ opacity: disabled ? 0.35 : 1 }}>
        <Icon name={icon} size={size} filled={filled} />
      </View>
    </Tap>
  );
}

const styles = StyleSheet.create({
  button: {
    height: 48,
    paddingHorizontal: 20,
    borderRadius: radius.full,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  label: { fontSize: 15 },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.full },
});
