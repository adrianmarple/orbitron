import sys, uuid, copy, os
sys.path.insert(0, os.path.dirname(__file__))
from sx import *
from design import PARTS, PWR_FLAGS

OUT = sys.argv[1]
NAME = "s3 strip start"
U = lambda: Q(str(uuid.uuid4()))

# ---------- custom symbol library ----------
def pin(num, name, typ, x, y, ang):
    eff = ['effects', ['font', ['size', 1.27, 1.27]]]
    return ['pin', typ, 'line', ['at', x, y, ang], ['length', 2.54], ['name', Q(name), eff], ['number', Q(num), eff]]

def prop(k, v, x=0, y=0, hide=False):
    eff = ['effects', ['font', ['size', 1.27, 1.27]]]
    if hide:
        eff.append(['hide', 'yes'])
    return ['property', Q(k), Q(v), ['at', x, y, 0], eff]

def box(name, value, fp, desc, left, right, h):
    pl = [pin(n, nm, t, -10.16, h / 2 - 1.27 - 2.54 * i, 0) for i, (n, nm, t) in enumerate(left)]
    pl += [pin(n, nm, t, 10.16, h / 2 - 1.27 - 2.54 * i, 180) for i, (n, nm, t) in enumerate(right)]
    return ['symbol', Q(name), ['exclude_from_sim', 'no'], ['in_bom', 'yes'], ['on_board', 'yes'],
            prop("Reference", "U", 0, h / 2 + 2.54), prop("Value", value, 0, -h / 2 - 2.54),
            prop("Footprint", fp, 0, 0, True), prop("Datasheet", "", 0, 0, True), prop("Description", desc, 0, 0, True),
            ['symbol', Q(name + "_0_1"), ['rectangle', ['start', -7.62, h / 2], ['end', 7.62, -h / 2], ['stroke', ['width', 0.254], ['type', 'default']], ['fill', ['type', 'background']]]],
            ['symbol', Q(name + "_1_1")] + pl]

CUSTOM = {
    "SYN480R": box("SYN480R", "SYN480R", "Package_SO:SOIC-8_3.9x4.9mm_P1.27mm", "433/315 MHz ASK/OOK receiver",
                   [("1", "GND", "power_in"), ("2", "ANT", "input"), ("3", "VDD", "power_in"), ("4", "NC", "no_connect")],
                   [("8", "RO", "passive"), ("7", "SQ", "input"), ("6", "SHUT", "input"), ("5", "DO", "output")], 12.7),
    "XC6216B502MR": box("XC6216B502MR", "XC6216B502MR", "Package_TO_SOT_SMD:SOT-23-5", "28V 150mA 5V LDO, B type SOT-25",
                        [("1", "VIN", "power_in"), ("4", "CE", "input"), ("2", "VSS", "power_in")],
                        [("5", "VOUT", "power_out"), ("3", "NC", "no_connect")], 10.16),
}
open(os.path.join(OUT, "stripstart.kicad_sym"), "w").write(dump(['kicad_symbol_lib', ['version', 20241209], ['generator', Q("kicad_symbol_editor")], ['generator_version', Q("9.0")]] + list(CUSTOM.values())) + "\n")

def get_sym(lib, sym):
    if lib == "stripstart":
        return copy.deepcopy(CUSTOM[sym])
    return flatten(lib, sym)

# ---------- layout ----------
groups = ["power", "buck", "led", "mcu", "io", "rf433"]
TITLES = {"power": "USB-C, 12 V PD sink, protection", "buck": "3.3 V buck, 5 V LDO", "led": "WS2815 output",
          "mcu": "ESP32-S3R8, flash, crystal, 2.4 GHz RF", "io": "VBUS sense, status LED, button", "rf433": "433 MHz receiver"}
cur = None
for p in PARTS:
    if p["group"] == "pass":
        p["group"] = cur
    else:
        cur = p["group"]
lib_symbols = {}
items = []
root = Q(str(uuid.uuid5(uuid.NAMESPACE_URL, "stripstart/root")))

def bbox(sym):
    xs, ys = [], []
    for n, nm, t, x, y, a, u in pins(sym):
        xs.append(x)
        ys.append(y)
    return min(xs), max(xs), min(ys), max(ys)

def place(part, X, Y):
    lid = part["lib"] + ":" + part["sym"]
    sym = get_sym(part["lib"], part["sym"])
    if lid not in lib_symbols:
        s = copy.deepcopy(sym)
        s[1] = Q(lid)
        lib_symbols[lid] = s
    inst = ['symbol', ['lib_id', Q(lid)], ['at', X, Y, 0], ['unit', 1], ['exclude_from_sim', 'no'], ['in_bom', 'yes'], ['on_board', 'yes'], ['dnp', 'no'], ['uuid', Q(str(uuid.uuid5(uuid.NAMESPACE_URL, "stripstart/" + part["ref"])))],
            prop("Reference", part["ref"], X + 2.54, Y - 1.27), prop("Value", part["value"], X + 2.54, Y + 1.27),
            prop("Footprint", part["fp"], X, Y, True), prop("Datasheet", "", X, Y, True), prop("LCSC", part["lcsc"], X, Y, True)]
    seen = set()
    for n, nm, t, x, y, a, u in pins(sym):
        if n in seen:
            continue
        seen.add(n)
        inst.append(['pin', Q(n), ['uuid', U()]])
    inst.append(['instances', ['project', Q(NAME), ['path', Q("/" + root), ['reference', Q(part["ref"])], ['unit', 1]]]])
    items.append(inst)
    done = set()
    for n, nm, t, x, y, a, u in pins(sym):
        px, py = round(X + x, 2), round(Y - y, 2)
        if (px, py) in done:
            continue
        done.add((px, py))
        net = part["nets"].get(n)
        if net is None:
            if t != "no_connect":
                items.append(['no_connect', ['at', px, py], ['uuid', U()]])
            continue
        la = {0: 180, 180: 0, 90: 270, 270: 90}[int(a)]
        just = 'right' if la == 180 or la == 270 else 'left'
        items.append(['global_label', Q(net), ['shape', 'bidirectional'], ['at', px, py, la], ['fields_autoplaced', 'yes'],
                      ['effects', ['font', ['size', 1.27, 1.27]], ['justify', just]], ['uuid', U()],
                      ['property', Q("Intersheetrefs"), Q("${INTERSHEET_REFS}"), ['at', px, py, 0], ['effects', ['font', ['size', 1.27, 1.27]], ['hide', 'yes']]]])

Y0 = 30
for g in groups:
    items.append(['text', Q(TITLES[g]), ['exclude_from_sim', 'no'], ['at', 25.4, Y0 - 8, 0], ['effects', ['font', ['size', 3, 3], ['bold', 'yes']], ['justify', 'left']], ['uuid', U()]])
    Y0 += 4
    X = 30
    rowh = 0
    for p in [p for p in PARTS if p["group"] == g]:
        x0, x1, y0, y1 = bbox(get_sym(p["lib"], p["sym"]))
        w = (x1 - x0) + 34
        if X + w > 560:
            X = 30
            Y0 += rowh + 20
            rowh = 0
        place(p, round((X - x0) / 2.54) * 2.54, round((Y0 + y1) / 2.54) * 2.54)
        X += w
        rowh = max(rowh, y1 - y0)
    Y0 += rowh + 30

# power flags
X = 30
for net in PWR_FLAGS:
    p = dict(ref="#FLG0%d" % (PWR_FLAGS.index(net) + 1), lib="power", sym="PWR_FLAG", value="PWR_FLAG", fp="", lcsc="", nets={"1": net})
    place(p, round(X / 2.54) * 2.54, round(Y0 / 2.54) * 2.54)
    X += 30

sch = ['kicad_sch', ['version', 20250114], ['generator', Q("eeschema")], ['generator_version', Q("9.0")], ['uuid', root], ["paper", Q("A1")],
       ['title_block', ['title', Q("Lumatron S3 strip start")], ['comment', 1, Q("Generated from design.py: ESP32-S3R8, CH224A 12V PD, WS2815 out, SYN480R 433MHz")]],
       ['lib_symbols'] + list(lib_symbols.values())] + items + [['sheet_instances', ['path', Q("/"), ['page', Q("1")]]], ['embedded_fonts', 'no']]
open(os.path.join(OUT, NAME + ".kicad_sch"), "w").write(dump(sch) + "\n")

open(os.path.join(OUT, "sym-lib-table"), "w").write('(sym_lib_table\n\t(version 7)\n\t(lib (name "stripstart")(type "KiCad")(uri "${KIPRJMOD}/stripstart.kicad_sym")(options "")(descr ""))\n)\n')
open(os.path.join(OUT, "fp-lib-table"), "w").write('(fp_lib_table\n\t(version 7)\n\t(lib (name "stripstart")(type "KiCad")(uri "${KIPRJMOD}/stripstart.pretty")(options "")(descr ""))\n)\n')
pro = os.path.join(OUT, NAME + ".kicad_pro")
if not os.path.exists(pro):
    open(pro, "w").write('{\n  "meta": {\n    "filename": "%s.kicad_pro",\n    "version": 3\n  }\n}\n' % NAME)
print("parts", len(PARTS), "symbols", len(lib_symbols))
