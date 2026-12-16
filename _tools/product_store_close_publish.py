"""Publish CONFIRMED previous-KST-day store product totals, never inventory/orders.

Default is a read-only preflight. --apply writes only that day's previously empty
private snapshot via the established local Firebase client and verifies readback.
A differing existing close is never overwritten. No login, rules, or POS actions.
"""
import argparse
import datetime as dt
import importlib
import re
import sys
from pathlib import Path

TZ = dt.timezone(dt.timedelta(hours=9))
BASE = "https://mumutori-letter-default-rtdb.asia-southeast1.firebasedatabase.app"
NODE = "hub/productStoreCloseV1"
SOURCE = "toss_pos_yeonnam_closed"
DEFAULT_AUTH = Path.home() / "mumutori-auto"
DEFAULT_VAULT = Path("H:/내 드라이브/무무토리/05_오프라인매장/매장매출")
MAX_BYTES = 300_000
MAX_ROWS = 500
MAX_TOTAL = 1_000_000


def previous_kst(now):
    return now.astimezone(TZ).date() - dt.timedelta(days=1)


def parse_close(text, day, now):
    """Project only proven closed-store totals. No order details, amounts, note, or PII."""
    if not isinstance(text, str) or len(text) > MAX_BYTES:
        raise ValueError("invalid_pos_text")
    doc = text.lstrip("\ufeff").replace("\r\n", "\n")
    main = re.split(r"^## 판매 시각별 수량[ \t]*$", doc, maxsplit=1, flags=re.M)[0]
    lines = main.splitlines()
    if not lines or lines[0].strip() != f"# {day.isoformat()} 상품별 판매":
        raise ValueError("incorrect_source_day")

    def line(pattern):
        hits = re.findall(pattern, main, re.M)
        if len(hits) != 1:
            raise ValueError("missing_or_duplicate_proof")
        return hits[0]

    line(r"^- 확인 상태 — (마감 확정)[ \t]*$")
    closed = line(r"^- 마감 시각 — (20\d{2}-\d{2}-\d{2}T00:00:00\+09:00)[ \t]*$")
    stop = dt.datetime.combine(day + dt.timedelta(days=1), dt.time(), TZ)
    if dt.datetime.fromisoformat(closed) != stop or stop > now:
        raise ValueError("not_complete_calendar_day")

    total = int(line(r"^- 상품 판매 (\d{1,7})개?[ \t]*$"))
    cancels = int(line(r"^- 일별 취소 (\d{1,7})건[ \t]*$"))
    if total > MAX_TOTAL or cancels > MAX_TOTAL:
        raise ValueError("totals_out_of_range")
    if cancels and not re.search(r"^- POS 수량 기준 — 취소 제외 실판매[ \t]*$", main, re.M):
        raise ValueError("net_sales_unverified")

    table_start = [i for i, l in enumerate(lines) if l.strip() == "| 상품 | 바코드 | POS 판매 수량 | 상품별 취소 |"]
    if len(table_start) != 1 or table_start[0] + 2 >= len(lines):
        raise ValueError("missing_store_table")
    start = table_start[0]
    if not re.fullmatch(r"\|(?:[ \t]*:?-{3,}:?[ \t]*\|){4}", lines[start+1].strip()):
        raise ValueError("invalid_store_table")

    rows, seen = [], set()
    zero = False
    for l in lines[start+2:]:
        l = l.strip()
        if not l.startswith("|"):
            break
        if not l.endswith("|") or len(l.split("|")) != 6:
            raise ValueError("invalid_store_row")
        name, barcode, units, cancel = map(str.strip, l[1:-1].split("|"))
        if name == "판매 0" and barcode == "—" and units == "0" and cancel in {"—", "0"} and not rows and not zero:
            zero = True
            continue
        if (zero or not name or len(name) > 150 or re.search(r"[\x00-\x1f\x7f]", name)
                or re.search(r"[^\s@]+@[^\s@]+\.[^\s@]+|01[016789][- ]?\d{3,4}[- ]?\d{4}", name)
                or not re.fullmatch(r"\d{1,32}|—", barcode)
                or not re.fullmatch(r"\d{1,7}", units)
                or not re.fullmatch(r"\d{1,7}", cancel)
                or int(units) > MAX_TOTAL or int(cancel) > MAX_TOTAL or not cancels and int(cancel)):
            raise ValueError("invalid_or_unverified_store_row")
        if int(units) == 0:
            continue
        key = (name.casefold(), barcode)
        if key in seen:
            raise ValueError("duplicate_store_row")
        seen.add(key)
        row = {"name": name, "quantity": int(units)}
        if barcode != "—":
            row["barcode"] = barcode
        rows.append(row)
    if (len(rows) > MAX_ROWS or (not rows and not zero) or (bool(rows) and zero)
            or sum(r["quantity"] for r in rows) != total):
        raise ValueError("incomplete_store_table")
    data = {"version": 1, "date": day.isoformat(), "source": SOURCE,
            "closed": True, "closedAt": closed, "rowCount": len(rows), "totalQuantity": total}
    if rows:
        data["rows"] = rows
    return data


def publish(data, auth_dir, apply=False, session=None, auth_params=None):
    import requests
    session = session or requests.Session()
    if auth_params is None:
        p = auth_dir.resolve(strict=True)
        if not (p / "fb_auth.py").is_file():
            raise ValueError("existing_authorized_client_unavailable")
        sys.path.insert(0, str(p))
        auth_params = importlib.import_module("fb_auth").params
    day = data["date"]
    now = dt.datetime.now(TZ)
    if day != previous_kst(now).isoformat() or data["source"] != SOURCE:
        raise ValueError("not_current_previous_day")
    url = f"{BASE}/{NODE}/{day}.json"
    def get(**kwargs):
        return session.get(url, timeout=12, allow_redirects=False, **kwargs)

    if get().status_code not in (401, 403):
        raise ValueError("private_audience_unverified")
    params = auth_params()
    response = get(params=params, headers={"X-Firebase-ETag": "true"})
    if response.status_code != 200 or not response.headers.get("ETag"):
        raise ValueError("authorized_read_unavailable")
    old = response.json()
    if old == data:
        return "already_saved_and_verified"
    if old is not None:
        raise ValueError("different_existing_close_review_required")
    if not apply:
        return "private_scope_and_existing_account_verified"
    if day != previous_kst(dt.datetime.now(TZ)).isoformat():
        raise ValueError("date_changed_before_write")
    saved = session.put(url, params=params, json=data, headers={"If-Match": response.headers["ETag"]},
                        timeout=12, allow_redirects=False)
    if saved.status_code != 200:
        raise ValueError("conditional_save_not_confirmed")
    after = get(params=params)
    if after.status_code != 200 or after.json() != data:
        raise ValueError("saved_readback_mismatch")
    if get().status_code not in (401, 403):
        raise ValueError("saved_public_denial_unverified")
    return "saved_and_verified"


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--auth-dir", type=Path, default=DEFAULT_AUTH)
    p.add_argument("--vault-dir", type=Path, default=DEFAULT_VAULT)
    p.add_argument("--source", type=Path, help="Alternative verified close file for the same KST day")
    p.add_argument("--apply", action="store_true")
    a = p.parse_args()
    now = dt.datetime.now(TZ)
    day = previous_kst(now)
    path = a.source or (a.vault_dir / (day.strftime("%Y%m%d") + "_상품별판매.md"))
    try:
        with path.open("rb") as f:
            raw = f.read(MAX_BYTES + 1)
        if len(raw) > MAX_BYTES:
            raise ValueError("source_too_large")
        data = parse_close(raw.decode("utf-8-sig"), day, now)
        result = publish(data, a.auth_dir, a.apply)
        print(f"{day}: {result}; rows={data['rowCount']}; no_inventory_write")
    except FileNotFoundError:
        print(f"{day}: source_or_existing_client_missing", file=sys.stderr)
        return 2
    except ValueError as e:
        code = str(e) if re.fullmatch(r"[a-z][a-z_]+", str(e)) else "validation_failed"
        print(f"{day}: {code}", file=sys.stderr)
        return 2
    except Exception:
        print(f"{day}: existing_connection_or_readback_failed", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())