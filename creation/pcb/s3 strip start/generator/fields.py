import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pcbnew
from design import PARTS
b = pcbnew.LoadBoard(sys.argv[1])
P = {p["ref"]: p for p in PARTS}
for m in b.GetFootprints():
    p = P[m.GetReference()]
    m.SetValue(p["value"])
    if p["lcsc"]:
        m.SetField("LCSC", p["lcsc"])
        m.GetFieldByName("LCSC").SetVisible(False)
    m.Value().SetVisible(False)
pcbnew.SaveBoard(sys.argv[1], b)
print("fields synced")
