import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';

import { TITLE_ORDER, TITLE_STYLES } from '@/core/effects';
import type { TitleStyle } from '@/core/types';
import { tick } from '@/ui/haptics';
import { Strip } from '@/ui/Strip';
import { Tap } from '@/ui/Tap';
import { Text } from '@/ui/Text';
import { color, radius, titleFont } from '@/ui/theme';
import { loadTitleFonts } from '@/ui/titleFonts';

const LETTER: Record<TitleStyle, { fontFamily: string; fontSize: number; textTransform?: 'uppercase'; letterSpacing?: number }> = {
  clean: { fontFamily: titleFont.semibold, fontSize: 16 },
  cinema: { fontFamily: titleFont.regular, fontSize: 13, textTransform: 'uppercase', letterSpacing: 3 },
  bold: { fontFamily: titleFont.semibold, fontSize: 17, textTransform: 'uppercase', letterSpacing: -0.6 },
  serif: { fontFamily: titleFont.serif, fontSize: 22 },
  poster: { fontFamily: titleFont.poster, fontSize: 18, textTransform: 'uppercase' },
  hand: { fontFamily: titleFont.hand, fontSize: 24 },
  mono: { fontFamily: titleFont.mono, fontSize: 14 },
  box: { fontFamily: titleFont.semibold, fontSize: 15 },
  outline: { fontFamily: titleFont.poster, fontSize: 18, textTransform: 'uppercase' },
  neon: { fontFamily: titleFont.medium, fontSize: 16 },
};

/** Estilos de letra, cada uno escrito con la suya. */
export function FaceChips({ value, onChange }: { value: TitleStyle; onChange: (value: TitleStyle) => void }) {
  const [, setLoaded] = useState(false);
  useEffect(() => {
    let alive = true;
    void loadTitleFonts().then(() => alive && setLoaded(true));
    return () => {
      alive = false;
    };
  }, []);
  return (
    <Strip role="radiogroup" label="Estilo de letra">
      {TITLE_ORDER.map((id) => {
        const active = id === value;
        return (
          <Tap
            key={id}
            accessibilityRole="radio"
            accessibilityState={{ checked: active }}
            onPress={() => {
              tick();
              onChange(id);
            }}
            style={[styles.chip, active && styles.active]}
          >
            <Text style={[LETTER[id], styles.name]} tone={active ? 'onLight' : 'text'} numberOfLines={1}>
              {TITLE_STYLES[id]}
            </Text>
          </Tap>
        );
      })}
    </Strip>
  );
}

const styles = StyleSheet.create({
  chip: { height: 46, paddingHorizontal: 16, borderRadius: radius.m, backgroundColor: color.raised, justifyContent: 'center' },
  active: { backgroundColor: color.text },
  name: { lineHeight: 30 },
});
