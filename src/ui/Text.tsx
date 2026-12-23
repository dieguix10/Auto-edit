import { Text as RNText, type TextProps, type TextStyle } from 'react-native';

import { color, font } from './theme';

const variants = {
  display: { fontFamily: font.semibold, fontSize: 32, lineHeight: 37, letterSpacing: -0.9 },
  title: { fontFamily: font.semibold, fontSize: 20, lineHeight: 26, letterSpacing: -0.35 },
  heading: { fontFamily: font.medium, fontSize: 16, lineHeight: 22, letterSpacing: -0.15 },
  body: { fontFamily: font.regular, fontSize: 15, lineHeight: 22 },
  label: { fontFamily: font.medium, fontSize: 14, lineHeight: 19 },
  small: { fontFamily: font.regular, fontSize: 13, lineHeight: 18 },
  time: { fontFamily: font.medium, fontSize: 13, lineHeight: 18, fontVariant: ['tabular-nums'] },
} satisfies Record<string, TextStyle>;

export interface Props extends TextProps {
  variant?: keyof typeof variants;
  tone?: 'text' | 'dim' | 'faint' | 'beam' | 'danger' | 'onLight';
}

export function Text({ variant = 'body', tone = 'text', style, ...rest }: Props) {
  return (
    <RNText
      maxFontSizeMultiplier={1.4}
      role={variant === 'display' || variant === 'title' ? 'heading' : undefined}
      {...rest}
      style={[variants[variant], { color: color[tone] }, style]}
    />
  );
}
