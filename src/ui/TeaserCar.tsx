import Svg, { Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';

/** Cupé a contraluz: solo el filo del techo, la línea de cintura y el haz del faro. */
export function TeaserCar({ width }: { width: number }) {
  const height = width * 0.56;
  const roof = 'M58 141 C64 131 82 126 104 122 C130 117 148 112 164 103 C190 88 216 79 250 78 C286 77 312 88 338 104 C352 112 364 115 371 120 C376 124 377 131 376 139';
  const belt = 'M112 128 C160 119 228 115 292 116 C326 116.5 350 119 368 124';
  const glass = 'M176 105 C198 92 220 86 250 85.5 C278 85 298 92 318 104';
  return (
    <Svg width={width} height={height} viewBox="0 0 400 224" accessibilityLabel="Silueta de un coche a contraluz">
      <Defs>
        <LinearGradient id="rim" x1="58" y1="0" x2="376" y2="0" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#B4D2FF" stopOpacity="0.9" />
          <Stop offset="0.28" stopColor="#FFFFFF" stopOpacity="0.5" />
          <Stop offset="0.6" stopColor="#FFFFFF" stopOpacity="0.95" />
          <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0.05" />
        </LinearGradient>
        <LinearGradient id="soft" x1="112" y1="0" x2="368" y2="0" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0" />
          <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity="0.32" />
          <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
        </LinearGradient>
        <RadialGradient id="halo" cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor="#8FA8CC" stopOpacity="0.34" />
          <Stop offset="1" stopColor="#8FA8CC" stopOpacity="0" />
        </RadialGradient>
        <LinearGradient id="beam" x1="70" y1="0" x2="0" y2="0" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#CFE2FF" stopOpacity="0.4" />
          <Stop offset="1" stopColor="#CFE2FF" stopOpacity="0" />
        </LinearGradient>
        <RadialGradient id="lamp" cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor="#E6F0FF" stopOpacity="0.85" />
          <Stop offset="1" stopColor="#B4D2FF" stopOpacity="0" />
        </RadialGradient>
        <LinearGradient id="floor" x1="20" y1="0" x2="390" y2="0" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#B4D2FF" stopOpacity="0.5" />
          <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity="0.14" />
          <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
        </LinearGradient>
      </Defs>
      <Ellipse cx="226" cy="104" rx="172" ry="92" fill="url(#halo)" />
      <Path d="M74 135 L0 120 L0 178 L74 140 Z" fill="url(#beam)" />
      <Path
        d={`${roof} C376 152 374 160 366 165 L62 168 C54 164 52 150 58 141 Z`}
        fill="#050506"
      />
      <G fill="#000">
        <Ellipse cx="116" cy="160" rx="23" ry="23" />
        <Ellipse cx="318" cy="160" rx="24" ry="24" />
      </G>
      <G fill="none" strokeLinecap="round">
        <Path d={roof} stroke="url(#rim)" strokeWidth="1.8" />
        <Path d={glass} stroke="url(#soft)" strokeWidth="1" />
        <Path d={belt} stroke="url(#soft)" strokeWidth="1.2" />
        <Path d="M95 153 A24 24 0 0 1 137 152" stroke="#FFFFFF" strokeOpacity="0.28" strokeWidth="1.1" />
        <Path d="M296 152 A25 25 0 0 1 341 153" stroke="#FFFFFF" strokeOpacity="0.2" strokeWidth="1.1" />
        <Path d="M30 184 H380" stroke="url(#floor)" strokeWidth="1" />
        <Path d="M70 137 C78 133 88 131 98 131" stroke="#F3F8FF" strokeWidth="2.4" />
      </G>
      <Ellipse cx="80" cy="135" rx="34" ry="18" fill="url(#lamp)" />
    </Svg>
  );
}
