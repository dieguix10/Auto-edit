"""Modela y renderiza las ilustraciones de portada. Todo sale de este archivo: no usa fotos ni modelos de nadie.

    pip install bpy numpy pillow
    python tools/render_art.py [escena ...] [--draft]

«social» y «memories» enseñan otras ilustraciones dentro, así que se hacen al final.
"""
import math
import random
import sys
import tempfile
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector, noise
from PIL import Image

OUT = Path(__file__).resolve().parent.parent / "public"
SIZE = (720, 900)


# --- utilidades ---------------------------------------------------------------


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 8
    scene.cycles.sample_clamp_indirect = 6
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    return scene


def world(bottom, top, strength=1.0, power=1.0):
    w = bpy.data.worlds.new("w")
    bpy.context.scene.world = w
    w.use_nodes = True
    n, l = w.node_tree.nodes, w.node_tree.links
    n.clear()
    geo = n.new("ShaderNodeNewGeometry")
    sep = n.new("ShaderNodeSeparateXYZ")
    ramp = n.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = (*bottom, 1)
    ramp.color_ramp.elements[1].color = (*top, 1)
    ramp.color_ramp.elements[1].position = power
    bg = n.new("ShaderNodeBackground")
    bg.inputs["Strength"].default_value = strength
    out = n.new("ShaderNodeOutputWorld")
    flip = n.new("ShaderNodeMath")
    flip.operation = "MULTIPLY"
    flip.inputs[1].default_value = -1
    l.new(geo.outputs["Incoming"], sep.inputs[0])
    l.new(sep.outputs["Z"], flip.inputs[0])
    l.new(flip.outputs[0], ramp.inputs[0])
    l.new(ramp.outputs[0], bg.inputs[0])
    l.new(bg.outputs[0], out.inputs[0])


def mat(name, color, rough=0.5, metal=0.0, emit=0.0, bump=None, **more):
    """bump = (escala, fuerza). El resto de parámetros son los del sombreador Principled."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    p = n["Principled BSDF"]
    p.inputs["Base Color"].default_value = (*color, 1)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    if emit:
        p.inputs["Emission Color"].default_value = (*color, 1)
        p.inputs["Emission Strength"].default_value = emit
    for k, v in more.items():
        p.inputs[k.replace("_", " ")].default_value = v
    if bump:
        tex = n.new("ShaderNodeTexNoise")
        tex.inputs["Scale"].default_value = bump[0]
        tex.inputs["Detail"].default_value = 8
        co = n.new("ShaderNodeTexCoord")
        b = n.new("ShaderNodeBump")
        b.inputs["Strength"].default_value = bump[1]
        l.new(co.outputs["Object"], tex.inputs["Vector"])
        l.new(tex.outputs["Fac"], b.inputs["Height"])
        l.new(b.outputs[0], p.inputs["Normal"])
    return m


def mottle(m, a, b, scale=3, low=0.35, high=0.65):
    """Mezcla dos colores con un ruido, para que una superficie no parezca de plástico."""
    n, l = m.node_tree.nodes, m.node_tree.links
    tex, ramp, co = n.new("ShaderNodeTexNoise"), n.new("ShaderNodeValToRGB"), n.new("ShaderNodeTexCoord")
    tex.inputs["Scale"].default_value = scale
    tex.inputs["Detail"].default_value = 10
    ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = (*a, 1), (*b, 1)
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = low, high
    l.new(co.outputs["Object"], tex.inputs["Vector"])
    l.new(tex.outputs["Fac"], ramp.inputs[0])
    l.new(ramp.outputs[0], n["Principled BSDF"].inputs["Base Color"])
    return m


def picture(path, emit=0.0):
    m = bpy.data.materials.new("pic")
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    tex = n.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(str(path))
    p = n["Principled BSDF"]
    p.inputs["Roughness"].default_value = 0.25
    l.new(tex.outputs[0], p.inputs["Base Color"])
    if emit:
        l.new(tex.outputs[0], p.inputs["Emission Color"])
        p.inputs["Emission Strength"].default_value = emit
    return m


def mesh(name, verts, faces, material=None, smooth=True, uvs=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    if uvs:
        layer = me.uv_layers.new()
        for poly in me.polygons:
            for li in poly.loop_indices:
                layer.data[li].uv = uvs[me.loops[li].vertex_index]
    me.update()
    if smooth:
        me.shade_smooth()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    if material:
        me.materials.append(material)
    return ob


def lathe(profile, material, steps=96, at=(0, 0, 0)):
    """Gira un perfil (radio, altura) alrededor del eje vertical."""
    verts, faces = [], []
    k = len(profile)
    for i in range(steps):
        a = 2 * math.pi * i / steps
        verts += [(r * math.cos(a), r * math.sin(a), z) for r, z in profile]
    for i in range(steps):
        j = (i + 1) % steps
        faces += [(i * k + s, j * k + s, j * k + s + 1, i * k + s + 1) for s in range(k - 1)]
    ob = mesh("lathe", verts, faces, material)
    ob.location = at
    return ob


def tube(points, radius, material, closed=False):
    cu = bpy.data.curves.new("tube", "CURVE")
    cu.dimensions = "3D"
    cu.bevel_depth = radius
    cu.bevel_resolution = 6
    sp = cu.splines.new("POLY")
    sp.points.add(len(points) - 1)
    for p, q in zip(sp.points, points):
        p.co = (*q, 1)
    sp.use_cyclic_u = closed
    ob = bpy.data.objects.new("tube", cu)
    bpy.context.collection.objects.link(ob)
    cu.materials.append(material)
    return ob


def box(size, at, material, bevel=0.02, rot=(0, 0, 0), segments=5):
    bpy.ops.mesh.primitive_cube_add(size=1, location=at, rotation=rot)
    ob = bpy.context.object
    ob.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel:
        mod = ob.modifiers.new("b", "BEVEL")
        mod.width, mod.segments, mod.limit_method = bevel, segments, "NONE"
        ob.data.shade_smooth()
    ob.data.materials.append(material)
    return ob


def ball(radius, at, material, seg=64):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=radius, location=at, segments=seg, ring_count=seg // 2)
    ob = bpy.context.object
    ob.data.shade_smooth()
    ob.data.materials.append(material)
    return ob


def ground(material, size=60, z=0.0):
    bpy.ops.mesh.primitive_plane_add(size=size, location=(0, 0, z))
    bpy.context.object.data.materials.append(material)
    return bpy.context.object


def aim(ob, target):
    ob.rotation_euler = (Vector(target) - ob.location).to_track_quat("-Z", "Y").to_euler()


def light(kind, at, target, power, color=(1, 1, 1), size=1.0, spot=None):
    d = bpy.data.lights.new("l", kind)
    d.energy, d.color = power, color
    if kind == "AREA":
        d.size = size
    elif kind == "SUN":
        d.angle = size
    else:
        d.shadow_soft_size = size
    if spot:
        d.spot_size, d.spot_blend = math.radians(spot), 0.6
    ob = bpy.data.objects.new("l", d)
    bpy.context.collection.objects.link(ob)
    ob.location = at
    aim(ob, target)
    return ob


def window(sun, target, distance, width, height, columns, rows, bar):
    """Hueco de ventana entre el sol y lo que ilumina; `columns` y `rows` son sus listones."""
    d = (Vector(sun) - Vector(target)).normalized()
    side = Vector((0, 0, 1)).cross(d).normalized()
    up = d.cross(side)
    turn = Matrix((side, d, up)).transposed().to_euler()
    at = Vector(target) + d * distance
    m = mat("frame", (0.3, 0.25, 0.2), 0.9)
    big = 14
    parts = [box((bar, 0.02, height), at + side * c, m, 0, turn) for c in columns]
    parts += [box((width, 0.02, bar), at + up * r, m, 0, turn) for r in rows]
    for s in (-1, 1):
        parts.append(box((big, 0.02, big * 2), at + side * s * (width + big) / 2, m, 0, turn))
        parts.append(box((width, 0.02, big), at + up * s * (height + big) / 2, m, 0, turn))
    # Solo existe para la luz del sol: ni la cámara ni los reflejos la ven.
    for o in parts:
        o.visible_camera = o.visible_diffuse = o.visible_glossy = o.visible_transmission = False


def camera(at, target, lens=50, focus=None, fstop=None):
    d = bpy.data.cameras.new("c")
    d.lens, d.sensor_width, d.sensor_fit = lens, 36, "VERTICAL"
    ob = bpy.data.objects.new("c", d)
    bpy.context.collection.objects.link(ob)
    ob.location = at
    aim(ob, target)
    bpy.context.scene.camera = ob
    if fstop:
        d.dof.use_dof, d.dof.aperture_fstop = True, fstop
        d.dof.focus_distance = (Vector(focus or target) - Vector(at)).length
    return ob


def terrain(height, x0, x1, y0, y1, nx, ny, material):
    verts = [(x, y, height(x, y)) for y in np.linspace(y0, y1, ny) for x in np.linspace(x0, x1, nx)]
    faces = [(j * nx + i, j * nx + i + 1, (j + 1) * nx + i + 1, (j + 1) * nx + i) for j in range(ny - 1) for i in range(nx - 1)]
    return mesh("terrain", verts, faces, material)


# --- escenas ------------------------------------------------------------------


def cinematic():
    """Alguien cruza una duna delante de un sol enorme."""
    world((0.95, 0.3, 0.09), (0.02, 0.05, 0.1), 0.85, 0.42)
    sand = mottle(mat("sand", (0.3, 0.12, 0.05), 0.75, bump=(45, 0.12)), (0.2, 0.075, 0.035), (0.36, 0.15, 0.06), 0.6)

    def dune(x, y):
        s = noise.noise(Vector((x * 0.09, y * 0.05, 3.1))) * 2.6
        crest = abs(noise.noise(Vector((x * 0.05 + y * 0.03, y * 0.035, 9.4))))
        return s + (1 - crest * 2) ** 2 * 1.5 + 0.02 * math.sin((x * 1.1 + y * 2.6 + s * 3) * 4)

    terrain(dune, -26, 26, 2, 60, 420, 460, sand)
    # Cresta en primer plano: una línea limpia sobre la que camina la figura.
    def ridge(x, y):
        top = 2.75 + 0.5 * math.sin(x * 0.17 + 0.9) + 0.1 * noise.noise(Vector((x * 0.4, 0, 0)))
        d = y - (21 + 0.09 * x)
        return max(-0.4, top - (0.5 * d if d > 0 else -0.36 * d)) + 0.02 * math.sin((x * 0.7 + y * 3.2) * 3.5)

    terrain(ridge, -20, 20, -4, 30, 420, 480, sand)
    dark = mat("dark", (0.01, 0.008, 0.008), 0.9)
    x = 1.0
    z = ridge(x, 21.09)
    for dx, lean in ((-0.12, -0.2), (0.12, 0.24)):
        tube([(x + dx * 1.6, 21, z - 0.05), (x + dx * 0.5, 21, z + 0.42), (x, 21, z + 0.78)], 0.07, dark)
    lathe([(0.001, 0), (0.17, 0.04), (0.2, 0.35), (0.17, 0.62), (0.08, 0.7), (0.001, 0.72)], dark, 32, (x, 21, z + 0.7))
    ball(0.125, (x + 0.02, 21, z + 1.55), dark, 32)
    tube([(x, 21, z + 1.3), (x + 0.22, 21, z + 1.02), (x + 0.3, 21, z + 0.78)], 0.045, dark)
    tube([(x, 21, z + 1.3), (x - 0.2, 21, z + 1.05), (x - 0.24, 21, z + 0.8)], 0.045, dark)
    disc = mat("sun", (1, 0.27, 0.05), 1, emit=1.25)
    bpy.ops.mesh.primitive_circle_add(vertices=128, radius=13.5, fill_type="NGON", location=(4.2, 88, 13.0), rotation=(math.pi / 2, 0, 0))
    bpy.context.object.data.materials.append(disc)
    light("SUN", (6, 88, 9), (0, 0, 0), 3.2, (1, 0.5, 0.22), 0.05)
    camera((0, -3, 2.6), (1.1, 21, 3.1), 50)


def travel():
    """Una tienda encendida bajo montañas nevadas."""
    world((0.035, 0.075, 0.14), (0.003, 0.006, 0.02), 1.0, 0.5)
    snow = mottle(mat("snow", (0.7, 0.78, 0.9), 0.6, bump=(16, 0.1)), (0.62, 0.72, 0.86), (0.85, 0.9, 0.98), 1.2)
    rock = mat("rock", (0.1, 0.11, 0.13), 0.95, bump=(3, 0.4))
    n, l = rock.node_tree.nodes, rock.node_tree.links
    geo, sep, ramp = n.new("ShaderNodeNewGeometry"), n.new("ShaderNodeSeparateXYZ"), n.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = (0.03, 0.035, 0.045, 1), (0.72, 0.8, 0.92, 1)
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[1].position = 0.47, 0.6
    l.new(geo.outputs["Normal"], sep.inputs[0])
    l.new(sep.outputs["Z"], ramp.inputs[0])
    l.new(ramp.outputs[0], n["Principled BSDF"].inputs["Base Color"])

    def peak(x, y):
        v = Vector((x * 0.075 + 3.7, y * 0.075 + 1.2, 0.4))
        r = noise.ridged_multi_fractal(v, 0.92, 2.15, 7, 1.0, 2.0, noise_basis="PERLIN_ORIGINAL")
        shape = math.exp(-(((x - 3) / 11) ** 2) - ((y - 46) / 9) ** 2) * 13 + math.exp(-(((x + 13) / 9) ** 2) - ((y - 50) / 9) ** 2) * 8.5
        return shape * (0.42 + 0.42 * r) - 0.6

    terrain(peak, -34, 34, 28, 64, 620, 400, rock)
    terrain(lambda x, y: 0.55 * noise.noise(Vector((x * 0.16, y * 0.12, 1))) + 0.06 * noise.noise(Vector((x * 1.3, y * 1.3, 5))), -30, 30, -2, 34, 360, 300, snow)
    cloth = mat("cloth", (1.0, 0.36, 0.09), 0.7, emit=2.6)
    edge = mat("edge", (0.12, 0.04, 0.02), 0.8)
    cx, cy, cz = -0.4, 9.2, 0.16
    w, d, h = 1.0, 1.15, 1.05
    v = [(cx - w, cy - d, cz), (cx + w, cy - d, cz), (cx, cy - d, cz + h), (cx - w, cy + d, cz), (cx + w, cy + d, cz), (cx, cy + d, cz + h)]
    v = [(cx + (x - cx) * math.cos(0.5) - (y - cy) * math.sin(0.5), cy + (x - cx) * math.sin(0.5) + (y - cy) * math.cos(0.5), z) for x, y, z in v]
    tent = mesh("tent", v, [(0, 1, 2), (0, 3, 5, 2), (1, 4, 5, 2), (3, 4, 5)], cloth, False)
    for a, b in ((0, 2), (1, 2), (2, 5), (0, 3), (1, 4)):
        tube([v[a], v[b]], 0.02, edge)
    tube([((v[0][0] + v[1][0]) / 2, (v[0][1] + v[1][1]) / 2, cz), v[2]], 0.012, edge)
    light("POINT", (cx, cy - 1.7, 0.5), (0, 0, 0), 38, (1, 0.45, 0.15), 0.3)
    random.seed(4)
    star = mat("star", (0.85, 0.92, 1), 1, emit=14)
    for _ in range(150):
        a, e, r = random.uniform(-0.38, 0.38), random.uniform(0.2, 0.75), 110
        ball(random.choice([0.05, 0.05, 0.07, 0.12]), (r * math.sin(a), r * math.cos(a), r * math.sin(e)), star, 8)
    light("SUN", (-30, 10, 26), (0, 40, 0), 1.7, (0.55, 0.72, 1), 0.02)
    camera((0.1, -1.6, 1.7), (0.5, 20, 2.9), 36)


def vlog():
    """Café junto a la ventana, con la luz pasando por una persiana."""
    world((0.12, 0.1, 0.09), (0.16, 0.13, 0.11), 0.5)
    wall = mat("wall", (0.72, 0.5, 0.36), 0.9, bump=(60, 0.04))
    wood = mottle(mat("wood", (0.2, 0.1, 0.05), 0.38), (0.13, 0.055, 0.024), (0.25, 0.12, 0.055), 1.4)
    ground(wall, 20, 0).rotation_euler = (math.pi / 2, 0, 0)
    bpy.context.object.location = (0, 2.2, 5)
    box((8, 4.6, 0.2), (0, 0.2, -0.1), wood, 0.03)
    cream = mat("cream", (0.86, 0.8, 0.7), 0.28, Coat_Weight=0.5)
    cup = [(0.001, 0.05), (0.3, 0.05), (0.33, 0.0), (0.36, 0.05), (0.5, 0.35), (0.56, 0.8), (0.575, 0.92), (0.55, 0.93), (0.525, 0.8), (0.46, 0.38), (0.3, 0.14), (0.001, 0.12)]
    at = (0.1, 0, 0.09)
    lathe(cup, cream, 128, at)
    lathe([(0.001, 0), (0.45, 0), (0.86, 0.09), (0.9, 0.13), (0.85, 0.125), (0.45, 0.045), (0.001, 0.045)], cream, 128, (0.1, 0, 0))
    lathe([(0.001, 0.79), (0.53, 0.79)], mat("coffee", (0.05, 0.018, 0.006), 0.05), 96, at)
    tube([(0.1 + 0.47 + 0.36 * math.sin(t), 0, 0.09 + 0.55 + 0.25 * math.cos(t)) for t in np.linspace(-0.05, math.pi + 0.12, 28)], 0.048, cream)
    page = mat("page", (0.85, 0.8, 0.7), 0.9)
    box((1.5, 1.05, 0.16), (-1.15, 0.75, 0.085), page, 0.01, (0, 0, 0.35))
    box((1.56, 1.1, 0.03), (-1.15, 0.75, 0.18), mat("cover", (0.05, 0.13, 0.13), 0.6), 0.012, (0, 0, 0.35))
    box((1.35, 0.95, 0.13), (-1.05, 0.8, 0.262), page, 0.01, (0, 0, 0.12))
    box((1.4, 1.0, 0.03), (-1.05, 0.8, 0.34), mat("cover2", (0.55, 0.12, 0.05), 0.6), 0.012, (0, 0, 0.12))
    window((-7, -5, 5.0), (0.15, 1.4, 1.0), 4.2, 2.5, 3.6, [], [-1.62 + i * 0.27 for i in range(13)], 0.11)
    light("SUN", (-7, -5, 5.0), (0.15, 1.4, 1.0), 9, (1, 0.72, 0.45), 0.012)
    light("AREA", (3, -3, 3), (0, 0, 0.4), 45, (0.6, 0.75, 1), 3)
    camera((0.5, -5.2, 2.1), (-0.02, 0.3, 0.72), 45, (0.1, -0.5, 0.6), 2.0)


def sport():
    """Pelota de tenis junto a la línea, en tierra batida."""
    world((0.35, 0.45, 0.6), (0.3, 0.45, 0.75), 0.5)
    clay = mottle(mat("clay", (0.6, 0.17, 0.06), 0.95, bump=(140, 0.35)), (0.42, 0.1, 0.035), (0.66, 0.2, 0.075), 2.2)
    ground(clay)
    chalk = mottle(mat("chalk", (0.9, 0.86, 0.8), 0.95, bump=(90, 0.3)), (0.62, 0.42, 0.33), (0.92, 0.88, 0.83), 7, 0.25, 0.42)
    line = box((1.05, 40, 0.012), (-1.35, 0, 0.004), chalk, 0)
    line.rotation_euler = (0, 0, -0.42)
    felt = mat("felt", (0.62, 0.85, 0.05), 1.0, bump=(120, 0.6), Sheen_Weight=1.0, Sheen_Roughness=0.4)
    r, at = 0.62, Vector((0.35, -0.1, 0.62))
    b = ball(r, at, felt, 128)
    tex = bpy.data.textures.new("fuzz", "CLOUDS")
    tex.noise_scale = 0.03
    mod = b.modifiers.new("d", "DISPLACE")
    mod.texture, mod.strength = tex, 0.018
    seam = []
    for t in np.linspace(0, 2 * math.pi, 220, endpoint=False):
        p = Vector((0.75 * math.cos(t) + 0.25 * math.cos(3 * t), 0.75 * math.sin(t) - 0.25 * math.sin(3 * t), 0.866 * math.sin(2 * t)))
        seam.append(p.normalized() * (r + 0.004))
    s = tube(seam, 0.026, mat("seam", (0.86, 0.86, 0.8), 0.9), True)
    s.location = at
    s.rotation_euler = (0.5, 0.75, 0.3)
    random.seed(2)
    for _ in range(420):
        x, y = random.uniform(-4, 4), random.uniform(-3.4, 7)
        g = random.uniform(0.006, 0.024)
        ball(g, (x, y, g * 0.5), clay, 8)
    light("SUN", (6, 5, 4.2), (0, 0, 0), 6.5, (1, 0.86, 0.68), 0.008)
    camera((-0.5, -5.4, 2.0), (0.08, 0.5, 0.52), 47, (0.35, -0.6, 0.6), 1.6)


def event():
    """Bola de espejos. Los reflejos de la pared se calculan faceta a faceta."""
    world((0.012, 0.004, 0.02), (0.004, 0.003, 0.012), 1.0)
    wall = mat("wall", (0.12, 0.05, 0.14), 0.85, bump=(20, 0.05))
    ground(wall, 40).rotation_euler = (math.pi / 2, 0, 0)
    bpy.context.object.location = (0, 5, 0)
    r, at = 1.25, Vector((0, 0, 0.75))
    mirror = mat("mirror", (0.95, 0.95, 0.97), 0.045, 1.0)
    grout = mat("grout", (0.02, 0.02, 0.025), 0.6)
    ball(r * 0.985, at, grout, 64)
    lamps = [((-5, -3.5, 4.5), (1, 0.18, 0.5), 1), ((5.2, -3, 3.4), (0.2, 0.42, 1), 1), ((0.5, -6, -2.2), (1, 0.55, 0.16), 0.8)]
    rows = 30
    dots = [[], [], []]
    verts, faces = [], []
    for i in range(rows):
        phi = math.pi * (i + 0.5) / rows
        around = max(4, round(2 * rows * math.sin(phi)))
        for k in range(around):
            th = 2 * math.pi * (k + 0.5 * (i % 2)) / around
            nrm = Vector((math.sin(phi) * math.cos(th), math.sin(phi) * math.sin(th), math.cos(phi)))
            jitter = Vector((noise.noise(nrm * 9), noise.noise(nrm * 9 + Vector((5, 0, 0))), noise.noise(nrm * 9 + Vector((0, 7, 0))))) * 0.11
            face = (nrm + jitter).normalized()
            u = Vector((-math.sin(th), math.cos(th), 0))
            v = face.cross(u).normalized()
            u = v.cross(face).normalized()
            hw, hh = math.pi * math.sin(phi) / around * r * 0.93, math.pi / rows / 2 * r * 0.93
            c = at + nrm * r
            base = len(verts)
            verts += [c - u * hw - v * hh, c + u * hw - v * hh, c + u * hw + v * hh, c - u * hw + v * hh]
            faces.append((base, base + 1, base + 2, base + 3))
            for li, (pos, _, _) in enumerate(lamps):
                away = (c - Vector(pos)).normalized()
                if away.dot(face) < -0.08:
                    out = away - 2 * away.dot(face) * face
                    if out.y > 0.12:
                        hit = c + out * ((4.97 - c.y) / out.y)
                        if abs(hit.x) < 9 and abs(hit.z) < 9:
                            dots[li].append(hit)
    mesh("tiles", verts, faces, mirror, False)
    for (pos, col, k), spots in zip(lamps, dots):
        light("AREA", pos, at, 900 * k, col, 0.9)
        glow = mat("glow", col, 1, emit=2.4)
        for h in spots:
            bpy.ops.mesh.primitive_circle_add(vertices=14, radius=random.uniform(0.045, 0.085), fill_type="NGON", location=h, rotation=(math.pi / 2, 0, 0))
            bpy.context.object.data.materials.append(glow)
    tube([at + Vector((0, 0, r)), at + Vector((0, 0, 6))], 0.022, mat("wire", (0.4, 0.4, 0.4), 0.3, 1.0))
    lathe([(0.001, 0.12), (0.13, 0.12), (0.16, 0)], mat("cap", (0.6, 0.6, 0.6), 0.2, 1.0), 48, at + Vector((0, 0, r - 0.02)))
    light("AREA", (0, -5, 2), at, 60, (1, 1, 1), 2)
    # Paneles de color fuera de cuadro: es lo que reflejan las facetas.
    tones = [(0.9, 0.12, 0.45), (0.1, 0.3, 0.95), (0.9, 0.5, 0.25), (0.45, 0.12, 0.8), (0.75, 0.78, 0.9)]
    for k in range(26):
        z = 1 - 2 * (k + 0.5) / 26
        a = k * 2.39996
        pos = at + Vector((math.sqrt(1 - z * z) * math.cos(a), math.sqrt(1 - z * z) * math.sin(a), z)) * 9
        if pos.y > 3:
            continue
        bpy.ops.mesh.primitive_plane_add(size=random.uniform(2.2, 4.4), location=pos)
        card = bpy.context.object
        aim(card, at)
        card.data.materials.append(mat("card", tones[k % 5], 1, emit=random.uniform(0.25, 1.5)))
        card.visible_diffuse = False
    camera((0, -8.2, -0.2), (0, 0, 0.12), 50, (0, -1.2, 0.75), 2.4)


def food():
    """Cerezas en un cuenco, con sol de mediodía."""
    world((0.45, 0.6, 0.62), (0.5, 0.6, 0.65), 0.35)
    cloth = mat("cloth", (0.035, 0.12, 0.125), 0.95, bump=(260, 0.15))
    top = ground(cloth)
    glaze = mat("glaze", (0.88, 0.84, 0.76), 0.22, Coat_Weight=0.6)
    bowl = [(0.001, 0.06), (0.5, 0.06), (0.55, 0), (0.62, 0.02), (0.95, 0.26), (1.22, 0.62), (1.3, 0.78), (1.27, 0.8), (1.18, 0.64), (0.9, 0.32), (0.5, 0.16), (0.001, 0.13)]
    lathe(bowl, glaze, 160)
    skin = mat("skin", (0.32, 0.004, 0.012), 0.12, Coat_Weight=1.0, Coat_Roughness=0.03, Subsurface_Weight=0.15, Subsurface_Radius=(0.3, 0.02, 0.02))
    stem = mat("stem", (0.12, 0.24, 0.03), 0.6)
    random.seed(11)
    placed = []

    def cherry(p, lean):
        prof = [(0.001, -0.25), (0.1, -0.235), (0.19, -0.17), (0.25, -0.04), (0.258, 0.06), (0.22, 0.17), (0.13, 0.215), (0.06, 0.205), (0.001, 0.165)]
        c = lathe(prof, skin, 48, p)
        c.modifiers.new("s", "SUBSURF").render_levels = 2
        c.rotation_euler = lean
        c.scale = [random.uniform(0.92, 1.05)] * 3
        up = c.rotation_euler.to_matrix() @ Vector((0, 0, 1))
        side = Vector((random.uniform(-1, 1), random.uniform(-1, 1), 0.3)).normalized()
        a = Vector(p) + up * 0.17
        tube([a + up * (0.72 * t) + side * (0.3 * t * t) for t in np.linspace(0, 1, 14)], 0.0125, stem)

    # Asientos dentro del cuenco: cada cereza cae hasta tocar el cuenco o a otra.
    for _ in range(900):
        if len(placed) >= 30:
            break
        a, d = random.uniform(0, 2 * math.pi), 0.95 * math.sqrt(random.random())
        x, y = d * math.cos(a), d * math.sin(a)
        z = 0.42 + 0.42 * d * d
        for q in placed:
            h = 0.247**2 * 4 - (x - q[0]) ** 2 - (y - q[1]) ** 2
            if h > 0:
                z = max(z, q[2] + math.sqrt(h))
        if z < 1.12:
            placed.append((x, y, z))
            cherry((x, y, z), (random.uniform(-0.7, 0.7), random.uniform(-0.7, 0.7), random.uniform(0, 6)))
    for x, y in ((1.75, -0.95), (2.05, -0.55), (-1.55, -1.3)):
        cherry((x, y, 0.25), (random.uniform(-1.2, 1.2), random.uniform(-1.2, 1.2), 0))
    leaf = mat("leaf", (0.06, 0.2, 0.03), 0.45)
    pts, fs = [], []
    for i, t in enumerate(np.linspace(0, 1, 16)):
        w = 0.26 * math.sin(math.pi * t**0.8) + 0.003
        for s in (-1, 0, 1):
            pts.append((s * w, t * 1.0, 0.03 + 0.12 * abs(s) * w * 3 + 0.12 * math.sin(t * 3)))
    for i in range(15):
        for s in (0, 1):
            fs.append((i * 3 + s, i * 3 + s + 1, i * 3 + s + 4, i * 3 + s + 3))
    lf = mesh("leaf", pts, fs, leaf)
    lf.location, lf.rotation_euler = (-1.75, -1.25, 0.02), (0, 0, 0.9)
    light("SUN", (5, 4.5, 6), (0, 0, 0), 6.5, (1, 0.9, 0.76), 0.008)
    camera((-0.5, -4.9, 5.0), (0.05, -0.38, 0.2), 46, (0, -0.4, 0.8), 3.2)


def product():
    """Frasco sobre piedra."""
    world((0.3, 0.24, 0.22), (0.35, 0.3, 0.28), 0.25)
    back = mat("back", (0.62, 0.36, 0.27), 0.95)
    ground(back, 30)
    # Fondo curvo, como en un estudio: suelo y pared sin línea.
    prof = [(-10, 3.0 + 2.5 * math.sin(a), 2.5 - 2.5 * math.cos(a)) for a in np.linspace(0, math.pi / 2, 24)]
    v = [(x, y, z) for x in (-12, 12) for _, y, z in prof] + [(-12, 5.5, 14), (12, 5.5, 14)]
    n = len(prof)
    mesh("cove", v, [(i, i + 1, n + i + 1, n + i) for i in range(n - 1)] + [(n - 1, 2 * n, 2 * n + 1, 2 * n - 1)], back)
    stone = mottle(mat("stone", (0.6, 0.5, 0.42), 0.9, bump=(9, 0.5)), (0.44, 0.35, 0.28), (0.74, 0.64, 0.55), 2.6)
    box((1.9, 1.5, 0.62), (0.1, 0.2, 0.31), stone, 0.05, (0, 0, 0.18))
    box((1.05, 0.95, 1.35), (-1.15, 0.95, 0.675), stone, 0.05, (0, 0, -0.2))
    glass = mat("glass", (1, 0.96, 0.9), 0.0, Transmission_Weight=1.0, IOR=1.47)
    juice = mat("juice", (1.0, 0.5, 0.12), 0.0, Transmission_Weight=1.0, IOR=1.36)
    black = mat("black", (0.012, 0.011, 0.012), 0.22, Coat_Weight=1.0)
    gold = mat("gold", (0.9, 0.62, 0.3), 0.18, 1.0)
    rot = (0, 0, 0.3)
    box((0.92, 0.46, 1.15), (0.2, 0.05, 1.2), glass, 0.09, rot, 8)
    box((0.76, 0.31, 0.78), (0.2, 0.05, 1.1), juice, 0.05, rot, 6)
    lathe([(0.001, 0), (0.13, 0), (0.13, 0.14), (0.001, 0.14)], gold, 64, (0.2, 0.05, 1.775))
    box((0.36, 0.36, 0.42), (0.2, 0.05, 2.12), black, 0.05, rot, 6)
    ball(0.2, (0.98, -0.28, 0.82), mat("pearl", (0.86, 0.75, 0.66), 0.3, Coat_Weight=1.0), 64)
    # Una hoja fuera de cuadro que proyecta sombra en el fondo.
    shade = mat("shade", (0.05, 0.1, 0.05), 0.9)
    for i in range(13):
        t = i / 12
        root = Vector((-3.6 + 2.6 * t, -1.6 + 0.5 * t, 3.4 + 1.7 * t))
        for s in (-1, 1):
            tip = root + Vector((0.25 * s + 0.25, 0, 1.05 * s)) * (1 - 0.55 * t)
            mid = (root + tip) / 2
            mesh("blade", [root, mid + Vector((0.1, 0, 0)), tip, mid - Vector((0.1, 0, 0))], [(0, 1, 2, 3)], shade, False)
    light("SUN", (-6, -4.5, 6.2), (0.4, 1, 0.8), 5.2, (1, 0.85, 0.7), 0.015)
    light("AREA", (3.4, 1.5, 2.6), (0.2, 0.05, 1.2), 90, (1, 0.8, 0.65), 1.6)
    camera((0.25, -6.2, 1.75), (0.08, 0, 1.08), 52, (0.2, -0.2, 1.3), 3.4)


def podcast():
    """Micrófono de estudio con contraluz."""
    world((0.006, 0.007, 0.01), (0.01, 0.012, 0.018), 1.0)
    metal = mat("metal", (0.03, 0.031, 0.034), 0.32, 1.0, bump=(200, 0.02))
    steel = mat("steel", (0.55, 0.55, 0.57), 0.25, 1.0)
    at = Vector((0, 0, 0))
    lathe([(0.001, -1.5), (0.28, -1.48), (0.52, -1.36), (0.56, -1.25), (0.56, -0.12), (0.53, -0.08), (0.001, -0.08)], metal, 128, at)
    for z in (-0.1, 1.42):
        lathe([(0.52, z - 0.05), (0.585, z - 0.05), (0.6, z), (0.585, z + 0.05), (0.52, z + 0.05)], steel, 128, at)
    # Rejilla: dos familias de hilos en diagonal sobre una cápsula.
    def shell(u, h):
        z = -0.05 + 1.45 * h
        return Vector((0.55 * math.cos(u), 0.55 * math.sin(u), z))

    turns = 46
    for s in (-1, 1):
        for k in range(turns):
            tube([shell(2 * math.pi * k / turns + s * 1.5 * h, h) for h in np.linspace(0, 1, 26)], 0.0085, steel)
    dome = []
    for k in range(40):
        a = 2 * math.pi * k / 40
        for s in (-1, 1):
            dome.append([Vector((0.55 * math.cos(p) * math.cos(a + s * p), 0.55 * math.cos(p) * math.sin(a + s * p), 1.45 + 0.42 * math.sin(p))) for p in np.linspace(0, 1.5, 18)])
    for d in dome:
        tube(d, 0.0085, steel)
    lathe([(0.001, 0), (0.3, 0), (0.33, 0.05), (0.33, 1.15), (0.3, 1.25), (0.001, 1.27)], mat("capsule", (0.7, 0.45, 0.18), 0.3, 1.0), 64, (0, 0, 0.05))
    ring = [Vector((0.95 * math.cos(a), 0.95 * math.sin(a), -0.7)) for a in np.linspace(0, 2 * math.pi, 96, endpoint=False)]
    tube(ring, 0.05, metal, True)
    tube([p + Vector((0, 0, 0.62)) for p in ring], 0.05, metal, True)
    for k in range(6):
        a = 2 * math.pi * k / 6 + 0.3
        p = Vector((0.95 * math.cos(a), 0.95 * math.sin(a), 0))
        q = Vector((0.57 * math.cos(a + 0.3), 0.57 * math.sin(a + 0.3), 0))
        tube([p + Vector((0, 0, -0.7)), q + Vector((0, 0, -0.4)), p + Vector((0, 0, -0.08))], 0.018, mat("band", (0.5, 0.04, 0.03), 0.7))
    tube([Vector((0.95, 0.1, -0.7)), Vector((0.95, 0.1, -0.08))], 0.05, metal)
    tube([Vector((0.95, 0.1, -0.4)), Vector((1.5, 0.4, -0.5)), Vector((3.4, 1.8, -2.4))], 0.075, metal)
    led = mat("led", (1, 0.05, 0.03), 1, emit=30)
    ball(0.028, (0.05, -0.565, -0.42), led, 24)
    light("AREA", (-3.4, 2.4, 2.6), (0, 0, 0.3), 420, (0.5, 0.7, 1), 1.2)
    light("AREA", (3.6, 1.6, 1.4), (0, 0, 0.3), 330, (1, 0.45, 0.2), 1.0)
    light("AREA", (-0.6, -5, 4), (0, 0, 0.6), 60, (1, 1, 1), 2.4)
    light("AREA", (0, 3.6, 0.2), (0, 9, 0.2), 60, (0.35, 0.16, 0.1), 2)
    ground(mat("far", (0.18, 0.1, 0.08), 0.9), 40).rotation_euler = (math.pi / 2, 0, 0)
    bpy.context.object.location = (0, 8, 0)
    camera((-0.6, -7.8, 0.7), (0.12, 0, -0.12), 50, (0, -0.55, 0.6), 2.2)


def social():
    """Tres pantallas verticales en fila."""
    world((0.01, 0.01, 0.014), (0.012, 0.012, 0.018), 1.0)
    ground(mat("floor", (0.012, 0.012, 0.015), 0.16), 40, -1.62)
    case = mat("case", (0.02, 0.02, 0.022), 0.25, 1.0)
    for i, (name, x, y, turn, lift) in enumerate((("sport", -1.28, 0.75, 0.42, 0.0), ("event", 0.05, -0.35, 0.1, 0.0), ("food", 1.38, 0.9, -0.36, 0.0))):
        w, h = 1.32, 2.7
        o = box((w, 0.12, h), (x, y, lift - 0.24), case, 0.055, (-0.06, 0, turn), 8)
        k = SIZE[0] / SIZE[1] * h / w
        crop = 0.5 / k
        r, seg, pts = 0.13, 10, []
        for cx, cz, a0 in ((1, 1, 0), (-1, 1, 1), (-1, -1, 2), (1, -1, 3)):
            for s in range(seg + 1):
                a = (a0 + s / seg) * math.pi / 2
                pts.append((cx * (w / 2 - 0.045 - r) + r * math.cos(a), cz * (h / 2 - 0.045 - r) + r * math.sin(a)))
        uv = [(0.5 + px / w * 2 * crop, 0.5 + pz / h) for px, pz in pts]
        scr = mesh("screen", [(px, -0.0615, pz) for px, pz in pts], [tuple(range(len(pts)))], picture(OUT / f"art-{name}.jpg", 1.15), False, uv)
        scr.parent = o
    light("AREA", (-4, 2, 4), (0, 0, 0), 160, (0.6, 0.75, 1), 2)
    light("AREA", (4, 3, 3), (0, 0, 0), 160, (1, 0.6, 0.4), 2)
    camera((0.1, -8.6, 0.6), (0.05, 0, -0.5), 47, (0.05, -0.4, 0), 4)


def memories():
    """Fotos instantáneas sobre una mesa."""
    world((0.3, 0.26, 0.22), (0.4, 0.36, 0.3), 0.35)
    ground(mottle(mat("linen", (0.2, 0.15, 0.11), 0.95, bump=(220, 0.2)), (0.16, 0.115, 0.08), (0.23, 0.175, 0.13), 1.2))
    paper = mat("paper", (0.86, 0.83, 0.76), 0.55)
    shots = [("travel", -0.62, 1.12, 0.16, 0.02), ("vlog", 0.72, 0.5, -0.2, 0.05), ("cinematic", -0.2, -0.72, 0.07, 0.085)]
    for name, x, y, turn, z in shots:
        o = box((1.72, 2.06, 0.022), (x, y, z), paper, 0.008, (0.0, 0.0, turn), 2)
        s = 0.76
        k = SIZE[0] / SIZE[1] / 2
        pic = mesh("p", [(-s, -s + 0.17, 0.0125), (s, -s + 0.17, 0.0125), (s, s + 0.17, 0.0125), (-s, s + 0.17, 0.0125)], [(0, 1, 2, 3)],
                   picture(OUT / f"art-{name}.jpg"), False, [(0, 0.56 - k), (1, 0.56 - k), (1, 0.56 + k), (0, 0.56 + k)])
        pic.parent = o
    random.seed(5)
    petal = mat("petal", (0.75, 0.32, 0.2), 0.7)
    for x, y in ((1.35, -0.9), (1.18, -1.25), (-1.5, -0.05), (-1.35, 0.12)):
        p = lathe([(0.001, 0), (0.08, 0.012), (0.14, 0.05), (0.15, 0.09)], petal, 20, (x, y, 0.02))
        p.scale, p.rotation_euler = (1, 0.6, 0.8), (0.2, 0.2, random.uniform(0, 6))
    window((4.4, 3.6, 5.6), (0, 0.2, 0), 9, 4.4, 6.2, [0], [-1.0, 1.0], 0.16)
    light("SUN", (4.4, 3.6, 5.6), (0, 0, 0), 5.0, (1, 0.8, 0.58), 0.02)
    camera((0.05, -1.7, 7.6), (0.03, -0.12, 0), 50)


SCENES = [cinematic, travel, vlog, sport, event, food, product, podcast, social, memories]


def main():
    draft = "--draft" in sys.argv
    wanted = [a for a in sys.argv[1:] if not a.startswith("--")]
    for make in SCENES:
        if wanted and make.__name__ not in wanted:
            continue
        random.seed(1)
        scene = reset()
        make()
        scale = 0.42 if draft else 1
        scene.render.resolution_x, scene.render.resolution_y = int(SIZE[0] * scale), int(SIZE[1] * scale)
        scene.cycles.samples = 40 if draft else 130
        with tempfile.TemporaryDirectory() as tmp:
            scene.render.filepath = f"{tmp}/a.png"
            bpy.ops.render.render(write_still=True)
            Image.open(f"{tmp}/a.png").convert("RGB").save(OUT / f"art-{make.__name__}.jpg", quality=84, optimize=True, progressive=True)
        print("listo", make.__name__, flush=True)


if __name__ == "__main__":
    main()
