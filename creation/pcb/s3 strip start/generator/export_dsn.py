import sys, pcbnew, re
pcb, dsn = sys.argv[1], sys.argv[2]
b = pcbnew.LoadBoard(pcb)
for z in list(b.Zones()):
    if z.GetLayer() in (pcbnew.B_Cu, pcbnew.F_Cu, pcbnew.In2_Cu):
        b.Remove(z)
pcbnew.ExportSpecctraDSN(b, dsn)
t = open(dsn).read()
for L in ("In1.Cu",):
    t = t.replace("(layer %s\n      (type signal)" % L, "(layer %s\n      (type power)" % L)
import re as _re
m = _re.search(r"\(boundary\s*\(path pcb 0 ([^)]*)\)", t)
nums = [float(v) for v in m.group(1).split()]
xs, ys = nums[0::2], nums[1::2]
x0, x1, y0, y1 = min(xs) + 250, max(xs) - 250, min(ys) + 250, max(ys) - 250
t = t.replace(m.group(0), "(boundary (path pcb 0 %g %g %g %g %g %g %g %g %g %g" % (x0, y1, x1, y1, x1, y0, x0, y0, x0, y1) + ")")
open(dsn, "w").write(t)
print("exported")
