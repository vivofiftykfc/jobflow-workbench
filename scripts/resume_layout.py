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


def document(blocks,style):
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
        page.set_content(document(blocks,style))
        dims=page.evaluate("""()=>[...document.querySelectorAll('[data-part]')].map(e=>{
          const r=e.getBoundingClientRect();return [r.top,r.bottom,e.scrollWidth-e.clientWidth]})""")
        if len(dims)!=len(blocks) or any(b<=a or w>3 for a,b,w in dims):
            raise ValueError('请检查 HTML 模板，存在不可见或过宽段落。')
        scale=min(1,1085/dims[-1][1])
        if scale<.79:
            raise ValueError('底稿过长，请精简后生成或换用紧凑版式。')
        if scale<1:
            page.add_style_tag(content='main.page{margin-left:'+str((794/scale-794)/2)+'px!important}')
        pdf=page.pdf(format='A4',print_background=True,scale=scale)
        browser.close()
    with pymupdf.open(stream=pdf,filetype='pdf') as doc:
        if len(doc)!=1 or not doc[0].get_text().strip():
            raise ValueError('简历未能完整排在一页，请换模板或精简底稿。')
    return pdf,[[i,0,a*.75*scale,b*.75*scale] for i,(a,b,w) in enumerate(dims)]
