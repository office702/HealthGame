/* =====================================================================
 * 界面层：只负责渲染与交互，所有医学数据来自 CASE，所有状态来自 Engine。
 * ===================================================================== */
(function(){
const $=s=>document.querySelector(s);
const $$=s=>[...document.querySelectorAll(s)];
// 病例数据由 js/case-loader.js 先加载（cases/<病例>/case.js，从案例信息填写表发布）。
const E=window.SimEngine, A=window.SimAudio, CASE=window.CASE_DATA;
const grading=window.AnswerGrading;
const schedule=window.CaseChallengeScenarios;
const timeoutResult=$('#timeoutResult');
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
const mediaRevision=new URLSearchParams(location.search).get('rev')||
  new URL(document.currentScript.src).searchParams.get('v');
function sceneMediaURL(path){
  const url=new URL(path.split('/').map(encodeURIComponent).join('/'),document.baseURI);
  if(mediaRevision) url.searchParams.set('rev',mediaRevision);
  return url.href;
}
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
      img.src=sceneMediaURL(path);
      sceneDecodes.set(path,img.decode().then(()=>img.src,()=>null));
    }
    const url=await sceneDecodes.get(path);
    if(url) return {url,custom,path};
  }
  return null;
}

const scenePlayers=new WeakMap();
function setSceneVideo(plate,path,onFrame){
  if(!plate) return;
  const previous=scenePlayers.get(plate);
  if(previous?.path===path) return;
  previous?.dispose();
  scenePlayers.delete(plate);
  if(!path) return;

  const url=sceneMediaURL(path);
  const video=document.createElement('video');
  video.className='scene-video';
  video.setAttribute('aria-hidden','true');
  video.autoplay=video.defaultMuted=video.muted=video.loop=video.playsInline=true;
  const controller=new AbortController();
  let bufferedUrl;
  scenePlayers.set(plate,{path,dispose(){
    controller.abort();
    video.remove();
    video.pause();
    video.removeAttribute('src');
    video.load();
    if(bufferedUrl) URL.revokeObjectURL(bufferedUrl);
  }});
  video.addEventListener('playing',()=>{
    if(!video.isConnected) return;
    video.dataset.playing='';
    onFrame?.();
  });
  const play=()=>void video.play().catch(()=>{});
  video.addEventListener('error',async()=>{
    if(controller.signal.aborted) return;
    delete video.dataset.playing;
    onFrame?.();
    if(bufferedUrl) return;
    // 用完整的文件副本回退到浏览器可寻址的 URL，兼容不支持 Range 的预览服务。
    try{
      const response=await fetch(url,{signal:controller.signal});
      if(!response.ok) return;
      const blob=await response.blob();
      if(controller.signal.aborted) return;
      bufferedUrl=URL.createObjectURL(blob);
      video.src=bufferedUrl;
      play();
    }catch{ /* 使用同一场景的背景图。 */ }
  });
  plate.prepend(video);
  video.src=url;
  play();
}

E.load(CASE,window.CASE_INDEX?.find(item=>item.id===CASE.id)?.version);
let S=E.state;
E.on('state',state=>{
  S=state;
  $('#practiceBar').hidden=state.practice?.kind!=='operative';
  $('#preopPracticeBar').hidden=state.practice?.kind!=='preop';
  $('#postopPracticeExit').hidden=state.practice?.kind!=='postop';
  if(state.practice) $('#practiceLabel').textContent='重练 · '+state.practice.title;
});
let submitMode='submit';   // submit | next | busy | finishing | timeout
let lastSec=-1, navSeen={}, manualPause=false, tourOn=false;
let stageTransitionTimer,eventTimer;
let reviewStartedAt=0;
const preopLog=[];
const entryPilot=CASE.id==='lmx-liver'?window.LMX_ENTRY_PILOT:null;
const operativePilot=CASE.id==='lmx-liver'?window.LMX_OPERATIVE_PILOT:null;
const openingRoundPoints={8:1,10:2,11:2};
const operativeTeaching=window.createOperativeTeaching(operativePilot,{
  escapeHTML, notify:toast, loadScenePhoto,
});
const drillPanel=$('#firstHypotensionDrill');
const decisionDrill=window.createDecisionDrill(drillPanel,operativePilot?.firstHypotension,{
  setActive(show){
    if(submitMode!=='submit'||!E.setDecisionRehearsal(show)) return false;
    A.stopSpeech();
    $('#quiz').classList.toggle('decision-running',show);
    updateButtons();
    return true;
  },
  refreshVitals(){
    for(const wave of Object.values(W)) wave.length=0;
    renderVitals();
  },
  alarm:(level)=>A.alarm(level),
});
const challenge=window.createCaseMechanicsControls(E,status=>{
  if(status==='stable') playProcedureHands('completed');
  renderVitals();
  renderClock();
});
const displayedRecord=()=>decisionDrill.frame?.record
  ||(S.operationVitals?{...S.record,...S.operationVitals,playing:false}:S.record);
const displayedAlarm=()=>decisionDrill.frame?.alarm||S.alarm;
const hasTeaching=q=>!!(checkFor(q)||prepFor(q)||operativeTeaching.lesson(q));
let preIncisionPending=false;
const checkFor=q=>entryPilot && q?.number===entryPilot.check.number ? entryPilot.check : null;
const prepFor=q=>entryPilot && q?.number===entryPilot.prep.number ? entryPilot.prep : null;
const prepSelection=new Set();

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
const visitPilot=CASE.id==='lmx-liver'?window.LMX_VISIT_PILOT:null;
const visitReport=$('#visitReport');
const nav=$('.sidenav');
const navButtons=new Map($$('.sidenav button').map(button=>[button.dataset.tab,button]));
function setVisitNavigation(visiting){
  for(const key of visiting?['case','lab','anes','drug']:navButtons.keys()) nav.append(navButtons.get(key));
  navButtons.get('lab').querySelector('span').textContent=visiting?'辅助检查':'检验';
  navButtons.get('anes').querySelector('span').textContent=visiting?'术前访视':'麻醉';
}
function showVisitReport(){
  closeDrawer();
  const liver=visitPilot.liverPanel.map(([item,value])=>
    `<tr><th scope="row">${escapeHTML(item)}</th><td>${escapeHTML(value)}</td><td>U/L</td><td class="visit-high" aria-label="升高">↑</td></tr>`
  ).join('');
  const other=CASE.info.lab.sections.flatMap(section=>section.rows||[])
    .filter(([label])=>label!=='肝功能').map(([label,value,status])=>
      `<div><dt>${escapeHTML(label)}</dt><dd${status==='warn'?' class="visit-high"':''}>${escapeHTML(value)}</dd></div>`
    ).join('');
  $('#visitReportBody').innerHTML=`
    <p class="visit-report-source">根据院方病例表和完善建议整理</p>
    <h3>肝功能</h3>
    <table><thead><tr><th scope="col">项目</th><th scope="col">结果</th><th scope="col">单位</th><th scope="col">提示</th></tr></thead>
      <tbody>${liver}</tbody></table>
    <h3>其它辅助检查</h3><dl>${other}</dl>`;
  if(!visitReport.open) visitReport.showModal();
  A.click();
}
function openDrawer(tab,refresh=false){
  if(tab==='lab'&&P.visiting){
    if(!refresh) showVisitReport();
    return;
  }
  const info=CASE.info[tab];
  const btn=$(`.sidenav button[data-tab=${tab}]`);
  const drawer=$('#drawer');
  if(tab==='prep'&&(!prepFor(S.q)||S.qPhase!=='ask')) return;
  if(!refresh && drawer.classList.contains('show') && btn.classList.contains('on')){ closeDrawer(); return; }
  $$('.sidenav button').forEach(b=>b.classList.toggle('on',b===btn));
  btn.classList.remove('hint'); navSeen[tab]=true;
  $('#prepNav').setAttribute('aria-expanded',String(tab==='prep'));
  $('#prepDrawerActions').hidden=tab!=='prep';
  if(tab==='prep'){
    renderPrepDrawer();
    drawer.inert=false;
    drawer.classList.add('show');
    if(!refresh) A.click();
    return;
  }
  $('#drawerTitle').textContent=P.visiting&&tab==='anes'?'术前访视':info.title;
  const sec=s=>`<h4>${escapeHTML(s.h)}</h4>`+(s.rows?`<table>${s.rows.map(([k,v,style])=>`<tr${style==='warn'?' class="preop-drawer-warn"':''}><td>${escapeHTML(k)}</td><td>${escapeHTML(v)}</td></tr>`).join('')}</table>`:`<p>${escapeHTML(s.text)}</p>`);
  const sections=[];
  if(P.active || tab==='case') sections.push(...info.sections);
  if(!P.active){
    if(S.stage?.history && (tab==='lab'||tab==='case')) sections.push({h:`${S.stage.name} · 病程记录`,text:S.stage.history});
    if(S.q?.tabs.includes(tab) && S.q.context && !concealCaseContext(S.q)) sections.unshift({h:'本题病例记录',text:S.q.context});
  }
  $('#drawerBody').innerHTML=sections.length?sections.map(sec).join(''):'<p>本题未提供此类资料。</p>';
  drawer.inert=false;
  drawer.classList.add('show');
  if(!refresh) A.click();
}
function closeDrawer(){
  $('#drawer').classList.remove('show');
  $('#drawer').inert=true;
  $('#prepNav').setAttribute('aria-expanded','false');
  $$('.sidenav button').forEach(b=>b.classList.remove('on'));
}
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
const qDefaultNote=$('#qNote').textContent;
const qDefaultPlaceholder=$('#qInput').placeholder;
function renderPrepDrawer(){
  const prep=prepFor(S.q);
  $('#drawerTitle').textContent=prep.title;
  const body=$('#drawerBody');
  body.innerHTML=`<p>${escapeHTML(prep.prompt)}</p>
    ${prep.groups.map(({id,label,options})=>`<fieldset class="prep-group"><legend>${escapeHTML(label)}</legend>
      ${options.map(([name],i)=>`<label><input type="checkbox" value="${id}-${i}" ${prepSelection.has(id+'-'+i)?'checked':''}> ${escapeHTML(name)}</label>`).join('')}
    </fieldset>`).join('')}`;
  body.querySelectorAll('input').forEach(input=>input.onchange=()=>{
    if(input.checked) prepSelection.add(input.value);
    else prepSelection.delete(input.value);
    $('#prepCount').textContent=`已选 ${prepSelection.size} 项`;
    A.select();
  });
}
function renderEntryTeaching(q){
  const check=checkFor(q), prep=prepFor(q);
  const lesson=operativeTeaching.lesson(q);
  operativeTeaching.render(q);
  $('#prepSummary').hidden=!prep;
  $('#prepNav').hidden=!prep;
  $('#quiz').classList.toggle('entry-exercise',hasTeaching(q));
  $('#qSave').hidden=hasTeaching(q);
  if(prep){
    prepSelection.clear();
    if(grading.prefill) for(const {id,options} of prep.groups){
      options.forEach(([,source],index)=>{ if(source) prepSelection.add(id+'-'+index); });
    }
    $('#prepPrompt').textContent=prep.prompt;
    $('#prepCount').textContent=`已选 ${prepSelection.size} 项`;
  }
  $('#qNote').textContent=grading.prefill ? '已预填示例，可编辑后提交 DeepSeek 核验。'
    : grading.enabled&&hasTeaching(q) ? '提交后由 DeepSeek 按院方得分点核验。'
    : check||prep||lesson ? '提交后对照本病例要点，可继续下一步。' : qDefaultNote;
  $('#qType').textContent=check ? '麻醉方核对 · 请填写你的核对项'
    : prep ? '监护选择理由（可选）' : lesson&&q.number===7 ? '用药与维持思路（可选）' : '主观题 · 请写出你的判断与处置';
  $('#qInput').placeholder=check ? '写下麻醉方还要核对的项目……'
    : prep ? '结合本病例补充监护选择和理由……'
    : lesson&&q.number===7 ? '说明你选择药物、调整用量和维持麻醉的依据……' : qDefaultPlaceholder;
}
function concealCaseContext(q){
  const answering=S.qPhase==='ask'||S.qPhase==='roundFeedback';
  return !!operativeTeaching.lesson(q)&&answering&&[7,10,13].includes(q.number);
}
function renderQuestion(){
  const q=S.q; if(!q) return;
  $('#quiz').classList.remove('reading');
  $('#quiz').classList.remove('decision-running');
  decisionDrill.render(S.practice?q:null);
  challenge.render();
  lastSec=-1;
  const check=checkFor(q), prep=prepFor(q);
  $('#quizHeading').textContent='主线考题';
  $('#sceneCaption').textContent=prep?prep.title:S.stage.scene;
  $('#qSaved').hidden=true;
  refreshDrawer();
  $('#qMeta').textContent=`节点 ${S.stageIdx+1} / ${CASE.stages.length} · ${S.stage.name} · 第 ${S.qIdx+1} / ${S.questions.length} 题`;
  $('#qEvent').textContent=q.event||''; $('#qEvent').classList.toggle('show',!!q.event);
  // 三方核查的现场情况已放到画面上，其他题在现场变化时展开。
  const prev=S.qIdx>0?S.questions[S.qIdx-1].scene:null, scene=$('#qScene');
  scene.hidden=!q.scene; scene.querySelector('p').textContent=q.scene||'';
  if(operativeTeaching.lesson(q)&&q.number===7) scene.querySelector('p').textContent='诱导前准备已核对。请选择用药，再进入剂量追问和插管回放。';
  scene.open=!!q.scene&&q.scene!==prev&&!check&&!decisionDrill.available;
  scene.classList.toggle('changed',!!q.scene&&!!prev&&q.scene!==prev);
  $('#qProgress').hidden=true;
  const context=$('#qContext');
  context.hidden=!q.context||concealCaseContext(q); context.open=!context.hidden&&!check&&!decisionDrill.available;
  context.querySelector('p').textContent=q.context||'';
  if($('.sidenav button[data-tab=prep].on')) closeDrawer();
  renderEntryTeaching(q);
  renderTeacherQuestion(q);
  const inp=$('#qInput'); inp.value=grading.example(q.number); inp.disabled=false;
  $('#qType').hidden=inp.hidden=$('[data-voice-for="qInput"]').hidden=false;
  updateButtons();
  resetQuizScroll();
  if(!S.paused) speakOperativeQuestion({includeRoleIntro:true});
}
function resetQuizScroll(){
  $('.quiz-scroll').scrollTop=0;
  $('.or-controls').scrollTop=0;
}
function teacherQuestion(q){
  return checkFor(q)?.question||operativeTeaching.questionText(q)||q?.text||'';
}
function questionHeading(q){
  const text=teacherQuestion(q);
  return q.number?`考题 ${q.number} · ${text}`:text;
}
function renderTeacherQuestion(q){
  $('#qSpeaker').hidden=!hasTeaching(q);
  $('#qText').textContent=questionHeading(q);
}
function speakOperativeQuestion({includeRoleIntro=false}={}){
  if(S.qPhase==='reading'){
    const text=preIncisionPending?operativePilot.preIncision:`${S.stage.name}。${S.stage.history}`;
    if(challenge.requestCue) A.saySequence([challenge.requestCue,{text,who:'examiner'}]);
    else A.readQuestion(text);
    return;
  }
  const q=S.q, text=teacherQuestion(q), check=checkFor(q);
  if(!text) return;
  if(includeRoleIntro&&!check&&challenge.questionCue){
    const cue=challenge.questionCue;
    A.saySequence([cue,{text,who:hasTeaching(q)?'senior':'examiner'}]);
  }
  else if(hasTeaching(q)) A.say(text,'senior');
  else A.readQuestion(text);
}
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
  const canSubmit=submitMode==='submit'&&S.qPhase==='ask';
  const waiting=submitMode==='grading';
  const assessedQuestion=grading.enabled&&hasTeaching(S.q);
  $('#operativeTeaching').inert=waiting;
  ok.hidden=bad.hidden=assessedQuestion&&(canSubmit||waiting);
  document.querySelector('#quiz .kbd-tip').hidden=grading.enabled;
  drillPanel.hidden=!decisionDrill.available||S.qPhase!=='decision'&&!canSubmit;
  $('#prepNav').disabled=$('#prepOpen').disabled=!canSubmit;
  const submit=$('#entrySubmit');
  submit.hidden=(!canSubmit&&!waiting)||!hasTeaching(S.q);
  submit.disabled=waiting;
  submit.textContent=waiting?'AI 核验中…':prepFor(S.q)?'提交准备清单':checkFor(S.q)?'提交麻醉方核对'
    : S.q?.number===7?(operativeTeaching.followup?'提交剂量':'确认诱导用药')
    : operativeTeaching.lesson(S.q)?.followup&&!operativeTeaching.followup?'提交本轮作答':'提交作答';
  $('[data-voice-for="qInput"]').disabled=submitMode!=='submit'||S.qPhase!=='ask';
  $('#qSave').disabled=submitMode!=='submit'||S.qPhase!=='ask';
  if(waiting){ ok.disabled=bad.disabled=inp.disabled=true; return; }
  if(S.qPhase==='reading'){
    ok.disabled=false;
    ok.querySelector('span').textContent=preIncisionPending?'核查完成，开始手术 →'
      : `进入${CASE.stages[S.stageIdx+1]?.name||'下一节点'} →`;
    bad.style.display='none'; return;
  }
  if(S.qPhase==='decision'){
    ok.disabled=bad.disabled=inp.disabled=true;
    return;
  }
  if(S.qPhase==='roundFeedback'){
    ok.disabled=false;
    ok.querySelector('span').textContent=S.q.number===7?'进入剂量追问 →':'进入下一轮 →';
    bad.style.display='none'; inp.disabled=true; return;
  }
  if(submitMode==='finishing'){
    ok.disabled=true; ok.querySelector('span').textContent='节点已完成';
    bad.style.display='none'; inp.disabled=true; return;
  }
  if(submitMode==='timeout'){
    ok.disabled=bad.disabled=inp.disabled=true;
    ok.querySelector('span').textContent='本题已超时';
    return;
  }
  if(submitMode==='next'){
    ok.disabled=false;
    ok.querySelector('span').textContent=S.qStat?.timedOut&&S.operation?.crisis?'带教接手，继续病例 →'
      : checkFor(S.q)?'进入诱导前准备 →':S.qIdx<S.questions.length-1?'下一题 →'
      : S.practice?'查看重练对比 →':'完成本节点 →';
    bad.disabled=true; bad.style.display='none'; inp.disabled=true; return;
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
function clearFeedback(){
  const feedback=$('#qFeedback');
  feedback.className='q-feedback';
  feedback.replaceChildren();
}

function referenceHTML(q){
  const label=q.number?'院方参考答案':'参考答案';
  const ref='<div class="exp clinical-copy"><em>'+label+'</em>'+escapeHTML(E.reference(q))+'</div>';
  return q.number ? ref : ref+'<div class="exp"><em>临床处置</em>'+escapeHTML(q.explain)+'</div>';
}
async function requestOperativeGrade(q,answer){
  const state=S, attempt=S.qStat;
  closeDrawer();
  S.grading=true;
  submitMode='grading';
  updateButtons();
  setFeedback('good','<b>DeepSeek 正在核对得分点…</b>');
  const grade=await grading.grade(q.number,answer);
  state.grading=false;
  if(S!==state||S.qStat!==attempt||S.over) return null;
  submitMode='submit';
  updateButtons();
  if(grade.error){
    setFeedback('bad',`<b>评分暂未完成</b><p>${escapeHTML(grade.error)}</p>`);
    return null;
  }
  return grade;
}
function gradeHTML(grade){
  if(!grade) return '';
  const lines=grading.summary(grade).split('\n');
  return `<b>${escapeHTML(lines[0])}</b>${lines.slice(1).map(line=>`<p>${escapeHTML(line)}</p>`).join('')}`;
}
function gradeKind(grade){
  return grade?.points.some(point=>!point.earned)?'bad':'good';
}
async function completeEntryExercise(){
  if(S.over||S.paused||submitMode!=='submit'||S.qPhase!=='ask') return;
  const q=S.q, check=checkFor(q), prep=prepFor(q), text=$('#qInput').value.trim();
  if(check&&!text){ toast('请先填写麻醉方的核对项。'); $('#qInput').focus(); return; }
  if(prep&&!prepSelection.size){
    toast('请先勾选诱导前准备项目。');
    if(!$('#prepNav').classList.contains('on')) $('#prepOpen').click();
    return;
  }
  let answer=text, feedback='', narration='';
  if(check){
    const missing=check.points.filter(([,matches,coveredBy])=>!coveredBy&&!matches.test(text)).map(([label])=>label);
    feedback=missing.length
      ? `本次文字中未匹配到以下要点，请对照院方参考答案复核。${listedPoints(missing)}`
      : '本次文字已匹配麻醉方需补充的核对要点，请对照院方参考答案复核细节。';
    narration=missing.length ? `请再核对：${missing.join('；')}。三方核查完成，下一步进入诱导前准备。`
      : '三方核查完成，请对照参考答案复核细节。下一步进入诱导前准备。';
  }else{
    const selected=[], missing=[], extra=[];
    for(const {id,label,options} of prep.groups){
      options.forEach(([name,source],i)=>{
        if(prepSelection.has(id+'-'+i)){
          selected.push(name);
          if(!source) extra.push(name);
        }else if(source) missing.push(`${label} · ${name}（${source}）`);
      });
    }
    answer=preparationAnswer(selected,text);
    feedback=missing.length
      ? `请复核本例需要准备的项目。${listedPoints(missing)}`
      : '已覆盖病例记录及参考要点中的准备项目。';
    if(extra.length) feedback+=`<p>额外准备项：${escapeHTML(extra.join('、'))}。请按现场备用需求复核。</p>`;
    narration=missing.length ? '请查看清单反馈，复核遗漏项目。核对完成后，继续进入麻醉诱导。' : '诱导前准备核对完成。下一步进入麻醉诱导。';
  }
  const grade=grading.enabled?await requestOperativeGrade(q,answer):null;
  if(grading.enabled&&!grade) return;
  if(!E.completeWritten(answer,false,grade)) return;
  closeDrawer();
  A.stopSpeech();
  A.ok();
  setFeedback(gradeKind(grade),`${gradeHTML(grade)}<b>已记录 · ${check?'麻醉方核对':'准备清单'}反馈</b>${check&&grade?'':feedback}${referenceHTML(q)}`);
  submitMode='next'; updateButtons();
  $('#qFeedback').scrollIntoView({block:'start'});
  A.say(check&&grade ? '请对照院方参考答案，复核三方核查内容。' : narration,'senior');
}
function listedPoints(points){
  return `<ul class="entry-points">${points.map(point=>`<li>${escapeHTML(point)}</li>`).join('')}</ul>`;
}
function preparationAnswer(selected,text){
  return [selected.length&&`准备项目：${selected.join('、')}`,text&&`监护理由：${text}`].filter(Boolean).join('\n');
}
function questionDraft(){
  const input=$('#qInput'), text=input.value.trim(), prep=prepFor(S.q);
  if(prep){
    const selected=prep.groups.flatMap(({id,options})=>options.filter((_,i)=>prepSelection.has(id+'-'+i)).map(([name])=>name));
    return preparationAnswer(selected,text);
  }
  return operativeTeaching.lesson(S.q)?operativeTeaching.draft(input):text;
}
function finishInduction(){
  if(!operativeTeaching.lesson(S.q)||S.q.number!==7) return;
  E.confirmAirway();
  $('#sceneCaption').textContent='10:57 · 插管完成 · 已连接麻醉机';
  const state=$('#qScene');
  state.querySelector('p').textContent='病例记录：气管插管成功，已连接麻醉机进行机械通气。';
  questionScene(S.stage,S.q);
  renderVitals();
}
async function completeOperativeExercise(){
  if(S.over||S.paused||submitMode!=='submit'||S.qPhase!=='ask') return;
  const input=$('#qInput'), result=operativeTeaching.submit(input);
  if(!result) return;
  const grade=grading.enabled?await requestOperativeGrade(S.q,result.answer):null;
  if(grading.enabled&&!grade) return;
  if(result.next){
    if(grade&&!E.recordWrittenGrade(result.answer,grade)) return;
    result.accept();
    if(!grade) E.saveAnswer(result.answer);
    if(!E.setRoundFeedback(true)) return;
    A.stopSpeech();
    const pointCount=openingRoundPoints[S.q.number];
    const thisRound=grade&&pointCount?{...grade,points:grade.points.slice(0,pointCount)}:grade;
    setFeedback(gradeKind(thisRound),`${gradeHTML(thisRound)}<b>本轮反馈</b><p>${escapeHTML(result.roundFeedback)}</p>`);
    updateButtons();
    $('#okBtn').focus({preventScroll:true});
    return;
  }
  const q=E.completeWritten(result.answer,false,grade);
  if(!q) return;
  A.stopSpeech();
  A.ok();
  operativeTeaching.lock();
  if(q.number===7) finishInduction();
  setFeedback(gradeKind(grade),`${gradeHTML(grade)}<b>已记录 · 本例回顾</b>${result.feedback}${referenceHTML(q)}`);
  submitMode='next'; updateButtons();
  $('#qFeedback').scrollIntoView({block:'start'});
  if(result.speech) A.say(result.speech,'senior');
}
function advanceOperativeRound(){
  if(!E.setRoundFeedback(false)) return;
  const input=$('#qInput'), doses=S.q.number===7;
  operativeTeaching.advanceRound(input);
  clearFeedback();
  $('#qType').hidden=input.hidden=doses;
  $('[data-voice-for="qInput"]').hidden=doses;
  renderTeacherQuestion(S.q);
  updateButtons();
  resetQuizScroll();
  (doses?$('#inductionDoses input'):input)?.focus({preventScroll:true});
  speakOperativeQuestion();
}
function onAnswer(correct){
  if(S.over||S.paused||!S.running||S.qPhase==='decision') return;
  A.stopSpeech();
  if(S.qPhase==='reading'){
    if(preIncisionPending){
      preIncisionPending=false;
      questionScene(S.stage,S.q);
      renderHistory(S.stage,S.stageIdx);
    }else E.continueHistory();
    return;
  }
  if(S.qPhase==='roundFeedback'){
    if(correct) advanceOperativeRound();
    return;
  }
  if(submitMode==='next'){
    if(correct){ A.click(); goNext(); }
    return;
  }
  if(submitMode!=='submit') return;
  if(grading.enabled&&hasTeaching(S.q)) return;
  const r=E.simulate(correct,questionDraft());
  if(!r) return;
  const q=r.q;
  const ref=referenceHTML(q);
  if(r.correct){
    if(prepFor(q)) closeDrawer();
    hideProcedureHands();
    A.ok();
    if(operativeTeaching.lesson(q)){
      operativeTeaching.lock();
      if(q.number===7) finishInduction();
    }
    const induction=operativeTeaching.lesson(q)&&q.number===7
      ? `<div class="exp clinical-copy"><em>本例用药与插管记录</em>${escapeHTML(q.context)}</div>` : '';
    setFeedback('good',`<b>✓ 判定：回答正确（模拟）</b>${induction}${ref}`);
    if(q.action){ submitMode='busy'; updateButtons(); playAction(q.action,()=>{ submitMode='next'; updateButtons(); }); }
    else { submitMode='next'; updateButtons(); }
  }else{
    A.bad(); playProcedureHands('failed'); shake(); focusMonitor();
    if(r.over) return;
    challenge.showGhost(q.number,'wrong-answer');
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
  if(r.type==='question') return;
  if(r.type==='practiceComplete'){ finishPractice(); return; }
  const finish=async()=>{
    if(r.type!=='review'){ showEval(r.ev); return; }
    if(grading.enabled) await showPhaseResult('术中',operativeLearningRows());
    showReview();
  };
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
const results=window.createResults({caseData:CASE,escapeHTML,reference:E.reference,logRow,onPractice:startPractice});
function showEnd(){
  E.setPaused(true);
  $('#stage').inert=true;
  A.stopSpeech(); A.ambientOff();
  closeDrawer(); $('#logDrawer').classList.remove('show');
  renderTimeline();
  const ability=operativePilot&&CASE.review ? summarizeLearningReview() : null;
  results.show(S,preopLog,ability,E.practices);
  if(S.won&&ability?.gradedMode) void grading.showPhaseReview('总评分',ability,true).then(results.playBarrage);
  else results.playBarrage();
}
function clearPracticeUi(){
  clearTimeout(stageTransitionTimer);
  clearTimeout(preopTransT);
  clearTimeout(eventTimer);
  clearTimeout(subT);
  clearTimeout(focusMonitor.t);
  hideProcedureHands();
  A.stopSpeech();
  closeDrawer();
  $('#logDrawer').classList.remove('show');
  for(const id of ['#transOverlay','#pauseOverlay','#postopOverlay','#eventBanner','#actionPanel','#subtitle']) overlay(id,false);
  $('#monitor').classList.remove('focus');
  manualPause=false;
  $('#pauseBtn').textContent='⏸';
  lastHeartRecord=lastOxygenRecord=lastPressureRecord=null;
  for(const wave of Object.values(W)) wave.length=0;
}
function startPractice(id){
  const group=E.practices.find(item=>item.id===id);
  if(!group) return;
  clearPracticeUi();
  results.close();
  $('#stage').inert=false;
  $('#logList').replaceChildren();
  document.body.dataset.phase=group.kind==='preop'?'preop':'operative';
  window.scrollTo(0,0);
  E.startPractice(id);
  if(group.kind==='preop') P.start({practice:true});
  else if(group.kind==='postop') showReview();
  else{ layout(); A.ambientOn(); }
}
function restoreFullCase(){
  if(S.practice?.kind==='preop') P.stop();
  if(!E.restoreFullCase()) return false;
  clearPracticeUi();
  A.ambientOff();
  document.body.dataset.phase='operative';
  setVisitNavigation(false);
  $('#stage').inert=true;
  $('#logList').replaceChildren(...S.log.map(logRow),...preopLog.slice().reverse().map(logRow));
  renderTimeline();
  if(S.stage) questionScene(S.stage,S.q);
  if(S.q){
    renderQuestion();
    $('#qInput').value=S.qStat?.answer||'';
  }
  renderVitals();
  return true;
}
function finishPractice(){
  const group=S.practice;
  const rows=group.kind==='preop' ? S.handoff.learning
    : group.kind==='postop' ? [operativeLearningRow(CASE.review,S.reviewResult)]
    : S.assessments.map(attempt=>operativeLearningRow(attempt.question,attempt));
  const ability=window.summarizeAbilityReview(rows,group.questions.length,true);
  const attempt=window.CaseMechanicsReport.practiceSnapshot(group,S,ability);
  if(restoreFullCase()) results.renderPractice(group.id,attempt);
}
$$('[data-practice-exit]').forEach(button=>button.onclick=()=>{
  if(restoreFullCase()) results.reopen();
});
function showReview(){
  closeDrawer();
  $('#stage').inert=true;
  E.setPaused(true);
  const review=CASE.review;
  // 表格里没有术后阶段时直接结束。
  if(!review){ E.completeReview('（本病例无术后复盘题）'); showEnd(); return; }
  $('#postopContext').textContent=review.context;
  $('#postopQuestion').textContent=questionHeading(review);
  $('#postopSpeaker').hidden=!hasTeaching(review);
  $('#postopSimPass').hidden=!operativePilot||grading.enabled;
  $('#postopAnswer').value=grading.example(review.number);
  $('#postopStatus').textContent=grading.prefill?'已预填示例，可编辑后提交。':'';
  $('#postopSubmit').textContent=S.practice?'提交复盘并查看重练对比':'提交复盘并查看总评';
  $('#postopAnswer').disabled=$('#postopSubmit').disabled=$('#postopSimPass').disabled=
    $('[data-voice-for="postopAnswer"]').disabled=$('#postopHandoffChoice').disabled=false;
  const run=S.mechanics;
  $('#postopHandoff').hidden=!run;
  $('#postopHandoff').open=false;
  if(run){
    const clues=[];
    if(run.dialogue) clues.push('术前访视 · '+run.dialogue.clue);
    if(S.handoff?.medicationList){
      const {checked,available,pending}=schedule.historyClue;
      const status=S.handoff.medicationList;
      clues.push('补充病史 · '+(status==='checked'?checked:status==='revealed'?available:pending));
    }
    if(run.interlude?.result) clues.push('术中沟通 · '+run.interlude.result);
    const timeouts=run.evaluations.filter(entry=>entry.status==='timeout').length;
    clues.push(timeouts?'术中超时 '+timeouts+' 次，可补充带教接手经过。':'可交接关键体征变化、已做操作和待办。');
    $('#postopHandoffClues').textContent=clues.join(' ');
    $('#postopHandoffChoice').value='';
    $('#postopHandoffFeedback').textContent='';
  }
  reviewStartedAt=performance.now();
  overlay('#postopOverlay',true);
  $('#postopQuestion').tabIndex=-1;
  $('#postopQuestion').focus({preventScroll:true});
  speakReviewQuestion();
}
function speakReviewQuestion(){
  const review=CASE.review;
  if(!review) return;
  const text=teacherQuestion(review);
  if(hasTeaching(review)) A.say(text,'senior');
  else A.readQuestion(text);
}
function operativeLearningRow(q,result){
  const reply=result?.simulated?'':result?.answer;
  if(result?.grade) return {
    number:q.number,label:q.event||q.text,reference:q.reference,points:grading.entries(result.grade),
    source:result.grade.source,timedOut:result.timedOut,reply,
  };
  let points=operativeTeaching.points(q,reply);
  const check=checkFor(q), prep=prepFor(q);
  if(check) points=check.points.filter(([, ,coveredBy])=>!coveredBy).map(([label,re])=>[label,!!reply&&re.test(reply)]);
  if(prep){
    points=[
      ['覆盖常规监护', /心电监护/, /脉搏血氧/, /无创血压/, /呼气末二氧化碳/],
      ['覆盖本例强化监测', /有创测压/, /中心静脉压/, /血气/],
      ['结合出血与手术风险说明监护理由', /出血|低CVP|大量输血|容量|大手术/i],
    ].map(([label,...patterns])=>[label,!!reply&&patterns.every(re=>re.test(reply))]);
  }
  return {number:q.number,label:q.event||q.text,reference:q.reference,points,simulated:result?.simulated,timedOut:result?.timedOut,reply};
}
function operativeLearningRows(){
  const answers=new Map(S.assessments.map(result=>[result.number,result]));
  return CASE.stages.flatMap(stage=>stage.questions.map(q=>operativeLearningRow(q,answers.get(q.number))));
}
function summarizeLearningReview(){
  const rows=[...(S.handoff?.learning||[]),...operativeLearningRows(),operativeLearningRow(CASE.review,S.reviewResult)];
  return window.summarizeAbilityReview(rows,CASE.totalQuestions,S.won,grading.enabled);
}
function showPhaseResult(phase, rows){
  const count=new Set(rows.map(row=>row.number)).size;
  return grading.showPhaseReview(phase,window.summarizeAbilityReview(rows,count,true,true));
}
const handoffFeedback={
  summary:'已向接手同事说明变化、已做操作和待办。',
  delegate:'接手同事已确认沟通待办与后续负责人。',
  received:'记录已转交，接手同事会核对关键变化。',
};
const handoffChoice=$('#postopHandoffChoice');
handoffChoice.onchange=()=>{
  $('#postopHandoffFeedback').textContent=handoffFeedback[handoffChoice.value]||'';
};
async function submitReview(simulated=false){
  A.stopSpeech();
  const input=$('#postopAnswer');
  if(input.disabled||simulated&&grading.enabled) return;
  const answer=simulated?'':input.value.trim();
  if(!simulated&&!answer){ $('#postopStatus').textContent='请先填写复盘意见。'; input.focus(); return; }
  const choice=handoffChoice.value;
  const handoff=choice ? {choice,label:handoffChoice.selectedOptions[0].textContent,note:handoffFeedback[choice]} : null;
  const duration=Math.round((performance.now()-reviewStartedAt)/100)/10;
  let grade=null;
  if(grading.enabled){
    const session=S;
    input.disabled=handoffChoice.disabled=$('#postopSubmit').disabled=true;
    $('#postopStatus').textContent='DeepSeek 正在核对得分点…';
    grade=await grading.grade(CASE.review.number,answer);
    if(S!==session) return;
    if(grade.error){
      input.disabled=handoffChoice.disabled=$('#postopSubmit').disabled=false;
      $('#postopStatus').textContent=grade.error;
      return;
    }
  }
  if(!E.completeReview(answer,simulated,handoff,duration,grade)) return;
  input.disabled=handoffChoice.disabled=true;
  $('#postopSimPass').disabled=$('#postopSubmit').disabled=$('[data-voice-for="postopAnswer"]').disabled=true;
  $('#postopStatus').textContent='';
  if(!S.practice&&grading.enabled) await showPhaseResult('术后',[operativeLearningRow(CASE.review,S.reviewResult)]);
  overlay('#postopOverlay',false);
  if(S.practice){ finishPractice(); return; }
  showEnd();
}
$('#postopSubmit').onclick=()=>submitReview();
$('#postopSimPass').onclick=()=>submitReview(true);

/* ---------------- 医护语音 + 字幕 ---------------- */
const WHO={nurse:'巡回护士',surgeon:'术者',senior:'上级医师'};
let subT;
function showSubtitle(text,who){
  const b=$('#subWho'); b.textContent=WHO[who]||'医护'; b.className=who||'';
  $('#subTxt').textContent=text;
  const el=$('#subtitle'); el.classList.add('show');
  clearTimeout(subT); subT=setTimeout(()=>el.classList.toggle('show',false),Math.max(3000,text.length*260));
}
function speak(text,who){
  showSubtitle(text,who);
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
function blockingOverlay(){ return S.grading||submitMode==='finishing'||timeoutResult.open||results.open||['#transOverlay','#evalOverlay','#startOverlay'].some(id=>$(id).classList.contains('show'))||tourOn; }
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
  ['#quiz','主线考题','阅读情境，提交你的判断与处置。场景中的可选操作可以跳过。'],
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
  speakOperativeQuestion({includeRoleIntro:true});
  try{ localStorage.setItem('lc_tour_v1','1'); }catch(e){}
}

/* ---------------- 引擎事件 ---------------- */
function renderHistory(stage,index,speakNow=true){
  $('#quiz').classList.add('reading'); $('#quizHeading').textContent=preIncisionPending?'切皮前核查':'手术进程';
  $('#qMeta').textContent=`节点 ${index+1} / ${CASE.stages.length} · ${stage.name} · 病程阅读`;
  $('#qEvent').classList.remove('show');
  $('#qText').textContent=preIncisionPending?'切皮前再次核对':stage.name;
  const scene=$('#qScene');
  scene.hidden=!stage.intro||preIncisionPending; scene.open=true; scene.classList.remove('changed');
  scene.querySelector('p').textContent=stage.intro||'';
  for(const id of ['#qSpeaker','#qContext','#operativeTeaching','#firstHypotensionDrill','#prepSummary','#prepNav']) $(id).hidden=true;
  const steps=preIncisionPending?[{text:operativePilot.preIncision}]:progressSteps(stage.history);
  if(!preIncisionPending) E.openTeamRequest();
  challenge.render();
  const list=$('#qProgress');
  list.innerHTML=steps.map((s,i)=>`<li style="--i:${i}">${s.time?`<time>${escapeHTML(s.time)}</time>`:''}<p>${escapeHTML(s.text)}</p></li>`).join('');
  list.hidden=false;
  const times=steps.map(s=>s.time).filter(Boolean);
  $('#sceneCaption').textContent=preIncisionPending?'切皮前核查':times.length?`${stage.name} · ${times[0]} → ${times[times.length-1]}`:stage.scene;
  updateButtons();
  resetQuizScroll();
  if(speakNow) speakOperativeQuestion();
}
E.on('stage',({stage,index})=>{
  const entering=S;
  closeDrawer(); clearFeedback(); submitMode='submit';
  preIncisionPending=!!operativePilot&&stage.id==='surgery-n5';
  // 直接按第一题的画面设置，避免先闪一下节点底图。
  questionScene(stage,stage.history?null:stage.questions[0]);
  settleCam($('#sceneCam'));
  hideProcedureHands();
  if(stage.gesture){
    hands.dataset.stage=stage.gesture;
    for(const side of ['left','right']) hands.querySelector('.hand-'+side).src='assets/hands/'+stage.gesture+'-'+side+'.webp';
  }
  if(stage.history) renderHistory(stage,index,false);
  else challenge.render();
  // 入室时用当前模拟生命征铺满第一屏，此后保留同一块屏的连续轨迹。
  if(index===0) for(let i=0;i<300;i++) sampleWaves(1/60);
  renderVitals(); drawWaves();
  if(!stage.history) $('#sceneCaption').textContent=stage.scene;
  $$('.sidenav button').forEach(b=>b.classList.toggle('hint',b.dataset.tab===stage.navHint));
  renderTimeline();
  // 节点过场
  E.setPaused(true);
  $('#transIdx').textContent=S.practice?'重练 · '+S.practice.title:`节点 ${index+1} / ${CASE.stages.length}`;
  $('#transName').textContent=stage.name;
  $('#transClock').textContent=hms(stage.clock);
  $('#transIntro').textContent=operativePilot&&stage.id==='induction-n4'
    ? '诱导前准备已完成。进入用药与剂量讨论，随后回放插管与机械通气。' : stage.intro;
  overlay('#transOverlay',true);
  clearTimeout(stageTransitionTimer);
  stageTransitionTimer=setTimeout(()=>{
    if(S!==entering||S.stage!==stage) return;
    overlay('#transOverlay',false);
    if(index===0&&!tourDone()) startTour();
    else {
      E.setPaused(false);
      speakOperativeQuestion({includeRoleIntro:true});
      if(S.practice) $('#qText').focus({preventScroll:true});
    }
  },2800);
});
E.on('question',()=>{ questionScene(S.stage,S.q); renderQuestion(); renderVitals(); });
E.on('event',({title})=>{
  $('#eventTitle').textContent=title; const b=$('#eventBanner'); b.classList.add('show');
  clearTimeout(eventTimer);
  eventTimer=setTimeout(()=>b.classList.remove('show'),3800);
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
  const session=S, {stage,q}=S;
  const go=()=>{
    if(S!==session||S.stage!==stage||(q&&S.q!==q)||S.over||!S.running) return;
    if(S.paused){ setTimeout(go,500); return; }
    speak(text,who);
  };
  setTimeout(go,(delay||0)*1000);
});
E.on('breath',mech=>{ if(mech) A.breath(); });
E.on('alarmSound',a=>A.alarm(a.level,a.kind));
E.on('crisisCue',({text,who})=>{
  challenge.showCrisisCue(text,WHO[who]||'医护');
  A.say(text,who);
});
E.on('mark',()=>renderTimeline());
E.on('beforeTimeout',()=>E.saveAnswer(questionDraft()));
function showTimeoutResult(q,saved){
  const crisis=S.operation.crisis;
  const reason=crisis&&S.mechanics.remaining>0.000001?'循环储备耗尽':crisis?'危机时限耗尽':'本题操作时限耗尽';
  const title=$('#timeoutResultTitle');
  title.textContent=crisis?(S.practice?'本次重练失败':'本局挑战失败'):'本题超时';
  $('#timeoutResultContext').textContent=`${S.stage.name} · 第 ${q.number} 题`;
  $('#timeoutResultMessage').textContent=reason+'。'+saved+(crisis?'可查看解析，再决定是否由带教接手继续。':'可查看本题解析后继续。');
  $('#timeoutResultEnd').hidden=!crisis;
  $('#timeoutResultEnd').textContent=S.practice?'结束重练并查看对比':'结束本局并查看结算';
  submitMode='timeout';
  E.setPaused(true);
  updateButtons();
  if($('#gasReport').open) $('#gasReport').close();
  timeoutResult.showModal();
  challenge.showGhost(q.number,'timeout',timeoutResult);
  title.focus({preventScroll:true});
}
$('#timeoutResultReview').onclick=()=>timeoutResult.close();
timeoutResult.addEventListener('close',()=>{
  if(!timeoutResult.open) window.CommentBarrage.stop(timeoutResult);
  if(submitMode!=='timeout'||!S.running||S.qPhase!=='revealed') return;
  submitMode='next';
  E.setPaused(document.hidden);
  updateButtons();
  const feedback=$('#qFeedback');
  feedback.focus({preventScroll:true});
  feedback.scrollIntoView({block:'nearest'});
});
$('#timeoutResultEnd').onclick=()=>{
  if(!E.finishFailedChallenge()) return;
  submitMode='submit';
  timeoutResult.close();
  if(S.practice) finishPractice(); else showEnd();
};
E.on('timeout',({q,ended})=>{
  A.stopSpeech();
  if(ended){
    A.bad();
    if($('#gasReport').open) $('#gasReport').close();
    showEnd();
    return;
  }
  if(prepFor(q)) closeDrawer();
  A.bad(); shake(); focusMonitor();
  if(operativeTeaching.lesson(q)){
    operativeTeaching.lock();
    if(q.number===7) finishInduction();
  }
  const note=operativeTeaching.lesson(q)&&q.number===7
    ? `<div class="exp clinical-copy"><em>本例用药及上级接手后的插管回放</em>${escapeHTML(q.context)}</div>` : '';
  const saved=S.qStat.answer?'已保存当前作答。':'';
  setFeedback('reveal',`<b>⏱ 超时 · 延误处理</b>${saved}请对照本题参考答案。${note}${referenceHTML(q)}`);
  if(S.operation) showTimeoutResult(q,saved);
  else{ submitMode='next'; updateButtons(); }
});
E.on('arrest',()=>{
  A.stopSpeech();
  A.bad();
  const session=S;
  queueMicrotask(()=>{
    if(S!==session) return;
    if(timeoutResult.open) timeoutResult.close();
    if($('#gasReport').open) $('#gasReport').close();
    if(S.practice) finishPractice(); else showEnd();
  });
});

/* ---------------- 波形 ---------------- */
const gauss=(x,m,s)=>Math.exp(-((x-m)**2)/(2*s*s));
const ecgVal=u=>0.10*gauss(u,.16,.028)-0.13*gauss(u,.29,.012)+1.05*gauss(u,.315,.0105)-0.26*gauss(u,.345,.016)+0.26*gauss(u,.52,.052);
const plethVal=u=>0.85*gauss(u,.27,.10)+0.32*gauss(u,.53,.075)-0.05;
const co2Val=u=>u<.12?0:u<.23?(u-.12)/.11:u<.66?0.88+(u-.23)/.43*0.12:u<.77?1-(u-.66)/.11:0;
const arterialVal=u=>0.83*gauss(u,.23,.10)+0.29*gauss(u,.43,.14)+0.27*gauss(u,.56,.047);
const tachyVal=u=>.85*gauss(u,.25,.12)-.44*gauss(u,.60,.13);
const W={ecg:[],pleth:[],co2:[],paw:[],abp:[]}, ph={c:0,r:0};
let lastHeartRecord=null,lastOxygenRecord=null,lastPressureRecord=null;
const arterialWave=()=>!!(operativePilot&&S.capnoDemo&&S.stageIdx>=2);
const waveCfg=[{id:'#wEcg',k:'ecg',c:'#3ce57b',base:.68,amp:.5},{id:'#wPleth',k:'pleth',c:'#38d8ff',base:.78,amp:.6},{id:'#wCo2',k:'co2',c:'#ffd84d',base:.86,amp:.62},{id:'#wPaw',k:'paw',c:'#e8eef5',base:.86,amp:.7}];
let sizes=[];
// 监护面板固定在左上角，独立于背景和镜头。
const roomPlate=$('#roomPlate');
const sceneMonitors=window.createSceneMonitors(roomPlate,operativePilot?.monitorLayouts);
const monitor=$('#monitor');
const monitorSmaller=$('#monitorSmaller'), monitorLarger=$('#monitorLarger'), monitorReset=$('#monitorReset');
const minMonitorZoom=80, maxMonitorZoom=165, monitorZoomStep=10;
let monitorZoom=100, visibleMonitorZoom=100;
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
let sceneRequest=0;
let roomPhoto;
function refreshRoomPlate(){
  const playing=roomPlate.querySelector('.scene-video[data-playing]');
  const calibrated=sceneMonitors.setSource(playing?scenePlayers.get(roomPlate)?.path:roomPhoto?.path,playing);
  roomPlate.classList.toggle('subject-right',!playing&&!!roomPhoto&&CASE.id==='lmx-liver'&&S.q?.number===6&&!calibrated);
}
function operativeScene(stage,q){
  if(!operativePilot) return null;
  const dirs=operativePilot.sceneDirs;
  if(q?.number===6) return dirs.monitoring;
  if(q?.number===7) return S.intubated?dirs.connected:dirs.intubation;
  if(q?.number===13) return dirs.arrhythmia;
  if(stage.id==='surgery-n5') return dirs.surgery;
  if(stage.id==='bloodloss-n6') return dirs.bloodloss;
  if(stage.id==='shock-n7') return dirs.shock;
  return null;
}
function operativeSceneVideo(stage,q){
  const videos=operativePilot?.sceneVideos;
  if(q?.number===6) return videos?.monitoring;
  if(q?.number===7&&!S.intubated) return videos?.intubation;
  if((stage.id==='surgery-n5'&&!preIncisionPending)||stage.id==='shock-n7') return videos?.surgery;
  return undefined;
}
function questionScene(stage,q){
  document.body.classList.toggle('monitor-off',q?.monitor===false);
  const dialogue=$('#entryDialogue'), check=checkFor(q);
  dialogue.hidden=!check;
  dialogue.innerHTML=check?check.lines.map(({role,who,text})=>
    `<p class="entry-bubble" data-speaker="${escapeHTML(who)}"><b>${escapeHTML(role)}</b><span>${escapeHTML(text)}</span></p>`
  ).join(''):'';
  const request=++sceneRequest;
  const custom=operativeScene(stage,q);
  setSceneVideo(roomPlate,operativeSceneVideo(stage,q),refreshRoomPlate);
  refreshRoomPlate();
  loadScenePhoto(custom&&{imageDirs:[custom]},q,stage).then(photo=>{
    if(request!==sceneRequest) return;
    roomPhoto=photo;
    if(photo) roomPlate.style.setProperty('--scene-photo',`url("${photo.url}")`);
    else roomPlate.style.removeProperty('--scene-photo');
    refreshRoomPlate();
  });
  const next=CASE.stages[S.stageIdx+1];
  if(next){
    const nextScene=operativeScene(next,next.questions[0]);
    void loadScenePhoto(nextScene&&{imageDirs:[nextScene]},next.questions[0],next);
  }
}
if(CASE.stages[0]) void loadScenePhoto(CASE.stages[0].questions[0],CASE.stages[0]);
if(CASE.review) loadScenePhoto(CASE.review).then(photo=>{
  if(photo) $('#postopOverlay').style.setProperty('--postop-photo',`url("${photo.url}")`);
});
function layout(){
  const scene=$('#scene'), width=scene.clientWidth, height=scene.clientHeight;
  if(!width || !height) return;
  sceneMonitors.resize();
  const sceneBox=scene.getBoundingClientRect();
  const desktop=matchMedia('(min-width:861px)').matches;
  const limitRight=desktop?$('#quiz').getBoundingClientRect().left-sceneBox.left-16:width-8;
  scene.style.setProperty('--entry-dialogue-right',Math.max(8,width-limitRight)+'px');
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
    // 桌面监护区下方有空间时，把气泡放在床侧，留出患者和术野。
    scene.toggleAttribute('data-request-rail',desktop&&height-(m.bottom-sceneBox.top)>=320);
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
  const v=decisionDrill.frame?.vitals||{...S.cur,...S.operationVitals};
  const alive=!S.over;
  // 范围只用于驱动示意波形，屏上的数字始终显示院方原始范围。
  const rate=parseFloat(displayedRecord()?.hr??lastHeartRecord?.hr);
  const breaths=v.rr|| (S.capnoDemo?13:0);
  if(!S.paused && S.running){ ph.c=(ph.c+dt*(rate||0)/60)%1; ph.r=(ph.r+dt*breaths/60)%1; }
  const tachy=!!operativePilot&&S.q?.number===13&&S.qPhase==='ask';
  W.ecg.push(alive?(tachy?tachyVal(ph.c):ecgVal(ph.c))+(Math.random()-.5)*.015:(Math.random()-.5)*.01);
  W.pleth.push(alive?plethVal((ph.c+.86)%1)*(0.3+(v.spo2||0)/100*0.7)*(clamp(v.map||0,30,100)/90):0);
  const co2Amplitude=v.co2!=null?v.co2/40:S.capnoDemo ? .88 : 0;
  const pressureAmplitude=v.map==null ? .82 : clamp(v.map/100,.36,1);
  W.co2.push(alive&&S.capno&&breaths>0?co2Val(ph.r)*co2Amplitude:0);
  W.abp.push(alive&&arterialWave()?arterialVal((ph.c+.85)%1)*pressureAmplitude:0);
  // 正压通气压力曲线：快速上升 → 平台 → 呼气回落到 PEEP
  const pk=v.paw||0, u=ph.r, peep=Math.min(1,5/Math.max(pk,5));
  const shape=u<.08?u/.08:u<.33?0.86+0.14*(1-(u-.08)/.25):u<.43?0.86-(0.86-peep)*(u-.33)/.1:peep;
  W.paw.push(alive&&pk>=2&&v.rr>0?shape*pk/35:0);
  for(const k in W) if(W[k].length>400) W[k].shift();
}
function drawWaves(){
  const record=displayedRecord();
  waveCfg.forEach((c,i)=>{
    const o=sizes[i]; if(!o) return; const {w,h,ctx}=o;
    ctx.clearRect(0,0,w,h);
    ctx.strokeStyle='rgba(60,120,130,.13)'; ctx.lineWidth=1; ctx.beginPath();
    for(let x=0;x<w;x+=20){ctx.moveTo(x,0);ctx.lineTo(x,h);} ctx.stroke();
    const abp=c.k==='paw'&&arterialWave();
    if((c.k==='co2'&&!S.capno)||(c.k==='paw'&&!abp&&!(S.cur.paw>=2))) return;
    const arr=W[abp?'abp':c.k]; if(arr.length<2) return;
    if((c.k==='ecg'&&record?.hr==null&&!lastHeartRecord)||(c.k==='pleth'&&record?.spo2==null&&!(arterialWave()&&lastOxygenRecord))) return;
    ctx.beginPath();
    const st=w/300;
    for(let j=0;j<arr.length;j++){ const x=w-(arr.length-1-j)*st, y=h*c.base-arr[j]*h*c.amp; j?ctx.lineTo(x,y):ctx.moveTo(x,y); }
    // 在浅色手术背景上保留波形轮廓。
    ctx.strokeStyle='rgba(2,9,14,.82)'; ctx.lineWidth=3.5; ctx.stroke();
    ctx.strokeStyle=abp?'#ff6677':c.c; ctx.lineWidth=1.7; ctx.shadowColor=ctx.strokeStyle; ctx.shadowBlur=5;
    ctx.stroke(); ctx.shadowBlur=0;
  });
}

/* ---------------- 每帧刷新 ---------------- */
function renderVitals(){
  const preview=decisionDrill.frame, live=S.operationVitals, rcd=displayedRecord()||{};
  if(!preview&&!live){
    if(rcd.hr!=null) lastHeartRecord=rcd;
    if(rcd.spo2!=null) lastOxygenRecord=rcd;
    if(rcd.bp!=null) lastPressureRecord=rcd;
  }
  $('#ecgLabel').textContent=rcd.hr==null&&lastHeartRecord
    ? `ECG 示意 · 上次 ${lastHeartRecord.at} · ${lastHeartRecord.hr}/min` : 'ECG Ⅱ · 示意';
  // 病程回放：同一格里有多个时点时，监护从第一个时点动态过渡到最后一个。
  const monitorTime=$('#monitorTime');
  monitorTime.textContent=preview?rcd.at:live?'模拟监护'+(rcd.at?' · 病例 '+rcd.at:'')
    :rcd.playing?`病程回放 · ${rcd.at}（${rcd.from} → ${rcd.to}）`:rcd.at?'记录 · '+rcd.at:'病例监护';
  monitorTime.title=monitorTime.textContent;
  monitor.classList.toggle('replaying',!!rcd.playing);
  const heartRate=$('#vHr');
  heartRate.textContent=rcd.hr??'—';
  heartRate.classList.toggle('value-range',String(rcd.hr).includes('～'));
  const abp=arterialWave();
  const previousOxygen=abp&&rcd.spo2==null?lastOxygenRecord:null;
  const previousPressure=abp&&rcd.bp==null?lastPressureRecord:null;
  monitor.classList.toggle('capno-demo',S.capnoDemo&&S.capno);
  monitor.classList.toggle('abp-demo',abp);
  $('#vSpo2').textContent=rcd.spo2??previousOxygen?.spo2??'—';
  $('#vSpo2').title=previousOxygen?`上次记录 · ${previousOxygen.at}`:'';
  $('#vSpo2Unit').textContent=previousOxygen?'上次 · %':'%';
  const bp=rcd.bp??previousPressure?.bp;
  $('#vBp').textContent=bp??'—';
  $('#vBp').title=previousPressure?`上次记录 · ${previousPressure.at}`:'';
  $('#vBpChannel').textContent=S.stageIdx>=2?'ABP':'BP';
  $('#vBpUnit').textContent=previousPressure?'上次 · mmHg':'mmHg';
  $('#vBp').classList.toggle('bp-range',String(bp).includes('～'));
  $('#vMap').textContent=rcd.map?'('+rcd.map+')':'';
  for(const [id,key] of [['#vCo2','co2'],['#vRr','rr'],['#vPaw','paw'],['#vBis','bis']]) $(id).textContent=rcd[key]??'—';
  $('#co2Label').textContent=S.capnoDemo&&rcd.co2==null?'EtCO₂ · 示意':'EtCO₂';
  $('#pressureLabel').textContent=abp?'ABP · 示意':'Paw';
  $('#pressureLabel').style.color=abp?'#ff6677':'var(--paw)';
  $('#pressureChannel').textContent=abp?'脉搏波':'Ppeak';
  $('#pressureUnit').textContent=abp?'':'cmH₂O';
  if(abp) $('#vPaw').textContent='';
  $$('.vrow').forEach(r=>{
    const k=r.dataset.k, l=(preview?preview.levels?.[k]:S.levels[k])||0;
    r.classList.remove('lv1','lv2','lv3','resolved');
    if(l) r.classList.add('lv'+l); else if(!preview&&S.resolved[k]>0) r.classList.add('resolved');
  });
  const al=displayedAlarm()||{level:0,items:[]};
  const ma=$('#monAlarm'); ma.className='mon-alarm lv'+al.level;
  ma.textContent=al.level?al.items.map(a=>a.text).join(' · '):preview?'演练监护':live?'模拟监护':'病例回放';
  ma.title=ma.textContent;
  const sc=$('#scene');
  sc.classList.toggle('lv2',al.level===2); sc.classList.toggle('lv3',al.level===3||S.over);
  sc.classList.toggle('esc',!!al.escalated); sc.classList.toggle('hypox',Number.isFinite(rcd.spo2)&&rcd.spo2<86);
  ['lv1','lv2','lv3'].forEach(c=>monitor.classList.toggle(c,c==='lv'+al.level||(S.over&&c==='lv3')));
}
function renderClock(){
  const now=$('#tlNow'); if(now) now.textContent=hms(S.clock);
  const qt=$('#qTimer');
  if(S.qPhase==='decision'){
    qt.className='qtimer idle';
    $('#qTime').textContent='演练中';
    $('#qBar').style.width='0%';
  } else if(S.qPhase==='roundFeedback'){
    qt.className='qtimer idle';
    $('#qTime').textContent='查看反馈';
  } else if(S.qPhase==='ask'&&S.practice&&S.operation&&S.mechanics.status==='stable'){
    qt.className='qtimer idle';
    $('#qTime').textContent='用时 '+ms(S.elapsed-S.qStat.startElapsed);
    $('.qbar').className='qbar';
    $('#qBar').style.width='0%';
  } else if(S.qPhase==='ask'){
    const t=Math.max(0,S.qTimeLeft);
    $('#qTime').textContent=ms(Math.ceil(t));
    qt.className='qtimer'+(t<=10?' crit':t<=20?' warn':'');
    document.querySelector('.qbar').className='qbar'+(t<=10?' crit':t<=20?' warn':'');
    $('#qBar').style.width=clamp(t/S.qStat.time*100,0,100)+'%';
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
  if(!S.paused) decisionDrill.tick(dt);
  if(!S.paused && !S.won) sampleWaves(dt);
  drawWaves();
  sceneMonitors.draw(now,{
    powered:S.stageIdx>=0&&S.q?.monitor!==false,
    severity:S.over?3:displayedAlarm()?.level??0,
    waves:{
      ecg:displayedRecord()?.hr!=null||lastHeartRecord?W.ecg:null,
      pleth:displayedRecord()?.spo2!=null||(arterialWave()&&lastOxygenRecord)?W.pleth:null,
      co2:S.capno?W.co2:null,
      abp:arterialWave()?W.abp:null,
      paw:S.cur.paw>=2?W.paw:null,
    },
  });
  acc+=dt; if(acc>.1){ acc=0; challenge.update(); renderVitals(); renderClock(); }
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
function preopTransition(title=$('#preopTitle').textContent){
  const card=$('.preop-question');
  card.classList.remove('enter'); void card.offsetWidth; card.classList.add('enter');
  $('#transIdx').textContent=$('#preopCount').textContent;
  $('#transName').textContent=title;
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
  setVisitNavigation(false);
  $('#logDrawer').classList.remove('show');
  document.body.dataset.phase='operative';
  window.scrollTo(0,0);
  layout();
  A.ambientOn();
  E.start(handoff);
}
const planPilot=CASE.id==='lmx-liver'?window.LMX_PLAN_PILOT:null;
const communicationReplies=S.mechanics?window.CaseMechanics.replies:[];
const historyClue=S.mechanics?schedule.historyClue:null;
const P=window.createPreop({...CASE.preop,total:CASE.totalQuestions,visitPilot,planPilot,communicationReplies,historyClue},{
  loadScenePhoto,
  setSceneVideo,
  shiftSubject:stage=>CASE.id==='lmx-liver'&&stage.number===4,
  refreshDrawer,
  onStage(tab,continuingPlan,title){
    closeDrawer();
    if(!continuingPlan) preopTransition(title);
    setVisitNavigation(P.visiting);
    $$('.sidenav button').forEach(button=>button.classList.toggle('hint',button.dataset.tab===tab));
  },
  onHandoffReview:learning=>showPhaseResult('术前',learning),
  onHandoff(handoff){
    if(S.practice?.kind==='preop'){
      if(E.completePreopPractice(handoff)) finishPractice();
    }else startOperative(handoff);
  },
  log(msg,lv,audio){
    const entry={msg,lv,audio};
    if(!S.practice) preopLog.push(entry);
    $('#logList').prepend(logRow(entry));
  },
});
const weekChoice=$('#challengeWeekChoice');
const weekTime=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',month:'numeric',day:'numeric',
  hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function renderWeek(){
  const period=schedule.period(weekChoice.value);
  const {title,crisisPenalty}=period.scenario;
  const deadline=weekTime.format(period.locksAt);
  const status=schedule.locked(period)?'已锁榜，仍可完成病例。':`早交班前 ${deadline} 锁榜。`;
  $('#challengeWeekInfo').textContent=`${period.key} · ${title}。${crisisPenalty?'危机题时限缩短 '+crisisPenalty+' 秒。':''}${status}`;
}
if(S.mechanics){
  $('#weeklyChallenge').hidden=false;
  const weekSelection='case.week.selection.'+CASE.id;
  try{
    const remembered=sessionStorage.getItem(weekSelection);
    if([...weekChoice.options].some(option=>option.value===remembered)) weekChoice.value=remembered;
  }catch{}
  weekChoice.onchange=()=>{
    try{ sessionStorage.setItem(weekSelection,weekChoice.value); }catch{}
    renderWeek();
  };
  renderWeek();
}
$('#enterBtn').onclick=()=>{
  A.unlock(); A.paper();
  E.configureChallenge(weekChoice.value);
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
$('#entrySubmit').onclick=()=>{
  if(operativeTeaching.lesson(S.q)) completeOperativeExercise();
  else completeEntryExercise();
};
$('#prepOpen').onclick=()=>{
  if(!$('#prepNav').classList.contains('on')) openDrawer('prep');
  $('#drawerBody input')?.focus();
};
$('#prepDrawerActions button').onclick=()=>{
  closeDrawer();
  $('#prepOpen').focus({preventScroll:true});
};
const quizSpeechBtn=$('#quizSpeechBtn');
if(quizSpeechBtn){
  quizSpeechBtn.onclick=()=>{
    if(A.isSpeaking()) A.stopSpeech();
    else speakOperativeQuestion();
  };
}
const postopSpeechBtn=$('#postopSpeechBtn');
if(postopSpeechBtn){
  postopSpeechBtn.onclick=()=>{
    if(A.isSpeaking()) A.stopSpeech();
    else speakReviewQuestion();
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
$('#endOverlay').addEventListener('close',()=>{
  if(S.practice||results.open) return;
  $('#stage').inert=false;
  $('#restartBtn').focus({preventScroll:true});
});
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
  if($('#phaseReview').open||timeoutResult.open||results.open) return;
  if(visitReport.open||$('#gasReport').open) return;
  if(e.target.closest?.('.monitor-tools, [data-text-size], #weeklyChallenge')) return;
  if(k==='escape' && $('#drawer').classList.contains('show')){ closeDrawer(); return; }
  if($('#postopOverlay').classList.contains('show')){
    if((e.ctrlKey||e.metaKey)&&k==='enter'){ e.preventDefault(); $('#postopSubmit').click(); }
    return;
  }
  if(P.active){
    if((e.ctrlKey||e.metaKey)&&k==='enter'){ e.preventDefault(); $('#preopSubmit').click(); }
    return;
  }
  if((e.ctrlKey||e.metaKey)&&k==='enter'){
    e.preventDefault();
    const button=grading.enabled&&submitMode==='submit'&&S.qPhase==='ask'&&hasTeaching(S.q)?$('#entrySubmit'):$('#okBtn');
    if(!button.disabled) button.click();
    return;
  }
  if(e.target.tagName==='INPUT'||e.target.tagName==='TEXTAREA'||e.ctrlKey||e.metaKey||e.altKey) return;
  if(tourOn){ if(k==='enter'||k===' '){ e.preventDefault(); $('#tourNext').click(); } if(k==='escape') endTour(); return; }
  if($('#evalOverlay').classList.contains('show')){ if(k==='enter'){ e.preventDefault(); $('#evNext').click(); } return; }
  if($('#startOverlay').classList.contains('show')){ if(k==='enter'){ e.preventDefault(); $('#enterBtn').click(); } return; }
  if(k==='p'){ setPause(!manualPause); return; }
  if(manualPause||S.paused||!S.running) return;
  if(k==='enter'&&(submitMode==='next'||S.qPhase==='roundFeedback')){ e.preventDefault(); $('#okBtn').click(); return; }
});

/* ---------------- 启动 ---------------- */
renderTimeline();
layout();
requestAnimationFrame(loop);
})();
