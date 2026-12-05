/* 周榜、节点统计、失败留言与补练数据来自同一病例记录。 */
(function(){
const schedule=window.CaseChallengeScenarios;
const M=window.CaseMechanics;
const critical=M.phases.filter(phase=>phase.crisis);
const memory=new Map();
const seconds=value=>Math.round(value*10)/10;
const order=(a,b)=>Number(b.passed)-Number(a.passed)||(b.score??-1)-(a.score??-1)||a.elapsed-b.elapsed;
function read(key,fallback){
  try { return JSON.parse(localStorage.getItem(key)) ?? memory.get(key) ?? fallback; }
  catch { return memory.get(key) ?? fallback; }
}
function write(key,data){
  memory.set(key,data);
  try { localStorage.setItem(key,JSON.stringify(data)); } catch {}
}

function challengeOutcome(run,won){
  const failed=critical.filter(phase=>run.evaluations.some(row=>row.number===phase.number&&['timeout','fatal','reviewed'].includes(row.status)));
  const passed=won&&critical.every(phase=>run.evaluations.some(row=>row.number===phase.number&&row.status==='passed'));
  return {passed,failed:failed.map(phase=>phase.number)};
}
function boardEntries(run,best){
  const entries=schedule.cohort(run.period).map(student=>({
    name:student.name,completed:student.last===16,score:student.score,elapsed:student.elapsed,
    passed:student.last===16&&critical.every(phase=>!student.incidents[phase.number]),
  }));
  if(best) entries.push(best);
  return entries.sort(order);
}

function ranking(run,score,won,now=Date.now()){
  const {period}=run;
  const periodKey=['case.week.v3',run.caseId,run.version,period.key,period.scenario.id].join('.');
  const key=period.preview?periodKey+'.preview':periodKey;
  const {best:stored,entries:frozen}=read(key,{});
  const locked=!!frozen||schedule.locked(period,now);
  const legacy=period.scenario.id==='standard'&&!period.preview
    ? read(['case.week.v2',run.caseId,run.version,period.key].join('.'),null) : null;
  let best=stored??(legacy&&{...legacy,completed:true});
  if(!locked&&won){
    const local={name:'我',passed:challengeOutcome(run,won).passed,completed:true,score,elapsed:run.elapsed,local:true};
    if(!best||order(best,local)>0){ best=local; write(key,{best}); }
  }
  const entries=frozen??boardEntries(run,best);
  if(locked&&!frozen) write(key,{best,entries});
  return {entries,locked,completed:entries.filter(entry=>entry.passed).length};
}
function nodeStatistics(run){
  const learners=schedule.cohort(run.period);
  return critical.map(({number,title})=>{
    const reached=learners.filter(student=>student.last>=number);
    const passed=reached.filter(student=>!student.incidents[number]).length;
    return {number,title,passed,total:reached.length,percent:reached.length?Math.round(passed/reached.length*100):null};
  });
}
function reviewNumber(run){
  const failure=run.evaluations.find(row=>['timeout','fatal'].includes(row.status));
  return failure?.number??run.history.find(item=>item.delayed||item.actionId==='wrong-answer')?.number??M.phase(run)?.number;
}
function ghostKey(run,number){ return ['case.comments.v2',run.caseId,run.version,number].join('.'); }

function notesAt(run,number,failure){
  const notes=schedule.cohort(run.period).flatMap(student=>{
    const reason=student.incidents[number];
    const text=schedule.comments[number]?.[reason];
    return student.last>=number&&text?[{author:student.name,reason,text}]:[];
  });
  let reason=failure;
  if(failure==='timeout'){
    const last=run.history.slice().reverse().find(item=>item.number===number&&(item.delayed||item.actionId==='wrong-answer'));
    reason=last?.actionId??(number===8?'observe8':'timeout');
  }
  const matching=notes.filter(row=>row.reason===reason);
  return [...(matching.length?matching:notes),...read(ghostKey(run,number),[]).map(text=>({author:'我',text}))];
}
function post(run,number,text){
  const key=ghostKey(run,number);
  write(key,[...read(key,[]),text.slice(0,90)].slice(-8));
}

function practiceSnapshot(group,state,ability){
  const run=state.mechanics;
  const rows=group.questions.map(question=>{
    const {number}=question;
    const points=ability?.points.filter(point=>point.row.number===number&&point.assessed)||[];
    const scored=points.length?{count:points.length,hit:points.filter(point=>point.hit).length,
      simulated:points.some(point=>point.row.simulated)}:null;
    if(group.kind==='preop'){
      const attempt=state.handoff?.preopResults?.[question.id];
      return {number,title:question.name,status:attempt?.status==='timeout'?'timeout':attempt?'passed':'pending',
        duration:attempt?.duration,points:scored,actions:attempt?.actions||[]};
    }
    if(group.kind==='postop'){
      const attempt=state.reviewResult;
      return {number,title:group.title,status:attempt?'passed':'pending',duration:attempt?.duration,points:scored,
        actions:run.handoff?[{title:run.handoff.label}]:[]};
    }
    const evaluation=run.evaluations.find(entry=>entry.number===number);
    const actions=run.history.filter(item=>item.number===number&&item.actionId)
      .map(item=>({title:item.title,duration:seconds(item.end-item.start)}));
    return {number,title:M.phases.find(phase=>phase.number===number)?.title||question.text,
      status:evaluation?.status??(state.q?.number===number?'interrupted':'pending'),
      duration:evaluation?.duration,points:scored,actions};
  });
  return {
    rows,passed:rows.filter(row=>row.status==='passed').length,
    duration:rows.every(row=>Number.isFinite(row.duration))?seconds(rows.reduce((sum,row)=>sum+row.duration,0)):null,
  };
}

function poster(run, score){
  const canvas = document.createElement('canvas');
  canvas.width = 1040;
  canvas.height = 700;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createLinearGradient(0,0,1040,700);
  gradient.addColorStop(0,'#123743');
  gradient.addColorStop(1,'#081921');
  ctx.fillStyle = gradient;
  ctx.fillRect(0,0,1040,700);
  ctx.strokeStyle = '#4d99a5';
  ctx.lineWidth = 2;
  ctx.strokeRect(30,30,980,640);
  const text = (value, x, y, size, color, weight = 500) => {
    ctx.font = weight + ' ' + size + 'px system-ui, sans-serif';
    ctx.fillStyle = color;
    ctx.fillText(value, x, y, 880);
  };
  text('临床镜像 · 教学试玩',72,96,23,'#a5d7dc');
  text('完整病例 · 临床战绩',72,164,50,'#e1fbfd',750);
  text(String(score ?? '—'),72,320,120,'#83e9f1',800);
  text(score == null ? '能力总评未完成' : '本次能力总评',286,265,38,'#f5d591',730);
  text('术中操作计时 ' + Math.round(run.elapsed) + ' 秒',286,315,28,'#bcdae3');
  const groups = [
    ['入室与诱导',5,7], ['第一次低血压',8,10], ['第二次低血压',11,15],
  ];
  groups.forEach(([name, first, last], index) => {
    const rows = run.evaluations.filter(row=>row.number>=first && row.number<=last);
    const passed = rows.filter(row=>row.status==='passed').length;
    text(name + ' / 模拟目标 ' + passed + ' / ' + (last-first+1), 74, 405 + index*54, 30, '#d0eef3');
  });
  text('完整病例 · 模拟成绩',74,616,22,'#9ac1c7');
  const link = document.createElement('a');
  link.download = '完整病例-战绩.png';
  link.href = canvas.toDataURL('image/png');
  link.click();
}

window.CaseMechanicsReport = { ranking, challengeOutcome, nodeStatistics, notesAt, post, poster, practiceSnapshot, reviewNumber };
})();
