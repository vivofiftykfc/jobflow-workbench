"""Evidence vault. Optional loopback model, no external services or code execution."""
import mastery
import base64
from collections import Counter, defaultdict
import datetime as dt
import hashlib
from io import BytesIO
import json
from pathlib import Path
import re
from statistics import median, quantiles
from urllib.parse import urlsplit
import zipfile

KINDS = ('原始简历','个人描述','项目材料','网站介绍','证书与证明','源代码')
TEXT = set('txt md rst csv json py js jsx ts tsx c cc cpp h hpp cu java go rs sql m v sv vhd kt swift sh cs vue html css yaml yml ipynb r ino toml xml tex'.split())
LIMIT = 12*1024*1024
CAP = 100000
LEVELS = ('','专科','本科','硕士','博士')
SKILLS = {
 'Python':'python|pybind11','C++':r'c\+\+|cpp','C语言':r'c语言|单片机C|(?<![-a-z0-9])c(?!\+|#|[-a-z0-9])',
 'Java':'java','Go':'golang|go语言|go','Rust':'rust','SQL':'sql|mysql|postgresql|sqlite',
 'Linux':'linux|ubuntu','Git':'git','Docker':'docker','Kubernetes':'k8s|kubernetes',
 '后端接口':'fastapi|flask|django|spring boot|restful|后端接口|接口开发',
 '数据分析':'pandas|数据分析|numpy','Excel':'excel','统计分析':'统计分析|统计学|假设检验',
 '机器学习':'机器学习|machine learning|sklearn|scikit-learn','深度学习':'深度学习|deep learning|pytorch|tensorflow',
 'PyTorch':'pytorch|torch','计算机视觉':'计算机视觉|图像处理|opencv|目标检测|图像识别|视觉算法',
 '大模型':'大模型|llms?|大语言模型|语言模型|transformers?','RAG':'rag|检索增强','智能体':'智能体|agents?',
 '模型部署':'模型部署|推理部署|模型量化|tensorrt|onnx|推理优化','CUDA':'cuda',
 '测试':'测试用例|软件测试|测试开发|单元测试|自动化测试|pytest','自动化测试':'pytest|selenium|自动化测试|测试自动化|playwright',
 '嵌入式':'嵌入式|单片机|mcu|stm32|esp32|embedded','实时系统':'freertos|rtos|实时操作系统',
 '驱动开发':'驱动开发|bsp|设备驱动','通信总线':'uart|spi|i2c|can总线|串口',
 '电路设计':'pcb|原理图|电路设计|模电|数电','FPGA':'fpga|verilog|vhdl','信号处理':'信号处理|dsp|滤波器',
 'MATLAB':'matlab|simulink','机器人':'机器人|ros2?|slam','网络':'tcp/ip|网络协议|socket|计算机网络',
 'JavaScript':'javascript|typescript|js|前端开发','Vue':'vue','React':'react',
 '产品设计':'需求分析|产品设计|原型设计|产品经理|axure|prd','用户研究':'用户研究|用户调研|用户访谈',
 '运营':'内容运营|用户运营|社群运营|活动运营','设计工具':'figma|photoshop|sketch',
 '英语':'英语|英文|english','算法基础':'数据结构|算法基础|算法设计','通信原理':'通信原理|无线通信|射频',
}
PATTERNS={k:re.compile(r'(?<![A-Za-z0-9_])(?:'+v+r')(?![A-Za-z0-9_])',re.I) for k,v in SKILLS.items()}
ROLES = {
 '嵌入式与固件':('嵌入式|固件|驱动|单片机|embedded|firmware','嵌入式 C语言 通信总线 Linux 驱动开发 实时系统'),
 '硬件与通信':('硬件|芯片|电路|通信|fpga|射频|hardware','电路设计 FPGA 信号处理 MATLAB 通信原理'),
 '视觉与机器人':('视觉|图像|机器人|感知|robot','计算机视觉 机器人 C++ PyTorch 模型部署'),
 '算法与 AI 应用':('人工智能|算法|模型|智能体|机器学习|agent|\\bai\\b','Python 机器学习 深度学习 大模型 RAG 智能体 模型部署'),
 '测试与质量':('测试|质量|test|qa\\b','测试 自动化测试 Python Linux SQL'),
 '前端工程':('前端|web开发|frontend','JavaScript React Vue Git'),
 '后端与平台':('后端|服务端|后台|平台开发|backend|软件开发|软件工程','Java Go Python SQL 后端接口 Linux'),
 '数据分析':('数据|分析师|analytics','数据分析 SQL Python 统计分析 Excel'),
 '产品与运营':('产品|运营|用户研究','产品设计 用户研究 数据分析 运营 设计工具'),
}
def init(db):
    db.executescript("""
    CREATE TABLE IF NOT EXISTS job_inbox(url TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS study_levels(area TEXT PRIMARY KEY,level INTEGER,stamp TEXT);
    CREATE TABLE IF NOT EXISTS evidence(
      id INTEGER PRIMARY KEY AUTOINCREMENT,kind TEXT,name TEXT,url TEXT,filename TEXT,
      digest TEXT,raw BLOB,original TEXT,notes TEXT,confirmed INTEGER,stamp TEXT);
    CREATE TABLE IF NOT EXISTS profile_brief(
      id INTEGER PRIMARY KEY, fingerprint TEXT, body TEXT, stamp TEXT);
    CREATE TABLE IF NOT EXISTS fit_settings(id INTEGER PRIMARY KEY,body TEXT);
    CREATE TABLE IF NOT EXISTS fit_drafts(
      id INTEGER PRIMARY KEY AUTOINCREMENT,job TEXT,label TEXT,body TEXT,refs TEXT,stamp TEXT);
    """)


def extract(filename,data):
    ext=Path(filename).suffix.lower().lstrip('.')
    stream=BytesIO(data)
    if ext in TEXT:
        for enc in ('utf-8-sig','gb18030'):
            try:return data[:400000].decode(enc)[:CAP]
            except UnicodeError:pass
    if ext=='pdf':
        from pypdf import PdfReader
        pdf=PdfReader(stream)
        out=''
        for page in list(pdf.pages)[:40]:
            out+=(page.extract_text() or '')+'\n'
            if len(out)>CAP:break
        return out[:CAP]
    if ext in ('docx','pptx','zip'):
        with zipfile.ZipFile(stream) as z:
            files=z.infolist()
            if len(files)>2500 or sum(e.file_size for e in files)>60*1024*1024:
                return ''
            out=[]
            for e in files:
                if ext=='zip':
                    if e.file_size>512000 or Path(e.filename).suffix.lower()[1:] not in TEXT:continue
                    if re.search(r'(^|/)(\.|node_modules/|vendor/|dist/|build/)|secret|credential|password|private.key',e.filename,re.I):continue
                    out.append(e.filename+'\n'+extract(e.filename,z.read(e)))
                elif re.fullmatch(r'word/document.xml|ppt/slides/slide\d+.xml',e.filename):
                    from xml.etree import ElementTree
                    buf=z.read(e)
                    if b'<!' in buf:continue
                    root=ElementTree.fromstring(buf)
                    out.extend(''.join(q.text or '' for q in x.iter() if q.tag.endswith('}t')) for x in root.iter() if x.tag.endswith('}p'))
                if sum(map(len,out))>=CAP:break
            return '\n'.join(out)[:CAP]
    return ''


def skills(text):
    return {k for k,p in PATTERNS.items() if p.search(text)}


def settings(db):
    row=db.execute('SELECT body FROM fit_settings WHERE id=1').fetchone()
    return json.loads(row[0]) if row else {}


def brief_key(db):
    rows=db.execute('SELECT id,notes FROM evidence WHERE confirmed=1 ORDER BY id').fetchall()
    return hashlib.sha256(json.dumps([tuple(r) for r in rows]).encode()).hexdigest()


def read_brief(db):
    r=db.execute('SELECT * FROM profile_brief WHERE id=1').fetchone()
    if not r or r['fingerprint']!=brief_key(db):
        return None
    return dict(**json.loads(r['body']),stamp=r['stamp'])


def loopback(path,body=None):
    from http.client import HTTPConnection
    client=HTTPConnection('127.0.0.1',11434,timeout=90 if body else 3)
    try:
        client.request('POST' if body else 'GET',path,json.dumps(body).encode() if body else None,
                       {'Content-Type':'application/json'})
        res=client.getresponse()
        if res.status!=200:
            raise ValueError()
        return json.loads(res.read(1000000))
    finally:
        client.close()


def generate_brief(db):
    fingerprint=brief_key(db)
    summary=report(db,[])
    if not summary['practice']:
        return dict(problem='请先确认一条包含技术、实际任务和结果的个人描述。')
    # Send only fixed vocabulary from the local classifier. Never pass free text.
    tags={'有实践':[a['skill'] for a in summary['practice']],
          '有验证线索':[a['skill'] for a in summary['practice'] if a['measured']],
          '仅提及':summary['mentions']}
    practice=set(tags['有实践'])
    if {'嵌入式','计算机视觉','模型部署'}<=practice:
        tags['首选方向']='端侧视觉部署及嵌入式应用'
        tags['验证建议']='用已有视觉项目对比各阶段耗时，记录板卡、分辨率、帧率和延迟'
    fields=['focus','strength','next']
    try:
        import model_router
        prompt=('写三句简短的中文实习求职建议。只用给出的技能标签，勿编造项目、熟练度、薪资或录用概率。'
                'focus 只给一项最值得投的具体岗位和一个相邻方向。strength 用两三项有实践的技能解释优势。'
                'next 给出具体的项目验证步骤。优先使用首选方向和验证建议。只给建议，不推测做过的任务，避免入门练习。每句不超过45字。'
                +json.dumps(tags,ensure_ascii=False))
        name,result=model_router.complete(db,prompt,fields,brief=True)
        if any(not isinstance(result[k],str) or not 2<=len(result[k].strip())<=100 for k in fields):
            raise ValueError()
        # Do not present unsupported skill names as demonstrated strengths.
        if skills(result['strength'])-practice:
            result['strength']='已有实践描述支持的技能包括'+'、'.join(tags['有实践'][:4])+'。'
        return dict(preview={k:result[k].strip() for k in fields},keyHash=fingerprint)
    except (OSError,KeyError,ValueError,TypeError):
        return dict(problem='所选模型暂不可用，请检查模型设置。原评价保留。')


def store_brief(db,body,fingerprint):
    if fingerprint!=brief_key(db):
        return dict(problem='资料已变化，请重新评价。')
    fields={k:body[k].strip() for k in ('focus','strength','next')}
    if not all(1<=len(x)<=120 for x in fields.values()):
        raise ValueError()
    db.execute('INSERT OR REPLACE INTO profile_brief VALUES(1,?,?,?)',
               (fingerprint,json.dumps(fields,ensure_ascii=False),dt.datetime.now().isoformat(timespec='minutes')))
    return dict(ok=True)


def action(db,data):
    op=data['op']
    if op in ('linkPreview','linkList','linkSave','linkDelete'):
        import job_links
        return job_links.action(db,data)
    if op=='studyLevels':
        valid=set(mastery.TASKS)|{mastery.ALIASES.get(k,k) for k in SKILLS}
        for area,value in data['values'].items():
            if area not in valid:raise ValueError()
            if value is None:
                db.execute('DELETE FROM study_levels WHERE area=?',(area,))
            elif type(value) is int and 0<=value<len(mastery.LEVELS):
                db.execute('INSERT OR REPLACE INTO study_levels VALUES(?,?,?)',(area,value,dt.date.today().isoformat()))
            else:raise ValueError()
        return dict(saved=True)
    if op=='jobSearchConfig':
        import job_search
        return job_search.settings(db,data)
    if op.startswith('hold'):
        import preferences
        return preferences.hold(db,data)
    if op.startswith('model'):
        import model_router
        return model_router.settings(db,data)
    if op=='prefToggle':
        import preferences
        preferences.init(db)
        db.execute("INSERT OR REPLACE INTO preference_rules VALUES(1,?,'')",(int(data['enabled'] is True),))
        return {}
    if op.startswith('intent'):
        import intent
        return intent.action(db,data)
    key=int(data.get('key') or 0)
    now=dt.datetime.now().isoformat(timespec='seconds')
    if op=='generateBrief':
        return generate_brief(db)
    if op=='saveBrief':
        return store_brief(db,data['preview'],data['keyHash'])
    if op=='list':
        return dict(brief=read_brief(db),items=[dict(r) for r in db.execute('SELECT id,kind,name,url,filename,confirmed,stamp,length(original) AS size FROM evidence ORDER BY stamp DESC,id DESC')],
                    settings=settings(db),drafts=[dict(r) for r in db.execute('SELECT id,job,label,stamp FROM fit_drafts ORDER BY id DESC')])
    if op=='settings':
        cfg={k:int(data[k]) if data.get(k) else None for k in ('days','months','pay','year','base')}
        for k,m in [('days',7),('months',36),('pay',10000),('year',2100)]:
            if cfg[k] is not None and not 1<=cfg[k]<=m:raise ValueError()
        start=data.get('start','')
        cfg['start']=dt.date.fromisoformat(start).isoformat() if start else ''
        cfg['degree']=data.get('degree','')
        cfg['resumeLayout']=settings(db).get('resumeLayout')
        cfg['nativeResume']=settings(db).get('nativeResume',False)
        if cfg['degree'] not in LEVELS:raise ValueError()
        db.execute('INSERT OR REPLACE INTO fit_settings VALUES(1,?)',(json.dumps(cfg),))
    elif op=='add':
        kind=data['kind']
        name=data['name'].strip()[:140]
        url=data.get('url','').strip()[:1500]
        if url:
            u=urlsplit(url)
            if u.scheme!='https' or not u.hostname or u.username or u.password or u.query or u.fragment:raise ValueError()
        raw=base64.b64decode(data.get('file',''),validate=True)
        fn=Path(data.get('filename','')).name[:200]
        txt=data.get('text','').strip()
        if kind not in KINDS or not name or len(raw)>LIMIT or len(txt)>CAP or not (raw or txt or url):raise ValueError()
        digest=hashlib.sha256(raw).hexdigest() if raw else ''
        if digest:
            found=db.execute('SELECT id FROM evidence WHERE digest=?',(digest,)).fetchone()
            if found:return dict(id=found[0],duplicate=True)
        try:original=extract(fn,raw) if raw else txt
        except Exception:original=''
        if raw and txt:original=(txt+'\n\n'+original)[:CAP]
        cur=db.execute('INSERT INTO evidence(kind,name,url,filename,digest,raw,original,notes,confirmed,stamp) VALUES(?,?,?,?,?,?,?,?,0,?)',
            (kind,name,url,fn,digest,raw,original,txt,now))
        return dict(id=cur.lastrowid)
    elif op=='read':
        row=db.execute('SELECT id,kind,name,url,filename,original,notes,confirmed,stamp FROM evidence WHERE id=?',(key,)).fetchone()
        return dict(row)
    elif op=='file':
        row=db.execute('SELECT raw,filename FROM evidence WHERE id=?',(key,)).fetchone()
        return dict(content=base64.b64encode(row[0]).decode(),filename=row[1])
    elif op=='review':
        notes=data['notes'].strip()
        if (data['confirmed'] and not notes) or len(notes)>CAP:raise ValueError()
        db.execute('DELETE FROM profile_brief WHERE EXISTS(SELECT 1 FROM evidence WHERE id=? AND (confirmed!=? OR (confirmed=1 AND notes!=?)))',
                   (key,int(data['confirmed'] is True),notes))
        db.execute('UPDATE evidence SET notes=?,confirmed=?,stamp=? WHERE id=?',(notes,int(data['confirmed'] is True),now,key))
    elif op=='delete':
        db.execute('DELETE FROM profile_brief WHERE EXISTS(SELECT 1 FROM evidence WHERE id=? AND confirmed=1)',(key,))
        db.execute('DELETE FROM evidence WHERE id=?',(key,))
    elif op=='draft':
        if not data['body'].strip() or len(data['body'])>180000:raise ValueError()
        db.execute('INSERT INTO fit_drafts(job,label,body,refs,stamp) VALUES(?,?,?,?,?)',
                   (data['job'][:90],data['label'][:280],data['body'],data['refs'][:6000],now))
    elif op=='getDraft':
        return dict(db.execute('SELECT * FROM fit_drafts WHERE id=?',(key,)).fetchone())
    elif op=='removeDraft':
        db.execute('DELETE FROM fit_drafts WHERE id=?',(key,))
    else:raise ValueError()
    return dict(ok=True)


def schedule(x):
    text=x.get('jd') or ''
    days=x.get('days') or x.get('days_header')
    if not days:
        m=re.search(r'(?:每周|一周|周到岗)[^。；\n\d]{0,9}([1-7一二三四五六七])\s*天|([1-7])\s*天[/／]周',text)
        if m:
            n=m[1] or m[2]
            days=int(n) if n.isdigit() else '一二三四五六七'.index(n)+1
    m=re.search(r'(?:实习|在岗|到岗|连续|至少|最少|周期|时长)[^\d\n。；，]{0,8}(\d{1,2})\s*(?:[-~–至到]\s*\d{1,2}\s*)?个?月(?!\d)',text)
    return days,int(m[1]) if m and 0<int(m[1])<=24 else None


def recommendations(rows,today=None):
    today=today or dt.date.today()
    monday=today+dt.timedelta(days=7+(-today.weekday())%7)
    times=[schedule(x) for x in rows]
    result=dict(start=monday.isoformat())
    for i,key in enumerate(['days','months']):
        known=[t[i] for t in times if t[i]]
        value=sorted(known)[len(known)//2] if len(known)>=3 else None
        result[key]=dict(value=value,n=len(known),covered=sum(n<=value for n in known) if value else 0,
                         fewer=sum(n<value for n in known) if value else 0)
    return result


def work_mode(job):
    """Use explicit workplace language only. Hybrid internships support remote work."""
    text=(job.get('title') or '')+'\n'+(job.get('jd') or '')
    online=offline=denied=False
    for part in re.split(r'[\n，,。；;！？!?]',text.lower()):
        s=re.sub(r'\s+','',part)
        # The channel for an interview, task or service is not the work location.
        s=re.sub(r'(?:线上|线下|远程|现场|在线)(?:技术|视频|初试|复试)?'
                 r'(?:面试|笔试|培训|会议|面谈|答辩|实操|调试|支持|排查|协助|教学|运维|控制|问题|服务|沟通|部署|测试|指导|实习证明)','',s)
        s=re.sub(r'(?:不支持|不接受|不可|不能|不允许)(?:完全|全程|纯)(?:线上|远程)(?:办公|工作|实习)?','',s)
        if not s:
            continue
        if re.search(r'(?:是否|不确定|未说明|未明确|未注明|待确认|需确认|不保证).{0,8}(?:远程|线上|居家)'
                     r'|(?:远程|线上|居家).{0,6}(?:待定|待核|待确认|未明确|需确认)',s):
            continue
        if re.search(r'(?:不(?:能|可|允许|支持|接受|提供|考虑|开放|安排)|无法|禁止|谢绝|非|暂未开放|无|不)'
                     r'(?:任何|全程|全)?(?:线上|远程|居家|在家)|(?:线上|远程|居家)(?:办公|实习|工作)?(?:不接受|不可|不支持|不允许)',s
                     ) or re.search(r'\b(?:no|not)\s+remote\b',part):
            denied=True
            continue
        if re.search(r'(?:远程|线上|居家|在家)(?:或现场|或线下)?(?:实习|工作|办公|出勤)'
                     r'|(?:支持|接受|允许|可选|可|提供|安排|全程|全职|部分|纯|每周[一二三四五六日1-7]天)'
                     r'(?:在家|远程|居家|线上)(?:$|[（）()、/]|与|或|和|一天|[1-7]天)'
                     r'|(?:工作方式|办公方式|实习方式|实习形式|工作地点|办公地点)[:：]?(?:线上|远程|居家)'
                     r'|(?:线上|远程)[/或、和与]?(?:线下|现场)(?:均可|皆可|都可|结合)'
                     r'|(?:线下|现场)[/或、和与]?(?:线上|远程)(?:均可|皆可|都可|结合)'
                     r'|[（(【](?:可远程|远程|线上)[】）)]|混合办公|居家实习|^远程$|^线上$',s
                     ) or re.search(r'\b(?:fully remote|remote (?:internship|intern|work|position|role)|work from home|remote[- ]friendly)\b',part):
            online=True
        if re.search(r'无需|不用|不要求|不需要|不强制|不必|不限',s):
            continue
        if re.search(r'(?:现场|线下|到岗|到司|到公司|驻场)(?:实习|办公|工作|出勤)|坐班'
                     r'|(?:每周|一周需|周需|至少)[^。；]{0,8}(?:到岗|到司|到公司|驻场)|(?:必须|需)(?:每周)?(?:到岗|到司|到公司|驻场)(?:$|[1-7一二三四五六七])'
                     r'|(?:到岗|到司)[1-7一二三四五六七]天|仅限线下|只接受线下|^线下$'
                     r'|(?:办公方式|实习方式|实习形式|工作地点)[:：]?线下|[（(【]线下[】）)]',s
                     ) or re.search(r'\bon[- ]?site (?:internship|intern|work|position|role)\b',part):
            offline=True
    if online and denied:
        return '办公方式待核'
    if online:
        return '线上'
    return '线下' if offline or denied else '办公方式待核'


def short_jd(x,role):
    title=x.get('title','')
    text=(x.get('jd') or '').strip()
    topics=[
        (r'电气|电控|电力电子|电机控制|electrical engineer','电气研发'),
        (r'机械|结构设计|结构研发|机械臂设计|mechanical engineer','机械研发'),
        (r'硬件测试|硬件验证|板级测试|整机测试|设备测试|器械测试|传感器测试|样机验证','硬件测试'),(r'测开|测试|质量保障|\bqa\b|test engineer','软件测试'),
        (r'测控|仪器仪表|LabVIEW','仪器与测控'),
        ('端侧|模型部署|推理优化|推理交付|训推优化|AI编译器','模型部署'),
        ('系统运维|运维工程|devops|网络工程|网络系统|云计算','网络与运维'),
        ('高精地图|智能座舱|自动驾驶','智能汽车'),
        ('数据开发|大数据|数据仓库','数据工程'),('数据分析|数据运营','数据分析'),('数据生产|数据平台|数据工程|数采|数据采集','数据工程'),
        ('智能体|agent','AI 智能体'),('嵌入式|固件|embedded|firmware','嵌入式软件'),
        ('视觉|感知|图像','视觉感知'),('语音|音频','语音技术'),
        ('后端|服务端|后台|backend','后端开发'),('全栈','全栈开发'),('前端|frontend','前端开发'),
        (r'机器人|具身|\bvla\b','机器人'),('芯片|半导体|器件|集成电路|FPGA','芯片与器件'),
        ('硬件|电子研发','硬件研发'),('大模型|llm|genai','大模型应用'),
        (r'解决方案|应用工程师|field application|\bae工程师','应用工程'),
        ('算法|人工智能|(?<![a-z])AI(?![a-z])','算法与 AI 应用'),('开发|软件|linux|software','软件开发')]
    topic=next((v for rx,v in topics if re.search(rx,title,re.I)),role)
    if topic=='其他方向':
        topic=next((v for rx,v in topics if re.search(rx,text[:600],re.I)),'其他研发' if '研发' in title else '方向待核实')
    topic={'嵌入式与固件':'嵌入式软件'}.get(topic,topic)
    if x.get('titleOnly') or not text:
        return dict(topic=topic,work='仅有职位名称，具体职责待确认')
    head=re.search(r'(?:岗位职责|工作职责|职位职责|工作内容|实习内容|职责描述|岗位描述|职位描述|responsibilities)\s*[：:]?',text,re.I)
    duties=re.search(r'(岗位职责|工作职责|职责描述|研究课题包括|你将负责|具体职责)[】\s：:]*',text)
    head=duties or head
    if head:text=text[head.end():]
    if '团队介绍' in text:
        numbered=re.search(r'(?:^|\n)\s*1[、.．]\s*(?=\D)',text)
        if numbered:text=text[numbered.end():]
    text=re.split(r'任职要求|任职资格|(?<!符合)岗位要求|职位要求|任职条件|岗位资格|Qualifications',text,maxsplit=1,flags=re.I)[0]
    text=re.sub(r'面向\d{4}届[^，。]{0,12}，','',text)
    text=re.sub(r'Job Details[:：]\s*Job Description[:：]\s*','',text,flags=re.I)
    text=re.sub(r'(?<!\w)1[、.．]\s*(?=负责|参与|设计|开发|研究|探索|协助|搭建|构建|针对|利用|基于)','\n',text)
    text=re.sub(r'，(?:Python|英语|C\+\+|Java)[^，。]{0,20}加分项?','',text)
    if 'integrated software solutions' in text and 'feature prototyping' in text:
        return dict(topic=topic or '软件开发',work='根据客户和平台需求开发集成软件，参与功能原型设计和性能分析')
    chunks=re.split(r'[。\n；;！？]|(?<=\w)\.\s+(?=[A-Z])',text[:6000])
    best=''
    for part in chunks:
        t=re.sub(r'^[-*•·\s【】#]*(?:[（(]?\d{1,2}[.．、）)]\s*)?','',part).strip()
        t=re.sub(r'^(?:你将|您将|主要职责|工作职责|岗位职责|日常工作|一句话描述|职责|具体工作|工作内容)\s*[：:]?\s*','',t)
        t=re.split(r'(?:任职要求|任职资格|岗位要求|工作要求|职位要求|加分项|你需要|能力要求|资格要求|每周|一周到岗|，要求|，熟悉|，需具备|，具备|，掌握|，地点|，薪资|，实习期)',t)[0].strip(' ，：:')
        if len(t)<6 or re.search(r'要求|优先|薪资|日薪|元[/／]|天[/／]周|实习时间|毕业|刷新|截止|招聘对象|福利|本科|硕士|学历|任职|专业背景|工作地点|【公司|公司介绍|团队介绍|我们|招募|团队正在|关于.{1,12}方向|你构建的是|加分|岗位名称|职位名称|我们是|我们相信|职位类型|面向.{0,8}届|https?://|^熟悉|^掌握|^具备|^有.{0,6}经验',t):continue
        action=re.search(r'负责|参与|协助|建设|实现|研发|开发|维护|设计|搭建|构建|测试|编写|支持|部署|调试|分析|优化|验证|处理|研究|打造|提取|联调|接口|驱动|协议|校验|REST API|管理|交付|保障|探索|落地|推进|完成|对接|跟进|制作|运营|build|develop|implement|maintain|design|test|support|work on',t,re.I)
        if not action:continue
        if action.start()>26 and not t.startswith(('参与','基于','针对','为')):
            if action.group() in ['负责','参与','协助']:t=t[action.start():]
            elif len(t)>66:continue
        t=re.sub(r'^(?:主要)?(?:负责|参与|协助)\s*','',t)
        t=re.sub(r'^工程师(?=开发)','',t)
        if len(t)<5:continue
        best=t
        break
    if len(best)>52:
        end=max(best.rfind(c,0,53) for c in '，,、：:（(')
        best=best[:end] if end>=17 else best[:50].rstrip()+'…'
    return dict(topic=topic,work=best.strip(' ，、') or '职责未明确，请核对原始职位')

def constraints(x,cfg):
    text=x.get('jd') or ''
    issues=[]
    verify=[]
    def check(key,value,label,unit):
        if value:
            if not cfg.get(key):verify.append(f'补充可用{label}，岗位要求 {value}{unit}')
            elif cfg[key]<value:issues.append(f'要求 {value}{unit}，可提供 {cfg[key]}{unit}')
        else:verify.append('向招聘方确认'+label)
    days,months=schedule(x)
    if x.get('days') and x.get('days_header') and x['days']!=x['days_header']:
        verify.append('出勤要求有冲突，请核对原文')
    check('days',days,'每周出勤',' 天/周')
    check('months',months,'实习时长',' 个月')
    if cfg.get('start'):
        m=re.search(r'(20\d{2})[年./-](\d{1,2})[月./-](\d{1,2})日?(?:之前|以前|前|或更早)(?:可|能|须)?(?:到岗|入职)',text)
        if m:
            try:
                limit=dt.date(*map(int,m.groups()))
                if dt.date.fromisoformat(cfg['start'])>limit:issues.append('到岗晚于岗位要求 '+limit.isoformat())
            except ValueError:pass
        elif re.search(r'(?:尽快|立即|随时|近期|[一二两\d]+[周天日]内)(?:可|能)?(?:到岗|入职)',text):
            verify.append('岗位要求尽快到岗，请确认能否在 '+cfg['start']+' 开始')
    need=x.get('degree','') or ''
    m=re.search(r'(本科|硕士|博士|研究生)(?:生)?(?:及以上|以上|起步|起招)',text)
    if m and not re.search('本科|大专',need):need=m[1]
    level=next((k for k in LEVELS[1:] if k in need.replace('研究生','硕士')),None)
    if level and not cfg.get('degree'):verify.append('补充在读学历，岗位标注'+level)
    elif level and LEVELS.index(level)>LEVELS.index(cfg['degree']):issues.append('学历需核实，岗位标注'+level+'，当前'+cfg['degree'])
    years=set(re.findall(r'(20\d\d)\s*届',text+' '+x['title']))
    if years and str(cfg.get('year')) not in years:
        verify.append('核对毕业届别，原文提到'+'、'.join(sorted(years))+'届')
    pay=x.get('pay_min') or x.get('pay')
    if not pay:verify.append('日薪未披露，确认税前日薪和补贴')
    elif cfg.get('pay') and pay<cfg['pay']:
        if x.get('pay_max') and x['pay_max']<cfg['pay']:issues.append('日薪上限低于期望')
        else:verify.append('日薪起点低于期望，确认实际报价')
    return issues,verify


def monthly_pay(text):
    """Keep an explicit monthly quotation intact. Ignore benefits and day rates."""
    number=r'(?:\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)'
    value=number+r'\s*(?:[kK千万])?'
    amount=r'(?:人民币|[¥￥])?\s*'+value+r'(?:\s*[-–—~～至到]\s*'+value+r')?\s*(?:元|人民币)?'
    period=r'(?:[/／]\s*(?:个)?月|每月|[·•]\s*月薪)'
    prefix=r'(?:月薪|月工资|月度薪资|月收入|每月薪资|月实习工资|月实习薪资|月基本工资)\s*(?:为|约为|约|[:：])?\s*'
    rx=re.compile('(?:'+prefix+')?(?P<amount>'+amount+')'+period+'|'+prefix+'(?P<explicit>'+amount+r')(?![\d./／天日])')
    for m in rx.finditer(text or ''):
        quote=m.group('amount') or m.group('explicit')
        context=text[max(0,m.start()-16):m.start()].strip()
        if re.search(r'(?:估算|预估|推测|估计|参考薪资|未披露|补贴|餐补|房补|住宿|交通补助|奖金|补助|津贴|社保|租金|房租|转正后|正式员工|预算|报销|补偿|培训费|费用)[^\n，。；]{0,8}$',context):
            continue
        if re.match(r'\s*(?:[/／]\s*(?:日|天|小时)|餐补|房补|补贴|补助|津贴|住宿费|奖金|估算|预估|个?月)',text[m.end():]):
            continue
        if not re.search(r'[kK千万]|\d{3,}|\d,\d{3}',quote):
            continue
        return (quote+text[m.end('amount'):m.end()] if m.group('amount') else quote).strip()
    return ''



def salary(rows):
    values=[x.get('pay_min') or x.get('pay') for x in rows]
    values=[v for v in values if v and v>0]
    band=None
    if len(values)>=5:
        q=quantiles(values,n=4,method='inclusive')
        band=[round(q[0]),round(q[2])]
    return dict(total=len(rows),n=len(values),band=band,p50=round(median(values),1) if len(values)>=3 else None)


def report(db,rows):
    cfg=settings(db)
    docs=[dict(x) for x in db.execute("SELECT id,name,kind,notes FROM evidence WHERE confirmed=1 ORDER BY id DESC")]
    knowledge=mastery.profile(db,docs,skills,SKILLS)
    holds=mastery.held_tasks(db,knowledge,skills)
    proof=defaultdict(list)
    counts=defaultdict(set)
    measured=set()
    weak=set()
    for doc in docs:
        for line in re.split(r'[\n。；]+',doc['notes']):
            line=line.strip(' •-\t')
            if not line or re.search('未使用|不了解|不熟悉|没用过|计划学习|希望学习|尚未|正在学习|无经验|不会|待学习|不掌握|未掌握|从未',line):continue
            practice=re.search(r'实现|开发|负责|设计|优化|搭建|部署|维护|验证|排查|调试|完成|编写|构建|测试了|制作|改进|训练|复现|集成|分析了|built|designed|implemented|developed|deployed|improved',line,re.I)
            if re.search(r'^编程开发|^专业技能|课程设计$|应用开发$|开发成员$|开发者$|负责人$',line):practice=False
            for k in skills(line):
                if not practice:
                    weak.add(k)
                    continue
                counts[k].add(doc['id'])
                if re.search(r'测试集|基准测试|验收|对照实验|实测|复测|benchmark|\d+(?:\.\d+)?\s*(?:%|％|ms|fps|秒|毫秒|次|条|个样本|台设备)',line,re.I):
                    measured.add(k)
                if len(proof[k])<8:
                    proof[k].append(dict(id=doc['id'],name=doc['name'],line=line[:300]))
    weak-=proof.keys()
    have=set(proof)
    def evidence(k):return len(counts[k])
    def manual(k):
        area=mastery.ALIASES.get(k,k)
        return knowledge.get(area,{}).get('manual')
    adjusted={k for k in SKILLS if manual(k) is not None}
    known=(have-adjusted)|{k for k in adjusted if manual(k)>=2}
    roles={k:[] for k in ROLES}
    suitable=[]
    fits={}
    for x in rows:
        if x.get('hidden'):continue
        text=x.get('jd') or ''
        role=next((k for k,(rx,_) in ROLES.items() if re.search(rx,x['title'],re.I)),'其他方向')
        must=set()
        extra=set()
        choices=[]
        requirements={}
        for part in re.split(r'[\n；。]+',text[:20000]):
            keys=skills(part)
            if not keys:continue
            for k in keys:requirements.setdefault(k,part.strip()[:180])
            if re.search('优先|加分|preferred|nice to have',part,re.I) and not re.search('必须|要求|熟练掌握|必备',part):extra.update(keys)
            else:
                if len(keys)>1 and re.search(r'任一|至少一|其中一|任选|或|\bor\b',part,re.I):
                    choices.append(' / '.join(sorted(keys)))
                    preferred=sorted(keys,key=lambda k:(k not in known,k not in weak,k))[0]
                    keys={preferred}
                must.update(keys)
        extra-=must
        required=must or extra
        readiness=mastery.assess(x,knowledge,skills,holds)
        targets={t['area']:t['target'] for t in readiness['tasks']}
        overrides=required&adjusted
        self_ok={k for k in overrides if manual(k)>=targets.get(mastery.ALIASES.get(k,k),2)}
        good=sorted(required&have-overrides)
        missing=sorted(required-have-weak-overrides)
        thin=sorted((required&weak)-overrides)
        covered=len(good)+len(self_ok)
        issues,verify=constraints(x,cfg)
        ratio=covered/len(required) if required else 0
        label=('条件冲突' if issues else '待补资料' if not docs and not adjusted else '需核对 JD' if not must or x.get('titleOnly')
               else '优先了解' if ratio>=.6 else '部分匹配' if covered else '待提升' if overrides else '证据不足')
        if label=='优先了解':
            suitable.append(x)
            if role in roles:roles[role].append(x)
        ranked={}
        for k in sorted((must|extra)&have&known):
            for ev in proof[k]:
                ref=(ev['id'],ev['line'])
                ranked.setdefault(ref,dict(ev,keys=[],weight=0))
                ranked[ref]['keys'].append(k)
                ranked[ref]['weight']+=2 if k in must else 1
        refs=sorted(ranked.values(),key=lambda v:-v['weight'])[:6]
        clauses=list(dict.fromkeys(requirements[k] for k in thin+missing+good+sorted(overrides)))[:4]
        fits[x['id']]=dict(workMode=work_mode(x),readiness=readiness,covered=covered,self_ok=sorted(self_ok),self_gap=sorted(overrides-self_ok),brief=short_jd(x,role),monthly=monthly_pay(x.get('jd') or ''),skills=sorted(must|extra),condition=('条件冲突' if issues else '先核实' if verify else '条件较符'),clauses=clauses,role=role,label=label,rank=(0 if issues else round(ratio*100) if must else -1),
                          hit=good,thin=thin,gap=missing,bonus=sorted(extra) if must else [],
                          choices=choices[:4],issues=issues,verify=verify,refs=refs,count=len(required))
    routes=[]
    for role,(_,keylist) in ROLES.items():
        keys=set(keylist.split())
        if not keys & (known|weak):continue
        routes.append(dict(name=role,hit=sorted(keys&known),weak=sorted((keys&weak)-adjusted),gaps=sorted(keys-known-(weak-adjusted)),
                           examples=[dict(id=x['id'],label=x['company']+' · '+x['title']) for x in roles[role][:4]],
                           salary=salary(roles[role])))
    routes.sort(key=lambda x:(-len(x['hit']),-x['salary']['total'],-len(x['weak'])))
    held_readiness={}
    if holds:
        for key,raw in db.execute('SELECT job,snapshot FROM held_jobs'):
            held_readiness[key]=mastery.assess(dict(json.loads(raw),id=key),knowledge,skills,holds)
    return dict(heldReadiness=held_readiness,hasAssessment=bool(docs or adjusted),knowledge=knowledge,levels=mastery.LEVELS,suggestions=recommendations(suitable),fits=fits,reviewed=len(docs),base=cfg.get('base'),routes=routes,salary=salary(suitable),
                practice=[dict(skill=k,n=evidence(k),measured=k in measured,source=proof[k][0]) for k in sorted(have,key=lambda k:(-evidence(k),k))],
                mentions=sorted(weak-adjusted))
