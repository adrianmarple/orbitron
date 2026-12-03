import json, copy, sys
f = sys.argv[1]
d = json.load(open(f))
ns = d["net_settings"]
base = ns["classes"][0]
base.update(clearance=0.15, track_width=0.15, via_diameter=0.4, via_drill=0.2, diff_pair_width=0.15, diff_pair_gap=0.15)

def cls(name, tw, vd, vdr, cl, prio):
    c = copy.deepcopy(base)
    c.update(name=name, track_width=tw, via_diameter=vd, via_drill=vdr, clearance=cl, priority=prio)
    return c

ns["classes"] = [base, cls("HighCurrent", 0.8, 0.6, 0.3, 0.2, 0), cls("Power", 0.3, 0.5, 0.25, 0.15, 1), cls("RF", 0.35, 0.4, 0.2, 0.2, 2)]
pats = [("HighCurrent", "VBUS")] + [("Power", n) for n in ["VIN", "GND", "+3V3", "BUCK_SW", "VDD3P3", "+5V", "VDD_SPI"]] + [("RF", "RF_ANT")]
ns["netclass_patterns"] = [{"netclass": c, "pattern": n} for c, n in pats]
r = d["board"]["design_settings"]["rules"]
r.update(min_copper_edge_clearance=0.25, min_via_diameter=0.4, min_through_hole_diameter=0.2, min_text_height=0.5, min_clearance=0.127, min_track_width=0.09, min_resolved_spokes=1, min_via_annular_width=0.1)
json.dump(d, open(f, "w"), indent=2)
