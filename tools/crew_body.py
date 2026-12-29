"""Reads MakeHuman's body model (free for any use, CC0) and gives it a shape and a pose.

The model's files are not part of this project. They come with the Python package "anny" on PyPI,
in anny/data/mpfb2. Everything here uses MakeHuman's own axes (y up, the face towards +z) in metres.
"""
import gzip, json, os
from functools import lru_cache
import numpy as np

class Source:
    def __init__(self, folder):
        self.folder = folder
        points, uv, group = [], [], None
        self.faces, self.corners = {}, {}
        for line in open(os.path.join(folder, "3dobjs/base.obj")):
            p = line.split()
            if not p: continue
            if p[0] == "v": points.append([float(x) for x in p[1:4]])
            elif p[0] == "vt": uv.append([float(x) for x in p[1:3]])
            elif p[0] == "g": group = p[1]
            elif p[0] == "f":
                c = [q.split("/") for q in p[1:]]
                self.faces.setdefault(group, []).append([int(q[0])-1 for q in c])
                self.corners.setdefault(group, []).append([int(q[1])-1 for q in c])
        self.base, self.uv = np.array(points), np.array(uv)
        self.bones = json.load(open(os.path.join(folder, "rigs/standard/rig.game_engine.json")))
        weights = json.load(open(os.path.join(folder, "rigs/standard/weights.game_engine.json")))["weights"]
        self.order = []
        while len(self.order) < len(self.bones):
            self.order += [b for b in self.bones if b not in self.order and (not self.bones[b]["parent"] or self.bones[b]["parent"] in self.order)]
        self.weight = np.zeros((len(points), len(self.order)))
        for b, pairs in weights.items():
            if b in self.order:
                for v, w in pairs: self.weight[int(v), self.order.index(b)] = w
        total = self.weight.sum(1); self.weight[total == 0, 0] = 1
        self.weight /= self.weight.sum(1, keepdims=True)

    @lru_cache(None)
    def target(self, name):
        rows = [r.split() for r in gzip.open(os.path.join(self.folder, "targets", name+".target.gz"), "rt") if r.strip() and not r.startswith("#")]
        return np.array([int(r[0]) for r in rows], int), np.array([[float(x) for x in r[1:4]] for r in rows]).reshape(-1, 3)

    def shape(self, amounts):
        p = self.base.copy()
        for name, k in amounts.items():
            both = [name.replace("*-", s) for s in ("l-", "r-")] if "*-" in name else [name.replace("@", s) for s in ("left", "right")] if "@" in name else [name]
            for n in both:
                at, move = self.target(n); p[at] += move*k
        p *= .1
        p[:, 1] -= p[np.unique(self.faces["body"]), 1].min()
        return p

    def joint(self, p, end):
        if "cube_name" in end: return p[np.unique(self.faces[end["cube_name"]])].mean(0)
        if "vertex_indices" in end: return p[end["vertex_indices"]].mean(0)
        return p[end["vertex_index"]]

    def pose(self, p, turn={}, reach={}, face={}, move=(0, 0, 0)):
        """Works out how far every bone turns.
        turn: a bone's own turn (axis, angle). reach: upper bone -> (where the lower bone ends, where the joint points).
        face: bone -> (direction along it, second direction), both for the finished pose, with the same two at rest."""
        heads = {b: self.joint(p, self.bones[b]["head"]) for b in self.order}
        tails = {b: self.joint(p, self.bones[b]["tail"]) for b in self.order}
        R, at, aim = {}, {}, {}
        for b in self.order:
            q = self.bones[b]["parent"]
            r, h = (R[q], at[q]+R[q]@(heads[b]-heads[q])) if q else (np.eye(3), heads[b])
            if b == "pelvis": h = h+np.array(move)
            if b in turn: r = r@spin(*turn[b])
            if b in reach:
                lower = next(c for c in self.order if self.bones[c]["parent"] == b)
                end = next(c for c in self.order if self.bones[c]["parent"] == lower)
                goal, pole = (np.array(v, float) for v in reach[b])
                l1, l2 = np.linalg.norm(heads[lower]-heads[b]), np.linalg.norm(heads[end]-heads[lower])
                way = goal-h; d = min(np.linalg.norm(way), (l1+l2)*.999); way = unit(way)
                out = unit(pole-way*(pole@way)); k = (l1*l1+d*d-l2*l2)/(2*l1*d)
                knee = h+way*l1*k+out*l1*np.sqrt(max(0, 1-k*k))
                aim[b] = (heads[lower]-heads[b], knee-h); aim[lower] = (heads[end]-heads[lower], h+way*d-knee)
            if b in aim: r = swing(r@aim[b][0], aim[b][1])@r
            if b in face: r = frame(*face[b][0])@frame(*face[b][1]).T
            R[b], at[b] = r, h
        self.local = {b: R[self.bones[b]["parent"]].T@R[b] if self.bones[b]["parent"] else R[b] for b in self.order}
        return heads, tails, self.local, np.array(move, float)

    def bend(self, p, pose, t=1.0):
        """Moves the body's points into the pose, or part of the way there."""
        heads, tails, local, move = pose; R, at = {}, {}; out = np.zeros_like(p)
        for i, b in enumerate(self.order):
            q = self.bones[b]["parent"]; l = part(local[b], t)
            R[b], at[b] = (R[q]@l, at[q]+R[q]@(heads[b]-heads[q])) if q else (l, heads[b])
            if b == "pelvis": at[b] = at[b]+move*t
            w = self.weight[:, i:i+1]
            if w.any(): out += w*((p-heads[b])@R[b].T+at[b])
        return out, {b: (at[b], at[b]+R[b]@(tails[b]-heads[b]), R[b]) for b in self.order}

    def hand(self, p, side):
        """The palm at rest: along the fingers, across them towards the thumb, and out of the palm."""
        j = {b: self.joint(p, self.bones[b+"_"+side]["head"]) for b in ("hand", "middle_01", "index_01", "pinky_01")}
        along = unit(j["middle_01"]-j["hand"]); across = j["index_01"]-j["pinky_01"]; across = unit(across-along*(across@along))
        return along, across, np.cross(along, across)*(1 if side == "l" else -1)

def frame(a, b):
    a = unit(np.array(a, float)); b = np.array(b, float); b = unit(b-a*(a@b))
    return np.array([a, b, np.cross(a, b)]).T
def part(R, t):
    angle = np.arccos(np.clip((np.trace(R)-1)/2, -1, 1))
    if angle < 1e-6 or t == 1: return R if t == 1 else np.eye(3)
    return spin((R[2, 1]-R[1, 2], R[0, 2]-R[2, 0], R[1, 0]-R[0, 1]), angle*t)
unit = lambda v: v/np.linalg.norm(v)
def spin(axis, angle):
    x, y, z = unit(np.asarray(axis, float)); K = np.array([[0, -z, y], [z, 0, -x], [-y, x, 0]])
    return np.eye(3)+np.sin(angle)*K+(1-np.cos(angle))*K@K
def swing(a, b):
    a, b = unit(a), unit(b); axis = np.cross(a, b); s = np.linalg.norm(axis)
    return np.eye(3) if s < 1e-9 else spin(axis, np.arctan2(s, a@b))
