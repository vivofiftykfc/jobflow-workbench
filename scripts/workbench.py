"""Local job discovery and application ledger. Python 3.10+, standard library."""
import argparse
import threading
import unicodedata
from contextlib import closing
import local_map
import local_tools as local
import portfolio
import preferences
import datetime as dt
import hashlib
import html
import json
import os
from pathlib import Path
import re
import secrets
import sqlite3
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import urlsplit, urlunsplit
from urllib.request import build_opener, HTTPRedirectHandler, Request

ROOT = Path(__file__).resolve().parents[1]
STAGES = ("待筛选", "收藏", "准备中", "已投递", "面试", "录用", "已进入人才库", "未通过", "暂缓")
WORKDAY = {"nvidia":"nvidia.wd5.myworkdayjobs.com/NVIDIAExternalCareerSite",
           "kla":"kla.wd1.myworkdayjobs.com/Search",
           "microchip":"microchiphr.wd5.myworkdayjobs.com/External",
           "hpe":"hpe.wd5.myworkdayjobs.com/Jobsathpe",
           "broadcom":"broadcom.wd1.myworkdayjobs.com/External_Career"}
SOURCES = {"workday":None, "greenhouse": "https://boards-api.greenhouse.io/v1/boards/{}/jobs?content=true",
           "lever": "https://api.lever.co/v0/postings/{}?mode=json&limit=100&skip={}"}
TOKEN = secrets.token_urlsafe(32)


def now():
    return dt.datetime.now().astimezone().isoformat(timespec="seconds")


def connect():
    folder = Path(os.environ.get("JOBFLOW_HOME", Path.home() / ".jobflow-local")).expanduser().resolve()
    if folder.is_relative_to(ROOT):
        raise ValueError("请把数据目录放在仓库外")
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    db = sqlite3.connect(folder / "workbench.sqlite3")
    db.row_factory = sqlite3.Row
    db.executescript("""
    CREATE TABLE IF NOT EXISTS jobs(
      id TEXT PRIMARY KEY, company TEXT, title TEXT, url TEXT UNIQUE, city TEXT, jd TEXT,
      summary TEXT, source TEXT, seen TEXT, pay INTEGER, days INTEGER,
      stage TEXT DEFAULT '待筛选', note TEXT DEFAULT '', due TEXT DEFAULT '');
    CREATE TABLE IF NOT EXISTS versions(
      id INTEGER PRIMARY KEY, job TEXT REFERENCES jobs(id), stamp TEXT, body TEXT);
    CREATE TABLE IF NOT EXISTS events(
      id INTEGER PRIMARY KEY, stamp TEXT, job TEXT, message TEXT);
    CREATE TABLE IF NOT EXISTS feeds(kind TEXT, slug TEXT, PRIMARY KEY(kind,slug));
    """)
    local.init(db)
    portfolio.init(db)
    return db


def event(db, key, msg):
    db.execute("INSERT INTO events(stamp,job,message) VALUES(?,?,?)", (now(), key, msg))


def public_url(raw):
    u = urlsplit(raw.strip())
    if u.scheme != "https" or not u.hostname or u.username or u.password or any(c in raw for c in "\\\r\n\t"):
        raise ValueError("必须使用不含账号的公开 HTTPS 链接")
    if re.search(r"token|session|cookie|securityid|auth|signature|[?&]code=", raw, re.I):
        raise ValueError("请移除私有链接参数")
    return urlunsplit(("https", u.netloc.lower(), u.path, u.query, u.fragment if u.fragment.startswith("/") else ""))


def summary(text):
    parts = [p.strip(" ·-") for p in re.split(r"[\n。；]|(?<=\.)\s+", text)]
    parts = [p for p in parts if len(p) > 7 and not re.search("equal opportunity|隐私政策", p, re.I)]
    work = next((p for p in parts if re.search(r"负责|参与|设计|搭建|维护|开发|管理|协助|\b(build|design|develop|manage|support)\b", p, re.I)), None)
    need = next((p for p in parts if p != work and re.search(r"要求|熟悉|掌握|具备|学历|experience|required", p, re.I)), None)
    excerpt = "。".join(dict.fromkeys(filter(None, [work or next(iter(parts), text), need])))
    return excerpt[:145].strip() + ("…" if len(excerpt) > 145 else "")


def number(x, limit):
    if x is None or x == "":
        return None
    if not 1 <= int(x) <= limit:
        raise ValueError("数值超出范围")
    return int(x)


def upsert(db, item, source="手动收录"):
    url = public_url(item["url"])
    key = hashlib.sha256(url.encode()).hexdigest()[:20]
    company, title, jd = (item[k].strip() for k in ("company", "title", "jd"))
    if not company or not title or not jd:
        raise ValueError("公司、岗位和 JD 不能为空")
    db.execute("""INSERT INTO jobs(id,company,title,url,city,jd,summary,source,seen,pay,days)
        VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(url) DO UPDATE SET
        company=excluded.company,title=excluded.title,city=excluded.city,jd=excluded.jd,
        summary=excluded.summary,source=excluded.source,seen=excluded.seen,
        pay=coalesce(excluded.pay,jobs.pay),days=coalesce(excluded.days,jobs.days)""",
        (key, company, title, url, item.get("city",""), jd, summary(jd), source, now(),
         number(item.get("pay"), 1000000), number(item.get("days"), 7)))
    event(db, key, "更新 JD 简介 · " + company + " / " + title)
    return key


class DirectOnly(HTTPRedirectHandler):
    def redirect_request(self, *args):
        raise ValueError("招聘源发生重定向，请核实站点")


def fetch(url, body=None):
    req = Request(url, headers={"Accept":"application/json","User-Agent":"JobflowWorkbench/1"})
    if body is not None:
        req.add_header("Content-Type","application/json")
        req.data=json.dumps(body).encode()
    with build_opener(DirectOnly).open(req, timeout=18) as response:
        data = response.read(16000001)
    if len(data) > 16000000:
        raise ValueError("来源过大，请改用小批量导入")
    return json.loads(data)


def check_feed(kind, slug):
    if kind=="workday" and slug not in WORKDAY:
        raise ValueError("未知站点")
    if kind not in SOURCES or not re.fullmatch(r"[a-zA-Z0-9_-]{1,90}", slug):
        raise ValueError("请填写招聘页的公开站点标识")


def plain(s):
    s = re.sub(r"<(?:br|/p|/li|/div)\b[^>]*>", "\n", html.unescape(s or ""), flags=re.I)
    return html.unescape(re.sub(r"<[^>]*>", "", s)).strip()


def postings(kind, slug):
    check_feed(kind, slug)
    if kind == "workday":
        host,site=WORKDAY[slug].split("/")
        base=f"https://{host}/wday/cxs/{host.split('.')[0]}/{site}"
        for offset in range(0,2000,20):
            page=fetch(base+"/jobs",dict(appliedFacets={},limit=20,offset=offset,searchText="Beijing intern"))
            if not offset:
                total=page["total"]
            for item in page["jobPostings"]:
                path=item["externalPath"]
                if not path.startswith("/job/") or not re.search(r"实习|\bintern(ship)?s?\b",item["title"],re.I):
                    continue
                info=fetch(base+path)["jobPostingInfo"]
                if not re.search("Beijing|北京",str([info.get("location"),info.get("additionalLocations")]),re.I):
                    continue
                yield dict(company=slug,title=info["title"],city="北京",jd=plain(info["jobDescription"]),
                           url=f"https://{host}/{site}"+path)
            if offset+20>=total:
                return
        raise ValueError("分页超限")
    if kind == "greenhouse":
        for x in fetch(SOURCES[kind].format(slug))["jobs"]:
            yield dict(company=x.get("company_name") or slug, title=x["title"], url=x["absolute_url"],
                       city=(x.get("location") or {}).get("name",""), jd=plain(x.get("content")))
    else:
        for offset in range(0, 1000, 100):
            rows = fetch(SOURCES[kind].format(slug, offset))
            for x in rows:
                jd = [x.get("descriptionPlain") or plain(x.get("description"))]
                jd.extend(plain(a.get("content")) for a in x.get("lists", []))
                yield dict(company=slug, title=x["text"], url=x["hostedUrl"],
                           city=x.get("categories",{}).get("location",""), jd="\n".join(jd))
            if len(rows) < 100:
                break


def refresh(db, kind, slug):
    count = skipped = 0
    for row in postings(kind, slug):
        try:
            upsert(db, row, kind + "/" + slug)
            count += 1
        except ValueError:
            skipped += 1
    event(db, "", f"{kind}/{slug} 更新 {count} 条，跳过 {skipped} 条")
    return count


def public_search(db,query):
    import job_search
    if not query or len(query)>240:
        raise ValueError('请简要填写公开招聘检索条件')
    schema=dict(type='object',additionalProperties=False,required=['jobs'],properties={
        'jobs':dict(type='array',items=dict(type='object',additionalProperties=False,
            required=['company','title','city','url','jd'],
            properties={k:dict(type='string') for k in ('company','title','city','url','jd')}))})
    results=job_search.search(db,'只返回仍在招的实习岗位，最多十条，jd 保留岗位职责、要求和薪资原文，月薪不换算，不采纳估算。'+query,schema)
    count=0
    for row in results[:10]:
        try:
            upsert(db,row,'公开检索')
            count+=1
        except ValueError:
            continue
    event(db,'','公开检索 · '+str(count)+' 条')
    return {'count':count}


search_lock=threading.Lock()


def search_sxs(path,cfg,recs,known):
    import job_links
    try:
        with closing(sqlite3.connect(path,timeout=10)) as db:
            def save(topic,count,errors,rows):
                with db:
                    for item in rows:
                        item.update(pay=item['pay_min'],days=item['days_header'])
                        upsert(db,item,'实习僧推荐' if topic==job_links.FEED else '实习僧')
                    event(db,'',f'实习僧 · {topic} · 核验 {count} 条，收录 {len(rows)} 条，读取异常 {errors} 条')
            job_links.sxs_search(cfg['city'],cfg['keywords'],now()[:10],lambda:False,save,
                limit=cfg['limit'],start=cfg['start'],pages=cfg['pages'],known=known,recommended=recs)
    except Exception:
        with closing(sqlite3.connect(path,timeout=10)) as db,db:
            event(db,'','实习僧读取中断，请检查依赖和网络。已完成批次保留。')
    finally:
        search_lock.release()


def change(db, data):
    action = data["action"]
    if action in ('sxsOptions','sxsSave','sxsOpen','sxsCapture','sxsClose','sxsForget'):
        return local.action(db,data)
    if action=='sxsStatus':
        return dict(busy=search_lock.locked())
    if action=='sxsSearch':
        import job_links
        cfg=job_links.config(db)
        if 'keyword' in data:
            cfg=job_links.config(db,dict(cfg,keywords=[data['keyword']],city=data['city']))
        recs=job_links.recommendation_urls(db) if cfg['personal'] else []
        if not cfg['city'] or not (recs or cfg['keywords']):raise ValueError()
        path=db.execute('PRAGMA database_list').fetchone()[2]
        known={row[0] for row in db.execute('SELECT url FROM jobs')} if cfg['fresh'] else set()
        if not search_lock.acquire(False):raise ValueError()
        try:
            threading.Thread(target=search_sxs,args=(path,cfg,recs,known),daemon=True).start()
        except Exception:
            search_lock.release()
            raise
        return dict(busy=True)
    if action=="publicSearch":
        return public_search(db,data['query'].strip())
    if action=="portfolio":
        return portfolio.action(db,data)
    if action in ("start","stop","info","chat","metro"):
        return local.action(db,data)
    if action == "import":
        rows = data["rows"]
        if not isinstance(rows, list) or not 1 <= len(rows) <= 500:
            raise ValueError("请输入 1 至 500 条岗位")
        keys = [upsert(db, x) for x in rows]
        db.executemany('DELETE FROM job_inbox WHERE url=?',[(public_url(x['url']),) for x in rows])
        return {"id":keys[0], "count":len(keys)}
    if action in ("source", "remove", "refresh"):
        kind, slug = data["kind"], data["slug"].strip()
        check_feed(kind, slug)
        if action == "refresh":
            return {"count": refresh(db, kind, slug)}
        sql = "INSERT OR IGNORE INTO feeds VALUES(?,?)" if action == "source" else "DELETE FROM feeds WHERE kind=? AND slug=?"
        db.execute(sql, (kind,slug))
        event(db, "", ("添加" if action == "source" else "移除") + "来源 " + slug)
        return {}
    key = data["id"]
    job = db.execute("SELECT * FROM jobs WHERE id=?", (key,)).fetchone()
    if not job:
        raise ValueError("岗位不存在")
    if action in ("hide","restore"):
        if action=="hide":
            db.execute("INSERT OR REPLACE INTO hidden_jobs SELECT id,company,title,url FROM jobs WHERE id=?",(key,))
        else:
            db.execute("DELETE FROM hidden_jobs WHERE id=?",(key,))
        preferences.remember(db,key,dict(job),action=='hide')
        event(db,key,"排除岗位" if action=="hide" else "恢复岗位")
        return {}
    if action == "follow":
        stage, due, note = data["stage"], data.get("due",""), data.get("note","")
        if stage not in STAGES:
            raise ValueError("阶段无效")
        if due:
            dt.date.fromisoformat(due)
        db.execute("UPDATE jobs SET stage=?,note=?,due=? WHERE id=?", (stage,note,due,key))
        event(db, key, " · ".join(filter(None,[stage, due, note])))
    elif action == "version":
        if not data["body"].strip():
            raise ValueError("材料不能为空")
        db.execute("INSERT INTO versions(job,stamp,body) VALUES(?,?,?)", (key,now(),data["body"]))
        event(db, key, "已保存材料新版本")
    else:
        raise ValueError("未知操作")
    return {"id":key}


def state(db):
    out = {"stages": STAGES}
    for key, sql in {"jobs":"SELECT * FROM jobs ORDER BY seen DESC", "feeds":"SELECT * FROM feeds",
                     "versions":"SELECT * FROM versions ORDER BY id DESC",
                     "events":"SELECT * FROM events ORDER BY id DESC LIMIT 500"}.items():
        out[key] = [dict(row) for row in db.execute(sql)]
    hidden={r[0] for r in db.execute("SELECT id FROM hidden_jobs")}
    for x in out["jobs"]:
        x["hidden"]=x["id"] in hidden
    out["applications"]=local.snapshot(db)
    for a in out["applications"]:
        url="https://www.shixiseng.com/intern/"+a["code"]
        item=next((x for x in out["jobs"] if x["url"].split("?")[0]==url or
                   (x["company"],x["title"])==(a["company"],a["title"])),None)
        if item:
            item["platform"]=a["status"]
            stage={"applied":"已投递","offer":"录用","interview":"面试","talent_pool":"已进入人才库","rejected":"未通过"}[local.stage(a["status"])]
            if item["stage"] not in ("录用","已进入人才库","未通过","暂缓") and not (item["stage"]=="面试" and stage=="已投递"):
                item["stage"]=stage
    def company(name):
        return re.sub(r'[\W_]+','',unicodedata.normalize('NFKC',name).casefold())
    applied={'已投递','面试','录用','已进入人才库','未通过'}
    blocked={company(x['company']) for x in out['jobs'] if x['stage'] in applied}
    blocked.update(company(a['company']) for a in out['applications'])
    blocked.discard('')
    out['jobs']=[x for x in out['jobs'] if x['stage'] in applied or company(x['company']) not in blocked]
    jobs={x['id']:x for x in out['jobs']}
    protected={k for k,x in jobs.items() if x['stage'] not in ('待筛选','未通过') or x.get('platform')}
    with db:
        out['held']=preferences.held(db)
        wanted=preferences.wanted(db)
        out['preferences'],out['risks'],auto=preferences.evaluate(db,jobs,{k:jobs[k] for k in hidden if k in jobs},protected)
    for key,reason in auto.items():
        jobs[key].update(hidden=True,autoReason=reason)
    out['jobs']=[x for x in out['jobs'] if x['id'] not in wanted and x['id'] not in out['held']]
    out["portfolio"]=portfolio.report(db,out["jobs"])
    return out


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def send(self, obj, code=200):
        page = isinstance(obj, bytes)
        body = obj if page else json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", ("text/html" if page else "application/json")+"; charset=utf-8")
        self.send_header("Cache-Control","no-store")
        self.send_header("X-Frame-Options","DENY")
        self.send_header("Referrer-Policy","no-referrer")
        self.send_header("Content-Security-Policy","default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-src 'self'; form-action 'none'; base-uri 'none'")
        self.send_header("Content-Length",str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.headers.get("Host") != self.server.host:
            return self.send({},403)
        if self.path.startswith("/map/"):
            folder = Path(self.server.db.execute("PRAGMA database_list").fetchone()[2]).parent
            return local_map.serve(self, folder)
        if self.path == "/":
            return self.send(Path(__file__).with_name("index.html").read_bytes().replace(b"/*LOCAL*/",Path(__file__).with_name("local.js").read_bytes()).replace(b"/*PORTFOLIO*/",Path(__file__).with_name("portfolio.js").read_bytes()).replace(b"__TOKEN__",TOKEN.encode()))
        if self.path == "/state" and self.headers.get("X-Jobflow") == TOKEN:
            return self.send(state(self.server.db))
        self.send({},404)

    def do_POST(self):
        if (self.path != "/action" or self.headers.get("Host") != self.server.host
            or self.headers.get("Origin") != "http://" + self.server.host
            or self.headers.get("X-Jobflow") != TOKEN or self.headers.get("Content-Type") != "application/json"):
            return self.send({},403)
        try:
            n = int(self.headers.get("Content-Length","0"))
            if not 0 < n < 19000000:
                raise ValueError("请求大小无效")
            with self.server.db as db:
                result = change(db, json.loads(self.rfile.read(n)))
            self.send(result)
        except Exception:
            self.send({"error":"操作未完成，请核对输入或招聘源。原有记录已保留。"},400)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["serve","import","list","refresh","version"], nargs="?", default="serve")
    parser.add_argument("--file",type=Path)
    parser.add_argument("--id")
    parser.add_argument("--port",type=int,default=8765)
    args = parser.parse_args()
    db = connect()
    with db:
        if args.action == "serve":
            server = HTTPServer(("127.0.0.1",args.port), Handler)
            server.host = "127.0.0.1:" + str(server.server_port)
            server.db = db
            print("http://" + server.host, flush=True)
            server.serve_forever()
        elif args.action == "list":
            for row in db.execute("SELECT id,company,title,stage FROM jobs WHERE id NOT IN (SELECT id FROM hidden_jobs)"):
                print(*row, sep="\t")
        elif args.action == "refresh":
            for kind, slug in db.execute("SELECT * FROM feeds").fetchall():
                try:
                    with db:
                        print(kind, slug, refresh(db, kind, slug))
                except Exception:
                    with db:
                        event(db, "", "更新失败 · " + kind + "/" + slug)
                    print(kind, slug, "failed", file=sys.stderr)
        else:
            raw = args.file.read_text(encoding="utf-8-sig") if args.file else sys.stdin.read()
            payload = {"action":"import","rows":json.loads(raw)} if args.action=="import" else {"action":"version","id":args.id,"body":raw}
            print(change(db, payload))


if __name__ == "__main__":
    main()
