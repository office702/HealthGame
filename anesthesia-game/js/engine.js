/* =====================================================================
 * 模拟引擎：生命体征模型、报警分级、事件、评分。
 * 不直接操作 DOM，只通过 emit() 向界面层发事件——声音、动效、数值
 * 均由同一份状态（state.level / state.alarm）驱动，保证同步。
 * ===================================================================== */
(function(){
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const M=window.CaseMechanics;
const schedule=window.CaseChallengeScenarios;
const KEYS=['hr','spo2','map','pp','co2','rr','bis','paw'];
const RANGE={hr:[0,190],spo2:[40,100],map:[0,160],pp:[10,80],co2:[0,80],rr:[0,30],bis:[0,99],paw:[0,50]};
const RATE ={hr:1/5,spo2:1/7,map:1/6,pp:1/6,co2:1/9,rr:1/2,bis:1/8,paw:1/2};
const LEVEL_NAME=['正常','提醒','预警','危险'];
const ALARM_GAP=[[0,0],[15,9],[7,4],[3.6,2]]; // [常规, 升级后] 报警音间隔（秒）
const ESCALATE_AFTER=12;                       // 异常持续多少秒未处理 → 报警升级

const listeners={};
function emit(ev,data){ (listeners[ev]||[]).forEach(f=>f(data)); }

let C, S, fullCase;
function setState(state){
  S=state;
  emit('state',state);
}

/* ---------------- 报警分级 ---------------- */
function paramLevel(k,v){
  switch(k){
    case 'hr':  return (v<40||v>140)?3:(v<50||v>120)?2:(v<55||v>100)?1:0;
    case 'spo2':return v<85?3:v<90?2:v<95?1:0;
    case 'map': return v<50?3:v<60?2:v<65?1:v>125?2:v>105?1:0;
    case 'co2': if(!S.capno) return 0; return (v>60||v<22)?2:(v>45||v<30)?1:0;
    case 'bis': if(S.stageIdx<1||!S.anesthetized) return 0; return (v>70||v<25)?1:0;
    case 'paw': return v>35?2:v>30?1:0;
    default: return 0;
  }
}
const ALARM_TEXT={
  hr:v=>v>100?`心动过速 HR ${Math.round(v)}`:`心动过缓 HR ${Math.round(v)}`,
  spo2:v=>`低氧 SpO₂ ${Math.round(v)}%`,
  map:v=>v<65?`低血压 MAP ${Math.round(v)} mmHg`:`高血压 MAP ${Math.round(v)} mmHg`,
  co2:v=>v>45?`EtCO₂ 升高 ${Math.round(v)} mmHg`:`EtCO₂ 降低 ${Math.round(v)} mmHg`,
  bis:v=>v>70?`麻醉偏浅 BIS ${Math.round(v)}`:`麻醉过深 BIS ${Math.round(v)}`,
  paw:v=>`气道压过高 ${Math.round(v)} cmH₂O`,
};

/* ---------------- 状态 ---------------- */
function freshState(){
  return {
    running:false, paused:false, over:false, won:false, patientDied:false, endedOnTimeout:false, cause:'',
    stageIdx:-1, qIdx:-1, stage:null, questions:[], q:null,
    qPhase:'idle',          // idle | ask | decision | roundFeedback | solved | revealed
    qTimeLeft:0, selected:new Set(), eliminated:new Set(), wrongTried:new Set(),
    elapsed:0, stageElapsed:0, clock:0,
    cur:{}, tgt:{}, record:null, capno:false, capnoDemo:false, anesthetized:false, intubated:false,
    levels:{}, level:0, levelSince:0, escalated:false, alarmCd:0, resolved:{},
    beatAcc:0, breathAcc:0, critical:{spo2:0,map:0},
    reserve:100, score:0,
    checked:false, help:{state:'none',t:0}, helpUsed:false,
    stats:[], assessments:[], cur_stat:null, log:[], timeline:[], dev:{}, marks:[], handoff:null,
    mechanics:null, operation:null, operationVitals:null, reviewResult:null,
    practice:null, practiceStarts:{},
  };
}
function log(msg,lv='info'){
  const e={clock:S.clock,msg,lv}; S.log.unshift(e); if(S.log.length>200) S.log.pop();
  emit('log',e);
}
function applyEffect(eff){
  if(!eff) return;
  if(eff.dev){ Object.assign(S.dev,eff.dev); emit('dev',Object.keys(eff.dev)); }
  if(eff.set) for(const k in eff.set) S.tgt[k]=eff.set[k];
  KEYS.forEach(k=>{ if(typeof eff[k]==='number') S.tgt[k]+=eff[k]; });
  KEYS.forEach(k=>S.tgt[k]=clamp(S.tgt[k],...RANGE[k]));
}

/* ---------------- 病程回放：同一格里的多个时点在监护上动态过渡 ---------------- */
// 单个血压值估算平均压（舒张压 + 脉压/3），用于低血压报警；范围值不估算。
function mapFromBp(bp){
  const m=/^(\d{2,3})\/(\d{2,3})$/.exec(String(bp??''));
  return m?Math.round(+m[2]+(m[1]-m[2])/3):null;
}
const hhmm=at=>{ const m=/(\d{1,2}):(\d{2})/.exec(at||''); return m?(+m[1])*60+(+m[2]):null; };
function lerpValue(a,b,f){
  if(typeof a==='number'&&typeof b==='number') return Math.round(a+(b-a)*f);
  return f<1?(a??b):(b??a);
}
function lerpBp(a,b,f){
  const pa=/^(\d+)\/(\d+)$/.exec(a||''), pb=/^(\d+)\/(\d+)$/.exec(b||'');
  if(pa&&pb) return `${Math.round(+pa[1]+(pb[1]-pa[1])*f)}/${Math.round(+pa[2]+(pb[2]-pa[2])*f)}`;
  return f<1?(a??b):(b??a);
}
function lerpTime(a,b,f){
  const ta=hhmm(a), tb=hhmm(b);
  if(ta==null||tb==null) return f<1?a:b;
  const t=Math.round(ta+(tb-ta)*f);
  return `${String(Math.floor(t/60)%24).padStart(2,'0')}:${String(t%60).padStart(2,'0')}`;
}
// 缺项按相邻时点补齐（例如 14:00 没写 SpO₂ 就沿用 14:30 的）。
function fillSeries(list){
  const out=list.map(r=>({...r}));
  for(const k of ['hr','spo2','bp']) out.forEach((r,i)=>{
    if(r[k]!=null) return;
    const near=out.slice(0,i).reverse().find(x=>x[k]!=null)||out.slice(i+1).find(x=>x[k]!=null);
    if(near) r[k]=near[k];
  });
  return out;
}
const SERIES_SECONDS=10;
function playSeries(dt){
  const P=S.series;
  P.t=Math.min(P.dur,P.t+dt);
  const n=P.list.length-1, x=P.t/P.dur*n, i=Math.min(n-1,Math.floor(x)), f=x-i, a=P.list[i], b=P.list[i+1];
  const done=P.t>=P.dur;
  const rec=done?P.final:{at:lerpTime(a.at,b.at,f), hr:lerpValue(a.hr,b.hr,f), spo2:lerpValue(a.spo2,b.spo2,f),
    bp:lerpBp(a.bp,b.bp,f), playing:true, from:P.list[0].at, to:P.list[n].at};
  S.record=rec;
  S.cur.hr=typeof rec.hr==='number'?rec.hr:null;
  S.cur.spo2=rec.spo2??null;
  S.cur.map=rec.map??mapFromBp(rec.bp);
  if(done) S.series=null;
}

/* ---------------- 节点 / 题目 ---------------- */
function useRecord(record){
  S.record=record;
  if(!record) return;
  // 数值及波形仅在该时点有记录时启用；范围按病历原文显示。
  for(const key of KEYS) S.cur[key]=null;
  S.cur.hr=typeof record.hr==='number'?record.hr:null;
  S.cur.spo2=record.spo2??null;
  S.cur.map=record.map??mapFromBp(record.bp);
  S.levels={}; S.level=0; S.alarm=null; S.levelSince=0; S.escalated=false;
  evalAlarms(0);
}
function startStage(i){
  const st=C.stages[i];
  if(!S.practice&&S.mechanics&&!st.history){
    S.practiceStarts[st.id]={reserve:S.reserve,capnoDemo:S.capnoDemo,anesthetized:S.anesthetized,intubated:S.intubated};
  }
  S.stageIdx=i; S.stage=st; S.stageElapsed=0; S.checked=false; S.series=null;
  S.operation=S.operationVitals=null;
  S.help={state:'none',t:0}; S.helpUsed=false;
  const handoff=i===0?S.handoff:null;   // 术前交接数据带入第一个术中节点
  const v={...st.vitals,...handoff?.vitals};
  if(st.randomize) st.randomize(v);
  KEYS.forEach(k=>{ S.cur[k]=v[k]; S.tgt[k]=v[k]; });
  S.capno=st.capno||!!(st.intubated&&S.capnoDemo);
  // 病例文件按节点标出麻醉 / 插管状态（麻醉诱导之后的节点为 true）。
  if('anesthetized' in st) S.anesthetized=!!st.anesthetized;
  if(st.intubated) S.intubated=true;
  S.questions = typeof st.questions==='function' ? st.questions() : st.questions;
  S.q=null; S.qIdx=-1;
  S.qPhase=st.history?'reading':'idle';
  useRecord(st.record||S.questions[0]?.record);
  S.clock=st.clock; S.resolved={};
  S.dev=Object.assign({},st.dev||{});
  if(handoff?.iv) S.dev.iv=handoff.iv;
  S.cur_stat={stage:st.name, startClock:st.clock, qs:[], dangerSec:0, minReserve:S.reserve};
  S.timeline.push({name:st.name, clock:st.clock, done:false});
  log(`进入节点：${st.name}`,'stage');
  if(st.mark) addMark(st.mark);
  emit('stage',{stage:st,index:i});
  emit('dev',[]);
  if(st.say) emit('say',{text:st.say,who:'nurse',delay:3});
  if(!st.history) startQuestion(0);
}
function startQuestion(j){
  S.qIdx=j; S.q=S.questions[j];
  S.qPhase='ask'; S.qTimeLeft=S.q.time; S.selected=new Set(); S.eliminated=new Set(); S.wrongTried=new Set();
  S.qStat={wrong:0,hint:false,help:false,timeUsed:0,timedOut:false,time:S.q.time,startElapsed:S.elapsed,
    number:S.q.number,stageIndex:S.stageIdx,questionIndex:j,question:S.q,completed:false};
  S.operation=S.operationVitals=null;
  if(S.q.record!==S.record) useRecord(S.q.record);
  S.series=null;
  if(S.q.series&&S.q.series.length>1){
    const list=fillSeries(S.q.series);
    S.series={list,t:0,dur:S.q.seriesSeconds||SERIES_SECONDS,final:S.q.record};
    useRecord(list[0]);
  }
  if(S.q.onEnter){ // 突发事件：题干描述的数值立即呈现在监护上
    applyEffect(S.q.onEnter);
    if(S.q.onEnter.set) for(const k in S.q.onEnter.set) S.cur[k]=S.q.onEnter.set[k];
  }
  if(S.mechanics){
    S.operation=M.enterQuestion(S.mechanics,S.q.number,S.record,S.practice?undefined:S.q.time);
    if(S.operation){
      S.qStat.time=S.operation.limit;
      syncOperation();
    }
  }
  if(S.q.event){ log(`突发事件：${S.q.event}`,'bad'); emit('event',{title:S.q.event,q:S.q}); }
  if(S.q.say) emit('say',{text:S.q.say,who:'surgeon',delay:j===0?3.2:0.4});
  emit('question',{q:S.q,index:j,total:S.questions.length});
}
function addMark(label){
  const m={label,clock:S.clock,stage:S.stageIdx}; S.marks.push(m); emit('mark',m);
}
function finishQuestion(){
  S.qStat.completed=true;
  S.cur_stat.qs.push(S.qStat);
  S.assessments.push({...S.qStat});
}
function stageEvaluation(){
  const st=S.cur_stat, qs=st.qs;
  const speed = Math.round(qs.reduce((a,q)=>a+(q.timedOut?0:100*(1-0.7*q.timeUsed/q.time)),0)/qs.length);
  const acc = Math.round(qs.reduce((a,q)=>a+(q.grade
    ? 100*q.grade.points.filter(point=>point.earned).length/q.grade.points.length
    : q.timedOut?0:Math.max(0,100-35*q.wrong-12*(q.hint?1:0)-6*(q.help?1:0))),0)/qs.length);
  const stable = Math.round(clamp(100-st.dangerSec*1.5-(100-st.minReserve)*0.4,0,100));
  const total = Math.round(speed*0.25+acc*0.5+stable*0.25);
  const grade = total>=90?'A':total>=75?'B':total>=60?'C':'D';
  const ev={stage:st.stage,speed,acc,stable,total,grade,endClock:S.clock,startClock:st.startClock};
  S.stats.push(ev);
  const tl=S.timeline[S.timeline.length-1]; tl.done=true; tl.endClock=S.clock;
  return ev;
}

/* ---------------- 每帧 ---------------- */
function advanceTime(seconds){
  S.elapsed+=seconds; S.stageElapsed+=seconds; S.clock+=seconds;
}
function syncOperation(){
  const run=S.mechanics;
  S.operationVitals=S.operation.monitor===false?null:M.checkpoint(run);
  S.qTimeLeft=run.remaining;
  S.qStat.timeUsed=Math.min(run.elapsed-run.phaseStart,S.qStat.time);
  if(S.operation.crisis) S.cur_stat.minReserve=Math.min(S.cur_stat.minReserve,run.lowest);
  if(run.status==='fatal') arrest(`第 ${S.q.number} 题危机处置错误，循环储备耗尽`);
  else if(run.status==='timeout') timeout();
  else if(S.operation.crisis&&run.status==='running'&&run.remaining<=10&&!S.qStat.crisisWarning){
    S.qStat.crisisWarning=true;
    const cue=M.recordWarning(run);
    if(cue) emit('crisisCue',cue);
  }
}
function assessOperation(correct){
  if(!S.operation) return true;
  const run=S.mechanics, before=run.elapsed;
  const accepted=M.assess(run,correct);
  advanceTime(run.elapsed-before);
  syncOperation();
  evalAlarms(0);
  return accepted;
}
function tick(dt){
  if(!S||!S.running||S.paused||S.grading||S.over||S.qPhase==='decision') return;
  advanceTime(dt);
  if(S.mechanics&&S.qPhase==='reading'&&S.stage.id==='surgery-n5') M.tickInterlude(S.mechanics,dt);

  // 未答对前病情持续恶化（延误后果）
  if(S.qPhase==='ask'&&S.operation){
    if(S.mechanics.status==='running'||(!S.practice&&S.mechanics.status==='stable')){
      M.tick(S.mechanics,dt,!S.practice);
      syncOperation();
    }
  }else if(S.qPhase==='ask'){
    const d=S.q.drift||S.stage.drift;
    if(d) KEYS.forEach(k=>{ if(d[k]) S.tgt[k]=clamp(S.tgt[k]+d[k]*dt,...RANGE[k]); });
    S.qTimeLeft-=dt; S.qStat.timeUsed+=dt;
    if(S.qTimeLeft<=0) timeout();
  }
  if(S.over) return;
  if(S.help.state==='calling'||S.help.state==='coming') helpTick(dt);

  // 生命体征向目标值过渡 + 生理噪声
  if(!S.record) KEYS.forEach(k=>{
    const n = k==='hr'?0.6: k==='map'?0.4: k==='spo2'?0.05: k==='co2'?0.15: 0;
    S.cur[k] += (S.tgt[k]-S.cur[k])*Math.min(1,dt*RATE[k]) + (Math.random()-.5)*n*dt*4;
    S.cur[k]=clamp(S.cur[k],...RANGE[k]);
  });

  if(S.series) playSeries(dt);
  evalAlarms(dt);

  // 心跳 / 呼吸节律
  S.beatAcc+=dt*S.cur.hr/60;
  if(S.beatAcc>=1){ S.beatAcc-=1; emit('beat',S.cur.spo2); }
  const rr=S.cur.rr||0;
  if(rr>0){ S.breathAcc+=dt*rr/60; if(S.breathAcc>=1){ S.breathAcc-=1; emit('breath',S.intubated); } }

  // 病例回放中的低血压是历史记录，不因阅读停留而再扣分。
  if(S.record) return;
  // 安全储备
  if(S.level>=2){ S.cur_stat.dangerSec+=dt; damage((S.level===3?1.3:0.35)*dt*(S.escalated?1.5:1)); }
  S.critical.spo2 = S.cur.spo2<72 ? S.critical.spo2+dt : 0;
  S.critical.map  = S.cur.map<42  ? S.critical.map+dt  : 0;
  if(S.critical.spo2>10) arrest('严重低氧血症持续未纠正');
  if(S.critical.map>10)  arrest('严重低血压导致循环衰竭');
}

function evalAlarms(dt){
  let lv=0; const active=[];
  KEYS.forEach(k=>{
    const value=S.operationVitals?.[k]??S.cur[k];
    const l=Number.isFinite(value)?paramLevel(k,value):0;
    const prev=S.levels[k]||0;
    if(prev>=1 && l===0 && S.qPhase!=='ask' && S.qPhase!=='roundFeedback') S.resolved[k]=6;   // 已处理（6 秒内显示）
    S.levels[k]=l;
    if(S.resolved[k]>0) S.resolved[k]-=dt;
    if(l>0){ active.push({k,l,text:ALARM_TEXT[k](value)}); lv=Math.max(lv,l); }
  });
  active.sort((a,b)=>b.l-a.l);
  if(lv!==S.level){
    if(lv>S.level && lv>=1) S.alarmCd=0;   // 等级上升立即报警
    if(lv>S.level && lv>=2) log('报警：'+active.map(a=>a.text).join('、'),'bad');
    S.level=lv; S.levelSince=0; S.escalated=false;
  } else S.levelSince+=dt;
  if(lv>=1 && !S.escalated && S.levelSince>ESCALATE_AFTER){
    S.escalated=true; log(`报警升级：异常持续 ${ESCALATE_AFTER} 秒未处理`,'bad');
  }
  S.alarm={level:lv,name:LEVEL_NAME[lv],escalated:S.escalated,items:active};
  if(lv>=1){
    S.alarmCd-=dt;
    if(S.alarmCd<=0){ S.alarmCd=ALARM_GAP[lv][S.escalated?1:0]; emit('alarmSound',{level:lv,kind:active[0].k,escalated:S.escalated}); }
  }
}
function damage(n){
  if(S.over) return;
  S.reserve=clamp(S.reserve-n,0,100);
  S.cur_stat.minReserve=Math.min(S.cur_stat.minReserve,S.reserve);
  // 顶部不再显示安全储备，储备耗尽不再结束本次练习。
}
function arrest(cause){
  if(S.over) return;
  S.over=true; S.running=false; S.patientDied=true; S.qPhase='complete'; S.cause=cause;
  if(!S.record){
    KEYS.forEach(k=>{ S.tgt[k]=0; });
    S.cur.hr=0; S.cur.spo2=0; S.cur.map=0; S.cur.co2=0; S.cur.rr=0;
  }
  log(cause,'bad');
  emit('arrest',{cause});
}
function timeout(){
  emit('beforeTimeout',{q:S.q});
  S.qStat.timedOut=true; S.qPhase='revealed';
  damage(22); emit('hit',22);
  if(!S.record) applyEffect(S.q.timeoutEffect||{map:-8,spo2:-4,hr:10});
  log(`答题超时：延误处理「${S.q.event||S.stage.name}」`,'bad');
  if(S.over) return;
  finishQuestion();
  if(!S.practice){
    S.running=false; S.over=true; S.endedOnTimeout=true; S.qPhase='complete';
    S.cause=`第 ${S.q.number} 题答题超时`;
    emit('timeout',{q:S.q,ended:true});
    return;
  }
  // 公布正确答案后由上级医师接手处置，病情逐渐纠正
  const right=S.q.options.find(o=>o.correct);
  const state=S, attempt=S.qStat;
  if(right?.effect) setTimeout(()=>{ if(S===state&&S.qStat===attempt&&!S.over) applyEffect(right.effect); },2500);
  emit('timeout',{q:S.q});
}

/* ---------------- 呼叫协助 ---------------- */
function helpTick(dt){
  S.help.t-=dt;
  if(S.help.t>0) return;
  if(S.help.state==='calling'){ S.help.state='coming'; S.help.t=4; log('上级麻醉医师正在赶来','info'); emit('help',S.help); }
  else if(S.help.state==='coming'){
    S.help.state='arrived';
    // 协作结果：排除一个错误选项 + 给出建议；病情恶化速度减缓
    const wrong=S.q && S.qPhase==='ask' ? S.q.options.map((o,i)=>i).filter(i=>!S.q.options[i].correct && !S.eliminated.has(i) && !S.wrongTried.has(i)) : [];
    let removed=null;
    if(wrong.length){ removed=wrong[Math.floor(Math.random()*wrong.length)]; S.eliminated.add(removed); S.selected.delete(removed); }
    if(S.qPhase==='ask'&&!S.operation) S.qTimeLeft+=15;
    emit('say',{text:'我来了，什么情况？',who:'senior',delay:0});
    log('上级医师到达：协助评估，排除一项不当处置，倒计时 +15 s','ok');
    emit('help',Object.assign({},S.help,{removed}));
  }
}

/* ---------------- 对外接口 ---------------- */
const Engine={
  on(ev,f){ (listeners[ev]=listeners[ev]||[]).push(f); },
  load(caseData,version){
    C=caseData;
    fullCase=null;
    const state=freshState();
    if(M?.supports(C)){
      state.mechanics=M.create({caseId:C.id,version});
    }
    setState(state);
  },
  get state(){ return S; },
  get case(){ return C; },
  get practices(){
    if(!S?.mechanics||S.practice||(!S.won&&!S.over)) return [];
    return M.practiceGroups(C).filter(group=>
      group.kind==='preop'?S.handoff?.preopResults
      : group.kind==='postop'?S.reviewResult
      : S.practiceStarts[group.id]);
  },
  LEVEL_NAME,
  configureChallenge(selection){
    if(!S.mechanics||S.practice||S.stageIdx>=0) return;
    const {caseId,version}=S.mechanics;
    S.mechanics=M.create({caseId,version,period:schedule.period(selection)});
  },
  start(handoff=null){
    S.handoff=handoff; S.running=true;
    if(S.mechanics) M.recordPreop(S.mechanics,handoff?.communicationReply);
    startStage(0);
  },
  startPractice(id='bloodloss-n6'){
    const group=Engine.practices.find(item=>item.id===id);
    if(!group) return false;
    fullCase=S;
    const {caseId,version,period,dialogue,interlude,evaluations}=S.mechanics;
    const state={
      ...freshState(), ...S.practiceStarts[id], practice:group,
      handoff:group.kind==='preop'?null:S.handoff,
      running:group.kind==='operative', clock:S.clock,
      mechanics:M.create({caseId,version,period}),
    };
    if(group.kind==='postop'){
      state.qPhase='review';
      Object.assign(state.mechanics,{dialogue,interlude,evaluations:evaluations.slice()});
    }
    setState(state);
    if(group.kind==='operative') startStage(group.index);
    return true;
  },
  completePreopPractice(handoff){
    if(S.practice?.kind!=='preop'||S.qPhase==='complete') return false;
    S.handoff=handoff;
    S.qPhase='complete';
    return true;
  },
  restoreFullCase(){
    if(!fullCase) return false;
    S.running=false;
    const state=fullCase;
    fullCase=null;
    setState(state);
    return true;
  },
  tick,
  setPaused(p){ if(S) S.paused=p; },
  performOperation(id){
    if(!S.operation||!S.running||S.paused||S.grading||S.over||S.qPhase!=='ask') return false;
    const run=S.mechanics, before=run.elapsed;
    if(!M.act(run,id)) return false;
    advanceTime(run.elapsed-before);
    syncOperation();
    evalAlarms(0);
    return true;
  },
  openTeamRequest(){
    if(S.mechanics&&S.qPhase==='reading'&&S.stage.id==='surgery-n5') M.openInterlude(S.mechanics,S.stage.name);
  },
  answerTeamRequest(choice){
    if(!S.mechanics||!S.running||S.paused||S.over||S.qPhase!=='reading') return;
    const run=S.mechanics, before=run.elapsed;
    if(M.answerInterlude(run,choice)) advanceTime(run.elapsed-before);
  },
  setRoundFeedback(show){
    if(!S.running||S.paused||S.qPhase!==(show?'ask':'roundFeedback')) return false;
    S.qPhase=show?'roundFeedback':'ask';
    return true;
  },
  setDecisionRehearsal(show){
    if(!S.running||S.paused||S.over||S.qPhase!==(show?'ask':'decision')) return false;
    S.qPhase=show?'decision':'ask';
    return true;
  },

  toggle(i){
    if(S.qPhase!=='ask'||S.eliminated.has(i)) return;
    if(S.q.type==='multi'){ S.selected.has(i)?S.selected.delete(i):S.selected.add(i); }
    else { S.selected=new Set([i]); }
  },
  canSubmit(){
    if(S.qPhase!=='ask'||!S.selected.size) return {ok:false,why:S.qPhase==='ask'?'请先选择处置方案':''};
    return {ok:true};
  },
  submit(){
    const c=Engine.canSubmit(); if(!c.ok) return {blocked:c.why};
    const q=S.q, sel=[...S.selected];
    let correct, fb, effect={};
    if(q.type==='multi'){
      const need=q.options.map((o,i)=>o.correct?i:-1).filter(i=>i>=0);
      correct = need.length===sel.length && need.every(i=>S.selected.has(i));
      if(!correct){
        const wrongPicked=sel.filter(i=>!q.options[i].correct);
        fb=(wrongPicked.length?wrongPicked.map(i=>q.options[i].fb).filter(Boolean).join(' '):'')+' '+(q.fbWrong||'');
      }
    }else{
      const o=q.options[sel[0]]; correct=!!o.correct; fb=o.fb; effect=o.effect;
    }
    if(correct){
      S.qPhase='solved';
      const right=q.type==='multi'?null:q.options[sel[0]];
      applyEffect(right&&right.effect);
      applyEffect(q.onSolve);
      const mk=(right&&right.mark)||q.mark; if(mk) addMark(mk);
      const line=(right&&right.say)||q.solveSay;
      if(line) emit('say',{text:line,who:'nurse',delay:0.3});
      S.score+=1;
      log(`处置正确：${q.type==='multi'?'核对项目完整':right.t}`,'ok');
      finishQuestion();
      return {correct:true,q};
    }
    S.qStat.wrong++;
    sel.forEach(i=>{ if(q.type!=='multi') S.wrongTried.add(i); });
    S.selected=new Set();
    if(q.type!=='multi' && effect) applyEffect(effect);
    damage(12); emit('hit',12);
    log(`处置错误：${fb||'方案不当'}`,'bad');
    return {correct:false,fb:(fb||'').trim(),q,over:S.over};
  },
  /* 演示模式用两个按钮模拟「回答正确 / 回答错误」。
   * 正确 → 等同选择正确选项；错误 → 随机取一个尚未出现过的错误选项作为本次处置，触发其病情后果。 */
  simulate(correct,text){
    if(S.qPhase!=='ask') return null;
    const q=S.q, idx=q.options.map((o,i)=>i);
    if(text?.trim()) Engine.saveAnswer(text);
    if(q.type==='written'){
      if(correct){
        if(!Engine.completeWritten('',true)) return null;
      }else{
        S.qStat.wrong++;
        log('模拟回答错误：'+q.text,'bad');
        if(!assessOperation(false)) return null;
        damage(12); emit('hit',12);
      }
      return {correct,q,over:S.over};
    }
    if(correct){ S.selected=new Set(idx.filter(i=>q.options[i].correct)); }
    else{
      let pool=idx.filter(i=>!q.options[i].correct&&!S.wrongTried.has(i));
      if(!pool.length) pool=idx.filter(i=>!q.options[i].correct);
      S.selected=new Set([pool[Math.floor(Math.random()*pool.length)]]);
      if(q.type==='multi'){ // 多项题：错误 = 漏项 / 选入无关项
        const pick=[...S.selected][0];
        const r=Engine.submit();
        return Object.assign(r,{as:q.options[pick].t});
      }
    }
    const as=q.options[[...S.selected][0]].t;
    const r=Engine.submit();
    return Object.assign(r||{},{as});
  },
  recordWrittenGrade(text,grade){
    if(!S.running||S.paused||S.qPhase!=='ask'||S.q.type!=='written') return false;
    Engine.saveAnswer(text);
    S.qStat.grade=grade;
    if(!grade.fatal) return true;
    S.qStat.wrong++;
    S.qStat.fatal=true;
    finishQuestion();
    if(S.operation){
      M.recordWrittenGrade(S.mechanics,grade);
      S.operationVitals=M.checkpoint(S.mechanics);
    }
    arrest(`第 ${S.q.number} 题：${grade.fatal.consequence}`);
    return false;
  },
  completeWritten(text,simulated=false,grade=null){
    if(!S.running||S.paused||S.qPhase!=='ask'||S.q.type!=='written') return null;
    if(grade){
      if(!grade.fatal&&grade.source==='deepseek'&&S.operation?.crisis&&S.mechanics.status==='running'
        &&grade.points.length&&!grade.points.some(point=>point.earned)){
        grade={...grade,fatal:{
          id:'no_effective_crisis_response',
          evidence:text.trim(),
          consequence:'危机尚未稳定，最终作答未命中任何得分点，模拟抢救失败',
        }};
      }
      if(!Engine.recordWrittenGrade(text,grade)) return null;
      if(S.operation) M.recordWrittenGrade(S.mechanics,grade);
    }else{
      if(text?.trim()) Engine.saveAnswer(text);
      if(!assessOperation(true)) return null;
    }
    const q=S.q;
    const earned=grade?.points.filter(point=>point.earned).length;
    const full=!grade||earned===grade.points.length;
    S.qStat.simulated=simulated;
    if(grade&&!full) S.qStat.wrong++;
    S.qPhase='solved'; applyEffect(q.onSolve);
    if(q.mark) addMark(q.mark);
    if(full) S.score++;
    finishQuestion();
    const title=grade?`AI 核验 ${earned}/${grade.points.length}：`:simulated?'模拟通过：':'已完成练习：';
    log(title+q.text,full?'ok':'info');
    return q;
  },
  confirmAirway(){
    if(!S?.running||S.over) return;
    S.intubated=S.anesthetized=S.capno=S.capnoDemo=true;
  },
  saveAnswer(text){
    if(!S.running||S.paused||S.qPhase!=='ask') return;
    const answer=text.trim();
    if(!answer||answer===S.qStat.answer) return;
    S.qStat.answer=answer;
    log('考题 '+S.q.number+' 作答：'+answer,'info');
  },
  reference(q){ q=q||S.q; if(q.reference) return q.reference; return q.type==='multi'?q.options.filter(o=>o.correct).map(o=>o.t).join('；'):(q.options.find(o=>o.correct)||{}).t; },
  next(){
    if(S.qIdx<S.questions.length-1){ startQuestion(S.qIdx+1); return {type:'question'}; }
    const ev=stageEvaluation();
    log(`节点完成：${S.stage.name}（评级 ${ev.grade}）`,'ok');
    if(S.practice){ S.qPhase='complete'; S.running=false; return {type:'practiceComplete',ev}; }
    S.qPhase='idle';
    if(S.stageIdx===C.stages.length-1){ S.qPhase='review'; S.running=false; return {type:'review',ev}; }
    return {type:'stageDone',ev};
  },
  nextStage(){ if(!S.practice) startStage(S.stageIdx+1); },
  finishFailedChallenge(){
    if(!S.running||S.qPhase!=='revealed'||!S.operation?.crisis||S.mechanics.status!=='timeout') return false;
    S.running=false; S.over=true; S.qPhase='complete';
    S.cause=`第 ${S.q.number} 题危机未解除`;
    log('挑战结束 · '+S.cause,'bad');
    return true;
  },
  completeReview(answer,simulated=false,handoff=null,duration=null,grade=null){
    if(S.qPhase!=='review'||(!simulated&&!answer.trim())) return false;
    S.qPhase='complete'; S.won=true;
    S.reviewResult={answer:answer.trim(),simulated,duration,grade};
    if(S.mechanics&&handoff) M.recordHandoff(S.mechanics,handoff.choice,handoff.label,handoff.note);
    log(simulated?'模拟通过：术后复盘':'术后复盘：'+S.reviewResult.answer,'info');
    return true;
  },
  continueHistory(){
    if(S.qPhase!=='reading'||S.paused) return;
    Engine.answerTeamRequest('defer');
    S.timeline[S.timeline.length-1].done=true;
    startStage(S.stageIdx+1);
  },
  hint(){
    if(S.qPhase!=='ask') return null;
    if(!S.qStat.hint){ S.qStat.hint=true; log('使用了请求提示','warn'); }
    return S.q.hint;
  },
  checkMonitor(){
    const first=!S.checked; S.checked=true;
    const v=S.cur, sys=Math.round(v.map+v.pp*2/3), dia=Math.round(v.map-v.pp/3);
    const parts=[`HR ${Math.round(v.hr)}`,`BP ${sys}/${dia}（${Math.round(v.map)}）`,`SpO₂ ${Math.round(v.spo2)}%`];
    if(S.capno) parts.push(`EtCO₂ ${Math.round(v.co2)}`);
    log('核对监护：'+parts.join('，')+(S.alarm&&S.alarm.level?`；${S.alarm.name}：${S.alarm.items.map(a=>a.text).join('、')}`:'；生命体征在正常范围'),first?'ok':'info');
    return {first,level:S.alarm?S.alarm.level:0};
  },
  callHelp(){
    if(S.helpUsed) return false;
    S.helpUsed=true; if(S.qPhase==='ask') S.qStat.help=true;
    S.help={state:'calling',t:2.5};
    log('呼叫协助：已通知上级麻醉医师与巡回护士','warn');
    emit('help',S.help);
    return true;
  },
  vitals(){
    const v=S.cur;
    return {hr:v.hr,spo2:v.spo2,map:v.map,sys:v.map+v.pp*2/3,dia:v.map-v.pp/3,co2:v.co2,rr:v.rr,bis:v.bis,paw:v.paw};
  },
};
window.SimEngine=Engine;
})();
