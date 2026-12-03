import sys, os, uuid
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pcbnew
from design import PARTS
b = pcbnew.LoadBoard(sys.argv[1])
fps = {p["ref"]: p["fp"] for p in PARTS}
for m in b.GetFootprints():
    ref = m.GetReference()
    lib, name = fps[ref].split(":")
    m.SetFPID(pcbnew.LIB_ID(lib, name))
    m.SetPath(pcbnew.KIID_PATH("/" + str(uuid.uuid5(uuid.NAMESPACE_URL, "stripstart/" + ref))))
    m.SetSheetname("Root")
    m.SetSheetfile("s3 strip start.kicad_sch")
pcbnew.SaveBoard(sys.argv[1], b)
print("linked", len(fps))
