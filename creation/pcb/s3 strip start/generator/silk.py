import sys
import pcbnew

PCB = sys.argv[1]
b = pcbnew.LoadBoard(PCB)
mm = pcbnew.FromMM
OX, OY = 100.0, 100.0

for fp in b.GetFootprints():
    fp.Reference().SetVisible(False)
    fp.Value().SetVisible(False)

def text(s, x, y, size, back=False, rot=0):
    t = pcbnew.PCB_TEXT(b)
    t.SetText(s)
    t.SetPosition(pcbnew.VECTOR2I(mm(OX + x), mm(OY + y)))
    t.SetTextSize(pcbnew.VECTOR2I(mm(size), mm(size)))
    t.SetTextThickness(mm(size * 0.15))
    t.SetLayer(pcbnew.B_SilkS if back else pcbnew.F_SilkS)
    t.SetTextAngleDegrees(rot)
    if back:
        t.SetMirrored(True)
    b.Add(t)

def pad_pos(ref, num):
    fp = b.FindFootprintByReference(ref)
    p = [q for q in fp.Pads() if q.GetNumber() == num][0].GetPosition()
    return pcbnew.ToMM(p.x) - OX, pcbnew.ToMM(p.y) - OY

for num, label in (("1", "12V"), ("2", "DI"), ("3", "BI"), ("4", "GND")):
    x, y = pad_pos("J2", num)
    text(label, x + 2.6, y, 0.7, back=True)
for num, label in (("1", "BTN"), ("2", "GND")):
    x, y = pad_pos("J4", num)
    text(label, x, y + 1.5, 0.6, back=True)
x, y = pad_pos("J5", "1")
text("433", x, y + 1.5, 0.6, back=True)
pcbnew.SaveBoard(PCB, b)
print("silk done")
