const localDialog=document.createElement('dialog')
document.body.append(localDialog)
const safeText=t=>String(t??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
function localShow(title,html){
 localDialog.innerHTML='<div style="display:flex;justify-content:space-between;align-items:center"><h2>'+title+'</h2><button onclick="localDialog.close()">关闭</button></div>'+html
 if(!localDialog.open)localDialog.showModal()
}
let streetAssets
function loadStreetMap(){
 function asset(name){
  return new Promise((resolve,reject)=>{
   const css=name.endsWith('.css'),el=document.createElement(css?'link':'script')
   if(css){el.rel='stylesheet';el.href='/map/'+name}else el.src='/map/'+name
   el.onload=resolve;el.onerror=reject;document.head.append(el)
  })
 }
 return streetAssets??=(async()=>{
  await Promise.all([asset('leaflet.css'),asset('leaflet.js')])
  const [index]=await Promise.all([fetch('/map/places').then(r=>r.json()),asset('protomaps.js')])
  return index
 })().catch(e=>{streetAssets=null;throw e})
}
function streetLayer(p){
 const paintRules=[],labelRules=[]
 function rule(k,minzoom,symbolizer){
  return {dataLayer:'city',minzoom,filter:(z,f)=>k.includes(f.props.k),symbolizer}
 }
 for(const [k,fill,min] of [['block','#eae8e3',13],['green','#c9e6cd',10],['water','#aad8ee',10],['building','#d9d6d1',15]]){
  paintRules.push(rule([k],min,new p.PolygonSymbolizer({fill})))
 }
 for(const [k,color,width,min] of [['river','#aad8ee',3,10],['rail','#b7aebf',2,12],['path','#fff',1,15],['lane','#fff',3,15],['street','#fff',5,13],['secondary','#fff',7,12],['primary','#ffdfa0',9,10],['major','#f8c477',11,10]]){
  paintRules.push(rule([k],min,new p.LineSymbolizer({color,width:z=>Math.max(1,width*2**((z-15)*0.42))})))
 }
 for(const [k,fill,size,min,line] of [
  [['station'],'#075ea6',14,12,false],[['place'],'#354751',15,10,false],
  [['primary','major','secondary'],'#72573c',12,12,true],[['street','lane'],'#586267',12,15,true],
  [['poi'],'#485958',12,15,false],[['building','block','green'],'#52645f',12,16,false]
 ]){
  const Label=line?p.LineLabelSymbolizer:p.CenteredTextSymbolizer
  labelRules.push(rule(k,min,new Label({labelProps:['n'],font:size+'px "Microsoft YaHei",sans-serif',fill,stroke:'#fff',width:2})))
 }
 return p.leafletLayer({url:location.origin+'/map/{z}/{x}/{y}.pbf',maxDataZoom:13,levelDiff:2,paintRules,labelRules,
  attribution:'© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>'})
}
async function homeMap(){
 const def=[116.39745,39.90918]
 let point=def,map
 try{
  const saved=JSON.parse(localStorage.homePoint)
  if(Array.isArray(saved)&&saved.length===2&&saved.every(Number.isFinite))point=saved
 }catch{}
 localDialog.style.width='min(920px,94vw)'
 localShow('我的位置',`
 <style>
 #homeStreet{height:clamp(250px,53vh,560px);background:#f4f2ee;border:1px solid #c7d6ce;border-radius:6px;margin:12px 0;cursor:crosshair}
 #homeStreet .leaflet-control a{box-sizing:content-box;padding:0}
 #homeStreet .homePin{border:3px solid white;background:#00735e;border-radius:50% 50% 50% 0;transform:rotate(-45deg);width:24px;height:24px;box-shadow:0 2px 6px #132d3266;box-sizing:border-box}
 #homeStreet .homePin:after{content:'';display:block;background:white;border-radius:50%;width:8px;height:8px;margin:5px}
 .homeTools{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
 .homeTools button{white-space:nowrap}
 .homeTools #station{flex:1;min-width:120px;margin:0}
 #coords{margin-right:auto;font-size:13px;color:#425f58}
 #mapinfo{display:block;margin:8px 0;color:#526b64}
 </style>
 <div class="homeTools"><input id="station" list="stations" aria-label="搜索北京地点" placeholder="搜索北京地铁站、道路、小区或地标"><datalist id="stations"></datalist><button id="locate" disabled>定位</button><button id="recenter" disabled>回到选点</button></div>
 <small id="mapinfo" role="status">正在载入北京离线地图…</small>
 <div id="homeStreet" aria-label="北京地图"></div>
 <div class="homeTools"><span id="coords"></span><button id="resetPoint">恢复天安门</button><button class="main" id="keep">保存位置</button></div>`)
 const container=$('homeStreet'),input=$('station'),info=$('mapinfo')
 localDialog.addEventListener('close',()=>{map?.remove();localDialog.style.width=''},{once:true})
 const display=()=>{$('coords').textContent=point.map(v=>v.toFixed(6)).join(', ')+' · GCJ-02'}
 display()
 $('keep').onclick=()=>{localStorage.homePoint=JSON.stringify(point);localDialog.close();reload()}
 $('resetPoint').onclick=()=>{point=def;display()}
 try{
  const places=await loadStreetMap()
  if(!container.isConnected||!localDialog.open)return
  const latlng=()=>[point[1],point[0]]
  map=L.map(container,{minZoom:10,maxZoom:19,maxBounds:[[39.35,115.35],[41.1,117.6]],maxBoundsViscosity:1}).setView(latlng(),16)
  streetLayer(protomapsL).addTo(map)
  const marker=L.marker(latlng(),{draggable:true,title:'拖动调整选点',icon:L.divIcon({className:'homeMarker',html:'<div class="homePin"></div>',iconSize:[24,30],iconAnchor:[12,29]})}).addTo(map)
  const help='北京离线地图 · 点击地图或拖动图钉微调，保存后仅当前浏览器可用。'
  info.textContent=help
  function select(lng,lat,focus=false){
   point=[lng,lat];display();marker.setLatLng(latlng());info.textContent=help
   if(focus)map.setView(latlng(),16,{animate:false})
  }
  map.on('click',e=>select(e.latlng.lng,e.latlng.lat))
  marker.on('dragend',()=>{const p=marker.getLatLng();select(p.lng,p.lat)})
  $('resetPoint').onclick=()=>{input.value='';select(...def,true)}
  $('recenter').disabled=$('locate').disabled=false
  $('recenter').onclick=()=>map.panTo(latlng())
  const choices=new Map()
  function suggest(){
   const q=input.value.trim().toLowerCase()
   choices.clear()
   for(const r of places){
    if(!r[0].toLowerCase().includes(q))continue
    const key=choices.has(r[0])?r[0]+' · '+r[1].toFixed(3)+', '+r[2].toFixed(3):r[0]
    choices.set(key,r)
    if(choices.size>=30)break
   }
   $('stations').replaceChildren(...[...choices.keys()].map(k=>new Option(k,k)))
  }
  input.oninput=()=>{if(!choices.has(input.value))suggest()}
  suggest()
  $('locate').onclick=()=>{
   const q=input.value.trim()
   const match=q&&(choices.get(q)||places.find(r=>r[0]===q)||choices.values().next().value)
   if(!match){info.textContent='请输入北京地点名称，或直接点击地图选点。';return}
   input.value=match[0];select(match[1],match[2],true)
  }
  input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('locate').click()}}
 }catch(e){
  if(!container.isConnected)return
  info.textContent='离线地图尚未安装或加载失败。请按 README 安装北京地图，也可直接填写 GCJ-02 经纬度。'
  container.style.height='auto'
  container.innerHTML='<label>经度<input type="number" id="homeLng" step="any"></label><label>纬度<input type="number" id="homeLat" step="any"></label>'
  const fill=()=>{[$('homeLng').value,$('homeLat').value]=point;display();$('keep').disabled=false}
  fill()
  $('resetPoint').onclick=()=>{point=def;fill()}
  container.oninput=()=>{
   const x=$('homeLng').valueAsNumber,y=$('homeLat').valueAsNumber
   $('keep').disabled=!(Math.abs(x)<=180&&Math.abs(y)<=90)
   if(!$('keep').disabled){point=[x,y];display()}
  }
 }
}
async function syncPanel(){
 localShow('实习僧同步','<p>在工作台专用 Chrome 窗口登录，保留「投递记录」页，每 15 分钟重查。关闭窗口可结束同步。</p><label><input style="width:auto;display:inline" type="checkbox" id="withChat"> 同步另一个标签页中已打开、能唯一匹配岗位的聊天正文</label><p>只保留最近可见文本，不主动打开会话或发送消息。登录状态和记录保存在本机。</p><div id="switchSync"></div><p id="syncMsg"></p><div id="syncRows"></div>')
 const msg=$('syncMsg')
 async function check(action='info'){
   if(!msg.isConnected||!localDialog.open)return
   try{
     const res=await localAPI({action,chat:$('withChat').checked})
     if(!msg.isConnected)return
     msg.textContent=res.message+' · 累计 '+res.rows.length+' 个岗位'
     $('withChat').disabled=res.running
     $('switchSync').innerHTML='<button class="main">'+(res.running?'停止同步':'启动同步')+'</button>'
     $('switchSync').firstChild.onclick=()=>check(res.running?'stop':'start')
     $('syncRows').innerHTML=res.rows.map(r=>'<p>'+safeText(r.company+' · '+r.title+' / '+r.status)+'<small>'+safeText(r.stamp)+(r.chat_time?' · 聊天更新 '+safeText(r.chat_time):' · 暂无可匹配聊天')+'</small>'+(r.chat_time?'<button data-chat="'+safeText(r.code)+'">查看聊天</button>':'')+'</p>').join('')
     $('syncRows').onclick=async e=>{
       const code=e.target.dataset.chat
       if(code){const body=(await localAPI({action:'chat',code})).body;localShow('本机聊天快照','<pre style="white-space:pre-wrap">'+safeText(body)+'</pre><button onclick="syncPanel()">返回同步</button>')}
     }
   }catch{msg.textContent='同步服务不可用'}
 }
 await check()
 const tick=setInterval(()=>{if(localDialog.open&&msg.isConnected)check();else clearInterval(tick)},5000)
 localDialog.onclose=()=>{clearInterval(tick);reload()}
}
async function openSxsOptions(fixedCity=''){
 const call=(op,extra={})=>localAPI({action:'sxs'+op,...extra})
 let r
 try{r=await call('Options')}catch(e){alert(e.message);return}
 localDialog.style.width='min(690px,94vw)'
 localShow('实习僧找岗',`
 <style>
 #sxsForm{display:grid;gap:14px;font-size:14px;line-height:1.6}
 #sxsForm small{color:#536e66;font-size:13px}
 #sxsForm label{display:block;margin:0;min-width:0}
 #sxsForm textarea,#sxsForm input:not([type=checkbox]){display:block;width:100%;box-sizing:border-box;margin:5px 0 0;padding:9px;border:1px solid #bdd0c9;border-radius:5px;font:inherit}
 #sxsForm input[type=checkbox]{display:inline-block;width:auto;margin:0 5px 0 0}
 #sxsForm .settingsLine{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
 #sxsForm .settingsLine button{padding:6px 10px}
 #sxsForm .numRow{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:12px}
 #sxsForm .recPanel{background:#f2f7f5;border:1px solid #dae7e2;padding:12px;display:grid;gap:8px;border-radius:5px}
 #sxsForm footer{display:flex;gap:9px;padding-top:12px;border-top:1px solid #dae7e2;align-items:center;flex-wrap:wrap}
 </style>
 <form id="sxsForm">
 <div><div class="settingsLine"><b>搜索关键词</b><small id="sxsWordCount" style="flex:1"></small><button type="button" id="sxsExtend">补充嵌入式方向</button><button type="button" id="sxsReset">恢复默认</button></div>
 <textarea id="sxsWords" aria-label="搜索关键词" rows="3" placeholder="用换行、逗号或顿号分隔。英文短语可保留空格。"></textarea><small>每行一个，也可以用逗号、顿号分隔。最多 100 个。</small></div>
 <div class="numRow"><label>城市<input id="sxsCity" required maxlength="20"></label><label>起始页<input id="sxsStart" required type="number" min="1" max="999"></label><label>每词搜索页数<input id="sxsPages" required type="number" min="1" max="50"></label><label>每词核验上限<input id="sxsLimit" required type="number" min="1" max="300"></label></div>
 <div><label><input type="checkbox" id="sxsFresh">优先核验没入库的链接</label><small id="sxsEstimate"></small><br><small>每次从设置的起始页开始。已投企业的其他岗位不会进入候选。</small></div>
 <div class="recPanel"><label><input type="checkbox" id="sxsPersonal"><b>加入实习僧个性化推荐</b>　<span id="sxsPool"></span></label>
 <small>在工作台专用 Chrome 窗口登录，打开「为你推荐」等栏目。自动读取可见推荐卡片的职位链接，未识别时可手动读取当前页的全部可见职位。仅链接存到本机，开始找岗时再核验。</small>
 <div class="settingsLine"><button type="button" id="sxsOpen">打开 Chrome 推荐窗口</button><button type="button" id="sxsCapture">读取当前页职位</button><button type="button" id="sxsForget">清空链接</button></div>
 <small role="status" id="sxsRecStatus"></small></div>
 <footer><span id="sxsMsg" style="flex:1" role="status"></span><button type="button" id="sxsStore">保存设置</button><button class="main" type="submit" id="sxsLaunch">保存并找岗</button></footer></form>`)
 const el=k=>document.getElementById('sxs'+k)
 const form=el('Form')
 function words(){return [...new Set(el('Words').value.split(/[，、,；;\n]+/).map(w=>w.trim()).filter(Boolean))]}
 function values(){return {city:el('City').value.trim(),keywords:words(),start:+el('Start').value,pages:+el('Pages').value,limit:+el('Limit').value,fresh:el('Fresh').checked,personal:el('Personal').checked}}
 function estimate(){
  const v=values(),n=v.keywords.length
  el('WordCount').textContent=n+' 个'
  el('Estimate').textContent='第 '+v.start+' 至 '+(v.start+v.pages-1)+' 页，关键词最多核验 '+(n*v.limit)+' 条'+(v.personal?'，推荐池另核验最多 '+Math.min(v.limit,r.count)+' 条。':'。')
 }
 function load(v){
  el('City').value=fixedCity||v.city;el('City').readOnly=!!fixedCity
  el('Words').value=v.keywords.join('、')
  for(const k of ['Start','Pages','Limit'])el(k).value=v[k.toLowerCase()]
  for(const k of ['Fresh','Personal'])el(k).checked=v[k.toLowerCase()]
  estimate()
 }
 function status(result){
  if(!form.isConnected)return
  if(result.problem){el('Msg').textContent=result.problem;return}
  r=result
  el('Pool').textContent=r.count+' 条链接'
  el('RecStatus').textContent=r.message||'尚未读取推荐。'
  el('Open').textContent=r.reading?'停止推荐读取':'打开 Chrome 推荐窗口'
  el('Capture').disabled=!r.running
  el('Forget').disabled=r.reading||!r.count
  estimate()
 }
 load(r.settings);status(r)
 form.oninput=()=>{el('Msg').textContent='修改尚未保存';estimate()}
 el('Reset').onclick=()=>{load(r.defaults);form.oninput()}
 el('Extend').onclick=()=>{
  el('Words').value=[...new Set([...words(),'嵌入式软件','嵌入式开发','单片机','固件','MCU','驱动开发','物联网','智能硬件','软硬件','传感器','图像处理','数据采集','测控','工业视觉'])].join('、')
  form.oninput()
 }
 async function manage(op){
  try{status(await call(op))}catch(e){if(form.isConnected)el('Msg').textContent=e.message}
 }
 el('Open').onclick=()=>manage(r.reading?'Close':'Open')
 el('Capture').onclick=()=>manage('Capture')
 el('Forget').onclick=()=>{if(confirm('仅清空推荐池链接，保留已入库岗位？'))manage('Forget')}
 const timer=setInterval(()=>{if(form.isConnected&&localDialog.open){if(r.reading)manage('Options')}else clearInterval(timer)},2500)
 localDialog.addEventListener('close',()=>{clearInterval(timer);localDialog.style.width=''},{once:true})
 async function save(launch){
  if(!form.reportValidity())return
  const settings=values()
  if(launch&&!settings.keywords.length&&!(settings.personal&&r.count)){el('Msg').textContent='请添加关键词或先读取推荐链接。';return}
  try{
   el('Store').disabled=el('Launch').disabled=true
   const res=await call('Save',{settings})
   if(res.problem){el('Msg').textContent=res.problem;return}
   el('Msg').textContent='已保存在本机'
   if(!launch)return
   localDialog.close()
   if(fixedCity)await task('sxsSearch')
   else await submit({action:'sxsSearch'})
  }catch(e){if(form.isConnected)el('Msg').textContent=e.message}
  finally{if(form.isConnected)el('Store').disabled=el('Launch').disabled=false}
 }
 el('Store').onclick=()=>save(false)
 form.onsubmit=e=>{e.preventDefault();save(true)}
}
