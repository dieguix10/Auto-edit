import { Tabs } from 'expo-router/js-tabs';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TAB_BAR_ID } from '@/ui/hero';
import { Icon, type IconName } from '@/ui/Icon';
import { crossfade } from '@/ui/nav';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { Sidebar, type Place } from '@/ui/Sidebar';
import { color, MAX_WIDTH } from '@/ui/theme';
import { useWide } from '@/ui/wide';

const TABS: Record<string, { label: string; icon: IconName }> = {
  index: { label: 'Inicio', icon: 'home' },
  templates: { label: 'Plantillas', icon: 'templates' },
  settings: { label: 'Ajustes', icon: 'settings' },
};

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const wide = useWide();
  return (
    <Tabs
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: color.bg }, tabBarPosition: wide ? 'left' : 'bottom' }}
      tabBar={({ state, navigateToTab }) => wide ? <Sidebar at={state.routes[state.index].name as Place} /> : (
        <View nativeID={TAB_BAR_ID} style={[styles.bar, { paddingBottom: Math.max(insets.bottom - 6, 8) }]} accessibilityRole="tablist">
          <View style={styles.inner}>
            {state.routes.map((route, i) => {
              const tab = TABS[route.name];
              if (!tab) return null;
              const active = state.index === i;
              return (
                <Tap
                  key={route.key}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  onPress={() => (active ? navigateToTab(route.key) : crossfade(() => navigateToTab(route.key)))}
                  style={styles.tab}
                >
                  <Icon name={tab.icon} size={21} tint={active ? color.text : color.faint} />
                  <Text variant="small" tone={active ? 'text' : 'faint'} style={styles.label}>
                    {tab.label}
                  </Text>
                </Tap>
              );
            })}
          </View>
        </View>
      )}
    >
      <Tabs.Screen name="index" />
      <Tabs.Screen name="templates" />
      <Tabs.Screen name="settings" />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.78)', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line, paddingTop: 8, backdropFilter: 'blur(24px)', WebkitBackdropFilter: 'blur(24px)' } as ViewStyle,
  inner: { flexDirection: 'row', width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' },
  tab: { flex: 1, alignItems: 'center', gap: 3, paddingVertical: 2 },
  label: { fontSize: 11, lineHeight: 14 },
});
