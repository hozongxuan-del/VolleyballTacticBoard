const KEY='vb-board-v2', $=id=>document.getElementById(id), NS='http://www.w3.org/2000/svg';
const ROLES={S:['举球','#7c3aed'],OH:['大炮','#2563eb'],MB:['拦中','#15803d'],OP:['举对','#0e7490'],L:['自由人','#facc15']};
const PHASES={recv:'接发球',serve:'我方发球',attack:'进攻',def:'防守'};
const TAGS={us:['进攻得分','拦网得分','发球得分','对方失误'],them:['进攻失误','被拦','拦网失误','发球失误','接发失误','传球失误','其他失误','对方进攻']};
const tagName=t=>t.replace('发球','开球');                      // 资料沿用原名称，画面显示「开球」
const NO_PLAYER=['对方失误','对方进攻'];                      // 这两种不算在某个球员身上
const GAIN=TAGS.us.slice(0,3), LOSS=TAGS.them.slice(0,7);     // 报表的栏位
const BASE={1:[7,6.8],2:[7,1.5],3:[4.5,1.2],4:[2,1.5],5:[2,6.8],6:[4.5,7.4]};
const SLOTS=['0','1','2','3','4','5','L'];
const uid=()=>Math.random().toString(36).slice(2,9);
const clone=o=>JSON.parse(JSON.stringify(o));

function freshTeam(name='我的球队'){
  const roles=['S','MB','OH','OP','MB','OH','L'];
  const players=roles.map((role,i)=>({id:'p'+i,num:String(i+1),name:'球员'+(i+1),role}));
  const lineup={};SLOTS.forEach((s,i)=>lineup[s]=players[i].id);
  return {id:uid(),team:name,players,lineup,forms:{},notes:{}};
}
const oneTeam=d=>{const t=freshTeam();for(const k of ['team','players','lineup','forms','notes'])if(d[k])t[k]=d[k];return t};
function migrate(d){                      // 兼容上一版（单一球队）的资料
  if(d?.teams)return {teams:d.teams,matches:d.matches||[]};
  if(!d?.players)return {teams:[],matches:[]};
  const tm=oneTeam(d), old=(d.history||[]).map(m=>({...m,teamId:tm.id,done:true}));
  if(d.match)old.unshift({...d.match,teamId:tm.id});
  return {teams:[tm],matches:old};
}
let root=migrate(null), meta={version:0,dirty:false}, data=null, match=null;   // data = 当前球队
try{const s=JSON.parse(localStorage.getItem(KEY));if(s){root=migrate(s.data);Object.assign(meta,s.meta)}}catch(e){}
const ui={rot:1,phase:'recv',atk:4,full:false,tab:'场上',setView:null,pen:false};
let paused=null,t=0,anim=0,drag=null,moves=[],cloud=null,canEdit=true,saveTimer=0,saving=false;

/* ---------- 站位 ---------- */
const posOf=(slot,rot)=>((+slot-(rot-1))%6+6)%6+1;       // slot 0-5 = 轮转1时的 1-6 号位
const player=slot=>data.players.find(p=>p.id===data.lineup[slot]);
const roleOf=slot=>player(slot)?.role||'OH';
function liberoFor(rot,phase){                             // 返回被自由人换下的 slot
  if(!player('L'))return null;
  const s=SLOTS.slice(0,6).find(s=>roleOf(s)==='MB'&&[1,5,6].includes(posOf(s,rot)));
  if(s===undefined||(phase==='serve'&&posOf(s,rot)===1))return null;
  return s;
}
function defaults(rot,phase,atk){
  const off=liberoFor(rot,phase), p={}, on=SLOTS.filter(s=>s!==off&&(s!=='L'||off!==null));
  const pos=s=>posOf(s==='L'?off:s,rot), role=s=>s==='L'?'L':roleOf(s);
  const set=(s,x,y)=>p[s]=[x,y+9];
  const front=on.filter(s=>[2,3,4].includes(pos(s))).sort((a,b)=>BASE[pos(a)][0]-BASE[pos(b)][0]);
  const back=on.filter(s=>!front.includes(s)).sort((a,b)=>BASE[pos(a)][0]-BASE[pos(b)][0]);
  on.forEach(s=>set(s,...BASE[pos(s)]));
  const steps=[]; let ball;
  if(phase==='recv'){
    front.forEach(s=>set(s,BASE[pos(s)][0],['OH','L'].includes(role(s))?4.7:1.2));
    back.forEach(s=>set(s,BASE[pos(s)][0],['OH','L'].includes(role(s))?6.9:8.2));
    ball=[4.5,5];
  }else if(phase==='serve'){
    on.filter(s=>pos(s)===1).forEach(s=>set(s,7,9.5)); ball=[7.7,18.3];
  }else if(phase==='attack'){
    const used=[];
    front.concat(back).forEach(s=>{
      const f=front.includes(s), r=role(s);
      if(r==='S')set(s,6,.8);
      else if(f&&r==='OH')set(s,.5,2.5);
      else if(f&&r==='MB')set(s,4.2,1.5);
      else if(f)set(s,8.5,2.5);
      else used.push(s);
    });
    used.forEach((s,i)=>set(s,[2,4.5,7][i%3],[5.5,6.5,5.5][i%3]));
    ball=[6.2,9.9];
  }else{
    const ax=9-BASE[atk][0], atNet=[2,3,4].includes(atk);
    if(atNet){
      const order=[...front].sort((a,b)=>Math.abs(BASE[pos(a)][0]-ax)-Math.abs(BASE[pos(b)][0]-ax));
      if(order[0]!==undefined)set(order[0],Math.max(.6,ax-.55),.6);
      if(order[1]!==undefined)set(order[1],Math.min(8.4,ax+.65),.6);
      if(order[2]!==undefined)set(order[2],ax<4.5?7.6:1.4,3.2);
    }else front.forEach(s=>set(s,BASE[pos(s)][0],.7));
    back.forEach((s,i)=>set(s,[1.4,4.5,7.6][i%3],[6,8,6][i%3]));
    ball=[ax,atNet?8.3:5.5];
  }
  steps.push({p,ball});
  return steps;
}
const fkey=(rot=ui.rot,phase=ui.phase,atk=ui.atk)=>phase==='def'?`${rot}-def-${atk}`:`${rot}-${phase}`;
function steps(rot=ui.rot,phase=ui.phase,atk=ui.atk){
  const saved=data.forms[fkey(rot,phase,atk)];
  if(!saved)return defaults(rot,phase,atk);
  // 换人后自由人对象可能改变：缺的位置用默认补上
  const d=defaults(rot,phase,atk)[0].p;
  return saved.map(f=>({p:{...d,...f.p},ball:f.ball}));
}
function editSteps(){const k=fkey();data.forms[k]=steps();return data.forms[k]}

/* ---------- 对局 ---------- */
function replay(set){
  let rot=set.start.rot, serve=set.start.serve, us=0, them=0; const log=[];
  for(const pt of set.points){
    log.push({...pt,src:pt,rot,serve,n:log.length+1,us:us+(pt.w==='us'),them:them+(pt.w==='them')});
    if(pt.w==='us'){us++;if(serve==='them')rot=rot%6+1}else them++;
    serve=pt.w;
  }
  return {rot,serve,us,them,log};
}
const target=(m,i)=>i===m.bestOf-1?15:25;
function winner(m,i){const r=replay(m.sets[i]),T=target(m,i);
  if(Math.max(r.us,r.them)>=T&&Math.abs(r.us-r.them)>=2)return r.us>r.them?'us':'them';return null}
const setsWon=m=>m.sets.reduce((a,_,i)=>{const w=m.sets[i].closed||winner(m,i);if(w)a[w]++;return a},{us:0,them:0});
const curSet=()=>match.sets[match.sets.length-1];
const matchOver=m=>Math.max(...Object.values(setsWon(m)))>m.bestOf/2;
function follow(){ // 阵型跟着发球方走
  if(!match||match.done)return;const r=replay(curSet());ui.rot=r.rot;ui.phase=r.serve==='us'?'serve':'recv';t=0;moves=[];
}
function addPoint(w){if(winner(match,match.sets.length-1))return;curSet().points.push({w});ui.setView=null;follow();changed()}
function undoPoint(){const s=match.sets;
  if(!curSet().points.length&&s.length>1)s.pop();else curSet().points.pop();
  events(curSet()).forEach(e=>e.at=Math.min(e.at,curSet().points.length));
  delete curSet().closed;ui.setView=null;follow();changed()}

/* ---------- 暂停与换人 ---------- */
// set.events: {at: 当时已打完几分, type:'to'|'sub', side, slot, out, in, time}
const clock=()=>new Date().toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
const events=set=>set.events||[];
const liveSet=()=>match&&!match.done&&curSet().points.length?curSet():match&&!match.done&&events(curSet()).length?curSet():null;
function addEvent(ev){const set=curSet();(set.events??=[]).push({at:set.points.length,time:clock(),...ev})}
function timeout(side){addEvent({type:'to',side});ui.tab='分析';ui.setView=null;changed()}
function setPlayer(slot,id){              // 改场上人员；对局中会记成换人
  const out=data.lineup[slot]||'', other=SLOTS.find(o=>o!==slot&&id&&data.lineup[o]===id);
  if(out===id)return;
  if(match&&!match.done&&(liveSet()||match.sets.length>1&&curSet().points.length)&&!other&&id&&out){
    match.baseLineup??={...data.lineup};addEvent({type:'sub',slot,out,in:id});
  }
  if(other)data.lineup[other]=out;
  data.lineup[slot]=id;changed();
}
function restoreLineup(){if(match?.baseLineup){data.lineup={...match.baseLineup};delete match.baseLineup}}
function substitute(){
  const name=p=>`${p.num} ${p.name}`;
  const on=SLOTS.map(k=>[k,data.players.find(p=>p.id===data.lineup[k])]).filter(x=>x[1]);
  const bench=data.players.filter(p=>!Object.values(data.lineup).includes(p.id));
  if(!bench.length)return status('没有替补球员，先到「名单」添加');
  ask('换人',[['换下',on[0][0],on.map(([k,p])=>[k,(k==='L'?'自由人 ':'')+name(p)])],['换上',bench[0].id,bench.map(p=>[p.id,name(p)])]],([slot,id])=>{
    match.baseLineup??={...data.lineup};addEvent({type:'sub',slot,out:data.lineup[slot],in:id});
    data.lineup[slot]=id;ui.tab='分析';ui.setView=null;changed()});
}
function eventText(e){
  if(e.type==='to')return e.side==='us'?'我方暂停':'对方暂停';
  const n=id=>{const p=data.players.find(x=>x.id===id);return p?`${p.num} ${p.name}`.trim()||'（未命名球员）':'?'};
  return `${e.slot==='L'?'换自由人':'换人'}：${n(e.out)} → ${n(e.in)}`;
}
const eventScore=(set,e)=>{const p=replay(set).log[Math.min(e.at,set.points.length)-1];return p?`${p.us}:${p.them}`:'0:0'};
function removeEvent(set,e){
  ask(`删除「${eventText(e)}」？`,[],()=>{
    set.events=events(set).filter(x=>x!==e);
    if(e.type==='sub'&&match&&!match.done&&set===curSet()&&data.lineup[e.slot]===e.in&&!Object.values(data.lineup).includes(e.out))data.lineup[e.slot]=e.out;
    changed()});
}

/* ---------- 保存与云端 ---------- */
function store(){try{localStorage.setItem(KEY,JSON.stringify({data:root,meta}))}catch(e){status('这台设备无法保存')}}
function changed(redraw=true){
  if(!canEdit)return;
  meta.dirty=true;store();
  if(cloud){status('等待同步…');clearTimeout(saveTimer);saveTimer=setTimeout(push,800)}
  if(redraw)render();
}
const status=s=>$('sync').textContent=s;
async function push(){
  if(!cloud||!canEdit||!meta.dirty)return;
  if(saving){saveTimer=setTimeout(push,800);return}
  saving=true;const sent=JSON.stringify(root);
  try{
    const {data:rows,error}=await cloud.from('boards').update({data:JSON.parse(sent),version:meta.version+1}).eq('id','main').eq('version',meta.version).select('version');
    if(error)status('同步失败，资料已存本机');
    else if(!rows.length)conflict();
    else{meta.version++;meta.dirty=JSON.stringify(root)!==sent;store();status('已同步');if(meta.dirty)saveTimer=setTimeout(push,800)}
  }catch(e){status('离线，资料已存本机')}
  saving=false;
}
async function remote(){const {data:row,error}=await cloud.from('boards').select('data,version').eq('id','main').single();if(error)throw error;return row}
function adopt(row){root=migrate(row.version?row.data:null);meta={version:row.version,dirty:false};store();route();status('已同步')}
function conflict(){
  const b=$('banner');b.hidden=false;b.textContent='云端有别的设备改过的资料。要用哪一份？ ';
  const mk=(label,fn)=>{const x=h('button',{textContent:label,onclick:async()=>{b.hidden=true;await fn()}});b.append(x)};
  mk('用云端的',async()=>adopt(await remote()));
  mk('用这台的覆盖',async()=>{meta.version=(await remote()).version;meta.dirty=true;await push()});
}
async function sync(){
  const {data:{session}}=await cloud.auth.getSession();
  canEdit=false;
  if(session){const {data:e}=await cloud.from('editors').select('user_id').eq('user_id',session.user.id);canEdit=!!e?.length}
  $('login').hidden=false;$('login').textContent=session?'登出':'教练登录';
  try{
    const row=await remote();
    const mine=root.teams.length>0;
    if(!row.version){                       // 云端还是空的：绝不盖掉本机资料
      if(canEdit&&mine){meta.version=0;meta.dirty=true;await push()}
      else status(canEdit?'已连上云端':mine?'请登录后上传本机资料':'云端还没有资料')
    }else if(mine&&meta.dirty){             // 本机有还没上传的改动
      if(!canEdit)status('本机资料未上传，请教练登录');
      else if(row.version===meta.version)await push();
      else conflict();
    }else{adopt(row);status(canEdit?'已同步':session?'此账号没有编辑权限':'只看模式')}
  }catch(e){status('连不上云端，显示本机资料')}
  render();
}

/* ---------- 球场 ---------- */
function el(tag,attrs,parent){const e=document.createElementNS(NS,tag);for(const k in attrs)e.setAttribute(k,attrs[k]);parent?.appendChild(e);return e}
function h(tag,props={},...kids){const e=Object.assign(document.createElement(tag),props);e.append(...kids);return e}
const text=(parent,str,attrs)=>{const e=el('text',{'text-anchor':'middle',...attrs},parent);e.textContent=str;return e};
const svg=$('court');
el('rect',{x:0,y:0,width:9,height:18,fill:'#e57c38',stroke:'#fff','stroke-width':.1},svg);
el('rect',{x:0,y:0,width:9,height:9,fill:'#fff',opacity:.18},svg);
[6,12].forEach(y=>el('line',{x1:0,x2:9,y1:y,y2:y,stroke:'#fff','stroke-width':.06,'stroke-dasharray':'.3 .2'},svg));
el('line',{x1:-.4,x2:9.4,y1:9,y2:9,stroke:'#fff','stroke-width':.2},svg);
el('line',{x1:-.4,x2:9.4,y1:9.17,y2:9.17,stroke:'#33251d','stroke-width':.14,'stroke-dasharray':'.07 .08',opacity:.7},svg);
const tokens=el('g',{},svg), ballG=el('g',{'data-ball':1},svg), ink=el('g',{},svg);
el('circle',{r:.55,fill:'#fff',stroke:'#555','stroke-width':.05},ballG);
el('path',{d:'M-.5-.22Q0-.5 .5-.22L.54-.05Q0-.35-.54-.05Z',fill:'#2f6db5'},ballG);
el('path',{d:'M-.54.1Q0-.2 .54.1Q.45.55 0 .55Q-.45.55-.54.1Z',fill:'#facc15'},ballG);
el('path',{d:'M-.2-.51Q-.48 0-.2.51M.2-.51Q.48 0 .2.51',fill:'none',stroke:'#555','stroke-width':.04},ballG);
const lerp=(a,b,k)=>[a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k];
function frame(){
  const s=steps(),i=Math.min(Math.floor(t),s.length-1),j=Math.min(i+1,s.length-1),k=t-i,p={};
  for(const id in s[i].p)p[id]=lerp(s[i].p[id],s[j].p[id]||s[i].p[id],k);
  return {p,ball:lerp(s[i].ball,s[j].ball,k)};
}
function draw(){
  const f=frame(),off=liberoFor(ui.rot,ui.phase);tokens.textContent='';
  svg.setAttribute('viewBox',ui.full?'-1 -1.2 11 20.4':'-.8 7.4 10.6 12');
  for(let n=1;n<=6;n++){
    const g=el('g',{'data-opp':n,transform:`translate(${9-BASE[n][0]},${9-BASE[n][1]})`},tokens);
    const hot=ui.phase==='def'&&n===ui.atk;
    el('circle',{r:.5,fill:hot?'#e11d48':'#475569',stroke:'#fff','stroke-width':.07},g);
    text(g,n,{y:.17,'font-size':.48,'font-weight':700,fill:'#fff'});
  }
  SLOTS.forEach(s=>{
    if(s===off||(s==='L'&&off===null))return;
    const pl=player(s)||{num:'?',name:'',role:'OH'},xy=f.p[s];if(!xy)return;
    const g=el('g',{'data-slot':s,transform:`translate(${xy})`},tokens);
    el('circle',{r:.52,fill:ROLES[pl.role][1],stroke:'#fff','stroke-width':.07},g);
    text(g,pl.num,{y:.16,'font-size':.45,'font-weight':600,fill:pl.role==='L'?'#0f172a':'#fff'});
    el('circle',{cx:-.42,cy:-.4,r:.21,fill:'#0f172a',stroke:'#fff','stroke-width':.04},g);
    text(g,posOf(s==='L'?off:s,ui.rot),{x:-.42,y:-.31,'font-size':.26,fill:'#fff'});
    if(pl.name)text(g,pl.name,{y:.9,'font-size':.32,fill:'#0f172a'});
  });
  ballG.setAttribute('transform',`translate(${f.ball})`);
}
function stop(){cancelAnimationFrame(anim);anim=0;$('play').textContent='▶ 播放'}
function point(e){const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
  return [Math.round(Math.max(-.6,Math.min(9.6,p.x))*100)/100,Math.round(Math.max(-.8,Math.min(18.8,p.y))*100)/100]}
svg.addEventListener('pointerdown',e=>{
  if(drag)return;
  if(ui.pen){drag={line:el('polyline',{points:point(e).join(),fill:'none',stroke:'#fff200','stroke-width':.13,'stroke-linecap':'round'},ink),pid:e.pointerId}}
  else{
    const opp=e.target.closest('[data-opp]');
    if(opp){go(()=>{ui.phase='def';ui.atk=+opp.dataset.opp});return}
    const g=e.target.closest('[data-slot],[data-ball]');if(!g||!canEdit)return;
    stop();t=Math.round(t);
    drag={slot:g.dataset.slot,pid:e.pointerId,before:clone(data.forms[fkey()]||null),moved:false};
  }
  try{svg.setPointerCapture(e.pointerId)}catch(x){}
});
svg.addEventListener('pointermove',e=>{
  if(!drag||e.pointerId!==drag.pid)return;const p=point(e);
  if(drag.line){drag.line.setAttribute('points',drag.line.getAttribute('points')+' '+p.join());return}
  drag.moved=true;const f=editSteps()[t];
  if(drag.slot===undefined)f.ball=p;else f.p[drag.slot]=p;
  draw();
});
function endDrag(e){if(!drag||e.pointerId!==drag.pid)return;const d=drag;drag=null;
  if(d.moved){moves.push([fkey(),d.before]);changed()}}
svg.addEventListener('pointerup',endDrag);svg.addEventListener('pointercancel',endDrag);
function go(fn){stop();fn();t=0;ink.textContent='';render()}

/* ---------- 界面 ---------- */
const btn=(label,onclick,cls='',disabled=false)=>h('button',{textContent:label,onclick,className:cls,disabled});
function renderScore(){
  const box=$('score');box.textContent='';const m=match;
  if(!m)return;
  const sw=setsWon(m);
  if(m.done){
    box.append(h('strong',{textContent:`已结束 · 局分 ${sw.us}:${sw.them}`}),btn('球员统计',()=>showReport(m),'on'),btn('继续比赛',()=>{m.done=false;follow();changed()},'',!canEdit),btn('导出 CSV',()=>download(`match-${m.date}.csv`,csv(m))));
    return;
  }
  const i=m.sets.length-1,r=replay(curSet()),won=winner(m,i)||curSet().closed;
  const side=(label,n,serving)=>h('div',{},h('div',{className:'mute',textContent:label+(serving?' 🏐':'')}),h('div',{className:'num',textContent:n}));
  box.append(side('我方',r.us,r.serve==='us'),btn('我方 +1',()=>addPoint('us'),'us big',!!won||!canEdit),
    h('div',{className:'mute',style:'text-align:center'},`第${i+1}局`,h('br'),`局分 ${sw.us}:${sw.them}`),
    btn('对方 +1',()=>addPoint('them'),'them big',!!won||!canEdit),side(m.opp||'对方',r.them,r.serve==='them'),
    btn('撤销',undoPoint,'',!canEdit||(!curSet().points.length&&i===0)));
  if(won&&!matchOver(m))box.append(btn('下一局',nextSet,'on',!canEdit));
  const used=side=>events(curSet()).filter(e=>e.type==='to'&&e.side===side).length;
  const subs=events(curSet()).filter(e=>e.type==='sub'&&e.slot!=='L').length;
  box.append(btn(`我方暂停 ${used('us')}/2`,()=>timeout('us'),'',!canEdit),btn(`对方暂停 ${used('them')}/2`,()=>timeout('them'),'',!canEdit),
    btn(`换人 ${subs}/6`,substitute,'',!canEdit));
  box.append(btn('球员统计',()=>showReport(m)));
  box.append(btn('结束比赛',e=>confirmTap(e.target,finishMatch),matchOver(m)?'on':'',!canEdit));
}
function confirmTap(b,fn){if(b.dataset.sure)return fn();b.dataset.sure=1;b.textContent='再按一次确定';setTimeout(()=>{if(b.isConnected)render()},3000)}
function ask(title,fields,done){
  const d=h('dialog',{style:'border:1px solid var(--line);border-radius:12px;width:min(92vw,340px)'}),form=h('form',{method:'dialog',style:'display:flex;flex-direction:column;gap:8px'},h('strong',{textContent:title}));
  const inputs=fields.map(([label,value,options,type])=>{
    let i;if(options){i=h('select');options.forEach(([v,l])=>i.add(new Option(l,v)))}else i=h('input',{type:type||'text'});
    i.value=value;form.append(h('label',{style:'display:flex;flex-direction:column;gap:2px'},label,i));return i});
  const ok=h('button',{textContent:'确定',className:'on',value:'ok'});
  form.append(h('div',{className:'row fill'},ok,h('button',{textContent:'取消',type:'button',onclick:()=>d.close()})));
  d.append(form);document.body.append(d);
  d.onclose=()=>{const v=inputs.map(i=>i.value),yes=d.returnValue==='ok';d.remove();if(yes)done(v)};d.showModal();
}
const rotOpts=[1,2,3,4,5,6].map(n=>[n,'轮转 '+n]), serveOpts=[['us','我方先发'],['them','对方先发']];
function newMatch(){
  if(!root.teams.length)return newTeam();
  ask('新对局',[['我方队伍',root.teams[0].id,root.teams.map(x=>[x.id,x.team])],['对手',''],['赛制','5',[['3','三局两胜'],['5','五局三胜'],['1','只打一局']]],['开局轮转','1',rotOpts],['谁先发球','us',serveOpts]],([teamId,opp,bo,rot,serve])=>{
    const m={id:uid(),teamId,opp:opp.trim(),date:new Date().toLocaleDateString('en-CA'),bestOf:+bo,done:false,sets:[{start:{rot:+rot,serve},points:[]}]};
    root.matches.unshift(m);changed(false);location.hash='match-'+m.id})}
function nextSet(){ask('下一局',[['开局轮转','1',rotOpts],['谁先发球','us',serveOpts]],([rot,serve])=>{
  restoreLineup();match.sets.push({start:{rot:+rot,serve},points:[]});ui.setView=null;follow();changed()})}
function finishMatch(){restoreLineup();match.done=true;ui.tab='分析';ui.setView='all';changed();showReport(match)}

/* ---------- 每一分的记录 ---------- */
function renderQuick(){
  const box=$('quick'),last=match&&!match.done?curSet().points.at(-1):null;
  box.textContent='';box.hidden=!last||!canEdit;if(box.hidden)return;
  const tags=h('div',{className:'row'},h('b',{className:last.w==='us'?'good':'bad',textContent:last.w==='us'?'得分':'失分'}));
  TAGS[last.w].forEach(x=>tags.append(btn(tagName(x),()=>{last.tag=x;if(NO_PLAYER.includes(x))delete last.who;changed()},last.tag===x?'on':'')));
  box.append(tags);
  if(NO_PLAYER.includes(last.tag))return;
  const row=h('div',{className:'row'},h('span',{className:'mute',textContent:'谁'}));
  const ids=[...new Set([...SLOTS.map(k=>data.lineup[k]),last.who])];
  ids.map(id=>data.players.find(p=>p.id===id)).filter(Boolean).forEach(p=>row.append(btn(`${p.num} ${p.name}`,()=>{last.who=p.id;changed()},last.who===p.id?'on':'')));
  box.append(row);
}
const whoName=id=>{const p=data.players.find(x=>x.id===id);return p?`（${p.name||p.num}）`:''};
function editPoint(pt){            // 赛后补记或改错
  ask('修改这一分',[['原因',pt.tag||'',[['','（未记录）'],...TAGS[pt.w].map(x=>[x,tagName(x)])]],['球员',pt.who||'',[['','（无）'],...data.players.map(p=>[p.id,`${p.num} ${p.name}`])]]],([tag,who])=>{
    pt.tag=tag;if(who&&!NO_PLAYER.includes(tag))pt.who=who;else delete pt.who;changed()});
}

/* ---------- 球员统计 ---------- */
function report(m,which){
  const pts=(which==='all'?m.sets:[m.sets[which]]).flatMap(x=>x.points);
  const row=(name,list)=>{
    const n=tag=>list.filter(p=>p.tag===tag).length, g=GAIN.map(n), l=LOSS.map(n), sum=a=>a.reduce((x,y)=>x+y,0);
    return [name,...g,sum(g),...l,sum(l),sum(g)-sum(l)];
  };
  const ids=[...new Set([...data.players.map(p=>p.id),...pts.map(p=>p.who).filter(Boolean)])].filter(id=>pts.some(p=>p.who===id));
  const rows=ids.map(id=>{const p=data.players.find(x=>x.id===id);return row(p?`${p.num} ${p.name}`:'（已删除）',pts.filter(x=>x.who===id))});
  rows.sort((a,b)=>b[GAIN.length+1]-a[GAIN.length+1]);
  const loose=pts.filter(p=>p.tag&&!NO_PLAYER.includes(p.tag)&&!p.who);
  if(loose.length)rows.push(row('没选球员',loose));
  rows.push(row('全队合计',pts.filter(p=>p.tag&&!NO_PLAYER.includes(p.tag))));
  const head=['球员',...GAIN.map(tagName),'得分合计',...LOSS.map(tagName),'失误合计','净值'];
  return {head,rows,us:pts.filter(p=>p.w==='us').length,them:pts.filter(p=>p.w==='them').length,
    oppErr:pts.filter(p=>p.tag==='对方失误').length,oppAtk:pts.filter(p=>p.tag==='对方进攻').length,untagged:pts.filter(p=>!p.tag).length};
}
function showReport(m){
  let which='all';
  const d=h('dialog',{className:'report'});
  const draw=()=>{
    d.textContent='';const r=report(m,which),tm=data.team;
    const chips=h('div',{className:'row'},btn('整场',()=>{which='all';draw()},which==='all'?'on':''));
    m.sets.forEach((x,i)=>chips.append(btn(`第${i+1}局`,()=>{which=i;draw()},which===i?'on':'')));
    const table=h('table'),tr=(cells,tag,cls='')=>{const e=h('tr',{className:cls});cells.forEach((c,i)=>e.append(h(tag,{textContent:c,className:i>0&&i<=GAIN.length+1?'g':i>GAIN.length+1&&i<cells.length-1?'b':''})));table.append(e)};
    tr(r.head,'th');r.rows.forEach((x,i)=>tr(x,'td',i===r.rows.length-1?'total':''));
    d.append(h('div',{className:'head'},h('strong',{textContent:`${tm} vs ${m.opp||'对手'} · ${m.date}`}),btn('关闭',()=>d.close())),chips,
      h('div',{},`我方总得分 ${r.us}（其中对方失误 ${r.oppErr} 分） · 对方总得分 ${r.them}（其中对方进攻 ${r.oppAtk} 分）`),
      h('div',{style:'overflow-x:auto'},table));
    if(r.untagged)d.append(h('div',{className:'bad',textContent:`有 ${r.untagged} 分还没记原因，没有算进表里。可在「分析」页点那一分补记。`}));
    const ev=m.sets.flatMap((set,i)=>which==='all'||which===i?events(set).map(e=>`第${i+1}局 ${eventScore(set,e)}　${eventText(e)}`):[]);
    if(ev.length)d.append(h('div',{},h('b',{textContent:'暂停与换人'}),...ev.map(x=>h('div',{textContent:x}))));
    d.append(btn('导出统计 CSV',()=>download(`stats-${m.date}.csv`,toCsv([r.head,...r.rows,[],['对方失误',r.oppErr],['对方进攻',r.oppAtk],['未记录',r.untagged]]))));
  };
  draw();document.body.append(d);d.onclose=()=>d.remove();d.showModal();
}
function newTeam(){ask('新队伍',[['队名','']],([name])=>{
  const tm=freshTeam(name.trim()||'新队伍');root.teams.push(tm);changed(false);location.hash='team-'+tm.id})}

function renderHome(){
  const ml=$('matchList'),tl=$('teamList');ml.textContent='';tl.textContent='';
  $('matchCount').textContent=root.matches.length;$('teamCount').textContent=root.teams.length;
  $('newMatch').disabled=$('newTeam').disabled=!canEdit;
  if(!root.matches.length)ml.append(h('span',{className:'mute',textContent:root.teams.length?'还没有对局，按「＋ 新对局」开始记分。':'先在右边建一支队伍，再开对局。'}));
  root.matches.forEach(m=>{
    const tm=root.teams.find(x=>x.id===m.teamId),sw=setsWon(m);
    const line=h('div',{className:'mute'},m.date);
    m.sets.forEach(s=>{const r=replay(s);if(s.points.length)line.append(' · ',h('span',{className:r.us>=r.them?'good':'bad',textContent:`${r.us}:${r.them}`}))});
    ml.append(h('div',{className:'item'},
      h('button',{className:'open',onclick:()=>location.hash='match-'+m.id},
        h('div',{className:'sets'},h('b',{textContent:`${sw.us}:${sw.them}`}),h('div',{className:'mute',textContent:'局分'})),
        h('div',{},h('div',{},h('b',{textContent:tm?.team||'?'}),' vs ',h('b',{textContent:m.opp||'对手'}),' ',h('span',{className:'pill'+(m.done?'':' live'),textContent:m.done?'已结束':'进行中'})),line)),
      btn('删除',e=>confirmTap(e.target,()=>{root.matches=root.matches.filter(x=>x!==m);changed()}),'',!canEdit)));
  });
  root.teams.forEach(tm=>{
    const info=h('div',{},h('b',{textContent:tm.team}),h('div',{className:'mute',textContent:`${tm.players.length} 名球员`}));
    for(const [ph,label] of Object.entries(PHASES)){
      const keys=[];for(let r=1;r<=6;r++){if(ph==='def')for(let n=1;n<=6;n++)keys.push(`${r}-def-${n}`);else keys.push(`${r}-${ph}`)}
      const done=keys.filter(k=>tm.forms[k]).length, bar=h('progress',{max:keys.length,value:done});
      info.append(h('div',{className:'prog mute'},label,bar,`${done}/${keys.length}`));
    }
    const used=root.matches.some(m=>m.teamId===tm.id);
    const del=btn('删除',e=>{if(used)return status('这队还有对局记录，先删掉对局');confirmTap(e.target,()=>{root.teams=root.teams.filter(x=>x!==tm);changed()})},'',!canEdit);
    tl.append(h('div',{className:'item'},info,h('div',{style:'display:flex;flex-direction:column;gap:6px'},btn('编辑阵型',()=>location.hash='team-'+tm.id),del)));
  });
}
function route(reset){
  const [,kind,id]=location.hash.match(/^#(team|match)-(\w+)$/)||[];
  match=kind==='match'?root.matches.find(m=>m.id===id)||null:null;
  data=root.teams.find(x=>x.id===(match?match.teamId:kind==='team'?id:null))||null;
  if(!data)match=null;
  if(reset){stop();Object.assign(ui,{rot:1,phase:'recv',atk:4,full:false,setView:null,pen:false,tab:match?'分析':'场上'});t=0;moves=[];ink.textContent='';
    if(match?.done)ui.setView='all';else follow()}
  render();
}

function stats(m,which){
  const sets=which==='all'?m.sets:[m.sets[which]], log=sets.flatMap(s=>replay(s).log);
  const rate=(serve)=>{const a=log.filter(p=>p.serve===serve),w=a.filter(p=>p.w==='us').length;return a.length?`${Math.round(w/a.length*100)}%（${w}/${a.length}）`:'—'};
  const rows=[1,2,3,4,5,6].map(r=>({r,w:log.filter(p=>p.rot===r&&p.w==='us').length,l:log.filter(p=>p.rot===r&&p.w==='them').length}));
  const run=side=>{let best=0,n=0;sets.forEach(s=>{n=0;s.points.forEach(p=>{n=p.w===side?n+1:0;best=Math.max(best,n)})});return best};
  return {log,rows,sideOut:rate('them'),brk:rate('us'),runUs:run('us'),runThem:run('them')};
}
function renderStats(box,m){
  if(ui.setView!=='all'&&!(ui.setView<m.sets.length))ui.setView=null;
  const which=ui.setView??m.sets.length-1, chips=h('div',{className:'row'});
  m.sets.forEach((s,i)=>{const r=replay(s);chips.append(btn(`第${i+1}局 ${r.us}:${r.them}`,()=>{ui.setView=i;render()},which===i?'on':''))});
  chips.append(btn('整场',()=>{ui.setView='all';render()},which==='all'?'on':''));box.append(chips);
  const s=stats(m,which);
  box.append(h('div',{},`接发球得分率（side-out）：${s.sideOut}`),h('div',{},`发球得分率：${s.brk}`),h('div',{},`最长连续得分 ${s.runUs} · 连续失分 ${s.runThem}`),h('span',{className:'mute',textContent:'各轮转得失分'}));
  const worst=s.rows.reduce((a,b)=>b.l-b.w>a.l-a.w?b:a), g=h('div',{style:'display:grid;grid-template-columns:repeat(6,1fr);gap:4px'});
  s.rows.forEach(x=>g.append(h('div',{className:'stat'+(x===worst&&x.l>x.w?' worst':'')},h('b',{textContent:x.r}),h('div',{className:'good',textContent:'+'+x.w}),h('div',{className:'bad',textContent:'−'+x.l}))));
  box.append(g);
  if(worst.l>worst.w)box.append(h('div',{className:'bad',textContent:`轮转 ${worst.r} 净失分最多（${worst.w-worst.l}），练球时重点看这个站位。`}));
  for(const [side,label] of [['us','得分方式'],['them','失分原因']]){
    const count={};s.log.filter(p=>p.w===side&&p.tag).forEach(p=>count[p.tag]=(count[p.tag]||0)+1);
    const list=Object.entries(count).sort((a,b)=>b[1]-a[1]);
    if(list.length)box.append(h('div',{},h('span',{className:'mute',textContent:label+'：'}),list.map(([k,v])=>`${tagName(k)} ${v}`).join('，')));
  }
  box.append(btn('球员统计表',()=>showReport(m),'on'));
  box.append(h('span',{className:'mute',textContent:'比赛记录（最新在上，点一下可修改或删除）'}));
  const shown=which==='all'?m.sets.map((_,i)=>i).reverse():[which];
  shown.forEach(i=>{
    const set=m.sets[i],log=replay(set).log;
    if(which==='all'&&m.sets.length>1)box.append(h('b',{textContent:`第 ${i+1} 局`}));
    const evs=at=>events(set).filter(e=>Math.min(e.at,log.length)===at).reverse().forEach(e=>box.append(
      h('button',{className:'log event',disabled:!canEdit,onclick:()=>removeEvent(set,e)},h('span',{className:'mute',textContent:e.type==='to'?'停':'换'}),h('b',{textContent:eventScore(set,e)}),
        h('span',{textContent:eventText(e)}),h('span',{className:'mute',textContent:e.time||''}))));
    for(let n=log.length;n>=0;n--){
      evs(n);const p=log[n-1];if(!p)continue;
      box.append(h('button',{className:'log',disabled:!canEdit,onclick:()=>editPoint(p.src)},h('span',{className:'mute',textContent:'#'+p.n}),h('b',{textContent:`${p.us}:${p.them}`}),
        h('span',{className:p.w==='us'?'good':'bad',textContent:(p.tag?tagName(p.tag):(p.w==='us'?'得分':'失分'))+whoName(p.who)}),h('span',{className:'mute',textContent:`轮转${p.rot}·${p.serve==='us'?'我发':'对发'}`})));
    }
  });
}
function renderPanel(){
  const tabs=$('tabs');tabs.textContent='';
  (match?['场上','名单','一览','分析']:['场上','名单','一览']).forEach(x=>tabs.append(btn(x,()=>{ui.tab=x;render()},ui.tab===x?'on':'')));
  const box=$('panel');box.textContent='';
  if(ui.tab==='场上'){
    box.append(h('span',{className:'mute',textContent:'按轮转 1 的站位选人。对局开打后在这里换人也会记录下来。'}));
    SLOTS.forEach(s=>{
      const sel=h('select',{id:'slot'+s,disabled:!canEdit,onchange:e=>setPlayer(s,e.target.value)},new Option('（无）',''));
      data.players.forEach(p=>sel.add(new Option(`${p.num} ${p.name}（${ROLES[p.role][0]}）`,p.id)));sel.value=data.lineup[s]||'';
      box.append(h('label',{className:'slot'},s==='L'?'自由人':`${+s+1} 号位`,sel));
    });
  }else if(ui.tab==='名单'){
    box.append(h('div',{className:'prow mute'},'号码','名字','位置',''));
    data.players.forEach(p=>{
      const field=(key,label)=>h('input',{id:key+p.id,value:p[key],ariaLabel:label,disabled:!canEdit,onchange:e=>{p[key]=e.target.value.trim();changed(false);draw()}});
      const role=h('select',{id:'role'+p.id,disabled:!canEdit,ariaLabel:'位置',onchange:e=>{p.role=e.target.value;changed()}});
      Object.entries(ROLES).forEach(([k,v])=>role.add(new Option(v[0],k)));role.value=p.role;
      const del=btn('✕',e=>confirmDel(e.target,p),'',!canEdit||Object.values(data.lineup).includes(p.id));del.title='场上球员要先换下才能删除';
      box.append(h('div',{className:'prow'},field('num','号码'),field('name','名字'),role,del));
    });
    const file=h('input',{type:'file',accept:'.json',hidden:true,onchange:importFile});
    box.append(btn('＋ 添加球员',()=>{data.players.push({id:uid(),num:'',name:'',role:'OH'});changed()},'',!canEdit),
      btn('导入名单文件',()=>file.click(),'',!canEdit),file);
  }else if(ui.tab==='一览'){
    box.append(h('span',{className:'mute',textContent:`6 个轮转的${PHASES[ui.phase]}阵型${ui.phase==='def'?`（对方 ${ui.atk} 号位进攻）`:''}。点一个过去编辑。`}));
    const g=h('div',{className:'grid3'});
    for(let r=1;r<=6;r++){
      const s=el('svg',{viewBox:'-.6 8.6 10.2 10'}),f=steps(r)[0],off=liberoFor(r,ui.phase);
      SLOTS.forEach(k=>{if(k===off||(k==='L'&&off===null)||!f.p[k])return;const p=player(k)||{num:'?',role:'OH'};
        el('circle',{cx:f.p[k][0],cy:f.p[k][1],r:.75,fill:ROLES[p.role][1],stroke:'#fff','stroke-width':.12},s);
        text(s,p.num,{x:f.p[k][0],y:f.p[k][1]+.3,'font-size':.8,'font-weight':700,fill:p.role==='L'?'#0f172a':'#fff'})});
      const b=h('button',{className:'thumb'+(r===ui.rot?' on':''),onclick:()=>go(()=>ui.rot=r)});
      b.append(s,`轮转 ${r}`,h('div',{style:'font-size:11px',textContent:data.forms[fkey(r)]?'已摆':'默认'}));g.append(b);
    }
    box.append(g);
  }else if(match)renderStats(box,match);
}
function confirmDel(b,p){confirmTap(b,()=>{data.players=data.players.filter(x=>x!==p);changed()})}
function toCsv(rows){
  const q=v=>{let s=String(v??'');if(/^[=+\-@]/.test(s)&&typeof v!=='number')s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
  return '\ufeff'+rows.map(r=>r.map(q).join(',')).join('\r\n');
}
function csv(m){
  const rows=[['局','第几分','我方','对方','结果','轮转','发球','原因','球员']];
  m.sets.forEach((s,i)=>replay(s).log.forEach(p=>rows.push([i+1,p.n,p.us,p.them,p.w==='us'?'得分':'失分',p.rot,p.serve==='us'?'我方':'对方',p.tag?tagName(p.tag):'',data.players.find(x=>x.id===p.who)?.name])));
  rows.push([],['局','比分','暂停 / 换人','时间']);
  m.sets.forEach((set,i)=>events(set).forEach(e=>rows.push([i+1,eventScore(set,e),eventText(e),e.time])));
  return toCsv(rows);
}
function download(name,body){const a=h('a',{href:URL.createObjectURL(new Blob([body])),download:name});a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  navigator.clipboard?.writeText(body).catch(()=>{})}
async function readJson(e){const f=e.target.files[0];e.target.value='';return JSON.parse(await f.text())}
const validTeam=d=>Array.isArray(d.players)&&d.players.every(p=>p.id&&ROLES[p.role]);
async function importFile(e){            // 在队伍页：覆盖这支队的名单
  try{
    const d=await readJson(e);if(!validTeam(d))throw 0;
    for(const k of ['team','players','lineup','forms','notes'])if(k in d)data[k]=d[k];
    changed();
  }catch(x){status('导入失败：这不是名单文件')}
}
async function restoreFile(e){           // 在主页：整份备份还原，或把名单文件加成新队伍
  try{
    const d=await readJson(e);
    if(d.teams){
      if(!d.teams.every(validTeam))throw 0;
      ask('还原会覆盖目前所有队伍和对局',[],()=>{root=migrate(d);changed()});
    }else{
      if(!validTeam(d))throw 0;
      const m=migrate(d);root.teams.push(...m.teams);root.matches.push(...m.matches);changed();
    }
  }catch(x){status('导入失败：文件格式不对')}
}
function doneCount(rot,phase){      // 0 = 未弄，1 = 全部弄好，中间 = 部分（防守有 6 种）
  if(phase!=='def')return data.forms[fkey(rot,phase)]?1:0;
  return [1,2,3,4,5,6].filter(n=>data.forms[fkey(rot,'def',n)]).length/6;
}
function render(){
  const home=!data;
  $('home').hidden=!home;$('board').hidden=home;$('back').hidden=home;$('rename').hidden=home;$('backup').hidden=$('restore').hidden=!home;
  $('team').textContent=home?'战术板':match?`${data.team} vs ${match.opp||'对手'}`:data.team;
  $('rename').disabled=!canEdit;$('restore').disabled=!canEdit;
  renderScore();renderQuick();
  if(home)return renderHome();
  const rots=$('rots');rots.textContent='';
  for(let r=1;r<=6;r++){
    const marks=Object.keys(PHASES).map(k=>doneCount(r,k)), all=marks.every((n,i)=>n===1);
    const b=btn('',()=>go(()=>ui.rot=r),ui.rot===r?'on':'');
    const dots=h('div',{className:'dots'});marks.forEach(n=>dots.append(h('i',{className:n===1?'full':n?'part':''})));
    b.append(all?r+' ✓':String(r),dots);
    b.title=Object.values(PHASES).map((v,i)=>v+(marks[i]===1?' 已弄好':marks[i]?' 部分':' 未弄')).join('，');
    rots.append(b);
  }
  const ph=$('phases');ph.textContent='';
  Object.entries(PHASES).forEach(([k,v])=>ph.append(btn(doneCount(ui.rot,k)===1?v+' ✓':v,()=>go(()=>ui.phase=k),ui.phase===k?'on':'')));
  $('atk').hidden=ui.phase!=='def';const a=$('atkBtns');a.textContent='';
  [4,3,2,5,6,1].forEach(n=>a.append(btn(n+' 号位'+(data.forms[fkey(ui.rot,'def',n)]?' ✓':''),()=>go(()=>ui.atk=n),ui.atk===n?'on':'')));
  const ok=!!data.forms[fkey()];$('markDone').textContent=ok?'✓ 这个阵型已弄好':'标记这个阵型完成';$('markDone').disabled=ok||!canEdit;
  const s=steps();t=Math.min(t,s.length-1);$('slider').max=s.length-1;$('slider').value=t;
  $('view').textContent=ui.full?'只看我方半场':'看全场';
  $('pen').className=ui.pen?'on':'';
  $('undoMove').disabled=!moves.length||!canEdit;
  ['reset','addStep','delStep'].forEach(id=>$(id).disabled=!canEdit);
  $('noteLabel').textContent=`备注 · 轮转 ${ui.rot}`;$('note').disabled=!canEdit;
  if(document.activeElement!==$('note'))$('note').value=data.notes[ui.rot]||'';
  $('badge').textContent=`轮转 ${ui.rot} · ${PHASES[ui.phase]} · 第 ${Math.round(t)+1}/${s.length} 步`;
  draw();renderPanel();
}
$('markDone').onclick=()=>{moves.push([fkey(),null]);editSteps();changed()};
$('view').onclick=()=>{ui.full=!ui.full;render()};
$('pen').onclick=()=>{ui.pen=!ui.pen;render()};
$('clearInk').onclick=()=>ink.textContent='';
$('undoMove').onclick=()=>{const m=moves.pop();if(!m)return;if(m[1])data.forms[m[0]]=m[1];else delete data.forms[m[0]];changed()};
$('reset').onclick=()=>{if(!data.forms[fkey()])return;moves.push([fkey(),clone(data.forms[fkey()])]);delete data.forms[fkey()];t=0;changed()};
$('addStep').onclick=()=>{stop();const s=editSteps(),i=Math.round(t);s.splice(i+1,0,clone(s[i]));t=i+1;changed()};
$('delStep').onclick=()=>{stop();const s=editSteps();if(s.length<2)return;s.splice(Math.round(t),1);t=Math.max(0,Math.round(t)-1);changed()};
$('slider').oninput=e=>{stop();t=+e.target.value;draw()};
$('slider').onchange=()=>{t=Math.round(t);render()};
$('play').onclick=()=>{
  if(anim){paused=t;stop();return}
  const n=steps().length-1;if(!n){status('先按「+步」排第二步');return}
  t=paused!==null&&paused===t?paused:0;paused=null;   // 暂停后继续，否则从第 1 步播
  const from=t,t0=performance.now();$('play').textContent='❚❚ 暂停';
  const tick=now=>{const k=Math.max(0,Math.min((now-t0)/((n-from)*1200),1));   // 首帧时间可能早于 t0
    t=from+(n-from)*k;$('slider').value=t;draw();
    if(k<1)anim=requestAnimationFrame(tick);else{stop();render()}};
  anim=requestAnimationFrame(tick);
};
$('note').oninput=e=>{data.notes[ui.rot]=e.target.value;changed(false)};
$('rename').onclick=()=>ask('改队名',[['队名',data.team]],([v])=>{if(v.trim()){data.team=v.trim();changed()}});
$('login').onclick=async()=>{
  if($('login').textContent==='登出'){await cloud.auth.signOut();return sync()}
  ask('教练登录',[['Email',''],['密码','',null,'password']],async([email,password])=>{
    const {error}=await cloud.auth.signInWithPassword({email,password});
    if(error)status('登录失败：'+error.message);else sync()});
};
$('back').onclick=()=>location.hash='';
$('newMatch').onclick=newMatch;$('newTeam').onclick=newTeam;
$('backup').onclick=()=>download('volleyball-backup.json',JSON.stringify(root));
$('restore').onclick=()=>$('restoreInput').click();$('restoreInput').onchange=restoreFile;
addEventListener('hashchange',()=>route(true));
route(true);
const cfg=window.BOARD_CONFIG;
if(cfg?.url&&cfg?.anonKey&&window.supabase){cloud=window.supabase.createClient(cfg.url,cfg.anonKey);canEdit=false;render();sync()}
else status(cfg?.url?'云端程序载入失败，只存本机':'只存在这台设备');
