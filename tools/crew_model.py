"""Builds the race crew in Blender and saves them as public/crew.glb.

  python tools/crew_model.py <folder with MakeHuman's model, see crew_body.py> public/crew.glb

Crew (holding an umbrella), Starter (on the starter's stand), Tower (the stand itself) and
Tower_flag (the flag in her hand, which the game swings). Bodies and faces come from MakeHuman (CC0). Hair,
clothes, umbrella and stand are made here. Names ending in _sun wear a T-shirt and shorts, _far has fewer triangles. The clothes are simulated, so that they fall into real folds.
Everything is worked out with y up and the face towards +z, as in the game. Sizes are metres.
"""
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from crew_body import Source, frame, spin, unit

ARGS = [a for a in sys.argv[1:] if a != "--"]
S = Source(ARGS[0]); OUT = ARGS[1] if len(ARGS) > 1 else None
ONLY = ARGS[2].split(",") if len(ARGS) > 2 else None          # for a quick look at a few of them
F = "macrodetails/"
UP = np.array((0, 1.0, 0))

# ---------------------------------------------------------------- what the models are made of
LOOKS = {  # colour, roughness, metalness
    "Suit": ((.75, .10, .02), .62, 0), "White": ((.80, .80, .78), .62, 0), "Black": ((.018, .018, .021), .62, 0), "Boots": ((.016, .015, .016), .32, 0),
    "Trousers": ((.012, .020, .055), .72, 0), "Skin": ((.52, .27, .17), .50, 0), "Eye": ((1, 1, 1), .22, 0), "Lash": ((.008, .006, .006), .6, 0),
    "Hair": ((.05, .024, .012), .38, 0), "Steel": ((.55, .56, .58), .35, .9), "Dark": ((.06, .065, .075), .6, 0),
}
def material(name):
    if name in bpy.data.materials: return bpy.data.materials[name]
    color, rough, metal = LOOKS[name]; m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree
    b = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED")
    tint = t.nodes.new("ShaderNodeVertexColor"); tint.layer_name = "Shade"
    mix = t.nodes.new("ShaderNodeMix"); mix.data_type = "RGBA"; mix.blend_type = "MULTIPLY"; mix.inputs[0].default_value = 1
    mix.inputs[7].default_value = (*color, 1); t.links.new(tint.outputs[0], mix.inputs[6]); t.links.new(mix.outputs[2], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = rough; b.inputs["Metallic"].default_value = metal
    return m

groups = {}
def normals_of(v, tris):
    n = np.zeros_like(v); c = np.cross(v[tris[:, 1]]-v[tris[:, 0]], v[tris[:, 2]]-v[tris[:, 0]])
    for k in range(3): np.add.at(n, tris[:, k], c)
    return n/np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
def triangles(faces):
    return np.array([(f[0], f[i], f[i+1]) for f in faces for i in range(1, len(f)-1)], int).reshape(-1, 3)
def add(group, mat, v, faces, shade=None, normal=None, flat=False):
    """Adds a piece. shade: how light or dark each point is, on top of the material's colour."""
    v = np.asarray(v, float); t = triangles(faces) if not isinstance(faces, np.ndarray) else faces
    if not len(t): return
    shade = np.ones((len(v), 3)) if shade is None else np.broadcast_to(np.asarray(shade, float).reshape(len(shade), -1), (len(v), 3))
    if flat: v, shade, normal, t = v[t].reshape(-1, 3), shade[t].reshape(-1, 3), None, np.arange(t.size).reshape(-1, 3)
    if normal is None: normal = normals_of(v, t)
    used, back = np.unique(t, return_inverse=True)
    groups.setdefault(group, []).append((mat, v[used], back.reshape(-1, 3), shade[used], normal[used]))

def both(group, mat, v, faces, gap=.0015, inside=1.0, **k):
    """A thin sheet with a front and a back."""
    v = np.asarray(v, float); t = triangles(faces); n = k.pop("normal", None); n = normals_of(v, t) if n is None else n
    add(group, mat, v, t, normal=n, **k); add(group, mat, v-n*gap, t[:, ::-1], normal=-n, shade=np.full((len(v), 1), inside))

def outward(v, faces, centre):
    """Turns a round shape's faces so that they look away from its middle."""
    v = np.asarray(v, float); n = normals_of(v, triangles(faces)); return faces if (n*(v-centre)).sum() > 0 else [g[::-1] for g in faces]

def rod(group, mat, a, b, r, n=8, r2=None):
    a, b = np.array(a, float), np.array(b, float); d = unit(b-a); s = unit(np.cross(d, (1, .1, .2))); q = np.cross(d, s); r2 = r if r2 is None else r2
    ring = [(np.cos(k*math.tau/n), np.sin(k*math.tau/n)) for k in range(n)]
    v = [c+(s*x+q*y)*w for c, w in ((a, r), (b, r2)) for x, y in ring]
    add(group, mat, v, [(i, (i+1) % n, n+(i+1) % n, n+i) for i in range(n)]+[tuple(range(n))[::-1], tuple(range(n, 2*n))])
def box(group, mat, size, at):
    x, y, z = (s/2 for s in size); v = [np.array((a*x, b*y, c*z))+at for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)]
    add(group, mat, v, [(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)], flat=True)

# ---------------------------------------------------------------- cutting a mesh along a line, for seams and panels
def cut(v, t, field, *extra):
    """Splits the triangles along field = 0. Returns points, triangles, which side each triangle is on, and extra values per point."""
    f = np.where(np.abs(field) < 1e-9, 1e-9, field); pts = [v, *extra]; new = {}; n = len(v); add_a, add_b, add_k = [], [], []
    def mid(a, b):
        key = (min(a, b), max(a, b))
        if key not in new:
            new[key] = n+len(new); add_a.append(a); add_b.append(b); add_k.append(f[a]/(f[a]-f[b]))
        return new[key]
    out, side, origin = [], [], []
    for i, tri in enumerate(t):
        s = f[tri] > 0
        if s.all() or not s.any(): out.append(tuple(tri)); side.append(s[0]); origin.append(i); continue
        k = next(k for k in range(3) if s[k] != s[(k+1) % 3] and s[k] != s[(k+2) % 3]); a, b, c = tri[k], tri[(k+1) % 3], tri[(k+2) % 3]
        p, q = mid(a, b), mid(a, c)
        out += [(a, p, q), (p, b, c), (p, c, q)]; side += [s[k], not s[k], not s[k]]; origin += [i]*3
    if new:
        a, b, k = np.array(add_a), np.array(add_b), np.array(add_k)[:, None]
        pts = [np.vstack([x, x[a]*(1-k)+x[b]*k]) for x in pts]
    return pts[0], np.array(out), np.array(side), np.array(origin), pts[1:]
def outline(t):
    """The open edges of a mesh, as closed lines of points."""
    edges = {}
    for a, b, c in t:
        for e in ((a, b), (b, c), (c, a)): edges[e] = 1
    nxt = {b: a for a, b in edges if (b, a) not in edges}; lines = []
    while nxt:
        a = next(iter(nxt)); line = []
        while a in nxt: line.append(a); a = nxt.pop(a)
        if len(line) > 5: lines.append(line)
    return lines

# ---------------------------------------------------------------- clothes
def new_mesh(scene, name, v, faces):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(p) for p in v], [], [tuple(f) for f in faces]); o = bpy.data.objects.new(name, me); scene.collection.objects.link(o); return o
def animate(o, shapes, frames):
    """Moves a mesh through a few shapes, one after the other."""
    o.shape_key_add(name="Basis")
    for i, v in enumerate(shapes[1:], 1):
        k = o.shape_key_add(name=str(i)); k.data.foreach_set("co", v.ravel())
        for at, value in ((i-1, 0), (i, 1), (i+1, 0)):
            if at < len(shapes): k.value = value; k.keyframe_insert("value", frame=1+at*frames/(len(shapes)-1))
    key = o.data.shape_keys
    try: curves = key.animation_data.action.fcurves
    except AttributeError: curves = [c for l in key.animation_data.action.layers for s in l.strips for b in s.channelbags for c in b.fcurves]
    for c in curves:
        for p in c.keyframe_points: p.interpolation = "LINEAR"

def thin(v, t, keep, ratio, *values):
    """Fewer triangles where keep is 0. The new points take their colour and their normal from the old surface, so it still looks round."""
    scene = bpy.context.scene
    for o in list(scene.objects): bpy.data.objects.remove(o)
    used, back = np.unique(t, return_inverse=True); back = back.reshape(-1, 3); o = new_mesh(scene, "thin", v[used], back.tolist()); g = o.vertex_groups.new(name="g")
    for i, k in enumerate(keep[used]): g.add([i], float(1-k), "REPLACE")
    m = o.modifiers.new("d", "DECIMATE"); m.ratio = ratio; m.vertex_group = "g"; m.vertex_group_factor = 4; bpy.context.view_layer.update()
    me = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); me.calc_loop_triangles()
    w = np.array([x.co for x in me.vertices]); t2 = np.array([list(x.vertices) for x in me.loop_triangles]); old = BVHTree.FromPolygons([tuple(x) for x in v[used]], back.tolist()); out = [[] for _ in values]
    for x in w:
        at, _, i, _ = old.find_nearest(Vector(x)); a, b, c = v[used][back[i]]; e0, e1, e2 = b-a, c-a, np.array(at)-a; d00, d01, d11, d20, d21 = e0@e0, e0@e1, e1@e1, e2@e0, e2@e1; den = d00*d11-d01*d01 or 1
        q = (d11*d20-d01*d21)/den; r_ = (d00*d21-d01*d20)/den; k = np.clip((1-q-r_, q, r_), 0, 1); k /= k.sum()
        for l, val in zip(out, values): l.append(k@val[used][back[i]])
    own = normals_of(w, t2); out = [np.array(l) for l in out]; bad = (out[-1]*own).sum(1) < .5*np.linalg.norm(out[-1], axis=1); out[-1][bad] = own[bad]
    return w, t2, out

def drape(pieces, body_faces, rest, pose, move=26, settle=20):
    """Lets clothes fall while the body moves from standing straight into its pose.
    pieces: name -> (rest points, faces, how firmly each point is held, triangles wanted)."""
    scene = bpy.context.scene
    for o in list(scene.objects): bpy.data.objects.remove(o)
    scene.gravity = (0, -9.81, 0); scene.frame_start, scene.frame_end = 1, move+settle
    steps = [i/8 for i in range(9)]; used, back = np.unique(np.array([f+[f[-1]]*(4-len(f)) for f in body_faces]), return_inverse=True); back = back.reshape(-1, 4)
    body = new_mesh(scene, "body", rest[used], [tuple(dict.fromkeys(f)) for f in back.tolist()]); animate(body, [S.bend(rest, pose, t)[0][used] for t in steps], move)
    c = body.modifiers.new("Collision", "COLLISION"); body.collision.thickness_outer = .0025; body.collision.cloth_friction = 6; body.collision.damping = .4
    objects = {}
    for name, (points, faces, hold, wanted) in pieces.items():
        used = np.unique(np.concatenate(faces)); index = {p: i for i, p in enumerate(used)}; f = [[index[p] for p in q] for q in faces]
        o = new_mesh(scene, name, points[used], f); objects[name] = o
        for layer, pick in (("A", (0, 1)), ("B", (2, 2))):
            uv = o.data.uv_layers.new(name=layer).data
            for l in o.data.loops: uv[l.index].uv = points[used[l.vertex_index]][list(pick)]
        animate(o, [S.bend(points, pose, t)[0][used] for t in steps], move)
        g = o.vertex_groups.new(name="Hold")
        for i, p in enumerate(used): g.add([i], float(hold[p]), "REPLACE")
        m = o.modifiers.new("Fine", "SUBSURF"); m.levels = m.render_levels = 1; m.uv_smooth = "NONE"
        m = o.modifiers.new("Cloth", "CLOTH"); s = m.settings
        s.quality = 7; s.mass = .22; s.tension_stiffness = s.compression_stiffness = 18; s.shear_stiffness = 6; s.bending_stiffness = .35; s.air_damping = 1.5
        s.vertex_group_mass = "Hold"; s.pin_stiffness = 1; s.shrink_min = -.012
        m.collision_settings.collision_quality = 3; m.collision_settings.distance_min = .0025; m.collision_settings.use_self_collision = False
        m.point_cache.frame_start, m.point_cache.frame_end = 1, move+settle
        d = o.modifiers.new("Fewer", "DECIMATE"); d.ratio = min(1, wanted/(len(f)*8)); d.show_viewport = False
    for frame_number in range(1, move+settle+1):
        scene.frame_set(frame_number)
        if frame_number == move+settle:
            for o in objects.values(): o.modifiers["Fewer"].show_viewport = True
            bpy.context.view_layer.update()
    result = {}
    deps = bpy.context.evaluated_depsgraph_get()
    for name, o in objects.items():
        me = o.evaluated_get(deps).to_mesh(); me.calc_loop_triangles()
        v = np.empty(len(me.vertices)*3); me.vertices.foreach_get("co", v); v = v.reshape(-1, 3)
        t = np.empty(len(me.loop_triangles)*3, int); me.loop_triangles.foreach_get("vertices", t); t = t.reshape(-1, 3)
        corner = np.empty(len(me.loops), int); me.loops.foreach_get("vertex_index", corner); q = np.zeros_like(v)
        for layer, pick in (("A", (0, 1)), ("B", (2, 2))):
            uv = np.empty(len(me.loops)*2); me.uv_layers[layer].uv.foreach_get("vector", uv); uv = uv.reshape(-1, 2); q[corner[:], pick[0]] = uv[:, 0]
            if pick[1] != pick[0]: q[corner, pick[1]] = uv[:, 1]
        result[name] = (v, t, q)
    return result

# ---------------------------------------------------------------- one woman
def masks():
    out = {}
    for name in ("lips", "eyelids", "ears", "fingernails", "inside-mouth"):
        image = bpy.data.images.load(os.path.join(S.folder, "textures", f"mpfb_{name}.jpg")); w, h = image.size
        px = np.empty(w*h*4, np.float32); image.pixels.foreach_get(px); px = px.reshape(h, w, 4)[..., 0]
        uv = {}
        for f, c in zip(S.faces["body"], S.corners["body"]):
            for a, b in zip(f, c): uv[a] = b
        at = np.array(list(uv)); q = S.uv[[uv[a] for a in at]] % 1; m = np.zeros(len(S.base))
        m[at] = px[np.minimum((q[:, 1]*h).astype(int), h-1), np.minimum((q[:, 0]*w).astype(int), w-1)]; out[name] = m
    return out
MASK = masks()
smooth = lambda a, b, x: (lambda k: k*k*(3-2*k))(np.clip((x-a)/(b-a), 0, 1))

def woman(group, shape, pose_of, hair, seed, lift=(0, 0, 0), sun=False):
    """sun: a T-shirt and shorts instead of the jacket and trousers."""
    rng = np.random.default_rng(seed); p = S.shape(shape); J = {b: S.joint(p, S.bones[b]["head"]) for b in S.order}
    pose = pose_of(p, J); posed, B = S.bend(p, pose); SOLE = .019; lift = np.array(lift, float)+(0, SOLE, 0)
    put = lambda mat, v, f, **k: add(group, mat, np.asarray(v)+lift, f, **k)
    body = S.faces["body"]; B_all = np.unique(body); tights = S.faces["helper-tights"]
    head_at, _, head_turn = B["head"]; carry = lambda v: (np.asarray(v)-J["head"])@head_turn.T+head_at      # what sits on the head moves with it
    tree = lambda v, f: BVHTree.FromPolygons([tuple(x) for x in v], [tuple(int(i) for i in q) for q in f])
    rest_tree = tree(p, body)
    def off(tr, x):  # distance from a surface, below 0 inside
        at, n, _, _ = tr.find_nearest(Vector(x)); d = np.array(x)-np.array(at); s = np.linalg.norm(d); return (s if d@np.array(n) >= 0 else -s), np.array(n), np.array(at)

    # the arm at rest: its middle line, by distance from the body's middle
    arm_x = np.array([J["upperarm_l"][0], J["lowerarm_l"][0], J["hand_l"][0]]); arm = np.array([J["upperarm_l"], J["lowerarm_l"], J["hand_l"]])
    line = lambda x: np.stack([np.interp(np.abs(x), arm_x, arm[:, k]) for k in (1, 2)], -1)
    fore = unit(arm[2]-arm[1]); fore_len = np.linalg.norm(arm[2]-arm[1])
    along_fore = lambda q: (np.abs(q[:, 0])-arm[1][0])*fore[0]+(q[:, 1]-arm[1][1])*fore[1]+(q[:, 2]-arm[1][2])*fore[2]
    hip, knee, ankle = J["thigh_l"], J["calf_l"], J["foot_l"]; leg = np.array([ankle, knee, hip])
    leg_line = lambda y: np.stack([np.interp(y, leg[:, 1], leg[:, k]) for k in (0, 2)], -1)
    HEM, NECK = hip[1]+.030, J["neck_01"][1]
    upper = unit(arm[1]-arm[0]); along_upper = lambda q: (np.abs(q[..., 0])-arm[0][0])*upper[0]+(q[..., 1]-arm[0][1])*upper[1]+(q[..., 2]-arm[0][2])*upper[2]
    SLEEVE, SHORTS = .165, hip[1]-.215                           # where the summer clothes end
    beyond = lambda q: np.abs(q[..., 0]) > arm_x[0]+.050         # the arm, not the hip
    in_arm = lambda q: np.abs(q[:, 0]) > arm_x[0]+.02

    # ---- jacket and trousers
    cloth = p.copy(); t_pts = np.unique(np.concatenate(tights)); near = {}
    for f in tights:
        for a, b in zip(f, f[1:]+f[:1]): near.setdefault(a, set()).add(b); near.setdefault(b, set()).add(a)
    trunk = [i for i in t_pts if abs(p[i, 0]) < arm_x[0]*.92 and hip[1]-.10 < p[i, 1] < NECK-.06]
    for _ in range(34):  # cloth spans from one high point to the next, it does not follow every curve
        new = {i: cloth[list(near[i])].mean(0) for i in trunk}
        for i, v in new.items(): cloth[i] = cloth[i]*.4+v*.6
    q = p[t_pts]; low = smooth(knee[1]+.05, ankle[1]+.05, q[:, 1])*(np.abs(q[:, 0]) < .3) if not sun else np.where(np.abs(q[:, 0]) < .2, .75*smooth(hip[1]-.02, SHORTS, q[:, 1]), .45); gap = {i: .0085+.016*l for i, l in zip(t_pts, low)}; under = p.copy()
    for i in t_pts:
        d, n, at = off(rest_tree, cloth[i]); cloth[i] = at+n*max(d, gap[i])
    for i in t_pts:
        d, n, at = off(rest_tree, cloth[i]); under[i] = cloth[i]-n*.006*smooth(HEM-.03, HEM, p[i, 1]); cloth[i] = cloth[i]+n*.005*(1-smooth(HEM, HEM+.05, p[i, 1]))
    y, ax = cloth[:, 1], np.abs(cloth[:, 0])
    top = [f for f in tights if min(p[f, 1]) > HEM-.05 or max(abs(p[f, 0])) > .30]
    legs = [f for f in tights if max(p[f, 1]) < HEM+.11 and max(abs(p[f, 0])) < .30 and max(p[f, 1]) > ankle[1]-.045]
    if sun:
        top = [f for f in top if not (beyond(p[f]) & (along_upper(p[f]) > SLEEVE+.03)).any()]; legs = [f for f in legs if max(p[f, 1]) > SHORTS-.03]
    far = np.zeros(len(p)); far[t_pts] = along_fore(p[t_pts])
    hold_top = np.full(len(p), .10); hold_top[trunk] = .30; hold_top[(y < HEM+.03) & (ax < .3)] = 1; hold_top[y > NECK-.035] = 1; hold_top[far > fore_len-.045] = 1
    hold_top[(ax < arm_x[0]) & (y > J["upperarm_l"][1]+.02)] = .5
    hold_legs = np.full(len(p), .03); hold_legs[trunk] = .30; hold_legs[y > HEM+.01] = 1; hold_legs[y < (SHORTS+.03 if sun else ankle[1]+.03)] = .5
    worn = drape({"top": (cloth, top, hold_top, 3400), "legs": (under, legs, hold_legs, 1800 if not sun else 1100)}, body, p, pose)

    def tailor(piece, trims, seams, inside=.004):
        """Trims the edges straight, paints the panels and folds the hems over."""
        v, t, q = worn[piece]
        for field in trims:
            v, t, keep, _, (q,) = cut(v, t, field(q), q); t = t[keep]
        kind = np.zeros(len(t), int); names = [seams[0]]
        for name, where, *lines in seams[1:]:
            names.append(name)
            for field in lines:                                    # only cut where the panel is
                area = where(q[t].mean(1)) & np.min([f(q)[t].max(1) > 0 for f in lines], 0)
                v2, t2, _, origin, (q,) = cut(v, t[area], field(q), q); t = np.vstack([t[~area], t2]); kind = np.concatenate([kind[~area], kind[area][origin]]); v = v2
            c = q[t].mean(1); kind[where(c) & np.min([f(q)[t].mean(1) > 0 for f in lines], 0)] = len(names)-1
        n = normals_of(v, t)
        for k, name in enumerate(names): put(name, v, t[kind == k], normal=n)
        return v, t, q, n
    anywhere = lambda q: np.ones(len(q), bool); trunk_part = lambda q: np.abs(q[:, 0]) < arm_x[0]+.03; front = lambda q: trunk_part(q) & (q[:, 2] > J["spine_02"][2])
    band = lambda at, half: (lambda q: at(q)+half, lambda q: half-at(q))
    sleeve_z = lambda q: q[:, 2]-line(q[:, 0])[:, 1]; sleeve_up = lambda q: q[:, 1]-line(q[:, 0])[:, 0]
    side_z = lambda q: q[:, 2]-J["spine_02"][2]-.008; side_half = lambda q: .030+.016*np.cos((q[:, 1]-HEM)*9)
    yoke = lambda q: q[:, 1]-(J["upperarm_l"][1]-.050+.20*np.abs(q[:, 0])); badge_y = J["upperarm_l"][1]-.085
    leg_z = lambda q: q[:, 2]-leg_line(q[:, 1])[:, 1]-.004
    neck_edge = lambda q: np.where(np.abs(q[:, 0]) < (.165 if sun else .145), (NECK-(.016 if sun else .012))-(.42 if sun else .55)*(q[:, 2]-J["neck_01"][2])-q[:, 1], 1)
    jv, jt, jq, jn = tailor("top", [neck_edge, lambda q: q[:, 1]-HEM, (lambda q: np.where(beyond(q), SLEEVE-along_upper(q), 1)) if sun else (lambda q: np.where(np.abs(q[:, 0]) > arm_x[1], fore_len-.004-along_fore(q), 1))],
        ["White", ("Suit", lambda q: trunk_part(q) & (np.abs(q[:, 0]) > .06), lambda q: side_half(q)+side_z(q), lambda q: side_half(q)-side_z(q), lambda q: J["upperarm_l"][1]-.075-q[:, 1]),
         ("Suit", lambda q: np.abs(q[:, 0]) < arm_x[1], lambda q: yoke(q), lambda q: arm_x[0]+.045-np.abs(q[:, 0])), ("Black", lambda q: np.abs(q[:, 0]) < arm_x[0]+.045, *band(yoke, .004)),
         ("Suit", lambda q: np.abs(q[:, 0]) > arm_x[0], *band(sleeve_z, .012), sleeve_up, lambda q: np.abs(q[:, 0])-arm_x[0]-.045),
         ("Suit", front, *band(lambda q: q[:, 0]-.072, .026), *band(lambda q: q[:, 1]-badge_y, .009)), *([] if sun else [("Steel", front, *band(lambda q: q[:, 0], .004))]),
         ("Suit", lambda q: ~in_arm(q), lambda q: HEM+.042-q[:, 1]), ("Suit", beyond, lambda q: along_upper(q)-SLEEVE+.018) if sun else ("Suit", in_arm, lambda q: along_fore(q)-(fore_len-.045))])
    tv, tt, tq, tn = tailor("legs", [lambda q: q[:, 1]-(SHORTS if sun else ankle[1]-.022), lambda q: HEM+.008-q[:, 1]], ["Trousers", ("Suit", lambda q: np.abs(q[:, 0]) > leg_line(q[:, 1])[:, 0], *band(leg_z, .011))])
    for v, t, n in ((jv, jt, jn), (tv, tt, tn)):  # every open edge turns in, so cloth has a thickness
        for loop in outline(t):
            a = v[loop]; k = len(loop); inner = a-n[loop]*.007
            f = [(i, (i+1) % k, k+(i+1) % k, k+i) for i in range(k)]
            both(group, "Black", np.vstack([a, inner])+lift, f, gap=0)
    # a stand-up collar on the neck edge, open at the front
    loop = max((l for l in outline(jt) if jq[l][:, 1].min() > NECK-.12 and np.abs(jq[l][:, 0]).max() < .19), key=len)
    ring = jv[loop]; far_ = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(np.vstack([ring, ring[:1]]), axis=0), axis=1))]); at_ = np.arange(44)/44*far_[-1]
    ring = np.stack([np.interp(at_, far_, np.append(ring[:, c], ring[0, c])) for c in range(3)], -1)
    for _ in range(4): ring = (np.roll(ring, 1, 0)+2*ring+np.roll(ring, -1, 0))/4
    neck_dir = unit(B["neck_01"][1]-B["neck_01"][0]); mid = ring.mean(0); k = len(ring); front = unit(head_turn@np.array((0, 0, 1.0)))
    ahead = np.array([unit(r-mid)@front for r in ring]); tall = (.011 if sun else .034)*(1-.55*smooth(.86, 1.0, ahead)); rows = []
    for up, shrink in (((-.6, -.05), (0, -.03), (.6, .01), (1, .05), (.9, .09), (.2, .09)) if sun else ((-.16, -.035), (.35, .03), (.8, .08), (1, .09), (.96, .15), (.2, .12))): rows.append(ring+(neck_dir*(up*tall)[:, None])+(mid+neck_dir*.01-ring)*shrink)
    f = [(r*k+i, r*k+(i+1) % k, (r+1)*k+(i+1) % k, (r+1)*k+i) for r in range(len(rows)-1) for i in range(k)]
    v = np.vstack(rows); t = triangles(f); nn = normals_of(v, t)
    if (nn[:k]*(ring-mid)).sum() < 0: t = t[:, ::-1]; nn = -nn
    put("Suit", v, t, normal=nn)

    # ---- boots
    feet = [f for f in tights if max(p[f, 1]) < ankle[1]+(.030 if sun else .075) and max(abs(p[f, 0])) < .3]
    shoe = p.copy(); ids = np.unique(np.concatenate(feet)); t = triangles(feet); n = normals_of(p, t)
    for i in ids: shoe[i] = p[i]+n[i]*(.0075 if p[i, 1] < ankle[1]+.03 else .009)
    v = S.bend(shoe, pose)[0]; put("White" if sun else "Boots", v, t)
    if sun:  # socks
        sock = [f for f in tights if ankle[1]-.01 < min(p[f, 1]) and max(p[f, 1]) < ankle[1]+.085 and max(abs(p[f, 0])) < .3]; put("Suit", S.bend(p+normals_of(p, triangles(tights))*.0045, pose)[0], triangles(sock))
    for s in (1, -1):
        foot = v[[i for i in ids if p[i, 0]*s > 0 and p[i, 1] < .055]]; pts = sorted({(round(x, 4), round(z, 4)) for x, _, z in foot})
        def half(ps):
            h = []
            for c in ps:
                while len(h) > 1 and (h[-1][0]-h[-2][0])*(c[1]-h[-2][1])-(h[-1][1]-h[-2][1])*(c[0]-h[-2][0]) <= 0: h.pop()
                h.append(c)
            return h
        hull = np.array(half(pts)[:-1]+half(pts[::-1])[:-1]); c = hull.mean(0); k = len(hull); base = foot[:, 1].min()
        v2 = [(*(c+(h-c)*g),) for g in (1.0, 1.045, 1.045, 1.02) for h in hull]; hs = [base+.014, base+.010, base-SOLE*.7, base-SOLE]
        v2 = [(x, hs[i//k], z) for i, (x, z) in enumerate(v2)]
        f = [(r*k+i, r*k+(i+1) % k, (r+1)*k+(i+1) % k, (r+1)*k+i) for r in range(3) for i in range(k)]+[tuple(range(3*k, 4*k))]
        put("White", v2, f)

    # ---- skin: head, neck and hands
    eye = {s: p[np.unique(S.faces[f"helper-{s}-eye"])] for s in "lr"}; eye_at = {s: (e.min(0)+e.max(0))/2 for s, e in eye.items()}; eye_r = np.ptp(eye["l"][:, 0])/2
    level = eye_at["l"][1]; crown = p[B_all, 1].max(); mid_z = J["head"][2]+.012; size = (crown-level)/.115
    seen = [f for f in body if (min(p[f, 1]) > NECK-.045 and max(abs(p[f, 0])) < .13 and MASK["inside-mouth"][f].mean() < .5) or (max(abs(p[f, 0])) > .25 and min(along_fore(p[f])) > fore_len-.05)]
    if sun:
        seen = [f for f in body if (min(p[f, 1]) > NECK-.085 and max(abs(p[f, 0])) < .13 and MASK["inside-mouth"][f].mean() < .5) or (beyond(p[f]).all() and max(p[f, 1]) < arm[0][1]+.05 and min(along_upper(p[f])) > SLEEVE-.06) or (ankle[1]+.045 < min(p[f, 1]) and max(p[f, 1]) < SHORTS+.05 and max(abs(p[f, 0])) < .3)]
    t = triangles(seen); used = np.unique(t); shade = np.ones((len(p), 3)); body_n = normals_of(p, triangles(body))
    tint = lambda m, c: shade.__imul__(1-np.asarray(m)[:, None]*(1-np.array(c)))
    ball = lambda at, r: np.exp(-((p-np.array(at))**2).sum(1)/(2*r*r))
    lips_at = p[MASK["lips"] > .5].mean(0)
    for s in "lr":
        k = 1 if s == "l" else -1; e = eye_at[s]
        tint(.55*ball((e[0]+k*.014, level-.034, e[2]-.004), .015), (1.0, .66, .60))                                    # blush
        lid = np.exp(-((p[:, 0]-e[0])/.021)**2-((p[:, 1]-e[1]-.010)/.007)**2)*(p[:, 2] > e[2]); tint(.75*lid, (.62, .46, .42))   # eyelid
        tint(.35*ball((e[0], level-.013, e[2]+.012), .010), (.82, .74, .74))
    tint(.35*ball((0, level-.037, p[used, 2].max()), .009), (1, .82, .78)); tint(np.clip(MASK["ears"], 0, 1)*.35, (1, .78, .74))
    tint(np.clip(MASK["lips"]*1.25, 0, 1), (.88, .36, .36)); tint(np.clip(MASK["fingernails"], 0, 1), hair.get("nails", (.95, .25, .22)))
    tint(.5*np.clip(-body_n[:, 1], 0, 1)*(p[:, 1] < lips_at[1]-.03)*(p[:, 1] > NECK-.05), (.62, .55, .55))          # under the chin
    # where the hair begins, by the direction from the middle of the head
    def hairline(v):
        turn = np.degrees(np.abs(np.arctan2(v[:, 0], v[:, 2]-mid_z)))
        return v[:, 1]-level-size*np.interp(turn, (0, 25, 48, 62, 78, 90, 105, 125, 180), (.062, .061, .050, .022, -.004, .016, .004, -.040, -.062))
    v, t2, on, _, (sh, vn, r) = cut(posed, t, np.where(p[:, 1] > NECK, hairline(p), -1), shade, S.bend(p, pose)[0]*0+normals_of(posed, triangles(body)), p)
    front_ = (r[:, 2] > mid_z+.040)*(r[:, 1] > NECK+.02)*1.0; v2, t3, (sh2, vn2) = thin(v, t2[~on], front_, .45 if not sun else .48, sh, vn); put("Skin", v2, t3, shade=sh2, normal=vn2)
    edge = np.clip(hairline(r)/.02, 0, 1)[:, None]; v2, t3, (sh2, vn2) = thin(v+vn*.0008, t2[on], np.zeros(len(v)), .4, (.45+.1*edge)*np.ones((1, 3)), vn); put("Hair", v2, t3, shade=sh2, normal=vn2)

    # ---- eyes: white, iris with a dark edge, pupil
    N = 16; rings = [(0, .012), (11, .012), (12.5, .35), (18, .85), (23, .60), (26, .10), (28.5, .12), (31, .80), (45, .95), (80, .75)]
    iris = np.array(hair.get("iris", (.16, .070, .024)))
    for s in "lr":
        e = eye_at[s]; v, c = [], []
        for a, tone in rings:
            for j in range(N):
                b = j*math.tau/N; d = np.array((math.sin(math.radians(a))*math.cos(b), math.sin(math.radians(a))*math.sin(b), math.cos(math.radians(a))))
                d = spin((1, 0, 0), .02)@spin((0, 1, 0), (.03 if s == "l" else -.03)*-1)@d; v.append(e+d*eye_r*(1.0 if a > 30 else 1.012))
                white = np.array((1, .955, .93))*tone*(1-.35*smooth(.2, .8, d[1])) if a > 30 else iris*tone*(1.5 if d[1] < 0 else .8)
                c.append(white if a > 11.5 else (.004,)*3)
        put("Eye", carry(v), [(i*N+j, (i+1)*N+j, (i+1)*N+(j+1) % N, i*N+(j+1) % N) for i in range(len(rings)-1) for j in range(N)][0:], shade=np.array(c))
        # lashes: a thin dark line on the lid, and a row of fine points
        for which, reach, count in ((2, 1.0, 22), (1, .55, 14)):
            l = p[np.unique(S.faces[f"helper-{s}-eyelashes-{which}"])]; d = np.linalg.norm(l-e, axis=1); xs = np.linspace(l[:, 0].min()+.001, l[:, 0].max()-.001, count)
            roots, tips = [], []
            for x in xs:
                m = np.abs(l[:, 0]-x) < .0032; q, dq = l[m], d[m]; w = np.exp(-(dq-dq.min())/.0008); w2 = np.exp((dq-dq.max())/.0008)
                roots.append((q*w[:, None]).sum(0)/w.sum()); tips.append((q*w2[:, None]).sum(0)/w2.sum())
            for a in (roots, tips):
                for _ in range(2): a[1:-1] = [(a[i-1]+2*a[i]+a[i+1])/4 for i in range(1, len(a)-1)]
            roots, tips = np.array(roots), np.array(tips); v, f = [], []
            up = np.array((0, 1.0 if which == 2 else -1.0, 0))
            for i in range(count):
                side_ = unit(roots[min(i+1, count-1)]-roots[max(i-1, 0)]); a, b = roots[i], roots[i]+(tips[i]-roots[i])*reach*1.35+up*.0028*reach
                m = len(v); v += [a-side_*.0008, a+side_*.0008, b]; f += [(m, m+1, m+2), (m+1, m, m+2)]
            thick = .0015 if which == 2 else .0005; m = len(v); v += [r+up*0 for r in roots]+[r+up*thick+(0, 0, .0004) for r in roots]
            for i in range(count-1): f += [(m+i, m+i+1, m+count+i+1, m+count+i), (m+count+i, m+count+i+1, m+i+1, m+i)]
            put("Lash", carry(v), f)
        # eyebrow, hair by hair
        k = 1 if s == "l" else -1; v, f = [], []
        for i in range(60):
            u = i/59; x = np.interp(u, (0, 1), (.0115, .0530)); yy = np.interp(u, (0, .35, .68, 1), (.0168, .0205, .0222, .0165)); wide = np.interp(u, (0, .15, .6, 1), (.0034, .0042, .0030, .0010))
            yy += rng.uniform(-1, 1)*wide*.55
            hit = rest_tree.ray_cast(Vector((k*x*size, level+yy*size, .4)), Vector((0, 0, -1)))
            if hit[0] is None: continue
            a, n = np.array(hit[0]), np.array(hit[1]); lean = np.interp(u, (0, .3, 1), (.35, 1.2, 1.75)); d = np.array((k*math.sin(lean), math.cos(lean), 0)); d = unit(d-n*(d@n)); w = np.cross(n, d)
            a = a+n*.0006; m = len(v); h = .0075*rng.uniform(.8, 1.1); v += [a-w*.0006-d*h*.3, a+w*.0006-d*h*.3, a+w*.0004+d*h*.35+n*.0005, a-w*.0004+d*h*.35+n*.0005, a+d*h*.75]; f += [(m, m+1, m+2, m+3), (m+3, m+2, m+4)]
            f += [g[::-1] for g in f[-2:]]
        put("Hair", carry(v), f, shade=np.full((len(v), 1), 1.0), normal=np.broadcast_to(head_turn@np.array((0, .2, .98)), (len(v), 3)))

    # ---- hair, lock by lock
    solid = tree(np.vstack([posed, jv]), [*body, *(jt+len(posed)).tolist()]); skull = tree(posed, body)
    face_front = head_turn@np.array((0, 0, 1.0)); face_side = head_turn@np.array((1.0, 0, 0)); face_up = head_turn@UP; centre = carry((0, level+.03*size, mid_z))
    def lock(points, outs, width, thick, tone, tip=.25):
        points = np.array(points); n = len(points)
        if n < 3: return
        v, nn, c = [], [], []
        for i in range(n):
            u = i/(n-1); d = unit(points[min(i+1, n-1)]-points[max(i-1, 0)]); o = unit(outs[i]-d*(outs[i]@d)); w = np.cross(o, d)
            k = width*min(1, .45+u*4)*(1 if u < .55 else np.interp(u, (.55, 1), (1, tip))); h = thick*min(1, .04+u*4)*(1-.6*u)
            v += [points[i]-w*k/2, points[i]+o*h, points[i]+w*k/2]; nn += [unit(o*.72-w*.7), o, unit(o*.72+w*.7)]; c += [tone*(.72+.5*u)]*3
        f = [(i*3+a, i*3+(a+1) % 3, (i+1)*3+(a+1) % 3, (i+1)*3+a) for i in range(n-1) for a in range(2)]
        t = triangles(f); vv = np.array(v); real = normals_of(vv, t)
        if (real[1::3]*np.array(nn)[1::3]).sum() < 0: t = t[:, ::-1]
        put("Hair", vv, t, shade=np.array(c)[:, None], normal=np.array(nn))
    def flow(root, d, gap, length, wave, phase, step=.021, clear=True):
        """A lock's way: along the scalp first, then down over the shoulder. It never goes through the head or the jacket."""
        x = np.array(root); pts, outs = [x], []; s = 0
        while s < length:
            y_ = x+d*step; dist, n, at = off(solid, y_); on_head = (y_-centre)@face_up > -.035*size
            if dist < gap or (on_head and dist < gap+.03): y_ = at+n*(gap if dist < gap or on_head else dist)
            if clear:  # keep the face free
                q = y_-centre; fz, fx, fy = q@face_front, q@face_side, q@face_up
                if fz > .02 and fy < .034*size and fy > -.16: y_ = y_+face_side*np.sign(fx or 1)*max(0, (.070+gap*.5)*size-abs(fx)-.0)*min(1, (fz-.02)/.02)
            move_ = unit(y_-x); x = y_; pts.append(x); outs.append(n); s += step
            if dist < gap+.004 and n[1] > .5 and not on_head: move_ = unit(move_*.4+face_front*(1 if (root-centre)@face_front > -.03 else -1)*.6)  # slide off the shoulder
            d = unit(move_*.62+np.array((0, -1, 0))*(.42 if not on_head else .16)+rng.normal(0, .008, 3))
        outs.append(outs[-1]); pts = np.array(pts)
        for i in range(1, len(pts)):
            u = i/(len(pts)-1); w = np.cross(outs[i], unit(pts[i]-pts[i-1])); pts[i] = pts[i]+(w*math.sin(phase+u*7.5)+outs[i]*max(0, math.sin(phase+1.3+u*7.5)))*wave*u
        return pts, outs
    def scalp(turn, height, gap=.004):
        """A place on the scalp: turn from the front (degrees, + to her left), height 0 at the hairline and 1 at the crown."""
        a = math.radians(turn); lo = np.radians(8); d = np.array((math.sin(a), 0, math.cos(a))); low, high = -.7, math.pi/2
        for _ in range(18):
            m = (low+high)/2; q = np.array((0, level+.03*size, mid_z))+(d*math.cos(m)+UP*math.sin(m))*.09
            hit = rest_tree.ray_cast(Vector((0, level+.03*size, mid_z)), Vector(d*math.cos(m)+UP*math.sin(m)))
            if hit[0] is None: break
            if hairline(np.array([hit[0]]))[0] > 0: high = m
            else: low = m
        m = high+(math.pi/2-high)*height; o = d*math.cos(m)+UP*math.sin(m); hit = rest_tree.ray_cast(Vector((0, level+.03*size, mid_z)), Vector(o))
        at, n = np.array(hit[0]), np.array(hit[1]); n = n if n@o > 0 else -n
        return carry(at+n*gap), head_turn@n
    if hair["style"] == "loose":
        o0 = np.array((0, level+.03*size, mid_z)); skin_up = lambda d: (lambda h: np.linalg.norm(np.array(h[0])-o0))(rest_tree.ray_cast(Vector(o0), Vector(d)))
        ball_ = lambda az, el: np.array((math.sin(az)*math.cos(el), math.sin(el), math.cos(az)*math.cos(el)))
        front_edge = math.atan2(.034*size, .085*size)
        def flat(x, y, sign):                                        # the front or the back of her body at this place
            hit = solid.ray_cast(Vector((x, y, centre[2]+sign*.6)), Vector((0, 0, -sign))); return hit[0][2] if hit[0] is not None and abs(hit[0][2]-centre[2]) < .3 else None
        def tress(s, u, az, end, gap, length, wide, phase, tone):
            """One lock: from the parting (u, front to back) over the head to az beside it, then down to end (x, z) at the shoulder."""
            el = np.interp(u, (0, .55, 1), (front_edge+.06, math.pi/2, math.pi-.95)); a_ = ball_(0, el) if el < math.pi/2 else ball_(math.pi, math.pi-el); a_ = unit(a_+np.array((.10+s*.008, 0, 0)))
            b_ = ball_(math.radians(s*az), -.10); w = math.acos(np.clip(a_@b_, -1, 1)); head_pts = []
            for i in range(10):
                k = i/9; d = unit(a_*math.sin((1-k)*w)+b_*math.sin(k*w)); turn = abs(math.degrees(math.atan2(d[0], d[2])))
                if turn < 70: low = np.interp(turn, (0, 25, 48, 62, 70), (.034, .033, .024, .000, -.03))*size/(.088*size); d = unit(np.array((d[0], max(d[1], low*math.hypot(d[0], d[2])*1.08), d[2])))
                rise = gap+.007*math.sin(min(1, k*1.6)*math.pi/2)+.010*smooth(.75, 1, k); head_pts.append(carry(o0+d*(skin_up(d)+rise*size)))
            pts = head_pts; x0 = pts[-1]; slope = unit(pts[-1]-pts[-2]); n_fall = int(length/.026); y_s = centre[1]-.20*size
            for i in range(1, n_fall+1):
                y_ = x0[1]-i*.026; t_ = smooth(0, 1, min(1, (x0[1]-y_)/(x0[1]-y_s))); x_ = x0[0]+(end[0]*s-x0[0])*t_+slope[0]*.02*min(1, i*.6)*(1-t_); z_ = x0[2]+(end[1]+centre[2]-x0[2])*t_
                sign = 1 if end[1] > 0 else -1; wall = flat(x_, y_, sign)
                if wall is not None and y_ < centre[1]-.10*size: z_ = sign*max(sign*z_, sign*wall+gap+.006)
                pts.append(np.array((x_, y_, z_)))
            pts = np.array(pts); m = len(head_pts)
            for _ in range(3): pts[m-2:-1] = (pts[m-3:-2]+2*pts[m-2:-1]+pts[m-1:])/4
            wave = hair.get("wave", .010); outs = []; axis = np.array((centre[0], 0, centre[2]))
            for i, x in enumerate(pts):
                o = unit(x-centre) if i < m else unit((x-axis)*(1, 0, 1)); k = max(0, i-m+3)/(n_fall+3); outs.append(o)
                along = unit(pts[min(i+1, len(pts)-1)]-pts[max(i-1, 0)]); pts[i] = x+(np.cross(o, along)*math.sin(phase+k*8.5)*.9+o*(.5+.5*math.sin(phase+1.6+k*8.5)))*wave*min(1, k*1.6)
            lock(pts, outs, wide, .0050, tone, tip=.10)
        for s in (1, -1):
            for gap, back_n, front_n in ((.004, 9, 3), (.010, 11, 4)):
                for i in range(front_n):                             # beside the face, over the collarbone
                    k = i/(front_n-1); tress(s, .02+.22*k, 66+16*k, (.082+.030*k, .06), gap, .30+.03*k+rng.uniform(-.015, .015), .032, .3+k*.7+(gap > .005)*.8, rng.uniform(.8, 1.2))
                for i in range(back_n):                              # over the ear and down the back
                    k = i/(back_n-1); tress(s, .25+.75*k, 92+86*k, (.105*(1-k)+.006, -.07), gap, .33+rng.uniform(-.02, .02), .036, k*1.6+(gap > .005)*.9, rng.uniform(.75, 1.2))
    else:
        tie = carry((0, level+.052*size, mid_z-.112*size)); back = -face_front
        for turn in np.linspace(-180, 180, 45)[:-1]:                 # combed back into a tie
            for start, gap in ((.0, .0035), (rng.uniform(.10, .5), .0060)):
                at, n = scalp(turn+rng.uniform(-2, 2), start+.02, .0015); pts, outs = [at], [n]; steps = 8
                for i in range(1, steps+1):
                    u = i/steps; goal = tie+back*.004; x = pts[-1]+(goal-pts[-1])/(steps+1-i); dist, m, on_ = off(skull, x)
                    if i < steps: x = on_+m*(gap if u > .35 else .0015+(gap-.0015)*u/.35)
                    pts.append(x); outs.append(m if i < steps else outs[-1])
                lock(pts, outs, .021*(1 if not start else .8), .0042, rng.uniform(.8, 1.15), tip=.45)
        a = np.arange(12)*math.tau/12; r1, r2 = face_side, face_up
        v = [tie+back*(z*.012-.003)+(r1*math.cos(b)+r2*math.sin(b))*r for z, r in ((0, .013), (.5, .017), (1, .013)) for b in a]
        put("Suit", v, [(i*12+j, i*12+(j+1) % 12, (i+1)*12+(j+1) % 12, (i+1)*12+j) for i in range(2) for j in range(12)])
        for i in range(28):                                          # the tail
            b = i*2.39996; r = math.sqrt((i+.5)/28); o = unit(r1*math.cos(b)+r2*math.sin(b)+back*.35); x = tie+back*.008+(r1*math.cos(b)+r2*math.sin(b))*r*.010
            d = unit(back*1.0+(r1*math.cos(b)+r2*math.sin(b))*r*.55+face_up*.55); pts, outs = [x], [o]; length = .40*rng.uniform(.82, 1.05); s_ = 0; phase = rng.uniform(0, 1)
            while s_ < length:
                d = unit(d+np.array((0, -1, 0))*.34*(1 if s_ > .02 else .4)); x = x+d*.024; dist, m, on_ = off(solid, x)
                if dist < .014+.012*r: x = on_+m*(.014+.012*r)
                s_ += .024; u = s_/length; pts.append(x+r1*math.sin(phase+u*5)*.010*u); outs.append(o)
            lock(pts, outs, .030, .0075, rng.uniform(.7, 1.2), tip=.12)
    if hair.get("cap"):
        rows, cols = 7, 30; v = []; o0 = Vector((0, level+.03*size, mid_z))
        for i in range(rows+1):
            for j in range(cols):
                a = j*math.tau/cols; ahead = math.cos(a); rim = np.interp(ahead, (-1, 0, 1), (.012, .034, .050))*size; h = i/rows
                d = np.array((math.sin(a), 0, math.cos(a))); lowp = np.array((0, level+rim, mid_z)); hit = rest_tree.ray_cast(Vector(lowp), Vector(d)); rad = np.linalg.norm(np.array(hit[0])-lowp)+.0085
                top_ = crown+.014; hh = math.sin(h*math.pi/2); rr = rad*math.cos(h*math.pi/2)**.62 if h < 1 else 0; v.append((d[0]*rr, level+rim+(top_-level-rim)*hh, mid_z+d[2]*rr-.004*hh))
        cap_ = list(v)
        f = [(i*cols+j, i*cols+(j+1) % cols, (i+1)*cols+(j+1) % cols, (i+1)*cols+j) for i in range(rows) for j in range(cols)]
        v = carry(v); f = outward(v, f, centre); put("Suit", v, f); put("Black", v-normals_of(v, triangles(f))*.0025, [g[::-1] for g in f[:cols*2]]); v = [np.array(x) for x in cap_]
        band = [q for q in v[:cols]]+[(x*1.012, y_+.016, mid_z+(z-mid_z)*1.012) for x, y_, z in v[:cols]]; band = carry([(x*1.006, y_, mid_z+(z-mid_z)*1.006) for x, y_, z in band]); put("White", band, outward(band, [(j, (j+1) % cols, cols+(j+1) % cols, cols+j) for j in range(cols)], centre))
        peak = []; M = 14
        for deep in (0, .5, 1):
            for j in range(M+1):
                a = math.radians(np.interp(j, (0, M), (-62, 62))); q = np.array(v[0])*0; base = [np.interp(a % math.tau, np.arange(cols+1)*math.tau/cols, [*[w[c] for w in v[:cols]], v[0][c]]) for c in range(3)]
                bow = math.cos(a*1.45); peak.append((base[0]*(1-.06*deep), base[1]+.004-.016*deep*deep-.010*(1-math.cos(a))*2.2, base[2]+.066*deep*max(0, bow)**.6))
        f = [(i*(M+1)+j, i*(M+1)+j+1, (i+1)*(M+1)+j+1, (i+1)*(M+1)+j) for i in range(2) for j in range(M)]; w = np.array(peak)
        t = triangles(f); t = t if normals_of(w, t)[:, 1].sum() > 0 else t[:, ::-1]
        put("Suit", carry(w+(0, .0022, 0)), t); put("Black", carry(w), t[:, ::-1])
        rim_ = [w[2*(M+1)+j] for j in range(M+1)]; put("Suit", carry([*rim_, *[r+(0, .0022, 0) for r in rim_]]), [(j, j+1, M+2+j, M+1+j) for j in range(M)])
    return B, lift, posed

# ---------------------------------------------------------------- poses
def curl(turn, axis, side, bends, spread=0):
    for k, name in enumerate(("index", "middle", "ring", "pinky")):
        for i in range(3): turn[f"{name}_0{i+1}_{side}"] = (axis, bends[i]*(1+spread*(k-1.5)))
def standing(right="down", lean=1, look=0, tilt=-.05):
    """Weight on one leg, her left hand around the umbrella's pole."""
    def pose(p, J):
        al, cl, pl = S.hand(p, "l"); ar, cr, pr = S.hand(p, "r"); f = J["foot_l"][1]; k = J["upperarm_l"][1]
        turn = {"pelvis": ((0, 0, 1), -.055*lean), "spine_01": ((0, 0, 1), .05*lean), "spine_02": ((0, 0, 1), .04*lean), "neck_01": ((0, 1, 0), look*.4), "head": (unit(np.array((.05, look*.6, tilt))+1e-9), math.hypot(.05, look*.6, tilt))}
        curl(turn, np.cross(al, pl), "l", (1.05, 1.25, .75)); curl(turn, np.cross(ar, pr), "r", (.22, .32, .22), .18)
        turn["thumb_01_l"] = (cl, -.25); turn["thumb_02_l"] = (np.cross(al, pl), .35)
        grip = np.array((.235, k-.215, .30))
        if right == "hip": arm, hand = ((-.205, J["thigh_r"][1]+.165, -.005), (-1, 0, -.75)), ((.50, -.42, .76), (.50, .55, .15))
        else: arm, hand = ((-.262, J["thigh_r"][1]+.015, .055), (-.35, 0, -1)), ((.05, -1, .16), (.25, .16, 1))
        reach = {"upperarm_l": (grip-(-.02, .012, .092), (.75, -.75, -.30)), "upperarm_r": arm, "thigh_r": ((-.080, f, -.012), (-.06, 0, 1)), "thigh_l": ((.118, f, .078), (.22, 0, 1))}
        face = {"hand_l": (((-.12, .10, 1), (.02, 1, -.1)), (al, cl)), "hand_r": (hand, (ar, cr))}
        for s, yaw in (("l", .32), ("r", -.10)):
            d = S.joint(p, S.bones["foot_"+s]["tail"])-J["foot_"+s]; face["foot_"+s] = (((math.sin(yaw), 0, math.cos(yaw)), UP), ((d[0], 0, d[2]), UP))
        return S.pose(p, turn, reach, face, (-.034*lean, -.012, 0))
    return pose
def flagging(p, J):
    """On the stand: the flag up in her left hand, the other hand on the rail."""
    al, cl, pl = S.hand(p, "l"); ar, cr, pr = S.hand(p, "r"); f = J["foot_l"][1]; k = J["upperarm_l"][1]
    turn = {"spine_01": ((1, 0, 0), .06), "head": ((1, 0, 0), .10)}; curl(turn, np.cross(al, pl), "l", (1.05, 1.25, .75)); curl(turn, np.cross(ar, pr), "r", (.75, .9, .5))
    reach = {"upperarm_l": ((.30, k+.30, .27), (1, -.35, .1)), "upperarm_r": ((-.21, .935, .235), (-1, -.1, -.6)), "thigh_r": ((-.10, f, -.02), (-.06, 0, 1)), "thigh_l": ((.11, f, .05), (.15, 0, 1))}
    face = {"hand_l": (((.05, .45, .9), (.15, .9, -.4)), (al, cl)), "hand_r": (((.05, -.12, 1), (1, .1, 0)), (ar, cr))}
    for s, yaw in (("l", .2), ("r", -.15)):
        d = S.joint(p, S.bones["foot_"+s]["tail"])-J["foot_"+s]; face["foot_"+s] = (((math.sin(yaw), 0, math.cos(yaw)), UP), ((d[0], 0, d[2]), UP))
    return S.pose(p, turn, reach, face, (0, -.008, 0))

def far(name, ratio, keep=False):
    """The same model with fewer triangles, for looking at it from a distance."""
    parts = []
    for mat, v, t, shade, n in groups[name] if keep else groups.pop(name):
        if len(t) > 40: v, t, (shade, n) = thin(v, t, np.zeros(len(v)), ratio, shade, n); n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        parts.append((mat, v, t, shade, n))
    groups[name+"_far" if keep else name] = parts

# ---------------------------------------------------------------- the two women
def shape(races, features, height=.10):
    a = {F+f"{r}-female-young": w for r, w in races.items()}
    a |= {F+"universal-female-young-averagemuscle-averageweight": .62, F+"universal-female-young-averagemuscle-minweight": .38, F+"proportions/female-young-averagemuscle-averageweight-idealproportions": .8,
          F+"height/female-young-averagemuscle-averageweight-maxheight": height, "expression/units/caucasian/mouth-corner-puller": .42, "expression/units/caucasian/eye-@-opened-up": .12}
    return a | features
FACE = {"eyes/*-eye-scale-incr": .28, "mouth/mouth-lowerlip-volume-incr": .45, "mouth/mouth-upperlip-volume-incr": .45, "cheek/*-cheek-bones-incr": .35, "nose/nose-scale-horiz-decr": .30, "nose/nose-point-up": .25, "chin/chin-width-decr": .20, "head/head-oval": .5}
CREW = {
    "Crew": (shape({"caucasian": .75, "asian": .25}, FACE), standing(), {"style": "loose", "wave": .013, "iris": (.15, .066, .023)}, 3),
}
def umbrella(group, B, lift, posed):
    """Its pole runs through the closed left hand."""
    at, _, R = B["hand_l"]; tips = [B[f"{n}_02_l"][0] for n in ("index", "middle", "ring", "pinky")]; base = [B[f"{n}_01_l"][0] for n in ("index", "middle", "ring", "pinky")]
    c = (np.mean(tips, 0)*.45+np.mean(base, 0)*.25+np.mean([B[f"{n}_03_l"][1] for n in ("index", "middle", "ring", "pinky")], 0)*.30)+lift; x, z = c[0], c[2]
    rod(group, "Steel", (x, c[1]-.10, z), (x, 2.33, z), .0085, 10); rod(group, "Black", (x, c[1]-.16, z), (x, c[1]+.085, z), .0125, 10); rod(group, "Steel", (x, 2.33, z), (x, 2.40, z), .006, 6, .001)
    R_, n, seg = .74, 8, 6; rows = [0, .12, .28, .45, .62, .74]
    for k in range(n):
        v = []
        for r in rows:
            for q_ in range(seg+1):
                a = (k+q_/seg)*math.tau/n; u = q_/seg*2-1; pull = 1-.085*(1-u*u)*(r/R_)**2; v.append((x+r*pull*math.cos(a), 2.335-.30*(r/R_)**2.1+.022*(r/R_)*(1-u*u), z+r*pull*math.sin(a)))
        f = [(i*(seg+1)+j, (i+1)*(seg+1)+j, (i+1)*(seg+1)+j+1, i*(seg+1)+j+1) for i in range(len(rows)-1) for j in range(seg)]; v = np.array(v)
        if normals_of(v, triangles(f))[:, 1].sum() < 0: f = [g[::-1] for g in f]
        both(group, "Suit" if k % 2 else "White", v, f, inside=.6)
        a = k*math.tau/n; e = np.array((x+R_*math.cos(a), 2.035, z+R_*math.sin(a))); rod(group, "Steel", (x, 2.02, z), (x+.42*math.cos(a), 2.335-.30*(.42/R_)**2.1-.006, z+.42*math.sin(a)), .0022, 4); rod(group, "Steel", e+(0, .006, 0), e-(0, .018, 0), .0035, 5)

def count(name):
    by = {}
    for m, _, t, _, _ in groups[name]: by[m] = by.get(m, 0)+len(t)
    print(name, sum(by.values()), "triangles", {m: sum(int(((np.cross(v[t[:, 1]]-v[t[:, 0]], v[t[:, 2]]-v[t[:, 0]])*n[t].sum(1)).sum(1) < 0).sum()) for k, v, t, _, n in groups[name] if k == m) for m in by}, flush=True)
for name, (body_shape, pose, hair, seed) in CREW.items():
    for suffix, sun in (("", False), ("_sun", True)):
        n = name+suffix
        if ONLY and n not in ONLY: continue
        umbrella(n, *woman(n, body_shape, pose, hair, seed, sun=sun)); count(n); far(n, .34, True); count(n+"_far")

PIVOT = None
if not ONLY or "Tower" in ONLY:
    DECK = 2.9; T = "Tower"
    for x in (-.85, .85):
        for z in (-.75, .75): box(T, "Steel", (.09, DECK, .09), (x, DECK/2, z))
        for a, b in ((-.75, .75), (.75, -.75)): rod(T, "Steel", (x, .25, a), (x, DECK-.2, b), .02, 6)
    box(T, "Dark", (1.95, .10, 1.75), (0, DECK, 0)); box(T, "Suit", (1.95, .95, .03), (0, DECK+.50, .87)); box(T, "White", (1.96, .16, .034), (0, DECK+.62, .87))
    for x in (-.96, .96): box(T, "Dark", (.03, .95, 1.75), (x, DECK+.50, 0))
    box(T, "White", (2.3, .07, 2.1), (0, DECK+2.85, 0)); box(T, "Suit", (2.32, .14, 2.12), (0, DECK+2.78, 0))
    for x in (-.9, .9):
        for z in (-.8, .8): box(T, "Steel", (.06, 2.8, .06), (x, DECK+1.4, z))
    for n, sun in (("Starter", False), ("Starter_sun", True)):
        B, lift, _ = woman(n, shape({"caucasian": .6, "african": .4}, FACE), flagging, {"style": "loose", "wave": .012}, 11, (0, DECK+.05, .60), sun); far(n, .5); count(n)
    four = ("index", "middle", "ring", "pinky"); PIVOT = np.mean([B[f"{n}_02_l"][0] for n in four], 0)*.45+np.mean([B[f"{n}_01_l"][0] for n in four], 0)*.25+np.mean([B[f"{n}_03_l"][1] for n in four], 0)*.30+lift
    staff = unit(np.array((.15, .9, .36))); hold = PIVOT; W, H = 12, 8; rod("Tower_flag", "Steel", hold-staff*.16, hold+staff*1.28, .010, 7)
    down = unit(np.array((.42, -.86, -.20)))
    def cloth_at(u, w): return hold+staff*(1.25-.74*w/H)+down*(1.04*u/W)+np.array((.05, .03, .07))*math.sin(u*.75+w*.35)*(u/W)
    v = np.array([cloth_at(u, w) for u in range(W+1) for w in range(H+1)]); f = [(i*(H+1)+j, (i+1)*(H+1)+j, (i+1)*(H+1)+j+1, i*(H+1)+j+1) for i in range(W) for j in range(H)]; nn = normals_of(v, triangles(f))
    for kind in (0, 1):
        both("Tower_flag", ("White", "Black")[kind], v, [q for q in f if ((q[0]//(H+1))//2+(q[0] % (H+1))//2) % 2 == kind], gap=0, normal=nn)

# ---------------------------------------------------------------- into Blender, and out as a file
scene = bpy.data.scenes.new("Everyone"); out = lambda v: np.stack([v[:, 0], -v[:, 2], v[:, 1]], -1)
for name, parts in groups.items():
    origin = PIVOT if name == "Tower_flag" else np.zeros(3); me = bpy.data.meshes.new(name); start = np.cumsum([0]+[len(x[1]) for x in parts])
    v = out(np.vstack([x[1] for x in parts])-origin); t = np.vstack([x[2]+s for x, s in zip(parts, start)]); mats = sorted({x[0] for x in parts})
    good = np.linalg.norm(np.cross(v[t[:, 1]]-v[t[:, 0]], v[t[:, 2]]-v[t[:, 0]]), axis=1) > 1e-10; which = np.concatenate([[mats.index(x[0])]*len(x[2]) for x in parts])[good]; t = t[good]
    me.from_pydata(v.tolist(), [], t.tolist())
    for m in mats: me.materials.append(material(m))
    me.polygons.foreach_set("material_index", which.astype(np.int32)); me.polygons.foreach_set("use_smooth", [True]*len(t))
    c = me.color_attributes.new("Shade", "FLOAT_COLOR", "POINT"); s = np.vstack([x[3] for x in parts]); c.data.foreach_set("color", np.hstack([s, np.ones((len(s), 1))]).ravel().astype(np.float32)); me.color_attributes.active_color = c
    me.normals_split_custom_set_from_vertices(out(np.vstack([x[4] for x in parts])).tolist())
    o = bpy.data.objects.new(name, me); scene.collection.objects.link(o)
    if name == "Tower_flag": o.location = out(origin[None])[0]
if OUT and OUT != "-":
    with bpy.context.temp_override(scene=scene, view_layer=scene.view_layers[0]):
        bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_active_scene=True, export_yup=True, export_animations=False, export_texcoords=False, export_vertex_color="ACTIVE")
    print("SAVED", OUT, os.path.getsize(OUT))
