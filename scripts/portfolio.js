const portfolioBox=document.createElement('dialog')
portfolioBox.id='portfolio'
document.body.append(portfolioBox)
const portfolioStyle=document.createElement('style')
portfolioStyle.textContent='#portfolio{border:1px solid #c8d9d2;border-radius:9px;color:#183730;width:min(920px,94vw);max-width:94vw;max-height:90vh;padding:0;line-height:1.65;font-size:15px}#portfolio::backdrop{background:#0c211e55}#portfolio .phd,#portfolio .ptabs,.pbar{display:flex;gap:9px;align-items:center;flex-wrap:wrap}#portfolio .phd{justify-content:space-between;padding:16px 24px 8px}#portfolio h2{font-size:20px;margin:0}#portfolio .ptabs{border-bottom:1px solid #dce7e2;padding:0 20px;position:sticky;top:0;background:white;z-index:3}#portfolio .ptabs button{border:none;background:white;border-radius:0;padding:12px;border-bottom:3px solid transparent}#portfolio .ptabs .pon{border-color:#126550;color:#126550;font-weight:600}#pbody{padding:20px 24px 28px;overflow-wrap:anywhere}#pbody textarea,#pbody input:not([type=checkbox]),#pbody select{display:block;width:100%;box-sizing:border-box;margin:4px 0 12px;border:1px solid #bfcfc9;padding:9px;font:inherit;border-radius:5px}#pbody input[type=checkbox]{display:inline;width:auto}#pbody label{display:block}#portfolio h3,.fitBlock h3{font-size:16px;margin:16px 0 8px;padding:0;border:none}#portfolio small,.fitBlock small{font-size:13px;display:block;color:#5a716a}#portfolio .pentry{padding:12px 0;border-bottom:1px solid #e0e9e4}#portfolio pre,.fitBlock pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;max-height:32vh;overflow:auto}#portfolio .cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:8px 18px}#portfolio button,.fitBlock button{white-space:normal}#portfolio .pentry button{padding:5px 10px}.fitBlock{margin:15px 0;padding:15px 18px;border-left:3px solid #4d8777;background:#f3f8f6;overflow-wrap:anywhere}.fitBlock p,#portfolio p{margin:7px 0}.fitBlock summary{cursor:pointer}.fitBlock .pwarn,#portfolio .pwarn{color:#994514}.fitBlock .pbar{justify-content:space-between}.pmark{color:#16644f;font-weight:600}#pbody .stickySave{position:sticky;bottom:0;background:#fff;padding:10px 0;border-top:1px solid #dae6e1}#pprint{display:none}@media print{body.printPortfolio>*:not(#pprint){display:none!important}body.printPortfolio{display:block!important;overflow:visible!important;height:auto!important}body.printPortfolio #pprint{display:block!important;white-space:pre-wrap;font:11pt/1.55 sans-serif;overflow-wrap:anywhere;color:#111}}'
document.head.append(portfolioStyle)
const portfolioUI=(()=>{
 const esc=safeText
 const el=id=>document.getElementById(id)
 const types=['原始简历','个人描述','项目材料','网站介绍','证书与证明','源代码']
 const tabs=['资料库','技术与岗位评估','求职条件','简历草稿']
 let data,editOpen=false,jobRef=null
 const api=(op,args={})=>localAPI({...args,action:'portfolio',op})
 const fit=id=>D.portfolio?.fits[id]
 const join=a=>a.length?a.map(esc).join('、'):'暂无'
 const button=(text,fn,main=false)=>'<button type="button" '+(main?'class="main" ':'')+'onclick="portfolioUI.'+fn+'">'+esc(text)+'</button>'
 const refButton=r=>button('查看 '+r.name,'read('+Number(r.id)+')')
 const opt=(a,v)=>a.map(t=>'<option '+(t===v?'selected':'')+'>'+esc(t)+'</option>').join('')
 function frame(tab,html){
   portfolioBox.innerHTML='<div class="phd"><h2>个人资料与岗位评估</h2>'+button('关闭','close()')+'</div><div class="ptabs">'+tabs.map((t,i)=>'<button class="'+(i===tab?'pon':'')+'" onclick="portfolioUI.open('+i+')">'+t+'</button>').join('')+'</div><div id="pbody">'+html+'</div>'
   if(!portfolioBox.open)portfolioBox.showModal()
   portfolioBox.scrollTop=0
   editOpen=false
   portfolioBox.oninput=()=>{editOpen=true}
 }
 function leave(){return !editOpen||confirm('尚未保存，放弃当前修改？')}
 function close(){if(leave()){editOpen=false;portfolioBox.close()}}
 portfolioBox.oncancel=e=>{if(!leave())e.preventDefault();else editOpen=false}
 function bind(fn){
   const form=el('pform')
   form.onsubmit=async e=>{
     e.preventDefault()
     const btn=form.querySelector('[type=submit]')
     btn.disabled=true
     try{await fn(Object.fromEntries(new FormData(form)))}catch{alert('保存失败，请检查内容、文件大小和本机服务。已保存的条目会保留。')}finally{btn.disabled=false}
   }
 }
 async function changed(tab=0){editOpen=false;await reload();await open(tab)}
 const submit=t=>'<div class="pbar stickySave"><button class="main" type="submit">'+t+'</button></div>'
 portfolioStyle.textContent+='#portfolio .briefPanel{background:#f1f6f3;padding:14px 18px;border-left:3px solid #176752;margin-bottom:18px}#portfolio .briefPanel h3{margin:0}#portfolio .briefPanel .pbar{justify-content:space-between}#portfolio .briefPanel button{padding:4px 10px;font-size:13px}#portfolio .briefPanel p{display:grid;grid-template-columns:5em 1fr;gap:8px;line-height:1.6}#portfolio .briefPanel p b{font-weight:500;color:#47675b}#portfolio .briefPanel small{margin-top:8px}@media(max-width:540px){#portfolio .briefPanel p{display:block}#portfolio .briefPanel p b{display:block}}'
 let pendingBrief=null
 function briefPanel(preview=null){
   const v=preview||data.brief
   const rows=v?[['建议主投',v.focus],['你的优势',v.strength],['优先补强',v.next]].map(([label,text])=>'<p><b>'+label+'</b><span>'+esc(text)+'</span></p>').join(''):'<p style="display:block">'+(D.portfolio.practice.length?'根据已核对的实践和技能，生成三句求职建议。':'先核对一份包含技术实践的个人描述，即可生成求职建议。')+'</p>'
   const actions=preview?button('保留原样','discardBrief()')+button('采用新评价','acceptBrief()',true):D.portfolio.practice.length?button(v?'重新评价':'生成评价','refreshBrief()'):''
   return '<section class="briefPanel" id="briefPanel"><div class="pbar"><h3>AI 精简评价'+(preview?' · 预览':'')+'</h3><div id="briefActions">'+actions+'</div></div>'+rows+'<small id="briefHint" role="status">'+(v?.stamp?esc(v.stamp.slice(0,10))+'　·　':'')+'刷新仅使用本机模型和技能标签。'+(preview?'采用后才会替换原评价。':'')+'</small></section>'
 }
 function discardBrief(){
   pendingBrief=null
   el('briefPanel').outerHTML=briefPanel()
 }
 async function refreshBrief(){
   const hint=el('briefHint'),btn=el('briefActions').querySelector('button')
   btn.disabled=true;hint.textContent='本机模型正在分析技能，原评价已保留…'
   try{
     const r=await api('generateBrief')
     if(!hint.isConnected||!portfolioBox.open)return
     if(r.problem){hint.textContent=r.problem;return}
     pendingBrief=r
     el('briefPanel').outerHTML=briefPanel(r.preview)
   }catch{hint.textContent='本机生成失败，原评价已保留。'}
   finally{btn.disabled=false}
 }
 async function acceptBrief(){
   if(!pendingBrief)return
   const hint=el('briefHint')
   try{
     const result=await api('saveBrief',pendingBrief)
     if(result.problem){hint.textContent=result.problem;return}
     pendingBrief=null
     data=await api('list')
     if(hint.isConnected)el('briefPanel').outerHTML=briefPanel()
   }catch{hint.textContent='保存失败，请重试。'}
 }
 async function open(tab=0){
   if(!leave())return
   data=await api('list')
   if(tab===1)return evaluation()
   if(tab===2)return settings()
   if(tab===3)return frame(3,'<small>在岗位详情选择「按资料改简历」，每次保存都会新增版本。</small>'+data.drafts.map(d=>'<div class="pentry pbar"><strong>'+esc(d.label)+'</strong><small>'+esc(d.stamp.replace('T',' '))+'</small>'+button('查看与另存','showDraft('+d.id+')')+button('删除','remove('+d.id+',true)')+'</div>').join(''))
   frame(0,briefPanel()+'<div class="pbar">'+button('添加资料','add()',true)+'<small>'+data.items.length+' 份资料 · 已确认 '+D.portfolio.reviewed+' 份 · 仅保存在本机</small></div><p>原件与个人描述分开保存。确认自己做过的部分后，所有岗位会重新评估。</p>'+
    (data.items.map(r=>'<div class="pentry"><div class="pbar"><b>'+esc(r.name)+'</b><span class="'+(r.confirmed?'pmark':'pwarn')+'">'+(r.confirmed?'已确认':'待核对')+'</span>'+(data.settings.base===r.id?' · 默认简历':'')+'</div><small>'+esc(r.kind)+' · '+esc(r.filename||r.url||'文字资料')+' · '+(r.size?r.size+' 字':'需手动补充文字')+'</small><div class="pbar">'+button('查看与核对','read('+r.id+')')+(r.filename?button('下载原件','download('+r.id+')'):'')+button('删除','remove('+r.id+')')+'</div></div>').join('')||'<div class="pentry">先添加一份原始简历，再按项目补充源码、证书或成果说明。没有简历也可以从个人描述开始。</div>'))
 }
 function add(){
   frame(0,'<form id="pform"><div class="cols"><label>资料类型<select name="kind">'+opt(types,types[0])+'</select></label><label>资料名称<input name="name" maxlength="140" placeholder="留空时使用文件名"></label></div><label>源文件，可多选<input type="file" multiple id="pfiles"></label><small>每份最多 12 MB。支持 PDF、DOCX、PPTX、文本、源码及 ZIP 内的文本。前 40 页 PDF 或前 10 万字供核对。图片和其他原件可存档，需另填说明。请先移除项目中的密钥、环境文件和无权保存的材料。</small><label>相关网站<input name="url" type="url" placeholder="https://… 仅记录链接，不读取网页"></label><small>请去掉查询参数、登录信息和片段。网站内容请粘贴在下方。</small><label>原始描述或网站摘录<textarea name="text" rows="7" maxlength="100000" placeholder="项目背景、个人负责的模块、用到的技术、验证方法与真实结果"></textarea></label><small id="pnote"></small>'+submit('保存并核对')+'</form>')
   bind(async v=>{
     let files=[...el('pfiles').files]
     if(!files.length&&!v.text.trim()&&!v.url)return alert('请选择文件或填写描述、链接。')
     if(files.some(f=>f.size>12*1024*1024||!f.size))return alert('请使用非空且不超过 12 MB 的文件。')
     if(v.url&&(!/^https:\/\//i.test(v.url)||/[?#]/.test(v.url)))return alert('请提供无参数的 HTTPS 链接。')
     if(!files.length)files=[null]
     let last,dupes=0
     for(const [i,f] of files.entries()){
       el('pnote').textContent='保存中 '+(i+1)+' / '+files.length
       const file=f?await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;reader.readAsDataURL(f)}):''
       last=await api('add',{...v,name:(v.name.trim()&&files.length>1?v.name.trim()+' · '+f.name:v.name.trim()||f?.name||v.kind),file,filename:f?.name||''})
       if(last.duplicate)dupes++
     }
     if(dupes)alert(dupes+' 份相同原件已存在，已保留原说明。')
     editOpen=false
     if(files.length===1)await read(last.id);else await changed()
   })
 }
 async function read(key){
   if(!leave())return
   const r=await api('read',{key})
   frame(0,'<h3>'+esc(r.name)+'</h3><small>'+esc(r.kind)+' · '+esc(r.filename||'文字资料')+'</small>'+(r.url?'<p>'+esc(r.url)+'</p>':'')+
     '<details '+(!r.confirmed?'open':'')+'><summary>原始文本 · '+r.original.length+' 字</summary><pre>'+esc(r.original||'没有可提取文字，请根据原件补充个人说明。')+'</pre></details>'+
     '<form id="pform"><div class="pbar"><b>用于匹配的个人描述</b>'+(r.original?button('复制原文到编辑框','useOriginal()'):'')+'</div><small>只保留真实经历。每行写清你用什么技术做了什么、如何验证。请勿把源代码、团队介绍或证书上的内容直接当作自己的贡献。</small><textarea name="notes" id="pnotes" rows="10" maxlength="100000">'+esc(r.notes)+'</textarea><label><input name="confirmed" type="checkbox" '+(r.confirmed?'checked':'')+'> 我已核对上述描述，允许用于本机匹配和简历草稿</label>'+submit('保存并重新评估')+'</form>')
   useOriginal=()=>{if(!el('pnotes').value.trim()||confirm('用原文替换编辑框内容？')){el('pnotes').value=r.original;editOpen=true}}
   bind(async v=>{
     if(v.confirmed&&!v.notes.trim())return alert('请先填写你确认过的个人描述。')
     await api('review',{key,notes:v.notes,confirmed:!!v.confirmed});await changed(1)
   })
 }
 let useOriginal
 async function remove(key,draft=false){
   if(!confirm(draft?'永久删除这份本机草稿？':'永久删除本机资料和原件？已另存的简历草稿仍会保留。'))return
   await api(draft?'removeDraft':'delete',{key});await changed(draft?3:0)
 }
 function saveBlob(blob,name){
   const u=URL.createObjectURL(blob),a=document.createElement('a')
   a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),3000)
 }
 async function download(key){
   const f=await api('file',{key})
   saveBlob(new Blob([Uint8Array.from(atob(f.content),c=>c.charCodeAt(0))],{type:'application/octet-stream'}),f.filename)
 }
 portfolioStyle.textContent+='.jobMeta{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:7px 0 6px;font-size:13px;line-height:1.45}.jobMeta .firm,.jobMeta .wage,.fitTag{display:inline-flex;align-items:center;box-sizing:border-box;border-radius:5px;border:1px solid;padding:3px 8px;white-space:nowrap;line-height:1.4;font-size:13px;font-weight:500}.jobMeta .firm{display:block;overflow:hidden;text-overflow:ellipsis;max-width:min(100%,18em);border-color:#c6d4d0;color:#304640;background:#ffffffb0}.jobMeta .wage{margin-left:auto;font-weight:600;background:#eff9f4;border-color:#adcfc0;color:#09624d;font-variant-numeric:tabular-nums}.jobMeta .wage.unknown{color:#60716b;border-color:#d5dfdb;background:transparent}.fitTag{gap:6px;font-variant-numeric:tabular-nums}.fitTag:before{content:"";width:6px;height:6px;border-radius:50%;background:currentColor}.jobDesc{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;white-space:normal;line-height:1.65;color:#41554f;font-size:13px;margin:6px 0}.jobDesc em{font-style:normal;font-weight:600;color:#16624f;margin-right:7px}#portfolio .adviceGrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(168px,1fr));gap:10px;margin:12px 0}#portfolio .adviceGrid section{border:1px solid #d5e4dd;padding:11px;background:#f5faf7;border-radius:6px}#portfolio .adviceGrid strong{display:block;font-size:17px;font-weight:600;margin:3px 0}#portfolio .adviceGrid button{padding:2px 9px;margin-top:6px;font-size:13px}#portfolio .adviceGrid small{line-height:1.5}#portfolio .formLead{border-top:1px solid #d7e4de;padding-top:14px;margin-top:16px}@media(max-width:540px){#portfolio .adviceGrid{grid-template-columns:1fr 1fr}#portfolio .adviceGrid strong{font-size:15px}.jobMeta .firm{max-width:55%}.jobMeta .wage,.jobMeta .firm,.fitTag{font-size:12px;padding:3px 6px}}'
 function tag(id){
   const f=fit(id)
   if(!f)return ''
   const ratio=f.label==='条件冲突'?0:f.count&&D.portfolio.reviewed?f.hit.length/f.count:null
   const color=ratio===null?[92,105,111]:[31+Math.round(147*ratio),93-Math.round(43*ratio),175-Math.round(121*ratio)]
   const rgb=color.join(',')
   return '<span class="fitTag" title="低匹配为蓝，高匹配为红。条件冲突按低匹配显示，灰色表示待评估" style="color:rgb('+rgb+');border-color:rgba('+rgb+',.32);background:rgba('+rgb+',.08)">'+badge(id)+'</span>'
 }
 function meta(x){
   const n=x.pay_min||x.pay
   const price=n?n+(x.pay_max&&x.pay_max!==n?'–'+x.pay_max:'')+' 元/天':'日薪待核'
   return '<div class="jobMeta"><span class="firm" title="'+esc(x.company)+'">'+esc(x.company)+'</span>'+tag(x.id)+'<span class="wage '+(n?'':'unknown')+'">'+esc(price)+'</span></div>'
 }
 function brief(x){
   const jd=fit(x.id)?.brief
   return '<div class="jobDesc"><em>'+esc(jd?.topic||'JD')+'</em>'+esc(jd?.work||x.summary)+'</div>'
 }
 function suggestions(){
   const p=D.portfolio,s=p.suggestions,sal=p.salary
   if(!s)return ''
   const card=(key,label,value,unit,note)=>'<section><small>'+label+'</small><strong>'+(value?esc(value)+unit:'样本不足')+'</strong><small>'+esc(note)+'</small>'+(value?button('填入','applyTip(&quot;'+key+'&quot;)'):'')+'</section>'
   const schedule=(key,label,unit)=>{
     const a=s[key]
     return card(key,label,a.value,unit,a.value?'满足 '+a.covered+'/'+a.n+' 个岗位'+(a.value>1?'，减至 '+(a.value-1)+unit+' 可满足 '+a.fewer+' 个':''):'仅 '+a.n+' 个岗位披露')
   }
   return '<div class="pbar"><b>建议条件</b><small>按当前 '+sal.total+' 个优先岗位估算</small></div><div class="adviceGrid">'+
    card('start','建议到岗日',s.start,'','预留一周后，选最近的周一')+
    schedule('days','每周出勤',' 天')+schedule('months','连续实习',' 个月')+
    card('pay','期望日薪参考',sal.p50?Math.round(sal.p50):null,' 元/天',sal.p50?sal.n+' 个岗位的日薪下限中位数':'仅 '+sal.n+' 个岗位披露')+
    '</div><small>出勤和时长采用已披露要求的中位数，遇到两个中间值取较高者。建议供排期参考，按实际可承诺的时间填写。单项填入后，保存才会生效。</small>'
 }
 function applyTip(key){
   const s=D.portfolio.suggestions
   const v=key==='start'?s.start:key==='pay'?Math.round(D.portfolio.salary.p50):s[key].value
   const field=el('pform').elements.namedItem(key)
   if(field&&v){field.value=v;field.focus();editOpen=true}
 }
 function settings(){
   const cfg=data.settings
   frame(2,'<form id="pform">'+suggestions()+'<div class="pbar formLead"><b>我的条件</b><small>仅保存在本机，留空表示待核实</small></div><div class="cols"><label>在读学历<select name="degree"><option value="">待补充</option>'+opt(['专科','本科','硕士','博士'],cfg.degree)+'</select></label>'+
    [['year','毕业年份',2100],['days','每周最多出勤天数',7],['months','可实习月数',36],['pay','最低期望日薪（元）',10000]].map(([k,t,m])=>'<label>'+t+'<input type="number" min="'+(k==='year'?1900:1)+'" max="'+m+'" name="'+k+'" value="'+esc(cfg[k])+'"></label>').join('')+
    '<label>期望到岗日期<input type="date" name="start" value="'+esc(cfg.start)+'"></label></div><label>默认原始简历<select name="base"><option value="">每次选择</option>'+baseOptions(cfg.base)+'</select></label>'+submit('保存并重新评估')+'</form>')
   bind(async v=>{await api('settings',v);await changed(1)})
 }
 function baseOptions(key){
   return data.items.filter(r=>r.confirmed&&r.kind==='原始简历').map(r=>'<option value="'+r.id+'" '+(r.id===key?'selected':'')+'>'+esc(r.name)+'</option>').join('')
 }
 function pay(s){
   return s.total+' 个优先岗位 · '+s.n+' 个披露日薪 · '+(s.p50?'日薪起点中位数 '+s.p50+' 元'+(s.band?' · 中间一半约 '+s.band[0]+'–'+s.band[1]+' 元':''):'样本不足 3 个，暂不估价')
 }
 function evaluation(){
   const p=D.portfolio
   frame(1,briefPanel()+'<div class="pbar">'+button('补充资料','add()')+button('调整求职条件','open(2)')+'</div>'+
    '<h3>技术实践</h3><small>按已确认描述中的技术词和实践动作归类，来源份数不代表熟练度。未经确认的原文不计入。</small>'+
    (p.practice.map(x=>'<div class="pentry"><div class="pbar"><b>'+esc(x.skill)+'</b><small>'+x.n+' 份资料中有实践描述 · '+(x.measured?'含验证线索':'建议补充验证结果')+'</small>'+refButton(x.source)+'</div>'+esc(x.source.line)+'</div>').join('')||'<p>还没有实践描述。请在资料中补上个人任务、技术和结果。</p>')+
    '<p>仅提到，缺少实践说明 · '+join(p.mentions)+'</p><h3>岗位方向与日薪</h3><p>'+pay(p.salary)+'</p><small>只统计当前候选库里有实践证据覆盖至少六成主要技术词、未发现明确冲突的岗位。按日薪下限统计，仅供比较，不推算录用概率或个人报价。</small>'+
    p.routes.filter(r=>r.salary.total||r.hit.some(k=>!['Python','SQL','Git','Linux','C++','C语言','Excel'].includes(k))).map(r=>'<div class="pentry"><b>'+esc(r.name)+'</b> · '+(r.hit.length?'有实践依据':'待补实践')+'<p>已体现 '+join(r.hit)+'　可补充 '+join(r.gaps)+'</p><small>'+pay(r.salary)+'</small><div class="pbar">'+r.examples.map(x=>button(x.label,'jump('+JSON.stringify(x.id).replaceAll('"','&quot;')+')')).join('')+'</div></div>').join(''))
 }
 function jump(id){
   close()
   if(Array.isArray(D.jobs)){
     selected=id;only=false;hiddenOnly=false
     for(const k of ['query','stage','pay','days'])el(k).value=''
     draw();el('detail').scrollTop=0
   }else go(0,id)
 }
 function badge(id){
   const f=fit(id)
   return f?esc(f.label)+(D.portfolio.reviewed&&f.count?' · '+f.hit.length+'/'+f.count:''):''
 }
 function advice(f){
   const a=[]
   if(!D.portfolio.reviewed)return ['先添加原始简历或项目资料，确认个人贡献后再查看逐岗建议。']
   if(f.issues.length)a.push('先确认限制能否放宽，简历如实写明可到岗条件。')
   if(f.refs.length)a.push('把「'+f.refs[0].name+'」中涉及 '+f.refs[0].keys.join('、')+' 的工作放在相关经历前部，补上验证方法和可公开的结果。')
   if(f.thin.length)a.push('为 '+f.thin.slice(0,4).join('、')+' 各补一个实际任务，说明你负责的模块、工具和结果。')
   if(f.gap.length)a.push('核实是否做过 '+f.gap.slice(0,4).join('、')+' 相关工作。有实践再补项目或证明，没有则保留为学习项。')
   if(!f.count)a.push('缺少可识别的技术词，请核对完整 JD、岗位职责和作品要求。')
   if(f.choices.length)a.push('原文可能允许选项替代，核对 '+f.choices.join('；')+'，仅展示其中有证据的技术。')
   return a
 }
 function block(id){
   const f=fit(id)
   if(!f)return ''
   return '<div class="fitBlock"><div class="pbar"><b>个人匹配　'+tag(id)+'</b>'+button('我的资料','open()')+'</div>'+
    (!D.portfolio.reviewed?'<p>请先核对一份资料。未提供的技能不作为能力不足处理。</p>':'<p>有实践依据 · '+join(f.hit)+'</p><p>只提到过 · '+join(f.thin)+'</p><p>尚无材料 · '+join(f.gap)+'</p>')+
    (f.bonus.length?'<small>加分线索 · '+join(f.bonus)+'</small>':'')+
    f.issues.map(t=>'<p class="pwarn">'+esc(t)+'</p>').join('')+
    '<h3>简历怎么改</h3>'+advice(f).map(t=>'<p>'+esc(t)+'</p>').join('')+
    (f.verify.length?'<p>还需核实 · '+join(f.verify)+'</p>':'')+
    (f.clauses.length?'<details><summary>查看对应的 JD 片段</summary>'+f.clauses.map(c=>'<p>'+esc(c)+'</p>').join('')+'</details>':'')+
    (f.refs.length?'<details><summary>查看匹配原句与来源（'+f.refs.length+'）</summary>'+f.refs.map(r=>'<p>'+refButton(r)+' '+esc(r.line)+'</p>').join('')+'</details>':'')+
    '<small>比例表示有实践证据的技术词数 / 识别到的主要技术词数。请人工核对必选和加分要求。</small><div class="pbar">'+button('按资料改简历','compose()',true)+button('技术与日薪','open(1)')+'</div></div>'
 }
 function currentJob(){
   return Array.isArray(D.jobs)?D.jobs.find(x=>x.id===selected):{...D.jobs[selected],id:selected}
 }
 async function compose(){
   jobRef=currentJob()
   const f=fit(jobRef.id)
   data=await api('list')
   if(!D.portfolio.reviewed)return open()
   const selectedBase=data.items.some(r=>r.confirmed&&r.kind==='原始简历'&&r.id===data.settings.base)?data.settings.base:null
   frame(3,'<h3>'+esc(jobRef.company+' · '+jobRef.title)+'</h3><label>简历底稿<select id="pbase"><option value="">空白草稿</option>'+baseOptions(selectedBase)+'</select></label><small>使用已确认描述作为底稿。勾选与岗位相关的原句，再调整位置与措辞。请检查重复、保密内容及排版。</small>'+
    f.refs.map((r,i)=>'<label class="pentry"><input type="checkbox" name="pick" value="'+i+'"> '+esc(r.line)+'<small>'+esc(r.name)+' · '+join(r.keys)+'</small></label>').join('')+
    (!f.refs.length?'<p>没有匹配原句，可使用底稿手动修改，或先补充项目证据。</p>':'')+
    '<h3>修改要点</h3>'+advice(f).map(t=>'<p>'+esc(t)+'</p>').join('')+button('进入编辑','build()',true))
 }
 async function build(){
   const base=Number(el('pbase').value)
   const doc=base?await api('read',{key:base}):null
   if(doc&&!doc.confirmed)return alert('底稿尚未确认。')
   const chosen=[...portfolioBox.querySelectorAll('[name=pick]:checked')].map(input=>fit(jobRef.id).refs[Number(input.value)])
   let body=doc?.notes||''
   const add=[...new Set(chosen.map(r=>r.line).filter(s=>!body.includes(s)))]
   if(add.length)body+='\n\n相关项目经历\n'+add.map(s=>'• '+s).join('\n')
   editor({job:jobRef.id,label:jobRef.company+' · '+jobRef.title,body:body.trim(),refs:[doc,...chosen].filter(Boolean).map(r=>'#'+r.id+' '+r.name).join('、')})
 }
 let draftInfo
 async function showDraft(key){editor(await api('getDraft',{key}))}
 function editor(d){
   draftInfo=d
   frame(3,'<h3>'+esc(d.label)+'</h3><small>原始资料 · '+esc(d.refs||'手动编辑')+'</small><form id="pform"><textarea id="ptext" name="body" rows="16" required maxlength="180000">'+esc(d.body)+'</textarea><div class="pbar">'+button('下载文本','exportText()')+button('打印 / PDF','print()')+'</div>'+submit('另存新的简历版本')+'</form>')
   bind(async v=>{await api('draft',{job:d.job,label:d.label,refs:d.refs,body:v.body});await changed(3)})
 }
 function exportText(){saveBlob(new Blob([el('ptext').value],{type:'text/plain;charset=utf-8'}),draftInfo.label+'.txt')}
 function print(){
   const out=document.createElement('div')
   out.id='pprint';out.textContent=el('ptext').value
   document.body.append(out);portfolioBox.close();document.body.classList.add('printPortfolio')
   window.addEventListener('afterprint',()=>{document.body.classList.remove('printPortfolio');out.remove();portfolioBox.showModal()},{once:true})
   window.print()
 }
 return {meta,brief,applyTip,open,close,refreshBrief,acceptBrief,discardBrief,jump,add,read,useOriginal:()=>useOriginal(),remove,download,block,badge,compose,build,showDraft,exportText,print}
})()
