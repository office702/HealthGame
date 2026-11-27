/* =====================================================================
 * 界面层：只负责渲染与交互，所有医学数据来自 CASE，所有状态来自 Engine。
 * ===================================================================== */
(function(){
const $=s=>document.querySelector(s);
const $$=s=>[...document.querySelectorAll(s)];
// 病例数据由 js/case-loader.js 先加载（cases/<病例>/case.js，从案例信息填写表发布）。
const E=window.SimEngine, A=window.SimAudio, CASE=window.CASE_DATA;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const pad=n=>String(Math.floor(n)).padStart(2,'0');
const hms=t=>`${pad(t/3600)}:${pad(t%3600/60)}:${pad(t%60)}`;
const ms=t=>`${pad(t/60)}:${pad(t%60)}`;
const htmlEntities={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
const escapeHTML=value=>String(value??'').replace(/[&<>"']/g,c=>htmlEntities[c]);
const LETTERS='ABCDEFG';

/* 题目目录优先，随后尝试所属节点目录。每个目录在本次考核中共用随机顺序。 */
const sceneIndex=window.SCENE_INDEX||CASE.sceneIndex||{};
const sceneRoot=`assets/scenes/${CASE.id}/`;
const sceneFiles=new Map();
const sceneDecodes=new Map();
function sceneCandidates(source){
  if(!source) return [];
  const dirs=source.imageDirs||[];
  return dirs.flatMap((dir,index)=>{
    if(!dir.startsWith(sceneRoot)) return [];
    if(!sceneFiles.has(dir)){
      const files=(sceneIndex[dir]||[]).filter(name=>!name.startsWith('.'));
      for(let i=files.length-1;i>0;i--){
        const j=Math.floor(Math.random()*(i+1));
        [files[i],files[j]]=[files[j],files[i]];
      }
      sceneFiles.set(dir,files);
    }
    return sceneFiles.get(dir).map(name=>({path:`${dir}/${name}`,custom:index===0}));
  });
}
async function loadScenePhoto(...sources){
  for(const {path,custom} of sources.flatMap(sceneCandidates)){
    if(!sceneDecodes.has(path)){
      const img=new Image();
      img.src=new URL(path.split('/').map(encodeURIComponent).join('/'),document.baseURI).href;
      sceneDecodes.set(path,img.decode().then(()=>img.src,()=>null));
    }
    const url=await sceneDecodes.get(path);
    if(url) return {url,custom};
  }
  return null;
}

E.load(CASE);
let S=E.state;
let submitMode='submit';   // submit | next | busy
let lastSec=-1, navSeen={}, manualPause=false, tourOn=false;
const preopLog=[];

/* ---------------- 工具 ---------------- */
let toastT;
function toast(msg,ms_=2200){
  const t=$('#toast'); t.textContent=msg; t.classList.add('show');
  clearTimeout(toastT); toastT=setTimeout(()=>t.classList.remove('show'),ms_);
}
for(const button of $$('[data-voice-for]')){
  button.addEventListener('click',()=>{
    const input=document.getElementById(button.dataset.voiceFor);
    if(input.disabled) return;
    toast('语音输入演示 · 转文字功能待接入，请先使用键盘作答。',3600);
    input.focus();
  });
}
function shake(){ const s=$('#scene'); s.classList.remove('shake'); void s.offsetWidth; s.classList.add('shake'); }
// 切换节点时镜头做一次落定，像麻醉医生转身后重新稳住视线。
function settleCam(cam){ if(!cam) return; cam.classList.remove('cam-settle'); void cam.offsetWidth; cam.classList.add('cam-settle'); }
function focusMonitor(ms_=2500){ const m=$('#monitor'); m.classList.add('focus'); clearTimeout(focusMonitor.t); focusMonitor.t=setTimeout(()=>{ m.classList.remove('focus'); },ms_); }
function overlay(id,show){ $(id).classList.toggle('show',show); }

/* ---------------- 左侧资料抽屉 ---------------- */
function openDrawer(tab,refresh=false){
  const info=CASE.info[tab];
  const btn=$(`.sidenav button[data-tab=${tab}]`);
  const drawer=$('#drawer');
  if(!refresh && drawer.classList.contains('show') && btn.classList.contains('on')){ closeDrawer(); return; }
  $$('.sidenav button').forEach(b=>b.classList.toggle('on',b===btn));
  btn.classList.remove('hint'); navSeen[tab]=true;
  $('#drawerTitle').textContent=info.title;
  const sec=s=>`<h4>${escapeHTML(s.h)}</h4>`+(s.rows?`<table>${s.rows.map(([k,v,style])=>`<tr${style==='warn'?' class="preop-drawer-warn"':''}><td>${escapeHTML(k)}</td><td>${escapeHTML(v)}</td></tr>`).join('')}</table>`:`<p>${escapeHTML(s.text)}</p>`);
  const sections=[];
  if(P.active || tab==='case') sections.push(...info.sections);
  if(!P.active){
    if(S.stage?.history && (tab==='lab'||tab==='case')) sections.push({h:`${S.stage.name} · 病程记录`,text:S.stage.history});
    if(S.q?.tabs.includes(tab) && S.q.context) sections.unshift({h:'本题病例记录',text:S.q.context});
  }
  $('#drawerBody').innerHTML=sections.length?sections.map(sec).join(''):'<p>本题未提供此类资料。</p>';
  drawer.inert=false;
  drawer.classList.add('show');
  if(!refresh) A.click();
}
function closeDrawer(){ $('#drawer').classList.remove('show'); $('#drawer').inert=true; $$('.sidenav button').forEach(b=>b.classList.remove('on')); }
function refreshDrawer(){
  const current=$('.sidenav button.on');
  if(current) openDrawer(current.dataset.tab,true);
}

/* ---------------- 时间轴 ---------------- */
function renderTimeline(){
  const n=CASE.stages.length;
  $('#tlNodes').innerHTML=CASE.stages.map((st,i)=>{
    const cls = i<S.stageIdx||(S.won&&i===S.stageIdx)?'done':i===S.stageIdx?'cur':'';
    const label = i===S.stageIdx && !S.won ? `当前节点 <b id="tlNow">${hms(S.clock)}</b>` : `${st.name}<b>${ms(st.clock/60)}</b>`;
    const title = i===S.stageIdx && !S.won ? `${st.name}` : '';
    return `<div class="tl-node ${cls}" style="left:${i/(n-1)*100}%" title="${title}"><i></i><span>${label}</span></div>`;
  }).join('');
  // 关键时刻（诱导开始 / 给药完成 / 插管成功 / 通气确认 / 固定完成 …）
  let lastPos=-1, fill=Math.max(0,S.stageIdx)/(n-1);
  const marks=(S.marks||[]).filter(m=>{ const st=CASE.stages[m.stage]; return m.clock>st.clock+0.5; });
  $('#tlNodes').insertAdjacentHTML('beforeend',marks.map(m=>{
    const st=CASE.stages[m.stage], next=CASE.stages[m.stage+1];
    const span=next?next.clock-st.clock:300;
    let pos=(m.stage+clamp((m.clock-st.clock)/span,0.08,0.88))/(n-1);
    if(lastPos>=0) pos=Math.max(pos,lastPos+0.018);   // 相邻时刻保持最小间距
    const up=lastPos>=0 && pos-lastPos<0.06; lastPos=pos; fill=Math.max(fill,pos);
    return `<div class="tl-mark${up?' up':''}" style="left:${pos*100}%" title="${m.label} ${hms(m.clock)}"><i></i><span>${m.label}</span></div>`;
  }).join(''));
  $('#tlFill').style.width=(fill*100)+'%';
}

/* ---------------- 题目卡片 ---------------- */
function renderQuestion(){
  const q=S.q; if(!q) return;
  $('#quiz').classList.remove('reading');
  $('#quizHeading').textContent='当前考点';
  $('#qSaved').hidden=true;
  refreshDrawer();
  $('#qMeta').textContent=`节点 ${S.stageIdx+1} / ${CASE.stages.length} · ${S.stage.name} · 第 ${S.qIdx+1} / ${S.questions.length} 题`;
  $('#qEvent').textContent=q.event||''; $('#qEvent').classList.toggle('show',!!q.event);
  $('#qText').textContent=q.number ? '考题 '+q.number+' · '+q.text : q.text;
  // 现场情况：情况与上一题相同时折叠，变化时展开提醒。
  const prev=S.qIdx>0?S.questions[S.qIdx-1].scene:null, scene=$('#qScene');
  scene.hidden=!q.scene; scene.querySelector('p').textContent=q.scene||'';
  scene.open=!!q.scene&&q.scene!==prev;
  scene.classList.toggle('changed',!!q.scene&&!!prev&&q.scene!==prev);
  $('#qProgress').hidden=true;
  const context=$('#qContext');
  context.hidden=!q.context; context.open=!!q.context;
  context.querySelector('p').textContent=q.context||'';
  $('#qType').textContent='主观题 · 请写出你的判断与处置';
  const inp=$('#qInput'); inp.value=''; inp.disabled=false;
  updateButtons();
  resetQuizScroll();
  A.readQuestion(spokenQuestion(q));
}
function resetQuizScroll(){
  $('.quiz-scroll').scrollTop=0;
  $('.or-controls').scrollTop=0;
}
// 朗读只念题干，不念「考题 N」；事件题先念事件名（如「心律失常。」）。
function spokenQuestion(q){ return (q.event?`${q.event}。`:'')+q.text; }
// 病程文字按时间点拆成手术进程，例如「11:25 手术开始：…；13:41 血气：…」。
function progressSteps(text){
  const parts=String(text||'').split(/(?<![\d.])(\d{1,2}:\d{2})(?!\d)/);
  const steps=[];
  if(parts[0].trim()) steps.push({time:'',text:parts[0].trim().replace(/[；;]$/,'')});
  for(let i=1;i<parts.length;i+=2){
    const body=(parts[i+1]||'').trim().replace(/^[\s:：]+/,'').replace(/[；;]$/,'');
    steps.push({time:parts[i],text:body});
  }
  return steps;
}
function updateButtons(){
  const ok=$('#okBtn'), bad=$('#badBtn'), inp=$('#qInput');
  $('[data-voice-for="qInput"]').disabled=submitMode!=='submit'||S.qPhase!=='ask';
  $('#qSave').disabled=submitMode!=='submit'||S.qPhase!=='ask';
  if(S.qPhase==='reading'){
    ok.disabled=false; ok.querySelector('span').textContent=`进入${CASE.stages[S.stageIdx+1]?.name||'下一节点'} →`;
    bad.style.display='none'; return;
  }
  if(submitMode==='finishing'){
    ok.disabled=true; ok.querySelector('span').textContent='节点已完成';
    bad.style.display='none'; inp.disabled=true; return;
  }
  if(submitMode==='next'){
    ok.disabled=false; ok.querySelector('span').textContent=S.qIdx<S.questions.length-1?'下一题 →':'完成本节点 →';
    bad.style.display='none'; inp.disabled=true; return;
  }
  bad.style.display='';
  if(submitMode==='busy'){ ok.disabled=bad.disabled=true; ok.querySelector('span').textContent='执行中…'; inp.disabled=true; return; }
  const can=S.qPhase==='ask';
  ok.disabled=bad.disabled=!can; inp.disabled=!can;
  ok.querySelector('span').textContent='模拟回答正确';
}
function setFeedback(kind,html){
  const f=$('#qFeedback'); f.className='q-feedback show '+kind; f.innerHTML=html;
  f.scrollIntoView({block:'nearest'});
}
function clearFeedback(){ $('#qFeedback').className='q-feedback'; }

function referenceHTML(q){
  const label=q.number?'院方参考答案':'参考答案';
  const ref='<div class="exp clinical-copy"><em>'+label+'</em>'+escapeHTML(E.reference(q))+'</div>';
  return q.number ? ref : ref+'<div class="exp"><em>临床处置</em>'+escapeHTML(q.explain)+'</div>';
}
function onAnswer(correct){
  if(S.over||S.paused||!S.running) return;
  A.stopSpeech();
  if(S.qPhase==='reading'){ E.continueHistory(); return; }
  if(submitMode==='next'){ A.click(); goNext(); return; }
  if(submitMode!=='submit') return;
  const r=E.simulate(correct,$('#qInput').value);
  if(!r) return;
  const q=r.q;
  const ref=referenceHTML(q);
  if(r.correct){
    hideProcedureHands();
    A.ok();
    setFeedback('good',`<b>✓ 判定：回答正确（模拟）</b>${ref}`);
    if(q.action){ submitMode='busy'; updateButtons(); playAction(q.action,()=>{ submitMode='next'; updateButtons(); }); }
    else { submitMode='next'; updateButtons(); }
  }else{
    A.bad(); playProcedureHands('failed'); shake(); focusMonitor();
    if(r.over) return;
    const why=q.type==='written' ? '请结合本题病例资料重新组织判断与处置。' : q.type==='multi'
      ? `作答遗漏关键项目或包含无关内容。${q.fbWrong||''}`
      : `本次处置按「${r.as}」处理：${r.fb||'该处置不符合当前情况。'}`;
    setFeedback('bad',`<b>✕ 判定：回答错误（模拟）</b>${why}<div class="exp"><em>请修改作答后重新提交</em></div>`);
    updateButtons();
  }
}
function goNext(){
  A.stopSpeech();
  const solved=S.qPhase==='solved';
  clearFeedback(); submitMode='submit';
  const r=E.next();
  if(r.type==='question'){ renderQuestion(); return; }
  const finish=()=>{ if(r.type==='review') showReview(); else showEval(r.ev); };
  if(!solved){ finish(); return; }
  submitMode='finishing'; updateButtons(); E.setPaused(true);
  playProcedureHands('completed',finish);
}

/* ---------------- 操作过程反馈 ---------------- */
const hands=$('#procedureHands');
let handsTimer;
function hideProcedureHands(){
  clearTimeout(handsTimer);
  delete hands.dataset.result;
}
function playProcedureHands(result,done){
  hideProcedureHands();
  const duration=reducedMotion.matches?450:result==='failed'?1150:1650;
  hands.style.setProperty('--gesture-time',duration+'ms');
  void hands.offsetWidth;
  hands.dataset.result=result;
  handsTimer=setTimeout(()=>{ hideProcedureHands(); done?.(); },duration);
}

function playAction(action,done){
  const p=$('#actionPanel');
  $('#apTitle').textContent='执行：'+action.title;
  $('#apSteps').innerHTML=action.steps.map(s=>`<li>${s}</li>`).join('');
  p.classList.remove('done'); p.classList.add('show');
  const lis=$$('#apSteps li'); let i=0;
  const next=()=>{
    if(i>0) lis[i-1].className='ok';
    if(i>=lis.length){
      p.classList.add('done'); $('#apTitle').textContent=action.title+' · 完成确认'; A.ok();
      setTimeout(()=>p.classList.remove('show'),1600); done(); return;
    }
    lis[i].className='run'; A.step(); i++; setTimeout(next,750);
  };
  next();
}

/* ---------------- 节点评价 / 结束 ---------------- */
function bars(ev){
  return [['反应速度',ev.speed],['处理准确性',ev.acc],['患者稳定程度',ev.stable],['节点综合',ev.total]]
    .map(([n,v])=>`<div class="ebar"><span>${n}</span><div class="track"><i data-w="${v}"></i></div><b>${v}</b></div>`).join('');
}
function animateBars(root){ setTimeout(()=>root.querySelectorAll('.track i').forEach(i=>i.style.width=i.dataset.w+'%'),60); }
function showEval(ev){
  E.setPaused(true);
  $('#evStageIdx').textContent=`节点 ${S.stageIdx+1} / ${CASE.stages.length} · 阶段评价`;
  $('#evTitle').textContent=`${ev.stage} · 完成`;
  const g=$('#evGrade'); g.textContent=ev.grade; g.className='grade '+ev.grade;
  $('#evBars').innerHTML=bars(ev); animateBars($('#evBars'));
  $('#evAnswers').innerHTML=S.questions.map((q,i)=>`<div class="ans"><b>第 ${i+1} 题${q.event?' · '+q.event:''}</b>${referenceHTML(q)}</div>`).join('');
  overlay('#evalOverlay',true);
  $('#evalOverlay .eval-details').scrollTop=0;
  $('#evNext').focus({preventScroll:true});
}
function stageAnswers(){
  return CASE.stages.filter(st=>st.questions.length).map((st,i)=>{
    const qs=st.questions;
    return `<div class="ans"><b>${i+1}. ${st.name}</b>${qs.map(q=>`· ${escapeHTML(E.reference(q))}`).join('<br>')}</div>`;
  }).join('');
}
function showEnd(win){
  E.setPaused(true); renderTimeline();
  const card=$('#endCard'); card.classList.toggle('fail',!win);
  const avg=S.stats.length?Math.round(S.stats.reduce((a,s)=>a+s.total,0)/S.stats.length):0;
  const grade=!win?'F':avg>=90?'A':avg>=75?'B':avg>=60?'C':'D';
  $('#endEyebrow').textContent=win?'考核结果 · 通过':'考核结果 · 未通过';
  $('#endTitle').textContent=win?'已完成术后复盘':'本次练习结束';
  $('#endSub').textContent=win
    ?`已完成 ${CASE.totalQuestions} 道题。术中节点综合得分 ${avg}。`
    :`${S.cause}。在「${S.stage.name}」节点发生。下方公布全部节点的参考答案。`;
  const g=$('#endGrade'); g.textContent=grade; g.className='grade '+grade;
  $('#endStages').innerHTML=(S.stats.length?S.stats.map(s=>`<div class="srow"><span>${s.stage}</span><small>${hms(s.startClock)} → ${hms(s.endClock)}</small><span class="g grade-${s.grade}" style="color:${s.grade==='A'?'var(--teal)':s.grade==='B'?'#8ce8ff':s.grade==='C'?'var(--gold)':'var(--red)'}">${s.grade}</span></div>`).join(''):'<div class="srow"><span>未完成任何节点</span></div>')
    + (S.stats.length?`<div style="margin-top:10px">${bars({speed:avgOf('speed'),acc:avgOf('acc'),stable:avgOf('stable'),total:avg})}</div>`:'');
  $('#endLog').replaceChildren(...[...preopLog,...S.log.slice().reverse()].map(logRow));
  $('#endAnswers').innerHTML=win?'':`<h4>全部节点参考答案</h4><div class="eval-answers">${stageAnswers()}</div>`;
  $('#postopReference').hidden=!win;
  overlay('#endOverlay',true); animateBars(card);
}
function showReview(){
  closeDrawer();
  $('#stage').inert=true;
  E.setPaused(true);
  const review=CASE.review;
  // 表格里没有术后阶段时直接结束。
  if(!review){ E.completeReview('（本病例无术后复盘题）'); showEnd(true); return; }
  $('#postopContext').textContent=review.context;
  $('#postopQuestion').textContent=`考题 ${review.number} · ${review.text}`;
  overlay('#postopOverlay',true);
  $('#postopQuestion').tabIndex=-1;
  $('#postopQuestion').focus({preventScroll:true});
  A.readQuestion(review.text);
}
$('#postopSubmit').onclick=()=>{
  A.stopSpeech();
  const input=$('#postopAnswer');
  const answer=input.value.trim();  // 复盘为开放作答，填写任意内容即可提交
  if(!answer){ $('#postopStatus').textContent='请先填写复盘意见。'; input.focus(); return; }
  if(!E.completeReview(answer)) return;
  const reference=$('#postopReference');
  reference.textContent='院方参考答案\n'+CASE.review.reference;
  reference.hidden=false; input.disabled=true;
  $('#postopSubmit').disabled=$('[data-voice-for="postopAnswer"]').disabled=true;
  overlay('#postopOverlay',false); showEnd(true);
};
function avgOf(k){ return Math.round(S.stats.reduce((a,s)=>a+s[k],0)/S.stats.length); }

/* ---------------- 医护语音 + 字幕 ---------------- */
const WHO={nurse:'巡回护士',surgeon:'术者',senior:'上级医师'};
let subT;
function speak(text,who){
  const b=$('#subWho'); b.textContent=WHO[who]||'医护'; b.className=who||'';
  $('#subTxt').textContent=text;
  const el=$('#subtitle'); el.classList.add('show');
  clearTimeout(subT); subT=setTimeout(()=>el.classList.toggle('show',false),Math.max(3000,text.length*260));
  A.say(text,who);
}

/* ---------------- 扣分飘字 ---------------- */
function popAt(el,text){
  const r=el.getBoundingClientRect(), p=document.createElement('div');
  p.className='pop'; p.textContent=text;
  p.style.left=(r.left+r.width/2-24)+'px'; p.style.top=(r.bottom+4)+'px';
  const layer=$('#popLayer'); layer.appendChild(p);
  setTimeout(()=>{ if(p.parentNode) layer.removeChild(p); },1500);
}

/* ---------------- 环境音（器械 / 电凝） ---------------- */
setInterval(()=>{
  if(!S.running||S.paused||S.over||!S.stage) return;
  const amb=S.stage.ambience||[];
  if(amb.includes('instruments') && Math.random()<.22) A.clink();
  if(amb.includes('cautery') && Math.random()<.06) A.cautery(0.6+Math.random()*1.2);
},1000);

/* ---------------- 暂停 ---------------- */
function blockingOverlay(){ return submitMode==='finishing'||['#transOverlay','#evalOverlay','#endOverlay','#startOverlay'].some(id=>$(id).classList.contains('show'))||tourOn; }
function setPause(p){
  if(!S.running||S.over||S.won) return;
  if(p && blockingOverlay()) return;
  manualPause=p; E.setPaused(p);
  overlay('#pauseOverlay',p);
  $('#pauseBtn').textContent=p?'▶':'⏸';
  if(window.speechSynthesis){ if(p) speechSynthesis.pause(); else speechSynthesis.resume(); }
}

/* ---------------- 新手导览（首次进入显示一次） ---------------- */
const TOUR=[
  ['#monitor','监护仪','屏幕标出病例记录的时点。拖动右下角或点击 +／− 可调整大小，点击百分比恢复默认。'],
  ['#sideNav','病例 / 麻醉 / 检验 / 用药','随时调阅资料；带黄点的是当前节点最相关的资料。'],
  ['#quiz','当前考点','阅读情境，在倒计时内写出你的判断与处置。演示版用「模拟回答正确 / 错误」两个按钮判分。'],
  ['#timeline','节点进度',CASE.stages.map(st=>st.name).join(' → ')+'，当前节点高亮显示。'],
];
let tourI=0;
function tourDone(){ try{ return localStorage.getItem('lc_tour_v1')==='1'; }catch(e){ return false; } }
function startTour(){ tourOn=true; tourI=0; E.setPaused(true); $('#tour').classList.add('show'); showTourStep(); }
function showTourStep(){
  const [sel,title,text]=TOUR[tourI], el=$(sel), h=$('#tourHole'), b=$('#tourBubble');
  el.scrollIntoView({block:'nearest'});
  const rr=el.getBoundingClientRect();
  Object.assign(h.style,{left:(rr.left-6)+'px',top:(rr.top-6)+'px',width:(rr.width+12)+'px',height:(rr.height+12)+'px'});
  $('#tourStep').textContent=`界面导览 ${tourI+1} / ${TOUR.length}`;
  $('#tourTitle').textContent=title; $('#tourText').textContent=text;
  $('#tourNext').textContent=tourI===TOUR.length-1?'开始考核':'下一步';
  const bw=320, vw=innerWidth, vh=innerHeight;
  let left=rr.right+18, top=rr.top;
  if(left+bw>vw-12) left=rr.left-bw-18;
  if(left<12){ left=Math.min(vw-bw-12,Math.max(12,rr.left)); top=rr.top>vh/2?rr.top-210:rr.bottom+18; }
  left=Math.max(parseFloat(document.documentElement.style.getPropertyValue('--or-safe-x'))||0, left);
  b.style.left=Math.min(vw-bw-12,left)+'px'; b.style.top=clamp(top,12,vh-230)+'px';
}
function endTour(){
  tourOn=false; $('#tour').classList.toggle('show',false); E.setPaused(false);
  try{ localStorage.setItem('lc_tour_v1','1'); }catch(e){}
}

/* ---------------- 引擎事件 ---------------- */
E.on('stage',({stage,index})=>{
  closeDrawer(); clearFeedback(); submitMode='submit';
  // 直接按第一题的画面设置，避免先闪一下节点底图。
  questionScene(stage,stage.history?null:stage.questions[0]);
  settleCam($('#sceneCam'));
  hideProcedureHands();
  if(stage.gesture){
    hands.dataset.stage=stage.gesture;
    for(const side of ['left','right']) hands.querySelector('.hand-'+side).src='assets/hands/'+stage.gesture+'-'+side+'.webp';
  }
  if(stage.history){
    // 没有考题的节点：突出手术进程，按病程里的时间点逐条列出。
    $('#quiz').classList.add('reading'); $('#quizHeading').textContent='手术进程';
    $('#qMeta').textContent=`节点 ${index+1} / ${CASE.stages.length} · ${stage.name} · 病程阅读`; $('#qEvent').classList.remove('show');
    $('#qText').textContent=stage.name;
    const scene=$('#qScene'); scene.hidden=!stage.intro; scene.open=true; scene.classList.remove('changed');
    scene.querySelector('p').textContent=stage.intro||'';
    $('#qContext').hidden=true;
    const steps=progressSteps(stage.history), list=$('#qProgress');
    list.innerHTML=steps.map((s,i)=>`<li style="--i:${i}">${s.time?`<time>${escapeHTML(s.time)}</time>`:''}<p>${escapeHTML(s.text)}</p></li>`).join('');
    list.hidden=false;
    const times=steps.map(s=>s.time).filter(Boolean);
    $('#sceneCaption').textContent=times.length?`${stage.name} · ${times[0]} → ${times[times.length-1]}`:stage.scene;
    updateButtons();
    resetQuizScroll();
    A.readQuestion(`${stage.name}。${stage.history}`);
  }
  // 入室时用当前模拟生命征铺满第一屏，此后保留同一块屏的连续轨迹。
  if(index===0) for(let i=0;i<300;i++) sampleWaves(1/60);
  renderVitals(); drawWaves();
  $('.vrow.nibp label').innerHTML=`${index<2?'BP':'ABP'} <i>mmHg</i>`;
  if(!stage.history) $('#sceneCaption').textContent=stage.scene;
  $$('.sidenav button').forEach(b=>b.classList.toggle('hint',b.dataset.tab===stage.navHint));
  renderTimeline();
  // 节点过场
  E.setPaused(true);
  $('#transIdx').textContent=`节点 ${index+1} / ${CASE.stages.length}`;
  $('#transName').textContent=stage.name;
  $('#transClock').textContent=hms(stage.clock);
  $('#transIntro').textContent=stage.intro;
  overlay('#transOverlay',true);
  setTimeout(()=>{ overlay('#transOverlay',false); if(index===0&&!tourDone()) startTour(); else E.setPaused(false); },2800);
});
E.on('question',()=>{ questionScene(S.stage,S.q); renderQuestion(); renderVitals(); });
E.on('event',({title})=>{
  $('#eventTitle').textContent=title; const b=$('#eventBanner'); b.classList.add('show');
  setTimeout(()=>b.classList.remove('show'),3800);
  shake(); focusMonitor(4000); A.alarm(3);
});
function logRow({clock,msg,lv,audio}){
  const row=document.createElement('div'); row.className=`lrow ${lv}`;
  const time=document.createElement('time'); time.textContent=clock===undefined?'术前':hms(clock);
  const message=document.createElement('span'); message.textContent=msg;
  if(audio){
    const player=document.createElement('audio');
    player.controls=true; player.preload='none'; player.src=audio;
    player.setAttribute('aria-label','回放术前作答录音');
    message.append(player);
  }
  row.append(time,message);
  return row;
}
E.on('log',l=>{ $('#logList').prepend(logRow(l)); });
E.on('beat',spo2=>{ A.beat(spo2); if(S.alarm&&S.alarm.level===3) A.thump(); });
E.on('say',({text,who,delay})=>{
  // 等过场 / 导览 / 暂停结束后再说话
  const go=()=>{ if(S.over) return; if(S.paused){ setTimeout(go,500); return; } speak(text,who); };
  setTimeout(go,(delay||0)*1000);
});
E.on('breath',mech=>{ if(mech) A.breath(); });
E.on('alarmSound',a=>A.alarm(a.level,a.kind));
E.on('mark',()=>renderTimeline());
E.on('timeout',({q})=>{
  A.stopSpeech();
  A.bad(); shake(); focusMonitor();
  setFeedback('reveal',`<b>⏱ 超时 · 延误处理</b>请对照本题参考答案。${referenceHTML(q)}`);
  submitMode='next'; updateButtons();
});
E.on('arrest',()=>{
  A.stopSpeech();
  A.bad(); shake();
  $('#eventTitle').textContent='练习储备耗尽'; $('#eventBanner').classList.add('show');
  setTimeout(()=>showEnd(false),2600);
});

/* ---------------- 波形 ---------------- */
const gauss=(x,m,s)=>Math.exp(-((x-m)**2)/(2*s*s));
const ecgVal=u=>0.10*gauss(u,.16,.028)-0.13*gauss(u,.29,.012)+1.05*gauss(u,.315,.0105)-0.26*gauss(u,.345,.016)+0.26*gauss(u,.52,.052);
const plethVal=u=>0.85*gauss(u,.27,.10)+0.32*gauss(u,.53,.075)-0.05;
const co2Val=u=>u<.12?0:u<.23?(u-.12)/.11:u<.66?0.88+(u-.23)/.43*0.12:u<.77?1-(u-.66)/.11:0;
const W={ecg:[],pleth:[],co2:[],paw:[]}, ph={c:0,r:0};
let lastHeartRecord=null;
const waveCfg=[{id:'#wEcg',k:'ecg',c:'#3ce57b',base:.68,amp:.5},{id:'#wPleth',k:'pleth',c:'#38d8ff',base:.78,amp:.6},{id:'#wCo2',k:'co2',c:'#ffd84d',base:.86,amp:.62},{id:'#wPaw',k:'paw',c:'#e8eef5',base:.86,amp:.7}];
let sizes=[];
// 监护面板固定在左上角，独立于背景和镜头。
const roomPlate=$('#roomPlate');
const monitor=$('#monitor');
const monitorSmaller=$('#monitorSmaller'), monitorLarger=$('#monitorLarger'), monitorReset=$('#monitorReset');
const minMonitorZoom=80, maxMonitorZoom=165, monitorZoomStep=10;
let monitorZoom=100, visibleMonitorZoom=100;
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
let sceneRequest=0;
function questionScene(stage,q){
  document.body.classList.toggle('monitor-off',q?.monitor===false);
  const request=++sceneRequest;
  loadScenePhoto(q,stage).then(photo=>{
    if(request!==sceneRequest) return;
    roomPlate.classList.toggle('subject-right',!!photo&&CASE.id==='lmx-liver'&&q?.number===6);
    if(photo) roomPlate.style.setProperty('--scene-photo',`url("${photo.url}")`);
    else roomPlate.style.removeProperty('--scene-photo');
  });
  const next=CASE.stages[S.stageIdx+1];
  if(next) void loadScenePhoto(next.questions[0],next);
}
if(CASE.stages[0]) void loadScenePhoto(CASE.stages[0].questions[0],CASE.stages[0]);
if(CASE.review) loadScenePhoto(CASE.review).then(photo=>{
  if(photo) $('#postopOverlay').style.setProperty('--postop-photo',`url("${photo.url}")`);
});
function layout(){
  const scene=$('#scene'), width=scene.clientWidth, height=scene.clientHeight;
  if(!width || !height) return;
  const sceneBox=scene.getBoundingClientRect();
  const desktop=matchMedia('(min-width:861px)').matches;
  const limitRight=desktop?$('#quiz').getBoundingClientRect().left-sceneBox.left-16:width-8;
  // 桌面为资料导航留出高度，同时给答题栏预留间距。
  const maxWidth=limitRight-monitor.offsetLeft, maxHeight=height-monitor.offsetTop-(desktop?76:6);
  const zoomLimit=Math.max(1,Math.min(maxMonitorZoom,
    Math.floor(100*Math.min(maxWidth/monitor.offsetWidth,maxHeight/monitor.offsetHeight))));
  const zoomFloor=Math.min(minMonitorZoom,zoomLimit);
  visibleMonitorZoom=clamp(monitorZoom,zoomFloor,zoomLimit);
  const scale=visibleMonitorZoom/100;
  monitor.style.setProperty('--monitor-scale',scale);
  monitorSmaller.disabled=visibleMonitorZoom<=zoomFloor;
  monitorLarger.disabled=visibleMonitorZoom>=zoomLimit;
  monitorReset.textContent=visibleMonitorZoom+'%';
  monitorReset.setAttribute('aria-label','恢复默认大小，当前 '+monitorReset.textContent);
  // 监护面板固定在左上角：其他浮层（导航、事件横幅、手部动画）按面板的实际位置避让。
  const m=monitor.getBoundingClientRect();
  if(m.width){
    const root=document.documentElement.style;
    root.setProperty('--or-safe-x',Math.ceil(m.right-sceneBox.left+16)+'px');
    root.setProperty('--or-screen-bottom',Math.ceil(m.bottom-sceneBox.top+12)+'px');
  }
  const d=Math.min(4,(window.devicePixelRatio||1)*Math.max(1,scale));
  sizes=waveCfg.map(c=>{
    const cv=$(c.id), w=cv.clientWidth, h=cv.clientHeight;
    const pixelWidth=Math.max(1,Math.round(w*d)), pixelHeight=Math.max(1,Math.round(h*d));
    if(cv.width!==pixelWidth) cv.width=pixelWidth;
    if(cv.height!==pixelHeight) cv.height=pixelHeight;
    const ctx=cv.getContext('2d'); ctx.setTransform(d,0,0,d,0,0);
    return {w,h,ctx};
  });
}
function setMonitorZoom(value){
  monitorZoom=clamp(Math.round(value),minMonitorZoom,maxMonitorZoom);
  layout();
  drawWaves();
}
monitorSmaller.onclick=()=>setMonitorZoom(visibleMonitorZoom-monitorZoomStep);
monitorLarger.onclick=()=>setMonitorZoom(visibleMonitorZoom+monitorZoomStep);
monitorReset.onclick=()=>setMonitorZoom(100);
const monitorResize=$('#monitorResize');
let monitorDrag=null;
monitorResize.addEventListener('pointerdown',e=>{
  if(e.button!==0||!e.isPrimary) return;
  e.preventDefault();
  monitorResize.setPointerCapture(e.pointerId);
  monitorDrag={x:e.clientX,y:e.clientY,width:monitor.offsetWidth,height:monitor.offsetHeight,zoom:visibleMonitorZoom};
  monitor.classList.add('resizing');
});
monitorResize.addEventListener('pointermove',e=>{
  if(!monitorDrag||!monitorResize.hasPointerCapture(e.pointerId)) return;
  const {x,y,width,height,zoom}=monitorDrag;
  const delta=((e.clientX-x)*width+(e.clientY-y)*height)/(width*width+height*height);
  setMonitorZoom(zoom+delta*100);
});
monitorResize.addEventListener('lostpointercapture',()=>{
  monitorDrag=null;
  monitor.classList.remove('resizing');
});
function sampleWaves(dt){
  const v=S.cur||{};
  const alive=!S.over;
  // 范围只用于驱动示意波形，屏上的数字始终显示院方原始范围。
  const rate=parseFloat(S.record?.hr??lastHeartRecord?.hr);
  if(!S.paused && S.running){ ph.c=(ph.c+dt*(rate||0)/60)%1; ph.r=(ph.r+dt*(v.rr||0)/60)%1; }
  W.ecg.push(alive?ecgVal(ph.c)+(Math.random()-.5)*.015:(Math.random()-.5)*.01);
  W.pleth.push(alive?plethVal((ph.c+.86)%1)*(0.3+(v.spo2||0)/100*0.7)*(clamp(v.map||0,30,100)/90):0);
  W.co2.push(alive&&S.capno&&v.rr>0?co2Val(ph.r)*((v.co2||0)/40):0);
  // 正压通气压力曲线：快速上升 → 平台 → 呼气回落到 PEEP
  const pk=v.paw||0, u=ph.r, peep=Math.min(1,5/Math.max(pk,5));
  const shape=u<.08?u/.08:u<.33?0.86+0.14*(1-(u-.08)/.25):u<.43?0.86-(0.86-peep)*(u-.33)/.1:peep;
  W.paw.push(alive&&pk>=2&&v.rr>0?shape*pk/35:0);
  for(const k in W) if(W[k].length>400) W[k].shift();
}
function drawWaves(){
  waveCfg.forEach((c,i)=>{
    const o=sizes[i]; if(!o) return; const {w,h,ctx}=o;
    ctx.clearRect(0,0,w,h);
    ctx.strokeStyle='rgba(60,120,130,.13)'; ctx.lineWidth=1; ctx.beginPath();
    for(let x=0;x<w;x+=20){ctx.moveTo(x,0);ctx.lineTo(x,h);} ctx.stroke();
    if((c.k==='co2'&&!S.capno)||(c.k==='paw'&&!(S.cur.paw>=2))) return;
    const arr=W[c.k]; if(arr.length<2) return;
    if((c.k==='ecg'&&!lastHeartRecord)||(c.k==='pleth'&&!S.record?.spo2)) return;
    ctx.beginPath();
    const st=w/300;
    for(let j=0;j<arr.length;j++){ const x=w-(arr.length-1-j)*st, y=h*c.base-arr[j]*h*c.amp; j?ctx.lineTo(x,y):ctx.moveTo(x,y); }
    // 在浅色手术背景上保留波形轮廓。
    ctx.strokeStyle='rgba(2,9,14,.82)'; ctx.lineWidth=3.5; ctx.stroke();
    ctx.strokeStyle=c.c; ctx.lineWidth=1.7; ctx.shadowColor=c.c; ctx.shadowBlur=5;
    ctx.stroke(); ctx.shadowBlur=0;
  });
}

/* ---------------- 每帧刷新 ---------------- */
function renderVitals(){
  const rcd=S.record||{};
  if(rcd.hr!=null) lastHeartRecord=rcd;
  $('#ecgLabel').textContent=rcd.hr==null&&lastHeartRecord
    ? `ECG 示意 · 上次 ${lastHeartRecord.at} · ${lastHeartRecord.hr}/min` : 'ECG Ⅱ · 示意';
  // 病程回放：同一格里有多个时点时，监护从第一个时点动态过渡到最后一个。
  const monitorTime=$('#monitorTime');
  monitorTime.textContent=rcd.playing?`病程回放 · ${rcd.at}（${rcd.from} → ${rcd.to}）`:rcd.at?'记录 · '+rcd.at:'病例监护';
  monitorTime.title=monitorTime.textContent;
  monitor.classList.toggle('replaying',!!rcd.playing);
  const heartRate=$('#vHr');
  heartRate.textContent=rcd.hr??'—';
  heartRate.classList.toggle('value-range',String(rcd.hr).includes('～'));
  $('#vSpo2').textContent=rcd.spo2??'—';
  $('#vBp').textContent=rcd.bp??'—';
  $('#vBp').classList.toggle('bp-range',String(rcd.bp).includes('～'));
  $('#vMap').textContent=rcd.map?'('+rcd.map+')':'';
  for(const [id,key] of [['#vCo2','co2'],['#vRr','rr'],['#vPaw','paw'],['#vBis','bis']]) $(id).textContent=rcd[key]??'—';
  $$('.vrow').forEach(r=>{
    const k=r.dataset.k, l=S.levels[k]||0;
    r.classList.remove('lv1','lv2','lv3','resolved');
    if(l) r.classList.add('lv'+l); else if(S.resolved[k]>0) r.classList.add('resolved');
  });
  const al=S.alarm||{level:0,items:[]};
  const ma=$('#monAlarm'); ma.className='mon-alarm lv'+al.level;
  ma.textContent=al.level?al.items.map(a=>a.text).join(' · '):'病例回放';
  const sc=$('#scene');
  sc.classList.toggle('lv2',al.level===2); sc.classList.toggle('lv3',al.level===3||S.over);
  sc.classList.toggle('esc',!!al.escalated); sc.classList.toggle('hypox',Number.isFinite(rcd.spo2)&&rcd.spo2<86);
  ['lv1','lv2','lv3'].forEach(c=>monitor.classList.toggle(c,c==='lv'+al.level||(S.over&&c==='lv3')));
}
function renderClock(){
  const now=$('#tlNow'); if(now) now.textContent=hms(S.clock);
  const qt=$('#qTimer');
  if(S.qPhase==='ask'){
    const t=Math.max(0,S.qTimeLeft);
    $('#qTime').textContent=ms(Math.ceil(t));
    qt.className='qtimer'+(t<=10?' crit':t<=20?' warn':'');
    document.querySelector('.qbar').className='qbar'+(t<=10?' crit':t<=20?' warn':'');
    $('#qBar').style.width=clamp(t/S.q.time*100,0,100)+'%';
    const sec=Math.ceil(t);
    if(sec!==lastSec){ lastSec=sec; if(!S.paused && (sec<=10 || (S.alarm&&S.alarm.level===3&&sec%2===0))) A.tick(); }
  } else { $('#qBar').style.width='0%'; qt.className='qtimer idle'; $('#qTime').textContent=S.qPhase==='solved'?'已完成':'--:--'; }
  if(submitMode==='submit') updateSubmitLight();
}
let lastCan=null;
function updateSubmitLight(){ const c=S.qPhase+'|'+S.qIdx; if(c!==lastCan){ lastCan=c; updateButtons(); } }

let last=performance.now(), acc=0;
function loop(now){
  const dt=Math.min(.05,(now-last)/1000); last=now;
  requestAnimationFrame(loop);
  if(document.body.dataset.phase==='preop'){ drawPreopDust(dt); return; }
  E.tick(dt);
  if(!S.paused && !S.won) sampleWaves(dt);
  drawWaves();
  acc+=dt; if(acc>.1){ acc=0; renderVitals(); renderClock(); }
}

/* ---------------- 术前：与术中统一的场景动效 ---------------- */
const preopDust=Array.from({length:60},()=>({x:Math.random(),y:Math.random(),r:Math.random()*1.5+.4,vx:(Math.random()-.5)*.004,vy:-(Math.random()*.004+.001),a:Math.random()*.45+.12,p:Math.random()*6}));
function drawPreopDust(dt){
  const cv=$('#preopDust'); if(!cv||!cv.offsetWidth) return;
  const d=Math.min(2,window.devicePixelRatio||1), w=Math.round(cv.offsetWidth*d/2), h=Math.round(cv.offsetHeight*d/2);
  if(cv.width!==w||cv.height!==h){ cv.width=w; cv.height=h; }
  const ctx=cv.getContext('2d'); ctx.clearRect(0,0,w,h);
  preopDust.forEach(p=>{
    p.x+=p.vx*dt; p.y+=p.vy*dt; p.p+=dt;
    if(p.y<0.02){ p.y=0.95; p.x=Math.random(); }
    if(p.x<0||p.x>1) p.vx*=-1;
    ctx.fillStyle=`rgba(230,248,255,${p.a*(0.6+0.4*Math.sin(p.p*1.7))})`;
    ctx.beginPath(); ctx.arc(p.x*w,p.y*h,p.r,0,7); ctx.fill();
  });
}
let preopTransT;
function preopTransition(){
  const card=$('.preop-question');
  card.classList.remove('enter'); void card.offsetWidth; card.classList.add('enter');
  $('#transIdx').textContent=$('#preopCount').textContent;
  $('#transName').textContent=$('#preopTitle').textContent;
  $('#transClock').textContent='';
  $('#transIntro').textContent=$('#preopLocation').textContent;
  overlay('#transOverlay',true); A.whoosh(); A.step();
  clearTimeout(preopTransT); preopTransT=setTimeout(()=>overlay('#transOverlay',false),1500);
}

/* ---------------- 手术通知单（来自病例文件） ---------------- */
function renderNotice(){
  $('#surgeryName').textContent=CASE.surgery;
  document.title=`${CASE.system||'临床镜像'} · ${CASE.surgery}`;
  // 短条目放进表格；手术名占整行；较长的内容作为小节。
  const grid=[], sections=[];
  for(const [label,value] of CASE.notice||[]){
    if(/手术/.test(label)) grid.push(`<div class="sheet-operation"><label>${escapeHTML(label)}</label><b>${escapeHTML(value)}</b></div>`);
    else if(String(value).length<=16) grid.push(`<div><label>${escapeHTML(label)}</label><b>${escapeHTML(value)}</b></div>`);
    else sections.push(`<h3>${escapeHTML(label)}</h3><p class="sheet-p">${escapeHTML(value)}</p>`);
  }
  $('#noticeGrid').innerHTML=grid.join('');
  $('#noticeSections').innerHTML=sections.join('');
  const span=nums=>!nums.length?'':nums.length===1?`第 ${nums[0]} 题`:`${nums[0]}–${nums[nums.length-1]} 题`;
  const names={'术前':'术前访视与准备','术中':'术中考核','术后':'术后复盘'};
  $('#noticeFlow').innerHTML=(CASE.flow||[]).filter(f=>f.numbers.length)
    .map(f=>`<span>${names[f.phase]} · ${span(f.numbers)}</span>`).join('<i>→</i>');
  if(!CASE.preop.stages.length) $('#enterBtn').textContent='进入手术室 →';
}
renderNotice();

/* ---------------- 交互绑定 ---------------- */
const notice=$('#startOverlay');
function layoutNotice(){
  const w=notice.clientWidth,h=notice.clientHeight;
  if(!w||!h) return;
  const portrait=w<=h;
  const scale=Math.min((h-(portrait?76:0))/941,(w-12)/725);
  const extra=portrait?clamp((h-76)/scale-941,0,380):0;
  notice.style.setProperty('--notice-scale',scale);
  notice.style.setProperty('--notice-scale-x',Math.max(scale,Math.min(scale*1.24,w/1672)));
  notice.style.setProperty('--notice-ink',Math.max(20,13/scale)+'px');
  notice.style.setProperty('--notice-center',portrait?'calc(50% - 24px)':'50%');
  notice.style.setProperty('--notice-extra',extra+'px');
  notice.style.setProperty('--notice-top-image',941*(635+extra)/635+'px');
  notice.style.setProperty('--notice-half-height',((941+extra)*scale/2)+'px');
}
layoutNotice();
new ResizeObserver(layoutNotice).observe(notice);
function startOperative(handoff){
  closeDrawer(); clearTimeout(preopTransT); overlay('#transOverlay',false);
  $('#logDrawer').classList.remove('show');
  document.body.dataset.phase='operative';
  window.scrollTo(0,0);
  layout();
  A.ambientOn();
  E.start(handoff);
}
const P=window.createPreop({...CASE.preop,total:CASE.totalQuestions},{
  loadScenePhoto,
  shiftSubject:stage=>CASE.id==='lmx-liver'&&stage.number===4,
  refreshDrawer,
  onStage(tab){
    closeDrawer(); preopTransition();
    $$('.sidenav button').forEach(button=>button.classList.toggle('hint',button.dataset.tab===tab));
  },
  onHandoff:startOperative,
  log(msg,lv,audio){
    const entry={msg,lv,audio};
    preopLog.push(entry);
    $('#logList').prepend(logRow(entry));
  },
});
$('#enterBtn').onclick=()=>{
  A.unlock(); A.paper();
  overlay('#startOverlay',false);
  $('#stage').inert=false;
  // 表格里没有术前阶段时直接进入手术室。
  if(CASE.preop.stages.length) P.start(); else startOperative({rows:[]});
};
$('#qSave').onclick=()=>{
  const input=$('#qInput');
  if(!input.value.trim()){ toast('请先填写作答内容。'); input.focus(); return; }
  E.saveAnswer(input.value);
  $('#qSaved').hidden=false;
};
$('#qInput').addEventListener('input',()=>{ $('#qSaved').hidden=true; });
$('#okBtn').onclick=()=>onAnswer(true);
$('#badBtn').onclick=()=>onAnswer(false);
function currentQuestionSpeechText(){
  if(S.stage?.history && S.qPhase==='reading') return `${S.stage.name}。${S.stage.history}`;
  const q=S.q;
  if(!q) return '';
  return spokenQuestion(q);
}
const quizSpeechBtn=$('#quizSpeechBtn');
if(quizSpeechBtn){
  quizSpeechBtn.onclick=()=>{
    if(A.isSpeaking()) A.stopSpeech();
    else {
      const text=currentQuestionSpeechText();
      if(text) A.readQuestion(text);
    }
  };
}
const postopSpeechBtn=$('#postopSpeechBtn');
if(postopSpeechBtn){
  postopSpeechBtn.onclick=()=>{
    if(A.isSpeaking()) A.stopSpeech();
    else {
      const review=CASE.review;
      if(review) A.readQuestion(review.text);
    }
  };
}
A.onSpeechChange((speaking)=>{
  if(quizSpeechBtn){
    quizSpeechBtn.classList.toggle('speaking',speaking);
    quizSpeechBtn.textContent=speaking?'🔊 播报中…':'🔊 播报';
  }
  if(postopSpeechBtn){
    postopSpeechBtn.classList.toggle('speaking',speaking);
    postopSpeechBtn.textContent=speaking?'🔊 播报中…':'🔊 播报考题';
  }
});
$$('.sidenav button').forEach(b=>b.onclick=()=>openDrawer(b.dataset.tab));
$('#drawerClose').onclick=closeDrawer;
$('#logBtn').onclick=()=>$('#logDrawer').classList.toggle('show');
$('#logClose').onclick=()=>$('#logDrawer').classList.remove('show');
$('#muteBtn').onclick=()=>{ A.setMuted(!A.muted); $('#muteBtn').textContent=A.muted?'🔇':'🔊'; };
$('#restartBtn').onclick=()=>{
  if((!P.active&&(!S.running||S.over||S.won))||confirm('确定放弃本次考核并重新开始？')) location.reload();
};
$('#endRestart').onclick=()=>location.reload();
$('#endClose').onclick=()=>{ overlay('#endOverlay',false); $('#stage').inert=false; };
$('#evNext').onclick=()=>{ overlay('#evalOverlay',false); E.setPaused(false); E.nextStage(); };
document.addEventListener('visibilitychange',()=>{
  if(!S.running||S.over) return;
  if(manualPause||blockingOverlay()) return;
  E.setPaused(document.hidden);
});
const sceneLayoutObserver=new ResizeObserver(layout);
sceneLayoutObserver.observe($('#scene'));
sceneLayoutObserver.observe(monitor);
window.addEventListener('resize',()=>{ if(tourOn) showTourStep(); });
$('#pauseBtn').onclick=()=>setPause(!manualPause);
$('#resumeBtn').onclick=()=>setPause(false);
$('#tourNext').onclick=()=>{ A.click(); if(tourI<TOUR.length-1){ tourI++; showTourStep(); } else endTour(); };
$('#tourSkip').onclick=()=>{ A.click(); endTour(); };
document.addEventListener('keydown',e=>{
  const k=e.key.toLowerCase();
  if(e.target.closest?.('.monitor-tools, [data-text-size]')) return;
  if(k==='escape' && $('#drawer').classList.contains('show')){ closeDrawer(); return; }
  if($('#postopOverlay').classList.contains('show')){
    if((e.ctrlKey||e.metaKey)&&k==='enter'){ e.preventDefault(); $('#postopSubmit').click(); }
    return;
  }
  if(P.active){
    if((e.ctrlKey||e.metaKey)&&k==='enter'){ e.preventDefault(); $('#preopSubmit').click(); }
    return;
  }
  if((e.ctrlKey||e.metaKey)&&k==='enter'){ e.preventDefault(); if(!$('#okBtn').disabled) $('#okBtn').click(); return; }
  if(e.target.tagName==='INPUT'||e.target.tagName==='TEXTAREA'||e.ctrlKey||e.metaKey||e.altKey) return;
  if(tourOn){ if(k==='enter'||k===' '){ e.preventDefault(); $('#tourNext').click(); } if(k==='escape') endTour(); return; }
  if($('#evalOverlay').classList.contains('show')){ if(k==='enter'){ e.preventDefault(); $('#evNext').click(); } return; }
  if($('#startOverlay').classList.contains('show')){ if(k==='enter'){ e.preventDefault(); $('#enterBtn').click(); } return; }
  if(k==='p'){ setPause(!manualPause); return; }
  if(manualPause||S.paused||!S.running) return;
  if(k==='enter'&&submitMode==='next'){ e.preventDefault(); $('#okBtn').click(); return; }
});

/* ---------------- 启动 ---------------- */
renderTimeline();
layout();
requestAnimationFrame(loop);
})();
