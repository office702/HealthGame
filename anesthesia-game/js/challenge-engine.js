/* 完整病例的操作、事件和交接记录。数值与后果为教学试玩参数。 */
(function(){
const schedule=window.CaseChallengeScenarios;
const phases = [
  {
    number:5, title:'入室核查', limit:85, drain:0, monitor:false,
    prompt:'现在可以组织入室核对，或先调阅记录。',
    voice:'巡回护士：三方都在，可以开始核对。',
    actions:[
      { id:'check-team', label:'组织三方核查', cost:6, next:true, note:'团队完成模拟核对，进入原题判定。' },
      { id:'check-notes', label:'调阅核查资料', cost:9, once:true, note:'核查资料已就绪，仍需组织团队确认。' },
    ],
  },
  {
    number:6, title:'连接监护', limit:85, drain:0, monitor:false,
    prompt:'选择怎样确认监护准备情况。',
    voice:'巡回护士：监护设备已经到位。',
    actions:[
      { id:'verify-monitor', label:'连接并核对模拟信号', cost:8, next:true, note:'模拟信号已确认，可继续作答。' },
      { id:'check-device', label:'复查设备记录', cost:10, once:true, note:'设备记录已读，仍需确认实际信号。' },
    ],
  },
  {
    number:7, title:'诱导配合', limit:65, drain:.23, initially:90,
    prompt:'在开始操作前，确认监护、气道准备和团队分工。',
    voice:'巡回护士：气道设备就绪，等你确认团队分工。',
    actions:[
      { id:'airway-ready', label:'组织诱导准备并确认分工', cost:8, gain:13, next:true, note:'团队已确认任务，模拟监护趋稳。' },
      { id:'airway-review', label:'先查看准备记录', cost:11, once:true, note:'准备记录已读，团队仍在等待确认。' },
    ],
  },
  {
    number: 8, title: '识别异常', limit: 34, drain: .92, crisis:true, initially:78,
    prompt: '监护报警响起。你要先确认什么，再把情况同步给团队？',
    voice: '巡回护士：监护报警了，我在你旁边。',
    actions: [
      { id:'verify', label:'复核监护并通报团队', cost:6, gain:7, next:true, note:'异常信号已确认，团队进入协作。' },
      { id:'observe8', delayed:true, label:'再观察一段趋势', cost:9, gain:0, note:'看到了更多趋势，危机仍在继续。' },
      { id:'records', delayed:true, label:'先翻阅完整资料', cost:18, gain:0, note:'取得了背景资料，现场信号仍待核对。' },
    ],
  },
  {
    number: 9, title: '协调处置', limit: 31, drain: 1.6, crisis:true,
    prompt: '循环趋势还在下降。决定当前优先级，并确认团队分工。',
    voice: '术者：我已收到通报。请说一下下一步怎么配合。',
    actions: [
      { id:'coordinate', label:'协调团队并执行模拟预案', cost:8, gain:32, next:true, note:'团队已就位，模拟循环储备回升。' },
      { id:'support', label:'请求上级加入协作', cost:4, gain:5, once:true, note:'上级已接手分工，当前危机仍需处理。' },
      { id:'wait9', delayed:true, label:'等待更多监护数据', cost:13, gain:0, note:'等到了更多数据，循环储备继续下降。' },
    ],
  },
  {
    number: 10, title: '复评与交接', limit: 44, drain: .32, prerequisites:['lab'],
    prompt: '病情暂稳。获取本关模拟检验，再结合趋势完成交接。',
    voice: '巡回护士：处置告一段落，需要我协助复评吗？',
    actions: [
      { id:'lab', label:'调取本局模拟检验', cost:12, gain:0, once:true, note:'模拟检验已返回。复评线索：趋势正回稳，仍需持续交接。' },
      { id:'handoff', label:'结合检验完成复评交接', cost:6, gain:6, requires:'lab', next:true, note:'复评完成，关键变化已交接。' },
      { id:'observe10', delayed:true, label:'继续观察监护趋势', cost:8, gain:0, note:'记录了一段趋势，检验和交接仍待完成。' },
    ],
  },
  {
    number:11, title:'再次识别循环异常', limit:40, drain:1.16, crisis:true, initially:72,
    prompt:'监护再次报警。复核变化并同步台上团队。',
    voice:'术者：循环又有变化。我们一起确认当前情况。',
    actions:[
      { id:'reassess', label:'复核趋势并协调再评估', cost:7, gain:22, next:true, note:'复核完成，团队接手协作。' },
      { id:'compare', delayed:true, label:'先逐页翻查前次记录', cost:16, note:'已调取前次记录，当前危机仍在发展。' },
    ],
  },
  {
    number:12, title:'协调输血准备', limit:63, drain:.28,
    prompt:'核对模拟备血与监护信息，再同步分工。',
    voice:'巡回护士：备血记录已经调出，等你核对。',
    actions:[
      { id:'blood-check', label:'核对模拟备血并确认分工', cost:8, gain:12, next:true, note:'备血与团队信息已核对。' },
      { id:'blood-query', label:'调阅本次备血记录', cost:12, once:true, note:'备血记录已返回，可以完成核对。' },
    ],
  },
  {
    number:13, title:'应对监护新报警', limit:35, drain:1.18, crisis:true, initially:68,
    prompt:'出现新的监护报警。确认当前信号并请求团队配合。',
    voice:'巡回护士：有一条新报警。我留在监护旁配合。',
    actions:[
      { id:'rhythm-check', label:'复核报警并执行模拟协作预案', cost:8, gain:25, next:true, note:'已确认报警状态，团队完成模拟处置。' },
      { id:'watch-alarm', delayed:true, label:'等待报警再次出现', cost:14, note:'新报警仍待处理，模拟循环储备继续变化。' },
    ],
  },
  {
    number:14, title:'复核检验异常', limit:60, drain:.3, prerequisites:['lab-repeat'],
    prompt:'调取模拟复查结果，结合前后趋势完成复评。',
    voice:'巡回护士：复查申请已排在工作台上。',
    actions:[
      { id:'lab-repeat', label:'申请模拟检验复查', cost:12, once:true, note:'模拟复查已返回，可以对照趋势。' },
      { id:'lab-review', label:'核对结果并同步团队', cost:6, gain:10, requires:'lab-repeat', next:true, note:'复查结果已同步给团队。' },
    ],
  },
  {
    number:15, title:'回输核对与交接准备', limit:65, drain:.21,
    prompt:'完成这一段的模拟核对，整理交接事项。',
    voice:'巡回护士：这段处置即将收尾，我来配合交接。',
    actions:[
      { id:'transfer-check', label:'完成模拟核对并准备交接', cost:7, gain:8, next:true, note:'模拟核对完成，交接事项已汇总。' },
      { id:'transfer-records', label:'整理处置时间记录', cost:9, once:true, note:'已整理关键时间，待完成最后核对。' },
    ],
  },
];

const replies = [
  { id:'ask', label:'先确认对方最担心什么，再追问细节', clue:'患者愿意先联系家属，并希望术后由交接同事解释主要变化。' },
  { id:'reassure', label:'先回应担忧，约定稳定后再详谈', clue:'已约定病情稳定后再沟通。术后交接时请把回访列入待办。' },
  { id:'skip', label:'先继续访视，稍后再确认联系偏好', clue:'联系偏好待确认，可在术后交接时补问。' },
];

function practiceGroups(caseData){
  const groups=[{id:'preop',kind:'preop',title:'术前访视与准备',questions:caseData.preop.stages}];
  caseData.stages.forEach((stage,index)=>{
    if(Array.isArray(stage.questions)&&stage.questions.length){
      groups.push({id:stage.id,kind:'operative',title:stage.name,questions:stage.questions,index});
    }
  });
  if(caseData.review) groups.push({id:'postop',kind:'postop',title:'术后交接与复盘',questions:[caseData.review]});
  return groups;
}

const phase = state => state.phases[state.index];
const clock = time => Math.max(0, Math.round(time * 10) / 10);
const bound = (value, min = 0, max = 100) => Math.min(max, Math.max(min, value));
const getSeed = key => [...key].reduce((value, char) => (Math.imul(value, 31) + char.codePointAt(0)) >>> 0, 2166136261);

function add(state, type, title, note, before = checkpoint(state), start = state.elapsed, requestedCost, number = phase(state)?.number){
  const entry = {
    type, title, note, number, start:clock(start), end:clock(state.elapsed),
    before, after:checkpoint(state), requestedCost,
  };
  state.history.push(entry);
  return entry;
}

function supports(caseData){
  return caseData.id === 'lmx-liver'
    && caseData.totalQuestions === 16 && caseData.review?.number === 16
    && caseData.preop.stages.some(stage => stage.number === 1)
    && phases.every(({number}) => caseData.stages.some(stage =>
      Array.isArray(stage.questions) && stage.questions.some(q => q.number === number && q.type === 'written')));
}

function create({caseId, version, period = schedule.period()} = {}){
  return {
    period, caseId, version, seed:getSeed([caseId,version,period.key].join('/')), index:-1, elapsed:0, remaining:0,
    phases:phases.map(item=>item.crisis ? {...item,limit:item.limit-period.scenario.crisisPenalty} : item),
    reserve:100, status:'ready', history:[], evaluations:[], used:new Set(), feedback:'',
    interlude:null, dialogue:null, handoff:null, baseline:null,
  };
}

// 以病例当前时点为起点，教学模拟只更新监护与回放中的模拟数值。
function setBaseline(state, record){
  const previous = state.baseline;
  const pair = /([0-9]+)\/([0-9]+)/.exec(record?.bp || '');
  const pressure = pair ? {sys:Number(pair[1]), dia:Number(pair[2])} : previous?.pressure;
  const number = (value,fallback) => Number.isFinite(parseFloat(value)) ? parseFloat(value) : fallback;
  state.baseline = {
    pressure, hr:number(record?.hr,previous?.hr), spo2:number(record?.spo2,previous?.spo2),
    reserve:state.reserve,
  };
}

function checkpoint(state){
  const reserve = clock(state.reserve);
  const baseline = state.baseline;
  if(!baseline || phase(state)?.monitor === false) return {reserve};
  const loss = baseline.reserve - state.reserve;
  const {pressure} = baseline;
  const shift = Math.round(loss * .62);
  const sys = pressure && bound(pressure.sys - shift,32,220);
  const dia = pressure && bound(pressure.dia - shift,20,sys - 8);
  return {
    reserve,
    bp:pressure ? sys + '/' + dia : undefined,
    map:pressure ? Math.round((sys + 2 * dia) / 3) : undefined,
    hr:baseline.hr == null ? undefined : bound(Math.round(baseline.hr + loss * .52),25,190),
    spo2:baseline.spo2 == null ? undefined : bound(Math.round(baseline.spo2 - loss * .11),40,100),
  };
}

function enter(state){
  state.remaining = phase(state).limit;
  state.phaseStart = state.elapsed;
  state.lowest = state.reserve;
  state.used = new Set();
  add(state, 'phase', phase(state).title, phase(state).voice);
  state.last = { time:state.elapsed, vitals:checkpoint(state) };
}

function recordPreop(state, replyId){
  const reply = replies.find(item => item.id === replyId);
  if(!reply || state.dialogue) return;
  state.dialogue = reply;
  add(state,'dialogue',reply.label,reply.clue,null,0,undefined,1);
}

function openInterlude(state, title){
  if(state.interlude) return;
  const events=state.period.scenario.events;
  const event = events[state.seed % events.length];
  state.interlude = {...event, title, start:state.elapsed, expires:state.elapsed + 10, status:'waiting'};
  const row = add(state,'event','术中沟通请求',event.prompt,null,state.elapsed,undefined,null);
  row.where = title;
}

function answerInterlude(state, choice){
  const item = state.interlude;
  if(item?.status !== 'waiting') return false;
  const delegated = choice === 'delegate';
  const expired = choice === 'expired';
  const cost = delegated ? 2 : 0;
  const start = state.elapsed;
  state.elapsed += cost;
  item.status = delegated ? 'delegated' : expired ? 'expired' : 'deferred';
  item.result = delegated ? '事项已交由同事处理，交接时可查看办理结果。'
    : expired ? '沟通请求超时，已转入术后交接待办。' : '事项已登记到术后交接待办。';
  const title = delegated ? item.delegate : expired ? '沟通时限结束，转入交接' : '稍后处理，转入交接';
  const row = add(state,'event',title,item.result,null,start,cost,null);
  row.where = item.title;
  return true;
}

function tickInterlude(state, seconds){
  const item = state.interlude;
  if(item?.status !== 'waiting') return;
  state.elapsed = Math.min(item.expires, state.elapsed + seconds);
  if(state.elapsed >= item.expires) answerInterlude(state,'expired');
}

function recordHandoff(state, choice, label, note){
  if(!choice) return;
  state.handoff = {choice, label, note};
  add(state,'dialogue',label,note,null,state.elapsed,undefined,16);
}

function recordWarning(state){
  const prompts={
    8:{who:'nurse',text:'这段监护趋势还在变化，团队等你确认下一步。'},
    9:{who:'surgeon',text:'时间不多了，请确认分工，我这边可以配合。'},
    11:{who:'surgeon',text:'循环还没有稳下来，我们需要现在协调。'},
    13:{who:'nurse',text:'监护还在报警，请确认当前信号。'},
  };
  const cue=prompts[phase(state).number];
  if(cue) add(state,'event','临近时限提示',cue.text);
  return cue;
}

function enterQuestion(state, number, record, answerLimit){
  const index = phases.findIndex(item => item.number === number);
  if(index < 0 || index === state.index) return null;
  if(state.status === 'timeout'||state.status === 'reviewed'){
    const before = checkpoint(state);
    state.reserve = Math.max(state.reserve, 58);
    add(state, 'event', '带教接手', '已记录险情，教学情境恢复后进入下一题。', before);
  }
  state.status = 'running';
  state.index = index;
  if(answerLimit&&!phase(state).crisis){
    // 正式考题使用题目时限。重练时保留独立的模拟操作时限。
    state.phases[index]={...phase(state),limit:answerLimit,drain:0};
  }
  state.reserve = phase(state).initially ?? state.reserve;
  state.feedback = '';
  setBaseline(state,record);
  enter(state);
  return phase(state);
}

function recordWait(state){
  if(state.elapsed - state.last.time >= .1){
    const note = state.status==='running'&&phase(state).drain ? '等待期间，模拟体征随病情演变。' : '等待已计入本题的模拟用时。';
    add(state, 'wait', '观察与决策', note, state.last.vitals, state.last.time);
  }
  state.last = { time:state.elapsed, vitals:checkpoint(state) };
}

function advance(state, seconds, drain=phase(state).drain){
  const step = Math.min(seconds, state.remaining, drain ? state.reserve / drain : Infinity);
  state.elapsed += step;
  state.remaining = Math.max(0, state.remaining - step);
  state.reserve = bound(state.reserve - step * drain);
  state.lowest = Math.min(state.lowest, state.reserve);
  return state.remaining < 1e-7 || state.reserve < 1e-7;
}

function completePhase(state, status, note){
  state.status = status;
  state.feedback = note;
  state.evaluations.push({ number:phase(state).number, status, duration:clock(state.elapsed - state.phaseStart), reserve:checkpoint(state).reserve });
  const title=status==='passed'?'操作目标完成':status==='fatal'?'患者模拟死亡'
    :status==='reviewed'?'带教接手':phase(state).crisis?'危机未解除':'本题操作超时';
  add(state, status, title, note);
}

function tick(state, seconds, requireAnswer=false){
  const stable=state.status==='stable';
  if((state.status!=='running'&&!(stable&&requireAnswer))||seconds<=0) return;
  if(advance(state, seconds, stable?0:phase(state).drain)){
    recordWait(state);
    completePhase(state, 'timeout', !stable&&phase(state).crisis ? '危机时限或循环储备已耗尽。' : '本题作答时限已耗尽。');
  }
}

function canAct(state, action){
  return state.status === 'running'
    && (!action.once || !state.used.has(action.id))
    && (!action.requires || state.used.has(action.requires));
}

function act(state, id, automatic = false){
  const action = phase(state).actions.find(item => item.id === id);
  if(!action || !canAct(state, action)) return false;
  recordWait(state);
  const before = checkpoint(state), startTime = state.elapsed;
  const timedOut = advance(state, action.cost);
  const note = timedOut ? '耗时期间触及时限或储备下限，操作结果未生效。' : action.note;
  if(!timedOut){
    state.used.add(id);
    state.reserve = bound(state.reserve + (action.gain ?? 0));
  }
  const title = automatic ? '模拟代行 · ' + action.label : action.label;
  const entry = add(state, 'action', title, note, before, startTime, action.cost);
  entry.actionId = action.id;
  entry.delayed = !!action.delayed;
  state.last = { time:state.elapsed, vitals:checkpoint(state) };
  if(timedOut){
    completePhase(state, 'timeout', note);
  }else{
    state.feedback = action.note;
    if(action.next){
      state.status = 'stable';
      add(state, 'event', phase(state).crisis ? '本题危机已稳定' : '本题操作已完成', '操作时限结束，继续完成本题作答。');
    }
  }
  return true;
}

function assess(state, correct){
  if(state.status==='timeout'||state.status==='fatal') return false;
  if(!correct){
    if(state.status === 'running'){
      recordWait(state);
      const before = checkpoint(state), startTime = state.elapsed;
      const timedOut = advance(state, 4);
      const penalty=!timedOut&&phase(state).crisis?12:0;
      state.reserve=bound(state.reserve-penalty);
      state.lowest=Math.min(state.lowest,state.reserve);
      const note=penalty?'重新判断，计入 4 秒模拟耗时，循环储备额外下降 12 点。':'重新判断，计入 4 秒模拟耗时。';
      state.feedback=note;
      const entry=add(state,'action','模拟回答错误',note,before,startTime,4);
      entry.actionId='wrong-answer';
      state.last = {time:state.elapsed, vitals:checkpoint(state)};
      if(timedOut) completePhase(state,'timeout','作答期间时限或循环储备已耗尽。');
      else if(penalty&&state.reserve===0) completePhase(state,'fatal','危机处置错误，循环储备耗尽，患者模拟死亡。');
    }else if(state.status === 'stable'){
      const entry=add(state,'event','模拟回答错误','处置已完成，继续组织原题答案。');
      entry.actionId='wrong-answer';
    }
    return state.status!=='timeout'&&state.status!=='fatal';
  }
  if(state.status === 'running'){
    for(const id of phase(state).prerequisites || []) if(state.status === 'running' && !state.used.has(id)) act(state,id,true);
    if(state.status === 'running') act(state, phase(state).actions.find(action => action.next).id,true);
  }
  if(state.status === 'stable'){
    completePhase(state, 'passed', '已完成本题模拟判定。');
    return true;
  }
  return false;
}

function recordWrittenGrade(state, grade){
  recordWait(state);
  if(grade.fatal){
    state.reserve=state.lowest=0;
    completePhase(state,'fatal',grade.fatal.consequence);
  }else if(grade.points.every(point=>point.earned)){
    completePhase(state,'passed','已命中本题全部得分点。');
  }else{
    completePhase(state,'reviewed','部分得分点未命中，带教接手并继续病例。');
  }
}

window.CaseMechanics = { phases, replies, practiceGroups, phase, checkpoint, supports, enterQuestion, create, tick, act, canAct, assess, recordWrittenGrade, recordPreop, openInterlude, tickInterlude, answerInterlude, recordHandoff, recordWarning };
})();
