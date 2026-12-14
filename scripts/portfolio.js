function attachJobLinks(form){
 const field=form.elements.namedItem('url'),label=field.closest('label')
 field.placeholder='https://…  粘贴公开职位详情页'
 field.maxLength=4096
 const box=document.createElement('div')
 box.innerHTML='<div class="pbar"><button type="button" id="linkRead" class="main">读取网址</button><button type="button" id="linkSave">只存链接</button><details style="width:100%"><summary style="cursor:pointer" id="linkTotal">待整理</summary><div id="linkItems" style="max-height:145px;overflow:auto"></div></details></div><small role="status" id="linkHint" style="display:block;line-height:1.6;margin:7px 0 14px;color:#49635c">读取公开页面，不使用登录信息。也可以先把网址存到本机。</small>'
 form.prepend(label,box)
 const el=id=>box.querySelector('#link'+id),hint=msg=>el('Hint').textContent=msg
 const call=(op,url)=>localAPI({action:'portfolio',op:'link'+op,url})
 const fields=['company','title','jd'].map(k=>form.elements.namedItem(k))
 let seq=0
 function show(urls){
  el('Total').textContent='待整理 · '+urls.length
  el('Items').replaceChildren()
  for(const url of urls){
   const row=document.createElement('div'),pick=document.createElement('button'),remove=document.createElement('button')
   row.className='pbar'
   pick.type=remove.type='button'
   pick.style.cssText='flex:1;min-width:0;text-align:left;text-overflow:ellipsis;overflow:hidden;white-space:nowrap'
   pick.textContent=pick.title=url
   remove.textContent='移除'
   pick.onclick=()=>{
    if(fields.some(f=>f.value)&&!confirm('切换网址会清空当前表单内容，继续吗？'))return
    fields.forEach(f=>f.value='')
    field.value=url;box.querySelector('details').open=false;el('Read').click()
   }
   remove.onclick=()=>run('Delete',url)
   row.append(pick,remove);el('Items').append(row)
  }
 }
 async function run(op,url){
  const token=++seq
  const original=fields.map(f=>f.value)
  try{
   if(op==='Preview')hint('正在读取公开页面…')
   const r=await call(op,url)
   if(token!==seq||!form.isConnected)return
   if(r.problem)return hint(r.problem)
   if(r.links){show(r.links);if(op!=='List')hint(op==='Save'?'已保存在本机待整理列表，相同链接只保留一次。':'已从待整理列表移除。');return}
   if(field.value.trim()!==url||fields.some((f,i)=>f.value!==original[i]))return hint('输入已变化，未覆盖表单。')
   if(fields.some(f=>f.value)&&!confirm('使用识别结果替换当前公司、岗位和正文？'))return hint('已保留原内容。')
   fields.forEach(f=>{f.value=r.preview[f.name]||''})
   hint('已读取，请核对公司、岗位和 JD，补齐后点底部保存。')
  }catch{hint('读取失败，请手动填写或先保存链接。')}
 }
 for(const [id,op] of [['Read','Preview'],['Save','Save']])el(id).onclick=()=>{
  if(field.reportValidity())run(op,field.value.trim())
 }
 field.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();el('Read').click()}}
 run('List','')
 field.focus()
}

const portfolioBox=document.createElement('dialog')
portfolioBox.id='portfolio'
document.body.append(portfolioBox)
const portfolioStyle=document.createElement('style')
portfolioStyle.textContent='#portfolio{border:1px solid #c8d9d2;border-radius:9px;color:#183730;width:min(920px,94vw);max-width:94vw;max-height:90vh;padding:0;line-height:1.65;font-size:15px}#portfolio::backdrop{background:#0c211e55}#portfolio .phd,#portfolio .ptabs,.pbar{display:flex;gap:9px;align-items:center;flex-wrap:wrap}#portfolio .phd{justify-content:space-between;padding:16px 24px 8px}#portfolio h2{font-size:20px;margin:0}#portfolio .ptabs{border-bottom:1px solid #dce7e2;padding:0 20px;position:sticky;top:0;background:white;z-index:3}#portfolio .ptabs button{border:none;background:white;border-radius:0;padding:12px;border-bottom:3px solid transparent}#portfolio .ptabs .pon{border-color:#126550;color:#126550;font-weight:600}#pbody{padding:20px 24px 28px;overflow-wrap:anywhere}#pbody textarea,#pbody input:not([type=checkbox]),#pbody select{display:block;width:100%;box-sizing:border-box;margin:4px 0 12px;border:1px solid #bfcfc9;padding:9px;font:inherit;border-radius:5px}#pbody input[type=checkbox]{display:inline;width:auto}#pbody label{display:block}#portfolio h3,.fitBlock h3{font-size:16px;margin:16px 0 8px;padding:0;border:none}#portfolio small,.fitBlock small{font-size:13px;display:block;color:#5a716a}#portfolio .pentry{padding:12px 0;border-bottom:1px solid #e0e9e4}#portfolio pre,.fitBlock pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;max-height:32vh;overflow:auto}#portfolio .cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:8px 18px}#portfolio button,.fitBlock button{white-space:normal}#portfolio .pentry button{padding:5px 10px}.fitBlock{margin:15px 0;padding:15px 18px;border-left:3px solid #4d8777;background:#f3f8f6;overflow-wrap:anywhere}.fitBlock p,#portfolio p{margin:7px 0}.fitBlock summary{cursor:pointer}.fitBlock .pwarn,#portfolio .pwarn{color:#994514}.fitBlock .pbar{justify-content:space-between}.pmark{color:#16644f;font-weight:600}#pbody .stickySave{position:sticky;bottom:0;background:#fff;padding:10px 0;border-top:1px solid #dae6e1}#pprint{display:none}@media print{body.printPortfolio>*:not(#pprint){display:none!important}body.printPortfolio{display:block!important;overflow:visible!important;height:auto!important}body.printPortfolio #pprint{display:block!important;white-space:pre-wrap;font:11pt/1.55 sans-serif;overflow-wrap:anywhere;color:#111}}'
document.head.append(portfolioStyle)
function abilityData(a){
 const risk=({low:'低',mid:'中',high:'高'})[a?.tone]||'待核'
 return {risk,label:a?.label||'待核',tone:a?.tone||'',reason:a?.reason||'缺少判断依据。',tasks:a?.tasks||[]}
}
function abilityPanel(raw){
 const a=abilityData(raw),e=safeText
 const levels=D.portfolio.levels||[]
 const lines=a.tasks.map(t=>{
  const item=D.portfolio.knowledge?.[t.area]
  const proof=item?.source
  const related=t.level<t.target&&t.near.length?'可迁移经验 · '+t.near.join('、'):''
  return '<div class="skillLine"><strong>'+e(t.area)+'</strong>　'+e(item?.manual===0?'尚未掌握':levels[t.level])+' → 岗位需要'+e(levels[t.target])+
   (t.level>=t.target?'　✓':'')+'<small>岗位依据 · '+e(t.clause)+'</small>'+
   '<button type="button" class="editAbility" onclick="portfolioUI.baseline(\''+e(encodeURIComponent(t.area))+'\')">修正</button>'+
   (item?.manual!=null?'<small>自评优先 · '+e(item.date)+'</small>':'')+
   (proof?'<small>'+e(proof.name)+' · '+e(proof.line)+'</small>':'')+
   (related?'<small>'+e(related)+'</small>':'')+'</div>'
 }).join('')
 return '<details class="abilityPanel"><summary><span class="skillFlag '+a.tone+'">胜任风险 · '+a.risk+'</span>　胜任可能性 · '+a.label+'</summary><p>'+e(a.reason)+'</p>'+lines+
 '<small>风险越高，预计独立上手越难。根据项目、当前自评和 JD 推断，不含学历、薪资或录用概率。没有记录的能力仍需核实。</small></details>'
}
portfolioStyle.textContent+='.skillFlag{display:inline-block;font-size:13px;padding:3px 7px;border:1px solid #c9d6d2;border-radius:5px;color:#53645e}.skillFlag.low{background:#eef5ff;color:#214e9a}.skillFlag.mid{background:#fff8e5;color:#78510d}.skillFlag.high{background:#fff0eb;color:#963727}.abilityPanel{margin:9px 0;font-size:14px;line-height:1.65}.abilityPanel summary{cursor:pointer}.abilityPanel small{display:block;color:#546b64}.skillLine{border-top:1px solid #dfebe6;padding:8px 0;overflow-wrap:anywhere}.knowledgeRow{padding:9px 0;border-bottom:1px solid #dfebe6}.knowledgeRow select{max-width:210px}.knowledgeRow b{min-width:115px}'
function workModeTag(x){
 const mode=x.workMode||D.portfolio?.fits?.[x.id]?.workMode
 const label=mode==='线上'?'线上':mode==='线下'?'线下':'办公方式待核'
 const hint=label==='线上'?'支持远程实习，可能仍需部分到岗':label==='线下'?'岗位要求现场出勤或明确不支持远程':'暂无明确办公方式，请向招聘方确认'
 return '<span class="workMode" data-mode="'+label+'" title="'+hint+'">'+label+'</span>'
}
const jobRank=(()=>{
 const esc=safeText,heads=['全部方向','全部筛选','全部企业']
 const choices=heads.map(()=>new Set()),items=new Map()
 let state,scope,menu
 const css=document.createElement('style')
 css.textContent=`
 .workMode{display:inline-block;vertical-align:middle;white-space:nowrap;font-size:12px;font-weight:500;line-height:1.65;border-radius:5px;padding:2px 8px;border:1px dashed #c8d4cf;color:#5b6e67;background:#f8faf9}
 .workMode[data-mode="线上"]{color:#08634f;background:#eff9f4;border:1px solid #acd6c2}
 .workMode[data-mode="线下"]{color:#285574;background:#f3f8fc;border:1px solid #c2d9e7}
 .jobDesc em.topic{display:inline-block;padding:1px 7px;border-radius:4px;border:1px solid #bfd6db;background:#eff7fa;color:#235967;font-size:12px;font-weight:500;line-height:1.6;font-style:normal;margin-right:7px}
 .jobMeta .ratingPair{display:inline-flex;margin-left:auto;align-items:center;gap:6px;white-space:nowrap}
 .ratingPair .rating,.rankTitle strong{color:#88540c;background:#fff6e4;border:1px solid #eed6a6;padding:3px 7px;border-radius:5px;font-weight:600}
 .rankBox{margin:18px 0;padding:16px;border:1px solid #d8e3de;border-radius:7px;font-size:14px;line-height:1.65}
 .rankTitle{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:8px}
 .rankTitle b{font-size:16px}.rankBox summary{cursor:pointer;color:#126550}
 .rankRow{display:grid;grid-template-columns:7em 4em 1fr;gap:8px;padding:6px 0;border-top:1px solid #edf1ef}
 .rankBox small{display:block;color:#536961;margin:6px 0}.rankBox select{width:auto;margin:4px}
 .facetButton{display:inline-flex;align-items:center;gap:6px;white-space:nowrap;max-width:175px;flex-shrink:0}
 .facetButton span{overflow:hidden;text-overflow:ellipsis}.facetButton.active{background:#e2f1eb;color:#075b47}
 #facetMenu{width:min(340px,92vw);padding:16px;color:#203d35;border:1px solid #bfd0c9;border-radius:8px}
 #facetMenu::backdrop{background:#20332f22}#facetMenu input[type=search]{width:100%;margin:10px 0;padding:9px}
 #facetMenu .facetList{max-height:48vh;overflow:auto;margin-bottom:12px}
 #facetMenu label{display:flex;gap:9px;align-items:center;margin:0;padding:7px;font-size:14px;cursor:pointer}
 #facetMenu label:hover{background:#eef5f1}#facetMenu input[type=checkbox]{width:16px;height:16px;flex:none;margin:0;accent-color:#06634f}
 #facetMenu label small{margin-left:auto}#facetMenu .pbar{display:flex;justify-content:space-between;gap:5px}
 @media(max-width:520px){.rankRow{grid-template-columns:6.5em 3em 1fr;gap:4px;font-size:13px}}
 `
 document.head.append(css)
 const topic=x=>D.portfolio.fits[x.id]?.brief?.topic||'方向待核实'
 const pay=x=>Number(x.pay_min||x.pay||0)
 function build(rows){
  const wages=rows.filter(x=>!x.hidden).map(pay).filter(n=>n>0).sort((a,b)=>a-b)
  const employers=new Map(),market=new Map()
  for(const c of Object.values(D.employers||{}))for(const id of c.ids||[])employers.set(id,c)
  const industry=x=>employers.get(x.id)?.sector||topic(x)
  for(const x of rows){
   if(x.hidden)continue
   const key=industry(x)
   if(!market.has(key))market.set(key,new Set())
   market.get(key).add(x.company)
  }
  const feeds=new Set((D.feeds||[]).map(f=>f.name))
  const areas=(localStorage.getItem('scanArea')||'').split(/[、 ]/).filter(Boolean)
  for(const x of rows){
   const f=D.portfolio.fits[x.id]||{},t=topic(x),c=employers.get(x.id)||{},n=pay(x)
   const jd=x.titleOnly?'':x.jd||'',days=x.days||x.days_header
   const mismatch=x.days&&x.days_header&&x.days!==x.days_header
   const factors=[],tags=new Set([f.workMode||'办公方式待核',f.label,n?'已披露日薪':'日薪待核',days?'每周 '+days+' 天':'出勤待核'])
   const firms=[x.company||'企业待核']
   const readiness=abilityData(f.readiness)
   tags.add('胜任风险 · '+readiness.risk)
   if(f.monthly)tags.add('已披露月薪')
   const delay=D.preferences?.predictions?.[x.id]?.rate
   if(delay!=null)tags.add('暂缓倾向 · '+(delay>=50?'较高':delay>=25?'中等':'较低'))
   if(c.world)firms.push('世界500强')
   if(c.china)firms.push('中国500强')
   if(c.local)firms.push('北京其他企业')
   if(feeds.has(x.source))firms.push('官网直连')
   if(areas.some(a=>(jd+' '+x.city).includes(a)))tags.add('优先片区')
   tags.add(f.condition)
   if(!f.issues?.length&&days&&n&&!mismatch&&!f.verify?.some(v=>/日薪|出勤/.test(v)))tags.add('日薪与出勤符合')
   if(mismatch)tags.add('排班冲突')
   if(D.risks?.[x.id])tags.add('排除风险 · '+(D.risks[x.id].protected?'保留':D.risks[x.id].level))
   if(x.area)tags.add('地区 · '+x.area)
   if(x.degree)tags.add('学历 · '+x.degree)
   for(const k of f.skills||[])tags.add('技能 · '+k)
   const add=(name,max,value,why)=>factors.push({name,max,value,why})
   const tasks=readiness.tasks
   const aligned=tasks.filter(t=>t.level>=t.target&&t.weight>=2)
   const projectSkills=aligned.filter(t=>D.portfolio.knowledge?.[t.area]?.estimated>=3)
   const depth=tasks.length?tasks.reduce((s,t)=>s+t.credit*t.weight,0)/tasks.reduce((s,t)=>s+t.weight,0):0
   if(projectSkills.length)tags.add('已有同类项目')
   for(const t of projectSkills)tags.add('项目经验 · '+t.area)
   const points=tasks.length&&readiness.label!=='待核'?Math.round(24*depth+(projectSkills.length?6:0)):null
   add('个人匹配',30,points,points==null?'缺少可核对的任务或项目':(projectSkills.length?'同类项目 · '+projectSkills.map(t=>t.area).join('、')+'。':'')+readiness.reason)
   const pct=n&&wages.length>=3?Math.round(100*(wages.filter(v=>v<n).length+0.5*wages.filter(v=>v===n).length)/wages.length):null
   add('薪资',20,pct===null?null:Math.round(pct/5),!n?(f.monthly?'已披露月薪 '+f.monthly+'，不参与日薪比较':'未公开日薪'):n+' 元/天起，'+(pct===null?'可比样本不足':'在 '+wages.length+' 条已知日薪中约为第 '+pct+' 百分位'))
   const signals=rx=>[...new Set(jd.match(rx)||[])].slice(0,4)
   const benefits=signals(/餐补|饭补|免费午餐|交通补|班车|住宿补|提供住宿|房补|实习保险|健身房/g)
   const risk=signals(/频繁出差|倒班|轮班|夜班|高强度|大小周|抗压能力强|接受加班/g)
   const growth=signals(/导师|带教|一对一|技术培训|独立负责|独立完成|从0到1|全流程|上线|量产|落地|架构设计|代码评审|开源贡献|性能优化|转正机会|可转正/g)
   for(const a of benefits.concat(growth,risk))tags.add(a)
   add('福利待遇',5,benefits.length?Math.min(5,benefits.length*2+1):null,benefits.join('、')||'待核实补贴和福利')
   add('出勤与负担',15,risk.length||mismatch?2:days?Math.max(0,15-3*Math.max(0,days-3)):null,
    [mismatch?'出勤信息冲突':days?'每周 '+days+' 天':'出勤待核',...risk,'实际工时待核实'].join(' · '))
   add('岗位发展',15,growth.length?Math.min(15,5+growth.length*3):null,growth.join('、')||'待核实带教、交付责任和转正机会')
   const sector=industry(x),count=market.get(sector)?.size||0
   if(c.sector)tags.add('行业 · '+sector)
   const outlook=Number(localStorage.getItem('industryRating:'+sector))
   add('行业发展',5,outlook||null,sector+' · 本库覆盖 '+count+' 家企业。'+(outlook?'本机前景评价 '+outlook+' / 5':'行业增速待核实，未用岗位数量推算'))
   const opinion=Number(localStorage.getItem('firmRating:'+x.company))
   add('公司评价',10,opinion>=1&&opinion<=5?opinion*2:null,opinion?'本机记录的公司评价 '+opinion+' / 5':'待核实团队口碑，不按公司规模推测')
   const known=factors.filter(a=>a.value!=null).reduce((s,a)=>s+a.max,0)
   const raw=Math.round(factors.reduce((s,a)=>s+(a.value??a.max/2),0))
   const cap=f.issues?.length?39:mismatch?59:known<45?59:100
   const score=Math.min(raw,cap),stars=Math.min(5,1+Math.floor(score/20))
   tags.add(stars+' 星')
   items.set(x.id,{readiness,sector,score,stars,known,factors,cap,raw,issues:f.issues||[],sets:[[t],[...tags].filter(Boolean),[...new Set(firms)]]})
  }
 }
 function matches(x,except=-1){
  return choices.every((set,i)=>except===i||!set.size||items.get(x.id)?.sets[i].some(v=>set.has(v)))
 }
 function labels(){
  heads.forEach((h,i)=>{
   const b=document.getElementById('facet'+i)
   if(!b)return
   const values=[...choices[i]]
   b.classList.toggle('active',!!values.length)
   b.title=values.join('、')||h
   b.innerHTML='<span>'+esc(values.length>1?h.slice(2)+' · '+values.length:values[0]||h)+'</span>⌄'
  })
 }
 function prepare(rows,base){
  if(state!==D){
   state=D;items.clear();build(rows)
   choices.forEach((set,i)=>{for(const k of set)if(!rows.some(x=>items.get(x.id).sets[i].includes(k)))set.delete(k)})
  }
  scope=base
  labels()
 }
 function open(i){
  const counts=new Map(),pending=new Set(choices[i])
  for(const x of scope)if(matches(x,i))for(const v of items.get(x.id).sets[i])counts.set(v,(counts.get(v)||0)+1)
  for(const k of pending)if(!counts.has(k))counts.set(k,0)
  const entries=[...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'zh-CN'))
  menu=document.createElement('dialog');menu.id='facetMenu'
  menu.innerHTML='<div class="pbar"><b>'+heads[i]+'</b><button>取消</button></div><input type="search" placeholder="搜索标签"><div class="facetList"></div><div class="pbar"><button>清空本列</button><button class="main">应用</button></div>'
  document.body.append(menu)
  const input=menu.querySelector('input'),list=menu.querySelector('.facetList'),[cancel,clear,apply]=menu.querySelectorAll('button')
  const update=()=>{apply.textContent='应用'+(pending.size?' · '+pending.size:'')}
  function show(){
   list.innerHTML=entries.map(([v,count],j)=>v.toLowerCase().includes(input.value.trim().toLowerCase())?'<label><input type="checkbox" value="'+j+'" '+(pending.has(v)?'checked':'')+'>'+esc(v)+'<small>'+count+'</small></label>':'').join('')||'没有可选标签'
   update()
  }
  list.onchange=e=>{const v=entries[e.target.value][0];if(e.target.checked)pending.add(v);else pending.delete(v);update()}
  input.oninput=show;cancel.onclick=()=>menu.close();clear.onclick=()=>{pending.clear();show()}
  apply.onclick=()=>{choices[i]=pending;menu.close();draw();$('list').scrollTop=0}
  menu.onclose=e=>e.target.remove()
  show();menu.showModal()
 }
 function rating(id){
  const r=items.get(id)
  return r?'<span class="rating" title="推荐指数 '+r.score+' / 100 · '+r.stars+' 星">★ '+r.stars+' · '+r.score+'分</span>':''
 }
 function detail(x){
  const r=items.get(x.id)
  if(!r)return ''
  function selector(label,key){
   const current=localStorage.getItem(key)
   return '<label>'+esc(label)+' <select aria-label="'+esc(label)+'" onchange="jobRank.rate(this.value,'+Number(key.startsWith('industryRating:'))+')">'+[0,1,2,3,4,5].map(n=>'<option value="'+n+'" '+(Number(current)===n?'selected':'')+'>'+(n?n+' 星':'暂未评价')+'</option>').join('')+'</select></label>'
  }
  return '<section class="rankBox"><div class="rankTitle"><b>推荐指数</b><strong>'+('★'.repeat(r.stars)+'☆'.repeat(5-r.stars))+'　'+r.score+' / 100</strong>已知权重 '+r.known+'%</div>'+
   (r.issues.length?'<p>'+esc(r.issues.join('、'))+'</p>':'')+
   '<small>'+esc(r.factors.filter(a=>a.value!==null).sort((a,b)=>b.value-a.value).slice(0,2).map(a=>a.why).join(' · ')||'资料不足，建议先核实岗位信息')+'</small>'+
   preferenceUI.delayDetail(x.id)+'<details><summary>查看七项评分与公司评价</summary>'+r.factors.map(a=>'<div class="rankRow"><b>'+a.name+'</b><span>'+(a.value===null?'待核':a.value+'/'+a.max)+'</span><span>'+esc(a.why)+'</span></div>').join('')+
   selector('我的公司评价','firmRating:'+x.company)+selector('发展前景 · '+r.sector,'industryRating:'+r.sector)+
   '<small>评价仅保存在本浏览器，同公司或同一行业共享，行业不明时按岗位方向记录。缺项按一半权重暂估，已知权重低于 45% 或排班矛盾最高 59 分，明确条件冲突最高 39 分。每 20 分升一星，80 分起五星。星级用于比较岗位，不代表录取概率。</small></details></section>'
 }
 function rate(v,industry){
  const x=Array.isArray(D.jobs)?D.jobs.find(r=>r.id===selected):D.jobs[selected]
  if(!x)return
  const key=industry?'industryRating:'+items.get(x.id).sector:'firmRating:'+x.company
  if(+v)localStorage.setItem(key,v)
  else localStorage.removeItem(key)
  state=null;draw()
  const panel=document.querySelector('.rankBox details')
  if(panel)panel.open=true
 }
 function compare(a,b){
  const x=items.get(a.id),y=items.get(b.id)
  return y.stars-x.stars||y.score-x.score||y.known-x.known||pay(b)-pay(a)
 }
 const buttons=()=>heads.map((h,i)=>'<button id="facet'+i+'" class="facetButton" aria-label="'+h+'" onclick="jobRank.open('+i+')">'+h+'</button>').join('')
 return {readiness:id=>items.get(id)?.readiness,prepare,buttons,open,matches,compare,rating,detail,rate,topic,clear:()=>choices.forEach(s=>s.clear())}
})()

const portfolioUI=(()=>{
 const esc=safeText
 const el=id=>document.getElementById(id)
 const types=['原始简历','个人描述','项目材料','网站介绍','证书与证明','源代码']
 const tabs=['资料库','技术与岗位评估','求职条件','简历草稿','基础能力']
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
   return '<section class="briefPanel" id="briefPanel"><div class="pbar"><h3>AI 精简评价'+(preview?' · 预览':'')+'</h3><div id="briefActions">'+actions+'</div></div>'+rows+'<small id="briefHint" role="status">'+(v?.stamp?esc(v.stamp.slice(0,10))+'　·　':'')+'刷新使用已选模型和技能标签。'+(preview?'采用后才会替换原评价。':'')+'</small></section>'
 }
 function discardBrief(){
   pendingBrief=null
   el('briefPanel').outerHTML=briefPanel()
 }
 async function refreshBrief(){
   const hint=el('briefHint'),btn=el('briefActions').querySelector('button')
   btn.disabled=true;hint.textContent='所选模型正在分析技能，原评价已保留…'
   try{
     const r=await api('generateBrief')
     if(!hint.isConnected||!portfolioBox.open)return
     if(r.problem){hint.textContent=r.problem;return}
     pendingBrief=r
     el('briefPanel').outerHTML=briefPanel(r.preview)
   }catch{hint.textContent='生成失败，原评价已保留。'}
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
   if(tab===4)return baseline()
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
   const ratio=f.label==='条件冲突'?0:f.count&&D.portfolio.hasAssessment?f.covered/f.count:null
   const color=ratio===null?[92,105,111]:[31+Math.round(147*ratio),93-Math.round(43*ratio),175-Math.round(121*ratio)]
   const rgb=color.join(',')
   return '<span class="fitTag" title="低匹配为蓝，高匹配为红。条件冲突按低匹配显示，灰色表示待评估" style="color:rgb('+rgb+');border-color:rgba('+rgb+',.32);background:rgba('+rgb+',.08)">'+badge(id)+'</span>'
 }
 function wage(x){
   const n=x.pay_min||x.pay,m=fit(x.id)?.monthly
   if(n)return {unit:'日薪',text:n+(x.pay_max&&x.pay_max!==n?'–'+x.pay_max:'')+' 元/天'}
   if(m)return {unit:'月薪',text:m}
   return {unit:'薪资',text: /薪资面议|薪酬面议|工资面议|待遇面议/.test(x.jd||'')?'面议':'薪资待核'}
 }
 function meta(x){
   const info=wage(x),n=info.unit!=='薪资',price=info.unit==='月薪'&&!/月/.test(info.text)?'月薪 '+info.text:info.text
   return '<div class="jobMeta"><span class="firm" title="'+esc(x.company)+'">'+esc(x.company)+'</span>'+workModeTag(x)+tag(x.id)+'<span class="ratingPair">'+preferenceUI.risk(x.id)+jobRank.rating(x.id)+'<span class="wage '+(n?'':'unknown')+'">'+esc(price)+'</span></span></div>'
 }
 function brief(x){
   return '<div class="jobDesc"><em class="topic">'+esc(jobRank.topic(x))+'</em>'+esc((x.jd||'暂无 JD 正文').slice(0,220))+'</div>'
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
 portfolioStyle.textContent+=
  '#portfolio .baseTools{display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:12px 0}#portfolio .baseTools input{flex:2;min-width:160px;width:auto}#portfolio .baseTools select{flex:1;width:auto}#portfolio .knowledgeRow select{margin:0}#portfolio .knowledgeRow b{flex:1}#portfolio .knowledgeRow summary{font-size:13px;color:#526761;cursor:pointer;margin-top:5px}.skillLine .editAbility{margin-left:10px;padding:2px 8px;font-size:12px}.knowledgeRow.changed{background:#edf7f3}.knowledgeRow[hidden]{display:none!important}#portfolio .baseFoot{justify-content:space-between;background:white;padding:10px 0}'
 function baseline(encoded='',saved=''){
   if(!leave())return
   const p=D.portfolio
   if(!p?.knowledge)return
   const query=decodeURIComponent(encoded)
   const sorted=Object.entries(p.knowledge).sort((a,b)=>Number(b[1].manual!=null)-Number(a[1].manual!=null)||b[1].current-a[1].current||a[0].localeCompare(b[0],'zh'))
   const row=([k,x])=>'<div class="knowledgeRow"><div class="pbar"><b>'+esc(k)+'</b><small>系统推测 · '+esc(p.levels[x.estimated])+'</small><select aria-label="'+esc(k)+' 学习状态" data-area="'+esc(k)+'"><option value="">沿用推测</option>'+
    p.levels.map((n,i)=>'<option '+(x.manual===i?'selected':'')+' value="'+i+'">'+(i?n:'尚未掌握')+'</option>').join('')+'</select></div>'+
    (x.source?'<details><summary>推测依据 · '+esc(x.source.name)+'</summary>'+esc(x.source.line)+'</details>':'')+
    (x.date?'<small>自评 · '+esc(x.date)+'</small>':'')+'</div>'
   frame(4,'<form id="pform"><h3>基础能力</h3><small>自评优先。暂无依据表示资料不足。选择「沿用推测」可以撤销自评。自评只在本机参与匹配，不会写进简历。</small>'+
    '<div class="baseTools"><input type="search" id="baseSearch" aria-label="搜索技能" placeholder="搜索技能，例如 Git、Linux" value="'+esc(query)+'"><select id="baseFilter" aria-label="筛选基础能力"><option value="">全部技能</option><option value="manual">已自评</option><option value="auto">尚未自评</option><option value="unknown">暂无依据</option><option value="dirty">本次修改</option></select></div>'+
    '<small id="baseCount"></small>'+sorted.map(row).join('')+
    '<div class="pbar stickySave baseFoot"><small role="status" id="baseState">'+esc(saved)+'</small><button class="main" type="submit">保存并重新评估</button></div></form>')
   const fields=[...portfolioBox.querySelectorAll('[data-area]')]
   const value=field=>field.value===''?null:Number(field.value)
   const dirty=field=>value(field)!==p.knowledge[field.dataset.area].manual
   function filter(){
    const term=el('baseSearch').value.trim().toLowerCase(),mode=el('baseFilter').value
    let shown=0
    for(const field of fields){
     const k=field.dataset.area,x=p.knowledge[k],item=field.closest('.knowledgeRow')
     item.hidden=!k.toLowerCase().includes(term)||(mode==='manual'&&value(field)==null)||(mode==='auto'&&value(field)!=null)||(mode==='unknown'&&(x.estimated||value(field)!=null))||(mode==='dirty'&&!dirty(field))
     item.classList.toggle('changed',dirty(field))
     if(!item.hidden)shown++
    }
    el('baseCount').textContent='显示 '+shown+' / '+fields.length+' 项　·　已自评 '+fields.filter(f=>value(f)!=null).length+' 项'
   }
   portfolioBox.oninput=ev=>{
    filter()
    editOpen=fields.some(dirty)
    if(ev.target.dataset.area)el('baseState').textContent=editOpen?'有 '+fields.filter(dirty).length+' 项待保存':'没有待保存的修改'
   }
   filter()
   bind(async()=>{
    const values=Object.fromEntries(fields.filter(dirty).map(f=>[f.dataset.area,value(f)]))
    if(!Object.keys(values).length){el('baseState').textContent='没有待保存的修改';return}
    const current=el('baseSearch').value
    await api('studyLevels',{values})
    editOpen=false
    await reload()
    await intentUI.sync()
    if(localDialog.open&&localDialog.querySelector("[data-restore]"))holdUI.open()
    if(portfolioBox.open&&fields[0]?.isConnected)baseline(encodeURIComponent(current),'已保存，岗位评估已更新')
   })
 }
 function evaluation(){
   const p=D.portfolio
   frame(1,'<div class="pbar">'+button('调整基础能力','open(4)',true)+'<small>已自评 '+Object.values(p.knowledge||{}).filter(x=>x.manual!=null).length+' 项 · 自评优先于材料推测</small></div>'+briefPanel()+'<div class="pbar">'+button('补充资料','add()')+button('调整求职条件','open(2)')+'</div>'+
    '<h3>技术实践</h3><small>按已确认描述中的技术词和实践动作归类，来源份数不代表熟练度。未经确认的原文不计入。</small>'+
    (p.practice.map(x=>'<div class="pentry"><div class="pbar"><b>'+esc(x.skill)+'</b><small>'+x.n+' 份资料中有实践描述 · '+(x.measured?'含验证线索':'建议补充验证结果')+'</small>'+refButton(x.source)+'</div>'+esc(x.source.line)+'</div>').join('')||'<p>还没有实践描述。请在资料中补上个人任务、技术和结果。</p>')+
    '<p>仅提到，缺少实践说明 · '+join(p.mentions)+'</p><h3>岗位方向与日薪</h3><p>'+pay(p.salary)+'</p><small>只统计当前候选库里自评和实践记录覆盖至少六成主要技术词、未发现明确冲突的岗位。按日薪下限统计，仅供比较，不推算录用概率或个人报价。</small>'+
    p.routes.filter(r=>r.salary.total||r.hit.some(k=>!['Python','SQL','Git','Linux','C++','C语言','Excel'].includes(k))).map(r=>'<div class="pentry"><b>'+esc(r.name)+'</b> · '+(r.hit.length?'有相关能力':'待补充')+'<p>能力覆盖 '+join(r.hit)+'　可补充 '+join(r.gaps)+'</p><small>'+pay(r.salary)+'</small><div class="pbar">'+r.examples.map(x=>button(x.label,'jump('+JSON.stringify(x.id).replaceAll('"','&quot;')+')')).join('')+'</div></div>').join(''))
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
   return f?esc(f.label)+(D.portfolio.hasAssessment&&f.count?' · '+f.covered+'/'+f.count:''):''
 }
 function advice(f){
   const a=[]
   if(!D.portfolio.reviewed)return ['先添加原始简历或项目资料，确认个人贡献后再查看逐岗建议。']
   if(f.self_ok?.length)a.push('已确认会用 '+join(f.self_ok)+'。若要写进简历，请补充具体使用场景。')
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
   return '<div class="fitBlock">'+abilityPanel(f.readiness)+'<details><summary><b>个人匹配　</b>'+tag(id)+'</summary>'+button('我的资料','open()')+
    (f.self_ok?.length?'<p>自评已达要求 · '+join(f.self_ok)+'</p>':'')+
    (f.self_gap?.length?'<p>自评与要求有差距 · '+join(f.self_gap)+'</p>':'')+
    button('修正基础能力','open(4)')+
    (!D.portfolio.hasAssessment?'<p>请先核对资料或填写自评。</p>':'<p>有实践依据 · '+join(f.hit)+'</p><p>只提到过 · '+join(f.thin)+'</p><p>尚无材料 · '+join(f.gap)+'</p>')+
    (f.bonus.length?'<small>加分线索 · '+join(f.bonus)+'</small>':'')+
    f.issues.map(t=>'<p class="pwarn">'+esc(t)+'</p>').join('')+
    '</details><details><summary><b>简历怎么改</b></summary>'+advice(f).map(t=>'<p>'+esc(t)+'</p>').join('')+
    (f.verify.length?'<p>还需核实 · '+join(f.verify)+'</p>':'')+
    (f.clauses.length?'<details><summary>查看对应的 JD 片段</summary>'+f.clauses.map(c=>'<p>'+esc(c)+'</p>').join('')+'</details>':'')+
    (f.refs.length?'<details><summary>查看匹配原句与来源（'+f.refs.length+'）</summary>'+f.refs.map(r=>'<p>'+refButton(r)+' '+esc(r.line)+'</p>').join('')+'</details>':'')+
    '<small>比例包含符合要求的自评和未被自评覆盖的实践记录。请人工核对必选和加分要求。</small><div class="pbar">'+button('按资料改简历','compose()',true)+button('技术与日薪','open(1)')+'</div></details></div>'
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
 return {baseline,wage,meta,brief,applyTip,open,close,refreshBrief,acceptBrief,discardBrief,jump,add,read,useOriginal:()=>useOriginal(),remove,download,block,badge,compose,build,showDraft,exportText,print}
})()
const intentUI=(()=>{
 const esc=safeText,box=document.createElement('section')
 box.id='intentPage'
 const inside=!!$('workspace')
 if(inside)$('workspace').after(box)
 else document.querySelector('main').after(box)
 const style=document.createElement('style')
 style.textContent=`
 #intentPage{display:none;color:#19362e;background:white;min-height:0;min-width:0;flex:1;overflow:hidden}
 body.intentMode #intentPage{display:flex;flex-direction:column}
 body.intentMode #workspace,body.intentMode #filters,body.intentMode #jobFacets,body.intentMode #progress,body.intentMode #notice,body.intentMode>nav,body.intentMode>main:has(>#list){display:none!important}
 body.intentMode>main+#intentPage{height:calc(100vh - 85px)}
 #intentPage .itRow:hover{background:#f6faf8}
 #intentPage .itRow .itPrimary{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap}
 #intentPage .itRow .itPrimary b{font-size:16px}
 #intentPage .itFacts{display:inline-flex;gap:6px;align-items:center;flex-wrap:wrap}
 #intentPage .itFacts span{padding:2px 8px;font-size:13px;line-height:1.65;border:1px solid #d5e0dd;border-radius:5px;background:#f8faf9;color:#3e5650}
 #intentPage .itFacts .pay{color:#08634f;background:#eff9f4;border-color:#acd6c2}
 #intentPage .itFacts .days{color:#285574;background:#f3f8fc;border-color:#c2d9e7}
 #intentPage .itFacts .pending{color:#63726f;border-style:dashed;background:transparent}
 .itActions{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
 #intentPage .itBar input,#intentPage .itBar select{width:auto;max-width:230px;margin:0;border:1px solid #c4d6cf;border-radius:5px;padding:8px}
 #intentPage [data-applied],#intentPage #itApplied{background:#eaf6ef;color:#08634f;border-color:#9dc9b7}
 #intentPage .itPosting{display:inline-flex;align-items:center;white-space:nowrap;color:#08634f;text-decoration:none;background:white;border:1px solid #9abeb3;border-radius:5px;padding:7px 12px}
 #intentPage .itPosting:hover{background:#e8f5ef}
 #intentPage .itActions button{padding:7px 12px}
 #intentPage .itTag.done{background:#e2f2e9;color:#00543d}
 #intentPage .itTag.wait{background:#fff3d9;color:#8b550b}
 #intentPage .itTag.fail{background:#fff0eb;color:#a43a24}
 #intentPage .itRow .itSub{color:#5b716a;font-size:13px}
 #intentPage .itRow .itSub summary{cursor:pointer}
 #intentPage .itRow .itSub pre{font-size:13px;max-height:28vh;overflow:auto}
 #intentPage button{white-space:nowrap}#intentPage h2,#intentPage h3,#intentPage p{margin:0}
 #intentPage .itBar{display:flex;align-items:center;flex-wrap:wrap;gap:10px;padding:15px 20px;border-bottom:1px solid #dce5e0}
 #intentPage small{color:#566e65;font-size:13px;line-height:1.6}
 #intentPage .grow{flex:1;min-width:150px}
 #intentPage .itRow{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:18px 20px;border-bottom:1px solid #e0e9e5}
 #intentPage .itRow b{display:block;margin-bottom:5px}
 #itBody{overflow:auto;flex:1;min-height:0}
 #intentPage .itGrid{display:grid;grid-template-columns:minmax(300px,38%) 1fr;height:100%}
 #intentPage .itLeft,#intentPage .itRight{overflow:auto;min-width:0;padding:20px}
 #intentPage .itRight{background:#edf2ef;border-left:1px solid #dce5df}
 #intentPage pre{font-family:inherit;font-size:14px;line-height:1.8;white-space:pre-wrap;overflow-wrap:anywhere;max-height:none;margin:10px 0}
 #intentPage .itSheet{position:relative;max-width:845px;margin:0 auto 15px;box-shadow:0 2px 7px #15392d20}
 #intentPage .itSheet img{width:100%;display:block}
 #intentPage .itSheet button{position:absolute;left:5%;width:90%;min-height:0;padding:0;background:transparent;border:1px solid transparent;border-radius:2px}
 #intentPage .itSheet button:hover,#intentPage .itSheet button.picked{border-color:#087960;background:#00856512}
 #intentPage textarea,#intentPage select{box-sizing:border-box;width:100%;margin:6px 0 10px;font:inherit;font-size:14px;padding:8px;border:1px solid #bacfc6;border-radius:4px}
 #intentPage .itBar select{width:auto;max-width:200px;margin:0}
 #intentPage .itEdit{background:#f4f8f6;padding:14px;margin:15px 0;border-left:3px solid #17735b}
 #intentPage .itEdit pre{max-height:135px;overflow:auto}
 #itArrange{border:1px solid #c5d9d1;padding:12px;margin:15px 0;border-radius:5px}
 #itArrange summary{font-weight:600;cursor:pointer;padding:7px 0}
 #itArrange details{border-top:1px solid #dce7e2}
 #itArrange .arrRow{padding:10px 0;border-top:1px dashed #dae5df}
 #itArrange .arrJump{flex:1;min-width:110px;border:0;color:#116955;text-align:left;padding:4px 0;white-space:normal}
 #itArrange select{width:auto;max-width:155px;margin:0;padding:5px;font-size:13px}
 #itArrange textarea{width:100%;margin:6px 0;line-height:1.6}
 #itArrange .arrSaveBar{position:sticky;bottom:0;background:white;padding:10px 0 3px;justify-content:space-between}
 #intentPage :is(.reviewHeading,.reviewTitle,.reviewTools,.itTerms){display:flex;align-items:center;gap:8px;min-width:0;flex-wrap:wrap}
 #intentPage .reviewHeading{flex:1 1 475px;gap:16px;flex-wrap:nowrap}
 #intentPage #itBack{flex:none}
 #intentPage .reviewSummary{min-width:0;display:grid;gap:6px}
 #intentPage .reviewTitle{gap:3px 12px}
 #intentPage .reviewTitle b{font-size:16px;line-height:1.45;overflow-wrap:anywhere}
 #intentPage .reviewTitle .itPosting{font-size:13px;line-height:1.6;padding:0;border:0;background:transparent}
 #intentPage .reviewTitle .itPosting:hover{text-decoration:underline}
 #intentPage .itTerms .workMode{font-size:13px;line-height:1.65}
 #intentPage .itTerms .itFacts{display:contents}
 #intentPage .reviewTools{max-width:100%}
 @media(max-width:1100px){
  #intentPage .reviewTools{flex-wrap:nowrap;overflow-x:auto;padding-bottom:3px}
  #intentPage .reviewTools>*{flex:none;white-space:nowrap}
 }
 @media(max-width:600px){
  #intentPage #itHead:has(.reviewHeading){padding:10px 12px;gap:8px}
  #intentPage .reviewHeading{align-items:start;gap:8px}
  #intentPage #itBack{padding:4px 6px;font-size:12px}
  #intentPage .reviewTitle b{font-size:14px}
 }
 #itNotice{padding:8px 20px;color:#855008;background:#fff8e9;font-size:14px}
 .itSetup input[hidden]{display:none!important}
 .itSetup{padding:16px 20px;background:#f5f9f7;border-bottom:1px solid #dce5e0;display:grid;gap:9px}
 .itSetup select{max-width:min(380px,75vw);padding:8px}
 #intentPage .itSetup textarea{display:block;box-sizing:border-box;width:100%;margin:6px 0;padding:10px;font:inherit;resize:vertical;border:1px solid #c4d6cf;border-radius:5px}
 #intentPage .nativeView{display:grid;grid-template-columns:1fr 1fr;gap:18px;align-items:start;margin:12px 0}
 #nativeLines{overflow:auto;max-height:58vh}
 #intentPage #itNative{width:auto;display:inline-block}
 @media(max-width:760px){#intentPage .nativeView{grid-template-columns:1fr}}
 #itRedo{margin-left:auto}#itClear,#itStop,#intentPage [data-exclude]{color:#953e29;border-color:#dabcb2}
 #intentPage [hidden]{display:none!important}
 #intentPage .itSetup .itActions select{max-width:min(290px,70vw)}
 #intentPage #itVersion{max-width:290px}
 #intentPage .itSheet{max-width:min(920px,100%)}
 .itDiff{padding:12px 0;border-top:1px solid #dce5e0}
 .itDiff summary{cursor:pointer;font-weight:600;margin-bottom:8px}
 .itDiff pre{padding:8px;white-space:pre-wrap;overflow-wrap:anywhere;max-height:280px;overflow:auto}
 .itDiff .before{background:#fff2ec}.itDiff .after{background:#e8f6ef}
 #itNotice:empty{display:none}
 #intentPage .itTag{color:#09634e;background:#eaf6f0;border-radius:4px;padding:4px 9px;font-size:13px}
 @media(max-width:800px){#intentPage .itGrid{display:flex;flex-direction:column;height:auto}#intentPage .itLeft,#intentPage .itRight{overflow:visible;padding:12px}#intentPage .itRight{order:-1}}
 `
 document.head.append(style)
 let config={},instructions=null,chosen=null,layout=null,nativeMode=null,nativeDraft=null,useProfiles=true
 let query='',phase='',rows=[],timer,active='',version=0,seq=0,pendingEdit=false,provider='',model=''
 const current=()=>Array.isArray(D.jobs)?D.jobs.find(x=>x.id===selected):D.jobs[selected]&&{...D.jobs[selected],id:selected}
 const has=id=>rows.some(r=>r.job===String(id))
 const busy=r=>['等待生成','生成中'].includes(r.status)
 const request=async(op,payload={})=>{
  const res=await localAPI({action:'portfolio',op:'intent'+op,...payload})
  if(res.problem)throw Error(res.problem)
  return res
 }
 async function markApplied(row,button){
  if(busy(row)||!confirm('确认已经投递「'+row.company+' · '+row.title+'」？将移至已投管理，仅记录进度，不会发送简历。'))return
  const top=$('itBody').scrollTop
  button.disabled=true
  try{
   const result=await request('Applied',{job:row.job,current:row.version})
   if(!result.applied)throw Error('当前服务未更新，请重启工作台。')
   if(active===row.job){active='';seq++;shell()}
   await sync()
   await reload()
   if(visible()&&!active){
    $('itBody').scrollTop=top
    $('itNotice').textContent='已转入已投管理 · '+row.company+' · '+row.title
   }
  }catch(e){warn(e)}finally{button.disabled=false}
 }
 function posting(row){
  try{
   const u=new URL(row.url)
   if(['https:','http:'].includes(u.protocol)&&!u.username&&!u.password)
    return '<a class="itPosting" target="_blank" rel="noopener noreferrer" href="'+esc(u.href)+'">原始岗位 ↗</a>'
  }catch{}
  return '<small>原始链接缺失</small>'
 }
 function listingTags(t){
  if(!t)return ''
  const chip=(value,tone='')=>'<span class="'+tone+'">'+esc(value)+'</span>'
  return '<div class="itFacts">'+
   (t.pay&&t.pay!=='待核实'?chip(t.pay==='面议'?'薪资面议':t.pay,'pay'):chip('薪资待核','pending'))+
   (t.days&&t.days!=='待核实'?chip(t.days,'days'):chip('出勤待核','pending'))+
   '</div>'
 }
 function updateButtons(){
  document.querySelectorAll('[data-intent-count]').forEach(el=>el.textContent=rows.length?' · '+rows.length:'')
  if($('heldCount')&&D)$('heldCount').textContent=Object.keys(D.held||{}).length||''
  const b=$('intentToggle')
  if(b)b.textContent=has(selected)?'移出期望投递':'加入期望投递'
 }
 function button(){return '<button onclick="holdUI.add()">暂缓岗位</button><button id="intentToggle"  onclick="intentUI.toggle()">'+(has(selected)?'移出期望投递':'加入期望投递')+'</button>'}
 function entry(){return '<button onclick="intentUI.open()">期望投递<span data-intent-count></span></button><button onclick="holdUI.open()">暂缓岗位 <span id="heldCount"></span></button>'}
 function warn(e){if(visible())$('itNotice').textContent=e.message;else alert(e.message)}
 async function sync(op='List',payload={}){
  clearTimeout(timer)
  const res=await request(op,payload)
  if(!res.bases)throw Error('服务已升级，请重启工作台并刷新页面。')
  config=res;rows=res.rows;provider=res.provider;model=res.model;updateButtons()
  if(visible()&&!active){
   if(payload.poll&&$('itPrompt')){
    const old=$('itBody').scrollTop
    const keep=$('itBody').querySelector('.itSetup')
    const opened=[...box.querySelectorAll('[data-row] details[open]')].map(d=>[d.closest('[data-row]').dataset.row,d.className])
    const focused=keep.contains(document.activeElement)?document.activeElement:null
    const pos=focused?.selectionStart,end=focused?.selectionEnd
    list()
    const fresh=box.querySelector('.itSetup')
    for(const id of ['itRedo','itClear','itReset','itStop','itUpload']){
     const button=keep.querySelector('#'+id),next=fresh.querySelector('#'+id)
     if(button&&next)button.replaceWith(next)
    }
    fresh.replaceWith(keep)
    opened.forEach(([i,cls])=>{const el=box.querySelector('[data-row="'+i+'"] details.'+cls);if(el)el.open=true})
    if(focused){focused.focus({preventScroll:true});if(pos!=null)focused.setSelectionRange(pos,end)}
    $('itBody').scrollTop=old
   }else list()
  }
  if(visible()&&active&&$('itNotice')){
   const r=rows.find(r=>r.job===active)
   if(!r){active='';list()}
   else if(busy(r)){pendingEdit=true;$('itNotice').textContent='正在修改简历，关闭页面后仍会继续。'}
   else if(r.error){pendingEdit=false;$('itNotice').textContent=r.error}
   if($('itArrange'))$('itArrange').inert=!!r&&busy(r)
   for(const id of ['itDirect','itRewrite','itApplied'])if($(id))$(id).disabled=!!r&&busy(r)
   if(r&&$('itBody')?.querySelector('.itLeft .abilityPanel')){
    const panel=$('itBody').querySelector('.itLeft .abilityPanel')
    const expanded=panel.open
    panel.outerHTML=abilityPanel(r.readiness)
    $('itBody').querySelector('.itLeft .abilityPanel').open=expanded
   }
   if(r&&!busy(r)&&!r.error&&pendingEdit&&r.version!==version&&op==='List'){pendingEdit=false;await review(active,r.version)}
  }
  if(rows.some(busy))timer=setTimeout(()=>sync('List',{poll:true}).catch(warn),2200)
 }
 async function toggle(){
  const x=current()
  if(!x)return
  try{
   if(has(x.id))await remove(x.id)
   else {
    await sync('Add',{job:x.id,item:{title:x.title,company:x.company,jd:x.jd,titleOnly:x.titleOnly}})
    selected='';await reload()
   }
  }catch(e){warn(e)}
 }
 async function remove(job){
  await sync('Remove',{job});await reload()
 }
 function shell(){
  box.innerHTML='<div class="itBar" id="itHead"></div><div id="itNotice" role="status"></div><div id="itBody"></div>'
 }
 const closeButton='<button onclick="intentUI.back()">返回岗位</button>'
 const visible=()=>document.body.classList.contains('intentMode')
 function nav(){
  if(!inside)return
  if(visible()){
   $('heading').textContent='期望投递'
   document.querySelectorAll('#nav button').forEach(b=>b.classList.toggle('on',b.id==='itNav'))
   document.querySelectorAll('#flow button').forEach((b,i)=>{b.classList.toggle('on',i===2);b.setAttribute('aria-pressed',String(i===2))})
  }
 }
 function leave(){
  if(!visible())return
  seq++;active='';pendingEdit=false;box.innerHTML=''
  document.body.classList.remove('intentMode')
  if(location.hash==='#intent')history.replaceState(null,'',location.pathname+location.search)
 }
 function back(){
  leave()
  if(inside&&D)go(0)
 }
 function open(){
  if(inside&&D&&page===3)go(0)
  if(location.hash!=='#intent')history.pushState(null,'','#intent')
  document.body.classList.add('intentMode')
  active='';seq++;shell();nav()
  sync().catch(warn)
 }
 window.addEventListener('popstate',()=>{if(location.hash==='#intent')open();else if(visible())back()})
 function filterList(){
  for(const el of box.querySelectorAll('[data-row]')){
   const r=rows[el.dataset.row]
   el.style.display=(!phase||r.status===phase)&&(r.title+' '+r.company).toLowerCase().includes(query.toLowerCase().trim())?'':'none'
  }
 }
 async function upload(file){
  if(!file)return
  if(!file.size||file.size>12*1024*1024)return warn(Error('请选择 12 MB 以内的非空文件。'))
  const content=await new Promise((ok,no)=>{
   const reader=new FileReader()
   reader.onload=()=>ok(reader.result.split(',')[1]);reader.onerror=no;reader.readAsDataURL(file)
  })
  const api=(op,data)=>localAPI({action:'portfolio',op,...data})
  const saved=await api('add',{file:content,filename:file.name,kind:'原始简历',name:file.name})
  if(/\.html?$/i.test(file.name)){
   layout=saved.id;nativeMode=true;nativeDraft=null
   await sync()
   return previewSource()
  }
  const r=await api('read',{key:saved.id})
  if(r.kind!=='原始简历')throw Error('该文件已作为其他类型保存，请在个人资料中核对。')
  const panel=$('itSource')
  panel.hidden=false
  panel.innerHTML='<b>'+esc(file.name)+'</b> · 原件已保存到个人资料，核对后才能用于生成。<textarea rows="9" maxlength="16000" placeholder="未提取到文字，请粘贴简历正文并按段落换行。"></textarea><button class="main">确认内容并选为本轮底稿</button> <button>暂不使用</button>'
  panel.querySelector('textarea').value=r.notes||r.original
  panel.lastChild.onclick=()=>{panel.hidden=true}
  panel.querySelector('button').onclick=async()=>{
   const notes=panel.querySelector('textarea').value.trim()
   if(notes.length>16000||!notes.includes('\n'))return warn(Error('请将内容分段并控制在 16000 字内。'))
   try{
    await api('review',{key:saved.id,notes,confirmed:true})
    nativeMode=false;nativeDraft=null
    chosen=saved.id
    await reload();await sync()
   }catch(e){warn(e)}
  }
 }
 async function previewSource(){
  const key=Number($('itLayout').value)
  const panel=$('itSource')
  panel.hidden=false
  panel.textContent='正在本机读取 HTML 原件并生成预览…'
  try{
   const r=await request('Source',{layout:key,preview:true})
   if(!panel.isConnected||Number($('itLayout').value)!==key)return
   panel.innerHTML='<div class="nativeView"><img alt="原始 HTML 打印预览" style="width:100%" src="data:image/png;base64,'+r.preview+'"><div><b>核对源文件 · '+r.blocks.length+' 段</b><p>默认移除页眉学号，保留原版样式。只可修改项目、技能和成果条目，原件不变。</p><div id="nativeLines">'+r.blocks.map((t,i)=>'<label>'+(r.editable.includes(i)?'可调整措辞和详略':'固定内容')+'<textarea '+(r.editable.includes(i)?'':'readonly')+' rows="'+(t.length>55?3:1)+'">'+esc(nativeDraft?.[i]??t)+'</textarea></label>').join('')+'</div></div></div><button class="main">确认本轮底稿</button> <button>关闭预览</button>'
   panel.lastChild.onclick=()=>{panel.hidden=true}
   panel.querySelector('button').onclick=()=>{
    const values=[...panel.querySelectorAll('textarea')].map(el=>el.value.trim())
    if(values.some(t=>!t)||values.join('').length>16000)return warn(Error('请保留每段内容，正文不超过 16000 字。'))
    nativeDraft=values;nativeMode=true;$('itNative').checked=true;$('itBase').disabled=true
    panel.hidden=true;$('itNotice').textContent='本轮已选用原版 HTML，按原版分区生成。'
   }
  }catch(e){panel.textContent=e.message}
 }
 function list(){
  const n=rows.filter(r=>!r.version&&!busy(r)).length
  const waiting=rows.filter(busy).length
  const queue=rows.filter(r=>r.status==='等待生成').length
  const typing=document.activeElement?.id==='itQuery'
  $('itNotice').textContent=''
  const count=Object.keys(config.group).length
  const total=Object.values(config.group).flat().length
  const base=config.bases.some(b=>b.id===chosen)?chosen:config.base
  $('itHead').innerHTML='<div class="grow"><h2>投递清单 · '+rows.length+'</h2><small>已生成 '+rows.filter(r=>r.version).length+' 份　待生成 '+n+' 份　生成中 '+(waiting-queue)+' 份'+(config.parallelism?'（最多并行 '+config.parallelism+' 份）':'')+'　排队 '+queue+' 份　已审核 '+rows.filter(r=>r.status==='已审核').length+' 份</small></div><input id="itQuery" placeholder="搜索公司或岗位" aria-label="搜索期望投递" value="'+esc(query)+'"><select id="itPhase" aria-label="审核进度"><option value="">全部进度</option>'+['待生成','等待生成','生成中','待审核','已审核','失败'].map(t=>'<option>'+t+'</option>').join('')+'</select><button class="main" id="itBatch" '+(!n||waiting?'disabled':'')+'>一键生成简历 · '+n+'</button>'+closeButton
  $('itQuery').oninput=e=>{query=e.target.value;filterList()}
  if(typing)$('itQuery').focus()
  $('itPhase').value=phase
  $('itPhase').onchange=e=>{phase=e.target.value;filterList()}
  async function launch(redo,deleteFirst=false){
   const base=Number($('itBase').value)
   const native=$('itNative').checked
   if(native&&$('nativeLines')&&!$('itSource').hidden)return warn(Error('请先确认本轮底稿，或关闭预览放弃编辑。'))
   if(!native&&!base)return warn(Error('请先选择已确认的底稿，或上传简历源文件。'))
   const action=deleteFirst?'立即永久删除本轮 '+total+' 份简历、PDF 和消息，只为这 '+count+' 个岗位重新生成。失败也无法还原，确认继续？':redo?'将对'+(config.legacy?'升级前没有批次编号的当前':'最近一轮的')+count+' 个岗位重新生成，含已审核版本。每份成功后删除该岗位本轮旧稿（共 '+total+' 版），失败保留原稿。':'将生成全部 '+n+' 份待生成简历，包括筛选之外的岗位。'
   const external=['api','codex','openai'].includes(provider)
   if((native||redo||external||query||phase)&&!confirm(action+(native?'\n将以所选 HTML 的原文和版式生成。默认移除页眉学号，请核对个人信息、项目和日期。':'')+(external?'\n将向 '+(model||provider)+(native?' 发送 JD、可修改条目、项目标题和提示词。原件及固定页眉留在本机。':' 发送 JD、确认底稿正文、匹配证据和提示词。原始附件留在本机。'):'')+'\n确认继续？'))return
   $('itNotice').textContent=''
   $('itReset').disabled=$('itClear').disabled=$('itBatch').disabled=$('itRedo').disabled=true
   try{await sync(redo?'Redo':'Batch',{base,prompt:$('itPrompt').value,provider,deleteFirst,native,useProfiles,source:native?nativeDraft:null,layout:Number($('itLayout').value),expected:config.group})}
   catch(err){list();warn(err)}
  }
  $('itBatch').onclick=()=>launch(false)
  $('itBody').innerHTML='<section class="itSetup"><div class="itActions"><b>个人资料底稿</b><select aria-label="本轮简历底稿" id="itBase"><option value="">选择已确认的原始简历</option>'+
   config.bases.map(b=>'<option value="'+b.id+'" '+(b.id===base?'selected':'')+'>'+esc(b.name)+(b.id===config.base?' · 默认':'')+'</option>').join('')+'</select>'+
   '<b>排版模板</b><select id="itLayout" aria-label="排版模板"><option value="0">基础文字版</option>'+(config.templates||[]).map(t=>'<option value="'+t.id+'" '+(t.id===(layout??config.layout)?'selected':'')+'>'+esc(t.name)+'</option>').join('')+'</select>'+
   '<input hidden type="file" id="itFile" accept=".pdf,.docx,.txt,.md,.tex,.html"><button id="itUpload" '+(waiting?'disabled':'')+'>上传简历源文件</button><button id="itRedo" '+(!count||waiting?'disabled':'')+'>重新生成本轮 · '+count+' 岗</button><button id="itReset" '+(!count||waiting?'disabled':'')+'>先删再生成 · '+count+' 岗</button><button id="itStop" '+(waiting?'':'hidden')+'>停止生成 · '+waiting+'</button><button id="itClear" '+(count?'':'disabled')+'>删除本轮简历 · '+total+' 版</button></div>'+
   '<div class="itActions"><label><input type="checkbox" id="itNative"> 沿用 HTML 原文与版式</label><button id="itPreview">预览并核对原件</button><small>仅调整项目详略、技能和成果的顺序与措辞。默认移除学号，四格联系方式左上角按岗位填写求职方向。</small></div>'+
   '<small>关闭原版模式时，个人资料底稿决定内容，HTML 模板提供样式。重新生成会在成功后替换旧稿，单独删除立即生效。首段保留，请将姓名和联系方式单独成段。'+(config.legacy&&count?' 旧版没有批次编号，重做仅替换清单中的当前版本。':'')+'</small>'+
   (config.profileNames?.length?'<label><input id="itProfiles" style="width:auto;display:inline" type="checkbox" '+(useProfiles?'checked':'')+'> 按岗位标题与 JD 自动选择项目组合</label><small>'+esc(config.profileNames.join(' · '))+'。未匹配时沿用原稿，手动确认的底稿优先。</small>':'')+
   '<div id="itSource" hidden></div><label>生成提示词<textarea id="itPrompt" rows="2" maxlength="2000" placeholder="例如，保留项目标题，重点写测试方法和结果，每段不超过三行。">'+esc(instructions??config.prompt)+'</textarea></label>'+
   '<small>生成服务 · '+esc(model||provider)+'　使用加入时的 JD 和已确认的项目证据。提示词随生成保存，局部修改沿用该版约束。不会自动投递。</small></section>'+
   (rows.map((r,i)=>'<div class="itRow" data-row="'+i+'"><div class="grow"><div class="itPrimary"><b>'+esc(r.title)+'</b><span>'+esc(r.company)+'</span>'+listingTags(r.terms)+workModeTag(r)+'</div>'+abilityPanel(r.readiness)+'<small>'+esc(r.error||'')+'</small><details class="itSub"><summary>查看原始 JD</summary><pre>'+esc(r.jd||'暂缺正文')+'</pre></details></div><span class="itTag '+(r.status==='失败'?'fail':r.version?'done':'wait')+'">'+esc(r.status)+'</span><div class="itActions">'+
    posting(r)+(r.version?'<button data-review="'+i+'">审核简历</button>':'')+'<button data-applied="'+i+'" '+(busy(r)?'disabled':'')+'>转为已投</button><button data-hold="'+i+'" '+(busy(r)?'disabled':'')+'>转为暂缓</button><button data-exclude="'+i+'" '+(busy(r)?'disabled':'')+'>转为排除</button><button data-remove="'+i+'" '+(busy(r)?'disabled':'')+'>恢复到候选</button></div></div>').join('')||'<p style="padding:30px">在岗位详情点击「加入期望投递」，再来这里批量生成。</p>')
  if($('itProfiles'))$('itProfiles').onchange=e=>useProfiles=e.target.checked
  $('itBase').onchange=e=>chosen=Number(e.target.value)
  $('itPrompt').oninput=e=>instructions=e.target.value
  const updateMode=()=>{
   const enabled=!!Number($('itLayout').value)
   $('itNative').disabled=$('itPreview').disabled=!enabled
   $('itNative').checked=enabled&&(nativeMode??config.native)
   $('itBase').disabled=$('itNative').checked
   $('itBase').hidden=$('itNative').checked
   $('itBase').previousElementSibling.hidden=$('itNative').checked
   if(config.templateLocked){
    $('itLayout').disabled=$('itNative').disabled=true
    $('itUpload').hidden=true
    $('itSource').previousElementSibling.hidden=true
    $('itLayout').title='本机已锁定此版式'
   }
  }
  $('itLayout').onchange=e=>{layout=Number(e.target.value);nativeDraft=null;nativeMode=!!layout;$('itSource').hidden=true;updateMode()}
  $('itNative').onchange=e=>{nativeMode=e.target.checked;$('itSource').hidden=true;updateMode()}
  $('itPreview').onclick=previewSource
  updateMode()
  $('itRedo').onclick=()=>launch(true)
  $('itReset').onclick=()=>launch(true,true)
  $('itStop').onclick=async()=>{
   if(!confirm('停止生成和排队，保留已有简历？已发出的模型请求可能仍会消耗额度，结果将丢弃。'))return
   try{await sync('Stop')}catch(e){warn(e)}
  }
  $('itClear').onclick=async()=>{
   if(!confirm('立即删除本轮 '+count+' 个岗位的 '+total+' 份简历、PDF 和打招呼消息，含已审核版本。对应生成任务也会停止。\n岗位、原始资料和其他轮次保留。删除后无法撤销，确认删除？'))return
   try{await sync('Clear',{expected:config.group});phase='';query='';list();$('itNotice').textContent='已删除 '+total+' 版，岗位已回到待生成。'}catch(e){warn(e)}
  }
  $('itUpload').onclick=()=>$('itFile').click()
  $('itFile').onchange=e=>upload(e.target.files[0]).catch(warn)
  filterList()
  $('itBody').querySelectorAll('[data-review]').forEach(el=>el.onclick=()=>{const r=rows[el.dataset.review];review(r.job,r.version).catch(warn)})
  $('itBody').querySelectorAll('[data-hold]').forEach(el=>el.onclick=async()=>{
   try{
    const r=await localAPI({action:'portfolio',op:'holdAdd',job:rows[el.dataset.hold].job})
    if(r.problem)throw Error(r.problem)
    await reload();await sync()
   }catch(e){warn(e)}
  })
  $('itBody').querySelectorAll('[data-applied]').forEach(el=>{
   const row=rows[el.dataset.applied]
   el.onclick=()=>markApplied(row,el)
  })
  $('itBody').querySelectorAll('[data-exclude]').forEach(el=>{
   const row=rows[el.dataset.exclude]
   el.onclick=async()=>{
    if(!confirm('将「'+row.company+' · '+row.title+'」移至排除记录？已有简历会保留，可从排除记录恢复到候选。'))return
    el.disabled=true
    const top=$('itBody').scrollTop
    try{
     const result=await request('Exclude',{job:row.job})
     if(!result.excluded)throw Error('请打开新版工作台后重试。')
     await sync()
     if(visible()&&!active){
      $('itBody').scrollTop=top
      $('itNotice').textContent='已移至排除记录 · '+row.company+' · '+row.title
     }
     await reload()
    }catch(e){el.disabled=false;warn(e)}
   }
  })
  $('itBody').querySelectorAll('[data-remove]').forEach(el=>el.onclick=()=>remove(rows[el.dataset.remove].job).catch(warn))
 }
 function reviewEditor(r,job,selectPart){
  const layout=r.feedback.layout,root=$('itArrange')
  if(!root||!layout?.body)return ()=>false
  const order={},original={},editables=new Set(layout.editable)
  const blocks=r.blocks,fields=new Map(),names={projects:'项目顺序',skills:'专业技能',awards:'荣誉与成果',other:'其他项目'}
  const groups=layout.groups||{}
  const groupNames=['projects','skills',...Object.keys(groups).filter(k=>!['projects','skills'].includes(k))]
  const content=root.querySelector('.arrContent')
  const modeText={keep:'使用当前文字',short:'AI 精简',long:'AI 展开'}
  function addRow(id,editable){
   const row=document.createElement('div')
   row.className='arrRow'
   row.dataset.item=id
   row.innerHTML='<div class="pbar"><button type="button" class="arrJump" title="在 PDF 中定位"></button><span class="arrMove"></span></div>'
   const jump=row.querySelector('.arrJump')
   jump.textContent=blocks[id].slice(0,36)+(blocks[id].length>36?'…':'')
   jump.onclick=()=>{
    selectPart(id)
    const region=box.querySelector('[data-part="'+id+'"]')
    if(region)region.closest('.itRight').scrollTo({top:region.closest('.itRight').scrollTop+region.getBoundingClientRect().top-region.closest('.itRight').getBoundingClientRect().top-80,behavior:'smooth'})
   }
   if(editable){
    const text=document.createElement('textarea'),mode=document.createElement('select')
    text.value=blocks[id];text.rows=3;text.maxLength=1600;text.setAttribute('aria-label','修改第 '+(id+1)+' 段')
    mode.setAttribute('aria-label','第 '+(id+1)+' 段详略')
    for(const [value,label] of Object.entries(modeText))mode.add(new Option(label,value))
    row.append(text,mode)
    fields.set(id,{text,mode})
   }
   return row
  }
  function read(){
   const edits={}
   for(const [id,f] of fields){
    if(f.text.value!==blocks[id]||f.mode.value!=='keep')edits[id]={text:f.text.value,mode:f.mode.value}
   }
   const changed=Object.fromEntries(Object.entries(order).filter(([k,v])=>v.join()!==original[k].join()))
   return {order:changed,edits}
  }
  function update(){
   const {order,edits}=read(),n=Object.keys(order).length,m=Object.keys(edits).length
   $('arrCount').textContent=n||m?'调序 '+n+' 组 · 改动 '+m+' 条':'尚未修改'
   $('arrSave').disabled=!(n||m)
   $('arrSave').textContent=Object.values(edits).some(x=>x.mode!=='keep')?'按选择改写并另存':'本机另存并预览'
   return !!(n||m)
  }
  for(const name of groupNames){
   if(!groups[name])continue
   const seq=[...(layout.order?.[name]||groups[name])]
   order[name]=seq;original[name]=seq.slice()
   const section=document.createElement('details')
   section.open=name==='projects'
   const label=names[name]||(name.startsWith('p')?blocks[Number(name.slice(1))]+' · 项目要点':'其他项目')
   section.innerHTML='<summary>'+esc(label)+' · '+seq.length+'</summary>'
   const nodes=new Map(seq.map(id=>[id,addRow(id,editables.has(id))]))
   function paint(){
    seq.forEach((id,pos)=>{
     const row=nodes.get(id),move=row.querySelector('.arrMove')
     move.innerHTML='<small>第 '+(pos+1)+' 项</small> <select aria-label="与第几项交换"><option value="">互换位置</option>'+seq.map((other,j)=>j===pos?'':'<option value="'+j+'">第 '+(j+1)+' 项 · '+esc(blocks[other].slice(0,12))+'</option>').join('')+'</select>'
     move.querySelector('select').onchange=e=>{
      if(e.target.value==='')return
      const j=Number(e.target.value)
      ;[seq[pos],seq[j]]=[seq[j],seq[pos]]
      paint();update()
     }
     section.append(row)
    })
   }
   paint();content.append(section)
  }
  const extra=[...editables].filter(id=>!fields.has(id))
  if(extra.length){
   const section=document.createElement('details')
   section.innerHTML='<summary>其他可编辑要点 · '+extra.length+'</summary>'
   for(const id of extra)section.append(addRow(id,true))
   content.append(section)
  }
  content.oninput=update
  $('arrSave').onclick=async e=>{
   const plan=read()
   const ai=Object.values(plan.edits).some(x=>x.mode!=='keep')
   if(ai&&['api','openai','codex'].includes(provider)&&!confirm('将向所选服务发送岗位描述、生成约束和标为精简或展开的原稿及现稿。继续吗？'))return
   if($('itWhole').value.trim())return warn(Error('请先处理全文修改意见。'))
   if($('itNote').value.trim()&&!confirm('本次只保存顺序和详略，局部修改框的意见不会提交。继续吗？'))return
   const btn=e.target,submitted=version
   btn.disabled=true
   try{
    await sync('Revise',{job,version:submitted,provider,plan})
    if(active===job&&version===submitted){
     const current=rows.find(t=>t.job===job)
     if(current&&busy(current))$('itNotice').textContent=ai?'正在按标记改写，完成后自动显示新版。':'正在本机重新排版，完成后自动显示新版。'
     else if(current?.version&&current.version!==submitted)await review(job,current.version)
    }
   }catch(err){warn(err)}finally{btn.disabled=false}
  }
  update()
  return update
 }


 async function directEditor(r,job,base,current){
  const native=!!r.feedback.layout?.body
  const dlg=document.createElement('dialog')
  dlg.id='manualResume'
  dlg.setAttribute('aria-label','直接编辑简历')
  dlg.innerHTML=`<style>
   #manualResume{width:1060px;max-width:96vw;height:94vh;max-height:96vh;padding:0;border:1px solid #c8d6ce;border-radius:9px;color:#18342c;background:#e9efec}
   #manualResume[open]{display:flex;flex-direction:column}
   #manualResume::backdrop{background:#10261f77}
   #manualResume .tools{display:flex;align-items:center;gap:7px;flex-wrap:wrap;background:white;padding:12px 16px}
   #manualResume .tools strong{margin-right:auto;font-size:17px}
   #manualResume button{padding:6px 12px}
   #manualResume .hint{background:#f7faf8;border-block:1px solid #d6e1dd;padding:8px 16px;font-size:13px}
   #manualResume .paper{flex:1;overflow:auto;padding:16px}
   #manualResume iframe,#manualResume img{display:block;width:794px;max-width:none;margin:0 auto 12px;background:white;border:0;box-shadow:0 2px 10px #173f3017}
   #manualResume .paper[hidden]{display:none}
  </style><div class="tools"><strong>直接编辑简历</strong>
   <button data-do="undo">撤销</button><button data-do="redo">重做</button>
   <button data-do="preview">预览 PDF</button><button class="main" data-do="save">保存为新版</button><button data-do="close">关闭</button></div>
   <div class="hint" role="status">正在载入原稿…</div>
   <div class="paper"><iframe sandbox="allow-same-origin" title="简历正文" style="height:1123px"></iframe></div>
   <div class="paper" hidden></div>`
  document.body.append(dlg)
  const frame=dlg.querySelector('iframe'),[paper,preview]=dlg.querySelectorAll('.paper')
  const hint=dlg.querySelector('.hint'),btn=k=>dlg.querySelector('[data-do="'+k+'"]')
  const fields=[],edits=()=>Object.fromEntries(fields.filter(f=>f.read()!==f.initial).map(f=>[f.key,f.read()]))
  let waiting=false
  const changed=()=>Object.keys(edits()).length
  const guard=e=>{if(changed()){e.preventDefault();e.returnValue=''}}
  const close=()=>{if(!waiting&&(!changed()||confirm('放弃尚未保存的手动修改？')))dlg.close()}
  btn('close').onclick=close
  dlg.oncancel=e=>{e.preventDefault();close()}
  dlg.onclose=()=>{window.removeEventListener('beforeunload',guard);dlg.remove()}
  window.addEventListener('beforeunload',guard)
  const lock=v=>{waiting=v;frame.inert=v;dlg.querySelectorAll('button').forEach(b=>b.disabled=v)}
  dlg.showModal()
  lock(true)
  try{
   let html
   if(native){
    const data=await request('Read',{job,version:base,html:true})
    html=new TextDecoder().decode(Uint8Array.from(atob(data.content),c=>c.charCodeAt(0)))
   }else html='<style>body{margin:60px;font:16px/1.75 sans-serif}p{white-space:pre-wrap}</style>'+r.blocks.map((t,i)=>'<p data-part="'+i+'">'+esc(t)+'</p>').join('')
   await new Promise(resolve=>{frame.onload=resolve;frame.srcdoc=html})
   const doc=frame.contentDocument,style=doc.createElement('style')
   style.textContent='[contenteditable]{cursor:text;outline-offset:2px}[contenteditable]:hover{outline:1px dashed #619c8a}[contenteditable]:focus{outline:1px solid #08715b;background:#eaf8f466} [contenteditable].modified{box-shadow:inset 0 -1px #159c80}'
   doc.head.append(style)
   doc.querySelectorAll('a').forEach(a=>a.removeAttribute('href'))
   const update=()=>{
    for(const f of fields)f.node.classList.toggle('modified',f.initial!==f.read())
    hint.textContent=changed()?'已改 '+changed()+' 段，尚未保存。保存后请复核版式和打招呼消息。':'点击正文直接修改 · 保留版式和技能分类 · Ctrl+Z 撤销 · Ctrl+S 另存新版'
    frame.style.height=Math.max(1123,doc.body.scrollHeight+60)+'px'
   }
   for(const part of doc.querySelectorAll('[data-part]')){
    const key=part.dataset.part,node=part.querySelector('.items')||part
    const prefix=node===part?'':(part.querySelector('.cat')?.textContent.trim()||'')+' '
    node.contentEditable='plaintext-only'
    node.spellcheck=false
    const read=()=>prefix+(native?node.textContent.replace(/\s+/g,' ').trim():node.innerText.trim())
    fields.push({key,node,read,initial:read()})
   }
   doc.addEventListener('input',update)
   doc.addEventListener('keydown',e=>{
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();btn('save').click()}
    if(native&&e.key==='Enter')e.preventDefault()
    if(e.key==='Escape'){e.preventDefault();close()}
   })
   for(const cmd of ['undo','redo']){
    btn(cmd).onmousedown=e=>e.preventDefault()
    btn(cmd).onclick=()=>{doc.execCommand(cmd);update()}
   }
   update()
  }catch(e){dlg.close();throw e}
  lock(false)
  async function submitEdit(save){
   if(waiting)return
   if(!save&&paper.hidden){
    preview.hidden=true;paper.hidden=false;btn('preview').textContent='预览 PDF'
    hint.textContent='已回到正文，修改尚未保存。';return
   }
   if(!changed()){hint.textContent='请先点击正文修改文字。';return}
   lock(true)
   hint.textContent='正在本机排版…'
   try{
    const result=await request(save?'Manual':'ManualPreview',{job,version:base,current,edits:edits()})
    if(save){
     if(!result.version)throw Error('请重启工作台再保存。')
     dlg.close()
     await sync()
     await review(job,result.version)
     $('itNotice').textContent='手动修改已另存新版，旧版保留。打招呼消息沿用原稿，请核对。'
    }else{
     preview.replaceChildren(...result.images.map(data=>{const img=new Image();img.src='data:image/png;base64,'+data;return img}))
     paper.hidden=true;preview.hidden=false;btn('preview').textContent='继续编辑'
     hint.textContent='PDF 预览 · 尚未保存'
    }
   }catch(e){if(dlg.open)hint.textContent=e.message;else warn(e)}
   finally{lock(false);btn('undo').disabled=btn('redo').disabled=paper.hidden}
  }
  btn('save').onclick=()=>submitEdit(true)
  btn('preview').onclick=()=>{submitEdit(false);if(!paper.hidden&&!waiting)btn('undo').disabled=btn('redo').disabled=false}
 }
 async function review(job,v){
  const token=++seq
  active=job;version=Number(v);pendingEdit=false
  const r=await request('Read',{job,version})
  if(token!==seq||!visible())return
  shell()
  const x=r.snapshot,row=rows.find(t=>t.job===job)
  const order=r.feedback.layout?.order||{}
  const orderInfo=Object.keys(order).map(k=>({projects:'项目经历',skills:'专业技能',awards:'荣誉与成果',other:'其他项目'})[k]||'项目内要点')
  $('itHead').innerHTML='<div class="reviewHeading"><button id="itBack">‹ 期望投递</button><div class="reviewSummary">'+
   '<div class="reviewTitle"><b>'+esc(x.company)+' · '+esc(x.title)+'</b>'+posting(row||x)+'</div>'+
   '<div class="itTerms">'+workModeTag(row||x)+listingTags(r.terms)+'</div></div></div>'+
   '<div class="reviewTools"><select id="itVersion"  aria-label="简历版本">'+r.history.map((h,i)=>'<option value="'+h.id+'" '+(h.id===version?'selected':'')+'>V'+(r.history.length-i)+' · '+esc(h.stamp.replace('T',' '))+(row.version===h.id?' 当前':'')+'</option>').join('')+'</select>'+(r.feedback.layout?'<button id="itHTML">下载 HTML</button>':'')+'<button class="main" id="itDirect">直接编辑</button><button id="itEditable">下载可编辑稿</button><button id="itPDF">下载 PDF</button><button id="itApplied">转为已投</button><button id="itApprove">仅审核通过</button><button id="itNext" class="main">通过并审核下一份</button>'+closeButton+'</div>'
  let dirty=()=>false
  const discard=()=>pendingEdit||(!dirty()&&!$('itNote')?.value.trim()&&!$('itWhole')?.value.trim())||confirm('有修改尚未保存，放弃修改并继续吗？')
  $('itBack').onclick=()=>{if(discard())open()}
  $('itVersion').onchange=e=>{if(discard())review(job,e.target.value).catch(warn);else e.target.value=version}
  if($('itHTML'))$('itHTML').onclick=()=>exportFile(true)
  $('itDirect').disabled=busy(row)
  $('itDirect').onclick=()=>{
   if(dirty()||$('itWhole').value.trim()||$('itNote').value.trim())return warn(Error('请先处理顺序调整或未提交的修改意见。'))
   directEditor(r,job,version,row.version).catch(warn)
  }
  $('itEditable').onclick=()=>exportFile(false)
  async function exportFile(html){
   try{
    const data=await request('Read',{job,version,html,editable:!html})
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([Uint8Array.from(atob(data.content),c=>c.charCodeAt(0))]))
    a.download=x.company+'-'+x.title+'-V'+v+'.'+data.ext
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
    $('itNotice').textContent=html?'已下载带本版内容和样式的 HTML。':data.ext==='docx'?'已按原 DOCX 段落导出，请核对样式、批注和文档属性。':'已导出 TXT。仅能逐段对应的 DOCX 可沿用原版式。'
   }catch(e){warn(e)}
  }
  $('itPDF').onclick=async()=>{
   try{
    const data=await request('Read',{job,version,download:true})
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([Uint8Array.from(atob(data.pdf),c=>c.charCodeAt(0))],{type:'application/pdf'}))
    a.download=x.company+'-'+x.title+'-V'+v+'.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
   }catch(e){warn(e)}
  }
  async function approve(next){
   if(pendingEdit)return warn(Error('新版生成后再审核。'))
   if(dirty()||$('itWhole').value.trim()||$('itNote').value.trim())return warn(Error('还有未提交的修改，请先保存或清空修改。'))
   const current=version
   const buttons=[$('itApplied'),$('itApprove'),$('itNext'),$('itVersion'),$('itBack')]
   buttons.forEach(b=>b.disabled=true)
   try{
    await sync('Approve',{job,version:current})
    if(active!==job||version!==current)return
    if(!next)return open()
    const i=rows.findIndex(t=>t.job===job)
    const following=rows.slice(i+1).concat(rows.slice(0,i)).filter(t=>t.job!==job&&t.status==='待审核'&&t.version)
    const candidate=following.find(t=>(t.title+' '+t.company).toLowerCase().includes(query.toLowerCase().trim()))
    if(candidate)return await review(candidate.job,candidate.version)
    open()
    $('itNotice').textContent=following.length?'当前搜索范围已审核完，清空搜索可继续。':'当前没有待审核的简历。'
   }catch(e){warn(e)}finally{buttons.forEach(b=>b.disabled=false)}
  }
  $('itApplied').disabled=busy(row)
  $('itApplied').onclick=e=>{
   if(dirty()||$('itWhole').value.trim()||$('itNote').value.trim())return warn(Error('请先保存或清空尚未提交的修改。'))
   return markApplied(row,e.currentTarget)
  }
  $('itApprove').onclick=()=>approve(false)
  $('itNext').onclick=()=>approve(true)
  $('itBody').innerHTML='<div class="itGrid"><div class="itLeft">'+abilityPanel(row.readiness)+'<h3>原始 JD</h3><pre style="max-height:32vh;overflow:auto">'+esc(x.jd)+'</pre>'+
   (r.feedback.source?'<details class="itDiff"><summary>底稿对比 · '+r.changes.length+' 段变动</summary><small>'+esc(r.feedback.name)+'</small>'+(orderInfo.length?'<p>已调整顺序 · '+esc([...new Set(orderInfo)].join('、'))+'</p>':'')+
   (r.feedback.prompt?'<pre>本轮约束 · '+esc(r.feedback.prompt)+'</pre>':'')+
   r.changes.map(c=>'<button data-diff="'+c.part+'">定位第 '+(c.part+1)+' 段</button><pre class="before">原稿\n'+esc(c.before)+'</pre><pre class="after">本版\n'+esc(c.after)+'</pre>').join('')+
   (r.diff.length?'<details><summary>查看源文件文本差异</summary><pre>'+esc(r.diff.join('\n'))+'</pre></details>':'')+'</details>':'<small>历史版本没有底稿快照，重新生成后可对比。</small>')+
   (r.feedback.layout?.body?'<details id="itArrange"><summary>调整顺序与详略</summary><p>选择要互换的两项。整项移动项目时，项目要点会一起移动。可直接改文字，或标记多条交给 AI 精简、展开。</p><div class="arrContent"></div><div class="pbar arrSaveBar"><small id="arrCount"></small><button id="arrSave" class="main">本机另存并预览</button></div></details>':'')+
   '<div class="itEdit"><h3>AI 全文修改</h3><small>以正在查看的版本为底稿，结合 JD 调整全文重点。保留固定信息与模板，并生成新的打招呼消息。</small><textarea id="itWhole" aria-label="全文修改意见" maxlength="2000" rows="4" placeholder="例如，把与岗位最相关的项目放在最前，突出调试方法和个人贡献，其他项目各压缩为一行。"></textarea><button class="main" id="itRewrite">按要求修改全文</button></div>'+
   '<div class="itEdit"><h3>局部修改</h3><small>点选右侧 PDF 段落，或在下方选择。只重写这一段，另存新版本。</small><select id="itPart" aria-label="修改段落">'+r.blocks.map((b,i)=>'<option value="'+i+'">'+(i+1)+' · '+esc(b.slice(0,32))+'</option>').join('')+'</select><pre id="itOriginal"></pre>'+
   '<textarea id="itNote" maxlength="1600" rows="3" placeholder="例如：精简到两行，保留测试方法和原始数字"></textarea><button class="main" id="itRevise">只修改这一段</button></div>'+
   '<h3>打招呼消息</h3><textarea id="itGreeting" rows="4" readonly>'+esc(r.greeting)+'</textarea><button id="itCopy">复制消息</button>'+
   (r.feedback.note?'<p>本版修改意见 · '+esc(r.feedback.note)+'</p>':'')+'</div>'+
   '<div class="itRight"><div class="pbar" style="margin-bottom:12px"><b>简历 PDF · '+r.images.length+' 页</b><small>'+esc(r.feedback.layout?.name||'基础文字版')+' · '+esc(r.model)+' · 请核实经历与数字</small></div>'+
   r.images.map((img,page)=>'<div class="itSheet"><img alt="简历 PDF 第 '+(page+1)+' 页" src="data:image/png;base64,'+img+'">'+r.regions.filter(t=>t[1]===page).map(([i,_,a,b])=>'<button data-part="'+i+'" aria-label="选中第 '+(i+1)+' 段" style="top:'+a/8.42+'%;height:'+(b-a)/8.42+'%"></button>').join('')+'</div>').join('')+'</div></div>'
  function selectPart(i){
   $('itPart').value=i;$('itOriginal').textContent=r.blocks[i]
   const fixed=r.feedback.layout?.body&&!r.feedback.layout.editable.includes(Number(i))
   $('itNote').hidden=!!fixed
   $('itRevise').disabled=!!fixed
   $('itRevise').textContent=fixed?(Number(i)===0?'页眉自动排版，原版四格页眉按岗位填写求职方向':'原版固定内容，请选项目、技能或成果'):'只修改这一段'
   box.querySelectorAll('[data-part]').forEach(el=>el.classList.toggle('picked',el.dataset.part===String(i)))
  }
  dirty=reviewEditor(r,job,selectPart)
  box.querySelectorAll('[data-diff]').forEach(el=>el.onclick=()=>{
   selectPart(el.dataset.diff)
   box.querySelector('[data-part="'+el.dataset.diff+'"]')?.scrollIntoView({block:'center'})
   $('itNote').focus()
  })
  $('itPart').onchange=e=>selectPart(e.target.value)
  box.querySelectorAll('[data-part]').forEach(el=>el.onclick=()=>{selectPart(el.dataset.part);$('itNote').focus()})
  selectPart(r.feedback.part??r.feedback.layout?.editable?.[0]??Math.min(1,r.blocks.length-1))
  if(r.feedback.part==null)box.querySelectorAll('[data-part]').forEach(el=>el.classList.remove('picked'))
  $('itCopy').onclick=async e=>{
   try{await navigator.clipboard.writeText(r.greeting);e.target.textContent='已复制'}catch{$('itGreeting').select()}
  }
  $('itRewrite').disabled=busy(row)
  $('itRewrite').onclick=async e=>{
   const note=$('itWhole').value.trim()
   if(!note)return $('itWhole').focus()
   if(dirty()||$('itNote').value.trim())return warn(Error('请先处理顺序、详略或局部修改意见。'))
   if(['api','codex','openai'].includes(provider)&&!confirm('将向所选服务发送岗位信息、本版可编辑段落、项目标题、分组顺序和提示词。另存新版并更新打招呼消息，继续吗？'))return
   e.target.disabled=true
   try{await sync('Revise',{job,version,provider,whole:true,note})}
   catch(err){warn(err)}
   finally{e.target.disabled=pendingEdit}
  }
  $('itRevise').onclick=async e=>{
   if($('itWhole').value.trim())return warn(Error('全文修改意见尚未提交，请先处理或清空。'))
   if(dirty())return warn(Error('请先保存顺序与详略的调整。'))
   const note=$('itNote').value.trim()
   if(!note)return $('itNote').focus()
   if(['api','codex','openai'].includes(provider)&&!confirm('将向所选外部服务 发送 JD、选中段落、本版提示词和修改意见。继续吗？'))return
   try{
    e.target.disabled=true
    await sync('Revise',{job,version,provider,part:Number($('itPart').value),note})
   }catch(err){warn(err)}finally{e.target.disabled=false}
  }
  pendingEdit=busy(row)
  if($('itArrange'))$('itArrange').inert=pendingEdit
  $('itNotice').textContent=row.error||(pendingEdit?'正在修改简历，关闭页面后仍会继续。':'')
 }
 function start(){
  if(!D)return setTimeout(start,100)
  if(location.hash==='#intent')open();else sync().catch(()=>{})
 }
 setTimeout(start,0)
 async function customize(){
  if(!has(selected))await toggle()
  open()
 }
 return {locked:()=>config.locked,customize,open,toggle,button,entry,updateButtons,sync,leave,back,nav}
})()


const preferenceUI=(()=>{
 const esc=safeText
 const modal=document.createElement('dialog')
 modal.id='prefsPanel'
 document.body.append(modal)
 const style=document.createElement('style')
 style.textContent=`
 #prefsPanel{width:660px;max-width:94vw;max-height:88vh;border:1px solid #cbdad5;border-radius:8px;padding:20px;color:#17382f;line-height:1.65}
 #prefsPanel::backdrop{background:#152c263f}
 #prefsPanel h2{margin:0;font-size:20px}
 #prefsPanel small{display:block;color:#526962;line-height:1.7;font-size:13px}
 #prefsPanel .prefLine{padding:10px 0;border-top:1px solid #d6e2dc}
 #prefsPanel input:not([type=checkbox]),#prefsPanel select{width:100%;margin:4px 0 12px;box-sizing:border-box;font:inherit;padding:8px;border:1px solid #b6cdc4;border-radius:5px}
 #prefsPanel input[type=checkbox]{width:auto;display:inline;margin:0 6px 0 0}
 #prefsPanel [hidden]{display:none}
 #prefsPanel .pbar{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:12px}
 .fitBlock>details+details{border-top:1px solid #d6e5df;margin-top:9px;padding-top:9px}
 .fitBlock>details[open]>summary{margin-bottom:10px}
 .jobMeta .ratingPair{flex-wrap:wrap;max-width:100%;justify-content:flex-end}
 .jobMeta .riskPair{display:inline-flex;gap:5px;flex-wrap:wrap}
 .jobMeta .risk.delay{color:#4d5185;background:#f4f4fc;border-color:#d8d8ee}
 .jobMeta .risk{color:#556964;border:1px solid #cddbd7;background:#f5f8f7;font-size:12px;padding:3px 6px;border-radius:5px}
 .jobMeta .risk.low{color:#214e9a;background:#eff5ff;border-color:#b6cef5}
 .jobMeta .risk.high{color:#913c2c;background:#fff0ea;border-color:#eab5a3}
 .jobMeta .risk.mid{color:#775413;background:#fff9e8;border-color:#e6d6ab}
 `
 document.head.append(style)
 const api=(op,data={})=>localAPI({action:'portfolio',op,...data})
 function show(title,html){
  modal.innerHTML='<div class="pbar"><h2>'+title+'</h2><button id="prefClose">关闭</button></div>'+html
  $('prefClose').onclick=()=>modal.close()
  if(!modal.open)modal.showModal()
 }
 function risk(id){
  const r=D.risks?.[id]
  const level=r?.protected?'保留':r?.level||'待学'
  const title=r?r.label+' · 排除 '+r.count+' 条，正向 '+r.positive+' 条'+(r.protected?' · 已保护':''):'同类手动排除记录不足两条'
  const h=D.preferences?.predictions?.[id],valid=h?.rate!=null
  const rate=valid?Math.min(1,Math.max(0,Number(h.rate)/100)):0
  const tone=valid?'color:rgb('+Math.round(25+150*rate)+',54,'+Math.round(172-132*rate)+');background:rgb('+Math.round(232+23*rate)+',240,'+Math.round(255-23*rate)+');border-color:currentColor':'color:#606c72;background:#f3f5f6;border-color:#dce1e3'
  const hint=valid?h.label+' · 同类 '+h.examples+' 条中暂缓 '+h.held+' 条，整体暂缓 '+D.preferences.delay.baseline+'%，小样本向整体比例调整':'同类已处理岗位不足 3 条'
  const a=jobRank.readiness(id)||{label:'待核',tone:'',reason:'请先核对岗位要求和个人资料。'}
  return '<span class="riskPair"><span class="risk ability '+a.tone+'" title="'+esc('胜任可能性 · '+a.label+'。'+a.reason)+'">胜任风险 · '+a.risk+'</span><span class="risk '+(level==='高'?'high':level==='中'?'mid':'')+'" title="'+esc(title)+'">排除风险 · '+level+'</span><span class="risk delay" style="'+tone+'" title="'+esc(hint)+'">暂缓 '+(valid?h.rate+'%':'待学')+'</span></span>'
 }
 function compareDelay(a,b){
  const vals=D.preferences?.predictions||{}
  return (vals[b.id]?.rate??-1)-(vals[a.id]?.rate??-1)||jobRank.compare(a,b)
 }
 function delayDetail(id){
  const h=D.preferences?.predictions?.[id],s=D.preferences?.delay
  if(h?.rate==null)return '<small>暂缓倾向 · 同类已处理岗位不足 3 条，暂不估算。</small>'
  return '<small>暂缓估计 '+h.rate+'% · 整体 '+s.baseline+'% · '+esc(h.label)+'，同类 '+h.examples+' 条中暂缓 '+h.held+' 条。此项不影响推荐分或自动排除。</small>'

 }
 function open(){
  const p=D.preferences
  if(!p)return
  show('排除偏好','<div class="pbar"><b>手动排除 '+p.samples+' 条 · 自动移出 '+p.automatic+' 条</b><button id="prefAuto">'+(p.enabled?'关闭自动排除':'开启自动排除')+'</button></div>'+
   '<p>暂缓记录 · '+p.delay.held+' / '+p.delay.count+' 条，整体暂缓率 '+(p.delay.baseline??0)+'%。按同方向、出勤和薪资区间比较，优先使用满足 3 条的细分组，加入 3 条整体平均样本平滑估计。只统计有明确操作的岗位，每个岗位按最近决定计一次。</p>'+
   '<small>按手动排除记录学习，每次刷新重算。下方是相关性，无法确认你当时排除的原因。收藏、期望投递、投递和恢复记录优先保留。自动移出的岗位可以在排除记录中恢复。</small>'+
   '<p>自动排除需要同时满足方向和具体条件、手动排除至少 5 条且来自 3 家企业、同类排除占比至少 80%，且没有正向反例。</p>'+
   (p.rules.map(r=>'<div class="prefLine"><b>'+esc(r.label)+'</b>　'+(r.auto?'自动排除':'风险 · '+r.level)+'<small>已排除 '+r.count+' 条 · '+r.firms+' 家企业 · 正向反例 '+r.positive+' 条</small></div>').join('')||'手动排除同类岗位两次后开始显示规律。'))
  $('prefAuto').onclick=async()=>{
   await api('prefToggle',{enabled:!p.enabled})
   await reload();open()
  }
 }
 async function models(){
  let cfg
  try{cfg=await api('modelList')}catch{return alert('模型配置读取失败，请刷新工作台。')}
  const search=await api('jobSearchConfig')
  show('模型设置','<h3>公开岗位搜索</h3><label>检索服务<select id="searchType"><option value="codex">ChatGPT 官方订阅 · Codex</option><option value="openai">OpenAI API · 单独计费</option></select></label>'+
   '<small>'+(search.signed?'ChatGPT 已登录 · Codex CLI':'请在终端运行 codex login 并使用 ChatGPT 登录')+'。仅检索公开职位，不上传简历、投递记录或住址。官网直连独立运行。</small>'+
   '<label id="searchKeyBox">OpenAI API 密钥<input type="password" autocomplete="new-password" id="searchKey" placeholder="'+(search.hasKey?'已配置，留空沿用':'仅在本机服务运行期间保留')+'"></label>'+
   '<div class="pbar"><button id="searchSave">保存搜索设置</button><span id="searchStatus" role="status"></span></div>'+
   '<p><a href="https://chatgpt.com/codex/settings/usage" target="_blank" rel="noreferrer">ChatGPT 用量 ↗</a>　<a href="https://platform.openai.com/usage" target="_blank" rel="noreferrer">API 用量 ↗</a></p>'+
   '<hr><h3>简历与个人评价</h3><small>'+(intentUI.locked()?'简历和打招呼消息已锁定 Codex，以下设置仅用于个人 AI 精简评价。':'批量定制、局部修改、打招呼消息和个人 AI 精简评价。')+'</small>'+
   '<label>服务<select id="modelType"><option value="ollama">Ollama · 本机</option><option value="codex">ChatGPT 官方订阅 · Codex</option><option value="openai">OpenAI API · 单独计费</option><option value="local">其他本机模型 · OpenAI 兼容</option><option value="api">自定义 API · OpenAI 兼容</option></select></label>'+
   '<label id="localNames">已安装的文本模型<select id="ollamaName"><option value="">自动选择</option>'+[...new Set([...cfg.available,...(cfg.provider==='ollama'&&cfg.model?[cfg.model]:[])])].map(n=>'<option>'+esc(n)+'</option>').join('')+'</select></label>'+
   '<div id="modelCustom"><label>API 基础地址<input id="modelURL" type="url" autocomplete="off"></label><label>模型名称<input id="modelName" autocomplete="off"></label><label>密钥 · 仅本次服务运行期间有效<input id="modelKey" type="password" autocomplete="new-password" placeholder="'+(cfg.hasToken?'已配置，留空保持不变':'本地服务可留空')+'"></label><label><input id="modelForget" type="checkbox">清除已配置密钥</label></div>'+
   '<p id="modelConsent" style="color:#8d420f"><label><input type="checkbox" id="modelAgree">我同意所选外部服务接收生成所需的岗位说明、简历片段、已确认项目证据、反馈或技能标签。内容可能含个人信息。原始附件、位置、聊天与数据库不会发送。</label></p>'+
   '<small id="modelTip"></small><div class="pbar" style="margin-top:14px"><button id="modelTest">测试已保存的配置</button><button id="modelSave" class="main">保存模型设置</button></div><p id="modelResult" role="status"></p><hr><small>其他官方订阅 · 手动打开，不会自动传送资料</small><a href="https://claude.ai/new" target="_blank" rel="noreferrer">Claude ↗</a>　<a href="https://gemini.google.com/app" target="_blank" rel="noreferrer">Gemini ↗</a>')
  $('searchType').value=search.search
  $('searchType').onchange=()=>{$('searchKeyBox').hidden=$('searchType').value!=='openai'}
  $('searchType').onchange()
  $('searchSave').onclick=async()=>{
   const r=await api('jobSearchConfig',{search:$('searchType').value,keyText:$('searchKey').value})
   $('searchStatus').textContent=r.problem||'已保存，下次检索生效'
   if(!r.problem){$('searchKey').value='';await reload()}
  }
  const type=$('modelType')
  type.value=cfg.provider
  $('ollamaName').value=cfg.provider==='ollama'?cfg.model:''
  $('modelURL').value=cfg.endpoint
  $('modelName').value=cfg.provider==='ollama'?'':cfg.model
  function display(){
   const ollama=type.value==='ollama',remote=['api','codex','openai'].includes(type.value)
   $('localNames').hidden=!ollama;$('modelCustom').hidden=ollama||['openai','codex'].includes(type.value);$('modelConsent').hidden=!remote
   $('modelURL').placeholder=remote?'https://api.example.invalid/v1':'http://127.0.0.1:1234/v1'
   $('modelTip').textContent=ollama?'只调用本机已安装模型。':remote?'仅在确认后向所选服务发送所需内容。ChatGPT 订阅与 API 分开计费。':'支持 LM Studio、llama.cpp 等本机兼容服务。请自行确认服务仅本机推理。'
  }
  type.onchange=()=>{$('modelURL').value='';$('modelKey').value='';$('modelAgree').checked=false;display()}
  display()
  async function run(save){
   $('modelResult').textContent='处理中…'
   try{
    const r=await api(save?'modelSave':'modelTest',save?{provider:type.value,model:type.value==='ollama'?$('ollamaName').value:$('modelName').value,endpoint:$('modelURL').value,token:$('modelKey').value,forget:$('modelForget').checked,consent:$('modelAgree').checked}:{})
    if(!r.problem&&save){$('modelKey').value='';$('modelForget').checked=false;$('modelKey').placeholder=r.hasToken?'已配置，留空保持不变':'未配置';await reload()}
    $('modelResult').textContent=r.problem||r.message||'已保存，下一次生成生效。'
   }catch{$('modelResult').textContent='操作失败，请核对模型配置。'}
  }
  $('modelTest').onclick=()=>run(false);$('modelSave').onclick=()=>run(true)
 }
 modal.onclose=()=>{modal.innerHTML=''}
 return {risk,open,models,compareDelay,delayDetail}
})()


const holdUI=(()=>{
 const esc=safeText
 function open(){
  const rows=Object.entries(D.held||{})
  localDialog.style.width='min(810px,94vw)'
  localDialog.addEventListener('close',()=>{localDialog.style.width=''},{once:true})
  localShow('暂缓岗位 · '+rows.length,'<small>暂缓不计入排除。岗位信息为暂缓时的快照，请在投递前核实是否仍在招。</small>'+
   (rows.map(([id,x],i)=>'<section style="padding:16px 0;border-bottom:1px solid #d6e4dd"><b>'+esc(x.company)+' · '+esc(x.title)+'</b><p>'+esc(x.stamp)+'</p>'+abilityPanel(D.portfolio.heldReadiness?.[id])+'<details><summary>查看原始 JD</summary><p style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(x.jd||'暂无原始描述')+'</p></details><div class="pbar" style="margin-top:10px"><button data-restore="'+i+'">恢复到候选</button><button class="main" data-move="'+i+'">转入期望投递</button></div></section>').join('')||'<p>还没有暂缓的岗位。</p>'))
  for(const b of localDialog.querySelectorAll('[data-restore],[data-move]')){
   b.onclick=async()=>{
    const move=b.dataset.move!==undefined,job=rows[Number(b.dataset.move??b.dataset.restore)][0]
    try{
     await localAPI({action:'portfolio',op:move?'holdMove':'holdRestore',job})
     await reload();await intentUI.sync()
     if(!move&&!(Array.isArray(D.jobs)?D.jobs.some(x=>x.id===job):D.jobs[job]))alert('来源已不在当前候选库，请核实岗位是否仍在招。')
     open()
    }catch{alert('操作未完成，请刷新后重试。')}
   }
  }
 }
 async function add(){
  const job=selected,x=Array.isArray(D.jobs)?D.jobs.find(r=>r.id===job):D.jobs[job]
  if(!x)return
  try{
   const r=await localAPI({action:'portfolio',op:'holdAdd',job,item:{company:x.company,title:x.title,jd:x.jd,url:x.url,titleOnly:x.titleOnly}})
   if(r.problem)return alert(r.problem)
   selected='';await reload();await intentUI.sync()
  }catch{alert('暂缓未完成，请刷新后重试。')}
 }
 return {open,add}
})()
