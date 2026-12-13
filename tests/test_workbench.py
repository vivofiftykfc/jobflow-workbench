import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import workbench as w


class WorkbenchTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        env = patch.dict(os.environ, {"JOBFLOW_HOME":tmp.name})
        env.start()
        self.addCleanup(env.stop)
        self.db = w.connect()
        self.addCleanup(self.db.close)
        self.row = dict(company="Example", title="Demo", city="", url="https://example.invalid/jobs/1",
                        jd="负责检查虚构样本并整理统计结果。要求能维护公开数据。")

    def test_hidden_job_survives_refresh(self):
        key=w.upsert(self.db,self.row)
        w.change(self.db,dict(action="hide",id=key))
        w.upsert(self.db,dict(self.row,jd="Updated"))
        w.upsert(self.db,dict(self.row,url="https://example.invalid/jobs/2"))
        self.assertEqual([key],[r["id"] for r in w.state(self.db)["jobs"] if r["hidden"]])
        w.change(self.db,dict(action="restore",id=key))
        self.assertFalse(any(r["hidden"] for r in w.state(self.db)["jobs"]))

    def test_platform(self):
        key=w.upsert(self.db,self.row)
        for status in ("投递成功","被查看","面试","面试"):
            w.local.save(self.db,[("inn_example","Example","Demo",status)])
        state=w.state(self.db)
        self.assertEqual(len(state["applications"]),1)
        self.assertEqual(state["jobs"][0]["stage"],"面试")
        self.assertEqual(w.local.stage("初筛 · 待定"),"applied")
        self.assertEqual(w.local.stage("不合适"),"rejected")

    def test_new_database(self):
        for key in ("jobs","feeds","versions","events"):
            self.assertFalse(w.state(self.db)[key])

    def test_refresh_preserves_progress(self):
        key = w.upsert(self.db, self.row)
        w.change(self.db, dict(action="follow", id=key, stage="面试", due="2030-01-01"))
        for value in ("draft one","draft two"):
            w.change(self.db, dict(action="version", id=key, body=value))
        w.upsert(self.db, dict(self.row, jd="参与新版测试流程和工具设计。"))
        data = w.state(self.db)
        self.assertEqual(len(data["jobs"]),1)
        self.assertIn("新版", data["jobs"][0]["summary"])
        self.assertEqual(data["jobs"][0]["stage"], "面试")
        self.assertEqual([v["body"] for v in data["versions"]],["draft two","draft one"])

    def test_boundaries(self):
        with patch.dict(os.environ, {"JOBFLOW_HOME":str(w.ROOT / "data")}):
            with self.assertRaises(ValueError):
                w.connect()
        for url in ("http://example.invalid", "https://example.invalid/jobs?session=demo", "file:///demo"):
            with self.assertRaises(ValueError):
                w.public_url(url)
        with self.assertRaises(ValueError):
            w.check_feed("lever", "../example")

    def test_public_sources(self):
        for kind, data in [
            ("greenhouse", {"jobs":[dict(title="demo",absolute_url=self.row["url"],content="&lt;p&gt;demo&lt;/p&gt;")]}),
            ("lever", [dict(text="demo",hostedUrl=self.row["url"],descriptionPlain="demo")])
        ]:
            with patch.object(w, "fetch", return_value=data):
                self.assertEqual(w.refresh(self.db, kind, "sample"),1)
        self.assertEqual(w.state(self.db)["jobs"][0]["jd"],"demo")

    def test_rollback(self):
        with self.assertRaises(ValueError):
            with self.db:
                w.change(self.db,dict(action="import",rows=[self.row,dict(self.row, url="")]))
        self.assertEqual(w.state(self.db)["jobs"],[])
