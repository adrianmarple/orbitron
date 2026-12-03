import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pcbnew
from design import PARTS

OUT = sys.argv[1]
NAME = "s3 strip start"
W = 14.0
OX, OY = 100.0, 100.0
F = "/Applications/KiCad/KiCad.app/Contents/SharedSupport/footprints/"
mm = pcbnew.FromMM
P = lambda x, y: pcbnew.VECTOR2I(mm(OX + x), mm(OY + y))

# ---------- project footprints ----------
LIB = os.path.join(OUT, "stripstart.pretty")
os.makedirs(LIB, exist_ok=True)

def make_fp(name, pads):
    t = '(footprint "%s"\n\t(version 20241229)\n\t(generator "pcbnew")\n\t(layer "F.Cu")\n' % name
    t += '\t(property "Reference" "REF**" (at 0 -3 0) (layer "F.SilkS") (hide yes) (effects (font (size 0.6 0.6) (thickness 0.1))))\n'
    t += '\t(property "Value" "%s" (at 0 3 0) (layer "F.Fab") (hide yes) (effects (font (size 0.6 0.6) (thickness 0.1))))\n' % name
    t += '\t(attr smd)\n'
    for num, x, y, w, h in pads:
        t += '\t(pad "%s" smd roundrect (at %g %g) (size %g %g) (layers "F.Cu" "F.Mask") (roundrect_rratio 0.15))\n' % (num, x, y, w, h)
    x0 = min(x - w / 2 for _, x, y, w, h in pads) - 0.25
    x1 = max(x + w / 2 for _, x, y, w, h in pads) + 0.25
    y0 = min(y - h / 2 for _, x, y, w, h in pads) - 0.25
    y1 = max(y + h / 2 for _, x, y, w, h in pads) + 0.25
    t += '\t(fp_rect (start %g %g) (end %g %g) (stroke (width 0.05) (type default)) (fill no) (layer "F.CrtYd"))\n' % (x0, y0, x1, y1)
    t += ')\n'
    open(os.path.join(LIB, name + ".kicad_mod"), "w").write(t)

# WS2815 strip: 4 pads across the strip, each elongated along the strip. Flipped to B.Cu on the board.
make_fp("StripPads_1x04", [(str(i + 1), 0, -4.125 + 2.75 * i, 2.5, 1.6) for i in range(4)])
make_fp("WirePads_1x02", [("1", 0, -1.1, 1.6, 1.6), ("2", 0, 1.1, 1.6, 1.6)])
make_fp("WirePad", [("1", 0, 0, 1.6, 1.6)])
make_fp("PowerPads_1x02", [("1", 0, -6, 2.5, 1.1), ("2", 0, 6, 2.5, 1.1)])

# ---------- placement targets (x along the board from the USB end, y across; y=W is the USB side) ----------
XS = 6.0  # USB-C centreline and strip-pad column
FIXED = {"J1": (XS, W - 2.2, 0), "J2": (XS, W / 2, 0)}
# order = placement priority
BOTTOM = {"U5", "C9", "R5", "U4", "C8", "U3", "L1", "C2", "C3", "C4", "C5", "C6", "C7", "R2", "R3", "R4",
          "C10", "C11", "L2", "C12", "C13", "C14", "C15", "C16", "R7", "C17", "R8",
          "U8", "C23", "R12", "R9", "R10", "C22", "J4"}
TARGET = [
    ("U1", 29, 7, 180), ("Y1", "U1", "53", 3.4, 0), ("C20", "U1", "1", 1.6, 90), ("L4", "U1", "1", 2.8, 0), ("C21", "U1", "1", 4.0, 90), ("J3", "U1", "1", 6.8, 0),
    ("L3", "Y1", "1", 1.8, 90), ("C18", "Y1", "1", 3.0, 90), ("C19", "Y1", "3", 2.2, 90),
    ("C12", "U1", "55", -1.0, 90), ("C13", "U1", "20", -1.0, 0), ("C14", "U1", "46", -1.0, 0), ("C11", "U1", "2", -1.0, 90), ("C10", "U1", "3", -2.4, 90), ("L2", "U1", "2", -3.4, 0),
    ("C16", "U1", "29", -1.0, 0), ("C15", "U1", "29", -2.4, 0), ("R7", "U1", "4", -1.0, 90), ("C17", "U1", "4", -2.4, 90), ("R8", "U1", "5", -1.0, 90),
    ("U7", "U1", "33", 4.6, 0), ("Y2", 45, 3.2, 0),
    ("U2", 15, 10.5, 90), ("R1", 15, 5.8, 0), ("C1", 15, 4.6, 0),
    ("F1", 2.6, 3.0, 90), ("D1", 7.5, 1.6, 0), ("U6", 11, 4.5, 0),
    ("U5", 22.5, 3, 90), ("C9", 24.5, 3, 90), ("R5", 22.5, 0.9, 0), ("R6", 11, 7.2, 0),
    ("U4", 22.5, 10.5, 90), ("C8", 24.5, 10.5, 90),
    ("SW1", 36, 2, 0), ("R11", 36, 12.5, 0), ("D2", 38, 12.5, 0),
    ("U3", 13.5, 7.5, 0), ("L1", 13.5, 3, 0), ("C2", 10.5, 5, 90), ("C3", 10.5, 9, 90), ("C4", 12, 11.5, 90),
    ("R2", 14, 12.8, 0), ("C5", 16.5, 10, 90), ("R3", 16.5, 12.8, 0), ("R4", 19, 12.8, 0), ("C6", 17, 3, 90), ("C7", 17, 6.5, 90),
    ("U8", 45, 9.5, 0), ("C23", 36.5, 9, 90), ("R12", 45, 7.5, 90),
    ("C25", 42, 8.5, 0), ("L6", 44.5, 8.5, 90), ("C24", 42, 12.3, 90), ("L5", 44, 12.3, 90), ("J5", 47, 11.5, 0),
    ("R9", 19, 2, 90), ("R10", 34.5, 9, 90), ("C22", 34.5, 12, 90), ("J4", 48, 10, 0),
]

board = pcbnew.BOARD()
board.SetCopperLayerCount(4)
nets = {}

def net(name):
    if name not in nets:
        n = pcbnew.NETINFO_ITEM(board, name)
        board.Add(n)
        nets[name] = n
    return nets[name]

mods = {}
for p in PARTS:
    lib, name = p["fp"].split(":")
    path = LIB if lib == "stripstart" else F + lib + ".pretty"
    m = pcbnew.FootprintLoad(path, name)
    m.SetReference(p["ref"])
    m.SetValue(p["value"])
    if p["lcsc"]:
        m.SetField("LCSC", p["lcsc"])
        m.GetFieldByName("LCSC").SetVisible(False)
    board.Add(m)
    mods[p["ref"]] = m
    for pd in m.Pads():
        n = p["nets"].get(pd.GetNumber())
        if n:
            pd.SetNet(net(n))
    m.Reference().SetTextSize(pcbnew.VECTOR2I(mm(0.6), mm(0.6)))
    m.Reference().SetTextThickness(mm(0.1))

def cyd(m):
    c = m.GetCourtyard(pcbnew.B_CrtYd if m.IsFlipped() else pcbnew.F_CrtYd).BBox()
    return [pcbnew.ToMM(c.GetLeft()) - OX, pcbnew.ToMM(c.GetTop()) - OY, pcbnew.ToMM(c.GetRight()) - OX, pcbnew.ToMM(c.GetBottom()) - OY]

def put(m, x, y, rot):
    m.SetOrientationDegrees(rot)
    m.SetPosition(P(x, y))

placed = {"F": [], "B": []}
for ref, (x, y, rot) in FIXED.items():
    put(mods[ref], x, y, rot)
mods["J2"].Flip(mods["J2"].GetPosition(), pcbnew.FLIP_DIRECTION_LEFT_RIGHT)
placed["F"].append(cyd(mods["J1"]))
placed["B"].append([-1, 0, 11.2, W])
J3_KEEPOUT = True
EDGE = 0.3
MAXLEN = int(os.environ.get('MAXLEN', '48'))
GAP = float(os.environ.get('GAP', '0.5'))
import math, random
JIT = float(os.environ.get("JITTER", "0"))
rnd = random.Random(int(os.environ.get("SEED", "0")))
def pad_target(ref, pad, out):
    m = mods[ref]
    c = m.GetPosition()
    q = [pd for pd in m.Pads() if pd.GetNumber() == pad][0].GetPosition()
    cx, cy = pcbnew.ToMM(c.x) - OX, pcbnew.ToMM(c.y) - OY
    qx, qy = pcbnew.ToMM(q.x) - OX, pcbnew.ToMM(q.y) - OY
    dx, dy = qx - cx, qy - cy
    if abs(dx) > abs(dy):
        return qx + math.copysign(out, dx), qy
    return qx, qy + math.copysign(out, dy)

for t in TARGET:
    ref, trot = t[0], t[-1]
    if isinstance(t[1], str):
        tx, ty = pad_target(t[1], t[2], t[3])
    else:
        tx, ty = t[1], t[2]
        if JIT and ref != "U1":
            tx += rnd.uniform(-JIT, JIT)
            ty += rnd.uniform(-JIT, JIT)
    m = mods[ref]
    side = "B" if ref in BOTTOM else "F"
    if side == "B":
        m.Flip(m.GetPosition(), pcbnew.FLIP_DIRECTION_LEFT_RIGHT)
    best = None
    for r in range(0, 500):
        rad = r * 0.15
        steps = max(1, int(2 * math.pi * rad / 0.15))
        for k in range(steps):
            ang = 2 * math.pi * k / steps
            x, y = round(tx + rad * math.cos(ang), 2), round(ty + rad * math.sin(ang), 2)
            for rot in (trot, trot + 90):
                put(m, x, y, rot)
                b = cyd(m)
                if b[0] < EDGE or b[1] < EDGE or b[3] > W - EDGE or b[2] > MAXLEN:
                    continue
                if any(b[0] < q[2] + GAP and q[0] < b[2] + GAP and b[1] < q[3] + GAP and q[1] < b[3] + GAP for q in placed[side]):
                    continue
                cost = rad + (0 if rot == trot else 0.6)
                if best is None or cost < best[0]:
                    best = (cost, x, y, rot)
        if best is not None and best[0] <= rad:
            break
    if best is None:
        print("COULD NOT PLACE", ref)
        put(m, 75, -10, 0)
        continue
    put(m, best[1], best[2], best[3])
    placed[side].append(cyd(m))
    if any(z.GetIsRuleArea() for z in m.Zones()):
        placed["F" if side == "B" else "B"].append(cyd(m))
    if best[0] > 1.5:
        print("moved %s %.1f mm from target" % (ref, best[0]))

LEN = MAXLEN
print("board length", LEN)

# outline
pts = [(0, 0), (LEN, 0), (LEN, W), (0, W)]
for i in range(4):
    s = pcbnew.PCB_SHAPE(board)
    s.SetShape(pcbnew.SHAPE_T_SEGMENT)
    s.SetStart(P(*pts[i]))
    s.SetEnd(P(*pts[(i + 1) % 4]))
    s.SetLayer(pcbnew.Edge_Cuts)
    s.SetWidth(mm(0.05))
    board.Add(s)

SPLIT = 21.0  # In2: VIN plane left of this, +3V3 plane right of it

def zone(layer, netname, prio=0, x0=0, x1=None):
    x1 = LEN if x1 is None else x1
    z = pcbnew.ZONE(board)
    z.SetLayer(layer)
    z.SetNet(net(netname))
    z.SetAssignedPriority(prio)
    z.SetLocalClearance(mm(0.2))
    z.SetMinThickness(mm(0.2))
    z.SetPadConnection(pcbnew.ZONE_CONNECTION_THERMAL)
    ol = z.Outline()
    ol.NewOutline()
    for x, y in [(x0, 0), (x1, 0), (x1, W), (x0, W)]:
        ol.Append(mm(OX + x), mm(OY + y))
    board.Add(z)

zone(pcbnew.In1_Cu, "GND")
zone(pcbnew.In2_Cu, "VIN", 0, 0, SPLIT - 0.2)
zone(pcbnew.In2_Cu, "+3V3", 0, SPLIT + 0.2)
zone(pcbnew.F_Cu, "GND")
zone(pcbnew.B_Cu, "GND")

ds = board.GetDesignSettings()
ds.SetCopperLayerCount(4)
ds.m_TrackMinWidth = mm(0.127)
ds.m_MinClearance = mm(0.127)
ds.m_ViasMinSize = mm(0.45)
ds.m_MinThroughDrill = mm(0.2)

pcbnew.SaveBoard(os.path.join(OUT, NAME + ".kicad_pcb"), board)
print("placed", len(PARTS), "nets", len(nets))
