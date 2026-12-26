import { ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { usePreferences } from '@/data/preferences';
import { photoStudio } from '@/engine/photo';
import { HEADER } from '@/features/home/layout';
import { ModeSwitch } from '@/features/home/ModeSwitch';
import { PhotoHome } from '@/features/home/PhotoHome';
import { VideoHome } from '@/features/home/VideoHome';
import { Appear } from '@/ui/Appear';
import { Mark } from '@/ui/Mark';
import { Text } from '@/ui/Text';
import { color, MAX_WIDTH, space, TAB_BAR } from '@/ui/theme';

export default function Home() {
  const insets = useSafeAreaInsets();
  const saved = usePreferences((s) => s.home);
  const mode = photoStudio.available ? saved : 'video';
  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content} stickyHeaderIndices={[0]} showsVerticalScrollIndicator={false}>
      <View style={[styles.bar, { height: HEADER + insets.top, paddingTop: insets.top }]}>
        <View style={styles.brand} accessibilityLabel="AutoCut AI">
          <Mark size={20} />
          <Text variant="heading">AutoCut</Text>
        </View>
        {photoStudio.available ? <ModeSwitch value={mode} onChange={(home) => usePreferences.getState().set({ home })} /> : null}
      </View>
      <Appear key={mode} rise={0} style={styles.sections}>
        {mode === 'photos' ? <PhotoHome /> : <VideoHome />}
      </Appear>
      <Text variant="small" tone="faint" style={styles.note}>
        Todo se procesa en tu dispositivo. Tus vídeos y tus fotos no se suben a ningún sitio.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.bg },
  content: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', paddingBottom: TAB_BAR + space.xxl },
  sections: { gap: 48 },
  // El contenido pasa por debajo, igual que en la barra inferior.
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.gutter, backgroundColor: 'rgba(0,0,0,0.78)', backdropFilter: 'blur(24px)', WebkitBackdropFilter: 'blur(24px)' } as ViewStyle,
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  note: { paddingHorizontal: space.gutter, paddingTop: 48, textAlign: 'center' },
});
