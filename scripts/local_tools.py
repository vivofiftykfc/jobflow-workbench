"""Local-only Shixiseng reader. Never connects to an existing browser profile."""
import datetime as dt
import json
import re
import sqlite3
import threading
import time
from urllib.parse import urlsplit
from urllib.request import urlopen

DELIVERED = "https://resume.shixiseng.com/my/delivered"
stop = threading.Event()
lock = threading.Lock()
message = "未启动"
thread = None


def init(db):
    db.executescript("""
    CREATE TABLE IF NOT EXISTS sxs(
        code TEXT PRIMARY KEY,company TEXT,title TEXT,status TEXT,stamp TEXT);
    CREATE TABLE IF NOT EXISTS conversations(
        code TEXT PRIMARY KEY,body TEXT,stamp TEXT);
    CREATE TABLE IF NOT EXISTS hidden_jobs(
        id TEXT PRIMARY KEY, company TEXT,title TEXT,url TEXT);
    """)


def stamp():
    return dt.datetime.now().isoformat(timespec='seconds')


def save(db, rows):
    for code, company, title, status in rows:
        if not re.fullmatch('inn_[a-zA-Z0-9_-]+',code) or not all((company,title,status)):
            continue
        db.execute("""INSERT INTO sxs VALUES(?,?,?,?,?) ON CONFLICT(code) DO UPDATE SET
            company=excluded.company,title=excluded.title,status=excluded.status,stamp=excluded.stamp
            WHERE sxs.status!=excluded.status OR sxs.title!=excluded.title OR sxs.company!=excluded.company""",
            (code,company[:120],title[:180],status[:60],stamp()))


def snapshot(db):
    return [dict(x) for x in db.execute("""SELECT s.*,c.stamp AS chat_time
        FROM sxs s LEFT JOIN conversations c USING(code) ORDER BY s.stamp DESC""")]


def stage(text):
    if re.search('已(?:进入|加入|纳入|转入|入选)(?:公司)?人才库|已入人才库',text):
        return 'talent_pool'
    if re.search('不合适|不匹配|未通过|不通过|不符合|婉拒|淘汰',text):
        return 'rejected'
    if text.startswith('录用') or re.search('已录用|已入职|已发offer',text,re.I):
        return 'offer'
    if text.startswith('面试') or re.search('面试邀请|待面试|面试中|邀约面试|已面试|已邀约',text):
        return 'interview'
    return 'applied'


READ = r"""() => {
 const rows = new Map()
 const group=document.querySelector('.el-tabs__item.is-active')?.innerText.trim()
 for(const box of document.querySelectorAll('.item_main-info')){
   if(!box.getBoundingClientRect().width)continue
   const a=box.querySelector('a.intern')
   const code=a?.pathname.match(/\/intern\/(inn_[\w-]+)/)?.[1]
   const title=a?.innerText.trim()
   const company=box.querySelector('.com-name')?.innerText.trim().replace(/-北京$/,'')
   const status=box.querySelector('.del-btn')?.innerText.trim()
   if(code&&company&&title&&group)rows.set(code,[code,company,title,[group,status].filter(Boolean).join(' · ')])
 }
 return [...rows.values()]
}"""

NEXT = """() => {
 const b=[...document.querySelectorAll('a,button,.btn-next,.next,.el-pager li')].find(n=>
 n.getClientRects().length && (['下一页','下页','>','›'].includes(n.innerText.trim())||n.matches('.btn-next,.next')) &&
 !n.closest('[disabled],.disabled,.is-disabled,[aria-disabled=true]'))
 if(!b||b.closest('form')||b.tagName==='A'&&b.hostname&&b.hostname!==location.hostname)return false
 b.click();return true
}"""

CHAT = """jobs => {
 for(const root of document.querySelectorAll('.message-dialog,.chat-window,.chat-detail,.chat-container,.im-chat,.chat-box,.conversation-detail,[class*=chatWindow],[class*=chatDetail],.chat-content')){
   if(!root.getClientRects().length)continue
   const ids=new Set([...root.querySelectorAll('a[href*="/intern/inn_"]')].filter(a=>a.getClientRects().length)
      .map(a=>a.href.match(/\\/intern\\/(inn_[\\w-]+)/)?.[1]).filter(Boolean))
   if(!ids.size){
     const head=root.querySelector('.header,.dialog-title,.chat-header,.chat-title,.message-title')?.innerText
     if(head)for(const [code,company,title] of jobs)if(head.includes(company)&&head.includes(title))ids.add(code)
   }
   if(ids.size!==1)continue
   const body=root.matches('.message-dialog')?root:root.querySelector('.message-list,.chat-list-content,.msg-list,.chat-record,.chat-messages,.chat-body,[class*=messageList],.chat-content')
   if(body?.innerText.trim())return [[...ids][0],body.innerText.slice(-50000)]
 }
}"""


def trusted(page):
    u=urlsplit(page.url)
    return u.scheme=='https' and u.hostname in ('resume.shixiseng.com','www.shixiseng.com','im.shixiseng.com','chat.shixiseng.com')


def collect(page, db):
    global message
    try:
        page.locator('.el-tabs__item').first.wait_for(state='visible',timeout=12000)
    except Exception:
        message='请登录并打开投递记录，原记录已保留'
        return
    expected=page.evaluate(r"""() => Number(document.body.innerText.match(/我的投递\s*[(（](\d+)/)?.[1]||0)""")
    seen={}
    for name in ('已投递','被查看','初筛','笔试','面试','不合适','录用'):
        if stop.is_set() or not trusted(page) or not page.url.startswith(DELIVERED):
            return
        tab=page.locator('.el-tabs__item').filter(has_text=name)
        if tab.count()!=1:
            message='投递分组有变化，请复核平台'
            return
        tab.click(timeout=4000)
        page.wait_for_timeout(1100)
        for i in range(60):
            if stop.is_set() or not trusted(page) or not page.url.startswith(DELIVERED):
                return
            rows=page.evaluate(READ)
            if not rows or any(not r[3].startswith(name) or r[0] in seen for r in rows):
                break
            seen.update((r[0],r) for r in rows)
            message=f'正在核对 {name} · 第 {i+1} 页 · 已读 {len(seen)} 条'
            if not page.evaluate(NEXT):
                break
            page.wait_for_timeout(1400)
        if expected and len(seen)>=expected:
            break
    if not seen or expected and len(seen)!=expected:
        message=f'读到 {len(seen)} 条，页面总数 {expected}，未覆盖原记录'
        return
    with db:
        save(db,seen.values())
    message=f'{stamp()} · 本轮读取 {len(seen)} 条'



# Capture only job permalinks from visible recommendation cards.
RECOMMENDED=r"""allVisible=>{
 const visible=n=>n.getClientRects().length>0&&getComputedStyle(n).visibility!=='hidden'
 const labels=/^(?:为你推荐|为您推荐|推荐职位|推荐岗位|猜你喜欢|个性化推荐|智能推荐|猜你感兴趣|匹配推荐|专属推荐|推荐实习|你可能感兴趣|推荐给你|推荐工作|我的推荐|职位推荐|岗位推荐|推荐)(?:\s*[（(]?\d+[）)]?)?$/
 const roots=[]
 for(const el of document.querySelectorAll('h1,h2,h3,h4,h5,span,a,button,li,div,p')){
   if(!visible(el)||el.childElementCount>3||!labels.test(el.innerText.trim()))continue
   if(el.matches('[role="tab"][aria-selected="false"]'))continue
   if(el.matches('[role=tab],a,button')&&!el.matches('.active,.is-active,[aria-selected=true]'))continue
   let root=el
   for(let i=0;i<5&&root&&root!==document.body;i++,root=root.parentElement){
     if(root.querySelector('a[href*="/intern/"]')){roots.push(root);break}
   }
 }
 const codes=new Set()
 for(const root of allVisible?[document]:roots){
   for(const a of root.querySelectorAll('a[href*="/intern/"]')){
     if(!visible(a))continue
     const u=new URL(a.href,location.href)
     if(u.protocol!=='https:'||!['www.shixiseng.com','m.shixiseng.com','shixiseng.com'].includes(u.hostname))continue
     const match=u.pathname.match(/^\/intern\/(inn_[a-z0-9]+)\/?$/)
     if(match)codes.add(match[1])
   }
 }
 return Array.from(codes).slice(0,200)
}"""
rec_event=threading.Event()
rec_status=''
rec_running=False
rec_capture=threading.Event()


def read_recommended(ctx,db):
    global rec_status
    manual=rec_capture.is_set()
    rec_capture.clear()
    codes=set()
    login=False
    for tab in list(ctx.pages):
        u=urlsplit(tab.url)
        if u.scheme!='https' or u.hostname not in ('www.shixiseng.com','shixiseng.com','m.shixiseng.com'):continue
        if not re.fullmatch(r'/|/interns/?|/(?:recommend|recommendation|recommendations|intern|index)(?:/.*)?',u.path):continue
        try:
            current=manual and tab.evaluate("document.visibilityState==='visible'")
            if manual and not current:continue
            if not manual and tab.evaluate(r"()=>/登录\s*\/\s*注册|扫码登录|学生账号登录/.test(document.body.innerText)"):
                login=True
                continue
            codes.update(k for k in tab.evaluate(RECOMMENDED,current) if re.fullmatch('inn_[a-z0-9]+',k))
        except Exception:continue
    if codes:
        with db:
            db.executemany('INSERT OR REPLACE INTO recommended_links VALUES(?,?)',[(k,stamp()) for k in sorted(codes)])
        rec_status=f'本次读取 {len(codes)} 条'+('可见职位链接' if manual else '推荐链接')
    elif login:rec_status='请先在工作台专用 Chrome 窗口登录实习僧，再打开推荐区。'
    else:
        rec_status='未读取到推荐卡片。请在独立窗口登录并打开推荐区，必要时点「读取当前页职位」。'


def reader_action(db,data):
    import job_links
    global message,thread,rec_status
    action=data['action']
    with lock:
        try:
            cfg=job_links.config(db,data.get('settings') if action=='sxsSave' else None)
        except ValueError as exc:return dict(problem=str(exc))
        if action=='sxsOpen':
            rec_event.set()
            rec_status='正在打开推荐窗口'
            if not thread or not thread.is_alive():
                path=db.execute('PRAGMA database_list').fetchone()[2]
                stop.clear()
                thread=threading.Thread(target=run,args=(path,path+'.browser',False,True),daemon=True)
                thread.start()
        if action=='sxsCapture':
            if not rec_running:return dict(problem='请先打开推荐窗口。')
            rec_capture.set()
            rec_status='正在读取当前页职位'
        if action=='sxsClose':
            rec_status='已停止读取。已保存的推荐链接仍可参与搜索。'
            rec_event.clear()
            rec_capture.clear()
        if action=='sxsForget':
            db.execute('DELETE FROM recommended_links')
            rec_status='已清空链接，已入库岗位不受影响。'
        urls=job_links.recommendation_urls(db)
        return dict(settings=cfg,defaults=job_links.DEFAULT_SEARCH,count=len(urls),reading=rec_event.is_set(),
                    running=rec_running,message=rec_status)


def run(path, folder, chat, only_recs=False):
    global message,rec_status,rec_running
    try:
        from playwright.sync_api import sync_playwright
        with sync_playwright() as pw:
            try:
                ctx=pw.chromium.launch_persistent_context(str(folder)+'.chrome',channel='chrome',
                    headless=False,accept_downloads=False,args=['--disable-sync'])
            except Exception:
                message='无法启动 Chrome，请确认已安装并关闭重复的工作台同步窗口。'
                rec_status=message
                return
            db=sqlite3.connect(path,timeout=10)
            try:
                page=ctx.pages[0] if ctx.pages else ctx.new_page()
                if not only_recs:
                    page.goto(DELIVERED,wait_until='domcontentloaded',timeout=45000)
                deadline=rec_deadline=0
                while not stop.is_set() and ctx.pages:
                    if rec_event.is_set():
                        if not rec_running:
                            rec_page=page if only_recs else ctx.new_page()
                            rec_running=True
                            try:rec_page.goto('https://www.shixiseng.com/',wait_until='domcontentloaded',timeout=30000)
                            except Exception:rec_status='推荐首页未能加载，请在独立窗口检查网络或登录状态。'
                        if rec_capture.is_set() or time.monotonic()>=rec_deadline:
                            read_recommended(ctx,db)
                            rec_deadline=time.monotonic()+12
                    elif only_recs:break
                    else:rec_running=False
                    if not only_recs and time.monotonic()>=deadline:
                        if page.is_closed() or not page.url.startswith(DELIVERED):
                            message='请在同步窗口登录并回到投递记录页'
                        else:
                            if deadline:
                                page.goto(DELIVERED,wait_until='domcontentloaded',timeout=45000)
                            collect(page,db)
                            deadline=time.monotonic()+(900 if '本轮读取' in message else 45)
                    if chat:
                        for tab in ctx.pages:
                            if not trusted(tab):
                                continue
                            pair=tab.evaluate(CHAT,db.execute("SELECT code,company,title FROM sxs").fetchall())
                            if pair:
                                code,body=pair
                                with db:
                                    db.execute("""INSERT INTO conversations SELECT ?,?,?
                                      WHERE EXISTS(SELECT 1 FROM sxs WHERE code=?)
                                      ON CONFLICT(code) DO UPDATE SET body=excluded.body,stamp=excluded.stamp
                                      WHERE conversations.body!=excluded.body""",(code,body,stamp(),code))
                    page.wait_for_timeout(3000) if not page.is_closed() else stop.wait(3)
            finally:
                db.close()
                ctx.close()
        message='同步已停止'
    except ImportError:
        message='请先安装 Python playwright'
        rec_status=message
    except Exception:
        message='同步窗口已关闭或网页不可用，原记录已保留'
        if rec_event.is_set():rec_status='推荐窗口无法使用。请关闭重复的同步窗口，再试一次。'
    finally:
        if rec_running and rec_event.is_set():rec_status='Chrome 推荐窗口已关闭，本机已保存的链接仍可使用。'
        rec_running=False
        rec_event.clear()
        rec_capture.clear()


def action(db, data):
    global thread,message
    op=data['action']
    if op in ('sxsOptions','sxsSave','sxsOpen','sxsCapture','sxsClose','sxsForget'):return reader_action(db,data)
    if op=='metro':
        with urlopen('https://map.amap.com/service/subway?srhdata=1100_drw_beijing.json',timeout=10) as r:
            lines=json.loads(r.read(4000000))['l']
        return dict(lines=[[[p['n'],*map(float,p['sl'].split(','))] for p in line['st'] if p.get('sl')] for line in lines])
    if op=='chat':
        row=db.execute('SELECT body FROM conversations WHERE code=?',(data['code'],)).fetchone()
        return dict(body=row[0] if row else '')
    with lock:
        if op=='start':
            if not thread or not thread.is_alive():
                path=db.execute('PRAGMA database_list').fetchone()[2]
                stop.clear()
                message='正在打开本机同步窗口'
                thread=threading.Thread(target=run,args=(path,path+'.browser',data.get('chat') is True),daemon=True)
                thread.start()
        elif op=='stop':
            stop.set()
        return dict(message=('推荐窗口运行中，需切换投递同步时请先停止推荐读取。' if rec_running and not message.startswith('正在打开本机同步窗口') and message in ('未启动','同步已停止') else message),running=bool(thread and thread.is_alive()),rows=snapshot(db))
