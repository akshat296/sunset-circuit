"""Builds the car of the game in Blender and saves it as a .glb file.

  blender --background --python tools/car_model.py -- public/car.glb
  blender --background --python tools/car_model.py -- public/car-fine.glb fine

Without a file name it only builds the car, so you can open this script in Blender's Scripting tab and
look at the result. The front is +X, sizes are metres.

The body is one smooth skin, made from cross-sections. Windows, lamps, grilles and the gaps between the
panels are cut out of a copy of that skin and laid on top of it, so they follow every curve.
"""
import bpy, bmesh, math, sys
from mathutils import Matrix, Vector

args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [a for a in sys.argv[1:] if a.endswith(".glb") or a in ("fine", "preview")]
FINE = "fine" in args or not args
OUT = next((a for a in args if a.endswith(".glb")), None)
scene = bpy.data.scenes.new("Game car")

# ---------- materials: name, colour, roughness, metal ----------
def material(name, color, rough, metal=0.0, emit=0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit:
        b.inputs["Emission Color"].default_value = (*color, 1)
        b.inputs["Emission Strength"].default_value = emit
    m.diffuse_color = (*color, 1)
    return m
PAINT = material("Car paint", (.85, .16, .012), .25, .3)
GLASS = material("Glass", (.010, .013, .017), .05, .1)
BLACK = material("Black trim", (.010, .010, .011), .5)
GLOSS = material("Gloss black", (.012, .012, .014), .12)
CARBON = material("Dark grey trim", (.035, .036, .04), .42, .2)
TYRE = material("Tyre", (.016, .016, .017), .88)
RIM = material("Rim", (.10, .10, .11), .25, .9)
STEEL = material("Steel", (.42, .42, .43), .35, 1)
CALIPER = material("Brake caliper", (.80, .78, .72), .4)
PLATE = material("Number plate", (.72, .72, .68), .5)
LAMP = material("Headlight", (1, .95, .86), .2, 0, 6)
TAIL = material("Tail light", (1, .03, .015), .3, 0, 4)

# ---------- small tools ----------
def curve(keys):
    """A smooth curve through (x, value) points that never swings past them."""
    xs, ys = zip(*sorted(keys)); n = len(xs)
    d = [(ys[i+1]-ys[i])/(xs[i+1]-xs[i]) for i in range(n-1)]
    m = [d[0]] + [0 if d[i-1]*d[i] <= 0 else 2*d[i-1]*d[i]/(d[i-1]+d[i]) for i in range(1, n-1)] + [d[-1]]
    def at(x):
        x = min(max(x, xs[0]), xs[-1]); i = min(max(sum(1 for q in xs if q <= x)-1, 0), n-2)
        h = xs[i+1]-xs[i]; t = (x-xs[i])/h
        return (ys[i]*(1+2*t)*(1-t)**2 + m[i]*h*t*(1-t)**2 + ys[i+1]*t*t*(3-2*t) + m[i+1]*h*t*t*(t-1))
    return at
def bump(x, middle, width): return math.exp(-((x-middle)/width)**2)
def spline(points, steps):
    """A smooth line through 2D points, steps pieces between each two."""
    out = []
    P = [points[0]] + list(points) + [points[-1]]
    for i in range(1, len(P)-2):
        for k in range(steps):
            t = k/steps; a, b, c, d = P[i-1], P[i], P[i+1], P[i+2]
            out.append(tuple(.5*(2*b[j]+(c[j]-a[j])*t+(2*a[j]-5*b[j]+4*c[j]-d[j])*t*t+(3*b[j]-a[j]-3*c[j]+d[j])*t**3) for j in (0, 1)))
    return out + [tuple(points[-1])]

parts = {"CarBody": []}
def add(verts, faces, mat, group="CarBody", smooth=True, sharp=math.radians(38)):
    me = bpy.data.meshes.new(mat.name); me.from_pydata(verts, [], faces); me.materials.append(mat)
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    return keep(me, group, smooth, sharp)
def keep(me, group, smooth=True, sharp=math.radians(38)):
    me.polygons.foreach_set("use_smooth", [smooth]*len(me.polygons))
    if smooth: me.set_sharp_from_angle(angle=sharp)
    o = bpy.data.objects.new(me.name, me); scene.collection.objects.link(o); parts.setdefault(group, []).append(o)
    return o
def rings(sections, close=True):
    n = len(sections[0]); v = [p for s in sections for p in s]
    f = [(i*n+j, i*n+(j+1)%n, (i+1)*n+(j+1)%n, (i+1)*n+j) for i in range(len(sections)-1) for j in range(n)]
    if close: f += [tuple(range(n)), tuple(range((len(sections)-1)*n, len(sections)*n))]
    return v, f
def box(size, at, mat, turn=(0, 0, 0), group="CarBody", round_=.0):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    if round_: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=round_, segments=2 if FINE else 1, affect="EDGES", profile=.6)
    from mathutils import Euler
    bm.transform(Matrix.Translation(at) @ Euler(turn).to_matrix().to_4x4())
    me = bpy.data.meshes.new(mat.name); bm.to_mesh(me); bm.free(); me.materials.append(mat)
    return keep(me, group)
def lathe(profile, mat, n, group, at=(0, 0, 0), axis="Y", side=1, sharp=math.radians(38)):
    v = []
    for r, w in profile:
        for t in range(n):
            a, b = r*math.cos(t*math.tau/n), r*math.sin(t*math.tau/n)
            v.append((at[0]+a, at[1]+w*side, at[2]+b) if axis == "Y" else (at[0]+w, at[1]+a, at[2]+b))
    f = [(i*n+t, i*n+(t+1)%n, (i+1)*n+(t+1)%n, (i+1)*n+t) for i in range(len(profile)-1) for t in range(n)]
    return add(v, f, mat, group, sharp=sharp)

# ---------- the skin of the body ----------
FRONT, REAR = 2.24, -2.22
WHEEL_X, WHEEL_Y, WHEEL_R = 1.35, .80, .34
half_width = curve([(-2.22,.84),(-2.0,.90),(-1.35,.915),(-.7,.895),(0,.880),(.8,.880),(1.35,.900),(1.9,.875),(2.24,.79)])
bottom = curve([(-2.22,.36),(-1.9,.27),(-1.35,.19),(-.6,.150),(.8,.150),(1.35,.165),(1.9,.155),(2.24,.165)])
shoulder = curve([(-2.22,.825),(-2.0,.865),(-1.35,.880),(-.6,.835),(0,.800),(.8,.775),(1.35,.745),(1.8,.655),(2.05,.565),(2.24,.460)])
deck = curve([(-2.22,.905),(-2.08,.925),(-1.85,.915),(-1.35,.915),(-.6,.90),(.3,.86),(.8,.800),(1.35,.690),(1.8,.590),(2.05,.530),(2.24,.460)])

def section(x):
    w = half_width(x) + .040*bump(x, WHEEL_X, .42) + .065*bump(x, -WHEEL_X, .50)
    b, s, d = bottom(x), shoulder(x), deck(x)
    s += .062*bump(x, WHEEL_X, .44) + .050*bump(x, -WHEEL_X, .55)    # muscles over the wheels
    waist = .030*bump(x, .25, .6) + .085*bump(x, -.62, .27)             # the doors are pulled in, and more in front of the air intake
    mid = b + (s-b)*.50; crease = b + (s-b)*.76
    pts = [(w*.80, b), (w*.955, b+.018), (w*.985-waist*.2, b+.07), (w-waist, mid), (w*.992-waist*.45, crease),
           (w*.955, s-.022), (w*.88, s+.004), (w*.66, (s*.35+d*.65)), (w*.36, d-.004), (0, d)]
    return spline(pts, 3 if FINE else 2)

def shape_ends(x, y, z):
    """Seen from above the nose and the tail are round, and the front leans back."""
    w = half_width(0)
    if x > 1.2: x -= ((x-1.2)/(FRONT-1.2))**2 * .40*abs(y/w)**2.6
    if x < -1.4: x += ((x+1.4)/(REAR+1.4))**2 * .22*abs(y/w)**2.6
    if x > 1.9: x -= .10*max(0, (z-.42)/.2)**2*((x-1.9)/(FRONT-1.9))
    if x < -1.9: x += .16*max(0, (.62-z)/.35)**1.5*((x+1.9)/(REAR+1.9))
    return (x, y, z)

steps = 78 if FINE else 26
xs = [REAR + (FRONT-REAR)*(.5-.5*math.cos(math.pi*(i/steps)))*.55 + (FRONT-REAR)*(i/steps)*.45 for i in range(steps+1)]
sections = []
def full(x, half): return [(x, y, z) for y, z in half] + [(x, -y, z) for y, z in half[-2::-1]]
def cap(x, out):
    """Closes an end: the last section shrinks towards its middle, with a rounded edge."""
    base = section(x); zs = [p[1] for p in base]; zm = (min(zs)+max(zs))/2
    grow = [(.985, .016), (.955, .028), (.90, .037), (.72, .043), (.45, .046), (.18, .047)] if FINE else [(.965, .026), (.80, .042), (.35, .046)]
    return [full(x+out*dx, [(y*k, zm+(z-zm)*k) for y, z in base]) for k, dx in grow]
sections = cap(REAR, -1)[::-1] + [full(x, section(x)) for x in xs] + cap(FRONT, 1)
sections = [[shape_ends(*p) for p in s] for s in sections]
skin = add(*rings(sections), PAINT); parts["CarBody"].remove(skin)

# cut the wheel arches. What the cut leaves behind is the black inside of the arch.
skin.data.materials.append(BLACK)
cutters = []
for sx in (WHEEL_X, -WHEEL_X):
    for sy in (1, -1):
        n = 56 if FINE else 28; r = .392
        v = [(sx+r*math.cos(t*math.tau/n), sy*y, WHEEL_R+.012+r*math.sin(t*math.tau/n)) for y in (.56, 1.2) for t in range(n)]
        f = [(t, (t+1)%n, n+(t+1)%n, n+t) for t in range(n)] + [tuple(range(n)), tuple(range(n, 2*n))]
        c = add(v, f, BLACK); parts["CarBody"].remove(c); cutters.append(c)
        mod = skin.modifiers.new("Arch", "BOOLEAN"); mod.object = c; mod.operation = "DIFFERENCE"; mod.solver = "EXACT"
scene.view_layers[0].update()
cut = bpy.data.meshes.new_from_object(skin.evaluated_get(scene.view_layers[0].depsgraph))
for o in [skin] + cutters: bpy.data.objects.remove(o)
if len(cut.materials) < 2: cut.materials.append(BLACK)
for p in cut.polygons:
    c, n = p.center, p.normal
    inside = any(math.hypot(c.x-s*WHEEL_X, c.z-WHEEL_R-.012) < .3935 for s in (1, -1)) and abs(c.y) < .985
    p.material_index = 1 if (n.z < -.75 and c.z < .4) or inside else 0
keep(cut, "CarBody", sharp=math.radians(40))

# ---------- the cabin ----------
roof = curve([(1.32,.765),(1.0,.895),(.6,1.030),(.2,1.115),(-.2,1.140),(-.65,1.112),(-1.15,1.030),(-1.65,.950),(-2.02,.895)])
base_w = curve([(1.32,.50),(1.0,.665),(.5,.735),(-.2,.735),(-.8,.68),(-1.4,.53),(-2.02,.34)])
def cabin_section(x):
    t, w = roof(x), base_w(x); b = .70; h = t-b
    lean = .50*h
    top = w-lean
    return spline([(w, b), (w-lean*.42, b+h*.45), (top+.030, t-.055-.05*h), (top*.86, t-.016), (top*.5, t-.002), (0, t)], 4 if FINE else 2)
n = 44 if FINE else 16
cx = [-2.02 + 3.34*(i/n) for i in range(n+1)]
def cabin_end(x, y, z):
    if x > .2: x -= ((x-.2)/1.12)**1.5*.26*abs(y/.6)**2.2
    if x < -1.0: x += ((x+1.0)/-.98)**1.5*.16*abs(y/.6)**2.2
    return (x, y, z)
cabin = add(*rings([[cabin_end(*p) for p in full(x, cabin_section(x))] for x in cx]), PAINT, sharp=math.radians(60))
SKIN, CABIN = cut, cabin.data

# ---------- pieces cut out of the skin ----------
def convex(points):
    area = sum(points[i-1][0]*points[i][1]-points[i][0]*points[i-1][1] for i in range(len(points)))
    return points if area > 0 else points[::-1]
def patch(source, view, outline, mat, lift=.003, where=None, group="CarBody"):
    """Lays the part of the skin inside a convex outline on top of it. view: side (x, z), end (y, z) or top (x, y)."""
    bm = bmesh.new(); bm.from_mesh(source)
    axes = {"side": (0, 2), "end": (1, 2), "top": (0, 1)}[view]
    pts = convex([tuple(p) for p in outline])
    lo = [min(p[k] for p in pts) for k in (0, 1)]; hi = [max(p[k] for p in pts) for k in (0, 1)]
    far = [f for f in bm.faces if (where and not where(f.calc_center_median(), f.normal))
           or any(all(v.co[axes[k]] < lo[k] for v in f.verts) or all(v.co[axes[k]] > hi[k] for v in f.verts) for k in (0, 1))
           or (source is SKIN and f.material_index == 1)]
    bmesh.ops.delete(bm, geom=far, context="FACES")
    for i in range(len(pts)):
        a, b = pts[i-1], pts[i]
        co, no = [0, 0, 0], [0, 0, 0]
        co[axes[0]], co[axes[1]] = a
        no[axes[0]], no[axes[1]] = b[1]-a[1], a[0]-b[0]
        if math.hypot(*no) < 1e-9: continue
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:]+bm.edges[:]+bm.faces[:], plane_co=co, plane_no=no, clear_outer=True, dist=1e-6)
    if not bm.faces: bm.free(); return None
    bm.normal_update()
    for v in bm.verts: v.co += v.normal*lift
    for f in bm.faces: f.material_index = 0
    me = bpy.data.meshes.new(mat.name); bm.to_mesh(me); bm.free(); me.materials.clear(); me.materials.append(mat)
    return keep(me, group)
def grown(points, by):
    """The outline moved outwards, for the dark edge around a window."""
    pts = convex(points); out = []
    for i in range(len(pts)):
        a, b, c = pts[i-1], pts[i], pts[(i+1) % len(pts)]
        def normal(p, q):
            l = math.hypot(q[0]-p[0], q[1]-p[1]) or 1; return ((q[1]-p[1])/l, (p[0]-q[0])/l)
        n1, n2 = normal(a, b), normal(b, c); s = 1+n1[0]*n2[0]+n1[1]*n2[1]
        out.append((b[0]+by*(n1[0]+n2[0])/max(s, .5), b[1]+by*(n1[1]+n2[1])/max(s, .5)))
    return out
def gap(source, view, line, width=.0075, where=None, mat=BLACK, lift=.0016):
    """A thin dark line along the skin: the gap between two panels."""
    if not FINE: return
    for p, q in zip(line, line[1:]):
        if math.dist(p, q) < 1e-6: continue
        l = math.hypot(q[0]-p[0], q[1]-p[1]); ux, uy = (q[0]-p[0])/l, (q[1]-p[1])/l; h = width/2
        p2, q2 = (p[0]-ux*h*.6, p[1]-uy*h*.6), (q[0]+ux*h*.6, q[1]+uy*h*.6)
        patch(source, view, [(p2[0]-uy*h, p2[1]+ux*h), (q2[0]-uy*h, q2[1]+ux*h), (q2[0]+uy*h, q2[1]-ux*h), (p2[0]+uy*h, p2[1]-ux*h)], mat, lift, where)
def mirrored(points): return [(-a, b) for a, b in points]
def facing(axis, sign, limit=.15): return lambda c, n: n[axis]*sign > limit
is_front = lambda c, n: c.x > 1.3 and n.x > .12
is_rear = lambda c, n: c.x < -1.6 and n.x < -.12
upper = lambda c, n: n.z > .3
side_of = lambda s: (lambda c, n: n.y*s > .3)

# windows
for s in (1, -1):
    around = spline([(.98,.815),(.72,.925),(.42,1.010),(.05,1.062),(-.35,1.062),(-.70,1.005),(-.93,.900)], 4) + [(-.86,.850)]
    window = spline([(.90,.822),(.68,.915),(.40,.988),(.05,1.038),(-.30,1.040)], 4) + [(-.42,.845)]
    quarter = [(-.47,.848)] + spline([(-.36,1.036),(-.66,.990),(-.88,.898)], 4) + [(-.84,.865)]
    patch(CABIN, "side", around, GLOSS, .0025, side_of(s))
    patch(CABIN, "side", window, GLASS, .005, side_of(s))
    patch(CABIN, "side", quarter, GLASS, .005, side_of(s))
screen_out = spline([(1.10,-.62),(1.25,-.32),(1.285,0),(1.25,.32),(1.10,.62)], 4) + [(.40,.515),(.335,.3),(.32,0),(.335,-.3),(.40,-.515)]
patch(CABIN, "top", screen_out, GLOSS, .0025, lambda c, n: c.x > .1 and n.z > .1 and n.x > .10)
patch(CABIN, "top", grown(screen_out, -.026), GLASS, .005, lambda c, n: c.x > .1 and n.z > .1 and n.x > .10)
# the engine cover: glass over the engine, then slats that let the heat out
cover = [(-1.78,-.24),(-1.80,0),(-1.78,.24),(-.86,.40),(-.80,.2),(-.79,0),(-.80,-.2),(-.86,-.40)]
patch(CABIN, "top", cover, GLOSS, .0025, lambda c, n: c.x < -.5 and n.z > .3)
patch(CABIN, "top", [(-1.15,-.315),(-1.15,.315),(-.89,.365),(-.84,0),(-.89,-.365)], GLASS, .005, lambda c, n: c.x < -.5 and n.z > .3)
for k in range(6 if FINE else 3):
    x = -1.24 - k*(.092 if FINE else .18); w = .29 - k*(.016 if FINE else .032)
    box((.075, 2*w, .010), (x, 0, roof(x)+.016), CARBON, (0, -.42, 0))

# front: lamps, grille, air intakes
for s in (1, -1):
    m = (lambda p: p) if s > 0 else mirrored
    patch(SKIN, "end", m([(.50,.430),(.56,.425),(.72,.475),(.83,.580),(.835,.640),(.78,.625),(.62,.525)]), GLOSS, .003, is_front)
    patch(SKIN, "end", m([(.535,.442),(.70,.497),(.70,.508),(.545,.456)]), LAMP, .006, is_front)
    patch(SKIN, "end", m([(.70,.497),(.80,.592),(.80,.606),(.70,.508)]), LAMP, .006, is_front)
    for y, z in ((.655,.522),(.725,.573)):
        patch(SKIN, "end", m([(y+.020*math.cos(k*math.tau/10), z+.012*math.sin(k*math.tau/10)) for k in range(10)]), LAMP, .006, is_front)
    patch(SKIN, "end", m([(.52,.205),(.78,.215),(.82,.30),(.77,.385),(.60,.345)]), BLACK, .003, is_front)
    patch(SKIN, "end", m([(.56,.262),(.80,.285),(.80,.296),(.56,.273)]), CARBON, .010, is_front)
patch(SKIN, "end", [(-.44,.205),(.44,.205),(.52,.33),(.40,.355),(-.40,.355),(-.52,.33)], BLACK, .003, is_front)
for z in ((.235,.265,.295,.325) if FINE else (.28,)):
    w = .40+(z-.205)*.6
    patch(SKIN, "end", [(-w,z),(w,z),(w,z+.007),(-w,z+.007)], CARBON, .010, is_front)
gap(SKIN, "end", [(-.80,.415),(-.60,.395),(-.46,.385),(.46,.385),(.60,.395),(.80,.415)], where=is_front)

# rear: light strip, open mesh, plate, diffuser, exhausts
patch(SKIN, "end", [(-.88,.680),(-.80,.520),(.80,.520),(.88,.680),(.86,.785),(.78,.805),(-.78,.805),(-.86,.785)], BLACK, .003, is_rear)
if FINE:
    for k in range(-13, 14): patch(SKIN, "end", [(k*.06-.0025,.535),(k*.06+.0025,.535),(k*.06+.0025,.700),(k*.06-.0025,.700)], CARBON, .007, is_rear)
    for z in (.56,.60,.64,.68): patch(SKIN, "end", [(-.82,z-.0025),(.82,z-.0025),(.82,z+.0025),(-.82,z+.0025)], CARBON, .007, is_rear)
patch(SKIN, "end", [(-.84,.748),(.84,.748),(.84,.766),(-.84,.766)], TAIL, .010, is_rear)
for s in (1, -1):
    m = (lambda p: p) if s > 0 else mirrored
    patch(SKIN, "end", m([(.60,.725),(.845,.705),(.845,.722),(.60,.738)]), TAIL, .010, is_rear)
    patch(SKIN, "end", m([(.66,.455),(.79,.470),(.79,.482),(.66,.467)]), TAIL, .004, is_rear)
box((.012,.50,.105), (-2.285,0,.600), PLATE, (0,.10,0), round_=.004)
patch(SKIN, "end", [(-.74,.28),(.74,.28),(.78,.36),(.66,.435),(-.66,.435),(-.78,.36)], BLACK, .004, is_rear)
for y in (-.54,-.36,-.18,.18,.36,.54): box((.40,.012,.13), (-1.99,y,.275), CARBON, (0,.18,0))
for y in (-.075,.075):
    lathe([(.052,.10),(.052,0),(.062,-.005),(.067,.004),(.067,.12)], STEEL, 24 if FINE else 10, "CarBody", (-2.27,y,.445), "X")
    lathe([(0,.05),(.054,.05)], BLACK, 12, "CarBody", (-2.27,y,.445), "X")

# sides: skirts, air intakes, handles, mirrors, panel gaps
for s in (1, -1):
    near = side_of(s)
    patch(SKIN, "side", [(-.92,.13),(.92,.13),(.90,.215),(.4,.232),(-.4,.232),(-.90,.232)], GLOSS, .006, lambda c, n: n.y*s > .05 and c.y*s > .5)
    box((1.74,.05,.014), (0,s*.905,.158), CARBON, round_=.004)
    # the air intake for the engine, with a blade in it
    patch(SKIN, "side", spline([(-.44,.350),(-.50,.520),(-.66,.690),(-.90,.745)], 4) + [(-.93,.60),(-.90,.40),(-.70,.330)], BLACK, .003, lambda c, n: n.y*s > .02 and c.y*s > .4)
    box((.40,.030,.016), (-.72,s*.865,.545), PAINT, (0,.42,0), round_=.005)
    patch(SKIN, "side", [(.93,.40),(.89,.56),(.82,.640),(.80,.48),(.85,.36)], BLACK, .003, near)
    door = spline([(.80,.745),(.79,.60),(.74,.40),(.60,.255),(.45,.245)], 4) + spline([(.45,.245),(-.20,.245),(-.34,.32),(-.40,.50),(-.52,.68),(-.62,.80)], 4)[1:]
    gap(SKIN, "side", door, where=near)
    box((.13,.014,.016), (-.22,s*.868,.665), GLOSS, (0,.12,0), round_=.005)
    gap(SKIN, "side", [(1.78,.56),(1.80,.46),(1.77,.34)], where=near)
    gap(SKIN, "side", [(-1.79,.70),(-1.80,.55),(-1.77,.42)], where=near)
    gap(SKIN, "side", [(-1.02+.055*math.cos(k*math.tau/16), .815+.034*math.sin(k*math.tau/16)) for k in range(17)], .006, near)
    # a mirror on a thin arm
    shell = [(-.075,.62,.80),(-.066,.90,.95),(-.030,1,1),(.030,.90,.92),(.075,.62,.66),(.098,.22,.25)]
    ring_n = 14 if FINE else 8
    v, f = rings([[(.80+dx, s*(.965+.098*wy*math.copysign(abs(math.cos(a))**.75, math.cos(a))), .905+.048*wz*math.copysign(abs(math.sin(a))**.75, math.sin(a)))
                   for a in (k*math.tau/ring_n for k in range(ring_n))] for dx, wy, wz in shell])
    add(v, f, PAINT, sharp=math.radians(70))
    box((.006,.150,.070), (.722,s*.965,.905), GLASS, round_=.002)
    box((.055,.19,.016), (.80,s*.815,.855), GLOSS, (s*.32,0,0), round_=.006)

# top: bonnet, vents, boot
hood = spline([(1.98,.36),(1.80,.52),(1.50,.560),(1.25,.53)], 4)
for q in (1, -1):
    gap(SKIN, "top", [(x, q*y) for x, y in hood], where=upper)
    # two openings that let the air out behind the radiator
    patch(SKIN, "top", spline([(1.72,q*.10),(1.74,q*.24),(1.66,q*.36)], 4) + [(1.44,q*.40),(1.40,q*.28),(1.46,q*.10)], BLACK, .004, upper)
    box((.10,.24,.010), (1.60,q*.24,.640), PAINT, (0,-.10,q*.12), round_=.003)
    # slats over the front wheels
    for k in range(5 if FINE else 0): patch(SKIN, "top", [(1.50-k*.065,q*.70),(1.50-k*.065,q*.82),(1.475-k*.065,q*.82),(1.475-k*.065,q*.70)], BLACK, .003, upper)
    gap(CABIN, "top", [(1.17,q*.10-.10),(.95,q*.34-.16)], .014, upper, BLACK, .013)
gap(SKIN, "top", spline([(1.98,-.36),(2.03,-.2),(2.04,0),(2.03,.2),(1.98,.36)], 3), where=upper)
patch(CABIN, "top", [(.14,-.33),(.17,0),(.14,.33),(-.52,.33),(-.55,0),(-.52,-.33)], GLOSS, .0028, upper)
# an air scoop on the roof
v, f = rings([[(x, w*math.cos(a), roof(x)-.02+h*math.sin(a)) for a in (k*math.pi/8 for k in range(9))] for x, w, h in ((-.16,.150,.085),(-.40,.150,.092),(-.75,.115,.080),(-1.10,.06,.045))])
add(v, f, PAINT)
patch(parts["CarBody"][-1].data, "end", [(q*.125*math.cos(k*math.pi/6), roof(-.16)-.005+.058*math.sin(k*math.pi/6)) for q in (1,) for k in range(7)], BLACK, .003, lambda c, n: abs(n.x) > .9 and c.x > -.3)

# the splitter under the nose and the rear wing
def lip(line, thick, mat, chord):
    """A thin blade that follows a line of (x, y, z)."""
    v, f = rings([[(x,y,z),(x-chord,y,z+.004),(x-chord,y,z+thick),(x-.01,y,z+thick*.7)] for x, y, z in line]); add(v, f, mat)
ys = [i/16*.88 for i in range(-16, 17)] if FINE else [i/6*.88 for i in range(-6, 7)]
lip([(2.355-.40*abs(y/.80)**2.6, y, .118) for y in ys], .020, GLOSS, .42)
def blade(x, z, chord, half, mat, tilt):
    """A wing: flat below, round above."""
    shape = [(0,0),(.04,.035),(.18,.075),(.42,.085),(.72,.055),(1,.008),(1,0),(.6,.018),(.2,.008)]
    c, q = math.cos(tilt), math.sin(tilt)
    ys = [half*t for t in (-1,-.5,0,.5,1)]
    v, f = rings([[(x-chord*(a*c-b*q), y, z+chord*(a*q+b*c)) for a, b in shape] for y in ys]); add(v, f, mat, sharp=math.radians(50))
blade(-1.88, 1.155, .30, .86, GLOSS, .10)
blade(-2.13, 1.205, .12, .86, PAINT, .38)
for q in (1, -1):
    box((.44,.014,.17), (-2.04,q*.868,1.180), PAINT, (0,.05,0), round_=.005)
    v, f = rings([[(x+dx, q*.46+dy, z) for dx, dy in ((-w,-.009),(-w,.009),(w,.009),(w,-.009))] for x, z, w in ((-1.86,.86,.13),(-1.93,1.02,.075),(-2.0,1.175,.075))]); add(v, f, GLOSS)

# ---------- wheels ----------
def wheel(tag, sx, sy):
    group, at = f"Wheel_{tag}_spin", (sx, sy*WHEEL_Y, WHEEL_R)
    n = 56 if FINE else 28
    R = WHEEL_R
    tread = [(R-.012,-.122),(R-.003,-.108)] + ([(R,-.085),(R,-.062),(R-.008,-.060),(R-.008,-.050),(R,-.048),(R,-.012),(R-.008,-.010),(R-.008,.010),(R,.012),(R,.048),(R-.008,.050),(R-.008,.060),(R,.062),(R,.085)] if FINE else [(R,-.08),(R,.08)]) + [(R-.003,.108),(R-.012,.122)]
    lathe([(.247,-.112),(.262,-.124),(.300,-.130)] + tread + [(.312,.129),(.285,.130),(.262,.124),(.250,.112)], TYRE, n, group, at, side=sy, sharp=math.radians(50))
    lathe([(.246,-.115),(.236,-.10),(.228,.02),(.226,.085),(.234,.104),(.246,.113),(.253,.111),(.251,.100)], RIM, n, group, at, side=sy)
    lathe([(0,.074),(.022,.076),(.030,.070),(.052,.066),(.058,.050),(.060,-.02)], RIM, 20 if FINE else 10, group, at, side=sy)
    lathe([(.0,.0765),(.021,.0785)], GLOSS, 14 if FINE else 8, group, at, side=sy)
    # twin spokes: narrow, deeper at the hub than at the rim
    for k in range(5):
        for d in (-1, 1):
            a0, a1 = k*math.tau/5 + d*.20, k*math.tau/5 + d*.245
            ring = []
            for r, w, front, deep in ((.040,.017,.066,.020),(.10,.0135,.058,.018),(.17,.0115,.068,.016),(.236,.015,.094,.016)):
                a = a0+(a1-a0)*(r-.04)/.196; c, q = math.cos(a), math.sin(a)
                ring.append([(at[0]+c*r-q*t, at[1]+sy*h, at[2]+q*r+c*t) for t, h in ((-w,front-deep),(-w*.75,front),(w*.75,front),(w,front-deep))])
            add(*rings(ring), RIM, group)
        if FINE:
            a = k*math.tau/5; lathe([(0,.070),(.0065,.070),(.0065,.055)], STEEL, 6, group, (at[0]+.040*math.cos(a),at[1],at[2]+.040*math.sin(a)), side=sy)
    lathe([(.07,.012),(.190,.012),(.190,-.012),(.07,-.012)], STEEL, 40 if FINE else 18, group, at, side=sy)
    # The caliper holds still while the wheel turns, so it belongs to the body.
    v = []
    for i in range(9 if FINE else 5):
        a = math.radians(-32 + 64*i/(8 if FINE else 4)) + (math.pi if sx > 0 else 0)
        v.append([(at[0]+r*math.cos(a), at[1]+sy*y, at[2]+r*math.sin(a)) for r, y in ((.128,.040),(.205,.040),(.212,.030),(.212,-.03),(.128,-.03))])
    add(*rings(v), CALIPER)
for tag, sx, sy in (("FL",WHEEL_X,1),("FR",WHEEL_X,-1),("RL",-WHEEL_X,1),("RR",-WHEEL_X,-1)): wheel(tag, sx, sy)

# ---------- one object per moving part ----------
def join(objects, name, origin):
    for o in objects: o.data.transform(Matrix.Translation(origin).inverted())
    with bpy.context.temp_override(scene=scene, view_layer=scene.view_layers[0], active_object=objects[0], selected_objects=objects, selected_editable_objects=objects):
        bpy.ops.object.join()
    objects[0].name = objects[0].data.name = name
    return objects[0]
total = 0
for group, objects in parts.items():
    if group == "CarBody": o = join(objects, group, (0, 0, 0))
    else:
        tag = group.split("_")[1]
        at = ((1 if tag[0] == "F" else -1)*WHEEL_X, (1 if tag[1] == "L" else -1)*WHEEL_Y, WHEEL_R)
        steer = bpy.data.objects.new(f"Wheel_{tag}", None); scene.collection.objects.link(steer); steer.location = at
        o = join(objects, group, at); o.parent = steer
    o.data.calc_loop_triangles(); total += len(o.data.loop_triangles)
    print(group, len(o.data.loop_triangles), "triangles", [round(q, 3) for q in o.dimensions])
print("TOTAL", total)
if bpy.context.window: bpy.context.window.scene = scene
if OUT:
    with bpy.context.temp_override(scene=scene, view_layer=scene.view_layers[0]):
        bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_active_scene=True, export_yup=True,
                                  export_animations=False, export_texcoords=False)
    print("SAVED", OUT)
