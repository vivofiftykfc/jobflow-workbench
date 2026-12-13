"""Local evidence assessment. Levels describe tasks, not hiring probabilities."""
import re
import json
from collections import defaultdict

LEVELS=['暂无依据','接触过','会使用','可独立完成任务','可独立排障']
TASKS={
 '视觉检测与跟踪':r'目标检测|视觉算法|姿态估计|关键点|图像识别|视觉跟踪|目标跟踪|计算机视觉|opencv|computer vision',
 '端侧部署':r'端侧|边缘部署|模型部署|推理部署|ncnn|树莓派|部署.{0,8}模型|边缘推理|onnx',
 '模型训练':r'模型训练|训练模型|预训练|微调|fine.tun|pre.?train|训练框架|训练.{0,6}网络',
 '推理性能优化':r'推理加速|推理优化|推理引擎|算子适配|模型转换|算子优化|算子开发|cuda|triton|tensorrt|模型量化',
 '嵌入式联调':r'板级|嵌入式|单片机|裸机|传感器|串口|mcu|stm32|uart|驱动适配',
 '图像处理开发':r'图像处理|图像增强|图像分割|几何变换|色彩调整|图像算法',
 '仪器与测控':r'labview|测控|示波器|测试仪器|仪器仪表|测量控制',
 '运动控制与电机':r'舵机|电机控制|伺服驱动',
 '车载控制':r'车载控制|汽车控制器|底盘控制器|autosar|can总线',
 '内核与驱动':r'内核|驱动开发|设备驱动|linux kernel|bsp开发',
 '服务端开发':r'后端|服务端|fastapi|接口开发|异步任务|backend|restful',
 '大模型应用':r'大模型应用|大模型评审|llm 评审|大模型接口|调用.{0,6}模型|模型服务|提示词|prompt',
 '检索增强':r'检索增强|faiss|\brag\b|向量检索|向量数据库',
 '智能体编排':r'智能体|agent(?:ic|s)?\b|langchain|langgraph|工具调用',
 '强化学习':r'强化学习|奖励模型|rlhf|\brl\b|grpo',
 '硬件设计':r'电路设计|pcb|原理图|硬件设计',
 '数字逻辑':r'fpga|verilog|vhdl|时序检查|逻辑设计',
 '信号分析':r'信号与系统|数字信号处理|信号处理|滤波|频谱|mfcc|dsp',
 '机器人规划控制':r'轨迹规划|路径规划|运动控制|规控|运动规划|控制算法|机器人规划',
 '软件验证':r'测试用例|自动化测试|测试开发|软件测试|单元测试|pytest|selenium',
 '运筹优化':r'运筹优化|调度算法|线性规划|组合优化|整数规划',
 '分布式系统':r'分布式系统|高并发|分布式架构|distributed systems',
 '软件工程基础':r'面向对象|持续集成|设计模式|object.oriented',
 '算法研究':r'算法研究|算法创新|顶会|论文发表|算法研发|算法设计|算法优化|算法改进',
}
RELATED={'图像处理开发':['视觉检测与跟踪'],'仪器与测控':['嵌入式联调'],'运动控制与电机':['嵌入式联调'],'模型训练':['视觉检测与跟踪','PyTorch'],'推理性能优化':['端侧部署','C++'],
 '内核与驱动':['嵌入式联调','Linux'],'智能体编排':['大模型应用','检索增强','服务端开发'],
 '算法研究':['视觉检测与跟踪','信号分析'],'硬件设计':['嵌入式联调','数字逻辑'],
 '检索增强':['大模型应用'],'强化学习':['模型训练'],'端侧部署':['嵌入式联调','视觉检测与跟踪']}
ALIASES={'计算机视觉':'视觉检测与跟踪','模型部署':'端侧部署','驱动开发':'内核与驱动',
 '嵌入式':'嵌入式联调','通信总线':'嵌入式联调','后端接口':'服务端开发','RAG':'检索增强',
 '智能体':'智能体编排','FPGA':'数字逻辑','电路设计':'硬件设计','信号处理':'信号分析',
 '测试':'软件验证','自动化测试':'软件验证','CUDA':'推理性能优化'}
PATTERNS={k:re.compile(v,re.I) for k,v in TASKS.items()}

def areas(text,skills):
    names={ALIASES.get(k,k) for k in skills(text)}
    names.update(k for k,v in PATTERNS.items() if v.search(text))
    if 'PyTorch' in names:names.discard('深度学习')
    if names & {'智能体编排','大模型应用','检索增强','模型训练'}:names.discard('大模型')
    return names

def profile(db,docs,skills,all_skills):
    evidence=defaultdict(dict)
    for doc in docs:
        for line in re.split(r'[\n。；]',doc['notes']):
            line=line.strip()
            if not line or re.search('不熟悉|未使用|不会|不掌握|从未|待学习|没有经验|计划学习',line):continue
            names=areas(line,skills)
            if re.search('团队训练|他人训练|已训练|使用预训练|调用预训练',line):names.discard('模型训练')
            if re.search('独立|负责|实现|完成|搭建|编写|开发|部署|设计|调试|打通|构建|复现',line):level=3
            elif re.search('协助|参与|探索|跟做|练习',line):level=2
            else:level=1
            if re.search(r'^(参与|协助|探索)',line) and not re.search('负责|独立|完成|实现(?!路径)',line):level=min(level,2)
            if re.search(r'^编程开发|^专业技能|课程设计$|应用开发$|开发成员|开发者|开发工程师|负责人$|开发环境',line):level=1
            if re.search('刚开始|正在学|入门中|仅了解|课程学习',line):level=1
            if len(line)<16 and not re.search('负责|实现|完成|编写',line):level=1
            if level==3 and re.search('独立.{0,25}(定位|调试|排查|解决)|排查.{0,30}(解决|修复)',line):level=4
            for k in names:
                rank=level
                if k in ('模型训练','推理性能优化','算法研究') and not re.search('训练了|负责.{0,8}训练|实现|优化了|独立|微调了|复现',line):rank=min(rank,1)
                old=evidence[k].get('rank',0)
                if k=='信号分析' and '探索' in line:rank=min(rank,2)
                if k=='网络' and 'FPGA' in line:rank=min(rank,2)
                if rank>old or (rank==old and len(line)>len(evidence[k]['source']['line'])):
                    evidence[k]=dict(rank=rank,source=dict(id=doc['id'],name=doc['name'],line=line[:180]))
    for i,name,text in db.execute("SELECT id,name,original FROM evidence WHERE kind='原始简历' AND confirmed=1 AND original LIKE '%相关课程%'"):
        for line in re.findall(r'相关课程[：:\s]+([^\s。；]{2,100})',text):
            for k in areas(line,skills):
                if not evidence[k]:evidence[k]=dict(rank=1,source=dict(id=i,name=name,line='课程记录 · '+line))
    manual={k:(v,date) for k,v,date in db.execute('SELECT area,level,stamp FROM study_levels')}
    output={}
    for k in sorted(set(TASKS)|{ALIASES.get(s,s) for s in all_skills}):
        item=evidence.get(k,{})
        rank=item.get('rank',0)
        value,date=manual.get(k,(None,''))
        output[k]=dict(**item,estimated=rank,current=value if value is not None else rank,manual=value,date=date)
    return output

def held_tasks(db,profile,skills):
    if not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='held_jobs'").fetchone():
        return {}
    result={}
    for key,raw in db.execute('SELECT job,snapshot FROM held_jobs'):
        result[key]={t['area'] for t in assess(json.loads(raw),profile,skills)['tasks']}
    return result


def assess(job,profile,skills,held=None):
    unknown=dict(label='待核',tone='',reason='缺少可判断的核心任务或个人实践，请核对 JD 与学习记录。',tasks=[])
    if job.get('titleOnly') or not job.get('jd') or not any(x['current'] or x['manual'] is not None for x in profile.values()):return unknown
    demands={}
    title=areas(job.get('title',''),skills)
    for line in re.split(r'[\n；。;]',job['jd'][:18000]):
        for part in re.split(r'[，,]',line):
            if re.search('优先|加分|preferred|nice to have|非必需',part,re.I) and not re.search('必须|必备',part):continue
            names=areas(part,skills)&profile.keys()
            if len(names)>1 and re.search(r'任选|任一|至少一|其中一|或|\bor\b',part,re.I):
                names={max(sorted(names),key=lambda k:profile[k]['current'])}
            target=4 if re.search('独立负责|独立完成|独立排障|独立开发|深入掌握|生产环境|底层原理|主导|精通|expertise',part,re.I) else 2 if re.search('协助|了解|基础知识|在指导下',part) else 3
            for k in sorted(names):
                needed=target
                if k=='Git':
                    # Version control as a routine tool is distinct from maintaining shared workflows.
                    needed=3 if re.search(r'分支策略|解决冲突|rebase|cherry.pick|git\s*flow|熟练(?:掌握|使用)?\s*git',part,re.I) else 2
                    if re.search(r'精通\s*git|git.{0,6}(高级|专家)|维护.{0,8}分支策略',part,re.I):needed=4
                weight=3 if k in title or re.search('必须|必备|硬性',part) else 2 if k in TASKS else 1
                if k not in demands or (weight,needed)>demands[k][:2]:
                    demands[k]=(weight,needed,part.strip()[:140])
    if not demands:return unknown
    for k in title & profile.keys():
        if k in TASKS and k not in demands and k not in areas(job['jd'],skills):
            demands[k]=(3,3,job.get('title',''))
    tasks=[]
    for k,(weight,target,clause) in demands.items():
        v=profile[k]
        near=[a for a in RELATED.get(k,[]) if profile[a]['current']>=3]
        level=v['current']
        credit=min(1,level/target)
        if near and v['manual'] is None:credit=max(credit,.25)
        tasks.append(dict(area=k,weight=weight,target=target,level=level,credit=credit,near=near,clause=clause))
    tasks.sort(key=lambda t:(-t['weight'],t['credit'],t['area']))
    ratio=sum(t['credit']*t['weight'] for t in tasks)/sum(t['weight'] for t in tasks)
    gaps=[t for t in tasks if t['level']<t['target']]
    ready=[t for t in tasks if t['level']>=t['target']]
    # Only current holds sharing a task gap and another requirement count.
    uncertain={t['area'] for t in gaps if t['area'] in TASKS and profile[t['area']]['manual'] is None}
    matches=[names for key,names in (held or {}).items() if key!=job.get('id') and
             len(names & demands.keys())>=2 and names & uncertain]
    shared=sorted(k for k in uncertain if sum(k in names for names in matches)>=2)
    hint=''
    if shared:
        count=sum(bool(names.intersection(shared)) for names in matches)
        ratio-=min(.05,.01*count)
        hint=f'有 {count} 个暂缓岗位也涉及'+ '、'.join(shared[:3])+'。暂缓原因未知，仅作弱参考。'
    blocker=any(t['weight']==3 and t['level']<2 for t in gaps)
    critical=any(t['weight']>=2 and t['level']<2 for t in gaps)
    label,tone=('较大','low') if ratio>=.75 and not critical and not any(t['target']==4 for t in gaps) else ('较小','high') if ratio<.4 or (blocker and ratio<.6) else ('有条件','mid')
    if all(not t['level'] and not t['near'] and profile[t['area']]['manual'] is None for t in tasks):
        label,tone='待核',''
    reason=('当前能力覆盖 · '+'、'.join(t['area'] for t in ready[:3])+'。' if ready else '暂未确认达到岗位要求的技能。')
    if gaps:reason+='优先核对 · '+'、'.join(t['area'] for t in gaps[:3])+'。'
    return dict(label=label,tone=tone,reason=reason+hint,tasks=tasks,holdHint=hint)
