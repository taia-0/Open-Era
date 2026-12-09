"""
Chart art for one island, built in Blender from the atlas and rendered flat.

    blender -b --factory-startup --python tools/blender/island.py -- <spec.json> <out-dir>

`tools/blender/islands.mjs` writes the spec (the island's resolved atlas map,
its biome palette and the style) and runs this script; it then inks and traces
the two renders this script writes:

    <id>-colour.png   palette fills, two tones per part, no antialiasing
    <id>-id.png       part ids: R,G = object index (low, high), B = ink group

Both are 600 x 400 art px at SS times the resolution, framed like the chart's
island artboards: the island's centre is the frame's centre, and one art px is
`island.width / 600` world units. The land follows the atlas coastline on the
same scale as the chart's silhouette (`silhouette` in app/world.luau): coast
multiplier 1 lies 0.46 of the art's width from the centre.

Plan coordinates are art px with +Y north (the atlas's y runs down, so it is
negated) and Z up. The camera is orthographic, looking north and down at the
style's elevation, lit from the upper left as the island maps are.
"""

import bpy
import bmesh
import json
import math
import random
import sys
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)

argv = sys.argv[sys.argv.index("--") + 1:]
SPEC = json.load(open(argv[0]))
OUT = argv[1]

ART_W, ART_H = 600, 400
STYLE = SPEC["style"]
SS = STYLE["ss"]
MAP = SPEC["map"]
MAP_W, MAP_H = MAP["size"]["width"], MAP["size"]["height"]
S = 0.46 * ART_W / (MAP_W * 0.42)  # art px per local map unit
PAL = SPEC["palette"]
RANDOM = random.Random(SPEC["seed"])


# --------------------------------------------------------------------------
# The coastline, as the chart draws it.

def coast_radius(angle):
    """Local units from the map centre to the shore at a bearing (y down)."""
    samples = MAP["coast"]
    n = len(samples)
    turns = (angle / (2 * math.pi)) % 1.0
    exact = turns * n
    lower = int(math.floor(exact)) % n
    upper = (lower + 1) % n
    t = exact - math.floor(exact)
    multiplier = samples[lower] * (1 - t) + samples[upper] * t
    rx, ry = MAP_W * 0.42, MAP_H * 0.42
    c, s = math.cos(angle), math.sin(angle)
    elliptical = (rx * ry) / math.sqrt((ry * c) ** 2 + (rx * s) ** 2)
    index = SPEC["index"]
    ragged = 1 + 0.035 * math.sin(angle * 7 + index) + 0.02 * math.sin(angle * 13 + index * 2)
    return elliptical * multiplier * ragged


def to_plan(x, y):
    return ((x - MAP_W / 2) * S, -(y - MAP_H / 2) * S)


def to_local(px, py):
    return (px / S + MAP_W / 2, -py / S + MAP_H / 2)


def shore_fraction(px, py):
    x, y = to_local(px, py)
    dx, dy = x - MAP_W / 2, y - MAP_H / 2
    return math.hypot(dx, dy) / coast_radius(math.atan2(dy, dx))


def smooth(edge0, edge1, value):
    if edge0 == edge1:
        return 0.0 if value < edge0 else 1.0
    t = min(1.0, max(0.0, (value - edge0) / (edge1 - edge0)))
    return t * t * (3 - 2 * t)


# --------------------------------------------------------------------------
# Terrain: the atlas patches, in plan px.

TERRAIN = []
for patch in MAP["terrain"]:
    px, py = to_plan(patch["x"], patch["y"])
    TERRAIN.append({"kind": patch["kind"], "x": px, "y": py, "r": patch["radius"] * S})

SITES = []
for site in MAP["sites"]:
    px, py = to_plan(site["x"], site["y"])
    SITES.append({"kind": site["kind"], "name": site["name"], "x": px, "y": py, "r": site["radius"] * S})

# Where ships lie on the chart: `chartDock` (0.16w, 0.22w from the centre).
DOCK = (0.16 * ART_W, -0.22 * ART_W)
HARBOUR = None
if SPEC["settled"]:
    HARBOUR = {"x": DOCK[0], "y": DOCK[1] - 0.05 * ART_W, "rx": 0.06 * ART_W * 0.8, "ry": 0.08 * ART_W * 0.8}

H_LAND = STYLE["land"]
# The cliff stands at CLIFF_TOP of the shore radius; sand runs from its foot
# out to between 0.92 and 0.97, wider where the atlas has a beach.
CLIFF_TOP, CLIFF_FOOT = 0.9, 0.905


def apron(angle):
    """How far the sand reaches at a bearing, as a fraction of the shore."""
    wave = 0.5 + 0.3 * math.sin(angle * 5 + SPEC["index"]) + 0.2 * math.sin(angle * 11 + 2.1)
    return 0.92 + 0.05 * wave


def in_harbour(px, py, grow=1.0):
    if HARBOUR is None:
        return 0.0
    nx = (px - HARBOUR["x"]) / (HARBOUR["rx"] * grow)
    ny = (py - HARBOUR["y"]) / (HARBOUR["ry"] * grow)
    return 1.0 - smooth(0.7, 1.0, math.sqrt(nx * nx + ny * ny))


def beach_weight(px, py):
    weight = 0.0
    for patch in TERRAIN:
        if patch["kind"] != "beach":
            continue
        d = math.hypot(px - patch["x"], py - patch["y"])
        weight = max(weight, 1.0 - smooth(patch["r"] * 0.9, patch["r"] * 1.6, d))
    return weight


def relief(px, py):
    """Height above the plateau, and the patch that contributes most."""
    total, kind, most = 0.0, None, 0.8
    for patch in TERRAIN:
        d = math.hypot(px - patch["x"], py - patch["y"])
        r = patch["r"]
        if patch["kind"] == "hill":
            h = STYLE["hill"] * r * math.exp(-((d / (r * 0.5)) ** 2))
        elif patch["kind"] == "mountain":
            h = STYLE["mountain"] * r * max(0.0, 1.0 - d / (r * 1.1)) ** 1.35
        elif patch["kind"] == "caldera":
            ring = math.exp(-(((d - r * 0.55) / (r * 0.28)) ** 2))
            h = STYLE["mountain"] * 0.6 * r * ring
        elif patch["kind"] == "marsh":
            h = -1.2 * (1.0 - smooth(r * 0.6, r, d))
        else:
            h = 0.0
        if abs(h) > most:
            kind, most = patch["kind"], abs(h)
        total += h
    return total, kind


def height(px, py):
    k = shore_fraction(px, py)
    beach = beach_weight(px, py)
    # A cliff at the land's edge, a sand apron below it.
    if k <= CLIFF_TOP:
        cliff = H_LAND
    elif k <= CLIFF_FOOT:
        cliff = H_LAND + (2.0 - H_LAND) * (k - CLIFF_TOP) / (CLIFF_FOOT - CLIFF_TOP)
    else:
        cliff = 2.0 * (1.0 - smooth(CLIFF_FOOT, 0.97, k)) + 0.2
    # Where the atlas has a beach, the land runs down to the sea instead.
    ramp = H_LAND * (1.0 - smooth(0.6, 0.92, k)) + 0.2
    z = cliff * (1 - beach) + ramp * beach
    bump, _ = relief(px, py)
    z += bump * (1.0 - smooth(0.7, 0.86, k))
    # The harbour: a basin with steep, smooth banks.
    if HARBOUR is not None:
        nx = (px - HARBOUR["x"]) / HARBOUR["rx"]
        ny = (py - HARBOUR["y"]) / HARBOUR["ry"]
        carve = 1.0 - smooth(0.7, 1.45, math.sqrt(nx * nx + ny * ny))
        z = z * (1 - carve) - 1.5 * carve
    return z


# --------------------------------------------------------------------------
# Materials: two (or three) tones by the light, and an id for the ink.

def linear(hex_colour):
    value = hex_colour.lstrip("#")
    out = []
    for i in (0, 2, 4):
        c = int(value[i:i + 2], 16) / 255.0
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)


LIGHT = Vector(STYLE["light"]).normalized()

MODE = bpy.data.node_groups.new("RenderMode", "ShaderNodeTree")
MODE.interface.new_socket("Mode", in_out="OUTPUT", socket_type="NodeSocketFloat")
mode_out = MODE.nodes.new("NodeGroupOutput")
mode_value = MODE.nodes.new("ShaderNodeValue")
mode_value.outputs[0].default_value = 0.0
MODE.links.new(mode_value.outputs[0], mode_out.inputs[0])

MATERIALS = {}


def material(name, tones, group, thresholds=None):
    """tones: [colour] or [lit, shade] or [lit, mid, shade]."""
    if name in MATERIALS:
        return MATERIALS[name]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    emit = nodes.new("ShaderNodeEmission")
    links.new(emit.outputs[0], out.inputs[0])
    geometry = nodes.new("ShaderNodeNewGeometry")
    light = nodes.new("ShaderNodeCombineXYZ")
    for i, axis in enumerate("XYZ"):
        light.inputs[axis].default_value = LIGHT[i]
    dot = nodes.new("ShaderNodeVectorMath")
    dot.operation = "DOT_PRODUCT"
    links.new(geometry.outputs["Normal"], dot.inputs[0])
    links.new(light.outputs[0], dot.inputs[1])
    colour = None
    if len(tones) == 1:
        rgb = nodes.new("ShaderNodeRGB")
        rgb.outputs[0].default_value = linear(tones[0])
        colour = rgb.outputs[0]
    else:
        ramp = nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.interpolation = "CONSTANT"
        stops = thresholds or STYLE["thresholds"][str(len(tones))]
        elements = ramp.color_ramp.elements
        # Darkest first: the ramp runs from dot -1 (away) to 1 (toward the light).
        ordered = list(reversed(tones))
        elements[0].position = 0.0
        elements[0].color = linear(ordered[0])
        elements[1].position = (stops[0] + 1) / 2
        elements[1].color = linear(ordered[1])
        if len(ordered) == 3:
            third = elements.new((stops[1] + 1) / 2)
            third.color = linear(ordered[2])
        remap = nodes.new("ShaderNodeMath")
        remap.operation = "MULTIPLY_ADD"
        remap.inputs[1].default_value = 0.5
        remap.inputs[2].default_value = 0.5
        links.new(dot.outputs["Value"], remap.inputs[0])
        links.new(remap.outputs[0], ramp.inputs[0])
        colour = ramp.outputs[0]
    # The id: object index split over R and G, the ink group in B, as bytes.
    info = nodes.new("ShaderNodeObjectInfo")
    low = nodes.new("ShaderNodeMath")
    low.operation = "FLOORED_MODULO"
    low.inputs[1].default_value = 256
    links.new(info.outputs["Object Index"], low.inputs[0])
    high = nodes.new("ShaderNodeMath")
    high.operation = "DIVIDE"
    high.inputs[1].default_value = 256
    links.new(info.outputs["Object Index"], high.inputs[0])
    high_floor = nodes.new("ShaderNodeMath")
    high_floor.operation = "FLOOR"
    links.new(high.outputs[0], high_floor.inputs[0])
    bytes_ = []
    for socket in (low.outputs[0], high_floor.outputs[0]):
        scale = nodes.new("ShaderNodeMath")
        scale.operation = "DIVIDE"
        scale.inputs[1].default_value = 255
        links.new(socket, scale.inputs[0])
        bytes_.append(scale.outputs[0])
    ident = nodes.new("ShaderNodeCombineColor")
    links.new(bytes_[0], ident.inputs[0])
    links.new(bytes_[1], ident.inputs[1])
    ident.inputs[2].default_value = group / 255.0
    mode = nodes.new("ShaderNodeGroup")
    mode.node_tree = MODE
    mix = nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    links.new(mode.outputs[0], mix.inputs["Factor"])
    links.new(colour, mix.inputs[6])
    links.new(ident.outputs[0], mix.inputs[7])
    links.new(mix.outputs[2], emit.inputs["Color"])
    MATERIALS[name] = mat
    return mat


def biome_materials():
    p = PAL
    m = {
        "sand": material("sand", [p["sand"], p["wetSand"]], 1),
        "cliff": material("cliff", [p["rockLit"], p["rock"], p["rockShade"]], 2, STYLE["cliff_thresholds"]),
        "land": material("land", [p["land"], p["landEdge"]], 3),
        "meadow": material("meadow", [p["meadow"], p["meadowDark"]], 3),
        "hill": material("hill", [p["hill"], p["hillShade"]], 3),
        "marsh": material("marsh", [p["meadowDark"], p["tuft"]], 3),
        "peak": material("peak", [p["rockLit"], p["rock"], p["rockShade"]], 4),
        "snow": material("snow", [p["ground"], p["groundShade"]], 4),
        "water": material("water", [p["water"]], 5),
    }
    return m


MAT = biome_materials()


# --------------------------------------------------------------------------
# The land: a polar mesh on the coastline, dense at the cliff.

def build_land():
    steps = STYLE["angles"]
    plateau = [i / STYLE["rings"] * 0.88 for i in range(1, STYLE["rings"] + 1)] + [0.89, CLIFF_TOP, CLIFF_FOOT]
    outer = [0.25, 0.5, 0.75, 1.0]  # of the way from the cliff's foot to the sand's reach
    # Columns in the cliff: the cliff's rings step in and out by bearing, so
    # its faces turn to and from the light.
    jitter = [RANDOM.uniform(-1, 1) * STYLE["columns"] for _ in range(steps)]
    mesh = bpy.data.meshes.new("land")
    bm = bmesh.new()
    centre = bm.verts.new((0.0, 0.0, height(0.0, 0.0)))
    grid = []
    for ring in range(len(plateau) + len(outer)):
        row = []
        for i in range(steps):
            angle = i / steps * 2 * math.pi
            # No columns where the harbour cuts the cliff: its banks stay smooth.
            rim = coast_radius(angle) * CLIFF_TOP
            calm = 1.0 - in_harbour(*to_plan(MAP_W / 2 + math.cos(angle) * rim, MAP_H / 2 + math.sin(angle) * rim), 2.2)
            if ring < len(plateau):
                k = plateau[ring]
                if k >= 0.89:
                    k += jitter[i] * calm
            else:
                k = CLIFF_FOOT + jitter[i] * calm + (apron(angle) - CLIFF_FOOT) * outer[ring - len(plateau)]
            r = coast_radius(angle) * k
            x, y = MAP_W / 2 + math.cos(angle) * r, MAP_H / 2 + math.sin(angle) * r
            px, py = to_plan(x, y)
            # Heights by ring, not by the jittered radius, so each column is
            # a clean vertical face.
            z = height(px, py) if ring < len(plateau) - 2 else None
            if z is None:
                base = to_plan(MAP_W / 2 + math.cos(angle) * coast_radius(angle) * (plateau[-2] - 0.001 if ring == len(plateau) - 2 else CLIFF_FOOT + 0.001),
                               MAP_H / 2 + math.sin(angle) * coast_radius(angle) * (plateau[-2] - 0.001 if ring == len(plateau) - 2 else CLIFF_FOOT + 0.001))
                z = height(*base) if ring < len(plateau) else height(px, py)
            row.append(bm.verts.new((px, py, z)))
        grid.append(row)
    for i in range(steps):
        j = (i + 1) % steps
        bm.faces.new((centre, grid[0][j], grid[0][i]))
    for ring in range(len(grid) - 1):
        a, b = grid[ring], grid[ring + 1]
        for i in range(steps):
            j = (i + 1) % steps
            bm.faces.new((a[i], a[j], b[j], b[i]))
    bm.normal_update()
    order = ["sand", "cliff", "land", "meadow", "hill", "marsh", "peak", "snow"]
    for face in bm.faces:
        c = face.calc_center_median()
        k = shore_fraction(c.x, c.y)
        bump, kind = relief(c.x, c.y)
        if face.normal.z < STYLE["cliff_slope"]:
            name = "cliff"
        elif c.z < 2.4 or (beach_weight(c.x, c.y) > 0.5 and k > 0.8):
            name = "sand"
        elif kind in ("mountain", "caldera") and bump > STYLE["peak_from"] * H_LAND:
            name = "snow" if PAL.get("peakSnow") and bump > 2.6 * STYLE["peak_from"] * H_LAND else "peak"
        elif kind == "marsh":
            name = "marsh"
        else:
            name = "land"
        face.material_index = order.index(name)
        face.smooth = name in ("hill", "peak", "snow", "land", "meadow")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("land", mesh)
    for name in order:
        mesh.materials.append(MAT[name])
    bpy.context.collection.objects.link(obj)
    obj.pass_index = 1
    return obj


def build_harbour_water():
    """The harbour's water, inside the coast only: outside it is the chart's sea."""
    if HARBOUR is None:
        return
    cell = 1.0
    verts, faces = [], []
    x0, x1 = HARBOUR["x"] - HARBOUR["rx"] * 1.3, HARBOUR["x"] + HARBOUR["rx"] * 1.3
    y0, y1 = HARBOUR["y"] - HARBOUR["ry"] * 1.3, HARBOUR["y"] + HARBOUR["ry"] * 1.3
    y = y0
    while y < y1:
        x = x0
        while x < x1:
            cx, cy = x + cell / 2, y + cell / 2
            lx, ly = to_local(cx, cy)
            angle = math.atan2(ly - MAP_H / 2, lx - MAP_W / 2)
            if in_harbour(cx, cy) > 0.35 and shore_fraction(cx, cy) < apron(angle):
                n = len(verts)
                verts += [(x, y, 0.4), (x + cell, y, 0.4), (x + cell, y + cell, 0.4), (x, y + cell, 0.4)]
                faces.append((n, n + 1, n + 2, n + 3))
            x += cell
        y += cell
    mesh = bpy.data.meshes.new("harbour")
    mesh.from_pydata(verts, [], faces)
    mesh.validate()
    water = bpy.data.objects.new("harbour", mesh)
    bpy.context.collection.objects.link(water)
    mesh.materials.append(MAT["water"])
    water.pass_index = 2


# --------------------------------------------------------------------------
# Props: trees, houses, the sites. Each prop is its own object, so the ink
# rings every one.

NEXT_INDEX = [10]
PLACED = []  # (x, y, r) already used


def index():
    NEXT_INDEX[0] += 1
    return NEXT_INDEX[0]


def join(objects, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bpy.ops.object.join()
    joined = bpy.context.object
    joined.name = name
    joined.pass_index = index()
    return joined


def shade_smooth(obj):
    for poly in obj.data.polygons:
        poly.use_smooth = True


def tree(x, y, size, conifer):
    z = height(x, y)
    parts = []
    trunk_h = size * 0.45
    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=size * 0.16, depth=trunk_h, location=(x, y, z + trunk_h / 2))
    trunk = bpy.context.object
    trunk.data.materials.append(material("trunk", [PAL["wood"], PAL["woodShade"]], 6))
    parts.append(trunk)
    leaf = material("leaf", [PAL["treeLit"], PAL["tree"], PAL["canopy"]], 7)
    if conifer:
        for tier, (radius, depth, lift) in enumerate(((1.0, 1.25, 0.3), (0.72, 1.0, 0.95))):
            bpy.ops.mesh.primitive_cone_add(vertices=10, radius1=size * radius, depth=size * depth,
                                            location=(x, y, z + trunk_h + size * lift))
            cone = bpy.context.object
            cone.data.materials.append(leaf)
            parts.append(cone)
    else:
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=size,
                                             location=(x, y, z + trunk_h + size * 0.8))
        crown = bpy.context.object
        crown.scale = (1.0, 1.0, 0.86)
        crown.data.materials.append(leaf)
        shade_smooth(crown)
        parts.append(crown)
    return join(parts, "tree")


def house(x, y, w, d, h, roof_h, angle):
    z = height(x, y)
    wall = material("wall", [PAL["wall"], PAL["wallShade"]], 8)
    roof = material("roof", [PAL["roof"], PAL["roofShade"]], 9)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, h / 2))
    body = bpy.context.object
    body.scale = (w, d, h)
    body.data.materials.append(wall)
    # A gable roof: a triangular prism along the house's width.
    mesh = bpy.data.meshes.new("roof")
    hw, hd, eave = w / 2 + 0.8, d / 2 + 0.8, h
    verts = [(-hw, -hd, eave), (hw, -hd, eave), (hw, 0, eave + roof_h), (-hw, 0, eave + roof_h),
             (-hw, hd, eave), (hw, hd, eave)]
    faces = [(0, 1, 2, 3), (3, 2, 5, 4), (0, 3, 4), (1, 5, 2), (0, 4, 5, 1)]
    mesh.from_pydata(verts, [], faces)
    top = bpy.data.objects.new("roof", mesh)
    bpy.context.collection.objects.link(top)
    mesh.materials.append(roof)
    built = join([body, top], "house")
    # The joined house keeps the walls' origin, half their height up.
    built.location = (x, y, z - 0.5 + h / 2)
    built.rotation_euler = (0, 0, angle)
    return built


def tower(x, y, radius, h, cap_colour, cap_shade):
    z = height(x, y)
    wall = material("wall", [PAL["wall"], PAL["wallShade"]], 8)
    bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=radius, depth=h, location=(x, y, z + h / 2))
    body = bpy.context.object
    body.data.materials.append(wall)
    shade_smooth(body)
    bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=radius * 0.8, depth=radius * 1.2,
                                        location=(x, y, z + h + radius * 0.6))
    lamp = bpy.context.object
    lamp.data.materials.append(material("lamp", [cap_colour, cap_shade], 10))
    shade_smooth(lamp)
    bpy.ops.mesh.primitive_cone_add(vertices=14, radius1=radius * 1.1, depth=radius * 1.1,
                                    location=(x, y, z + h + radius * 1.75))
    cap = bpy.context.object
    cap.data.materials.append(material("roof", [PAL["roof"], PAL["roofShade"]], 9))
    shade_smooth(cap)
    return join([body, lamp, cap], "tower")


def ruin(x, y, size):
    z = height(x, y)
    stone = material("stone", [PAL["rockLit"], PAL["rock"], PAL["rockShade"]], 11)
    parts = []
    for dx, dy, w, d, h in ((-0.5, 0, 0.25, 1.4, 1.1), (0.55, 0.1, 0.25, 1.1, 0.7), (0, 0.65, 1.2, 0.25, 0.5)):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(x + dx * size, y + dy * size, z + h * size / 2))
        block = bpy.context.object
        block.scale = (w * size, d * size, h * size)
        block.data.materials.append(stone)
        parts.append(block)
    return join(parts, "ruin")


def tent(x, y, size, angle):
    z = height(x, y)
    cloth = material("cloth", [PAL["wall"], PAL["wallShade"]], 12)
    mesh = bpy.data.meshes.new("tent")
    w, d, h = size * 1.2, size, size * 0.9
    verts = [(-w / 2, -d / 2, 0), (w / 2, -d / 2, 0), (w / 2, d / 2, 0), (-w / 2, d / 2, 0), (-w / 2, 0, h), (w / 2, 0, h)]
    faces = [(0, 1, 5, 4), (3, 4, 5, 2), (0, 4, 3), (1, 2, 5)]
    mesh.from_pydata(verts, [], faces)
    obj = bpy.data.objects.new("tent", mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.append(cloth)
    obj.location = (x, y, z)
    obj.rotation_euler = (0, 0, angle)
    obj.pass_index = index()
    return obj


def pool(x, y, size):
    z = height(x, y)
    bpy.ops.mesh.primitive_circle_add(vertices=24, radius=size, fill_type="NGON", location=(x, y, z + 0.15))
    obj = bpy.context.object
    obj.scale = (1.0, 0.75, 1.0)
    obj.data.materials.append(material("pool", [PAL["waterLit"]], 13))
    obj.pass_index = index()
    return obj


def dock():
    if HARBOUR is None:
        return
    wood = material("dock", [PAL["wood"], PAL["woodShade"]], 14)
    x, y = DOCK
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y - 6, 1.6))
    deck = bpy.context.object
    deck.scale = (5.0, 26.0, 1.2)
    deck.data.materials.append(wood)
    deck.pass_index = index()


def free(x, y, r):
    if shore_fraction(x, y) > 0.8 or in_harbour(x, y, 1.5) > 0:
        return False
    for px, py, pr in PLACED:
        if math.hypot(x - px, y - py) < r + pr:
            return False
    return True


def scatter_trees():
    conifer = PAL.get("conifer", False)
    mixed = PAL.get("mixedTrees", False)
    size = STYLE["tree"]
    count = 0
    # Forests first, densely; then a few lone trees on open land.
    for patch in TERRAIN:
        if patch["kind"] != "forest":
            continue
        clumps = int(STYLE["forest_density"] * patch["r"] ** 2 / (size * 2.8) ** 2) + 1
        for _ in range(clumps * 3):
            if clumps <= 0:
                break
            a = RANDOM.uniform(0, 2 * math.pi)
            d = patch["r"] * math.sqrt(RANDOM.random())
            cx, cy = patch["x"] + math.cos(a) * d, patch["y"] + math.sin(a) * d * 0.85
            if not free(cx, cy, size * 0.9):
                continue
            clumps -= 1
            members = []
            for _ in range(RANDOM.choice((2, 3, 3, 4))):
                for _ in range(8):
                    x, y = cx + RANDOM.uniform(-1, 1) * size * 0.9, cy + RANDOM.uniform(-1, 1) * size * 0.7
                    if all(math.hypot(x - mx, y - my) > size * 0.85 for mx, my in members):
                        members.append((x, y))
                        break
            # Back to front, so the ink between overlapping trees reads.
            for x, y in sorted(members, key=lambda m: -m[1]):
                tree(x, y, size * RANDOM.uniform(0.85, 1.15), conifer and not (mixed and RANDOM.random() < 0.3))
                count += 1
            PLACED.append((cx, cy, size * 1.2))
    lone = 0
    for _ in range(STYLE["lone_trees"] * 12):
        if lone >= STYLE["lone_trees"]:
            break
        x, y = RANDOM.uniform(-260, 260), RANDOM.uniform(-180, 180)
        s = size * RANDOM.uniform(0.8, 1.0)
        bump, kind = relief(x, y)
        if kind in ("mountain", "caldera", "marsh") or beach_weight(x, y) > 0.3:
            continue
        if not free(x, y, s * 2.2):
            continue
        PLACED.append((x, y, s * 1.4))
        tree(x, y, s, conifer and not (mixed and RANDOM.random() < 0.3))
        lone += 1


def build_sites():
    hs = STYLE["house"]
    for site in SITES:
        x, y, r = site["x"], site["y"], site["r"]
        if site["kind"] == "settlement":
            # A town: rows of houses round a square, the biggest by the water.
            placed = 0
            for ring_r, n in ((0.0, 1), (hs * 1.35, 5), (hs * 2.4, 8)):
                for i in range(n):
                    a = i / max(1, n) * 2 * math.pi + ring_r * 0.01
                    hx, hy = x + math.cos(a) * ring_r, y + math.sin(a) * ring_r * 0.8
                    if not free(hx, hy, hs * 0.55):
                        continue
                    PLACED.append((hx, hy, hs * 0.7))
                    scale = RANDOM.uniform(0.85, 1.1) * (1.25 if ring_r == 0 else 1.0)
                    turn = math.pi / 2 if RANDOM.random() < 0.25 else 0.0
                    house(hx, hy, hs * scale, hs * 0.7 * scale, hs * 0.46 * scale, hs * 0.4 * scale,
                          turn + RANDOM.uniform(-0.08, 0.08))
                    placed += 1
        elif site["kind"] == "lookout":
            if SPEC["settled"] and site["name"].lower().startswith("the lantern"):
                PLACED.append((x, y, hs * 0.8))
                tower(x, y, hs * 0.36, hs * 2.4, PAL.get("fire", "#E8823A"), PAL.get("accent", "#E2B040"))
            elif free(x, y, hs * 0.4):
                PLACED.append((x, y, hs * 0.6))
                tower(x, y, hs * 0.26, hs * 1.3, PAL["wood"], PAL["woodShade"])
        elif site["kind"] == "ruin" and free(x, y, hs * 0.5):
            PLACED.append((x, y, hs * 0.9))
            ruin(x, y, hs * 0.75)
        elif site["kind"] == "camp" and free(x, y, hs * 0.5):
            PLACED.append((x, y, hs * 0.8))
            # End on to the viewer, so they read as tents.
            tent(x, y, hs * 0.7, math.pi / 2 + RANDOM.uniform(-0.3, 0.3))
            tent(x + hs * 0.8, y - hs * 0.3, hs * 0.55, math.pi / 2 + RANDOM.uniform(-0.3, 0.3))
        elif site["kind"] == "spring" and free(x, y, hs * 0.4):
            PLACED.append((x, y, hs * 0.6))
            pool(x, y, hs * 0.45)


# --------------------------------------------------------------------------
# Scene, camera, renders.

def camera():
    elevation = math.radians(STYLE["elevation"])
    tilt = math.pi / 2 - elevation
    data = bpy.data.cameras.new("chart")
    data.type = "ORTHO"
    data.ortho_scale = ART_W
    data.clip_start = 1
    data.clip_end = 5000
    cam = bpy.data.objects.new("chart", data)
    bpy.context.collection.objects.link(cam)
    distance = 2000
    cam.location = (0, -math.sin(tilt) * distance, math.cos(tilt) * distance)
    cam.rotation_euler = (tilt, 0, 0)
    bpy.context.scene.camera = cam
    # The frame is centred on the island's ground, not on sea level.
    cam.location.z += H_LAND * 0.5


def render(path, mode):
    scene = bpy.context.scene
    mode_value.outputs[0].default_value = float(mode)
    scene.view_settings.view_transform = "Raw" if mode else "Standard"
    scene.view_settings.look = "None"
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def main():
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 1
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 0
    scene.cycles.filter_width = 0.01
    scene.cycles.seed = 0
    scene.render.dither_intensity = 0.0
    scene.render.film_transparent = True
    scene.render.resolution_x = ART_W * SS
    scene.render.resolution_y = ART_H * SS
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"
    scene.display_settings.display_device = "sRGB"
    scene.world = bpy.data.worlds.new("none")
    camera()
    build_land()
    build_harbour_water()
    dock()
    build_sites()
    scatter_trees()
    render(f"{OUT}/{SPEC['id']}-colour.png", 0)
    render(f"{OUT}/{SPEC['id']}-id.png", 1)
    print("ISLAND", SPEC["id"], "objects", len(bpy.data.objects))


main()
