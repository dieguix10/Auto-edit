import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { usePreferences } from '@/data/preferences';
import { photoStudio } from '@/engine/photo';
import { ModeSwitch } from '@/features/home/ModeSwitch';
import { PhotoHome } from '@/features/home/PhotoHome';
import { VideoHome } from '@/features/home/VideoHome';
import { Mark } from '@/ui/Mark';
import { Text } from '@/ui/Text';
import { color, MAX_WIDTH, space, TAB_BAR } from '@/ui/theme';

export default function Home() {
  const insets = useSafeAreaInsets();
  const saved = usePreferences((s) => s.home);
  const mode = photoStudio.available ? saved : 'video';
  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      {mode === 'photos' ? <PhotoHome /> : <VideoHome />}
      <Text variant="small" tone="faint" style={styles.note}>
        Todo se procesa en tu dispositivo. Tus vídeos y tus fotos no se suben a ningún sitio.
      </Text>
      <View style={[styles.bar, { top: insets.top }]}>
        <View style={styles.brand} accessibilityLabel="AutoCut AI">
          <Mark size={22} />
          <Text variant="heading">AutoCut</Text>
        </View>
        {photoStudio.available ? <ModeSwitch value={mode} onChange={(home) => usePreferences.getState().set({ home })} /> : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.bg },
  content: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', paddingBottom: TAB_BAR + space.xxl, gap: 36 },
  bar: { position: 'absolute', left: 0, right: 0, height: 60, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: space.gutter, paddingRight: space.l },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  note: { paddingHorizontal: space.gutter, textAlign: 'center' },
});
