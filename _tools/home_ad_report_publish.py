"""Private dashboard report publication via established local Firebase login.

Input JSON on stdin: {"date":"YYYY-MM-DD","reports":{"meta":{...},"naver_powerlink":{...}}}
Pass --auth-dir with owner routine directory providing its existing fb_auth.params().
Without --apply, make read-only audience/access checks; no private values are printed.
No ad API calls, channel changes, new credentials, rule changes or writes to other paths.
"""
import argparse, datetime as dt, importlib, json, math, re, sys
from pathlib import Path

BASE="https://mumutori-letter-default-rtdb.asia-southeast1.firebasedatabase.app"
HUB="/hub/adsHomeDailyV1"
SOURCE={"meta","naver_powerlink","naver_shopping"}
METRICS={"impressions","clicks","spend","conversions","purchaseRevenue"}
FIELDS={"status","asOf","scope","currency","conversionScope","period","note"}|METRICS
STATUS={"complete","partial","blocked"}
CODE=re.compile(r"^[A-Za-z0-9][A-Za-z0-9._:-]{0,62}$")
TZ=dt.timezone(dt.timedelta(hours=9))
TIMESTAMP=re.compile(r"^20\d\d-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$")

def timestamp(x):
    if not isinstance(x,str) or not TIMESTAMP.fullmatch(x): raise ValueError("invalid report timestamp")
    return dt.datetime.fromisoformat(x.replace("Z","+00:00"))

def validate(obj):
    if not isinstance(obj,dict) or set(obj)!={"date","reports"}: raise ValueError("invalid envelope")
    day=obj["date"]
    if not isinstance(day,str) or not re.fullmatch(r"20\d\d-\d\d-\d\d",day): raise ValueError("invalid day")
    day=dt.date.fromisoformat(day)
    now=dt.datetime.now(dt.timezone.utc)
    if day>now.astimezone(TZ).date(): raise ValueError("future day")
    reports=obj["reports"]
    if not isinstance(reports,dict) or not reports or not set(reports)<=SOURCE: raise ValueError("unknown report source")
    for source,v in reports.items():
        if not isinstance(v,dict) or not set(v)<=FIELDS or v.get("status") not in STATUS: raise ValueError("invalid report")
        asof=timestamp(v.get("asOf"))
        if asof>now+dt.timedelta(minutes=5) or asof.astimezone(TZ).date()<day: raise ValueError("timestamp outside day")
        if v.get("period") not in (None,"closed","intraday"): raise ValueError("invalid period")
        if asof.astimezone(TZ).date()==day and (v["status"]=="complete" or v.get("period")=="closed"): raise ValueError("same-day snapshot isn't closed")
        code=v.get("scope")
        if not isinstance(code,str) or not CODE.fullmatch(code): raise ValueError("missing scope")
        if "conversionScope" in v and (not isinstance(v["conversionScope"],str) or not CODE.fullmatch(v["conversionScope"])): raise ValueError("invalid conversion scope")
        if v.get("currency") not in (None,"KRW","USD") or source.startswith("naver_") and v.get("currency") not in (None,"KRW"): raise ValueError("invalid currency")
        n=v.get("note","")
        if not isinstance(n,str) or len(n)>420 or re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f]",n): raise ValueError("invalid note")
        for m in METRICS&set(v):
            x=v[m]
            if type(x) not in (int,float) or not math.isfinite(x) or not 0<=x<1e12 or (m in ("impressions","clicks") and int(x)!=x): raise ValueError("invalid metric")
        if v["status"]=="blocked" and METRICS&set(v): raise ValueError("blocked has metrics")
        if ("spend" in v or "purchaseRevenue" in v) and not v.get("currency"): raise ValueError("missing currency")
        if ("conversions" in v or "purchaseRevenue" in v) and not v.get("conversionScope"): raise ValueError("missing conversion definition")
    return day.isoformat(),reports

def seed(obj,auth_dir,apply=False):
    import requests
    day,rows=validate(obj)
    p=Path(auth_dir).resolve(strict=True)
    if not (p/"fb_auth.py").is_file(): raise ValueError("existing auth module not found")
    sys.path.insert(0,str(p))
    auth=importlib.import_module("fb_auth")
    sess=requests.Session()
    public=sess.get(f"{BASE}{HUB}/{day}.json",timeout=12,allow_redirects=False)
    if public.status_code not in (401,403): raise ValueError(f"private path denied check failed ({public.status_code})")
    params=auth.params()
    bcheck=sess.get(f"{BASE}{HUB}.json",params={**params,"orderBy":'"$key"',"startAt":json.dumps(day),"endAt":json.dumps(day)},timeout=12,allow_redirects=False)
    if bcheck.status_code!=200: raise ValueError(f"authenticated range unavailable ({bcheck.status_code})")
    for source,v in rows.items():
        url=f"{BASE}{HUB}/{day}/{source}.json"
        pcheck=sess.get(url,timeout=12,allow_redirects=False)
        if pcheck.status_code not in (401,403): raise ValueError(f"private leaf denied check failed ({pcheck.status_code})")
        direct=sess.get(url,params=params,headers={"X-Firebase-ETag":"true"},timeout=12,allow_redirects=False)
        if direct.status_code!=200: raise ValueError(f"authenticated leaf unavailable ({direct.status_code})")
        if not apply:
            print(f"{day} {source}: unauth denied, authenticated read OK")
            continue
        previous=direct.json()
        if previous==v:
            print(f"{day} {source}: already verified")
            continue
        if previous:
            if not isinstance(previous,dict) or timestamp(previous.get("asOf"))>=timestamp(v["asOf"]): raise ValueError("newer existing report")
            if (previous.get("status")=="complete" or previous.get("period")=="closed") and not (v["status"]=="complete" or v.get("period")=="closed"): raise ValueError("cannot overwrite closed report with interim")
            if previous.get("scope")!=v["scope"] or previous.get("currency")!=v.get("currency"): raise ValueError("cannot silently change report scope")
        etag=direct.headers.get("ETag")
        if not etag: raise ValueError("missing write precondition")
        written=sess.put(url,params=params,json=v,headers={"If-Match":etag},timeout=12,allow_redirects=False)
        if written.status_code!=200: raise ValueError(f"conditional update failed ({written.status_code})")
        check=sess.get(url,params=params,timeout=12,allow_redirects=False)
        if check.status_code!=200 or check.json()!=v: raise ValueError("readback mismatch")
        print(f"{day} {source}: saved and verified")

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--auth-dir",required=True)
    parser.add_argument("--apply",action="store_true")
    a=parser.parse_args()
    try: seed(json.load(sys.stdin),a.auth_dir,a.apply)
    except (ValueError,FileNotFoundError) as e:
        print("STOP:",str(e) if isinstance(e,ValueError) and "json" not in str(e).lower() else "input or existing auth unavailable",file=sys.stderr)
        sys.exit(1)
    except Exception:
        print("STOP: existing auth or report connection could not be verified",file=sys.stderr)
        sys.exit(1)
