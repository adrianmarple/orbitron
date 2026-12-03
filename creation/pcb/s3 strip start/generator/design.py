# Single source of truth for the S3 strip start board: parts, values, footprints, LCSC numbers, pin->net.
# Unlisted pins become no-connects.

GND = "GND"

LCSC = {'R1': 'C25769', 'R2': 'C25741', 'R3': 'C25779', 'R4': 'C25744', 'R5': 'C25104', 'R6': 'C17168', 'R7': 'C25744', 'R8': 'C25744', 'R9': 'C25741', 'R10': 'C25756', 'R11': 'C11702', 'R12': 'C17168', 'C1': 'C15849', 'C2': 'C15850', 'C3': 'C15850', 'C4': 'C56392', 'C5': 'C1525', 'C6': 'C45783', 'C7': 'C45783', 'C8': 'C52923', 'C9': 'C1525', 'C10': 'C19702', 'C11': 'C1525', 'C12': 'C1525', 'C13': 'C1525', 'C14': 'C1525', 'C15': 'C52923', 'C16': 'C1525', 'C17': 'C52923', 'C18': 'C1555', 'C19': 'C1555', 'C20': 'C1552', 'C21': 'C1552', 'C22': 'C1525', 'C23': 'C52923', 'C24': 'C1553', 'C25': 'C1576', 'L3': 'C74301', 'L4': 'C275281', 'D2': 'C2286'}

def R(ref, val, a, b, fp="0402", lcsc=""):
    lcsc = lcsc or LCSC.get(ref, "")
    return dict(ref=ref, lib="Device", sym="R", value=val, fp="Resistor_SMD:R_0402_1005Metric" if fp == "0402" else fp, lcsc=lcsc, nets={"1": a, "2": b}, group="pass")

def C(ref, val, a, b, fp="0402", lcsc=""):
    lcsc = lcsc or LCSC.get(ref, "")
    fps = {"0402": "Capacitor_SMD:C_0402_1005Metric", "0603": "Capacitor_SMD:C_0603_1608Metric", "0805": "Capacitor_SMD:C_0805_2012Metric"}
    return dict(ref=ref, lib="Device", sym="C", value=val, fp=fps[fp], lcsc=lcsc, nets={"1": a, "2": b}, group="pass")

def L(ref, val, a, b, fp="Inductor_SMD:L_0402_1005Metric", lcsc=""):
    lcsc = lcsc or LCSC.get(ref, "")
    return dict(ref=ref, lib="Device", sym="L", value=val, fp=fp, lcsc=lcsc, nets={"1": a, "2": b}, group="pass")

PARTS = [
    # ---------- USB-C, PD, protection ----------
    dict(ref="J1", lib="Connector", sym="USB_C_Receptacle_USB2.0_16P", value="TYPE-C-31-M-12", fp="Connector_USB:USB_C_Receptacle_HRO_TYPE-C-31-M-12", lcsc="C165948", group="power",
         nets={"A4": "VBUS", "A9": "VBUS", "B4": "VBUS", "B9": "VBUS", "A5": "CC1", "B5": "CC2", "A6": "USB_DP", "B6": "USB_DP", "A7": "USB_DM", "B7": "USB_DM",
               "A1": GND, "B1": GND, "A12": GND, "B12": GND, "S1": GND}),
    dict(ref="F1", lib="Device", sym="Polyfuse", value="5A hold 16V", fp="Fuse:Fuse_1812_4532Metric", lcsc="C47345585", nets={"1": "VBUS", "2": "VIN"}, group="power"),
    dict(ref="D1", lib="Device", sym="D_TVS", value="SMF13CA", fp="Diode_SMD:D_SOD-123F", lcsc="C353314", nets={"1": "VIN", "2": GND}, group="power"),
    dict(ref="U2", lib="Interface_USB", sym="CH224K", value="CH224A", fp="Package_SO:SSOP-10-1EP_3.9x4.9mm_P1mm_EP2.1x3.3mm", lcsc="C42459160", group="power",
         nets={"1": "VIN", "8": "VIN", "7": "CC1", "6": "CC2", "9": "PD_CFG1", "11": GND}),
    C("C1", "1uF 50V", "VIN", GND, "0603"),
    R("R1", "24k (12V)", "PD_CFG1", GND),
    dict(ref="U6", lib="Power_Protection", sym="USBLC6-2SC6", value="USBLC6-2SC6", fp="Package_TO_SOT_SMD:SOT-23-6", lcsc="C2827654", group="power",
         nets={"1": "USB_DP", "6": "USB_DP", "3": "USB_DM", "4": "USB_DM", "2": GND, "5": "+5V"}),

    # ---------- 3.3 V buck ----------
    dict(ref="U3", lib="Regulator_Switching", sym="TPS563201", value="TPS563201", fp="Package_TO_SOT_SMD:SOT-23-6", lcsc="C116592", group="buck",
         nets={"3": "VIN", "1": GND, "2": "BUCK_SW", "6": "BUCK_BST", "4": "BUCK_FB", "5": "BUCK_EN"}),
    C("C2", "10uF 25V", "VIN", GND, "0805"),
    C("C3", "10uF 25V", "VIN", GND, "0805"),
    C("C4", "100nF 25V", "VIN", GND),
    R("R2", "100k", "VIN", "BUCK_EN"),
    C("C5", "100nF", "BUCK_BST", "BUCK_SW"),
    L("L1", "3.3uH", "BUCK_SW", "+3V3", fp="Inductor_SMD:L_Sunlord_SWPA4030S", lcsc="C15269"),
    R("R3", "33k", "+3V3", "BUCK_FB"),
    R("R4", "10k", "BUCK_FB", GND),
    C("C6", "22uF 25V", "+3V3", GND, "0805"),
    C("C7", "22uF 25V", "+3V3", GND, "0805"),

    # ---------- 5 V for level shifter / ESD ----------
    dict(ref="U4", lib="stripstart", sym="XC6216B502MR", value="XC6216B502MR", fp="Package_TO_SOT_SMD:SOT-23-5", lcsc="C2962429", group="buck",
         nets={"1": "VIN", "2": GND, "4": "VIN", "5": "+5V"}),
    C("C8", "1uF", "+5V", GND),

    # ---------- LED output ----------
    dict(ref="U5", lib="74xGxx", sym="74AHCT1G125", value="74AHCT1G125", fp="Package_TO_SOT_SMD:SOT-23-5", lcsc="C52140417", group="led",
         nets={"1": GND, "2": "LED_DATA_3V3", "3": GND, "4": "LED_DATA_5V", "5": "+5V"}),
    C("C9", "100nF", "+5V", GND),
    R("R5", "330", "LED_DATA_5V", "STRIP_DI"),
    dict(ref="J2", lib="Connector_Generic", sym="Conn_01x04", value="WS2815 strip", fp="stripstart:StripPads_1x04", lcsc="", group="led",
         nets={"1": "VIN", "2": "STRIP_DI", "3": "STRIP_BI", "4": GND}),
    R("R6", "0 (BI to GND)", "STRIP_BI", GND),
    dict(ref="J6", lib="Connector_Generic", sym="Conn_01x02", value="Front power", fp="stripstart:PowerPads_1x02", lcsc="", group="led", nets={"1": "VIN", "2": GND}),

    # ---------- ESP32-S3R8 ----------
    dict(ref="U1", lib="MCU_Espressif", sym="ESP32-S3", value="ESP32-S3R8", fp="Package_DFN_QFN:QFN-56-1EP_7x7mm_P0.4mm_EP4x4mm", lcsc="C2913194", group="mcu",
         nets={"1": "LNA_IN", "2": "VDD3P3", "3": "VDD3P3", "4": "CHIP_PU", "5": "BOOT", "6": "VBUS_SENSE", "10": "STATUS_LED", "12": "RF433_DATA",
               "13": "BUTTON", "14": "LED_DATA_3V3", "20": "+3V3", "25": "USB_DM", "26": "USB_DP", "29": "VDD_SPI",
               "30": "FLASH_HD", "31": "FLASH_WP", "32": "FLASH_CS", "33": "FLASH_CLK", "34": "FLASH_DO", "35": "FLASH_DI",
               "46": "+3V3", "53": "XTAL_N", "54": "XTAL_P", "55": "+3V3", "56": "+3V3", "57": GND}),
    L("L2", "2nH 900mA", "+3V3", "VDD3P3", lcsc="C18216"),
    C("C10", "10uF", "VDD3P3", GND, "0603"),
    C("C11", "100nF", "VDD3P3", GND),
    C("C12", "100nF", "+3V3", GND),  # VDDA
    C("C13", "100nF", "+3V3", GND),  # VDD3P3_RTC
    C("C14", "100nF", "+3V3", GND),  # VDD3P3_CPU
    C("C15", "1uF", "VDD_SPI", GND),
    C("C16", "100nF", "VDD_SPI", GND),
    R("R7", "10k", "+3V3", "CHIP_PU"),
    C("C17", "1uF", "CHIP_PU", GND),
    R("R8", "10k", "+3V3", "BOOT"),
    dict(ref="SW1", lib="Switch", sym="SW_Push", value="BOOT / LEARN", fp="Button_Switch_SMD:SW_SPST_B3U-1000P", lcsc="C231329", group="mcu", nets={"1": "BOOT", "2": GND}),
    dict(ref="Y1", lib="Device", sym="Crystal_GND24", value="40MHz 15pF", fp="Crystal:Crystal_SMD_3225-4Pin_3.2x2.5mm", lcsc="C9010", group="mcu",
         nets={"1": "XTAL_P_L", "3": "XTAL_N", "2": GND, "4": GND}),
    L("L3", "24nH", "XTAL_P", "XTAL_P_L"),
    C("C18", "22pF", "XTAL_P_L", GND),
    C("C19", "22pF", "XTAL_N", GND),
    dict(ref="U7", lib="Memory_Flash", sym="W25Q128JVP", value="W25Q128JVPIQ", fp="Package_SON:WSON-8-1EP_6x5mm_P1.27mm_EP3.4x4.3mm", lcsc="C190862", group="mcu",
         nets={"1": "FLASH_CS", "2": "FLASH_DO", "3": "FLASH_WP", "4": GND, "5": "FLASH_DI", "6": "FLASH_CLK", "7": "FLASH_HD", "8": "VDD_SPI", "9": GND}),

    # ---------- 2.4 GHz RF ----------
    C("C20", "1.5pF (tune)", "LNA_IN", GND),
    L("L4", "2.4nH (tune)", "LNA_IN", "RF_ANT"),
    C("C21", "1.5pF (tune)", "RF_ANT", GND),
    dict(ref="J3", lib="Connector", sym="Conn_Coaxial", value="U.FL", fp="Connector_Coaxial:U.FL_Hirose_U.FL-R-SMT-1_Vertical", lcsc="C88374", group="mcu",
         nets={"1": "RF_ANT", "2": GND}),

    # ---------- misc I/O ----------
    dict(R("R9", "100k", "VIN", "VBUS_SENSE"), group="io"),
    R("R10", "15k", "VBUS_SENSE", GND),
    C("C22", "100nF", "VBUS_SENSE", GND),
    R("R11", "1k", "STATUS_LED", "LED_A"),
    dict(ref="D2", lib="Device", sym="LED", value="LED red", fp="LED_SMD:LED_0603_1608Metric", lcsc="C2286", group="io", nets={"2": "LED_A", "1": GND}),
    dict(ref="J4", lib="Connector_Generic", sym="Conn_01x02", value="Button", fp="stripstart:WirePads_1x02", lcsc="", group="io", nets={"1": "BUTTON", "2": GND}),

    # ---------- 433 MHz receiver ----------
    dict(ref="U8", lib="stripstart", sym="SYN480R", value="SYN480R", fp="Package_SO:SOIC-8_3.9x4.9mm_P1.27mm", lcsc="C916347", group="rf433",
         nets={"1": GND, "2": "RX_ANT", "3": "+3V3", "5": "RF433_DATA", "6": GND, "7": "RX_SQ", "8": "RX_RO"}),
    C("C23", "1uF", "+3V3", GND),
    R("R12", "0 (squelch off)", "RX_SQ", GND),
    dict(ref="Y2", lib="Device", sym="Crystal", value="13.52127MHz", fp="Crystal:Crystal_SMD_HC49-SD", lcsc="C252315", group="rf433", nets={"1": "RX_RO", "2": GND}),
    C("C24", "1.8pF", "RX_IN", GND),
    L("L5", "27nH", "RX_IN", GND, lcsc="C12669"),
    C("C25", "6.8pF", "RX_IN", "RX_ANT"),
    L("L6", "47nH", "RX_ANT", GND, lcsc="C97998"),
    dict(ref="J5", lib="Connector", sym="TestPoint", value="433 antenna (17.3 cm wire)", fp="stripstart:WirePad", lcsc="", group="rf433", nets={"1": "RX_IN"}),
]

PWR_FLAGS = [GND, "VIN", "+3V3", "VDD3P3", "VDD_SPI"]
