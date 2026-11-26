"""
A G2-style pair of smart glasses, modelled in code and rendered in Cycles.

Blender axes: X right, Z up, -Y towards the viewer (the front of the glasses).

  B=/Applications/Blender.app/Contents/MacOS/Blender
  # A still, three-quarter, with the display baked in (preview = half size, fewer samples):
  $B -b --factory-startup --python g2_model.py -- <out_dir> full black|crystal
  # The landing turntable: transparent WebP frames plus frames.json (display-zone corners per frame):
  $B -b --factory-startup --python g2_model.py -- apps/web/public/glasses turntable black|crystal 41
  # One frame of it, larger (a page's still): frames, then a size scale, then the frame to render:
  $B -b --factory-startup --python g2_model.py -- <out_dir> turntable black 5 2 1
  # The live 3D pair for the website (plan §R5.8): the glasses only, as glTF binary, with the
  # display zones as two named planes (hud_L, hud_R) the site paints the lens screen onto:
  $B -b --factory-startup --python g2_model.py -- <out_dir> glb black
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = ARGS[0] if ARGS else '/tmp'
PREVIEW = len(ARGS) > 1 and ARGS[1] == 'preview'
TURNTABLE = len(ARGS) > 1 and ARGS[1] == 'turntable'
GLB = len(ARGS) > 1 and ARGS[1] == 'glb'
FINISH = ARGS[2] if len(ARGS) > 2 else 'black'
MM = 0.001

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---------------------------------------------------------------- shapes

LENS_W = 50 * MM
LENS_H = 39 * MM
LENS_GAP = 19 * MM  # bridge width between the lenses
RIM_W = 5.2 * MM  # rim width seen from the front
RIM_D = 4.6 * MM  # rim depth (acetate thickness)
LENS_CX = LENS_GAP / 2 + LENS_W / 2 + RIM_W / 2


def lens_outline(grow=0.0, seg=144):
    """The G2's panto lens: a soft squircle, flatter and wider across the top."""
    w = LENS_W / 2 + grow
    h = LENS_H / 2 + grow
    pts = []
    for i in range(seg):
        t = i / seg * 2 * math.pi
        c, s = math.cos(t), math.sin(t)
        n = 2.9 if s > 0 else 2.3
        x = w * math.copysign(abs(c) ** (2 / n), c)
        z = h * math.copysign(abs(s) ** (2 / n), s)
        if z < 0:
            x *= 1 + (z / h) * 0.1
        # The brow line runs a little higher on the outer side.
        z += x / w * 0.9 * MM * (1 if s > 0 else 0)
        pts.append((x, z))
    return pts


def rounded_rect(a, b, r, seg=6):
    """Closed rounded rectangle, half sizes a × b, corner radius r, counter-clockwise."""
    pts = []
    corners = [(a - r, b - r, 0), (-a + r, b - r, 90), (-a + r, -b + r, 180), (a - r, -b + r, 270)]
    for cx, cy, start in corners:
        for k in range(seg + 1):
            ang = math.radians(start + 90 * k / seg)
            pts.append((cx + r * math.cos(ang), cy + r * math.sin(ang)))
    return pts


def sweep(name, path, up, profile_at, closed, cap=True):
    """Sweeps a profile (u along N, v along B) along a 3D path. profile_at(s) gives the profile at 0..1."""
    bm = bmesh.new()
    n = len(path)
    rings = []
    for i, p in enumerate(path):
        p = Vector(p)
        if closed:
            t = (Vector(path[(i + 1) % n]) - Vector(path[i - 1])).normalized()
        else:
            a = Vector(path[max(i - 1, 0)])
            b = Vector(path[min(i + 1, n - 1)])
            t = (b - a).normalized()
        nrm = up.cross(t).normalized()
        bin_ = t.cross(nrm).normalized()
        prof = profile_at(i / (n - 1 if not closed else n))
        rings.append([bm.verts.new(p + nrm * u + bin_ * v) for (u, v) in prof])
    m = len(rings[0])
    last = n if closed else n - 1
    for i in range(last):
        r0, r1 = rings[i], rings[(i + 1) % n]
        for j in range(m):
            bm.faces.new((r0[j], r0[(j + 1) % m], r1[(j + 1) % m], r1[j]))
    if not closed and cap:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for poly in me.polygons:
        poly.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    return ob


def smooth(ob, levels=1):
    mod = ob.modifiers.new('subd', 'SUBSURF')
    mod.levels = levels
    mod.render_levels = levels
    return ob


# ---------------------------------------------------------------- materials


def principled(name, **inputs):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    for key, value in inputs.items():
        if key in bsdf.inputs:
            bsdf.inputs[key].default_value = value
    return mat


if FINISH == 'crystal':
    # Clear acetate: you see light pass through the frame, and the electronics inside it.
    ACETATE = principled(
        'Acetate',
        **{
            'Base Color': (0.86, 0.88, 0.9, 1),
            'Roughness': 0.06,
            'IOR': 1.49,
            'Transmission Weight': 1.0,
            'Coat Weight': 0.6,
            'Coat Roughness': 0.03,
        },
    )
else:
    ACETATE = principled(
        'Acetate',
        **{
            'Base Color': (0.006, 0.007, 0.008, 1),
            'Roughness': 0.16,
            'Coat Weight': 1.0,
            'Coat Roughness': 0.025,
        },
    )
METAL = principled('Hinge', **{'Base Color': (0.62, 0.63, 0.64, 1), 'Metallic': 1.0, 'Roughness': 0.26})
LENS = principled(
    'Lens',
    **{
        'Base Color': (0.97, 0.99, 0.98, 1),
        'Roughness': 0.0,
        'IOR': 1.5,
        'Transmission Weight': 1.0,
        'Thin Film Thickness': 420.0,
        'Thin Film IOR': 1.38,
    },
)
HUD = bpy.data.materials.new('HUD')
HUD.use_nodes = True
_nodes = HUD.node_tree.nodes
_nodes.clear()
_em = _nodes.new('ShaderNodeEmission')
_em.inputs['Color'].default_value = (0.42, 1.0, 0.62, 1)
_em.inputs['Strength'].default_value = 9.0
_tr = _nodes.new('ShaderNodeBsdfTransparent')
_mix = _nodes.new('ShaderNodeAddShader')
_out = _nodes.new('ShaderNodeOutputMaterial')
HUD.node_tree.links.new(_em.outputs[0], _mix.inputs[0])
HUD.node_tree.links.new(_tr.outputs[0], _mix.inputs[1])
HUD.node_tree.links.new(_mix.outputs[0], _out.inputs[0])

# ---------------------------------------------------------------- the front

root = bpy.data.objects.new('G2', None)
scene.collection.objects.link(root)
parts = []

for side in (-1, 1):
    cx = side * LENS_CX
    centre = [(cx + x, 0.0, z) for (x, z) in lens_outline(grow=RIM_W / 2)]

    def rim_profile(s):
        # Heavier along the brow, lighter under the eye; the inner edge stays on the lens.
        width = RIM_W + 1.3 * MM * math.sin(2 * math.pi * s)
        shift = (width - RIM_W) / 2
        return [(u + shift, v) for (u, v) in rounded_rect(width / 2, RIM_D / 2, 1.05 * MM)]

    rim = sweep(f'Rim{side}', centre, Vector((0, 1, 0)), rim_profile, closed=True)
    rim.data.materials.append(ACETATE)
    parts.append(smooth(rim))

    # The lens: a polar grid inside the rim's groove, curved like a real lens (base curve), then thickened.
    bm = bmesh.new()
    outline = lens_outline(grow=0.9 * MM)
    rings = 10
    centre_v = bm.verts.new((cx, 0, 0))
    grid = []
    for k in range(1, rings + 1):
        f = k / rings
        grid.append([bm.verts.new((cx + x * f, 0, z * f)) for (x, z) in outline])
    m = len(outline)
    for j in range(m):
        bm.faces.new((centre_v, grid[0][j], grid[0][(j + 1) % m]))
    for k in range(rings - 1):
        for j in range(m):
            bm.faces.new((grid[k][j], grid[k + 1][j], grid[k + 1][(j + 1) % m], grid[k][(j + 1) % m]))
    for v in bm.verts:
        dx, dz = v.co.x - cx, v.co.z
        v.co.y = -0.9 * (dx * dx + dz * dz)  # bulges towards the viewer
    lens_me = bpy.data.meshes.new(f'Lens{side}')
    bm.to_mesh(lens_me)
    bm.free()
    for poly in lens_me.polygons:
        poly.use_smooth = True
    lens = bpy.data.objects.new(f'Lens{side}', lens_me)
    scene.collection.objects.link(lens)
    sol = lens.modifiers.new('thick', 'SOLIDIFY')
    sol.thickness = 1.3 * MM
    sol.offset = 0
    lens.data.materials.append(LENS)
    parts.append(lens)

    # End piece: the block at the outer top corner where the temple hinges.
    ex = side * (LENS_CX + LENS_W / 2 + RIM_W * 0.55)
    end = [(ex, -RIM_D * 0.3, 8 * MM), (ex + side * 1.2 * MM, 4 * MM, 8.5 * MM), (ex + side * 1.6 * MM, 11 * MM, 9 * MM)]
    piece = sweep(f'End{side}', end, Vector((1, 0, 0)), lambda s: rounded_rect(5.5 * MM, 2.6 * MM, 1.6 * MM), closed=False)
    piece.data.materials.append(ACETATE)
    parts.append(smooth(piece))

    # Hinge barrel.
    bpy.ops.mesh.primitive_cylinder_add(radius=1.4 * MM, depth=7 * MM, location=(ex + side * 1.8 * MM, 12.5 * MM, 9 * MM))
    hinge = bpy.context.active_object
    hinge.name = f'Hinge{side}'
    hinge.data.materials.append(METAL)
    bpy.ops.object.shade_smooth()
    parts.append(hinge)

    # Temple: straight back, a thicker module near the hinge (the electronics), slimmer middle,
    # then it bends down behind the ear into the battery pod.
    tx = ex + side * 2.0 * MM
    path = []
    for i in range(60):
        s = i / 59
        y = 13 * MM + s * 118 * MM
        x = tx + side * s * 6 * MM  # splays out a little
        z = 9 * MM - s * 3 * MM
        path.append((x, y, z))
    for i in range(1, 26):
        a = i / 25 * math.radians(58)
        r = 34 * MM
        y = 131 * MM + math.sin(a) * r
        z = 6 * MM - (1 - math.cos(a)) * r
        path.append((tx + side * 6 * MM, y, z))

    def temple_profile(s):
        # height (u, vertical) and width (v, sideways) along the temple
        if s < 0.38:
            h, w = 4.6, 2.7  # the module
        elif s < 0.48:
            k = (s - 0.38) / 0.10
            h, w = 4.6 - 2.3 * k, 2.7 - 1.0 * k
        elif s < 0.82:
            h, w = 2.3, 1.7
        else:
            k = min((s - 0.82) / 0.1, 1)
            h, w = 2.3 + 2.6 * k, 1.7 + 1.5 * k  # the pod
        return rounded_rect(h * MM, w * MM, min(h, w) * 0.85 * MM)

    temple = sweep(f'Temple{side}', path, Vector((1, 0, 0)), temple_profile, closed=False)
    temple.data.materials.append(ACETATE)
    parts.append(smooth(temple))

# The bridge: a keyhole arch between the lenses.
bridge = []
for i in range(41):
    t = i / 40
    x = -LENS_GAP / 2 - RIM_W * 0.35 + t * (LENS_GAP + RIM_W * 0.7)
    z = 9.5 * MM + math.sin(t * math.pi) * 3.5 * MM
    bridge.append((x, 0.0, z))
br = sweep('Bridge', bridge, Vector((0, 1, 0)), lambda s: rounded_rect(2.9 * MM, RIM_D / 2, 1.05 * MM), closed=False)
br.data.materials.append(ACETATE)
parts.append(smooth(br))

# A brow bar across the top makes the front read as one piece of acetate.
for p in parts:
    p.parent = root

# ---------------------------------------------------------------- the display (right lens as worn = viewer's left)

hud_x = -LENS_CX
bpy.ops.object.text_add(location=(hud_x - 21 * MM, 0.0, 9 * MM))
txt = bpy.context.active_object
txt.name = 'HUDText'
txt.data.body = 'Hyperliquid · LIVE\nETH short 25x  +664%\n+$4,277,324 · 6,984 ETH\nliq 17% away\n2/23 · swipe for more'
txt.data.size = 2.6 * MM
txt.data.space_line = 1.25
txt.rotation_euler = (math.radians(90), 0, 0)
txt.data.materials.append(HUD)
txt.parent = root

# ---------------------------------------------------------------- the live 3D pair (glTF)

# The G2's display zone in each lens: 2:1, in the upper middle, just in front of the glass.
ZONE_W, ZONE_H = 34 * MM, 17 * MM
ZONE_Z = 2.5 * MM
ZONE_Y = -0.85 * MM

if GLB:
    bpy.data.objects.remove(txt, do_unlink=True)
    # A plain emissive stand-in: the website swaps in its own additive material with the live screen.
    screen = principled('Screen', **{'Base Color': (0, 0, 0, 1), 'Emission Color': (0.42, 1.0, 0.62, 1), 'Emission Strength': 1.0})
    for name, side in (('hud_L', -1), ('hud_R', 1)):
        # The plane faces the viewer (-Y); its UVs run left→right, top→bottom as the viewer sees them.
        bpy.ops.mesh.primitive_plane_add(size=1.0, location=(side * LENS_CX, ZONE_Y, ZONE_Z), rotation=(math.radians(90), 0, 0))
        plane = bpy.context.active_object
        plane.name = name
        plane.scale = (ZONE_W, ZONE_H, 1)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        plane.data.materials.append(screen)
        plane.parent = root
    bpy.ops.object.select_all(action='DESELECT')
    root.select_set(True)
    for ob in root.children_recursive:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = root
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, 'g2.glb')
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        use_selection=True,
        export_apply=True,  # bake the subdivision and lens thickness into the mesh
        export_yup=True,  # glTF space: Y up, the front of the glasses towards +Z
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_cameras=False,
        export_lights=False,
    )
    print('GLB', path, os.path.getsize(path))
    sys.exit(0)

# ---------------------------------------------------------------- studio

world = bpy.data.worlds.new('World')
scene.world = world
world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.004, 0.006, 0.005, 1)
world.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.0

# A seamless backdrop (cyc) in the stage's green-black.
bpy.ops.mesh.primitive_plane_add(size=2.0, location=(0, 0.25, -0.03))
floor = bpy.context.active_object
floor.name = 'Cyc'
floor.data.materials.append(principled('Backdrop', **{'Base Color': (0.008, 0.013, 0.011, 1), 'Roughness': 0.3}))


def area(name, loc, rot, size, power, color=(1, 1, 1), shape='RECTANGLE', size_y=None):
    light = bpy.data.lights.new(name, 'AREA')
    light.energy = power
    light.color = color
    light.shape = shape
    light.size = size
    if size_y:
        light.size_y = size_y
    ob = bpy.data.objects.new(name, light)
    ob.location = loc
    ob.rotation_euler = rot
    scene.collection.objects.link(ob)
    return ob


def aim(ob, target):
    d = Vector(target) - ob.location
    ob.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()


key = area('Key', (-0.25, -0.35, 0.45), (0, 0, 0), 0.55, 7, shape='RECTANGLE', size_y=0.35)
aim(key, (0, 0.03, 0))
rim_l = area('RimL', (-0.55, 0.25, 0.12), (0, 0, 0), 0.06, 16, color=(0.75, 0.72, 1.0), shape='RECTANGLE', size_y=0.8)
aim(rim_l, (0, 0.05, 0))
rim_r = area('RimR', (0.5, 0.05, 0.2), (0, 0, 0), 0.06, 7, shape='RECTANGLE', size_y=0.8)
aim(rim_r, (0, 0.05, 0))
top = area('Top', (0.02, -0.12, 0.32), (0, 0, 0), 0.7, 5, shape='RECTANGLE', size_y=0.09)
aim(top, (0, 0.0, 0.0))
fill = area('Fill', (0.3, -0.5, -0.05), (0, 0, 0), 0.8, 0.8, color=(0.8, 1.0, 0.9))
aim(fill, (0, 0, 0))

cam_data = bpy.data.cameras.new('Cam')
cam_data.lens = 70
cam_data.dof.use_dof = True
cam_data.dof.aperture_fstop = 2.8
cam = bpy.data.objects.new('Cam', cam_data)
scene.collection.objects.link(cam)
cam.location = (-0.19, -0.33, 0.085)
aim(cam, (0.012, 0.03, 0.0))
cam_data.dof.focus_distance = (Vector((-LENS_CX, 0, 0)) - cam.location).length
scene.camera = cam

scene.render.engine = 'CYCLES'
prefs = bpy.context.preferences.addons['cycles'].preferences
prefs.compute_device_type = 'METAL'
prefs.get_devices()
for d in prefs.devices:
    d.use = d.type == 'METAL'
scene.cycles.device = 'GPU'
scene.cycles.samples = 48 if PREVIEW else 160
scene.cycles.use_denoising = True
scene.render.resolution_x = 1600
scene.render.resolution_y = 1000
scene.render.resolution_percentage = 50 if PREVIEW else 100
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
if not TURNTABLE:
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = 'PNG'
    scene.render.filepath = os.path.join(OUT, f'g2-threequarter-{FINISH}.png')
    bpy.ops.render.render(write_still=True)
    print('RENDERED', scene.render.filepath)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f'g2-{FINISH}.blend'))
else:
    import json

    from bpy_extras.object_utils import world_to_camera_view

    # The live text comes from the website, mapped into the lens; none is baked in.
    bpy.data.objects.remove(txt, do_unlink=True)
    # Transparent background; the floor only catches the shadow, so the pair sits on the page's stage.
    floor.is_shadow_catcher = True
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = 'WEBP'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.render.image_settings.quality = 84
    scene.render.resolution_x = 1800
    scene.render.resolution_y = 900
    # A still for a page can be rendered larger; the zones are shares of the frame, so they hold.
    scene.render.resolution_percentage = int(100 * float(ARGS[4])) if len(ARGS) > 4 else 100
    scene.cycles.samples = 96

    # Square on, a touch above; the pair turns under fixed lights so highlights travel across it.
    cam.location = (0.0, -0.47, 0.07)
    aim(cam, (0.0, 0.012, -0.004))
    cam_data.lens = 70
    cam_data.dof.aperture_fstop = 4.0
    cam_data.dof.focus_distance = (Vector((0, 0, 0)) - cam.location).length

    # The display zone in each lens (2:1, upper middle), in the glasses' own space.
    ZW, ZH = 34 * MM, 17 * MM
    zones = {}
    for name, side in (('left', -1), ('right', 1)):
        cx = side * LENS_CX
        zc = Vector((cx, -0.4 * MM, 2.5 * MM))
        zones[name] = [
            zc + Vector((-ZW / 2, 0, ZH / 2)),
            zc + Vector((ZW / 2, 0, ZH / 2)),
            zc + Vector((ZW / 2, 0, -ZH / 2)),
            zc + Vector((-ZW / 2, 0, -ZH / 2)),
        ]

    frames = int(ARGS[3]) if len(ARGS) > 3 else 41
    yaw_max = math.radians(32)
    folder = os.path.join(OUT, f'turntable-{FINISH}')
    os.makedirs(folder, exist_ok=True)
    data = {'width': 1800, 'height': 900, 'frames': frames, 'yaw': [], 'zones': {'left': [], 'right': []}}
    for i in range(frames):
        yaw = -yaw_max + 2 * yaw_max * i / (frames - 1)
        root.rotation_euler = (0, 0, yaw)
        bpy.context.view_layer.update()
        data['yaw'].append(round(math.degrees(yaw), 3))
        for name, corners in zones.items():
            quad = []
            for c in corners:
                v = world_to_camera_view(scene, cam, root.matrix_world @ c)
                quad.append([round(v.x, 5), round(1 - v.y, 5)])
            data['zones'][name].append(quad)
        if len(ARGS) > 5 and i != int(ARGS[5]):
            continue
        scene.render.filepath = os.path.join(folder, f'{i:02d}.webp')
        bpy.ops.render.render(write_still=True)
        print('FRAME', i, flush=True)
    with open(os.path.join(folder, 'frames.json'), 'w') as f:
        json.dump(data, f)
    print('TURNTABLE', folder)
