"""
CampusPulse — Blender 5.3.1 Headless Architectural Campus Kit Generator
Generates an optimized, watertight, beveled, smoothly shaded GLB containing
authentic civic-architectural components aligned precisely to buildCampus.ts:

  - Fluted portico columns w/ plinth, torus base, entasis shaft & capital
  - Hinged open main entrance double glass doors w/ bronze frames & pull bars
  - Second-floor cantilevered terrace glass balustrades, stanchions & handrails
  - Exterior arrival causeway bronze handrails & mounting stanchions
  - Main entrance travertine monument signage monolith w/ bronze reveal band
  - Minimalist architectural campus lamp standards (plaza & parking court)
  - Cantilevered oak & blackened-steel courtyard benches
  - Turned limestone architectural planters w/ soil beds & layered shrubs
  - Sculpted branching courtyard trees (root flare, forked limbs, 2-tone crown)
  - Machined bronze astrolabe rings orbiting the Campanile beacon lantern
  - Curved blackened-steel campus bicycle rack hoops
  - Architectural wall sconces flanking portico piers
  - Parking court beveled concrete wheel stops & corner guide bollards

Coordinate convention: Three.js (x, y_up, z) -> Blender (x, -z, y_up).
glTF exporter converts Blender Z-up back to Three.js Y-up seamlessly.
Units: meters. Run headless via:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background --factory-startup --python scripts/blender/build_campus_details.py
"""
import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix

OUT_PATH = os.path.abspath(
    os.path.join(os.path.dirname(__file__), "..", "..", "public", "models", "campus-hero-details.glb")
)
os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def t3_to_b(x, y_up, z):
    return (x, -z, y_up)


def make_pbr_mat(name, base_color, roughness=0.5, metallic=0.0, alpha=1.0, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
        if "Alpha" in bsdf.inputs and alpha < 1.0:
            bsdf.inputs["Alpha"].default_value = alpha
            if hasattr(mat, "blend_method"):
                mat.blend_method = "BLEND"
        if emission is not None and "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
            bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def link_obj(name, mesh, mat, location=(0, 0, 0), rotation=(0, 0, 0), scale=(1, 1, 1)):
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler = rotation
    obj.scale = scale
    if mat:
        obj.data.materials.append(mat)
    return obj


def smooth_shade(mesh):
    for p in mesh.polygons:
        p.use_smooth = True


def add_beveled_box(bm, center, size, bevel_offset=0.008, segments=2):
    m = Matrix.Translation(center) @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
    ret = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
    verts = ret["verts"]
    edges = [e for e in bm.edges if e.verts[0] in verts and e.verts[1] in verts]
    if bevel_offset > 0:
        bmesh.ops.bevel(bm, geom=edges, offset=bevel_offset, segments=segments, affect="EDGES", clamp_overlap=True)


def build_fluted_column_mesh(name, height=3.08, r_base=0.165, r_top=0.138, flutes=16):
    """Turned architectural column with plinth, torus base, fluted entasis shaft & capital."""
    bm = bmesh.new()
    segs = flutes * 2

    def add_ring(z, radius, flute_depth=0.0):
        verts = []
        for i in range(segs):
            ang = (i / segs) * math.tau
            fd = flute_depth if (i % 2 == 1) else 0.0
            r = radius - fd
            verts.append(bm.verts.new((math.cos(ang) * r, math.sin(ang) * r, z)))
        return verts

    profile = [
        (0.00, r_base * 1.50, 0.0),
        (0.08, r_base * 1.50, 0.0),
        (0.11, r_base * 1.32, 0.0),
        (0.16, r_base * 1.18, 0.0),
        (0.22, r_base * 1.02, 0.008),
        (height * 0.36, (r_base * 0.65 + r_top * 0.35) * 1.03, 0.011),
        (height * 0.72, (r_base * 0.30 + r_top * 0.70) * 1.01, 0.010),
        (height - 0.24, r_top, 0.007),
        (height - 0.18, r_top * 1.14, 0.0),
        (height - 0.12, r_top * 1.24, 0.0),
        (height - 0.06, r_top * 1.44, 0.0),
        (height, r_top * 1.44, 0.0),
    ]
    rings = [add_ring(z, r, fd) for (z, r, fd) in profile]
    for r0, r1 in zip(rings[:-1], rings[1:]):
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    return mesh


def build_open_entrance_doors(mat_bronze, mat_glass):
    """Glass & bronze double entrance doors swung inward so the central atrium bay stays open."""
    # Doorway opening spans x in [-3.1, 0.7], height 0.165 -> 2.66 at z=0.22
    for side, hinge_x, swing_deg in [("Left", -3.02, -76), ("Right", 0.62, 76)]:
        leaf_w = 1.12
        leaf_h = 2.42
        sign = 1.0 if side == "Left" else -1.0
        bm_f = bmesh.new()
        # Perimeter stiles and rails in local pivot space
        cx = sign * leaf_w * 0.5
        add_beveled_box(bm_f, (sign * 0.045, 0.0, leaf_h * 0.5), (0.09, 0.065, leaf_h), 0.005, 1)
        add_beveled_box(bm_f, (sign * (leaf_w - 0.045), 0.0, leaf_h * 0.5), (0.09, 0.065, leaf_h), 0.005, 1)
        add_beveled_box(bm_f, (cx, 0.0, 0.08), (leaf_w, 0.065, 0.16), 0.005, 1)
        add_beveled_box(bm_f, (cx, 0.0, leaf_h - 0.055), (leaf_w, 0.065, 0.11), 0.005, 1)
        # Vertical bronze pull handles (both faces)
        hx = sign * (leaf_w - 0.18)
        for hy in (-0.075, 0.075):
            add_beveled_box(bm_f, (hx, hy, 1.06), (0.028, 0.028, 0.68), 0.006, 2)
            add_beveled_box(bm_f, (hx, hy * 0.5, 0.78), (0.026, 0.06, 0.026), 0.004, 1)
            add_beveled_box(bm_f, (hx, hy * 0.5, 1.34), (0.026, 0.06, 0.026), 0.004, 1)
        bmesh.ops.recalc_face_normals(bm_f, faces=bm_f.faces)
        f_mesh = bpy.data.meshes.new(f"Entrance_Door_{side}_Frame")
        bm_f.to_mesh(f_mesh)
        bm_f.free()
        smooth_shade(f_mesh)
        link_obj(
            f"Entrance_Door_{side}_Frame",
            f_mesh,
            mat_bronze,
            t3_to_b(hinge_x, 0.17, 0.22),
            (0, 0, math.radians(swing_deg)),
        )

        # Tempered clear glass leaf
        bm_g = bmesh.new()
        add_beveled_box(bm_g, (cx, 0.0, leaf_h * 0.5 + 0.02), (leaf_w - 0.18, 0.018, leaf_h - 0.28), 0.0, 1)
        g_mesh = bpy.data.meshes.new(f"Entrance_Door_{side}_Glass")
        bm_g.to_mesh(g_mesh)
        bm_g.free()
        link_obj(
            f"Entrance_Door_{side}_Glass",
            g_mesh,
            mat_glass,
            t3_to_b(hinge_x, 0.17, 0.22),
            (0, 0, math.radians(swing_deg)),
        )


def build_balcony_balustrades(mat_bronze, mat_glass):
    """Sleek cantilevered terrace glass balustrade along the 2nd-floor slab edge (y=3.67)."""
    y_base = 3.67
    rail_h = 1.04
    runs = [
        # Front edge left of louvers/cantilever
        ((-7.65, 1.08), (-5.85, 1.08)),
        # Front edge east wing overlook
        ((1.55, 1.08), (5.52, 1.08)),
        # East terrace return
        ((5.52, 1.08), (5.52, -1.65)),
        # West terrace return
        ((-8.12, 1.08), (-8.12, -1.95)),
    ]
    bm_m = bmesh.new()
    bm_g = bmesh.new()
    for (x0, z0), (x1, z1) in runs:
        p0 = Vector(t3_to_b(x0, y_base, z0))
        p1 = Vector(t3_to_b(x1, y_base, z1))
        vec = p1 - p0
        length = vec.length
        angle = math.atan2(vec.y, vec.x)
        mid = (p0 + p1) * 0.5
        rot = Matrix.Rotation(angle, 4, "Z")

        # Top brushed bronze handrail + bottom shoe channel
        for rz, rw, rh in [(rail_h, 0.065, 0.045), (0.04, 0.055, 0.08)]:
            m = Matrix.Translation(mid + Vector((0, 0, rz))) @ rot @ Matrix.Diagonal((length, rw, rh, 1.0))
            bmesh.ops.create_cube(bm_m, size=1.0, matrix=m)

        # Intermediate stanchions every ~1.2m
        posts = max(2, int(length / 1.15) + 1)
        for i in range(posts):
            t = i / (posts - 1)
            pp = p0.lerp(p1, t)
            m = Matrix.Translation(pp + Vector((0, 0, rail_h * 0.5))) @ rot @ Matrix.Diagonal((0.042, 0.042, rail_h, 1.0))
            bmesh.ops.create_cube(bm_m, size=1.0, matrix=m)

        # Laminated glass infill
        mg = Matrix.Translation(mid + Vector((0, 0, rail_h * 0.5 + 0.02))) @ rot @ Matrix.Diagonal((length - 0.04, 0.018, rail_h - 0.14, 1.0))
        bmesh.ops.create_cube(bm_g, size=1.0, matrix=mg)

    bmesh.ops.bevel(bm_m, geom=list(bm_m.edges), offset=0.004, segments=1, affect="EDGES", clamp_overlap=True)
    bmesh.ops.recalc_face_normals(bm_m, faces=bm_m.faces)
    m_mesh = bpy.data.meshes.new("Terrace_Balustrade_Metal")
    bm_m.to_mesh(m_mesh)
    bm_m.free()
    smooth_shade(m_mesh)
    link_obj("Terrace_Balustrade_Metal", m_mesh, mat_bronze)

    g_mesh = bpy.data.meshes.new("Terrace_Balustrade_Glass")
    bm_g.to_mesh(g_mesh)
    bm_g.free()
    link_obj("Terrace_Balustrade_Glass", g_mesh, mat_glass)


def build_arrival_handrails(mat_bronze):
    """Architectural handrails flanking the stepped travertine arrival causeway."""
    bm = bmesh.new()
    for sx in (-3.32, 0.92):
        pts = [
            Vector(t3_to_b(sx, 0.24, 5.2)),
            Vector(t3_to_b(sx, 0.24, 8.15)),
            Vector(t3_to_b(sx, 0.15, 9.65)),
            Vector(t3_to_b(sx, 0.09, 10.75)),
        ]
        for p in pts:
            # Grounded vertical post + circular base collar
            add_beveled_box(bm, (p.x, p.y, p.z + 0.44), (0.046, 0.046, 0.88), 0.004, 1)
            add_beveled_box(bm, (p.x, p.y, p.z + 0.02), (0.12, 0.12, 0.04), 0.005, 1)
        for p0, p1 in zip(pts[:-1], pts[1:]):
            a = p0 + Vector((0, 0, 0.88))
            b = p1 + Vector((0, 0, 0.88))
            vec = b - a
            length = vec.length
            mid = (a + b) * 0.5
            quat = Vector((1, 0, 0)).rotation_difference(vec.normalized())
            m = Matrix.Translation(mid) @ quat.to_matrix().to_4x4() @ Matrix.Diagonal((length + 0.04, 0.056, 0.038, 1.0))
            bmesh.ops.create_cube(bm, size=1.0, matrix=m)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("Arrival_Causeway_Handrails")
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    link_obj("Arrival_Causeway_Handrails", mesh, mat_bronze)


def build_signage_monolith(loc, mat_travertine, mat_dark_metal, mat_bronze):
    """Civic campus monument sign stele beside the arrival steps."""
    # Travertine stepped base & monolith pier
    bm_s = bmesh.new()
    add_beveled_box(bm_s, (0, 0, 0.11), (2.48, 0.62, 0.22), 0.015, 2)
    add_beveled_box(bm_s, (0, 0, 0.92), (2.18, 0.34, 1.48), 0.02, 2)
    bmesh.ops.recalc_face_normals(bm_s, faces=bm_s.faces)
    s_mesh = bpy.data.meshes.new("Signage_Monolith_Stone")
    bm_s.to_mesh(s_mesh)
    bm_s.free()
    smooth_shade(s_mesh)
    link_obj("Signage_Monolith_Stone", s_mesh, mat_travertine, loc, (0, 0, math.radians(14)))

    # Recessed bronze reveal frame
    bm_b = bmesh.new()
    add_beveled_box(bm_b, (0, 0, 1.66), (2.22, 0.38, 0.05), 0.008, 2)
    add_beveled_box(bm_b, (0, -0.175, 1.05), (1.84, 0.04, 0.86), 0.008, 2)
    bmesh.ops.recalc_face_normals(bm_b, faces=bm_b.faces)
    b_mesh = bpy.data.meshes.new("Signage_Monolith_Bronze")
    bm_b.to_mesh(b_mesh)
    bm_b.free()
    smooth_shade(b_mesh)
    link_obj("Signage_Monolith_Bronze", b_mesh, mat_bronze, loc, (0, 0, math.radians(14)))

    # Matte architectural slate plaque backing
    bm_d = bmesh.new()
    add_beveled_box(bm_d, (0, -0.195, 1.05), (1.74, 0.025, 0.76), 0.005, 1)
    d_mesh = bpy.data.meshes.new("Signage_Monolith_Plaque")
    bm_d.to_mesh(d_mesh)
    bm_d.free()
    link_obj("Signage_Monolith_Plaque", d_mesh, mat_dark_metal, loc, (0, 0, math.radians(14)))


def build_lamp_standard(name_prefix, loc, mat_dark_metal, mat_bronze, mat_glow, height=3.85):
    """Minimalist architectural campus luminaire post with cantilevered bronze hood."""
    bm_m = bmesh.new()
    add_beveled_box(bm_m, (0, 0, 0.04), (0.28, 0.28, 0.08), 0.01, 2)
    bmesh.ops.create_cone(
        bm_m, cap_ends=True, cap_tris=False, segments=14,
        radius1=0.068, radius2=0.048, depth=height,
        matrix=Matrix.Translation((0, 0, height * 0.5 + 0.06))
    )
    add_beveled_box(bm_m, (0.24, 0, height + 0.04), (0.58, 0.16, 0.065), 0.01, 2)
    bmesh.ops.recalc_face_normals(bm_m, faces=bm_m.faces)
    m_mesh = bpy.data.meshes.new(f"{name_prefix}_post")
    bm_m.to_mesh(m_mesh)
    bm_m.free()
    smooth_shade(m_mesh)
    link_obj(f"{name_prefix}_post", m_mesh, mat_dark_metal, loc)

    bm_b = bmesh.new()
    add_beveled_box(bm_b, (0.26, 0, height + 0.08), (0.60, 0.18, 0.02), 0.004, 1)
    b_mesh = bpy.data.meshes.new(f"{name_prefix}_cap")
    bm_b.to_mesh(b_mesh)
    bm_b.free()
    link_obj(f"{name_prefix}_cap", b_mesh, mat_bronze, loc)

    bm_g = bmesh.new()
    add_beveled_box(bm_g, (0.34, 0, height - 0.005), (0.36, 0.11, 0.025), 0.0, 1)
    g_mesh = bpy.data.meshes.new(f"{name_prefix}_lens")
    bm_g.to_mesh(g_mesh)
    bm_g.free()
    link_obj(f"{name_prefix}_lens", g_mesh, mat_glow, loc)


def build_bike_rack(loc, mat_dark_metal):
    """Row of 4 minimalist inverted-U blackened-steel campus bike rack hoops."""
    bm = bmesh.new()
    for i in range(4):
        ox = i * 0.56
        segs = 14
        r = 0.28
        tube_r = 0.022
        pts = [Vector((ox - r, 0, 0.0)), Vector((ox - r, 0, 0.54))]
        for k in range(segs + 1):
            a = math.pi - (k / segs) * math.pi
            pts.append(Vector((ox + math.cos(a) * r, 0, 0.54 + math.sin(a) * r)))
        pts.append(Vector((ox + r, 0, 0.0)))
        for p0, p1 in zip(pts[:-1], pts[1:]):
            vec = p1 - p0
            length = vec.length
            if length < 0.005:
                continue
            mid = (p0 + p1) * 0.5
            quat = Vector((0, 0, 1)).rotation_difference(vec.normalized())
            m = Matrix.Translation(mid) @ quat.to_matrix().to_4x4()
            bmesh.ops.create_cone(
                bm, cap_ends=True, cap_tris=False, segments=8,
                radius1=tube_r, radius2=tube_r, depth=length + 0.01, matrix=m
            )
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("Campus_Bike_Rack")
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    link_obj("Campus_Bike_Rack", mesh, mat_dark_metal, loc)


def build_parking_wheel_stops(mat_concrete):
    """Beveled concrete wheel stops anchored directly on the parking apron (y=-0.02)."""
    bm = bmesh.new()
    for bay in range(4):
        bx = 10.6 + bay * 2.15
        p = t3_to_b(bx, -0.02, 7.65)
        add_beveled_box(bm, (p[0], p[1], p[2] + 0.065), (1.58, 0.16, 0.13), 0.025, 2)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("Parking_Wheel_Stops")
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    link_obj("Parking_Wheel_Stops", mesh, mat_concrete)


def build_wall_sconces(mat_dark_metal, mat_glow):
    """Architectural up/down cylinder sconces flanking portico mullions."""
    bm_m = bmesh.new()
    bm_g = bmesh.new()
    for (x, y, z) in [(-6.5, 2.05, 0.34), (-3.1, 2.05, 0.34), (0.7, 2.05, 0.34), (4.1, 2.05, 0.34)]:
        p = t3_to_b(x, y, z)
        bmesh.ops.create_cone(
            bm_m, cap_ends=True, cap_tris=False, segments=12,
            radius1=0.055, radius2=0.055, depth=0.34, matrix=Matrix.Translation(p)
        )
        for dz in (-0.175, 0.175):
            bmesh.ops.create_cone(
                bm_g, cap_ends=True, cap_tris=False, segments=12,
                radius1=0.048, radius2=0.048, depth=0.02, matrix=Matrix.Translation((p[0], p[1], p[2] + dz))
            )
    bmesh.ops.recalc_face_normals(bm_m, faces=bm_m.faces)
    mm = bpy.data.meshes.new("Portico_Wall_Sconces")
    bm_m.to_mesh(mm)
    bm_m.free()
    smooth_shade(mm)
    link_obj("Portico_Wall_Sconces", mm, mat_dark_metal)

    gm = bpy.data.meshes.new("Portico_Wall_Sconces_Glow")
    bm_g.to_mesh(gm)
    bm_g.free()
    link_obj("Portico_Wall_Sconces_Glow", gm, mat_glow)


def build_bench(name_prefix, loc, rot_z, mat_wood, mat_metal):
    """Cantilevered courtyard bench: 5 beveled oak slats on blackened steel pedestals."""
    bm_m = bmesh.new()
    for sx in (-0.82, 0.82):
        add_beveled_box(bm_m, (sx, 0.0, 0.21), (0.065, 0.44, 0.42), 0.008, 2)
        add_beveled_box(bm_m, (sx, 0.0, 0.018), (0.14, 0.52, 0.036), 0.006, 2)
    bmesh.ops.recalc_face_normals(bm_m, faces=bm_m.faces)
    m_mesh = bpy.data.meshes.new(f"{name_prefix}_frame")
    bm_m.to_mesh(m_mesh)
    bm_m.free()
    smooth_shade(m_mesh)
    link_obj(f"{name_prefix}_frame", m_mesh, mat_metal, loc, (0, 0, rot_z))

    bm_w = bmesh.new()
    for i in range(5):
        sy = -0.18 + i * 0.09
        add_beveled_box(bm_w, (0.0, sy, 0.445), (2.08, 0.072, 0.045), 0.006, 2)
    bmesh.ops.recalc_face_normals(bm_w, faces=bm_w.faces)
    w_mesh = bpy.data.meshes.new(f"{name_prefix}_slats")
    bm_w.to_mesh(w_mesh)
    bm_w.free()
    smooth_shade(w_mesh)
    link_obj(f"{name_prefix}_slats", w_mesh, mat_wood, loc, (0, 0, rot_z))


def build_planter(name_prefix, loc, mat_stone, mat_soil, mat_foliage):
    bm = bmesh.new()
    segs = 24
    profile = [
        (0.00, 0.34),
        (0.05, 0.34),
        (0.10, 0.42),
        (0.46, 0.50),
        (0.54, 0.53),
        (0.56, 0.49),
        (0.56, 0.44),
        (0.46, 0.42),
    ]
    rings = [
        [bm.verts.new((math.cos(i / segs * math.tau) * r, math.sin(i / segs * math.tau) * r, z)) for i in range(segs)]
        for z, r in profile
    ]
    for r0, r1 in zip(rings[:-1], rings[1:]):
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    p_mesh = bpy.data.meshes.new(f"{name_prefix}_pot")
    bm.to_mesh(p_mesh)
    bm.free()
    smooth_shade(p_mesh)
    link_obj(f"{name_prefix}_pot", p_mesh, mat_stone, loc)

    bm_s = bmesh.new()
    bmesh.ops.create_cone(
        bm_s, cap_ends=True, cap_tris=False, segments=20,
        radius1=0.43, radius2=0.43, depth=0.05, matrix=Matrix.Translation((0, 0, 0.46))
    )
    s_mesh = bpy.data.meshes.new(f"{name_prefix}_soil")
    bm_s.to_mesh(s_mesh)
    bm_s.free()
    link_obj(f"{name_prefix}_soil", s_mesh, mat_soil, loc)

    bm_f = bmesh.new()
    for px, py, pz, sx, sy, sz in [
        (0.0, 0.0, 0.72, 0.32, 0.30, 0.25),
        (0.18, 0.14, 0.68, 0.22, 0.21, 0.18),
        (-0.17, 0.11, 0.67, 0.23, 0.22, 0.19),
        (0.06, -0.18, 0.66, 0.21, 0.20, 0.17),
        (-0.08, -0.10, 0.88, 0.20, 0.19, 0.18),
    ]:
        m = Matrix.Translation((px, py, pz)) @ Matrix.Diagonal((sx, sy, sz, 1.0))
        bmesh.ops.create_icosphere(bm_f, subdivisions=2, radius=1.0, matrix=m)
    bmesh.ops.recalc_face_normals(bm_f, faces=bm_f.faces)
    f_mesh = bpy.data.meshes.new(f"{name_prefix}_shrub")
    bm_f.to_mesh(f_mesh)
    bm_f.free()
    smooth_shade(f_mesh)
    link_obj(f"{name_prefix}_shrub", f_mesh, mat_foliage, loc)


def build_astrolabe_cage(loc, mat_bronze):
    bm = bmesh.new()
    for rot_x, rot_y, maj_r in [
        (math.radians(24), math.radians(12), 0.92),
        (math.radians(-32), math.radians(52), 1.02),
    ]:
        segs = 48
        tube_segs = 10
        tube_r = 0.026
        rot = Matrix.Rotation(rot_x, 4, "X") @ Matrix.Rotation(rot_y, 4, "Y")
        rings = []
        for i in range(segs):
            a = (i / segs) * math.tau
            ca, sa = math.cos(a), math.sin(a)
            ring = []
            for j in range(tube_segs):
                b = (j / tube_segs) * math.tau
                cb, sb = math.cos(b), math.sin(b)
                local = Vector(((maj_r + cb * tube_r) * ca, (maj_r + cb * tube_r) * sa, sb * tube_r))
                ring.append(bm.verts.new(rot @ local))
            rings.append(ring)
        for i in range(segs):
            ni = (i + 1) % segs
            for j in range(tube_segs):
                nj = (j + 1) % tube_segs
                bm.faces.new((rings[i][j], rings[ni][j], rings[ni][nj], rings[i][nj]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("Campanile_Astrolabe_Rings")
    bm.to_mesh(mesh)
    bm.free()
    smooth_shade(mesh)
    link_obj("Campanile_Astrolabe_Rings", mesh, mat_bronze, loc)


def build_sculptural_tree(name_prefix, loc, scale, mat_bark, mat_leaf_a, mat_leaf_b):
    bm_b = bmesh.new()

    def add_limb(p0, p1, r0, r1, segs=8):
        vec = p1 - p0
        length = vec.length
        if length < 0.01:
            return
        quat = Vector((0, 0, 1)).rotation_difference(vec.normalized())
        mid = (p0 + p1) * 0.5
        m = Matrix.Translation(mid) @ quat.to_matrix().to_4x4()
        bmesh.ops.create_cone(
            bm_b, cap_ends=True, cap_tris=False, segments=segs,
            radius1=r0, radius2=r1, depth=length, matrix=m
        )

    add_limb(Vector((0, 0, 0.0)), Vector((0.03, 0.02, 0.55)), 0.22, 0.14, 10)
    add_limb(Vector((0.03, 0.02, 0.50)), Vector((-0.05, 0.04, 1.55)), 0.145, 0.105, 9)
    for p0, p1, r0, r1 in [
        (Vector((-0.04, 0.03, 1.35)), Vector((0.78, 0.42, 2.25)), 0.085, 0.038),
        (Vector((-0.04, 0.03, 1.42)), Vector((-0.72, 0.48, 2.38)), 0.080, 0.035),
        (Vector((-0.04, 0.04, 1.48)), Vector((0.18, -0.78, 2.32)), 0.075, 0.032),
        (Vector((-0.04, 0.04, 1.50)), Vector((-0.25, -0.58, 2.68)), 0.072, 0.030),
        (Vector((0.36, 0.22, 1.82)), Vector((0.55, 0.05, 2.75)), 0.048, 0.022),
        (Vector((-0.40, 0.26, 1.92)), Vector((-0.62, -0.10, 2.82)), 0.046, 0.020),
    ]:
        add_limb(p0, p1, r0, r1, 7)

    bmesh.ops.recalc_face_normals(bm_b, faces=bm_b.faces)
    bark_mesh = bpy.data.meshes.new(f"{name_prefix}_bark")
    bm_b.to_mesh(bark_mesh)
    bm_b.free()
    smooth_shade(bark_mesh)
    link_obj(f"{name_prefix}_bark", bark_mesh, mat_bark, loc, (0, 0, scale * 1.7), (scale, scale, scale))

    bm_la = bmesh.new()
    for px, py, pz, sx, sy, sz in [
        (0.0, 0.0, 2.55, 1.02, 0.94, 0.62),
        (0.76, 0.38, 2.32, 0.72, 0.66, 0.46),
        (-0.74, 0.44, 2.40, 0.70, 0.62, 0.44),
        (0.18, -0.72, 2.36, 0.66, 0.64, 0.43),
    ]:
        m = Matrix.Translation((px, py, pz)) @ Matrix.Diagonal((sx, sy, sz, 1.0))
        bmesh.ops.create_icosphere(bm_la, subdivisions=2, radius=1.0, matrix=m)
    bmesh.ops.recalc_face_normals(bm_la, faces=bm_la.faces)
    la_mesh = bpy.data.meshes.new(f"{name_prefix}_canopy_dark")
    bm_la.to_mesh(la_mesh)
    bm_la.free()
    smooth_shade(la_mesh)
    link_obj(f"{name_prefix}_canopy_dark", la_mesh, mat_leaf_a, loc, (0, 0, scale * 1.7), (scale, scale, scale))

    bm_lb = bmesh.new()
    for px, py, pz, sx, sy, sz in [
        (0.32, 0.16, 2.95, 0.68, 0.62, 0.42),
        (-0.34, -0.22, 2.86, 0.62, 0.58, 0.40),
        (-0.55, 0.10, 2.88, 0.48, 0.46, 0.34),
        (0.45, -0.35, 2.66, 0.50, 0.48, 0.35),
    ]:
        m = Matrix.Translation((px, py, pz)) @ Matrix.Diagonal((sx, sy, sz, 1.0))
        bmesh.ops.create_icosphere(bm_lb, subdivisions=2, radius=1.0, matrix=m)
    bmesh.ops.recalc_face_normals(bm_lb, faces=bm_lb.faces)
    lb_mesh = bpy.data.meshes.new(f"{name_prefix}_canopy_light")
    bm_lb.to_mesh(lb_mesh)
    bm_lb.free()
    smooth_shade(lb_mesh)
    link_obj(f"{name_prefix}_canopy_light", lb_mesh, mat_leaf_b, loc, (0, 0, scale * 1.7), (scale, scale, scale))


def main():
    clear_scene()

    # Materials matched tightly to CampusPulse Daylight Limestone / Bronze PBR system
    mat_bronze = make_pbr_mat("BrushedBronze", (0.58, 0.41, 0.21), roughness=0.28, metallic=0.86)
    mat_dark_metal = make_pbr_mat("BlackenedSteel", (0.06, 0.14, 0.14), roughness=0.34, metallic=0.72)
    mat_travertine = make_pbr_mat("HonedTravertine", (0.86, 0.82, 0.74), roughness=0.80, metallic=0.02)
    mat_concrete = make_pbr_mat("PrecastConcrete", (0.72, 0.71, 0.68), roughness=0.88, metallic=0.02)
    mat_oak = make_pbr_mat("ArchitecturalOak", (0.44, 0.28, 0.15), roughness=0.62, metallic=0.03)
    mat_soil = make_pbr_mat("DarkSoil", (0.14, 0.11, 0.08), roughness=0.95, metallic=0.0)
    mat_bark = make_pbr_mat("TreeBark", (0.28, 0.20, 0.14), roughness=0.92, metallic=0.0)
    mat_leaf_dark = make_pbr_mat("FoliageEvergreen", (0.13, 0.26, 0.19), roughness=0.82, metallic=0.0)
    mat_leaf_light = make_pbr_mat("FoliageOlive", (0.22, 0.36, 0.26), roughness=0.78, metallic=0.0)
    mat_glass = make_pbr_mat("ArchitecturalGlass", (0.14, 0.30, 0.32), roughness=0.08, metallic=0.12, alpha=0.34)
    mat_glow = make_pbr_mat(
        "WarmLuminaire", (1.0, 0.88, 0.66), roughness=0.2, metallic=0.0,
        emission=(1.0, 0.78, 0.45), emission_strength=1.8
    )

    # 1. Fluted architectural portico columns
    col_mesh = build_fluted_column_mesh("Portico_Column_Mesh", height=3.08, r_base=0.165, r_top=0.138, flutes=16)
    for idx, (cx, cz) in enumerate([(-3.4, 2.75), (1.0, 2.75)]):
        link_obj(f"Portico_Column_{idx+1}", col_mesh, mat_bronze, t3_to_b(cx, 0.14, cz))

    # 2. Hinged open main entrance double glass doors + bronze push handles
    build_open_entrance_doors(mat_bronze, mat_glass)

    # 3. Second-floor terrace glass balustrade & stanchions
    build_balcony_balustrades(mat_bronze, mat_glass)

    # 4. Arrival causeway bronze handrails
    build_arrival_handrails(mat_bronze)

    # 5. Campus entrance monument signage monolith
    build_signage_monolith(t3_to_b(-6.3, 0.14, 9.2), mat_travertine, mat_dark_metal, mat_bronze)

    # 6. Architectural plaza & parking court lamp standards
    for i, (lx, ly, lz) in enumerate([
        (-5.2, 0.14, 9.2),
        (2.8, 0.14, 9.2),
        (10.0, -0.02, 5.2),
        (18.4, -0.02, 6.2),
    ]):
        build_lamp_standard(f"Campus_Lamp_{i+1}", t3_to_b(lx, ly, lz), mat_dark_metal, mat_bronze, mat_glow)

    # 7. Courtyard slatted oak & blackened-steel benches
    build_bench("Plaza_Bench_West", t3_to_b(-4.8, 0.14, 5.8), math.pi / 2, mat_oak, mat_dark_metal)
    build_bench("Plaza_Bench_East", t3_to_b(8.4, 0.14, 2.8), math.pi / 2, mat_oak, mat_dark_metal)
    build_bench("Plaza_Bench_South", t3_to_b(4.9, 0.14, 7.4), 0.0, mat_oak, mat_dark_metal)
    build_bench("Plaza_Bench_Colonnade", t3_to_b(-5.1, 0.14, 1.8), math.pi / 2, mat_oak, mat_dark_metal)

    # 8. Turned limestone planters w/ shrubs
    for idx, (px, pz) in enumerate([
        (-4.0, 2.95),
        (1.55, 2.85),
        (-5.8, 5.6),
        (8.2, 6.2),
        (9.2, 1.2),
        (-10.2, 3.8),
    ]):
        build_planter(f"Planter_{idx+1}", t3_to_b(px, 0.14, pz), mat_travertine, mat_soil, mat_leaf_dark)

    # 9. Campus bicycle rack hoops & architectural portico sconces
    build_bike_rack(t3_to_b(-11.4, 0.14, 5.2), mat_dark_metal)
    build_wall_sconces(mat_dark_metal, mat_glow)

    # 10. Parking court beveled concrete wheel stops
    build_parking_wheel_stops(mat_concrete)

    # 11. Machined bronze astrolabe rings around Campanile beacon lantern
    build_astrolabe_cage(t3_to_b(6.2, 8.68, -2.6), mat_bronze)

    # 12. Sculptural branching courtyard & perimeter trees
    tree_specs = [
        (-9.4, -6.4, 1.22),
        (-5.5, 7.2, 0.96),
        (9.6, 3.2, 1.15),
        (9.4, -6.6, 1.28),
        (-10.8, 6.6, 0.90),
        (14.8, -10.2, 1.48),
        (-15.8, -8.8, 1.36),
        (20.6, 11.8, 1.22),
        (-15.2, 11.4, 1.18),
        (19.6, 4.8, 1.12),
        (-13.8, -1.8, 1.08),
    ]
    for i, (tx, tz, sc) in enumerate(tree_specs):
        build_sculptural_tree(f"Campus_Tree_{i+1}", t3_to_b(tx, 0.14, tz), sc, mat_bark, mat_leaf_dark, mat_leaf_light)

    total_tris = 0
    for obj in bpy.context.scene.objects:
        if obj.type == "MESH":
            total_tris += sum(max(0, len(p.vertices) - 2) for p in obj.data.polygons)
    print(f"[CampusPulse Blender] Built {len(bpy.context.scene.objects)} objects, ~{total_tris} triangles.")

    bpy.ops.export_scene.gltf(
        filepath=OUT_PATH,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_normals=True,
        export_materials="EXPORT",
    )
    size_kb = os.path.getsize(OUT_PATH) / 1024.0
    print(f"[CampusPulse Blender] Exported GLB -> {OUT_PATH} ({size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
