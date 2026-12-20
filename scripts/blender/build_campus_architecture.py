"""
CampusPulse — Blender 5.3.1 Master Architectural Reconstruction Script
Builds a coherent, real-world-scaled civic-university campus AND a completely
separate, non-overlapping outdoor parking lot + campus access avenue.

Coordinate convention:
  Three.js (x, y_up, z) <-> Blender (x, -z, y_up)
  glTF exporter converts Blender Z-up back to Three.js Y-up seamlessly.

CRITICAL PARKING FIX:
  - Main Academic Plinth:     x in [-15.5, +12.5], z in [-13.0, +9.0], top y = +0.44m
  - Landscaped Green Buffer:  x in [+12.5, +17.5], z in [-10.0, +15.0], y = +0.00m (5.0m clear gap!)
  - Dedicated Outdoor Parking: x in [+17.5, +35.5], z in [-5.0, +15.0], top y = +0.03m
  - Campus Access Avenue:     x in [-28.0, +46.0], z in [+15.0, +21.5], top y = +0.02m
  ZERO intersection or overlap with the school building or plinth!

Run headless:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --factory-startup --python scripts/blender/build_campus_architecture.py
"""
import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_GLB = os.path.join(ROOT_DIR, "public", "models", "campus-hero-details.glb")
OUT_BLEND = os.path.join(ROOT_DIR, "scripts", "blender", "campuspulse_campus.blend")
RENDER_DIR = os.path.join(ROOT_DIR, "scripts", "blender", "qa_renders")
os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
os.makedirs(RENDER_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0


def t3(x, y_up, z):
    """Convert Three.js (x, y_up, z) -> Blender (x, -z, y_up)."""
    return Vector((x, -z, y_up))


def make_mat(name, color, roughness=0.5, metallic=0.0, alpha=1.0, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*color, 1.0)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
        if alpha < 1.0 and "Alpha" in bsdf.inputs:
            bsdf.inputs["Alpha"].default_value = alpha
        if emission is not None and "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
            bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def box_uv(mesh, scale=0.25):
    """Simple crisp world-meter cubic UV projection so Three.js PBR maps tile cleanly with zero stretching."""
    bm = bmesh.new()
    bm.from_mesh(mesh)
    uv_layer = bm.loops.layers.uv.verify()
    for f in bm.faces:
        n = f.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                u, v = co.x * scale, co.y * scale
            elif ax >= ay:
                u, v = co.y * scale, co.z * scale
            else:
                u, v = co.x * scale, co.z * scale
            loop[uv_layer].uv = (u, v)
    bm.to_mesh(mesh)
    bm.free()


def finish_mesh(bm, name, mat, loc=(0, 0, 0), rot=(0, 0, 0), smooth=False, uv_scale=0.28):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if smooth:
        for p in mesh.polygons:
            p.use_smooth = True
    if uv_scale is not None:
        box_uv(mesh, uv_scale)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = loc
    obj.rotation_euler = rot
    if mat:
        obj.data.materials.append(mat)
    return obj


def add_box(bm, t3_center, t3_size, bevel=0.015, segments=2):
    """Add a beveled box using Three.js center & size (w=x, h=y_up, d=z)."""
    cx, cy, cz = t3_center
    w, h, d = t3_size
    b_center = t3(cx, cy, cz)
    m = Matrix.Translation(b_center) @ Matrix.Diagonal((w, d, h, 1.0))
    ret = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
    verts = ret["verts"]
    if bevel > 0.0:
        edges = [e for e in bm.edges if e.verts[0] in verts and e.verts[1] in verts]
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=segments, affect="EDGES", clamp_overlap=True)
    return verts


def add_cyl(bm, t3_base, r_bot, r_top, height, segs=16):
    """Vertical cylinder rising from t3_base (x, y_up, z)."""
    cx, cy, cz = t3_base
    m = Matrix.Translation(t3(cx, cy + height * 0.5, cz))
    bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=segs,
        radius1=r_bot, radius2=r_top, depth=height, matrix=m
    )


def build_fluted_column(bm, t3_x, t3_y_base, t3_z, height=3.35, r_base=0.19, r_top=0.155, flutes=16):
    segs = flutes * 2
    profile = [
        (0.00, r_base * 1.55, 0.0),
        (0.10, r_base * 1.55, 0.0),
        (0.14, r_base * 1.32, 0.0),
        (0.20, r_base * 1.18, 0.0),
        (0.28, r_base * 1.02, 0.010),
        (height * 0.36, (r_base * 0.64 + r_top * 0.36) * 1.025, 0.013),
        (height * 0.72, (r_base * 0.28 + r_top * 0.72) * 1.01, 0.011),
        (height - 0.28, r_top, 0.008),
        (height - 0.20, r_top * 1.16, 0.0),
        (height - 0.13, r_top * 1.28, 0.0),
        (height - 0.06, r_top * 1.48, 0.0),
        (height, r_top * 1.48, 0.0),
    ]
    base_b = t3(t3_x, t3_y_base, t3_z)
    rings = []
    for dz, r, fd in profile:
        ring = []
        for i in range(segs):
            ang = (i / segs) * math.tau
            rr = r - (fd if i % 2 == 1 else 0.0)
            ring.append(bm.verts.new((base_b.x + math.cos(ang) * rr, base_b.y + math.sin(ang) * rr, base_b.z + dz)))
        rings.append(ring)
    for r0, r1 in zip(rings[:-1], rings[1:]):
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])


def build_architectural_car(name, t3_x, t3_z, yaw_deg, body_mat, glass_mat, tire_mat, rim_mat, lamp_mat, tail_mat):
    """Minimalist sculpted architectural studio sedan for real-world parking scale cues."""
    parent = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(parent)
    parent.location = t3(t3_x, 0.03, t3_z)
    parent.rotation_euler = (0, 0, math.radians(yaw_deg))

    bm_b = bmesh.new()
    # Lower body shell (4.55m x 1.84m)
    add_box(bm_b, (0, 0.56, 0), (1.84, 0.62, 4.55), bevel=0.11, segments=3)
    # Tapered cabin greenhouse (taper before beveling so verts stay valid)
    cab_verts = add_box(bm_b, (0, 1.12, -0.18), (1.56, 0.54, 2.38), bevel=0.0)
    for v in cab_verts:
        if v.is_valid and v.co.z > 1.15:
            v.co.x *= 0.88
            v.co.y *= 0.86
    cab_edges = [e for e in bm_b.edges if e.verts[0] in cab_verts and e.verts[1] in cab_verts]
    bmesh.ops.bevel(bm_b, geom=cab_edges, offset=0.11, segments=3, affect="EDGES", clamp_overlap=True)
    # Side mirrors
    for sx in (-0.98, 0.98):
        add_box(bm_b, (sx, 0.94, 0.55), (0.18, 0.11, 0.14), bevel=0.025, segments=2)
    b_obj = finish_mesh(bm_b, f"{name}_Body", body_mat, smooth=True, uv_scale=0.5)
    b_obj.parent = parent

    bm_g = bmesh.new()
    add_box(bm_g, (0, 1.13, -0.16), (1.58, 0.42, 2.02), bevel=0.06, segments=2)
    g_obj = finish_mesh(bm_g, f"{name}_Glass", glass_mat, smooth=True, uv_scale=0.5)
    g_obj.parent = parent

    bm_t = bmesh.new()
    bm_r = bmesh.new()
    for sx in (-0.86, 0.86):
        for sz in (-1.38, 1.38):
            rot = Matrix.Rotation(math.pi / 2, 4, "Y")
            m = Matrix.Translation(t3(sx, 0.34, sz)) @ rot
            bmesh.ops.create_cone(bm_t, cap_ends=True, cap_tris=False, segments=20, radius1=0.34, radius2=0.34, depth=0.22, matrix=m)
            bmesh.ops.create_cone(bm_r, cap_ends=True, cap_tris=False, segments=14, radius1=0.21, radius2=0.21, depth=0.24, matrix=m)
    t_obj = finish_mesh(bm_t, f"{name}_Tires", tire_mat, smooth=True, uv_scale=1.0)
    t_obj.parent = parent
    r_obj = finish_mesh(bm_r, f"{name}_Rims", rim_mat, smooth=True, uv_scale=1.0)
    r_obj.parent = parent

    bm_l = bmesh.new()
    for sx in (-0.64, 0.64):
        add_box(bm_l, (sx, 0.66, 2.27), (0.34, 0.11, 0.05), bevel=0.015, segments=1)
    l_obj = finish_mesh(bm_l, f"{name}_Headlamps", lamp_mat, smooth=False, uv_scale=1.0)
    l_obj.parent = parent

    bm_tl = bmesh.new()
    add_box(bm_tl, (0, 0.72, -2.27), (1.42, 0.08, 0.04), bevel=0.01, segments=1)
    tl_obj = finish_mesh(bm_tl, f"{name}_Taillamp", tail_mat, smooth=False, uv_scale=1.0)
    tl_obj.parent = parent


def build_architectural_tree(name, t3_x, t3_y, t3_z, scale, bark_mat, leaf_dark_mat, leaf_light_mat, seed=0):
    """Multi-branch realistic architectural tree with flared root trunk, secondary limbs & irregular organic leaf canopy."""
    bm_b = bmesh.new()

    def limb(p0, p1, r0, r1, segs=8):
        vec = p1 - p0
        L = vec.length
        if L < 0.02:
            return
        quat = Vector((0, 0, 1)).rotation_difference(vec.normalized())
        m = Matrix.Translation((p0 + p1) * 0.5) @ quat.to_matrix().to_4x4()
        bmesh.ops.create_cone(bm_b, cap_ends=True, cap_tris=False, segments=segs, radius1=r0, radius2=r1, depth=L, matrix=m)

    limb(Vector((0, 0, 0.0)), Vector((0.04, -0.02, 0.65)), 0.25, 0.16, 10)
    limb(Vector((0.04, -0.02, 0.58)), Vector((-0.05, 0.06, 1.85)), 0.165, 0.115, 9)
    branches = [
        (Vector((-0.04, 0.04, 1.6)), Vector((0.95, 0.48, 2.75)), 0.095, 0.04),
        (Vector((-0.04, 0.04, 1.65)), Vector((-0.88, 0.56, 2.88)), 0.090, 0.036),
        (Vector((-0.04, 0.05, 1.72)), Vector((0.22, -0.92, 2.82)), 0.085, 0.034),
        (Vector((-0.04, 0.05, 1.75)), Vector((-0.38, -0.68, 3.25)), 0.080, 0.032),
        (Vector((0.46, 0.25, 2.22)), Vector((0.76, -0.14, 3.35)), 0.052, 0.022),
        (Vector((-0.44, 0.30, 2.30)), Vector((-0.78, -0.20, 3.45)), 0.050, 0.022),
        (Vector((0.12, -0.52, 2.34)), Vector((0.52, -0.78, 3.28)), 0.046, 0.020),
    ]
    for p0, p1, r0, r1 in branches:
        limb(p0, p1, r0, r1, 7)

    b_obj = finish_mesh(bm_b, f"{name}_Bark", bark_mat, smooth=True, uv_scale=0.6)
    b_obj.location = t3(t3_x, t3_y, t3_z)
    b_obj.rotation_euler = (0, 0, seed * 1.15)
    b_obj.scale = (scale, scale, scale)

    # Organic irregular multi-subcluster foliage (flat layered Mediterranean/olive crown, NOT spherical eggs!)
    bm_d = bmesh.new()
    bm_l = bmesh.new()
    dark_clusters = [
        (0.0, 0.0, 3.05, 1.05, 0.92, 0.42),
        (0.92, 0.46, 2.75, 0.78, 0.68, 0.36),
        (-0.84, 0.52, 2.86, 0.76, 0.66, 0.35),
        (0.24, -0.84, 2.80, 0.72, 0.66, 0.34),
        (-0.46, -0.60, 3.16, 0.64, 0.58, 0.32),
        (0.62, -0.28, 3.02, 0.58, 0.52, 0.28),
        (-0.56, 0.14, 3.22, 0.56, 0.52, 0.28),
    ]
    light_clusters = [
        (0.28, 0.18, 3.48, 0.78, 0.70, 0.32),
        (-0.36, -0.24, 3.42, 0.70, 0.62, 0.30),
        (0.82, 0.18, 3.12, 0.54, 0.48, 0.26),
        (-0.76, -0.18, 3.38, 0.52, 0.48, 0.25),
        (0.08, -0.70, 3.22, 0.54, 0.50, 0.24),
        (0.45, -0.58, 3.40, 0.46, 0.42, 0.22),
    ]

    def add_leaf_tuft(bm, cx, cy, cz, sx, sy, sz, idx):
        m = Matrix.Translation((cx, cy, cz)) @ Matrix.Rotation(idx * 0.65 + seed, 4, "Z") @ Matrix.Diagonal((sx, sy, sz, 1.0))
        ret = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0, matrix=m)
        for v in ret["verts"]:
            # Subtle organic ripple breaking up smoothness
            n = math.sin(v.co.x * 5.2 + idx) * math.cos(v.co.y * 4.7 - idx) * 0.09
            v.co.z += n
            v.co.x += n * 0.6
            v.co.y -= n * 0.5

    for idx, spec in enumerate(dark_clusters):
        add_leaf_tuft(bm_d, *spec, idx)
    for idx, spec in enumerate(light_clusters):
        add_leaf_tuft(bm_l, *spec, idx + 10)

    d_obj = finish_mesh(bm_d, f"{name}_LeafDark", leaf_dark_mat, smooth=True, uv_scale=0.5)
    d_obj.location = t3(t3_x, t3_y, t3_z)
    d_obj.rotation_euler = (0, 0, seed * 1.15)
    d_obj.scale = (scale, scale, scale)

    l_obj = finish_mesh(bm_l, f"{name}_LeafLight", leaf_light_mat, smooth=True, uv_scale=0.5)
    l_obj.location = t3(t3_x, t3_y, t3_z)
    l_obj.rotation_euler = (0, 0, seed * 1.15)
    l_obj.scale = (scale, scale, scale)


def build_lamp_pole(bm_metal, bm_bronze, bm_glow, t3_x, t3_y, t3_z, height=4.4, dual=False, rot_deg=0):
    rot = Matrix.Rotation(math.radians(rot_deg), 4, "Z")
    base = t3(t3_x, t3_y, t3_z)
    # Tapered pedestal & pole
    add_cyl(bm_metal, (t3_x, t3_y, t3_z), 0.16, 0.12, 0.24, 12)
    add_cyl(bm_metal, (t3_x, t3_y + 0.24, t3_z), 0.072, 0.052, height - 0.24, 12)
    dirs = (-1, 1) if dual else (1,)
    for d in dirs:
        arm_offset = rot @ Vector((d * 0.42, 0, height - 0.06))
        m_arm = Matrix.Translation(base + arm_offset) @ rot @ Matrix.Diagonal((0.86, 0.18, 0.08, 1.0))
        bmesh.ops.create_cube(bm_metal, size=1.0, matrix=m_arm)
        m_cap = Matrix.Translation(base + arm_offset + Vector((0, 0, 0.05))) @ rot @ Matrix.Diagonal((0.88, 0.20, 0.025, 1.0))
        bmesh.ops.create_cube(bm_bronze, size=1.0, matrix=m_cap)
        lens_offset = rot @ Vector((d * 0.56, 0, height - 0.105))
        m_lens = Matrix.Translation(base + lens_offset) @ rot @ Matrix.Diagonal((0.52, 0.13, 0.025, 1.0))
        bmesh.ops.create_cube(bm_glow, size=1.0, matrix=m_lens)


def main():
    clear_scene()

    # Exact material names matched to Three.js 1024px PBR texture sets!
    mat_travertine = make_mat("CP_Travertine", (0.86, 0.82, 0.74), roughness=0.82, metallic=0.02)
    mat_concrete = make_mat("CP_Concrete", (0.72, 0.71, 0.68), roughness=0.88, metallic=0.03)
    mat_paver = make_mat("CP_Paver", (0.78, 0.75, 0.69), roughness=0.80, metallic=0.03)
    mat_terrazzo = make_mat("CP_Terrazzo", (0.84, 0.82, 0.78), roughness=0.22, metallic=0.08)
    mat_timber = make_mat("CP_Timber", (0.45, 0.29, 0.16), roughness=0.62, metallic=0.03)
    mat_asphalt = make_mat("CP_Asphalt", (0.16, 0.17, 0.18), roughness=0.90, metallic=0.02)
    mat_paint_white = make_mat("CP_RoadPaint", (0.91, 0.89, 0.84), roughness=0.72, metallic=0.0)
    mat_paint_ada = make_mat("CP_AdaBlue", (0.14, 0.42, 0.72), roughness=0.68, metallic=0.0)
    mat_grass = make_mat("CP_Grass", (0.20, 0.31, 0.19), roughness=0.94, metallic=0.0)
    mat_hedge = make_mat("CP_Hedge", (0.15, 0.28, 0.18), roughness=0.88, metallic=0.0)
    mat_bronze = make_mat("CP_Bronze", (0.60, 0.43, 0.22), roughness=0.28, metallic=0.86)
    mat_dark_metal = make_mat("CP_DarkMetal", (0.07, 0.14, 0.14), roughness=0.34, metallic=0.72)
    mat_glass = make_mat("CP_Glass", (0.13, 0.28, 0.32), roughness=0.07, metallic=0.14, alpha=0.36)
    mat_soil = make_mat("CP_Soil", (0.15, 0.11, 0.08), roughness=0.96, metallic=0.0)
    mat_bark = make_mat("CP_Bark", (0.27, 0.19, 0.13), roughness=0.92, metallic=0.0)
    mat_leaf_dark = make_mat("CP_LeafDark", (0.13, 0.26, 0.18), roughness=0.82, metallic=0.0)
    mat_leaf_light = make_mat("CP_LeafLight", (0.24, 0.38, 0.24), roughness=0.78, metallic=0.0)
    mat_glow = make_mat("CP_WarmGlow", (1.0, 0.89, 0.68), roughness=0.18, emission=(1.0, 0.79, 0.46), emission_strength=2.2)
    mat_roof = make_mat("CP_RoofGravel", (0.48, 0.47, 0.44), roughness=0.95, metallic=0.0)
    mat_car_1 = make_mat("CP_CarCharcoal", (0.12, 0.14, 0.16), roughness=0.28, metallic=0.65)
    mat_car_2 = make_mat("CP_CarSilver", (0.70, 0.69, 0.66), roughness=0.24, metallic=0.75)
    mat_car_3 = make_mat("CP_CarEvergreen", (0.10, 0.24, 0.22), roughness=0.26, metallic=0.60)
    mat_tire = make_mat("CP_Tire", (0.06, 0.06, 0.06), roughness=0.88, metallic=0.0)
    mat_rim = make_mat("CP_Rim", (0.72, 0.74, 0.76), roughness=0.26, metallic=0.88)
    mat_taillamp = make_mat("CP_TailLamp", (0.78, 0.14, 0.14), roughness=0.22, emission=(0.9, 0.18, 0.16), emission_strength=1.2)

    bm_trav = bmesh.new()
    bm_conc = bmesh.new()
    bm_paver = bmesh.new()
    bm_terrazzo = bmesh.new()
    bm_timber = bmesh.new()
    bm_bronze = bmesh.new()
    bm_metal = bmesh.new()
    bm_glass = bmesh.new()
    bm_asphalt = bmesh.new()
    bm_paint = bmesh.new()
    bm_ada = bmesh.new()
    bm_grass = bmesh.new()
    bm_hedge = bmesh.new()
    bm_soil = bmesh.new()
    bm_glow = bmesh.new()
    bm_roof = bmesh.new()

    # =========================================================================
    # 1. SITE GROUND, CAMPUS AVENUE & COMPLETELY SEPARATE PARKING LOT
    #    Plinth east edge: x = +12.5
    #    Green buffer:     x in [+12.5, +17.5] (5.0 m clear gap!)
    #    Parking lot:      x in [+17.5, +35.5], z in [-5.0, +15.0], top y = +0.03
    # =========================================================================
    # Lawn surround pad (clean flat campus estate floor at y=0.0)
    add_box(bm_grass, (8.0, -0.10, 4.0), (88.0, 0.20, 62.0), bevel=0.0)

    # Main Campus East-West Access Avenue (z in [15.0, 21.5], top y=0.02)
    add_box(bm_asphalt, (9.0, -0.08, 18.25), (78.0, 0.20, 6.5), bevel=0.0)
    # Granite avenue curbs (north curb broken cleanly at parking driveway apron x in [23.5, 29.5]!)
    add_box(bm_conc, (-2.25, 0.06, 14.88), (51.5, 0.16, 0.28), bevel=0.02, segments=2)  # West to parking entry
    add_box(bm_conc, (38.75, 0.06, 14.88), (18.5, 0.16, 0.28), bevel=0.02, segments=2)  # East of parking entry
    add_box(bm_conc, (9.0, 0.06, 21.62), (78.0, 0.16, 0.28), bevel=0.02, segments=2)    # South curb
    # Dashed centerline on avenue + edge lines
    for i in range(14):
        add_box(bm_paint, (-26.0 + i * 5.2, 0.026, 18.25), (2.6, 0.012, 0.12), bevel=0.0)
    add_box(bm_paint, (9.0, 0.026, 15.25), (76.0, 0.012, 0.10), bevel=0.0)
    add_box(bm_paint, (9.0, 0.026, 21.25), (76.0, 0.012, 0.10), bevel=0.0)
    # Zebra pedestrian crosswalk aligned to school entrance (-1.2)
    for k in range(7):
        add_box(bm_paint, (-3.6 + k * 0.80, 0.028, 18.25), (0.42, 0.012, 4.6), bevel=0.0)

    # DEDICATED OUTDOOR PARKING LOT (x: [17.5, 35.5], z: [-5.0, +15.0], top y = +0.03)
    add_box(bm_asphalt, (26.5, -0.07, 5.0), (18.0, 0.20, 20.0), bevel=0.0)
    # Entry/Exit Driveway Apron linking Parking aisle (x: [23.5, 29.5]) smoothly into Avenue (z: 15.0)
    add_box(bm_asphalt, (26.5, -0.07, 15.0), (6.0, 0.20, 2.2), bevel=0.0)
    # Chamfered granite perimeter curbs around Parking Lot
    add_box(bm_conc, (26.5, 0.08, -5.12), (18.4, 0.18, 0.26), bevel=0.025, segments=2)   # North
    add_box(bm_conc, (17.38, 0.08, 1.3), (0.26, 0.18, 12.8), bevel=0.025, segments=2)    # West north segment (stops for pedestrian gate!)
    add_box(bm_conc, (17.38, 0.08, 12.9), (0.26, 0.18, 4.4), bevel=0.025, segments=2)    # West south segment
    add_box(bm_conc, (35.62, 0.08, 5.0), (0.26, 0.18, 20.2), bevel=0.025, segments=2)    # East
    add_box(bm_conc, (20.4, 0.08, 15.0), (6.0, 0.18, 0.26), bevel=0.025, segments=2)     # South-west lip
    add_box(bm_conc, (32.6, 0.08, 15.0), (6.0, 0.18, 0.26), bevel=0.025, segments=2)     # South-east lip

    # Landscaped bioswale divider island inside parking lot north end
    add_box(bm_conc, (26.5, 0.10, -3.5), (5.2, 0.16, 1.9), bevel=0.03, segments=2)
    add_box(bm_soil, (26.5, 0.15, -3.5), (4.8, 0.10, 1.5), bevel=0.0)
    add_box(bm_hedge, (25.2, 0.44, -3.5), (1.3, 0.56, 0.9), bevel=0.14, segments=2)
    add_box(bm_hedge, (27.8, 0.44, -3.5), (1.3, 0.56, 0.9), bevel=0.14, segments=2)

    # Parking Stall Markings: West row (x in [18.1, 23.1], facing east) + East row (x in [29.9, 34.9], facing west)
    # 5 standard stalls each side (width 2.75m along Z from z=-3.6 to z=10.15) + 1 wide ADA stall on west south!
    for side_idx, (x_start, x_end, stop_x) in enumerate([(18.1, 23.1, 18.75), (29.9, 34.9, 34.25)]):
        for i in range(6):
            lz = -3.6 + i * 2.85
            add_box(bm_paint, ((x_start + x_end) * 0.5, 0.038, lz), (5.0, 0.012, 0.11), bevel=0.0)
            if i < 5:
                # Concrete wheel stop centered in bay
                add_box(bm_conc, (stop_x, 0.09, lz + 1.425), (0.18, 0.13, 1.75), bevel=0.03, segments=2)
        # Back boundary line
        bx = x_start if side_idx == 0 else x_end
        add_box(bm_paint, (bx, 0.038, 3.525), (0.11, 0.012, 14.35), bevel=0.0)

    # Accessible ADA bay striped accent (West row front bay: z in [10.65, 13.7])
    add_box(bm_ada, (20.6, 0.038, 12.15), (4.6, 0.010, 2.7), bevel=0.0)
    add_box(bm_paint, (20.6, 0.045, 12.15), (1.05, 0.010, 1.05), bevel=0.0)
    add_box(bm_ada, (20.6, 0.049, 12.15), (0.75, 0.010, 0.75), bevel=0.0)
    add_box(bm_conc, (18.75, 0.09, 12.15), (0.18, 0.13, 1.75), bevel=0.03, segments=2)

    # Entry/Exit Driveway REAL triangular pointed directional arrows on Parking Aisle (x=25.1 in, x=27.9 out)
    for ax, dir_sign in [(25.1, -1.0), (27.9, 1.0)]:
        add_box(bm_paint, (ax, 0.038, 12.1), (0.18, 0.012, 1.55), bevel=0.0)
        # Crisp extruded triangular arrowhead
        tip = t3(ax, 0.038, 12.1 + dir_sign * 1.45)
        bl = t3(ax - 0.44, 0.038, 12.1 + dir_sign * 0.72)
        br = t3(ax + 0.44, 0.038, 12.1 + dir_sign * 0.72)
        v1 = bm_paint.verts.new(bl)
        v2 = bm_paint.verts.new(br)
        v3 = bm_paint.verts.new(tip)
        v4 = bm_paint.verts.new(bl + Vector((0, 0, 0.012)))
        v5 = bm_paint.verts.new(br + Vector((0, 0, 0.012)))
        v6 = bm_paint.verts.new(tip + Vector((0, 0, 0.012)))
        bm_paint.faces.new((v4, v5, v6))
        bm_paint.faces.new((v3, v2, v1))
        bm_paint.faces.new((v1, v2, v5, v4))
        bm_paint.faces.new((v2, v3, v6, v5))
        bm_paint.faces.new((v3, v1, v4, v6))
    # Crosswalk stop line across Parking exit connecting to campus sidewalk
    add_box(bm_paint, (26.5, 0.038, 14.0), (5.4, 0.012, 0.16), bevel=0.0)

    # Continuous 2.2m Raised Paved Pedestrian Sidewalk along Avenue North edge
    # Links Parking Pedestrian Exit (x=17.5, z=9.2) straight across the 5.0m green buffer to Main Entrance Steps!
    add_box(bm_paver, (15.0, 0.06, 9.2), (5.2, 0.12, 2.6), bevel=0.02, segments=2)   # Connector from parking -> plinth
    add_box(bm_paver, (2.0, 0.06, 13.4), (36.0, 0.12, 2.8), bevel=0.02, segments=2)   # Front boulevard sidewalk
    add_box(bm_paver, (16.4, 0.06, 11.4), (2.2, 0.12, 5.2), bevel=0.02, segments=2)   # Link along green buffer edge
    # Parking Pedestrian Entry bollards
    for bz in (7.8, 10.6):
        add_cyl(bm_metal, (17.35, 0.03, bz), 0.09, 0.08, 0.85, 12)
        add_cyl(bm_glow, (17.35, 0.82, bz), 0.075, 0.075, 0.09, 12)

    # Parking Court & Boulevard Architectural LED Lamp Standards
    # STRICTLY ON PERIMETER CURBS — driving aisle [23.2..29.8] is 100% unobstructed!
    build_lamp_pole(bm_metal, bm_bronze, bm_glow, 17.65, 0.08, 3.5, height=4.8, dual=False, rot_deg=0)
    build_lamp_pole(bm_metal, bm_bronze, bm_glow, 17.65, 0.08, -2.5, height=4.8, dual=False, rot_deg=0)
    build_lamp_pole(bm_metal, bm_bronze, bm_glow, 35.35, 0.08, 2.2, height=4.8, dual=False, rot_deg=180)
    build_lamp_pole(bm_metal, bm_bronze, bm_glow, 35.35, 0.08, 9.2, height=4.8, dual=False, rot_deg=180)
    build_lamp_pole(bm_metal, bm_bronze, bm_glow, -10.5, 0.08, 12.2, height=4.4, dual=False, rot_deg=90)
    build_lamp_pole(bm_metal, bm_bronze, bm_glow, 7.2, 0.08, 12.2, height=4.4, dual=False, rot_deg=90)

    # Sculpted parked cars for crisp 1:1 human architectural scale
    build_architectural_car("Parked_Car_1", 20.6, -2.18, 90, mat_car_1, mat_glass, mat_tire, mat_rim, mat_glow, mat_taillamp)
    build_architectural_car("Parked_Car_2", 32.4, 3.52, -90, mat_car_2, mat_glass, mat_tire, mat_rim, mat_glow, mat_taillamp)
    build_architectural_car("Parked_Car_3", 20.6, 6.38, 90, mat_car_3, mat_glass, mat_tire, mat_rim, mat_glow, mat_taillamp)

    # =========================================================================
    # 2. MAIN CAMPUS QUADRANGLE PLINTH & GRAND ENTRANCE STAIRS
    #    x in [-15.5, +12.5], z in [-13.0, +9.0], top paver surface y = +0.44m
    # =========================================================================
    add_box(bm_conc, (-1.5, 0.16, -2.0), (28.0, 0.36, 22.0), bevel=0.05, segments=2)
    add_box(bm_paver, (-1.5, 0.39, -2.0), (26.8, 0.10, 20.8), bevel=0.03, segments=2)

    # Grand Stepped Entrance Causeway (3 wide travertine steps descending y=0.44 -> 0.0)
    add_box(bm_trav, (-1.2, 0.35, 9.5), (6.8, 0.18, 1.5), bevel=0.025, segments=2)
    add_box(bm_trav, (-1.2, 0.22, 10.6), (7.2, 0.18, 1.5), bevel=0.025, segments=2)
    add_box(bm_trav, (-1.2, 0.09, 11.7), (7.6, 0.18, 1.5), bevel=0.025, segments=2)
    # Recessed dark shadow risers between steps
    for rz, ry in [(10.18, 0.25), (11.28, 0.12)]:
        add_box(bm_metal, (-1.2, ry, rz), (6.9, 0.08, 0.14), bevel=0.0)

    # Bronze Arrival Stair Handrails (left, center, right)
    for rx in (-4.4, -1.2, 2.0):
        for pz, py in [(9.0, 0.44), (10.5, 0.30), (12.0, 0.12)]:
            add_cyl(bm_bronze, (rx, py, pz), 0.026, 0.026, 0.92, 10)
            add_box(bm_bronze, (rx, py + 0.02, pz), (0.11, 0.04, 0.11), bevel=0.008)
        # Angled top rail bar
        a = t3(rx, 1.36, 9.0)
        b = t3(rx, 1.04, 12.0)
        vec = b - a
        quat = Vector((1, 0, 0)).rotation_difference(vec.normalized())
        m = Matrix.Translation((a + b) * 0.5) @ quat.to_matrix().to_4x4() @ Matrix.Diagonal((vec.length + 0.08, 0.055, 0.04, 1.0))
        bmesh.ops.create_cube(bm_bronze, size=1.0, matrix=m)

    # Accessible Sloped Ramp descending West side of stairs (-4.9 -> -9.6)
    add_box(bm_trav, (-7.4, 0.24, 9.6), (5.6, 0.20, 1.8), bevel=0.025, segments=2)
    add_box(bm_conc, (-7.4, 0.40, 10.48), (5.6, 0.14, 0.16), bevel=0.02)

    # Civic Entrance Monument Sign Monolith (west of stairs)
    add_box(bm_trav, (-7.4, 0.56, 11.9), (2.7, 0.22, 0.68), bevel=0.025)
    add_box(bm_trav, (-7.4, 1.38, 11.9), (2.35, 1.48, 0.34), bevel=0.025)
    add_box(bm_bronze, (-7.4, 2.13, 11.9), (2.40, 0.06, 0.38), bevel=0.01)
    add_box(bm_metal, (-7.4, 1.48, 12.09), (1.88, 0.80, 0.04), bevel=0.008)

    # Reflecting Pool Basin (East of Portico, completely dry-edged on plinth!)
    add_box(bm_metal, (5.2, 0.56, 4.4), (5.6, 0.24, 4.0), bevel=0.04, segments=2)
    add_box(bm_trav, (5.2, 0.69, 4.4), (5.9, 0.08, 4.3), bevel=0.025, segments=2)  # Coping lip

    # Low North Cloister Privacy Wall enclosing the rear courtyard
    add_box(bm_conc, (-1.5, 1.15, -11.6), (25.2, 1.42, 0.48), bevel=0.02)
    add_box(bm_trav, (-1.5, 1.90, -11.6), (25.4, 0.12, 0.62), bevel=0.025)

    # =========================================================================
    # 3. MAIN 2-STORY ACADEMIC PAVILION (Real Architectural Proportions!)
    #    x in [-8.4, +4.6] (13m), z in [-6.8, +0.4] (7.2m), height 0.44 -> 7.65
    # =========================================================================
    # Terrazzo atrium floor
    add_box(bm_terrazzo, (-1.9, 0.45, -3.2), (12.8, 0.04, 6.9), bevel=0.0)
    # Structural Roman travertine shear walls + recessed concrete plinth base
    add_box(bm_trav, (-1.9, 2.16, -6.55), (13.0, 3.44, 0.78), bevel=0.025)
    add_box(bm_conc, (-1.9, 0.58, -6.55), (13.2, 0.30, 0.86), bevel=0.02)
    add_box(bm_trav, (-8.15, 2.16, -3.2), (0.78, 3.44, 7.2), bevel=0.025)
    add_box(bm_trav, (4.35, 2.16, -4.1), (0.78, 3.44, 5.4), bevel=0.025)

    # Ground-floor Curtain Wall Glass Bays (central doorway open x in [-3.1, +0.7]!)
    add_box(bm_glass, (-5.4, 2.08, 0.25), (4.6, 3.16, 0.08), bevel=0.0)
    add_box(bm_glass, (2.45, 2.08, 0.25), (3.5, 3.16, 0.08), bevel=0.0)
    add_box(bm_glass, (-1.2, 3.36, 0.25), (3.8, 0.62, 0.08), bevel=0.0)
    # Deep bronze curtain wall mullions, transoms & sills
    for mx in (-7.65, -6.3, -4.9, -3.1, 0.7, 2.0, 3.2, 4.18):
        add_box(bm_bronze, (mx, 2.08, 0.25), (0.12, 3.22, 0.26), bevel=0.012)
    add_box(bm_bronze, (-1.2, 3.04, 0.25), (3.95, 0.16, 0.28), bevel=0.012)
    add_box(bm_bronze, (-1.9, 0.50, 0.28), (12.4, 0.12, 0.32), bevel=0.01)
    # Hinged open double entrance glass doors
    for side, hx, ang in [("L", -3.02, -72), ("R", 0.62, 72)]:
        sign = 1.0 if side == "L" else -1.0
        rot = Matrix.Rotation(math.radians(ang), 4, "Z")
        base_b = t3(hx, 0.46, 0.25)
        for lx, lz, lw, lh in [
            (sign * 0.045, 1.24, 0.09, 2.48),
            (sign * 1.12, 1.24, 0.09, 2.48),
            (sign * 0.58, 0.09, 1.16, 0.18),
            (sign * 0.58, 2.42, 1.16, 0.12),
        ]:
            m = Matrix.Translation(base_b + rot @ Vector((lx, 0, lz))) @ rot @ Matrix.Diagonal((lw, 0.065, lh, 1.0))
            bmesh.ops.create_cube(bm_bronze, size=1.0, matrix=m)
        mg = Matrix.Translation(base_b + rot @ Vector((sign * 0.58, 0, 1.26))) @ rot @ Matrix.Diagonal((0.98, 0.02, 2.20, 1.0))
        bmesh.ops.create_cube(bm_glass, size=1.0, matrix=mg)

    # Interior Atrium: acoustic oak slat wall, curved desk, floating stairs, kiosk
    for i in range(18):
        add_box(bm_timber, (-5.7 + i * 0.46, 2.02, -6.08), (0.12, 3.04, 0.20), bevel=0.012)
    # Curved reception desk w/ brass toe-kick & travertine top
    add_cyl(bm_bronze, (-1.6, 0.46, -3.1), 1.38, 1.38, 0.12, 28)
    add_cyl(bm_timber, (-1.6, 0.58, -3.1), 1.32, 1.28, 0.88, 28)
    add_cyl(bm_trav, (-1.6, 1.46, -3.1), 1.42, 1.42, 0.10, 28)
    # Cantilevered oak mezzanine staircase + glass balustrade
    for s in range(10):
        add_box(bm_timber, (-6.2, 0.68 + s * 0.29, -1.8 - s * 0.38), (1.48, 0.11, 0.36), bevel=0.015)
    add_box(bm_glass, (-5.42, 2.38, -3.5), (0.04, 1.02, 3.9), bevel=0.0)
    # Student Check-In Kiosk inside lobby
    add_box(bm_metal, (0.95, 1.06, -2.3), (0.44, 1.22, 0.38), bevel=0.02)
    add_box(bm_metal, (0.95, 1.72, -2.20), (0.58, 0.38, 0.06), bevel=0.015)

    # Entrance Cantilevered Portico Canopy + Wood Slat Soffit + Fluted Columns
    add_box(bm_metal, (-1.2, 3.80, 1.95), (6.2, 0.36, 3.8), bevel=0.035, segments=2)
    add_box(bm_bronze, (-1.2, 4.00, 1.95), (6.36, 0.10, 3.96), bevel=0.02, segments=2)
    add_box(bm_glow, (-1.2, 3.60, 3.15), (4.8, 0.04, 0.14), bevel=0.0)
    for i in range(11):
        add_box(bm_timber, (-3.9 + i * 0.54, 3.60, 1.85), (0.14, 0.06, 3.2), bevel=0.008)
    build_fluted_column(bm_bronze, -3.75, 0.44, 3.25, height=3.20, r_base=0.19, r_top=0.155, flutes=16)
    build_fluted_column(bm_bronze, 1.35, 0.44, 3.25, height=3.20, r_base=0.19, r_top=0.155, flutes=16)

    # Mid-level Cantilevered Slab & Underside Cove Strip
    add_box(bm_trav, (-1.9, 4.06, -3.2), (14.6, 0.48, 8.6), bevel=0.045, segments=2)
    add_box(bm_glow, (-1.9, 3.80, 0.88), (13.4, 0.04, 0.12), bevel=0.0)
    # 2nd-floor Glass Terrace Balustrades + Bronze Handrails
    for (x0, x1, zz) in [(-8.9, -6.2, 0.98), (1.8, 5.2, 0.98)]:
        mid_x = (x0 + x1) * 0.5
        length = abs(x1 - x0)
        add_box(bm_glass, (mid_x, 4.82, zz), (length, 1.02, 0.03), bevel=0.0)
        add_box(bm_bronze, (mid_x, 5.34, zz), (length + 0.08, 0.055, 0.075), bevel=0.01)
        for px in (x0, mid_x, x1):
            add_box(bm_bronze, (px, 4.82, zz), (0.048, 1.06, 0.048), bevel=0.006)

    # Upper Gallery Level (2nd floor)
    add_box(bm_glass, (-2.1, 5.62, -3.6), (11.2, 2.72, 5.4), bevel=0.0)
    add_box(bm_trav, (-2.1, 5.66, -6.4), (12.8, 2.82, 0.72), bevel=0.025)
    add_box(bm_trav, (-7.9, 5.66, -3.6), (2.4, 2.82, 6.2), bevel=0.025)
    add_box(bm_trav, (3.65, 5.66, -4.6), (1.8, 2.82, 4.2), bevel=0.025)
    # Vertical cedar brise-soleil louvers across upper facade
    for i in range(18):
        lx = -6.25 + i * 0.58
        add_box(bm_timber, (lx, 5.62, -0.68), (0.14, 2.66, 0.48), bevel=0.012)

    # Roof Parapet Cornice, Gravel Ballast Deck, Skylight Monitor & Mechanical Louver Screen
    add_box(bm_trav, (-1.9, 7.18, -3.3), (15.8, 0.54, 9.4), bevel=0.05, segments=2)
    add_box(bm_roof, (-1.9, 7.46, -3.3), (14.8, 0.06, 8.4), bevel=0.0)
    # Perimeter parapet coping wall
    for (cx, cz, cw, cd) in [
        (-1.9, -7.85, 15.8, 0.34), (-1.9, 1.25, 15.8, 0.34),
        (-9.65, -3.3, 0.34, 9.4), (5.85, -3.3, 0.34, 9.4),
    ]:
        add_box(bm_metal, (cx, 7.62, cz), (cw, 0.24, cd), bevel=0.02)
    # Central Skylight Lantern Monitor
    add_box(bm_metal, (-2.2, 7.92, -3.6), (6.0, 0.72, 3.2), bevel=0.03)
    add_box(bm_glass, (-2.2, 7.98, -3.6), (5.4, 0.48, 2.6), bevel=0.0)
    # Architectural rooftop mechanical louver screen
    add_box(bm_metal, (2.8, 7.82, -5.8), (3.4, 0.76, 2.2), bevel=0.025)
    for k in range(4):
        add_box(bm_bronze, (2.8, 7.56 + k * 0.18, -4.68), (3.2, 0.06, 0.14), bevel=0.008)

    # =========================================================================
    # 4. WEST COLONNADE WING (Articulated Windows, Vertical Fins & Arcade Piers)
    # =========================================================================
    add_box(bm_trav, (-10.2, 1.94, 1.8), (4.2, 3.00, 8.2), bevel=0.025)
    add_box(bm_conc, (-10.2, 3.60, 1.8), (5.0, 0.36, 8.9), bevel=0.035)
    add_box(bm_metal, (-10.2, 3.82, 1.8), (5.12, 0.10, 9.02), bevel=0.02)
    # South facade articulated window bay with bronze frame, sill & mullions (no blank white box!)
    add_box(bm_glass, (-10.2, 1.94, 5.93), (2.7, 2.05, 0.08), bevel=0.0)
    add_box(bm_bronze, (-10.2, 2.98, 5.98), (2.92, 0.10, 0.28), bevel=0.012)
    add_box(bm_trav, (-10.2, 0.90, 5.96), (2.92, 0.10, 0.24), bevel=0.012)
    for wx in (-11.55, -10.2, -8.85):
        add_box(bm_bronze, (wx, 1.94, 5.95), (0.11, 2.12, 0.18), bevel=0.01)
    # West facade vertical timber shading fins & recessed ribbon window
    add_box(bm_glass, (-12.33, 1.96, 1.8), (0.08, 1.95, 5.6), bevel=0.0)
    for i in range(7):
        add_box(bm_timber, (-12.42, 1.96, -0.6 + i * 0.80), (0.24, 2.15, 0.11), bevel=0.01)
    # Recessed glazed classroom wall inside colonnade
    add_box(bm_glass, (-8.05, 1.82, 1.8), (0.10, 2.48, 7.2), bevel=0.0)
    # Articulated arcade piers, bronze capitals & deep stone entablature
    for pz in (-2.0, 0.5, 3.0, 5.5):
        add_box(bm_trav, (-7.45, 1.86, pz), (0.48, 2.86, 0.88), bevel=0.025)
        add_box(bm_bronze, (-7.45, 2.75, pz), (0.56, 0.09, 0.96), bevel=0.01)
    add_box(bm_trav, (-7.45, 3.08, 1.75), (0.50, 0.52, 8.4), bevel=0.025)
    add_box(bm_bronze, (-7.45, 3.36, 1.75), (0.56, 0.08, 8.5), bevel=0.01)

    # Articulated West flank pilasters on Upper Pavilion (breaks up flat side wall!)
    for pz in (-5.8, -3.6, -1.4):
        add_box(bm_bronze, (-9.12, 5.66, pz), (0.12, 2.80, 0.18), bevel=0.01)
    add_box(bm_glass, (-9.11, 5.66, -3.6), (0.08, 1.75, 4.0), bevel=0.0)

    # =========================================================================
    # 5. EAST ACADEMIC ANNEX WING
    # =========================================================================
    add_box(bm_trav, (9.4, 2.08, -2.8), (3.6, 3.28, 6.8), bevel=0.025)
    add_box(bm_conc, (9.4, 3.86, -2.8), (4.3, 0.34, 7.4), bevel=0.035)
    add_box(bm_metal, (9.4, 4.07, -2.8), (4.42, 0.10, 7.52), bevel=0.02)
    add_box(bm_glass, (7.6, 1.98, -2.8), (0.10, 2.38, 5.2), bevel=0.0)
    add_box(bm_bronze, (7.30, 3.16, -2.8), (0.64, 0.08, 5.5), bevel=0.015)
    for gz in (-4.7, -3.5, -2.3, -1.1, 0.0):
        add_box(bm_bronze, (7.56, 1.98, gz), (0.16, 2.42, 0.12), bevel=0.01)
    # South window bay & bronze canopy on East Annex
    add_box(bm_glass, (9.4, 2.04, 0.62), (2.4, 2.15, 0.08), bevel=0.0)
    add_box(bm_bronze, (9.4, 3.12, 0.68), (2.56, 0.10, 0.28), bevel=0.012)
    add_box(bm_trav, (9.4, 0.96, 0.65), (2.56, 0.10, 0.22), bevel=0.012)
    for sx in (8.3, 9.4, 10.5):
        add_box(bm_bronze, (sx, 2.04, 0.64), (0.12, 2.22, 0.18), bevel=0.01)
    # East timber sun-shading fins
    for i in range(6):
        add_box(bm_timber, (11.28, 2.04, -4.8 + i * 0.80), (0.28, 2.32, 0.11), bevel=0.01)

    # =========================================================================
    # 6. CAMPANILE CLOCK & NETWORK BEACON TOWER (Tall Architectural Anchor)
    # =========================================================================
    tx, tz = 6.3, -2.8
    add_box(bm_metal, (tx, 0.86, tz), (3.4, 0.84, 3.4), bevel=0.04, segments=2)
    add_box(bm_trav, (tx, 4.68, tz), (2.35, 6.80, 2.35), bevel=0.03)
    for dx in (-1.16, 1.16):
        for dz in (-1.16, 1.16):
            add_box(bm_bronze, (tx + dx, 4.68, tz + dz), (0.15, 6.84, 0.15), bevel=0.012)
    # Recessed bronze clock bezel band
    add_box(bm_bronze, (tx, 7.92, tz), (2.56, 1.48, 2.56), bevel=0.03)
    add_box(bm_metal, (tx, 8.78, tz), (2.78, 0.26, 2.78), bevel=0.03)
    # Belfry columns
    for dx in (-1.04, 1.04):
        for dz in (-1.04, 1.04):
            add_box(bm_bronze, (tx + dx, 9.84, tz + dz), (0.18, 1.92, 0.18), bevel=0.015)
    add_box(bm_metal, (tx, 10.92, tz), (2.94, 0.28, 2.94), bevel=0.035)
    # Tapered standing-seam pyramidal spire
    m_spire = Matrix.Translation(t3(tx, 12.22, tz)) @ Matrix.Rotation(math.pi / 4, 4, "Z")
    bmesh.ops.create_cone(bm_bronze, cap_ends=True, cap_tris=False, segments=4, radius1=1.35, radius2=0.04, depth=2.36, matrix=m_spire)
    add_cyl(bm_bronze, (tx, 13.38, tz), 0.04, 0.015, 0.85, 8)
    # Machined astrolabe bronze rings inside belfry
    for rot_x, rot_y, maj_r in [(24, 12, 0.92), (-32, 52, 1.02)]:
        segs, tsegs, tr = 40, 8, 0.026
        rot = Matrix.Rotation(math.radians(rot_x), 4, "X") @ Matrix.Rotation(math.radians(rot_y), 4, "Y")
        base_b = t3(tx, 9.84, tz)
        rings = []
        for i in range(segs):
            a = (i / segs) * math.tau
            ca, sa = math.cos(a), math.sin(a)
            ring = []
            for j in range(tsegs):
                b = (j / tsegs) * math.tau
                local = Vector(((maj_r + math.cos(b) * tr) * ca, (maj_r + math.cos(b) * tr) * sa, math.sin(b) * tr))
                ring.append(bm_bronze.verts.new(base_b + rot @ local))
            rings.append(ring)
        for i in range(segs):
            ni = (i + 1) % segs
            for j in range(tsegs):
                nj = (j + 1) % tsegs
                bm_bronze.faces.new((rings[i][j], rings[ni][j], rings[ni][nj], rings[i][nj]))

    # =========================================================================
    # 7. COURTYARD FURNITURE, PLANTERS, HEDGES, BOLLARDS & BIKE RACKS
    # =========================================================================
    for bx, bz, rot_d in [
        (-5.2, 6.2, 90),
        (9.2, 3.2, 90),
        (5.2, 7.6, 0),
        (-6.2, 2.2, 90),
    ]:
        rot = Matrix.Rotation(math.radians(rot_d), 4, "Z")
        base_b = t3(bx, 0.44, bz)
        for sx in (-0.84, 0.84):
            m1 = Matrix.Translation(base_b + rot @ Vector((sx, 0, 0.21))) @ rot @ Matrix.Diagonal((0.07, 0.44, 0.42, 1.0))
            bmesh.ops.create_cube(bm_metal, size=1.0, matrix=m1)
        for i in range(5):
            sy = -0.18 + i * 0.09
            m2 = Matrix.Translation(base_b + rot @ Vector((0, sy, 0.44))) @ rot @ Matrix.Diagonal((2.12, 0.072, 0.048, 1.0))
            bmesh.ops.create_cube(bm_timber, size=1.0, matrix=m2)

    # Turned limestone planters with soil & trimmed boxwood shrubs
    for px, pz in [(-4.4, 3.8), (1.9, 3.8), (-6.8, 6.8), (9.6, 6.8), (10.5, 1.8), (-11.6, 6.4)]:
        add_cyl(bm_trav, (px, 0.44, pz), 0.36, 0.50, 0.54, 18)
        add_cyl(bm_soil, (px, 0.94, pz), 0.44, 0.44, 0.06, 16)
        add_box(bm_hedge, (px, 1.18, pz), (0.64, 0.44, 0.64), bevel=0.14, segments=2)

    # Sculpted perimeter hedges inside green buffer & courtyard
    add_box(bm_hedge, (-4.6, 0.72, 4.9), (3.8, 0.58, 0.92), bevel=0.16, segments=2)
    add_box(bm_hedge, (5.2, 0.72, 7.0), (4.8, 0.56, 0.88), bevel=0.16, segments=2)
    add_box(bm_hedge, (14.8, 0.36, 4.0), (1.1, 0.70, 9.6), bevel=0.18, segments=2)
    add_box(bm_hedge, (14.8, 0.36, -6.4), (1.1, 0.70, 6.4), bevel=0.18, segments=2)

    # Arrival pathway LED bollards
    for bx, bz in [(-4.6, 7.6), (2.2, 7.6), (-4.6, 4.4), (2.2, 4.4), (-5.2, 12.2), (2.8, 12.2)]:
        add_cyl(bm_metal, (bx, 0.44 if bz < 10 else 0.06, bz), 0.09, 0.08, 0.70, 12)
        add_cyl(bm_glow, (bx, 1.12 if bz < 10 else 0.74, bz), 0.072, 0.072, 0.12, 12)

    # Export shared grouped architectural meshes
    finish_mesh(bm_trav, "Campus_Travertine", mat_travertine, smooth=False, uv_scale=0.22)
    finish_mesh(bm_conc, "Campus_Concrete", mat_concrete, smooth=False, uv_scale=0.25)
    finish_mesh(bm_paver, "Campus_Pavers", mat_paver, smooth=False, uv_scale=0.35)
    finish_mesh(bm_terrazzo, "Campus_Terrazzo", mat_terrazzo, smooth=False, uv_scale=0.4)
    finish_mesh(bm_timber, "Campus_Timber", mat_timber, smooth=False, uv_scale=0.5)
    finish_mesh(bm_bronze, "Campus_Bronze", mat_bronze, smooth=True, uv_scale=0.5)
    finish_mesh(bm_metal, "Campus_DarkMetal", mat_dark_metal, smooth=False, uv_scale=0.5)
    finish_mesh(bm_glass, "Campus_Glass", mat_glass, smooth=False, uv_scale=0.25)
    finish_mesh(bm_asphalt, "Campus_Asphalt", mat_asphalt, smooth=False, uv_scale=0.16)
    finish_mesh(bm_paint, "Campus_RoadPaint", mat_paint_white, smooth=False, uv_scale=0.5)
    finish_mesh(bm_ada, "Campus_AdaPaint", mat_paint_ada, smooth=False, uv_scale=0.5)
    finish_mesh(bm_grass, "Campus_Grass", mat_grass, smooth=False, uv_scale=0.12)
    finish_mesh(bm_hedge, "Campus_Hedges", mat_hedge, smooth=True, uv_scale=0.5)
    finish_mesh(bm_soil, "Campus_Soil", mat_soil, smooth=False, uv_scale=0.5)
    finish_mesh(bm_glow, "Campus_WarmGlow", mat_glow, smooth=False, uv_scale=0.5)
    finish_mesh(bm_roof, "Campus_RoofGravel", mat_roof, smooth=False, uv_scale=0.22)

    # 8. Sculptural Branching Architectural Trees (placed strictly outside parking stalls & building walls!)
    tree_specs = [
        (-13.8, 0.44, -8.2, 1.25, 1),
        (-13.2, 0.44, 6.2, 1.02, 2),
        (10.8, 0.44, -8.4, 1.28, 3),
        (14.9, 0.00, 1.5, 1.18, 4),    # Buffer tree #1 (between building plinth & parking!)
        (14.9, 0.00, -5.2, 1.22, 5),   # Buffer tree #2
        (26.5, 0.16, -3.5, 0.92, 6),   # Inside parking bioswale island
        (37.6, 0.00, 0.5, 1.32, 7),    # East perimeter tree
        (37.8, 0.00, 9.8, 1.22, 8),    # East perimeter tree
        (-18.5, 0.00, 1.8, 1.38, 9),   # West estate framing tree
        (-17.8, 0.00, 10.6, 1.16, 10),
        (0.8, 0.00, -15.8, 1.48, 11),  # Backdrop grove
        (-10.5, 0.00, -16.2, 1.36, 12),
        (13.2, 0.00, -15.2, 1.40, 13),
    ]
    for i, (tx_, ty_, tz_, sc_, sd_) in enumerate(tree_specs):
        build_architectural_tree(
            f"Campus_Tree_{i+1}", tx_, ty_, tz_, sc_,
            mat_bark, mat_leaf_dark, mat_leaf_light, seed=sd_
        )

    # Save editable master .blend (outside public/ so visitors never download it!)
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)

    # Export lean, browser-optimized GLB
    total_tris = sum(
        sum(max(0, len(p.vertices) - 2) for p in o.data.polygons)
        for o in bpy.context.scene.objects
        if o.type == "MESH"
    )
    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_normals=True,
        export_texcoords=True,
        export_materials="EXPORT",
    )
    size_kb = os.path.getsize(OUT_GLB) / 1024.0
    print(f"[CampusPulse Blender] Exported {OUT_GLB} ({size_kb:.1f} KB, ~{total_tris} tris)")

    # If --render flag is passed, render 5 architectural QA PNG views via Workbench/EEVEE!
    if "--render" in sys.argv:
        scene = bpy.context.scene
        scene.render.engine = "BLENDER_EEVEE"
        scene.render.resolution_x = 1280
        scene.render.resolution_y = 720
        scene.render.resolution_percentage = 100
        scene.render.image_settings.file_format = "PNG"
        scene.view_settings.view_transform = "AgX"

        # Sun + crisp daylight world
        world = bpy.data.worlds.new("QA_World")
        scene.world = world
        world.use_nodes = True
        bg = world.node_tree.nodes.get("Background")
        if bg:
            bg.inputs["Color"].default_value = (0.68, 0.78, 0.90, 1.0)
            bg.inputs["Strength"].default_value = 0.85

        sun_data = bpy.data.lights.new("QA_Sun", type="SUN")
        sun_data.energy = 3.2
        sun_data.color = (1.0, 0.94, 0.85)
        sun_obj = bpy.data.objects.new("QA_Sun", sun_data)
        scene.collection.objects.link(sun_obj)
        sun_obj.rotation_euler = (math.radians(52), math.radians(14), math.radians(38))

        def render_shot(filename, cam_t3, tgt_t3, lens_mm=30):
            cam_data = bpy.data.cameras.new(filename)
            cam_data.lens = lens_mm
            cam_data.clip_end = 300
            cam = bpy.data.objects.new(filename, cam_data)
            scene.collection.objects.link(cam)
            pos = t3(*cam_t3)
            tgt = t3(*tgt_t3)
            cam.location = pos
            cam.rotation_euler = (tgt - pos).to_track_quat("-Z", "Y").to_euler()
            scene.camera = cam
            out_path = os.path.join(RENDER_DIR, filename)
            scene.render.filepath = out_path
            bpy.ops.render.render(write_still=True)
            print(f"[CampusPulse QA Render] Saved {out_path}")

        render_shot("01_aerial_campus.png", (38.0, 26.0, 40.0), (8.0, 2.0, 2.0), lens_mm=28)
        render_shot("02_parking_separation.png", (39.0, 14.0, 24.0), (22.0, 1.0, 4.0), lens_mm=28)
        render_shot("03_main_entrance.png", (-2.0, 4.2, 24.0), (-1.8, 3.0, 0.0), lens_mm=32)
        render_shot("04_facade_colonnade.png", (-22.5, 5.8, 18.5), (-6.0, 3.2, 1.0), lens_mm=30)
        render_shot("05_ground_parking_lot.png", (26.5, 2.8, 22.0), (26.5, 1.0, 2.0), lens_mm=26)


if __name__ == "__main__":
    main()
