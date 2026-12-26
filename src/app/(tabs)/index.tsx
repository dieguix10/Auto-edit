import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { usePreferences } from '@/data/preferences';
import { photoStudio } from '@/engine/photo';
import { HEADER } from '@/features/home/layout';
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
    <ScrollView style={styles.root} contentContainerStyle={[styles.content, { paddingTop: insets.top }]} showsVerticalScrollIndicator={false}>
      <View>
        <View style={styles.bar}>
          <View style={styles.brand} accessibilityLabel="AutoCut AI">
            <Mark size={20} />
            <Text variant="heading">AutoCut</Text>
          </View>
          {photoStudio.available ? <ModeSwitch value={mode} onChange={(home) => usePreferences.getState().set({ home })} /> : null}
        </View>
        <View style={styles.sections}>{mode === 'photos' ? <PhotoHome /> : <VideoHome />}</View>
      </View>
      <Text variant="small" tone="faint" style={styles.note}>
        Todo se procesa en tu dispositivo. Tus vídeos y tus fotos no se suben a ningún sitio.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.bg },
  content: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', paddingBottom: TAB_BAR + space.xxl, gap: 48 },
  sections: { gap: 48 },
  bar: { height: HEADER, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.gutter },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  note: { paddingHorizontal: space.gutter, textAlign: 'center' },
});
