"""Build the zero-adjustment PP7108 reference PDF."""
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'assets/labels/engine'))
from alignment_sheet import DIAMETER, KEY_SLOTS, make_sheet

OUTPUT = ROOT / 'assets/labels/pp7108-alignment.pdf'

if __name__ == '__main__':
    data, positions = make_sheet()
    OUTPUT.write_bytes(data)
    print(json.dumps({
        'pdf': str(OUTPUT), 'pages': 1, 'circles': len(positions), 'diameter_mm': DIAMETER,
        'key_slots': KEY_SLOTS, 'first': positions[0], 'middle': positions[49],
        'last': positions[-1], 'PrintScaling': 'None',
    }, ensure_ascii=False))
