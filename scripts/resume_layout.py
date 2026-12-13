"""Render confirmed text with local resume styles. Never load the source DOM."""
import html
import re


def templates(db):
    return [dict(id=i,name=name) for i,name in db.execute(
        """SELECT id,name FROM evidence WHERE kind='原始简历' AND length(raw)>0
        AND (lower(filename) LIKE '%.html' OR lower(filename) LIKE '%.htm') ORDER BY id""")]


def stylesheet(db,key):
    row=db.execute("SELECT raw,name FROM evidence WHERE id=? AND kind='原始简历'",(key,)).fetchone()
    if not row or key not in [t['id'] for t in templates(db)]:
        raise ValueError('请重新选择 HTML 模板。')
    text=row[0].decode('utf-8-sig','replace')
    css='\n'.join(re.findall(r'<style\b[^>]*>(.*?)</style\s*>',text,re.S|re.I))
    if not css.strip() or len(css)>80000 or re.search(r'<|@import|url\s*\(|expression\s*\(',css,re.I):
        raise ValueError('请使用带内嵌样式、无外部资源的 HTML 模板。')
    return dict(css=css,name=row[1],id=key)


def native(db,key):
    """Extract distinct visible blocks from a local HTML resume, never its scripts."""
    try:
        from bs4 import BeautifulSoup, Comment
    except ImportError:
        raise ValueError('请先安装 beautifulsoup4 以读取原版 HTML。')
    style=stylesheet(db,key)
    raw=db.execute('SELECT raw FROM evidence WHERE id=?',(key,)).fetchone()[0]
    soup=BeautifulSoup(raw.decode('utf-8-sig','replace'),'html.parser')
    root=soup.body or soup
    for t in root.select('script,style,noscript,template,iframe,object,embed,svg,math,form,head,link,meta,base,[hidden]'):
        t.decompose()
    for node in root.find_all(string=lambda x:isinstance(x,Comment)):
        node.extract()
    allowed=set('main section header footer article div span h1 h2 h3 h4 h5 h6 p ul ol li strong em b i br hr a small table tbody thead tr td th aside sup sub time'.split())
    for t in root.find_all(True):
        if t.name not in allowed:
            t.unwrap()
            continue
        href=t.get('href','')
        t.attrs={k:v for k,v in t.attrs.items() if k in ('class','id','lang','dir','colspan','rowspan')}
        if t.name=='a' and re.match(r'^(?:mailto:|tel:|https://)',href,re.I):
            t['href']=href
    blocks=[]
    eligible=[]
    labels={}
    for t in root.select('header,.header,h1,h2,h3,h4,.section-head,.project-top,.role,.skill-row,.skills>div,.edu-block,.edu,.major,.school,.contact,.links,li,p,td,.result-note,.detail'):
        if t.find_parent(attrs={'data-part':True}):continue
        text=re.sub(r'\s+',' ',t.get_text()).strip()
        if not text:continue
        i=len(blocks)
        blocks.append(text)
        t['data-part']=str(i)
        if t.name in ('li','p') and t.find_parent(['article','section','div']) and not t.find_parent('header'):
            project=t.find_parent('article') or t.find_parent(class_='project')
            if project and not t.select_one('a') and 'role' not in t.get('class',[]):
                eligible.append(i)
                title=project.select_one('h3,.project-top')
                labels[str(i)]=title.get_text(strip=True)[:100] if title else ''
    groups={}
    def ids(tags):
        return [int(t['data-part']) for t in tags if t.has_attr('data-part')]
    projects=root.select('article.project,div.project')
    heads=[]
    for project in projects:
        title=project.select_one('h3[data-part],.project-top[data-part]')
        if title:
            key=int(title['data-part'])
            heads.append(key)
            groups['p'+str(key)]=ids(project.select('li'))
    groups['projects']=heads
    groups['skills']=ids(root.select('.skill-row,.skills>div'))
    for i,section in enumerate(root.select('ul.honors,ol.honors')):
        groups['awards' if i==0 else 'other' if i==1 else 'other'+str(i)]=ids(section.select('li'))
    extra=[i for k,items in groups.items() if k=='skills' or k=='awards' or k.startswith('other') for i in items]
    eligible=sorted(set(eligible+extra))
    # Never expose protected fields to the rewrite request.
    eligible=[i for i in eligible if not re.search(r'@|1[3-9]\d{9}|联系方式|电话|邮箱|学号',blocks[i])]
    groups={k:v for k,v in groups.items() if len(v)>1}
    if not eligible or len(blocks)<2 or sum(map(len,blocks))>16000:
        raise ValueError('请使用包含项目段落或列表的 HTML 简历，正文不超过 16000 字。')
    style.update(body=root.decode_contents(),editable=eligible,labels=labels,groups=groups,
                 categories={str(t['data-part']):t.select_one('.cat').get_text(strip=True) for t in root.select('.skill-row[data-part]') if t.select_one('.cat')})
    return style,blocks


def set_order(style,order):
    if not isinstance(order,dict):
        raise ValueError('模型返回的排序不是分组清单。')
    valid={}
    for name,items in order.items():
        original=style.get('groups',{}).get(name)
        if not original:continue
        if not isinstance(items,list) or not all(str(i).isdigit() for i in items):
            raise ValueError('模型返回了无效顺序。')
        seq=list(map(int,items))
        if sorted(seq)!=sorted(original):
            raise ValueError('模型试图跨组调整或增删项目，已阻止。')
        if seq!=original:valid[name]=seq
    style['order']=valid


def original_document(blocks,style):
    from bs4 import BeautifulSoup
    from difflib import SequenceMatcher
    soup=BeautifulSoup(style['body'],'html.parser')
    tags=soup.select('[data-part]')
    if len(tags)!=len(blocks):
        raise ValueError('请保留原 HTML 的段落数量。')
    for tag,block in zip(tags,blocks):
        if tag.select_one('.cat') and tag.select_one('.items'):
            category=tag.select_one('.cat').get_text(strip=True)
            if not block.startswith(category):raise ValueError('请保留技能分类原名。')
            block=block[len(category):].strip()
            tag=tag.select_one('.items')
        nodes=list(tag.find_all(string=True))
        text=''.join(map(str,nodes))
        if re.sub(r'\s+',' ',text).strip()==block:continue
        offsets=[0]
        for node in nodes:offsets.append(offsets[-1]+len(node))
        # Preserve unchanged emphasis and distribute replacements across original text runs.
        boundaries=[0]*(len(text)+1)
        for op,a,b,c,d in SequenceMatcher(None,text,block,autojunk=False).get_opcodes():
            for j in range(a,b+1):
                boundaries[j]=c+round((j-a)*(d-c)/max(1,b-a))
        boundaries[0],boundaries[-1]=0,len(block)
        for j,node in enumerate(nodes):
            node.replace_with(block[boundaries[offsets[j]]:boundaries[offsets[j+1]]])
    for name,seq in style.get('order',{}).items():
        nodes=[tags[i].find_parent(class_='project') if name=='projects' else tags[i] for i in seq]
        if not all(t is not None and t.parent is nodes[0].parent for t in nodes):
            raise ValueError('请勿跨栏目移动简历内容。')
        placeholders=[]
        for child in list(nodes[0].parent.children):
            if any(child is t for t in nodes):
                slot=soup.new_tag('span')
                child.replace_with(slot)
                placeholders.append(slot)
        for slot,t in zip(placeholders,nodes):
            slot.replace_with(t)
    return ('<!doctype html><html lang="zh-CN"><meta charset="utf-8">'
            '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'">'
            '<style>'+style['css']+'</style><body>'+soup.decode_contents()+'</body></html>')


def document(blocks,style):
    if style.get('body'):
        return original_document(blocks,style)
    esc=html.escape
    lines=blocks[0].splitlines()
    identity=re.split(r'\s*[|｜]\s*',lines[0],maxsplit=1)
    title=esc(identity[0])
    contact=' · '.join(esc(t.strip()) for t in re.split(r'[|｜\n]','\n'.join(lines[1:])) if t.strip())
    body=[f'<div data-part="0"><header class="header"><h1 class="name">{title}</h1><div class="contact">{contact}</div></header>']
    def heading(label):
        return '<h2 class="section-head"><span class="label">'+esc(label)+'</span><span class="line"></span></h2>'
    if len(identity)>1:
        edu=identity[1].split(' · ',1)
        body.append(heading('教育背景')+'<div class="edu edu-block"><strong class="school">'+esc(edu[0])+'</strong><span class="major">'+esc(edu[-1] if len(edu)>1 else '')+'</span></div>')
    body.append('</div>')
    projects=False
    for i,block in enumerate(blocks[1:],1):
        label,*rest=block.splitlines()
        body.append(f'<div data-part="{i}">')
        if label.startswith(('求职方向','求职意向')):
            body.append('<div class="target">'+esc(block)+'</div>')
        elif re.match(r'项目经历|相关项目|项目经验',label) and not rest:
            body.append(heading(label))
            projects=True
        elif projects and rest and not re.match('荣誉|竞赛|教育|专业技能|获奖|技能|证书|其他',label):
            body.append('<article class="project"><h3 class="project-top"><span class="title">'+esc(label)+'</span></h3>')
            if rest[0].startswith('职责：'):
                body.append('<div class="role">'+esc(rest.pop(0)[3:])+'</div>')
            body.append('<ul class="bullets">')
            for line in rest:
                for bullet in re.split(r'(?<=。)(?=.{12,})',line.strip()):
                    if bullet.strip():
                        body.append('<li>'+esc(bullet.lstrip('-• '))+'</li>')
            body.append('</ul></article>')
        else:
            projects=False
            if len(label)<30:
                body.append(heading(label))
            else:
                rest.insert(0,label)
            body.extend('<div class="detail">'+esc(t)+'</div>' for t in rest)
        body.append('</div>')
    override="""
    @page{size:A4;margin:0}
    html,body{display:block!important;background:white!important;margin:0!important;padding:0!important}
    main.page{width:210mm!important;min-height:0!important;height:auto!important;box-shadow:none!important;
      padding:12mm 16mm 10mm!important;margin:0 auto!important;background:white!important;overflow:visible!important}
    .page [data-part]{display:flow-root;overflow-wrap:anywhere;white-space:normal}
    .page .target{font-weight:600;color:var(--accent,#203c55);margin-top:6px;white-space:pre-line}
    .page .section-head{margin:10px 0 5px;display:flex;align-items:center}
    .page .edu-block,.page .contact{display:flex;justify-content:space-between;gap:12px;margin:0}
    .page .contact{justify-content:center;white-space:normal;flex-wrap:wrap}
    .page .header{text-align:center;margin:0 0 6px}
    .page .project{margin:7px 0 0}
    .page .project-top,.page .role{margin:0 0 2px}
    .page .detail{white-space:pre-wrap}
    .page .bullets{margin:2px 0 0}
    """
    return ('<!doctype html><html lang="zh-CN"><meta charset="utf-8">'
            '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'">'
            '<style>'+style['css']+override+'</style><body><main class="page">'+''.join(body)+'</main></body></html>')


def render(blocks,style):
    from playwright.sync_api import sync_playwright
    import pymupdf
    with sync_playwright() as pw:
        for channel in ('msedge','chrome',None):
            try:
                browser=pw.chromium.launch(channel=channel)
                break
            except Exception:
                if not channel:
                    raise ValueError('请安装 Edge 或 Playwright Chromium。')
        page=browser.new_page(viewport={'width':794,'height':1123},java_script_enabled=False,offline=True)
        page.route('**/*',lambda route:route.abort())
        page.emulate_media(media='print')
        page.set_default_timeout(8000)
        source=document(blocks,style)
        page.set_content(source)
        dims=page.evaluate("""()=>[...document.querySelectorAll('[data-part]')].map(e=>{
          const r=e.getBoundingClientRect();return [r.top,r.bottom,e.scrollWidth-e.clientWidth]})""")
        if len(dims)!=len(blocks) or any(b<=a or w>3 for a,b,w in dims):
            raise ValueError('请检查 HTML 模板，存在不可见或过宽段落。')
        scale=min(1,1085/max(r[1] for r in dims))
        if scale<.79:
            raise ValueError('底稿过长，请精简后生成或换用紧凑版式。')
        if style.get('body'):
            scale=1
        elif scale<1:
            page.set_content(source.replace('</style>','main.page{margin-left:'+str((794/scale-794)/2)+'px!important}</style>',1))
        dims=page.evaluate("""()=>[...document.querySelectorAll('[data-part]')].map(e=>{
          const r=e.getBoundingClientRect();return [r.top,r.bottom,e.scrollWidth-e.clientWidth]})""")
        indices=page.evaluate("[...document.querySelectorAll('[data-part]')].map(e=>Number(e.dataset.part))")
        pdf=page.pdf(format='A4',print_background=True,scale=scale)
        browser.close()
    with pymupdf.open(stream=pdf,filetype='pdf') as doc:
        if len(doc)!=1 or not doc[0].get_text().strip():
            raise ValueError('简历未能完整排在一页，请换模板或精简底稿。')
    return pdf,[[indices[i] if style.get('body') else i,0,a*.75*scale,b*.75*scale] for i,(a,b,w) in enumerate(dims)]
