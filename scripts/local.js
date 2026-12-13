const localDialog=document.createElement('dialog')
document.body.append(localDialog)
const safeText=t=>String(t??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
function localShow(title,html){
 localDialog.innerHTML='<div style="display:flex;justify-content:space-between;align-items:center"><h2>'+title+'</h2><button onclick="localDialog.close()">关闭</button></div>'+html
 if(!localDialog.open)localDialog.showModal()
}
async function homeMap(){
 const def=[116.39745,39.90918],home=JSON.parse(localStorage.homePoint||'null')
 let point=home||def,center=point,scale=1450,lines=JSON.parse(localStorage.metroLines||'[]')
 localShow('我的位置','<p>默认天安门 · 点击选点，拖动平移，滚轮缩放。坐标仅保存到当前浏览器。</p><div style="display:flex;gap:6px"><input id="station" list="stations" placeholder="搜索北京地铁站"><datalist id="stations"></datalist><button id="locate">定位</button><button id="closer">＋</button><button id="farther">−</button></div><canvas width="960" height="540" style="width:100%;touch-action:none;cursor:crosshair;margin:12px 0"></canvas><small id="mapinfo">正在读取北京地铁站点…</small><p id="coords"></p><button class="main" id="keep">保存位置</button> <button id="resetPoint">恢复天安门</button>')
 const c=localDialog.querySelector('canvas'),ctx=c.getContext('2d')
 function drawMap(){
   const x=v=>480+(v-center[0])*scale,y=v=>270-(v-center[1])*scale*1.3
   ctx.fillStyle='#f5f7f3';ctx.fillRect(0,0,960,540)
   ctx.lineWidth=4
   lines.forEach((line,i)=>{
     ctx.strokeStyle=['#8db9b7','#e8ac83','#b6b4d4','#9bc290','#8db5d3'][i%5]
     ctx.beginPath();for(const [,a,b] of line)ctx.lineTo(x(a),y(b));ctx.stroke()
   })
   const labels=[]
   ctx.font='18px sans-serif'
   for(const [name,a,b] of [['天安门',...def],...lines.flat()]){
     const u=x(a),v=y(b)
     if(u<0||v<0||u>960||v>540)continue
     ctx.fillStyle='#435a5b';ctx.fillRect(u-2,v-2,4,4)
     if(labels.some(([l,t])=>Math.abs(v-t)<23&&Math.abs(u-l)<95))continue
     labels.push([u,v]);ctx.fillText(name,u+6,v-6)
   }
   ctx.fillStyle='#ab3929';ctx.beginPath();ctx.arc(x(point[0]),y(point[1]),9,0,Math.PI*2);ctx.fill()
   $('coords').textContent='选点  '+point.map(v=>v.toFixed(6)).join(' , ')+'  · GCJ-02'
 }
 drawMap()
 let prev
 c.onpointerdown=e=>{prev=[e.clientX,e.clientY,false];c.setPointerCapture(e.pointerId)}
 c.onpointermove=e=>{
   if(!prev||!e.buttons)return
   const dx=e.clientX-prev[0],dy=e.clientY-prev[1]
   if(!prev[2]&&Math.hypot(dx,dy)<4)return
   center=[center[0]-dx*960/c.clientWidth/scale,center[1]+dy*540/c.clientHeight/scale/1.3]
   prev=[e.clientX,e.clientY,true];drawMap()
 }
 c.onpointerup=e=>{
   if(prev&&!prev[2])point=[center[0]+(e.offsetX/c.clientWidth-.5)*960/scale,center[1]-(e.offsetY/c.clientHeight-.5)*540/scale/1.3]
   prev=null;drawMap()
 }
 const zoom=f=>{scale=Math.min(120000,Math.max(600,scale*f));drawMap()}
 c.onwheel=e=>{e.preventDefault();zoom(e.deltaY<0?1.3:1/1.3)}
 $('closer').onclick=()=>zoom(1.7);$('farther').onclick=()=>zoom(1/1.7)
 $('keep').onclick=()=>{localStorage.homePoint=JSON.stringify(point);localDialog.close();reload()}
 $('resetPoint').onclick=()=>{center=point=def;scale=1450;drawMap();localStorage.removeItem('homePoint')}
 try{
   if(!lines.length){lines=(await localAPI({action:'metro'})).lines;localStorage.metroLines=JSON.stringify(lines)}
   if(!c.isConnected)return
   $('mapinfo').textContent='高德地图 · 北京地铁站点连线示意，非道路图。底图已缓存。'
   $('stations').innerHTML=[...new Set(lines.flat().map(r=>r[0]))].map(n=>'<option value="'+safeText(n)+'">').join('')
   $('locate').onclick=()=>{const r=lines.flat().find(r=>r[0]===$('station').value.trim());if(r){center=point=r.slice(1);scale=11500;drawMap()}else alert('请选择列表中的站点')}
   drawMap()
 }catch{if(c.isConnected)$('mapinfo').textContent='底图不可用，请联网重试。'}
}
async function syncPanel(){
 localShow('实习僧同步','<p>在独立窗口登录，保留「投递记录」页，每 15 分钟重查。关闭窗口可结束同步。</p><label><input style="width:auto;display:inline" type="checkbox" id="withChat"> 同步另一个标签页中已打开、能唯一匹配岗位的聊天正文</label><p>只保留最近可见文本，不主动打开会话或发送消息。登录状态和记录保存在本机。</p><div id="switchSync"></div><p id="syncMsg"></p><div id="syncRows"></div>')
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
