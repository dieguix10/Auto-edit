export const VERTEX = `#version 300 es
out vec2 uv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  uv = vec2(p.x, 1.0 - p.y);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

/** Los aspectos de la app. Lo comparten el vídeo y el estudio de fotos; hace falta `luma` y los controles que usa. */
export const GRADE = `
vec3 rgb2hsv(vec3 c) {
  vec4 p = c.g < c.b ? vec4(c.bg, -1.0, 2.0 / 3.0) : vec4(c.gb, 0.0, -1.0 / 3.0);
  vec4 q = c.r < p.x ? vec4(p.xyw, c.r) : vec4(c.r, p.yzx);
  float d = q.x - min(q.w, q.y);
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + 1e-6)), d / (q.x + 1e-6), q.x);
}

vec3 grade(vec3 c) {
  c = pow(pow(max(c, 0.0), vec3(2.2)) * exp2(uExposure * 1.6), vec3(1.0 / 2.2));
  c *= vec3(1.0 + 0.16 * uWarmth, 1.0 + 0.02 * uWarmth, 1.0 - 0.18 * uWarmth);
  c = clamp(c, 0.0, 1.0);
  if (uKeep >= 0.0) {
    vec3 h = rgb2hsv(c);
    float away = abs(fract(h.x - uKeep / 360.0 + 0.5) - 0.5) * 360.0;
    float kept = smoothstep(34.0, 18.0, away) * smoothstep(0.16, 0.34, h.y);
    c = mix(vec3(luma(c)), c, kept);
  }
  // Curva en S al subir el contraste: no quema los blancos ni ciega los negros.
  c = uContrast >= 0.0 ? mix(c, c * c * (3.0 - 2.0 * c), min(uContrast, 1.0) * 1.2) : mix(c, vec3(0.45), -uContrast * 0.6);
  float l = luma(c);
  if (uLift != 0.0 || uShine != 0.0) {
    float m = clamp(l + uLift * l * (1.0 - l) * (1.0 - l) * 1.9 + uShine * l * l * (1.0 - l) * 1.9, 0.0, 1.0);
    c = clamp(c * (m + 0.004) / (l + 0.004), 0.0, 1.0);
    l = luma(c);
  }
  c += uShadows * (1.0 - l) * (1.0 - l) + uHighlights * l;
  c = mix(vec3(luma(c)), c, 1.0 + uSaturation);
  c = clamp(c * (1.0 - uFade) + uFade * vec3(0.62, 0.6, 0.6), 0.0, 1.0);
  if (uLutAmount > 0.0) c = mix(c, texture(uLut, (c * (uLutSize - 1.0) + 0.5) / uLutSize).rgb, uLutAmount);
  return mix(c, vec3(luma(c)), uMono);
}`;

/** Orden de los ambientes dentro del sombreador. */
export const ATMOSPHERE_INDEX = { bokeh: 1, dust: 2, stars: 3, snow: 4, rain: 5, petals: 6, confetti: 7, embers: 8 } as const;

/**
 * Todo el aspecto de un fotograma en una pasada: encuadre, movimiento, transición, color, efectos,
 * partículas y texto. Lo que está apagado se salta con una condición, así que no cuesta.
 * La única excepción es el halo del brillo: con `uHaloPass` se dibuja antes, en pequeño, en `uHalo`.
 */
export const FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler3D;
in vec2 uv;
out vec4 color;
uniform sampler2D uMain, uUnder, uText, uHalo;
uniform sampler3D uLut, uLogLut, uUnderLogLut;
uniform vec4 uRect, uUnderRect, uBack, uUnderBack, uBend;
uniform vec2 uInset, uUnderInset, uSize, uShift, uSmear;
uniform vec3 uGain, uUnderGain, uShadows, uHighlights;
uniform float uLog, uUnderLog;
uniform float uMix, uSlide, uBlack, uWhite, uHasText, uLutSize, uLutAmount, uTime, uSeconds;
uniform float uHaloPass, uDefocus, uGlitch, uLeakCut, uGlow, uMono, uMirror, uBackBlur;
uniform float uExposure, uContrast, uSaturation, uWarmth, uFade, uVignette, uGrain, uLift, uShine, uDetail, uKeep;
uniform float uLeak, uFilm, uVhs, uPrism, uAtmosAmount;
uniform int uAtmos;

const float TAU = 6.2831853;

float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec4 hash4(vec2 p) {
  return fract(sin(vec4(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)), dot(p, vec2(419.2, 371.9)), dot(p, vec2(73.7, 157.3)))) * 43758.5453);
}
mat2 turn(float a) { float s = sin(a), c = cos(a); return mat2(c, -s, s, c); }
vec3 screen(vec3 a, vec3 b) { return 1.0 - (1.0 - a) * (1.0 - clamp(b, 0.0, 1.0)); }

// --- de dónde sale cada punto ---

float speck;

vec3 backdrop(sampler2D tex, vec4 back, vec2 p) {
  float lod = max(0.0, log2(float(textureSize(tex, 0).y) / 22.0));
  vec3 sum = vec3(0.0);
  for (int k = 0; k < 9; k++) {
    float a = float(k) * 2.39996;
    vec2 o = vec2(cos(a), sin(a)) * sqrt(float(k) / 9.0) * 0.07;
    sum += textureLod(tex, back.xy + clamp(p + o, 0.0, 1.0) * back.zw, lod).rgb;
  }
  return sum / 9.0;
}

vec3 layer(sampler2D tex, sampler3D table, vec4 rect, vec2 inset, vec4 back, vec3 gain, float inLog, vec2 p, float lod) {
  vec2 q = (p - 0.5) / inset + 0.5;
  bool outside = q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0;
  if (outside && uBackBlur < 0.5) return vec3(0.0);
  vec2 at = rect.xy + q * rect.zw;
  // Siempre con nivel explícito: en los bordes reflejados, el automático dejaría una línea.
  vec3 c = outside ? backdrop(tex, back, p) : textureLod(tex, at, lod).rgb;
  // Apple Log, antes que nada. La tabla hace todo el trabajo (ver logTable en log.ts): aquí solo se consulta.
  // La imagen llega con 256 niveles y se estira mucho: un punto de ruido evita escalones en los cielos.
  if (inLog > 0.5) c = texture(table, (clamp(c + speck, 0.0, 1.0) * 32.0 + 0.5) / 33.0).rgb;
  return c * gain * (outside ? 0.52 : 1.0);
}

vec3 mainAt(vec2 p, float lod) { return layer(uMain, uLogLut, uRect, uInset, uBack, uGain, uLog, p, lod); }
vec3 underAt(vec2 p, float lod) { return layer(uUnder, uUnderLogLut, uUnderRect, uUnderInset, uUnderBack, uUnderGain, uUnderLog, p, lod); }

vec3 image(vec2 p, float lod) {
  if (uSlide >= 0.0) {
    float edge = 1.0 - uSlide;
    if (p.x < edge) return underAt(vec2(p.x + uSlide, p.y), lod) * (1.0 - 0.35 * uSlide);
    return mainAt(vec2(p.x - edge, p.y), lod);
  }
  vec3 c = mainAt(p, lod);
  return uMix > 0.0 ? mix(c, underAt(p, lod), uMix) : c;
}

/** Aplica el movimiento. Lo que se sale por un borde vuelve reflejado, como si el plano continuara. */
vec2 bend(vec2 p) {
  p = mat2(uBend.xy, uBend.zw) * (p - 0.5) + 0.5 - uShift;
  if (uMirror > 0.5) p.x = 0.5 - abs(p.x - 0.5);
  return abs(mod(p + 1.0, 2.0) - 1.0);
}

/** Nivel de detalle con el que leer para que un radio (en partes del alto) no deje huecos. */
float levelFor(float r) { return max(0.0, log2(max(1.0, r * uRect.w * float(textureSize(uMain, 0).y) * 0.55))); }

vec3 blurred(vec2 p, float r) {
  float lod = levelFor(r);
  vec2 a = vec2(uSize.y / uSize.x, 1.0);
  vec3 sum = vec3(0.0);
  for (int k = 0; k < 12; k++) {
    float t = float(k) * 2.39996;
    sum += image(bend(p + vec2(cos(t), sin(t)) * a * r * sqrt((float(k) + 0.5) / 12.0)), lod);
  }
  return sum / 12.0;
}

// --- color ---

${GRADE}

// --- luces y partículas ---

vec3 leaks(vec2 p, float t) {
  vec3 sum = vec3(0.0);
  for (int k = 0; k < 3; k++) {
    float f = float(k);
    vec2 at = vec2(0.5 + 0.72 * sin(t * (0.21 + 0.06 * f) + f * 2.4), 0.5 + 0.6 * cos(t * (0.17 + 0.05 * f) + f * 1.7));
    float d = length((p - at) * vec2(1.0, 0.62 + 0.2 * f));
    vec3 tint = k == 0 ? vec3(1.0, 0.42, 0.1) : k == 1 ? vec3(1.0, 0.2, 0.28) : vec3(1.0, 0.7, 0.25);
    sum += tint * exp(-d * d * 5.5) * (0.65 + 0.35 * sin(t * 0.7 + f * 2.0));
  }
  return sum;
}

vec3 party(float r) {
  return r < 0.2 ? vec3(1.0, 0.33, 0.36) : r < 0.4 ? vec3(1.0, 0.82, 0.28) : r < 0.6 ? vec3(0.33, 0.78, 0.98) : r < 0.8 ? vec3(0.45, 0.88, 0.55) : vec3(0.98, 0.52, 0.86);
}

vec3 atmosphere(vec3 c, vec2 p) {
  float t = uSeconds;
  vec2 q = p * vec2(uSize.x / uSize.y, 1.0);
  for (int i = 0; i < 4; i++) {
    float f = float(i);
    vec2 cells = vec2(3.0 + 1.1 * f);
    vec2 drift = vec2(0.02 * sin(t * 0.2 + f), 0.025 * t * (1.0 + 0.3 * f));
    if (uAtmos == 2) { cells = vec2(7.0 + 3.0 * f); drift = vec2(0.03 * t + 0.05 * sin(t * 0.4 + f), 0.02 * t); }
    if (uAtmos == 3) { cells = vec2(3.6 + 1.6 * f); drift = vec2(0.0, 0.01 * t); }
    if (uAtmos == 4) { cells = vec2(5.0 + 3.6 * f); drift = vec2(0.05 * sin(t * 0.6 + f * 2.0), -0.17 * t / (1.0 + 0.25 * f)); }
    if (uAtmos == 5) { cells = vec2(20.0 + 9.0 * f, 2.1 + 0.5 * f); drift = vec2(-0.09 * t, -1.9 * t); }
    if (uAtmos == 6) { cells = vec2(3.2 + 1.3 * f); drift = vec2(-0.09 * t + 0.05 * sin(t * 0.7 + f), -0.13 * t); }
    if (uAtmos == 7) { cells = vec2(5.0 + 2.0 * f); drift = vec2(0.04 * sin(t * 0.8 + f * 1.7), -0.3 * t / (1.0 + 0.15 * f)); }
    if (uAtmos == 8) { cells = vec2(5.0 + 2.6 * f); drift = vec2(0.05 * sin(t * 0.9 + f), 0.24 * t); }
    vec2 g = (q + drift + f * 3.71) * cells;
    vec4 r = hash4(floor(g) + f * 19.0);
    vec2 d = fract(g) - 0.5;
    float size = uAtmos == 1 ? 0.14 + 0.2 * r.w : uAtmos >= 6 ? 0.16 + 0.08 * r.w : 0.07 + 0.05 * r.w;
    // Cada partícula cabe entera en su celda: si no, se cortaría en los bordes.
    d -= (r.xy - 0.5) * 2.0 * (0.48 - size);
    if (r.z > 0.25 + 0.65 * uAtmosAmount) continue;
    float len = length(d);
    float beat = 0.6 + 0.4 * sin(t * (0.5 + r.w * 1.3) + r.x * TAU);
    if (uAtmos == 1) {
      float disc = smoothstep(size, size * 0.86, len) * (0.4 + 0.6 * smoothstep(size * 0.55, size, len));
      vec3 tint = mix(vec3(1.0, 0.62, 0.28), r.x > 0.6 ? vec3(1.0, 0.36, 0.42) : vec3(1.0, 0.85, 0.6), r.y);
      c = screen(c, tint * disc * beat * 0.42);
    } else if (uAtmos == 2) {
      c = screen(c, vec3(1.0, 0.9, 0.74) * exp(-len * len * 900.0) * beat * 0.75);
    } else if (uAtmos == 3) {
      float on = pow(max(0.0, sin(t * (0.7 + r.w) + r.x * TAU)), 6.0);
      float ray = exp(-abs(d.x) * 110.0 - abs(d.y) * 11.0) + exp(-abs(d.y) * 110.0 - abs(d.x) * 11.0) + exp(-len * 42.0);
      c = screen(c, vec3(1.0, 0.96, 0.88) * ray * on * smoothstep(0.48, 0.3, max(abs(d.x), abs(d.y))));
    } else if (uAtmos == 4) {
      c = mix(c, vec3(0.97, 0.98, 1.0), smoothstep(size, size * 0.3, len) * 0.8);
    } else if (uAtmos == 5) {
      float streak = smoothstep(0.09, 0.0, abs(d.x)) * smoothstep(0.42, 0.05, abs(d.y + 0.05));
      c = screen(c, vec3(0.7, 0.8, 0.95) * streak * 0.3);
    } else if (uAtmos == 6) {
      vec2 e = turn(t * (0.6 + r.w) + r.x * TAU) * d;
      e.y /= 0.35 + 0.3 * abs(cos(t * 1.4 + r.y * TAU));
      c = mix(c, mix(vec3(1.0, 0.76, 0.82), vec3(0.96, 0.55, 0.68), r.y), smoothstep(size, size * 0.86, length(e)) * 0.92);
    } else if (uAtmos == 7) {
      vec2 e = turn(t * (1.2 + r.w * 2.0) + r.x * TAU) * d;
      e.x /= 0.25 + 0.75 * abs(cos(t * (2.2 + r.y * 2.0) + r.w * TAU));
      vec2 b = smoothstep(vec2(size * 0.62, size * 0.34), vec2(size * 0.56, size * 0.28), abs(e));
      c = mix(c, party(r.y) * (0.78 + 0.22 * beat), b.x * b.y);
    } else {
      float glow = exp(-len * len * 700.0) + 0.35 * exp(-len * len * 90.0);
      c = screen(c, mix(vec3(1.0, 0.35, 0.06), vec3(1.0, 0.75, 0.3), r.w) * glow * (0.4 + 0.6 * beat));
    }
  }
  return c;
}

void main() {
  speck = (hash(gl_FragCoord.xy + uTime) - 0.5) / 255.0;
  if (uHaloPass > 0.5) {
    color = vec4(grade(blurred(uv, 0.045)), 1.0);
    return;
  }
  vec2 p = uv;
  if (uVhs > 0.0) {
    float line = floor(uv.y * 240.0);
    p.x += uVhs * (0.0022 * sin(uv.y * 38.0 + uSeconds * 4.0) + 0.0016 * (hash(vec2(line, floor(uSeconds * 20.0))) - 0.5));
    // El cabezal deja una franja torcida abajo del todo.
    p.x += uVhs * 0.05 * smoothstep(0.965, 1.0, uv.y) * sin(uv.y * 300.0 + uSeconds * 30.0);
  }
  if (uGlitch > 0.0) {
    float step = floor(uSeconds * 18.0);
    float row = floor(uv.y * (7.0 + 9.0 * hash(vec2(step, 3.0))));
    if (hash(vec2(row, step)) > 1.0 - 0.6 * uGlitch) p.x += (hash(vec2(row, step + 7.0)) - 0.5) * 0.3 * uGlitch;
  }

  vec3 c;
  if (uSmear.x + uSmear.y > 0.0005) {
    c = vec3(0.0);
    float lod = levelFor(max(uSmear.x, uSmear.y) / 9.0);
    for (int k = 0; k < 14; k++) c += image(bend(p + uSmear * (float(k) / 13.0 - 0.5)), lod);
    c /= 14.0;
  } else if (uDefocus > 0.002) {
    c = blurred(p, 0.055 * uDefocus);
  } else {
    c = image(bend(p), 0.0);
  }
  vec2 out2 = uv - 0.5;
  vec2 split = out2 * dot(out2, out2) * 0.05 * uPrism + vec2(0.014 * uGlitch + 0.0035 * uVhs, 0.0);
  if (abs(split.x) + abs(split.y) > 0.00002) {
    c.r = image(bend(p + split), 0.0).r;
    c.b = image(bend(p - split), 0.0).b;
  }
  if (uDetail > 0.0) {
    vec2 px = 1.3 * max(1.0, min(uSize.x, uSize.y) / 720.0) / uSize;
    vec3 around = image(bend(p + vec2(px.x, 0.0)), 0.0) + image(bend(p - vec2(px.x, 0.0)), 0.0) + image(bend(p + vec2(0.0, px.y)), 0.0) + image(bend(p - vec2(0.0, px.y)), 0.0);
    c = max(vec3(0.0), c + clamp(c - around * 0.25, -0.12, 0.12) * uDetail * 1.5);
  }
  c = grade(c);
  if (uGlow > 0.0) {
    vec3 halo = texture(uHalo, vec2(p.x, 1.0 - p.y)).rgb;
    c = screen(c, max(halo - 0.42, 0.0) * 1.15 * uGlow);
    c = mix(c, max(c, halo), 0.22 * uGlow);
  }
  if (uVhs > 0.0) {
    c = mix(c, vec3(luma(c)) * vec3(1.03, 1.0, 0.95), 0.3 * uVhs);
    c *= 1.0 - 0.13 * uVhs * (0.5 + 0.5 * sin(uv.y * 240.0 * TAU));
    c += (hash(vec2(floor(uv.x * 160.0) + floor(uSeconds * 24.0) * 7.0, floor(uv.y * 240.0))) - 0.5) * 0.09 * uVhs;
    float band = fract(uv.y - uSeconds * 0.11);
    c += uVhs * 0.05 * smoothstep(0.06, 0.0, abs(band - 0.5));
  }
  if (uAtmos > 0) c = atmosphere(c, uv);
  if (uLeak > 0.0) c = screen(c, leaks(uv, uSeconds) * uLeak * 0.85);

  vec2 q = out2 * vec2(uSize.x / uSize.y, 1.0) / max(1.0, uSize.x / uSize.y) * 1.25;
  c *= 1.0 - uVignette * 0.85 * smoothstep(0.25, 0.95, length(q) * 1.15);
  if (uFilm > 0.0) {
    float step = floor(uSeconds * 12.0);
    c *= 1.0 + 0.035 * uFilm * (hash(vec2(step, 1.0)) - 0.5);
    vec2 g = uv * vec2(uSize.x / uSize.y, 1.0) * 5.0;
    vec4 r = hash4(floor(g) + step * 3.0);
    if (r.z < 0.05 * uFilm) c = mix(c, vec3(r.w > 0.5 ? 0.92 : 0.06), smoothstep(0.045, 0.02, length((fract(g) - 0.3 - 0.4 * r.xy) * vec2(1.0, 0.6 + r.w))) * 0.8);
    float scratch = hash(vec2(floor(uSeconds * 3.0), 5.0));
    if (scratch < 0.5) c += 0.16 * uFilm * smoothstep(1.4 / uSize.x, 0.0, abs(uv.x - fract(scratch * 13.7) - 0.002 * sin(uSeconds * 40.0)));
  }
  float n = fract(sin(dot(floor(uv * uSize / max(1.0, min(uSize.x, uSize.y) / 720.0)), vec2(12.9898, 78.233)) + uTime) * 43758.5453) - 0.5;
  c += n * (uGrain + 0.35 * uFilm) * 0.16 * (1.0 - 0.6 * luma(clamp(c, 0.0, 1.0)));

  if (uLeakCut > 0.0) c = mix(screen(c, leaks(uv, uSeconds * 2.0 + 1.0) * 2.4 * uLeakCut), vec3(1.0, 0.84, 0.62), smoothstep(0.55, 1.0, uLeakCut) * 0.94);
  c = mix(clamp(c, 0.0, 1.0), vec3(1.0), uWhite) * (1.0 - uBlack);
  if (uHasText > 0.0) {
    vec4 t = texture(uText, uv);
    c = c * (1.0 - t.a) + t.rgb;
  }
  color = vec4(c, 1.0);
}`;
