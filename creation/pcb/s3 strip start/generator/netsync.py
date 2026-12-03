import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pcbnew
from sx import parse, find, first
n = parse(open(sys.argv[2]).read())[0]
want = {}
for net in find(first(n, 'nets'), 'net'):
    for nd in find(net, 'node'):
        want[(first(nd, 'ref')[1], first(nd, 'pin')[1])] = first(net, 'name')[1]
b = pcbnew.LoadBoard(sys.argv[1])
added = changed = 0
for m in b.GetFootprints():
    for pd in m.Pads():
        w = want.get((m.GetReference(), pd.GetNumber()))
        if w is None or pd.GetNetname() == w:
            continue
        if pd.GetNetname():
            print("CONFLICT", m.GetReference(), pd.GetNumber(), pd.GetNetname(), w)
            changed += 1
            continue
        ni = b.FindNet(w)
        if ni is None:
            ni = pcbnew.NETINFO_ITEM(b, w)
            b.Add(ni)
        pd.SetNet(ni)
        added += 1
pcbnew.SaveBoard(sys.argv[1], b)
print("assigned", added, "conflicts", changed)
