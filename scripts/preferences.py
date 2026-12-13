"""Learn only from explicit decisions. Predictions never become training rows."""
import json
import re
from collections import defaultdict
import portfolio


def init(db):
    db.execute("CREATE TABLE IF NOT EXISTS held_jobs(job TEXT PRIMARY KEY,snapshot TEXT,stamp TEXT)")
    db.execute("CREATE TABLE IF NOT EXISTS preference_events(job TEXT PRIMARY KEY,decision TEXT,features TEXT,company TEXT)")
    db.execute("CREATE TABLE IF NOT EXISTS preference_rules(id INTEGER PRIMARY KEY, enabled INTEGER, summary TEXT)")


def features(x):
    title=x.get('title') or ''
    topic=portfolio.short_jd(x,'其他方向')['topic']
    duty='方向 · '+topic
    result=[duty] if topic not in ('其他研发','方向待核实') else []
    days=x.get('days') or x.get('days_header')
    pay=x.get('pay_min') or x.get('pay')
    attrs=[]
    if days:
        attrs.append('每周 '+str(days)+' 天')
    if pay:
        attrs.append('日薪起点'+('低于 150' if pay<150 else '150–199' if pay<200 else '200–299' if pay<300 else '300 及以上'))
    for pattern,tag in [('轮班|夜班|倒班','轮班'),('频繁出差','频繁出差'),('硕士及以上|硕士在读','硕士要求'),
                        ('销售|商务拓展','销售拓展'),('数据标注','数据标注'),('硬件测试|板级测试','硬件测试')]:
        if re.search(pattern,title+' '+(x.get('jd') or '')[:3000]):
            attrs.append(tag)
    if result:
        result.extend(duty+' · '+s for s in attrs)
    return result+attrs


def remember(db,key,x,hide):
    init(db)
    db.execute("INSERT OR REPLACE INTO preference_events VALUES(?,?,?,?)",
               (key,'hide' if hide else 'keep',json.dumps(features(x),ensure_ascii=False),x.get('company','')))


def delay_stats(db,jobs,hidden,protected,stored):
    # Keep one latest explicit decision per posting, without saving raw descriptions.
    db.execute("CREATE TABLE IF NOT EXISTS delay_examples(job TEXT PRIMARY KEY, outcome TEXT, tags TEXT)")
    decisions={k:('pass',json.loads(v)) for k,v in stored.items() if k in hidden}
    for k,x in hidden.items():
        decisions.setdefault(k,('pass',features(jobs.get(k,x))))
    for k in protected:
        if k in jobs and k not in hidden:
            decisions[k]=('pass',features(jobs[k]))
    if db.execute("SELECT 1 FROM sqlite_master WHERE name='intent_jobs'").fetchone():
        for k,raw in db.execute("SELECT job,snapshot FROM intent_jobs WHERE active"):
            decisions[k]=('pass',features(jobs.get(k,json.loads(raw))))
    for k,x in held(db).items():
        decisions[k]=('hold',features(jobs.get(k,x)))
    previous={r[0]:(r[1],json.loads(r[2])) for r in db.execute('SELECT * FROM delay_examples')}
    for k,(outcome,tags) in decisions.items():
        if previous.get(k)!=(outcome,tags):
            db.execute('INSERT OR REPLACE INTO delay_examples VALUES(?,?,?)',(k,outcome,json.dumps(tags,ensure_ascii=False)))
    previous.update(decisions)
    stat=defaultdict(lambda:[0,0])
    for outcome,tags in previous.values():
        for f in set(tags):
            stat[f][0]+=int(outcome=='hold')
            stat[f][1]+=1
    total=len(previous)
    n=sum(outcome=='hold' for outcome,_ in previous.values())
    base=n/total if total else 0
    def predict(x):
        fs=features(x)
        valid=[f for f in fs if f in stat and stat[f][1]>=3]
        if not valid:
            return dict(rate=None,examples=0)
        key=max(valid,key=lambda f:(f.count(' · ')>=2,f.startswith('方向 · '),stat[f][1]))
        hits,count=stat[key]
        return dict(rate=round(100*(hits+3*base)/(count+3)),examples=count,held=hits,label=key)
    summary=dict(count=total,held=n,baseline=round(100*base) if total else None)
    return summary,{k:predict(x) for k,x in jobs.items() if k not in hidden}



def evaluate(db,jobs,hidden,protected):
    init(db)
    stored={r[0]:r[1] for r in db.execute("SELECT job,features FROM preference_events WHERE decision='hide'")}
    restored={r[0] for r in db.execute("SELECT job FROM preference_events WHERE decision='keep'")}
    protected=set(protected)|restored|set(held(db))
    if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='intent_jobs'").fetchone():
        protected.update(r[0] for r in db.execute('SELECT job FROM intent_jobs WHERE active'))
    state=db.execute('SELECT enabled FROM preference_rules WHERE id=1').fetchone()
    enabled=bool(state[0]) if state else True
    minus,plus,others=defaultdict(set),defaultdict(set),defaultdict(set)
    for k,x in hidden.items():
        for f in json.loads(stored[k]) if k in stored else features(jobs.get(k,x)):
            minus[f].add((k,x['company']))
    current={k:features(x) for k,x in jobs.items() if k not in hidden}
    for k,fs in current.items():
        for f in fs:
            if k in protected:
                plus[f].add(k)
            else:
                others[f].add(k)
    rules={}
    for f,examples in minus.items():
        n=len(examples)
        if n<2:
            continue
        firms=len({c for _,c in examples if c})
        p=len(plus[f])
        rate=n/(n+len(others[f])+p)
        strict=f.count(' · ')>=2 and n>=5 and firms>=3 and not p and rate>=.8
        level='高' if strict or n>=4 and n>=3*(p+1) and rate>=.5 else '中' if n>=2*(p+1) else '低'
        rules[f]=dict(label=f,count=n,positive=p,firms=firms,level=level,auto=strict and enabled)
    ranked=sorted(rules.values(),key=lambda r:(r['auto'],'低中高'.index(r['level']),r['count']),reverse=True)
    risks,auto={},{}
    for k,fs in current.items():
        best=next((r for r in ranked if r['label'] in fs),None)
        if best:
            risks[k]=dict(best,protected=k in protected)
            if best['auto'] and k not in protected:
                auto[k]='自动排除 · '+best['label']+' · 已手动排除 '+str(best['count'])+' 条同类岗位'
    summary=dict(enabled=enabled,samples=len(hidden),rules=ranked,automatic=len(auto),restored=len(restored))
    summary['delay'],predictions=delay_stats(db,jobs,hidden,protected,stored)
    text=json.dumps(summary,ensure_ascii=False)
    previous=db.execute('SELECT summary FROM preference_rules WHERE id=1').fetchone()
    if not previous or previous[0]!=text:
        db.execute('INSERT OR REPLACE INTO preference_rules VALUES(1,?,?)',(int(enabled),text))
    summary["predictions"]=predictions
    return summary,risks,auto



def hold(db,d):
    init(db)
    key=str(d.get('job',''))
    if not key or len(key)>100:
        raise ValueError()
    if d['op']=='holdAdd':
        x=d.get('item')
        if not x:
            current=db.execute('SELECT snapshot FROM intent_jobs WHERE active AND job=?',(key,)).fetchone()
            if not current:raise ValueError()
            x=json.loads(current[0])
        snapshot={k:str(x.get(k) or '')[:limit] for k,limit in [('company',300),('title',300),('jd',180000),('url',3000)]}
        snapshot['titleOnly']=bool(x.get('titleOnly'))
        if not snapshot['title']:
            raise ValueError()
        if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='intent_jobs'").fetchone():
            pending=db.execute('SELECT status FROM intent_jobs WHERE job=? AND active',(key,)).fetchone()
            if pending and pending[0] in ('等待生成','生成中'):
                return dict(problem='请等当前生成结束后再暂缓。')
            db.execute("UPDATE intent_jobs SET active=0 WHERE job=?",(key,))
        db.execute("INSERT OR REPLACE INTO held_jobs VALUES(?,?,datetime('now','localtime'))",
                   (key,json.dumps(snapshot,ensure_ascii=False)))
    elif d['op'] in ('holdRestore','holdMove'):
        row=db.execute('SELECT snapshot FROM held_jobs WHERE job=?',(key,)).fetchone()
        if not row:
            raise ValueError()
        x=json.loads(row[0])
        if d['op']=='holdMove':
            import intent
            intent.init(db)
            x['id']=key
            db.execute("""INSERT INTO intent_jobs(job,snapshot,status) VALUES(?,?,'待生成')
                          ON CONFLICT(job) DO UPDATE SET active=1""",(key,intent.dumps(x)))
        else:
            remember(db,key,x,False)
        db.execute('DELETE FROM held_jobs WHERE job=?',(key,))
    return {}


def held(db):
    init(db)
    return {r[0]:dict(json.loads(r[1]),stamp=r[2]) for r in db.execute('SELECT * FROM held_jobs ORDER BY stamp DESC,rowid DESC')}


def wanted(db):
    if not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='intent_jobs'").fetchone():
        return set()
    return {r[0] for r in db.execute("SELECT job FROM intent_jobs WHERE active")}
