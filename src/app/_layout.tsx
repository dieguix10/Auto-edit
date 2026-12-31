import { Figtree_400Regular } from '@expo-google-fonts/figtree/400Regular';
import { Figtree_500Medium } from '@expo-google-fonts/figtree/500Medium';
import { Figtree_600SemiBold } from '@expo-google-fonts/figtree/600SemiBold';
import { useFonts } from 'expo-font';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { usePreferences } from '@/data/preferences';
import { usePresets } from '@/data/presets';
import { useProjects } from '@/data/projects';
import { flushWrites } from '@/data/storage';
import { useTaste } from '@/data/taste';
import { OpenWith } from '@/features/media/OpenWith';
import { DropVeil } from '@/ui/DropVeil';
import '@/ui/mouse';
import { Arrival } from '@/ui/nav';
import { hideSplash } from '@/ui/splash';
import { color, font } from '@/ui/theme';

void SplashScreen.preventAutoHideAsync();

const theme = { ...DarkTheme, colors: { ...DarkTheme.colors, background: color.bg, card: color.bg } };

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    [font.regular]: Figtree_400Regular,
    [font.medium]: Figtree_500Medium,
    [font.semibold]: Figtree_600SemiBold,
  });
  const ready = useProjects((s) => s.ready);
  const visible = ready && (fontsLoaded || fontError != null);

  useEffect(() => {
    void usePreferences.getState().load();
    void usePresets.getState().load();
    void useTaste.getState().load();
    void useProjects.getState().load();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') flushWrites();
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (visible) void hideSplash();
  }, [visible]);

  if (!visible) return null;
  return (
    <SafeAreaProvider>
      <ThemeProvider value={theme}>
        <StatusBar style="light" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.bg } }}>
          <Stack.Screen name="project/[id]/processing" options={{ gestureEnabled: false, animation: 'fade' }} />
        </Stack>
        <Arrival />
        <OpenWith />
        <DropVeil />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
