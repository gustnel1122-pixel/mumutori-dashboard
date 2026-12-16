"""Synthetic parser and conditional-publisher tests; no live access."""
import datetime as dt
import importlib.util
from pathlib import Path
import unittest

SRC=Path(__file__).resolve().parents[1]/"_tools"/"product_store_close_publish.py"
spec=importlib.util.spec_from_file_location("publisher",SRC)
m=importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


def fixture(day, close, state="마감 확정", total=2, cancel=0, rows=None):
    if rows is None:
        rows=["| 예시 꼭지 | 003 | 2 | 0 |"]
    return "\n".join([f"# {day} 상품별 판매",f"- 확인 상태 — {state}",
        f"- 마감 시각 — {close}",f"- 상품 판매 {total}개",f"- 일별 취소 {cancel}건",
        "| 상품 | 바코드 | POS 판매 수량 | 상품별 취소 |","|---|---|---:|---:|",*rows])


class Reply:
    def __init__(self, status, data=None, etag=None):
        self.status_code=status
        self.data=data
        self.headers={"ETag":etag} if etag else {}
    def json(self):
        return self.data


class Fake:
    def __init__(self, existing=None, public=401, conditional=200, mutate=True):
        self.saved=existing
        self.public=public
        self.conditional=conditional
        self.mutate=mutate
        self.writes=0
        self.seen=[]
    def get(self,url,params=None,headers=None,**kw):
        self.seen.append(url)
        if params is None:
            return Reply(self.public)
        return Reply(200,self.saved,"etag-fake")
    def put(self,url,params=None,json=None,headers=None,**kw):
        self.seen.append(url)
        self.writes+=1
        assert headers=={"If-Match":"etag-fake"}
        if self.conditional==200 and self.mutate:
            self.saved=json
        return Reply(self.conditional)


class Verify(unittest.TestCase):
    def setUp(self):
        self.now=dt.datetime.now(m.TZ)
        self.day=m.previous_kst(self.now)
        self.close=(self.day+dt.timedelta(days=1)).isoformat()+"T00:00:00+09:00"
    def doc(self, **kwargs):
        return fixture(self.day,kwargs.pop("close",self.close),**kwargs)
    def data(self):
        return m.parse_close(self.doc(),self.day,self.now)
    def test_close_and_projection(self):
        v=self.data()
        self.assertEqual(v["rows"],[{"name":"예시 꼭지","barcode":"003","quantity":2}])
        self.assertEqual(v["rowCount"],1)
        v=m.parse_close(self.doc(total=0,rows=["| 판매 0 | — | 0 | — |"]),self.day,self.now)
        self.assertNotIn("rows",v)
        self.assertEqual(v["totalQuantity"],0)
    def test_fail_closed(self):
        for args in ({"state":"당일 중간자료"},{"total":3},{"cancel":1},
                     {"rows":["| 자료 확인 필요 | — | — | — |"]},
                     {"rows":["| mock@example.test | — | 2 | 0 |"]},
                     {"close":self.day.isoformat()+"T23:59:59+09:00"},
                     {"rows":["| 중복 | 001 | 1 | 0 |","| 중복 | 001 | 1 | 0 |"]}):
            with self.subTest(args=args),self.assertRaises(ValueError):
                m.parse_close(self.doc(**args),self.day,self.now)
    def send(self, fake, apply=True):
        return m.publish(self.data(),Path('.'),apply,session=fake,auth_params=lambda:{"auth":"fixture"})
    def test_exact_private_immutable_one_leaf(self):
        f=Fake()
        self.assertEqual(self.send(f,False),"private_scope_and_existing_account_verified")
        self.assertEqual(f.writes,0)
        self.assertEqual(self.send(f),"saved_and_verified")
        self.assertEqual(self.send(f),"already_saved_and_verified")
        self.assertEqual(f.writes,1)
        self.assertEqual(set(f.seen),{f"{m.BASE}/{m.NODE}/{self.day}.json"})
    def test_audience_conflict_and_readback(self):
        for fake,re in [(Fake(public=200),"private_audience_unverified"),(Fake(existing={}),"different_existing"),
                        (Fake(conditional=412),"conditional_save"),(Fake(mutate=False),"saved_readback_mismatch")]:
            with self.subTest(re=re),self.assertRaisesRegex(ValueError,re):
                self.send(fake)


if __name__=="__main__":
    unittest.main()
