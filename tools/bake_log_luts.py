"""Genera public/log-luts.bin: las LUT libres para Apple Log que trae la app.

Necesita numpy y opencolorio >= 2.5, y una copia de https://github.com/gwongsam/stillwell-film-luts:

    python tools/bake_log_luts.py ruta/a/stillwell-film-luts

Cada tabla tiene 33 puntos por lado y 3 bytes por punto (R varía más rápido). Entra Apple Log con primarios
Rec. 2020 y sale imagen lista para la pantalla (Rec. 709 con la curva sRGB). El orden de las tablas es el de
OPEN_LUT_ORDER en src/core/openLuts.ts. Licencias y cambios: public/log-luts-license.txt.
"""
import json
import sys
from pathlib import Path

import numpy as np
import PyOpenColorIO as ocio

SIZE = 33
FILMS = ["Cine5207", "Cine5219", "Portra400", "Gold200", "Ektar100", "Pro400H", "Velvia100", "Chroma64", "Ektachrome100"]
OUT = Path(__file__).resolve().parent.parent / "public" / "log-luts.bin"

D65 = (0.3127, 0.3290)
D50 = (0.3457, 0.3585)


def primaries(xy, white):
    """Matriz de RGB lineal a XYZ."""
    m = np.array([[x / y, 1, (1 - x - y) / y] for x, y in xy]).T
    w = np.array([white[0] / white[1], 1, (1 - sum(white)) / white[1]])
    return m * np.linalg.solve(m, w), w


REC2020, W65 = primaries([(0.708, 0.292), (0.170, 0.797), (0.131, 0.046)], D65)
REC709, _ = primaries([(0.64, 0.33), (0.30, 0.60), (0.15, 0.06)], D65)
PROPHOTO, W50 = primaries([(0.734699, 0.265301), (0.159597, 0.840403), (0.036598, 0.000105)], D50)
BRADFORD = np.array([[0.8951, 0.2664, -0.1614], [-0.7502, 1.7135, 0.0367], [0.0389, -0.0685, 1.0296]])
TO_D50 = np.linalg.inv(BRADFORD) @ np.diag(BRADFORD @ W50 / (BRADFORD @ W65)) @ BRADFORD
OKLAB_LMS = np.array([[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.6299787005]])
OKLAB = np.array([[0.2104542553, 0.7936177850, -0.0040720468], [1.9779984951, -2.4285922050, 0.4505937099], [0.0259040371, 0.7827717662, -0.8086757660]])

apply = lambda m, rgb: rgb @ m.T
to_screen = lambda v: np.where(v <= 0.0031308, v * 12.92, 1.055 * np.maximum(v, 1e-9) ** (1 / 2.4) - 0.055)


def decode_log(p):
    """Curva publicada por Apple: de Apple Log a luz de la escena."""
    r0, rt, c, beta, gamma, delta = -0.05641088, 0.01, 47.28711236, 0.00964052, 0.08550479, 0.69336945
    pt = c * (rt - r0) ** 2
    return np.where(p >= pt, 2 ** ((p - delta) / gamma) - beta, np.sqrt(np.maximum(p, 0) / c) + r0)


def fit_gamut(rgb):
    """Lleva a Rec. 709 lo que se sale, bajando solo el croma en Oklab y sin escalones."""
    lab = apply(OKLAB, np.cbrt(apply(OKLAB_LMS, rgb)))
    lightness, chroma = lab[:, :1], np.hypot(lab[:, 1:2], lab[:, 2:3])
    hue = lab[:, 1:] / np.maximum(chroma, 1e-9)

    def back(c):
        return apply(np.linalg.inv(OKLAB_LMS), apply(np.linalg.inv(OKLAB), np.hstack([lightness, hue * c])) ** 3)

    low, high = np.zeros_like(chroma), np.full_like(chroma, 0.6)
    for _ in range(24):
        middle = (low + high) / 2
        out = back(middle)
        inside = ((out >= -1e-5) & (out <= 1 + 1e-5)).all(axis=1, keepdims=True)
        low, high = np.where(inside, middle, low), np.where(inside, high, middle)
    used = chroma / np.maximum(low, 1e-6)
    knee = 0.8
    soft = np.where(used <= knee, used, knee + (1 - knee) * np.tanh((used - knee) / (1 - knee)))
    return np.clip(back(soft * low), 0, 1)


def aces(log):
    config = ocio.Config.CreateFromBuiltinConfig("studio-config-v4.0.0_aces-v2.0_ocio-v2.5")
    view = ocio.DisplayViewTransform(src="Apple Log", display="sRGB - Display", view="ACES 2.0 - SDR 100 nits (Rec.709)")
    out = log.astype(np.float32).copy()
    config.getProcessor(view).getDefaultCPUProcessor().applyRGB(out)
    # La curva de Apple de este archivo y la de la Academia tienen que coincidir.
    light = log.astype(np.float32).copy()
    config.getProcessor("Apple Log", "Linear Rec.2020").getDefaultCPUProcessor().applyRGB(light)
    assert np.allclose(light, decode_log(log), rtol=2e-3, atol=2e-4), "la curva de Apple Log no coincide"
    return np.clip(out, 0, 1)


def agx(log, power=1.0, saturation=1.0):
    """AgX con primarios Rec. 2020, como lo escribe Filament (Apache 2.0)."""
    inset = np.array([[0.856627153315983, 0.137318972929847, 0.11189821299995], [0.0951212405381588, 0.761241990602591, 0.0767994186031903], [0.0482516061458583, 0.101439036467562, 0.811302368396859]]).T
    outset = np.linalg.inv(np.array([[0.899796955911611, 0.11142098895748, 0.11142098895748], [0.0871996192028351, 0.875575586156966, 0.0871996192028349], [0.013003424885555, 0.0130034248855548, 0.801379391839686]]).T)
    x = np.log2(np.maximum(apply(inset, np.maximum(decode_log(log), 0)), 1e-10))
    x = np.clip((x + 12.47393) / (4.026069 + 12.47393), 0, 1)
    x = -17.86 * x**7 + 78.01 * x**6 - 126.7 * x**5 + 92.06 * x**4 - 28.72 * x**3 + 4.361 * x**2 - 0.1718 * x + 0.002857
    x = np.maximum(x, 0) ** power
    luma = x @ np.array([[0.2126], [0.7152], [0.0722]])
    light = np.maximum(apply(outset, luma + saturation * (x - luma)), 0) ** 2.2
    return to_screen(fit_gamut(apply(np.linalg.inv(REC709) @ REC2020, light)))


def tetrahedral(table, at):
    n = table.shape[0]
    low = np.minimum(at.astype(int), n - 2)
    part = at - low
    order = np.argsort(-part, axis=1, kind="stable")
    corner = low.copy()
    rows = np.arange(len(at))
    pick = lambda c: table[c[:, 2], c[:, 1], c[:, 0]]
    out = pick(corner)
    before = out
    for step in range(3):
        axis = order[:, step]
        corner[rows, axis] += 1
        now = pick(corner)
        out = out + (now - before) * part[rows, axis][:, None]
        before = now
    return out


def film(folder, log):
    """Una película de Stillwell, siguiendo los pasos de su README."""
    info = json.loads(next(folder.glob("*-lut.json")).read_text())
    n = info["size"]
    table = np.fromfile(next(folder.glob("*-cube65.f16")), "<f2").reshape(n, n, n, 3).astype(np.float64)
    shaper = np.fromfile(next(folder.glob("*-shaper1024.f32")), "<f4").astype(np.float64)

    def develop(scene):
        e = np.clip((np.log2(np.maximum(scene, 0.18 * 2**-9.0) / 0.18) + 9) / 17, 0, 1)
        return tetrahedral(table, np.interp(e, np.arange(1024) / 1023, shaper) * (n - 1))

    scene = apply(np.linalg.inv(PROPHOTO) @ TO_D50 @ REC2020, decode_log(log))
    paper = apply(np.linalg.inv(REC709) @ np.linalg.inv(TO_D50) @ PROPHOTO, develop(scene))
    # Cambio propio: el blanco del papel (0,7) sube al de la pantalla. Solo toca las luces: el gris medio varía un 2 %.
    weights = np.array([[0.2126], [0.7152], [0.0722]])
    white = float((apply(np.linalg.inv(REC709) @ np.linalg.inv(TO_D50) @ PROPHOTO, develop(np.full((1, 3), 0.18 * 2**6.0))) @ weights)[0, 0])
    y = np.clip(paper @ weights / white, 0, 1.1)
    return to_screen(fit_gamut(paper * (1 + (0.93 / white - 1) * y**2)))


def main(source):
    axis = np.arange(SIZE) / (SIZE - 1)
    b, g, r = np.meshgrid(axis, axis, axis, indexing="ij")
    log = np.stack([r.ravel(), g.ravel(), b.ravel()], axis=1)
    tables = [aces(log), agx(log), agx(log, 1.35, 1.4)] + [film(source / "luts" / name, log) for name in FILMS]
    OUT.write_bytes(b"".join(np.round(t * 255).astype(np.uint8).tobytes() for t in tables))
    gray = [round(0.08550479 * np.log2(0.18 * 2.0**ev + 0.00964052) + 0.69336945, 4) for ev in (-4, -2, 0, 2, 4, 6)]
    for name, t in zip(["ACES", "AgX", "AgX intenso", *FILMS], tables):
        cube = t.reshape(SIZE, SIZE, SIZE, 3)[np.arange(SIZE), np.arange(SIZE), np.arange(SIZE)]
        print(f"{name:14}", [[int(round(np.interp(v, axis, cube[:, c]) * 255)) for c in range(3)] for v in gray])
    print(OUT, OUT.stat().st_size)


if __name__ == "__main__":
    main(Path(sys.argv[1]))
