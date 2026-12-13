"""Ollama and explicitly selected OpenAI-compatible services."""
import http.client
import json
import re
from urllib.parse import urlsplit

import portfolio

_tokens={}


def config(db):
    db.execute("CREATE TABLE IF NOT EXISTS model_config(id INTEGER PRIMARY KEY,body TEXT)")
    row=db.execute('SELECT body FROM model_config WHERE id=1').fetchone()
    return json.loads(row[0]) if row else dict(provider='ollama',model='',endpoint='')


def models():
    return [m for m in portfolio.loopback('/api/tags')['models']
            if m.get('size',0)>0 and not m.get('remote_host') and not m.get('remote_model')
            and not re.search('cloud|embed|vision-only',m['name'],re.I)]


def endpoint(cfg):
    u=urlsplit(cfg['endpoint'])
    if not u.hostname or u.username or u.password or u.query or u.fragment:
        raise ValueError('请填写不包含密钥的 API 基础地址。')
    if cfg['provider']=='local':
        if u.hostname not in ('127.0.0.1','localhost','::1') or u.scheme not in ('http','https'):
            raise ValueError('本机服务仅支持回环地址。')
    elif u.scheme!='https':
        raise ValueError('外部 API 必须使用 HTTPS。')
    return u


def identity(db,cfg):
    return (db.execute('PRAGMA database_list').fetchone()[2],cfg['endpoint'])


def settings(db,data):
    cfg=config(db)
    if data['op']=='modelSave':
        if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='intent_jobs'").fetchone():
            if db.execute("SELECT 1 FROM intent_jobs WHERE active AND status IN ('等待生成','生成中')").fetchone():
                return dict(problem='请等当前批次结束再切换模型。')
        new={k:str(data.get(k,'')).strip()[:500] for k in ('provider','model','endpoint')}
        if new['provider'] not in ('local','api','ollama','codex','openai'):
            raise ValueError()
        if new['provider'] in ('codex','openai'):
            import job_search
            if data.get('consent') is not True:
                return dict(problem='请确认将本次生成所需材料发送给 OpenAI。')
            if new['provider']=='codex' and not job_search.login():
                return dict(problem='请先执行 codex login，选择 ChatGPT 登录。')
            if new['provider']=='openai' and not job_search.api_key(db):
                return dict(problem='请先在岗位搜索配置 OpenAI API 密钥，或设置 OPENAI_API_KEY。')
            new['model']='ChatGPT · Codex' if new['provider']=='codex' else 'gpt-5-mini'
            new['endpoint']=''
        elif new['provider']=='ollama':
            new['endpoint']=''
        else:
            if not new['model']:
                return dict(problem='请填写模型名称。')
            try:
                endpoint(new)
            except ValueError as e:
                return dict(problem=str(e))
            if new['provider']=='api' and data.get('consent') is not True:
                return dict(problem='请确认向所选服务发送材料，或选择本机模型。')
        key=identity(db,new)
        if key!=identity(db,cfg):
            _tokens.pop(identity(db,cfg),None)
        if data.get('token') and new['provider'] in ('local','api'):
            _tokens[key]=str(data['token']).strip()
        if data.get('forget') or new['provider']=='ollama':
            _tokens.pop(key,None)
        db.execute('INSERT OR REPLACE INTO model_config VALUES(1,?)',(json.dumps(new),))
        cfg=new
    if data['op']=='modelTest':
        try:
            name,out=complete(db,'只输出 JSON 对象，字段 check 填 ok。',['check'])
            return dict(message=name+' 连接正常' if str(out['check']).lower()=='ok' else '模型返回格式不符')
        except Exception:
            return dict(problem='模型未响应，请核实服务、模型名、密钥和 JSON 输出支持。')
    try:
        names=[m['name'] for m in models()]
    except Exception:
        names=[]
    return dict(**cfg,available=names,hasToken=bool(_tokens.get(identity(db,cfg))))


def complete(db,prompt,fields,brief=False):
    cfg=config(db)
    if cfg['provider'] in ('codex','openai'):
        import job_search
        schema=dict(type='object',required=fields,additionalProperties=False,properties={k:dict(type='string') for k in fields})
        prompt='只根据给定材料生成文本，不使用工具、不联网、不读取任何文件。'+prompt
        if cfg['provider']=='codex':
            return cfg['model'],job_search.run_codex(prompt,schema,False)
        return cfg['model'],job_search.responses(db,prompt,schema,False)
    if cfg['provider']=='ollama':
        available=models()
        if cfg['model']:
            available=[m for m in available if m['name']==cfg['model']]
        else:
            available=[m for m in available if m['size']<9000000000]
        if not available:
            raise ValueError('请先检查所选 Ollama 本地模型是否已安装。')
        name=(max(available,key=lambda m:m['size']) if brief else
              min(available,key=lambda m:abs(m['size']-1600000000)))['name']
        schema=dict(type='object',required=fields,properties={k:dict(type='string') for k in fields})
        response=portfolio.loopback('/api/generate',dict(model=name,stream=False,think=False,
            prompt=prompt,format=schema,keep_alive='5m',
            options=dict(temperature=.15,num_predict=380 if brief else 1500,num_ctx=2048 if brief else 8192)))
        return name,json.loads(response['response'])
    u=endpoint(cfg)
    token=_tokens.get(identity(db,cfg))
    if cfg['provider']=='api' and not token:
        raise ValueError('请在模型设置重新填写外部 API 密钥。')
    headers={'Content-Type':'application/json'}
    if token:
        headers['Authorization']='Bearer '+token
    client=(http.client.HTTPSConnection if u.scheme=='https' else http.client.HTTPConnection)(u.hostname,u.port,timeout=120)
    try:
        payload=dict(model=cfg['model'],temperature=.15,stream=False,response_format={'type':'json_object'},
                     messages=[dict(role='system',content='仅返回 JSON，全部字段使用字符串：'+','.join(fields)),
                               dict(role='user',content=prompt)])
        path=u.path.rstrip('/')
        if not path.endswith('/chat/completions'):
            path+='/chat/completions'
        client.request('POST',path,json.dumps(payload).encode(),headers)
        response=client.getresponse()
        if response.status!=200:
            raise ValueError('请检查模型服务地址、密钥及模型名称。')
        content=json.loads(response.read(1000000))['choices'][0]['message']['content']
        return cfg['model'],json.loads(content)
    finally:
        client.close()
