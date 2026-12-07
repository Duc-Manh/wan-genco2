import datetime
import json
import os
import re
import sys
import xml.etree.ElementTree as ET
import zipfile


def normalize_excel_date(val):
    if val is None:
        return ""
    s = str(val).strip()
    if not s:
        return ""

    # 1. Excel serial date number (1900 date system)
    try:
        n = float(s)
        if 20000 < n < 80000:
            base = datetime.datetime(1899, 12, 30)
            dt = base + datetime.timedelta(days=n)
            if abs(n - int(n)) > 1e-6:
                return dt.strftime("%Y-%m-%d %H:%M:%S")
            return dt.strftime("%Y-%m-%d")
    except Exception:
        pass

    # 2. YYYY-MM-DD or YYYY/MM/DD
    m_ymd = re.match(r"^(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?:\s+(\d{1,2}:\d{2}(?::\d{2})?))?$", s)
    if m_ymd:
        y, mo, d = int(m_ymd.group(1)), int(m_ymd.group(2)), int(m_ymd.group(3))
        t = m_ymd.group(4)
        date_str = f"{y:04d}-{mo:02d}-{d:02d}"
        return f"{date_str} {t}" if t else date_str

    # 3. DD/MM/YYYY or DD-MM-YYYY
    m_dmy = re.match(r"^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:\s+(\d{1,2}:\d{2}(?::\d{2})?))?$", s)
    if m_dmy:
        d, mo, y = int(m_dmy.group(1)), int(m_dmy.group(2)), int(m_dmy.group(3))
        t = m_dmy.group(4)
        date_str = f"{y:04d}-{mo:02d}-{d:02d}"
        return f"{date_str} {t}" if t else date_str

    return s


def read_thietbi_schedule_from_xlsx(xlsx_path):
    schedule_map = {}
    if not os.path.exists(xlsx_path):
        return schedule_map

    ns = {
        "main": "http://schemas.openxmlformats.org/spreadsheetml/2006/main",
        "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    }

    with zipfile.ZipFile(xlsx_path, "r") as z:
        wb = ET.fromstring(z.read("xl/workbook.xml"))
        rels = ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
        rel_map = {el.attrib["Id"]: el.attrib["Target"] for el in rels}

        shared = []
        if "xl/sharedStrings.xml" in z.namelist():
            ss = ET.fromstring(z.read("xl/sharedStrings.xml"))
            for si in ss.findall("main:si", ns):
                texts = [
                    t.text or ""
                    for t in si.iter("{http://schemas.openxmlformats.org/spreadsheetml/2006/main}t")
                ]
                shared.append("".join(texts))

        target_path = None
        for sheet in wb.findall(".//main:sheet", ns):
            if sheet.attrib.get("name") == "ThietBi_Nut":
                rid = sheet.attrib["{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"]
                target = rel_map.get(rid, "")
                target_path = target if target.startswith("xl/") else "xl/" + target.lstrip("/")
                break

        if not target_path or target_path not in z.namelist():
            return schedule_map

        root = ET.fromstring(z.read(target_path))
        rows = root.findall(".//main:sheetData/main:row", ns)
        if not rows:
            return schedule_map

        def extract_row(row_el):
            cells = {}
            for c in row_el.findall("main:c", ns):
                ref = c.attrib.get("r", "")
                col = "".join(ch for ch in ref if ch.isalpha())
                t = c.attrib.get("t", "")
                v = c.find("main:v", ns)
                is_el = c.find("main:is", ns)
                if t == "s" and v is not None and v.text is not None:
                    val = shared[int(v.text)]
                elif t == "inlineStr" and is_el is not None:
                    val = "".join(
                        x.text or ""
                        for x in is_el.iter("{http://schemas.openxmlformats.org/spreadsheetml/2006/main}t")
                    )
                elif v is not None and v.text is not None:
                    val = v.text
                else:
                    val = ""
                cells[col] = val
            return cells

        header_cells = extract_row(rows[0])
        id_col = None
        start_col = None
        end_col = None
        for col, h_val in header_cells.items():
            h_norm = str(h_val).strip().lower()
            if h_norm == "id_phantu":
                id_col = col
            elif h_norm == "start":
                start_col = col
            elif h_norm == "end":
                end_col = col

        if not id_col or (not start_col and not end_col):
            return schedule_map

        for row_el in rows[1:]:
            cells = extract_row(row_el)
            item_id = str(cells.get(id_col, "")).strip()
            if not item_id:
                continue
            start_str = normalize_excel_date(cells.get(start_col, "")) if start_col else ""
            end_str = normalize_excel_date(cells.get(end_col, "")) if end_col else ""
            schedule_map[item_id] = {"start": start_str, "end": end_str}

    return schedule_map


def main():
    root_dir = os.getcwd()
    xlsx_path = os.path.join(root_dir, "infor.xlsx")
    json_path = os.path.join(root_dir, "data", "infor.json")
    dist_json_path = os.path.join(root_dir, "dist", "data", "infor.json")

    if not os.path.exists(xlsx_path):
        print("infor.xlsx not found, skipping sync.", file=sys.stderr)
        sys.exit(0)
    if not os.path.exists(json_path):
        print("data/infor.json not found, skipping sync.", file=sys.stderr)
        sys.exit(0)

    schedule_map = read_thietbi_schedule_from_xlsx(xlsx_path)

    with open(json_path, "r", encoding="utf-8") as f:
        items = json.load(f)

    updated = 0
    for it in items:
        item_id = str(it.get("id", "")).strip()
        sched = schedule_map.get(item_id)
        if sched is not None:
            it["start"] = sched["start"]
            it["end"] = sched["end"]
            if sched["start"] or sched["end"]:
                updated += 1
        else:
            it.setdefault("start", "")
            it.setdefault("end", "")

    with open(json_path, "w", encoding="utf-8") as f:
        json.dump(items, f, indent=2, ensure_ascii=False)

    if os.path.exists(os.path.dirname(dist_json_path)):
        try:
            with open(dist_json_path, "w", encoding="utf-8") as f:
                json.dump(items, f, indent=2, ensure_ascii=False)
        except Exception:
            pass

    print(f"Synced Start/End from infor.xlsx (ThietBi_Nut): {updated} scheduled nodes.")


if __name__ == "__main__":
    main()
