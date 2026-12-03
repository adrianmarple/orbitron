# Grid A* router for connections the autorouter left open, with optional rip-up.
# usage: router.py board.kicad_pcb drc.json [soft_cost]
# soft_cost > 0 lets a route cross other nets' tracks/vias at that per-cell cost; crossed items are removed
# (their connections reappear as unconnected and get routed on the next iteration).
import sys, json, re, heapq, math
import pcbnew

PCB, DRC = sys.argv[1], sys.argv[2]
SOFT = float(sys.argv[3]) if len(sys.argv) > 3 else 0
PICK = int(sys.argv[4]) if len(sys.argv) > 4 else -1
b = pcbnew.LoadBoard(PCB)
OX, OY = 100.0, 100.0
R = 0.05
bb = b.GetBoardEdgesBoundingBox()
LEN = pcbnew.ToMM(bb.GetRight()) - OX
W = pcbnew.ToMM(bb.GetBottom()) - OY
NX, NY = int(round(LEN / R)) + 1, int(round(W / R)) + 1
N = NX * NY
LAYERS = [pcbnew.F_Cu, pcbnew.In2_Cu, pcbnew.B_Cu]
MARGIN = 0.035
EDGE = 0.27
CLS_CLEAR = {"Default": 0.15, "Power": 0.15, "HighCurrent": 0.2, "RF": 0.2}
WIDTH = {"Default": 0.15, "Power": 0.2, "HighCurrent": 0.4, "RF": 0.35}
VIA = {"Default": (0.4, 0.2), "Power": (0.45, 0.2), "HighCurrent": (0.6, 0.3), "RF": (0.4, 0.2)}
HOLE2HOLE = 0.25
mm = pcbnew.FromMM

def cls_of(it):
    try:
        return it.GetNetClassName()
    except Exception:
        return "Default"

def pads():
    for fp in b.GetFootprints():
        for pd in fp.Pads():
            yield pd

def layers_of(it):
    return [L for L in LAYERS if it.IsOnLayer(L)]

def fill_poly(grid, pts):
    if len(pts) < 3:
        return
    ys = [p[1] for p in pts]
    iy0 = max(0, int(math.floor(min(ys) / R)))
    iy1 = min(NY - 1, int(math.ceil(max(ys) / R)))
    n = len(pts)
    for iy in range(iy0, iy1 + 1):
        y = iy * R
        xs = []
        for k in range(n):
            x1, y1 = pts[k]
            x2, y2 = pts[(k + 1) % n]
            if (y1 <= y < y2) or (y2 <= y < y1):
                xs.append(x1 + (y - y1) * (x2 - x1) / (y2 - y1))
        xs.sort()
        row = iy * NX
        for a in range(0, len(xs) - 1, 2):
            ix0 = max(0, int(math.ceil(xs[a] / R)))
            ix1 = min(NX - 1, int(math.floor(xs[a + 1] / R)))
            for ix in range(ix0, ix1 + 1):
                grid[row + ix] = 1

def poly_pts(ps):
    for oi in range(ps.OutlineCount()):
        ch = ps.Outline(oi)
        yield [(pcbnew.ToMM(ch.CPoint(j).x) - OX, pcbnew.ToMM(ch.CPoint(j).y) - OY) for j in range(ch.PointCount())]

def raster(grid, it, L, infl):
    ps = pcbnew.SHAPE_POLY_SET()
    it.TransformShapeToPolygon(ps, L, mm(infl), mm(0.005), pcbnew.ERROR_OUTSIDE)
    for pts in poly_pts(ps):
        fill_poly(grid, pts)

def disc(grid, x, y, r):
    for iy in range(max(0, int((y - r) / R)), min(NY - 1, int((y + r) / R) + 1) + 1):
        for ix in range(max(0, int((x - r) / R)), min(NX - 1, int((x + r) / R) + 1) + 1):
            if (ix * R - x) ** 2 + (iy * R - y) ** 2 <= r * r:
                grid[iy * NX + ix] = 1

def edge_block(grid, d):
    k = int(math.ceil(d / R))
    for iy in range(NY):
        for ix in range(NX):
            if ix < k or iy < k or ix > NX - 1 - k or iy > NY - 1 - k:
                grid[iy * NX + ix] = 1

def rule_areas():
    for fp in b.GetFootprints():
        for z in fp.Zones():
            if z.GetIsRuleArea():
                yield z
    for z in b.Zones():
        if z.GetIsRuleArea():
            yield z

def find_item(desc, pos, netname):
    p = pcbnew.VECTOR2I(mm(pos["x"]), mm(pos["y"]))
    kind = desc.split()[0]
    cands = list(pads()) + list(b.GetTracks())
    best = None
    for it in cands:
        if it.GetNetname() != netname or not it.HitTest(p, mm(0.05)):
            continue
        k = "Pad" if isinstance(it, pcbnew.PAD) else ("Via" if isinstance(it, pcbnew.PCB_VIA) else "Track")
        if k == kind:
            return it
        best = best or it
    return best

def route(pair):
    a, c = pair
    net = re.search(r"\[([^\]]+)\]", a["description"]).group(1)
    ia, ic = find_item(a["description"], a["pos"], net), find_item(c["description"], c["pos"], net)
    if ia is None or ic is None:
        return "items not found"
    nc = b.FindNet(net).GetNetClassName()
    w = WIDTH.get(nc, 0.15)
    vd, vdr = VIA.get(nc, (0.4, 0.2))
    own = CLS_CLEAR.get(nc, 0.15)
    hard = {L: bytearray(N) for L in LAYERS}
    soft = {L: bytearray(N) for L in LAYERS}
    vhard = bytearray(N)
    vsoft = bytearray(N)
    for it in pads():
        if it.GetNetname() == net:
            continue
        cl = max(own, CLS_CLEAR.get(cls_of(it), 0.15)) + MARGIN
        th = it.GetDrillSize().x > 0
        for L in layers_of(it):
            raster(hard[L], it, L, cl + (0.1 if th else 0) + w / 2)
            raster(vhard, it, L, cl + 0.1 + vd / 2)
    rip_ids = set(x.m_Uuid.AsString() for x in TORIP)
    for it in b.GetTracks():
        if it.m_Uuid.AsString() in rip_ids:
            continue
        isvia = isinstance(it, pcbnew.PCB_VIA)
        if it.GetNetname() == net:
            if isvia:
                p = it.GetPosition()
                disc(vhard, pcbnew.ToMM(p.x) - OX, pcbnew.ToMM(p.y) - OY, it.GetDrillValue() / 1e6 / 2 + HOLE2HOLE + vdr / 2 + MARGIN)
            continue
        cl = max(own, CLS_CLEAR.get(cls_of(it), 0.15)) + MARGIN
        for L in layers_of(it):
            raster(soft[L], it, L, cl + (0.1 if isvia else 0) + w / 2)
            raster(vsoft, it, L, cl + 0.1 + vd / 2)
    for z in rule_areas():
        ps = z.Outline()
        for L in LAYERS:
            if z.IsOnLayer(L):
                for pts in poly_pts(ps):
                    fill_poly(hard[L], pts)
                    fill_poly(vhard, pts)
    for L in LAYERS:
        edge_block(hard[L], EDGE + w / 2)
    edge_block(vhard, EDGE + vd / 2)
    start = {L: bytearray(N) for L in LAYERS}
    goal = {L: bytearray(N) for L in LAYERS}
    for L in layers_of(ia):
        raster(start[L], ia, L, 0)
    for L in layers_of(ic):
        raster(goal[L], ic, L, 0)
    gc_ = [i for L in LAYERS for i in range(N) if goal[L][i]]
    if not gc_:
        return "empty goal"
    tx = sum(i % NX for i in gc_) / len(gc_)
    ty = sum(i // NX for i in gc_) / len(gc_)
    VCOST = 25
    openq = []
    g = {}
    prev = {}
    for li, L in enumerate(LAYERS):
        for i in range(N):
            if start[L][i]:
                g[(li, i)] = 0
                heapq.heappush(openq, (math.hypot(i % NX - tx, i // NX - ty), 0, (li, i)))
    D = [(1, 0, 1), (-1, 0, 1), (0, 1, 1), (0, -1, 1), (1, 1, 1.414), (1, -1, 1.414), (-1, 1, 1.414), (-1, -1, 1.414)]
    end = None
    seen = 0
    while openq:
        f, gc, st = heapq.heappop(openq)
        if g.get(st, 1e18) < gc:
            continue
        li, i = st
        L = LAYERS[li]
        if goal[L][i]:
            end = st
            break
        seen += 1
        if seen > 2500000:
            break
        x, y = i % NX, i // NX
        for dx, dy, cst in D:
            nx, ny = x + dx, y + dy
            if nx < 0 or ny < 0 or nx >= NX or ny >= NY:
                continue
            j = ny * NX + nx
            if not (start[L][j] or goal[L][j]):
                if hard[L][j]:
                    continue
                if soft[L][j]:
                    if not SOFT:
                        continue
                    cst += SOFT
            ns = (li, j)
            ng = gc + cst
            if ng < g.get(ns, 1e18):
                g[ns] = ng
                prev[ns] = st
                heapq.heappush(openq, (ng + math.hypot(nx - tx, ny - ty), ng, ns))
        if not vhard[i] and (SOFT or not vsoft[i]):
            vc = VCOST + (SOFT * 4 if vsoft[i] else 0)
            for lj in range(len(LAYERS)):
                if lj == li:
                    continue
                ns = (lj, i)
                ng = gc + vc
                if ng < g.get(ns, 1e18):
                    g[ns] = ng
                    prev[ns] = st
                    heapq.heappush(openq, (ng + math.hypot(x - tx, y - ty), ng, ns))
    if end is None:
        return "no path (%d expanded)" % seen
    path = [end]
    while path[-1] in prev:
        path.append(prev[path[-1]])
    path.reverse()

    # rip up crossed items of other nets
    ripped = set()
    if SOFT:
        crossed = []
        for k, (li, i) in enumerate(path):
            L = LAYERS[li]
            if soft[L][i] and not (start[L][i] or goal[L][i]):
                crossed.append((L, i, False))
            if k and path[k - 1][0] != li and vsoft[i]:
                crossed.append((L, i, True))
        for it in list(b.GetTracks()):
            if it.GetNetname() == net:
                continue
            isvia = isinstance(it, pcbnew.PCB_VIA)
            cl = max(own, CLS_CLEAR.get(cls_of(it), 0.15)) + MARGIN
            for L, i, viapt in crossed:
                p = pcbnew.VECTOR2I(mm(OX + (i % NX) * R), mm(OY + (i // NX) * R))
                acc = cl + (0.1 if isvia else 0) + (vd if viapt else w) / 2 + R
                if (viapt or it.IsOnLayer(L)) and it.HitTest(p, mm(acc)):
                    ripped.add(it.GetNetname())
                    TORIP.append(it)
                    break

    netobj = b.FindNet(net)

    def clear_line(L, p, q):
        n = int(max(abs(q[0] - p[0]), abs(q[1] - p[1])) * 2) + 1
        for k in range(n + 1):
            x = p[0] + (q[0] - p[0]) * k / n
            y = p[1] + (q[1] - p[1]) * k / n
            for cx in (int(math.floor(x)), int(math.ceil(x))):
                for cy in (int(math.floor(y)), int(math.ceil(y))):
                    j = cy * NX + cx
                    if (hard[L][j] or (soft[L][j] and not SOFT)) and not start[L][j] and not goal[L][j]:
                        return False
        return True

    def flush(seg):
        L = LAYERS[seg[0][0]]
        raw = [(i % NX, i // NX) for li, i in seg]
        pts = [raw[0]]
        k = 0
        while k < len(raw) - 1:
            j = len(raw) - 1
            while j > k + 1 and not clear_line(L, raw[k], raw[j]):
                j -= 1
            pts.append(raw[j])
            k = j
        for k in range(len(pts) - 1):
            t = pcbnew.PCB_TRACK(b)
            t.SetStart(pcbnew.VECTOR2I(mm(OX + pts[k][0] * R), mm(OY + pts[k][1] * R)))
            t.SetEnd(pcbnew.VECTOR2I(mm(OX + pts[k + 1][0] * R), mm(OY + pts[k + 1][1] * R)))
            t.SetWidth(mm(w))
            t.SetLayer(L)
            t.SetNet(netobj)
            b.Add(t)
        return len(pts) - 1

    added = 0
    seg = [path[0]]
    for st in path[1:]:
        if st[0] != seg[-1][0]:
            added += flush(seg)
            i = st[1]
            v = pcbnew.PCB_VIA(b)
            v.SetPosition(pcbnew.VECTOR2I(mm(OX + (i % NX) * R), mm(OY + (i // NX) * R)))
            v.SetWidth(pcbnew.F_Cu, mm(vd))
            v.SetDrill(mm(vdr))
            v.SetNet(netobj)
            b.Add(v)
            seg = [st]
        else:
            seg.append(st)
    added += flush(seg)
    return "routed %d segments" % added + (" ripped %s" % sorted(ripped) if ripped else "")

TORIP = []
d = json.load(open(DRC))
pairs = [x["items"] for x in d["unconnected_items"] if not any("Zone" in i["description"] for i in x["items"])]
if PICK >= 0 and pairs:
    pairs = [pairs[PICK % len(pairs)]]
for its in pairs:
    net = re.search(r"\[([^\]]+)\]", its[0]["description"]).group(1)
    print(net, "->", route(its), flush=True)
for t in b.GetTracks():
    if isinstance(t, pcbnew.PCB_VIA):
        vd, vdr = VIA.get(t.GetNetClassName(), (0.4, 0.2))
        if t.GetWidth(pcbnew.F_Cu) < mm(vd):
            t.SetWidth(pcbnew.F_Cu, mm(vd))
            t.SetDrill(mm(vdr))
gone = set()
for it in TORIP:
    if id(it) in gone:
        continue
    gone.add(id(it))
    b.Remove(it)
pcbnew.SaveBoard(PCB, b)
