import sys, pcbnew
pcb, ses, out = sys.argv[1], sys.argv[2], sys.argv[3]
b = pcbnew.LoadBoard(pcb)
print("import", pcbnew.ImportSpecctraSES(b, ses))
pcbnew.SaveBoard(out, b)
