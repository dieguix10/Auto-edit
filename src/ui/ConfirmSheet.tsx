import { StyleSheet, View } from 'react-native';

import { Button } from './Button';
import { Sheet } from './Sheet';
import { Text } from './Text';
import { space } from './theme';

export function ConfirmSheet({
  visible,
  title,
  message,
  action,
  onConfirm,
  onClose,
}: {
  visible: boolean;
  title: string;
  message: string;
  action: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet visible={visible} onClose={onClose}>
      <View style={styles.text}>
        <Text variant="title">{title}</Text>
        <Text tone="dim">{message}</Text>
      </View>
      <Button
        label={action}
        kind="danger"
        onPress={() => {
          onClose();
          onConfirm();
        }}
      />
      <Button label="Cancelar" kind="plain" onPress={onClose} />
    </Sheet>
  );
}

const styles = StyleSheet.create({ text: { gap: space.s, paddingBottom: space.l, paddingTop: space.s } });
