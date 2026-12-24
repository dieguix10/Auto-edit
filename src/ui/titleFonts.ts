import { Anton_400Regular } from '@expo-google-fonts/anton/400Regular';
import { Caveat_700Bold } from '@expo-google-fonts/caveat/700Bold';
import { InstrumentSerif_400Regular } from '@expo-google-fonts/instrument-serif/400Regular';
import { SpaceMono_400Regular } from '@expo-google-fonts/space-mono/400Regular';
import { loadAsync } from 'expo-font';

import { titleFont } from './theme';

let loading: Promise<void> | null = null;

/** Se piden al abrir algo que las usa, no al arrancar: así la portada no espera por ellas. */
export function loadTitleFonts(): Promise<void> {
  loading ??= loadAsync({
    [titleFont.serif]: InstrumentSerif_400Regular,
    [titleFont.poster]: Anton_400Regular,
    [titleFont.hand]: Caveat_700Bold,
    [titleFont.mono]: SpaceMono_400Regular,
  }).catch(() => {
    loading = null;
  });
  return loading;
}
