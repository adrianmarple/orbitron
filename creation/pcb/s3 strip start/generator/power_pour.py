import sys
import pcbnew
b = pcbnew.LoadBoard(sys.argv[1])
mm = pcbnew.FromMM
OX, OY = 100.0, 100.0

def zone(layer, net, pts):
    z = pcbnew.ZONE(b)
    z.SetLayer(layer)
    z.SetNet(b.FindNet(net))
    z.SetAssignedPriority(2)
    z.SetLocalClearance(mm(0.2))
    z.SetMinThickness(mm(0.2))
    z.SetPadConnection(pcbnew.ZONE_CONNECTION_FULL)
    ol = z.Outline()
    ol.NewOutline()
    for x, y in pts:
        ol.Append(mm(OX + x), mm(OY + y))
    b.Add(z)
    return z

top_vin = [(0.35, 0.35), (2.2, 0.35), (2.2, 6.9), (0.35, 6.9)]
top_vbus = [(2.6, 0.35), (9.0, 0.35), (9.0, 6.9), (2.6, 6.9)]
bot_vin = [(0.35, 0.35), (7.6, 0.35), (7.6, 4.3), (2.4, 4.3), (2.4, 6.9), (0.35, 6.9)]
zone(pcbnew.F_Cu, "VIN", top_vin)
zone(pcbnew.F_Cu, "VBUS", top_vbus)
zone(pcbnew.B_Cu, "VIN", bot_vin)

def inside(x, y, pts):
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    return min(xs) <= x <= max(xs) and min(ys) <= y <= max(ys)

rm = []
for t in b.GetTracks():
    if isinstance(t, pcbnew.PCB_VIA) and t.GetNetname() == "GND":
        p = t.GetPosition()
        x, y = pcbnew.ToMM(p.x) - OX, pcbnew.ToMM(p.y) - OY
        if inside(x, y, top_vin) or inside(x, y, top_vbus) or (x < 7.6 and y < 4.3):
            rm.append(t)
for t in rm:
    b.Remove(t)
vin = b.FindNet("VIN")
for x in (0.85, 1.7):
    for y in (4.75, 5.55, 6.35):
        v = pcbnew.PCB_VIA(b)
        v.SetPosition(pcbnew.VECTOR2I(mm(OX + x), mm(OY + y)))
        v.SetWidth(pcbnew.F_Cu, mm(0.6))
        v.SetDrill(mm(0.3))
        v.SetNet(vin)
        b.Add(v)
pcbnew.SaveBoard(sys.argv[1], b)
print("pours added, removed gnd vias", len(rm))
