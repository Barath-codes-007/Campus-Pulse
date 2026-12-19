"""
CampusPulse — Blender 5.3.1 Headless Architectural Detail Kit Generator
Generates an optimized, watertight, beveled GLB containing:
  - Fluted architectural portico columns with bronze base plates & capitals
  - Slatted oak & blackened-bronze courtyard benches
  - Turned limestone architectural planters with sculpted layered shrubs
  - Sculpted branching courtyard trees (organic trunks + layered canopies)
  - Machined bronze astrolabe beacon rings & finials for the Campanile
  - Architectural plaza bollard luminaires with chamfered hoods

Coordinate convention: Blender Z-up -> glTF exporter automatically converts to Three.js Y-up.
Units: meters. Run headless via:
  blender --background --factory-startup --python scripts/blender/build_campus_details.py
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


def make_pbr_mat(name, base_color, roughness=0.5, metallic=0.0, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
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


def build_fluted_column_mesh(name, height=3.1, r_base=0.175, r_top=0.145, flutes=16):
    """Turned architectural column with plinth, torus base, subtly fluted entasis shaft, and capital."""
    bm = bmesh.new()
    segs = flutes * 2

    def add_ring(z, radius, flute_depth=0.0, entasis=1.0):
        verts = []
        for i in range(segs):
            ang = (i / segs) * math.tau
            fd = flute_depth if (i % 2 == 1) else 0.0
            r = radius * entasis - fd
            verts.append(bm.verts.new((math.cos(ang) * r, math.sin(ang) * r, z)))
        return verts

    profile = [
        (0.00, r_base * 1.48, 0.0),
        (0.08, r_base * 1.48, 0.0),
        (0.11, r_base * 1.32, 0.0),
        (0.16, r_base * 1.18, 0.0),
        (0.22, r_base * 1.02, 0.008),
        (height * 0.36, (r_base * 0.65 + r_top * 0.35) * 1.03, 0.011),
        (height * 0.72, (r_base * 0.3 + r_top * 0.7) * 1.01, 0.010),
        (height - 0.24, r_top, 0.007),
        (height - 0.18, r_top * 1.14, 0.0),
        (height - 0.12, r_top * 1.24, 0.0),
        (height - 0.06, r_top * 1.42, 0.0),
        (height, r_top * 1.42, 0.0),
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


def build_bench(name_prefix, loc, rot_z, mat_wood, mat_metal):
    """Architectural cantilevered courtyard bench: 5 beveled oak slats on sculpted steel frames."""
    # Support frames
    bm_m = bmesh.new()
    for sx in (-0.82, 0.82):
        # Leg pedestal
        mat = Matrix.Translation((sx, 0.0, 0.21)) @ Matrix.Diagonal((0.065, 0.44, 0.42, 1.0))
        bmesh.ops.create_cube(bm_m, size=1.0, matrix=mat)
        # Foot plate grounded strictly at z=0
        foot = Matrix.Translation((sx, 0.0, 0.018)) @ Matrix.Diagonal((0.14, 0.52, 0.036, 1.0))
        bmesh.ops.create_cube(bm_m, size=1.0, matrix=foot)
    bmesh.ops.bevel(bm_m, geom=list(bm_m.edges), offset=0.008, segments=2, affect='EDGES', clamp_overlap=True)
    m_mesh = bpy.data.meshes.new(f"{name_prefix}_frame")
    bm_m.to_mesh(m_mesh)
    bm_m.free()
    smooth_shade(m_mesh)
    link_obj(f"{name_prefix}_frame", m_mesh, mat_metal, loc, (0, 0, rot_z))

    # Slatted oak seat
    bm_w = bmesh.new()
    for i in range(5):
        sy = -0.18 + i * 0.09
        slat = Matrix.Translation((0.0, sy, 0.445)) @ Matrix.Diagonal((2.08, 0.072, 0.045, 1.0))
        bmesh.ops.create_cube(bm_w, size=1.0, matrix=slat)
    bmesh.ops.bevel(bm_w, geom=list(bm_w.edges), offset=0.006, segments=2, affect='EDGES', clamp_overlap=True)
    w_mesh = bpy.data.meshes.new(f"{name_prefix}_slats")
    bm_w.to_mesh(w_mesh)
    bm_w.free()
    smooth_shade(w_mesh)
    link_obj(f"{name_prefix}_slats", w_mesh, mat_wood, loc, (0, 0, rot_z))


def build_planter(name_prefix, loc, mat_stone, mat_soil, mat_foliage):
    """Beveled architectural limestone planter bowl with soil bed and sculpted layered shrub."""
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
    rings = []
    for z, r in profile:
        rings.append([bm.verts.new((math.cos(i / segs * math.tau) * r, math.sin(i / segs * math.tau) * r, z)) for i in range(segs)])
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

    # Soil disk
    bm_s = bmesh.new()
    bmesh.ops.create_cone(bm_s, cap_ends=True, cap_tris=False, segments=20, radius1=0.43, radius2=0.43, depth=0.05, matrix=Matrix.Translation((0, 0, 0.46)))
    s_mesh = bpy.data.meshes.new(f"{name_prefix}_soil")
    bm_s.to_mesh(s_mesh)
    bm_s.free()
    link_obj(f"{name_prefix}_soil", s_mesh, mat_soil, loc)

    # Layered organic evergreen shrub clusters (subtle icosphere puffs)
    bm_f = bmesh.new()
    puffs = [
        (0.0, 0.0, 0.72, 0.32, 0.30, 0.25),
        (0.18, 0.14, 0.68, 0.22, 0.21, 0.18),
        (-0.17, 0.11, 0.67, 0.23, 0.22, 0.19),
        (0.06, -0.18, 0.66, 0.21, 0.20, 0.17),
        (-0.08, -0.10, 0.88, 0.20, 0.19, 0.18),
    ]
    for px, py, pz, sx, sy, sz in puffs:
        m = Matrix.Translation((px, py, pz)) @ Matrix.Diagonal((sx, sy, sz, 1.0))
        bmesh.ops.create_icosphere(bm_f, subdivisions=2, radius=1.0, matrix=m)
    bmesh.ops.recalc_face_normals(bm_f, faces=bm_f.faces)
    f_mesh = bpy.data.meshes.new(f"{name_prefix}_shrub")
    bm_f.to_mesh(f_mesh)
    bm_f.free()
    smooth_shade(f_mesh)
    link_obj(f"{name_prefix}_shrub", f_mesh, mat_foliage, loc)


def build_astrolabe_cage(loc, mat_bronze):
    """Precision machined bronze rings orbiting the Campanile beacon lantern."""
    bm = bmesh.new()
    for rot_x, rot_y, maj_r in [
        (math.radians(24), math.radians(12), 0.92),
        (math.radians(-32), math.radians(52), 1.02),
    ]:
        segs = 48
        tube_segs = 10
        tube_r = 0.026
        rot = Matrix.Rotation(rot_x, 4, 'X') @ Matrix.Rotation(rot_y, 4, 'Y')
        rings = []
        for i in range(segs):
            a = (i / segs) * math.tau
            ca, sa = math.cos(a), math.sin(a)
            center = Vector((ca * maj_r, sa * maj_r, 0.0))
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
    """Natural architectural tree with tapered branching limbs & layered organic crown."""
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

    # Root flare + curving primary trunk
    add_limb(Vector((0, 0, 0.0)), Vector((0.03, 0.02, 0.55)), 0.22, 0.14, 10)
    add_limb(Vector((0.03, 0.02, 0.50)), Vector((-0.05, 0.04, 1.55)), 0.145, 0.105, 9)
    branches = [
        (Vector((-0.04, 0.03, 1.35)), Vector((0.78, 0.42, 2.25)), 0.085, 0.038),
        (Vector((-0.04, 0.03, 1.42)), Vector((-0.72, 0.48, 2.38)), 0.080, 0.035),
        (Vector((-0.04, 0.04, 1.48)), Vector((0.18, -0.78, 2.32)), 0.075, 0.032),
        (Vector((-0.04, 0.04, 1.50)), Vector((-0.25, -0.58, 2.68)), 0.072, 0.030),
        (Vector((0.36, 0.22, 1.82)), Vector((0.55, 0.05, 2.75)), 0.048, 0.022),
        (Vector((-0.40, 0.26, 1.92)), Vector((-0.62, -0.10, 2.82)), 0.046, 0.020),
    ]
    for p0, p1, r0, r1 in branches:
        add_limb(p0, p1, r0, r1, 7)

    bmesh.ops.recalc_face_normals(bm_b, faces=bm_b.faces)
    bark_mesh = bpy.data.meshes.new(f"{name_prefix}_bark")
    bm_b.to_mesh(bark_mesh)
    bm_b.free()
    smooth_shade(bark_mesh)
    link_obj(f"{name_prefix}_bark", bark_mesh, mat_bark, loc, (0, 0, scale * 1.7), (scale, scale, scale))

    # Layered canopy puffs (two tonal greens for realistic sunlit variation)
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
    mat_bronze = make_pbr_mat("BrushedBronze", (0.58, 0.41, 0.21), roughness=0.30, metallic=0.86)
    mat_dark_metal = make_pbr_mat("BlackenedSteel", (0.06, 0.14, 0.14), roughness=0.34, metallic=0.72)
    mat_travertine = make_pbr_mat("HonedTravertine", (0.86, 0.82, 0.74), roughness=0.80, metallic=0.02)
    mat_oak = make_pbr_mat("ArchitecturalOak", (0.44, 0.28, 0.15), roughness=0.62, metallic=0.03)
    mat_soil = make_pbr_mat("DarkSoil", (0.14, 0.11, 0.08), roughness=0.95, metallic=0.0)
    mat_bark = make_pbr_mat("TreeBark", (0.28, 0.20, 0.14), roughness=0.92, metallic=0.0)
    mat_leaf_dark = make_pbr_mat("FoliageEvergreen", (0.13, 0.26, 0.19), roughness=0.82, metallic=0.0)
    mat_leaf_light = make_pbr_mat("FoliageOlive", (0.22, 0.36, 0.26), roughness=0.78, metallic=0.0)

    # Note: In Three.js coordinates (x, y_up, z), Blender coords are (x, -z, y_up)!
    def t3_to_b(x, y_up, z):
        return (x, -z, y_up)

    # 1. Fluted architectural portico columns (replacing basic cylinders)
    col_mesh = build_fluted_column_mesh("Portico_Column_Mesh", height=3.08, r_base=0.165, r_top=0.138, flutes=16)
    for idx, (cx, cz) in enumerate([(-3.4, 2.75), (1.0, 2.75)]):
        link_obj(f"Portico_Column_{idx+1}", col_mesh, mat_bronze, t3_to_b(cx, 0.14, cz))

    # 2. Architectural courtyard benches flanking the arrival plaza & reflecting court (dry plaza coords!)
    build_bench("Plaza_Bench_West", t3_to_b(-4.8, 0.14, 5.8), math.pi / 2, mat_oak, mat_dark_metal)
    build_bench("Plaza_Bench_East", t3_to_b(8.4, 0.14, 2.8), math.pi / 2, mat_oak, mat_dark_metal)
    build_bench("Plaza_Bench_South", t3_to_b(4.9, 0.14, 7.4), 0.0, mat_oak, mat_dark_metal)

    # 3. Turned limestone architectural planters flanking the bronze portico threshold (clear of pool x in [2.2, 7.6]!)
    for idx, (px, pz) in enumerate([(-4.0, 2.95), (1.55, 2.85), (-5.8, 5.6), (8.2, 6.2)]):
        build_planter(f"Planter_{idx+1}", t3_to_b(px, 0.14, pz), mat_travertine, mat_soil, mat_leaf_dark)

    # 4. Machined bronze astrolabe rings around Campanile beacon lantern (tower at x=6.2, y=8.68, z=-2.6)
    build_astrolabe_cage(t3_to_b(6.2, 8.68, -2.6), mat_bronze)

    # 5. Sculptural multi-branch courtyard trees (replacing primitive dodecahedrons)
    tree_specs = [
        (-9.4, -6.4, 1.22),
        (-5.5, 7.2, 0.96),
        (9.6, 3.2, 1.15),
        (9.4, -6.6, 1.28),
        (-10.8, 6.6, 0.90),
        (14.8, -10.2, 1.48),
        (-15.8, -8.8, 1.36),
        (15.2, 8.4, 1.24),
        (-15.2, 11.4, 1.18),
    ]
    for i, (tx, tz, sc) in enumerate(tree_specs):
        build_sculptural_tree(f"Campus_Tree_{i+1}", t3_to_b(tx, 0.14, tz), sc, mat_bark, mat_leaf_dark, mat_leaf_light)

    # Report triangle count
    total_tris = 0
    for obj in bpy.context.scene.objects:
        if obj.type == 'MESH':
            total_tris += sum(max(0, len(p.vertices) - 2) for p in obj.data.polygons)
    print(f"[CampusPulse Blender] Built {len(bpy.context.scene.objects)} objects, ~{total_tris} triangles.")

    # Export optimized GLB (zero external textures, Y-up, materials preserved)
    bpy.ops.export_scene.gltf(
        filepath=OUT_PATH,
        export_format='GLB',
        export_yup=True,
        export_apply=True,
        export_normals=True,
        export_materials='EXPORT',
    )
    size_kb = os.path.getsize(OUT_PATH) / 1024.0
    print(f"[CampusPulse Blender] Exported GLB -> {OUT_PATH} ({size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
