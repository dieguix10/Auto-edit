import { COOL, STOPS, TINT, WARM } from '@/core/photo/auto';
import { HUES, MAX_MASKS } from '@/core/photo/edit';

import { GRADE } from '../shader';

export const VERTEX = `#version 300 es
uniform float uUp;
out vec2 uv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  uv = uUp > 0.5 ? vec2(p.x, 1.0 - p.y) : p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const f = (n: number) => n.toFixed(4);

/** Orden de las máscaras dentro del sombreador. */
export const MASK_INDEX = { area: 0, brush: 0, linear: 1, radial: 2, light: 3, color: 4 } as const;

/**
 * El revelado entero de una foto en una pasada. Se trabaja en coma flotante de principio a fin, así que
 * encadenar ajustes no va perdiendo niveles; solo se redondea al final, con un punto de ruido.
 *
 * Orden: ruido y nitidez → bruma → luz → curvas → color → etalonaje → aspecto → viñeta y grano.
 * Los ajustes de cada máscara se suman a los generales en cada punto, antes de aplicar nada.
 */
export const FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler3D;
precision highp sampler2DArray;
in vec2 uv;
out vec4 color;
uniform sampler2D uPhoto, uSoft, uGuide, uHaze, uCurve;
uniform sampler3D uLut;
uniform sampler2DArray uMasks;
uniform mat3 uMap, uToLms, uFromLms, uToSrgb, uFromSrgb;
uniform vec4 uView;
/** Medida de la foto en partes de su lado mayor, y la del recorte. */
uniform vec2 uLong, uFrame;
uniform vec3 uAir;
uniform float uFree, uPlain, uClip;
// Luz: exposición, contraste, luces, sombras. Color: temperatura, matiz, saturación, intensidad.
uniform vec4 uLight, uColor;
// Claridad, textura, bruma, nitidez. Ruido, blancos, negros.
uniform vec4 uDetail4;
uniform vec3 uEnds;
uniform float uHasCurve, uHasLab, uHasGrade, uLutWide;
uniform vec3 uMix[8];
uniform vec4 uWheel[3];
uniform float uBalance;
// Viñeta, su tamaño, grano, su tamaño. Halo, negros lavados.
uniform vec4 uFinish;
uniform vec2 uGlowFade;
uniform int uCount, uShow;
uniform int uKind[${MAX_MASKS}];
uniform vec4 uShapeA[${MAX_MASKS}], uShapeB[${MAX_MASKS}];
uniform vec4 uLocal[${MAX_MASKS * 3}];
// Los de un aspecto de la app.
uniform vec3 uShadows, uHighlights;
uniform float uExposure, uContrast, uSaturation, uWarmth, uFade, uLift, uShine, uKeep, uLutSize, uLutAmount, uMono;

float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 toLight(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 toScreen(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 1e-7), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
vec3 toLab(vec3 light) {
  vec3 lms = uToLms * light;
  lms = sign(lms) * pow(abs(lms), vec3(1.0 / 3.0));
  return vec3(dot(lms, vec3(0.2104542553, 0.7936177850, -0.0040720468)), dot(lms, vec3(1.9779984951, -2.4285922050, 0.4505937099)), dot(lms, vec3(0.0259040371, 0.7827717662, -0.8086757660)));
}
vec3 fromLab(vec3 lab) {
  vec3 lms = vec3(lab.x + 0.3963377774 * lab.y + 0.2158037573 * lab.z, lab.x - 0.1055613458 * lab.y - 0.0638541728 * lab.z, lab.x - 0.0894841775 * lab.y - 1.2914855480 * lab.z);
  return uFromLms * (lms * lms * lms);
}
${GRADE}

// --- máscaras ---

float maskAt(int i, vec2 s, vec3 lab, float l) {
  vec4 a = uShapeA[i], b = uShapeB[i];
  vec2 q = s * uLong;
  float w = 0.0;
  int kind = uKind[i];
  if (kind == 0) w = textureLod(uMasks, vec3(s, float(i)), 0.0).r;
  else if (kind == 1) { vec2 d = a.zw - a.xy; w = 1.0 - smoothstep(0.0, 1.0, dot(q - a.xy, d) / max(1e-6, dot(d, d))); }
  else if (kind == 2) { float k = cos(b.x), n = sin(b.x); vec2 e = mat2(k, -n, n, k) * (q - a.xy) / a.zw; w = 1.0 - smoothstep(1.0 - max(0.02, b.y), 1.0, length(e)); }
  else if (kind == 3) w = smoothstep(a.x - a.z, a.x, l) * (1.0 - smoothstep(a.y, a.y + a.z, l));
  else w = 1.0 - smoothstep(b.x * 0.55, b.x, length((lab - a.xyz) * vec3(0.45, 1.0, 1.0)));
  return (b.z > 0.5 ? 1.0 - w : w) * b.w;
}

/** Cuánto desenfoque piden las máscaras en otro punto: para que lo nítido no manche lo borroso. */
float blurAt(vec2 s) {
  float sum = 0.0;
  for (int i = 0; i < uCount; i++) {
    float amount = uLocal[i * 3 + 2].w;
    if (amount <= 0.0) continue;
    vec3 c = uKind[i] > 2 ? textureLod(uSoft, s, 1.0).rgb : vec3(0.0);
    sum += amount * maskAt(i, s, uKind[i] == 4 ? toLab(toLight(c)) : vec3(0.0), luma(c));
  }
  return min(1.0, sum);
}

// --- entorno de cada punto ---

/** Desenfoque de objetivo: un disco, en luz lineal, donde los puntos claros pesan más. */
vec3 lens(vec2 s, float amount) {
  float reach = amount * 0.03;
  float lod = max(0.0, log2(reach * float(max(textureSize(uSoft, 0).x, textureSize(uSoft, 0).y)) * 0.26));
  vec3 sum = vec3(0.0);
  float total = 0.0;
  for (int k = 0; k < 36; k++) {
    float a = float(k) * 2.39996;
    vec2 p = clamp(s + vec2(cos(a), sin(a)) * sqrt((float(k) + 0.5) / 36.0) * reach / uLong, 0.0, 1.0);
    vec3 x = toLight(textureLod(uSoft, p, lod).rgb);
    float w = smoothstep(0.12, 0.75, blurAt(p) / amount) * (1.0 + 3.0 * smoothstep(0.55, 1.0, luma(x)));
    sum += x * w;
    total += w;
  }
  return total > 0.01 ? toScreen(sum / total) : textureLod(uSoft, s, 0.0).rgb;
}

vec3 calm(vec2 s, vec2 px, vec3 c, float amount) {
  float l = luma(c);
  float soft = 0.018 + 0.085 * amount;
  float sumL = l, weightL = 1.0, weightC = 1.0;
  vec3 sumC = c - l;
  for (int k = 0; k < 28; k++) {
    float a = float(k) * 2.39996;
    float r = sqrt((float(k) + 0.5) / 28.0);
    vec3 x = textureLod(uPhoto, s + vec2(cos(a), sin(a)) * r * 4.5 * px, 0.0).rgb;
    float y = luma(x);
    float d = (y - l) / soft;
    float g = exp(-2.0 * r * r);
    float w = g * exp(-d * d);
    sumL += y * w;
    weightL += w;
    w = g * exp(-d * d * 0.2);
    sumC += (x - y) * w;
    weightC += w;
  }
  return mix(c, vec3(sumL / weightL) + sumC / weightC, min(1.0, amount * 1.6));
}

float edges(vec2 s, vec2 px, float l) {
  float near = 0.0;
  near += luma(textureLod(uPhoto, s + vec2(px.x, 0.0), 0.0).rgb) + luma(textureLod(uPhoto, s - vec2(px.x, 0.0), 0.0).rgb);
  near += luma(textureLod(uPhoto, s + vec2(0.0, px.y), 0.0).rgb) + luma(textureLod(uPhoto, s - vec2(0.0, px.y), 0.0).rgb);
  near *= 2.0;
  near += luma(textureLod(uPhoto, s + px, 0.0).rgb) + luma(textureLod(uPhoto, s - px, 0.0).rgb);
  near += luma(textureLod(uPhoto, s + vec2(px.x, -px.y), 0.0).rgb) + luma(textureLod(uPhoto, s - vec2(px.x, -px.y), 0.0).rgb);
  return l - near / 12.0;
}

// --- color ---

/** Da o quita luz. Al darla, los blancos se acercan al tope en vez de quemarse de golpe. */
vec3 expose(vec3 x, float k) { return k <= 1.0 ? x * k : 1.0 - pow(1.0 - clamp(x, 0.0, 1.0), vec3(k)); }

/** Devuelve al color posible lo que se sale, perdiendo intensidad antes que tono. */
vec3 fit(vec3 x) {
  float g = clamp(luma(x), 0.0, 1.0);
  vec3 low = max(vec3(0.0), -x) / max(vec3(1e-5), g - x);
  vec3 high = max(vec3(0.0), x - 1.0) / max(vec3(1e-5), x - g);
  float t = max(max(max(low.x, low.y), low.z), max(max(high.x, high.y), high.z));
  return clamp(mix(x, vec3(g), min(1.0, t) * 0.85), 0.0, 1.0);
}

const float ANCHOR[9] = float[9](${[...HUES.map((h) => h.angle), HUES[0].angle + 360].map(f).join(', ')});

vec3 mixFor(float hue) {
  if (hue < ANCHOR[0]) hue += 360.0;
  for (int i = 0; i < 8; i++) {
    if (hue <= ANCHOR[i + 1]) return mix(uMix[i], uMix[(i + 1) % 8], smoothstep(0.0, 1.0, (hue - ANCHOR[i]) / (ANCHOR[i + 1] - ANCHOR[i])));
  }
  return uMix[0];
}

vec3 tune(vec3 lab, float saturation) {
  float chroma = length(lab.yz);
  float hue = mod(degrees(atan(lab.z, lab.y)) + 360.0, 360.0);
  vec3 m = mixFor(hue) * smoothstep(0.008, 0.05, chroma);
  float turned = radians(hue + m.x * 32.0);
  // La piel anda por ahí: es lo que antes se nota si se pasa.
  float skin = smoothstep(32.0, 0.0, abs(hue - 52.0));
  float vivid = uColor.w > 0.0 ? 1.0 + uColor.w * 0.95 * (1.0 - smoothstep(0.03, 0.26, chroma)) * (1.0 - 0.55 * skin) : 1.0 + uColor.w * 0.7;
  chroma *= vivid * max(0.0, 1.0 + saturation) * max(0.0, 1.0 + m.y * (m.y > 0.0 ? 1.15 : 1.0));
  lab = vec3(lab.x + m.z * 0.17 * smoothstep(0.02, 0.12, chroma), chroma * cos(turned), chroma * sin(turned));
  float pivot = lab.x + uBalance * 0.22;
  float low = 1.0 - smoothstep(0.12, 0.6, pivot);
  float high = smoothstep(0.5, 0.95, pivot);
  vec4 tint = uWheel[0] * low + uWheel[1] * (1.0 - low) * (1.0 - high) + uWheel[2] * high;
  // El negro sigue siendo negro y el blanco, blanco.
  lab.yz += tint.xy * 0.13 * smoothstep(0.0, 0.22, lab.x) * (1.0 - smoothstep(0.93, 1.0, lab.x));
  lab.x += tint.z * 0.16 * smoothstep(0.0, 0.12, lab.x) * (1.0 - 0.7 * smoothstep(0.8, 1.0, lab.x));
  return lab;
}

float lumps(vec2 p) {
  vec2 i = floor(p), t = fract(p);
  t = t * t * (3.0 - 2.0 * t);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), t.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), t.x), t.y);
}

void main() {
  vec2 v = uView.xy + uv * uView.zw;
  vec3 from = uMap * vec3(v, 1.0);
  vec2 s = from.xy / from.z;
  vec2 dx = dFdx(s), dy = dFdy(s);
  bool lost = from.z <= 0.0 || s.x < 0.0 || s.y < 0.0 || s.x > 1.0 || s.y > 1.0;
  if (lost || (uFree < 0.5 && (v.x < 0.0 || v.y < 0.0 || v.x > 1.0 || v.y > 1.0))) {
    color = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }
  vec3 c = textureGrad(uPhoto, s, dx, dy).rgb;
  if (uPlain > 0.5) {
    color = vec4(c, 1.0);
    return;
  }

  // Lo de cada máscara se suma a lo general.
  vec4 light = uLight, tone = vec4(uColor.xyz, uDetail4.x), more = vec4(uDetail4.z, uDetail4.w, uEnds.x, 0.0);
  float shown = 0.0;
  if (uCount > 0) {
    vec3 lab = toLab(toLight(c));
    float l = luma(c);
    for (int i = 0; i < uCount; i++) {
      float w = maskAt(i, s, lab, l);
      light += uLocal[i * 3] * w;
      tone += uLocal[i * 3 + 1] * w;
      more += uLocal[i * 3 + 2] * w;
      if (i == uShow) shown = w;
    }
  }

  vec2 size = vec2(textureSize(uPhoto, 0));
  float foot = max(length(dx * size), length(dy * size));
  vec2 px = max(1.0, max(foot, max(size.x, size.y) / 2400.0)) / size;
  if (more.w > 0.01) {
    float amount = min(1.0, more.w);
    c = mix(c, lens(s, amount), smoothstep(0.0, 0.14, amount));
  } else {
    if (more.z > 0.0) c = calm(s, px, c, more.z);
    if (more.y != 0.0) {
      float d = edges(s, px, luma(c));
      c += more.y > 0.0 ? clamp(d * smoothstep(0.002, 0.018, abs(d)) * more.y * 1.7, -0.14, 0.14) : d * max(-1.0, more.y);
      c = clamp(c, 0.0, 1.0);
    }
  }

  float l = luma(c);
  vec4 near = texture(uGuide, s);
  float base = clamp(near.x * l + near.y, 0.0, 1.0);
  float close = clamp(near.z * l + near.w, 0.0, 1.0);

  if (more.x != 0.0) {
    vec2 h = texture(uHaze, s).xy;
    float veil = clamp(h.x * l + h.y, 0.0, 1.0);
    if (more.x > 0.0) c = (c - uAir) / max(0.14, 1.0 - 0.86 * more.x * veil) + uAir;
    else c = mix(c, uAir, -more.x * 0.6 * (0.35 + 0.65 * veil));
    c = clamp(c, 0.0, 1.0);
  }

  // --- luz ---
  vec3 x = toLight(c);
  vec3 gain = exp2(vec3(${f(WARM)} * tone.x, ${f(-TINT)} * tone.y, ${f(-COOL)} * tone.x));
  x *= gain / luma(gain);
  float stops = light.x * ${f(STOPS)};
  float dark = 1.0 - smoothstep(0.0, 0.62, base);
  stops += light.w * 2.3 * dark * dark * (0.45 + 0.55 * smoothstep(0.0, 0.1, base));
  // Bajar las luces devuelve detalle, pero un blanco tiene que seguir siendo blanco.
  stops += light.z * (light.z < 0.0 ? 0.85 : 1.1) * smoothstep(0.42, 0.9, base) * (1.0 - 0.6 * smoothstep(0.86, 1.0, max(l, base)));
  float middle = 1.0 - 0.75 * (2.0 * l - 1.0) * (2.0 * l - 1.0);
  stops += tone.w * 1.7 * middle * clamp(log2((l + 0.05) / (base + 0.05)), -1.4, 1.4);
  stops += uDetail4.y * 2.4 * (0.35 + 0.65 * middle) * clamp(log2((l + 0.04) / (close + 0.04)), -1.0, 1.0);
  x = expose(x, exp2(stops));
  c = toScreen(clamp(x, 0.0, 1.0));
  c = clamp(c + uEnds.z * 0.22 * pow(1.0 - c, vec3(4.0)) + uEnds.y * 0.22 * c * c * c, 0.0, 1.0);
  c = light.y >= 0.0 ? mix(c, c * c * (3.0 - 2.0 * c), min(1.3, light.y)) : mix(c, vec3(0.46), -light.y * 0.55);
  c = clamp(c, 0.0, 1.0);
  if (uHasCurve > 0.5) {
    vec3 at = (c * 255.0 + 0.5) / 256.0;
    c = vec3(texture(uCurve, vec2(at.r, 0.5)).a, texture(uCurve, vec2(at.g, 0.5)).a, texture(uCurve, vec2(at.b, 0.5)).a);
    at = (c * 255.0 + 0.5) / 256.0;
    c = vec3(texture(uCurve, vec2(at.r, 0.5)).r, texture(uCurve, vec2(at.g, 0.5)).g, texture(uCurve, vec2(at.b, 0.5)).b);
  }

  // --- color ---
  if (uHasLab > 0.5 || tone.z != 0.0) c = toScreen(fit(fromLab(tune(toLab(toLight(c)), tone.z))));
  if (uHasGrade > 0.5) {
    if (uLutWide > 0.5) c = toScreen(clamp(uToSrgb * toLight(c), 0.0, 1.0));
    c = grade(c);
    if (uLutWide > 0.5) c = toScreen(clamp(uFromSrgb * toLight(c), 0.0, 1.0));
  }
  if (uGlowFade.x > 0.0) {
    vec3 halo = vec3(0.0);
    for (int k = 0; k < 12; k++) {
      float a = float(k) * 2.39996;
      halo += textureLod(uSoft, clamp(s + vec2(cos(a), sin(a)) * sqrt((float(k) + 0.5) / 12.0) * 0.045 / uLong, 0.0, 1.0), 4.6).rgb;
    }
    halo = max(halo / 12.0 - 0.32, 0.0) * 1.2;
    c = 1.0 - (1.0 - c) * (1.0 - clamp(halo * uGlowFade.x, 0.0, 1.0));
  }
  c = c * (1.0 - 0.32 * uGlowFade.y) + 0.17 * uGlowFade.y;

  // --- acabado, sobre el recorte ---
  vec2 q = (v - 0.5) * uFrame;
  float far = length(q) / length(uFrame * 0.5);
  float rim = smoothstep(mix(0.05, 0.75, uFinish.y), 1.12, far);
  c = uFinish.x >= 0.0 ? c * (1.0 - 0.9 * uFinish.x * rim) : mix(c, vec3(1.0), -uFinish.x * 0.75 * rim);
  if (uFinish.z > 0.0) {
    vec2 g = v * uFrame * mix(1500.0, 420.0, uFinish.w);
    float n = lumps(g) * 0.62 + lumps(g * 2.13 + 17.0) * 0.38 - 0.5;
    float y = luma(c);
    c += n * uFinish.z * 0.34 * (0.3 + 2.0 * y * (1.0 - y));
  }

  c = clamp(c, 0.0, 1.0);
  if (uClip > 0.5) {
    if (max(max(c.r, c.g), c.b) > 0.997) c = vec3(1.0, 0.23, 0.2);
    else if (max(max(c.r, c.g), c.b) < 0.006) c = vec3(0.16, 0.42, 1.0);
  }
  if (uShow >= 0) c = mix(c, vec3(1.0, 0.22, 0.26), 0.55 * shown);
  color = vec4(c + (hash(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
}`;
