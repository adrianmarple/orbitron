# Add GND stitching vias where F.Cu and B.Cu GND pours are both filled and nothing else is nearby.
# Dense fence along RF_ANT / LNA_IN, sparse grid elsewhere.
import sys, math
import pcbnew

PCB = sys.argv[1]
b = pcbnew.LoadBoard(PCB)
mm = pcbnew.FromMM
OX, OY = 100.0, 100.0
VD, VDR = 0.45, 0.2
CL = 0.2
gnd = b.FindNet("GND")
bb = b.GetBoardEdgesBoundingBox()
LEN = pcbnew.ToMM(bb.GetRight()) - OX
W = pcbnew.ToMM(bb.GetBottom()) - OY
zones = {L: [z for z in b.Zones() if z.GetNetname() == "GND" and z.IsOnLayer(L) and not z.GetIsRuleArea()] for L in (pcbnew.F_Cu, pcbnew.B_Cu)}
pads = [p for fp in b.GetFootprints() for p in fp.Pads()]
tracks = list(b.GetTracks())
rules = [z for fp in b.GetFootprints() for z in fp.Zones() if z.GetIsRuleArea()]
placed = []

def ok(x, y):
    if x < 0.6 or y < 0.6 or x > LEN - 0.6 or y > W - 0.6:
        return False
    p = pcbnew.VECTOR2I(mm(OX + x), mm(OY + y))
    for L, zs in zones.items():
        if not any(z.HitTestFilledArea(L, p, mm(VD / 2 + 0.05)) for z in zs):
            return False
    for z in rules:
        if z.Outline().Contains(p):
            return False
    for it in pads + tracks:
        if it.GetNetname() == "GND" and not isinstance(it, pcbnew.PCB_VIA):
            continue
        acc = VD / 2 + CL + (0.15 if isinstance(it, pcbnew.PCB_VIA) or (isinstance(it, pcbnew.PAD) and it.GetDrillSize().x > 0) else 0)
        if it.HitTest(p, mm(acc)):
            return False
    for q in placed:
        if math.hypot(q[0] - x, q[1] - y) < 0.9:
            return False
    return True

def add(x, y):
    v = pcbnew.PCB_VIA(b)
    v.SetPosition(pcbnew.VECTOR2I(mm(OX + x), mm(OY + y)))
    v.SetWidth(pcbnew.F_Cu, mm(VD))
    v.SetDrill(mm(VDR))
    v.SetNet(gnd)
    b.Add(v)
    placed.append((x, y))

# fence: points offset 0.75 mm either side of RF tracks
fence = 0
for t in tracks:
    if t.GetNetname() in ("RF_ANT", "LNA_IN") and not isinstance(t, pcbnew.PCB_VIA):
        s, e = t.GetStart(), t.GetEnd()
        sx, sy = pcbnew.ToMM(s.x) - OX, pcbnew.ToMM(s.y) - OY
        ex, ey = pcbnew.ToMM(e.x) - OX, pcbnew.ToMM(e.y) - OY
        L = math.hypot(ex - sx, ey - sy)
        if L < 0.01:
            continue
        nx, ny = -(ey - sy) / L, (ex - sx) / L
        k = max(1, int(L / 0.8))
        for i in range(k + 1):
            cx, cy = sx + (ex - sx) * i / k, sy + (ey - sy) * i / k
            for sgn in (1, -1):
                for off in (0.75, 0.95):
                    x, y = cx + sgn * nx * off, cy + sgn * ny * off
                    if ok(x, y):
                        add(x, y)
                        fence += 1
                        break
grid = 0
y = 1.0
while y < W - 0.5:
    x = 1.0
    while x < LEN - 0.5:
        if ok(x, y):
            add(x, y)
            grid += 1
        x += 2.5
    y += 2.4
print("fence vias", fence, "grid vias", grid)
pcbnew.SaveBoard(PCB, b)
