/* 临床战绩结算：把病例参考答案和本次作答记录汇总成同一条路径。 */
(function(){
const outcome = {
  submitted: '已提交', simulated: '模拟通过', first: '一次通过',
  review: '有差异', timeout: '超时', fatal: '致命错误', interrupted: '处置中断', pending: '未到达',
};
const practiceOutcome={passed:'按时完成',reviewed:'带教接手',timeout:'超时',fatal:'患者模拟死亡',interrupted:'处置中断',pending:'未到达'};
const elapsedText=seconds=>Number.isFinite(seconds)?seconds+' 秒':'—';
function questionRange(group){
  const first=group.questions[0].number,last=group.questions.at(-1).number;
  return first===last?'第 '+first+' 题':`第 ${first}–${last} 题`;
}
const needsPractice = question => ['timeout', 'fatal', 'interrupted', 'pending'].includes(question.status);
const percent = (count, total) => total ? Math.round(count / total * 100) : null;

function groupsFor(caseData, state, reference){
  const groups = [];
  const recorded = [...state.assessments];
  if(state.qStat && !state.qStat.completed) recorded.push(state.qStat);
  const preop = caseData.preop.stages.map(stage => ({
    number: stage.number, text: stage.text || stage.name, reference: stage.reference,
    status: 'pending', ...state.handoff?.preopResults?.[stage.id],
  }));
  if(preop.length) groups.push({title:'术前访视与准备',questions:preop,practiceId:'preop'});

  caseData.stages.forEach((stage, stageIndex) => {
    const attempts = recorded.filter(attempt => attempt.stageIndex === stageIndex);
    const questions = Array.isArray(stage.questions) ? stage.questions : attempts.map(attempt => attempt.question);
    if(!questions.length) return;
    const rows = questions.map((question, index) => {
      const attempt = attempts.find(entry => entry.questionIndex === index);
      let status = 'pending';
      const notes = [];
      if(attempt){
        const { timedOut, completed, wrong, hint, help, simulated, timeUsed } = attempt;
        if(attempt.fatal) status = 'fatal';
        else if(timedOut) status = 'timeout';
        else if(!completed) status = 'interrupted';
        else if(wrong || hint || help) status = 'review';
        else status = simulated ? 'simulated' : 'first';
        notes.push(`作答 ${Math.round(timeUsed)} 秒`);
        if(attempt.grade?.fatal) notes.push(`致命判定依据：「${attempt.grade.fatal.evidence}」`);
        else if(wrong&&!attempt.grade) notes.push(`重试 ${wrong} 次`);
        if(hint) notes.push('使用提示');
        if(help) notes.push('请求协助');
        if(simulated) notes.push('模拟判定');
      }
      return {
        number: question.number, text: question.text,
        reference: question.reference || (question.options?.length ? reference(question) : ''),
        status, notes, answer: attempt?.answer || attempt?.choice,
      };
    });
    groups.push({title:stage.name,questions:rows,practiceId:stage.id});
  });

  if(caseData.review){
    groups.push({title:'术后复盘',practiceId:'postop',questions:[{
      ...caseData.review, answer: state.reviewResult?.answer,
      status: state.reviewResult ? state.reviewResult.simulated ? 'simulated' : 'submitted' : 'pending',
    }] });
  }
  let questionIndex = 0;
  groups.forEach((group, index) => {
    group.id = `endGroup${index}`;
    group.questions.forEach(question => {
      question.id = `endQuestion${++questionIndex}`;
      question.number ??= questionIndex;
      question.group = group.title;
      question.practiceId=group.practiceId;
    });
  });
  return groups;
}

function average(stats, key){
  const values = stats.map(stage => stage[key]).filter(Number.isFinite);
  return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null;
}

function pathStatus(questions){
  if(questions.every(question => question.status === 'pending')) return ['pending', '·', '未到达'];
  if(questions.some(needsPractice)) return ['practice', '!', '待补练'];
  if(questions.some(question => question.status === 'review')) return ['review', '!', '有差异'];
  return ['done', '✓', '已完成'];
}

function radarMarkup(metrics, escape){
  const center = [126, 98];
  const radius = 58;
  const point = (index, distance) => {
    const angle = (index * 60 - 90) * Math.PI / 180;
    return [center[0] + distance * Math.cos(angle), center[1] + distance * Math.sin(angle)];
  };
  const ring = [0.25, 0.5, 0.75, 1].map(size =>
    `<polygon points="${metrics.map((_, i) => point(i, radius * size).join(',')).join(' ')}"/>`).join('');
  const axes = metrics.map((_, i) => {
    const [x, y] = point(i, radius);
    return `<line x1="${center[0]}" y1="${center[1]}" x2="${x}" y2="${y}"/>`;
  }).join('');
  const values = metrics.map(([, value], i) =>
    value == null ? null : point(i, radius * Math.max(0, Math.min(100, value)) / 100));
  const area = values.every(Boolean)
    ? `<polygon class="result-radar-area" points="${values.map(p => p.join(',')).join(' ')}"/>`
    : values.map((start, i) => {
      const end = values[(i + 1) % values.length];
      return start && end ? `<path class="result-radar-edge" d="M${start.join(' ')} L${end.join(' ')}"/>` : '';
    }).join('');
  const markers = values.map(p => p ? `<circle cx="${p[0]}" cy="${p[1]}" r="2.8"/>` : '').join('');
  const labels = metrics.map(([name, value, target], i) => {
    const [x, y] = point(i, 84);
    const text = `<text x="${x}" y="${y}" text-anchor="middle">${escape(name)}<tspan x="${x}" dy="15">${value ?? '—'}</tspan></text>`;
    return target ? `<a href="#${target}" data-result-target="${target}" aria-label="${escape(name)}得分点">${text}</a>` : text;
  }).join('');
  const description = metrics.map(([name, value]) => `${name} ${value ?? '待评估'}`).join('，');
  return `<svg viewBox="0 0 252 204" role="${metrics.some(([, ,target])=>target)?'group':'img'}" aria-label="${escape(description)}">
    <g class="result-radar-grid">${ring}${axes}</g>${area}${markers}${labels}
  </svg>`;
}

function createResults({ caseData, escapeHTML: escape, reference, logRow, onPractice }){
  const byId = id => document.getElementById(id);
  const report=window.CaseMechanicsReport;
  const dialog = byId('endOverlay');
  const details = byId('endDetails');
  const detailsToggle = byId('endDetailsToggle');
  const logPanel = byId('endLogPanel');
  const logToggle = byId('endLogToggle');
  const nodeStats=byId('endNodeStats');
  const comparison=byId('endPracticeComparison');
  const ghostQuestion=byId('endGhostQuestion');
  const barrage=window.CommentBarrage;
  const practices=new Map();
  const comparisons=new Map();
  let questionCount = 0;
  let firstReview;
  let challengeRun;
  let finalScore;
  let suggestedPractice;
  let selectedComparison;
  let latestComparison;
  let timeoutComments=false;

  dialog.addEventListener('close',()=>{ if(!dialog.open) barrage.stop(dialog); });

  function playBarrage(){
    if(!dialog.open||dialog.dataset.view==='practice') return;
    const comments=timeoutComments?report.timeoutComments:report.playerComments;
    const role=timeoutComments?'学员':'玩家';
    barrage.play(comments.map((text,index)=>({author:`模拟${role} ${index+1}`,text})),dialog);
  }

  function setDetails(open){
    details.hidden = !open;
    detailsToggle.setAttribute('aria-expanded', String(open));
    detailsToggle.textContent = open ? '收起逐题明细' : `展开 ${questionCount} 题完整得分明细`;
  }
  function setLog(open){
    logPanel.hidden = !open;
    logToggle.setAttribute('aria-expanded', String(open));
    logToggle.textContent = challengeRun ? (open ? '收起操作回放' : '查看操作回放') : (open ? '收起事件记录' : '查看事件记录');
  }
  function focusSection(id){
    const section = byId(id);
    section.focus({ preventScroll: true });
    section.scrollIntoView({ block: 'start' });
  }
  function openDetails(id){
    setDetails(true);
    focusSection(id);
  }

  byId('endClose').onclick = () => dialog.close();
  byId('endBarrageReplay').onclick=playBarrage;
  byId('endRestart').onclick = () => location.reload();
  byId('endFocus').onclick = () => openDetails(firstReview?.id || 'endDetailsTitle');
  byId('endPoster').onclick = () => report.poster(challengeRun, finalScore);
  byId('endPracticeStart').onclick=()=>onPractice(suggestedPractice);
  byId('endPracticeAgain').onclick=()=>onPractice(selectedComparison);
  byId('endPracticeView').onclick=()=>openPractice(latestComparison);
  byId('endPracticeTop').onclick = openDialog;
  detailsToggle.onclick = () => details.hidden ? openDetails('endDetailsTitle') : setDetails(false);
  logToggle.onclick = () => {
    setLog(logPanel.hidden);
    if(!logPanel.hidden) focusSection('endLogTitle');
  };
  dialog.addEventListener('click', event => {
    const practice=event.target.closest('[data-start-practice]');
    if(practice){ onPractice(practice.dataset.startPractice); return; }
    const previous=event.target.closest('[data-practice-comparison]');
    if(previous){ openPractice(previous.dataset.practiceComparison); return; }
    const link = event.target.closest('[data-result-target]');
    if(link){
      event.preventDefault();
      openDetails(link.dataset.resultTarget);
    }
    const ghost=event.target.closest('[data-ghost-question]');
    if(ghost) playNodeComments(Number(ghost.dataset.ghostQuestion));
  });

  function renderPath(groups){
    const steps = groups.map((group, index) => {
      const [style, marker, status] = pathStatus(group.questions);
      const refs = group.questions.filter(question => question.reference).length;
      return `<button type="button" class="result-step" data-status="${style}" data-result-target="${group.id}">
        <span class="result-step-name">${index + 1}. ${escape(group.title)}</span>
        <span class="result-step-line result-step-player"><i aria-hidden="true">${marker}</i><small>${status}</small></span>
        <span class="result-step-line result-step-reference"><i aria-hidden="true"></i><small>${refs} 项参考</small></span>
      </button>`;
    }).join('');
    byId('endPath').innerHTML = `<div class="result-path-grid">
      <div class="result-track-labels"><span></span><span>你的处置路径</span><span>院方参考路径</span></div>${steps}
    </div>`;
  }

  function renderHighlights(first, review, practice){
    byId('endAnalysisCounts').textContent = `一次通过 ${first.length} · 有差异 ${review.length} · 待补练 ${practice.length}`;
    const cards = [
      ['good', '高光', first[0], '一次通过', first[0]?.status === 'simulated' ? '模拟判定一次通过' : '限时内一次通过', '本次 0 道题一次通过'],
      ['review', '差异', review[0], '本次作答', review[0]?.review, '本次 0 道题标记为有差异'],
      ['practice', '待补练', practice[0], '作答进度', outcome[practice[0]?.status], '本次 0 道题待补练'],
    ];
    byId('endHighlights').innerHTML = cards.map(([tone, title, question, fallback, reason, empty]) => {
      const content = `<b><span>${title}</span> · ${escape(question?.group || fallback)}</b>
        <p>${question ? `第 ${escape(question.number)} 题 · ${escape(reason)}` : empty}</p>
        ${question?.text ? `<span class="result-highlight-question">${escape(question.text)}</span>` : ''}`;
      return question
        ? `<button class="result-highlight ${tone}" type="button" data-result-target="${question.id}">${content}</button>`
        : `<div class="result-highlight ${tone}">${content}</div>`;
    }).join('');
  }

  function renderDetails(groups){
    function evidence(question){
      if(!question.points?.length) return '';
      const rows=new Map();
      for(const point of question.points){
        const points=rows.get(point.row)||[];
        points.push(point);
        rows.set(point.row,points);
      }
      return `<details class="result-evidence"><summary>查看得分点</summary>${[...rows].map(([row,points])=>
        `${rows.size>1?`<h6>${escape(row.label)}</h6>`:''}<ul>${points.map(({label,assessed,hit,evidence})=>{
          const state=assessed ? hit ? row.simulated?'模拟得分':'已得分' : row.timedOut?'超时未得分':row.source?'未得分':'待复核' : '未评估';
          return `<li data-gap="${assessed&&!hit}">${escape(label)} <small>${state}${evidence?' · '+escape(evidence):''}</small></li>`;
        }).join('')}</ul>`).join('')}</details>`;
    }
    byId('endAnswers').innerHTML = groups.map(group => `<section class="result-answer-group">
      <div class="result-answer-group-head"><h4 id="${group.id}" tabindex="-1">${escape(group.title)}</h4>
        ${practices.has(group.practiceId)?`<div class="result-actions">
          <button type="button" data-start-practice="${escape(group.practiceId)}">重练${questionRange(practices.get(group.practiceId).group)}</button>
          <button type="button" data-practice-comparison="${escape(group.practiceId)}" hidden>查看重练对比</button>
        </div>`:''}</div>
      ${group.questions.map(question => `<article class="result-answer" id="${question.id}" tabindex="-1">
        <div class="result-answer-head"><h5>第 ${escape(question.number)} 题</h5>
          <span data-status="${question.status}">${outcome[question.status]}</span></div>
        <p>${escape(question.text)}</p>
        ${question.notes?.length ? `<p class="result-answer-notes">${escape(question.notes.join(' · '))}</p>` : ''}
        <dl><div><dt>你的作答</dt><dd>${escape(question.answer || '—')}</dd></div>
          <div><dt>院方参考</dt><dd>${escape(question.reference || '—')}</dd></div></dl>
        ${evidence(question)}
        ${question.number>=5&&question.number<=15&&challengeRun&&report.notesAt(challengeRun,question.number).length
          ?`<div class="result-evidence"><button type="button" class="result-details-toggle" data-ghost-question="${question.number}">播放本题失败弹幕</button></div>`:''}
      </article>`).join('')}
    </section>`).join('');
  }

  function show(state, preopLog, ability, availablePractices){
    const run=state.mechanics;
    challengeRun = run;
    practices.clear();
    comparisons.clear();
    latestComparison=selectedComparison=null;
    for(const group of availablePractices) practices.set(group.id,{group,before:report.practiceSnapshot(group,state,ability)});
    comparison.hidden=byId('endPracticeView').hidden=true;
    byId('endBoardNote').textContent = '本病例成绩';
    byId('endLogTitle').textContent = '事件记录';
    byId('endBoardPlayer').hidden = false;
    for(const id of ['endGhost','endRanking','endPoster','endNodeStats','endChallengeStatus']) byId(id).hidden = true;
    const groups = groupsFor(caseData, state, reference);
    const questions = groups.flatMap(group => group.questions);
    const byNumber=new Map(questions.map(question=>[question.number,question]));
    for(const question of questions){
      const reasons=[];
      question.points=ability?.points.filter(point=>point.row.number===question.number);
      const missed=question.points?.filter(point=>point.assessed&&!point.hit).length;
      if(missed) reasons.push(missed+(ability?.gradedMode?' 个得分点未得分':' 个得分点待复核'));
      if(question.status==='review') reasons.push(...(question.notes||[]).slice(1));
      if(question.status==='review'&&!reasons.length) reasons.push('请回看本题作答');
      if(run){
        const ops=run.history.filter(item=>item.number===question.number&&item.type==='action');
        const extra=[];
        if(ops.length) extra.push(ops.map(item=>item.title).join(' → '));
        if(question.number===1&&run.dialogue) extra.push(run.dialogue.clue);
        if(question.number===16&&run.handoff) extra.push(run.handoff.note);
        if(extra.length) question.notes=[...(question.notes||[]),...extra];
        if(ops.some(item=>item.delayed)) reasons.push('本题有延迟操作');
      }
      if(reasons.length&&!needsPractice(question)){
        question.status='review';
        question.review=reasons.join(' · ');
      }
    }
    const first = questions.filter(question => ['first', 'simulated'].includes(question.status));
    const strength=first.find(question=>question.number===ability?.strength?.row.number);
    const review = questions.filter(question => question.status === 'review');
    const practice = questions.filter(needsPractice);
    questionCount = questions.length;
    firstReview = practice[0] || review.find(question=>question.number===ability?.gap?.row.number) || review[0];
    suggestedPractice=practices.has(firstReview?.practiceId)?firstReview.practiceId
      : practices.has('bloodloss-n6')?'bloodloss-n6':practices.keys().next().value;
    const start=byId('endPracticeStart');
    start.hidden=!suggestedPractice;
    if(suggestedPractice) start.textContent='重练'+questionRange(practices.get(suggestedPractice).group);
    byId('endFocus').classList.toggle('result-primary',!suggestedPractice);

    const stageScore = average(state.stats, 'total');
    const score = ability ? ability.score : stageScore;
    finalScore = score;
    const failed=state.patientDied||state.endedOnTimeout;
    const scoreLabel=failed?'本局评级':ability
      ?'能力总评 · '+(ability.simulated?'模拟成绩':ability.gradedMode?'DeepSeek 得分点核验':'规则初评'):'术中综合得分';
    const grade = !state.won ? 'F' : score == null ? '—' : score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 60 ? 'C' : 'D';
    byId('endMedal').dataset.grade = grade;
    byId('endGrade').textContent = grade;
    byId('endStatus').textContent = state.endedOnTimeout?'术中超时 · 考核结束':state.patientDied ? '患者模拟死亡 · 考核失败'
      : !state.won ? '本次考核中断' : score == null ? '总评待完成' : '已完成考核';
    byId('endScore').textContent = failed?'F':score??'—';
    byId('endScoreLabel').textContent=scoreLabel;
    byId('endBoardLabel').textContent=scoreLabel;
    byId('endBoardScore').textContent = failed?'F 级':score==null?'—':`${score} 分`;
    byId('endStages').innerHTML = state.stats.length ? `<h4>术中节点评价</h4>
      <ul>${state.stats.map(stage => `<li><b>${escape(stage.stage)}</b><span>${stage.grade} 级 · ${stage.total} 分</span>
        <small>速度 ${stage.speed} · 准确 ${stage.acc} · 稳定 ${stage.stable}</small></li>`).join('')}</ul>` : '';
    const seconds = Math.floor(state.elapsed);
    byId('endTime').textContent = `· 术中用时 ${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒`;
    const bar = byId('endScoreBar');
    bar.hidden = score == null;
    bar.value = score ?? 0;
    bar.setAttribute('aria-label',scoreLabel);
    const summary=[];
    if(!state.won&&state.cause) summary.push([state.stage?.name,state.cause].filter(Boolean).join(' · ')+'。');
    if(ability?.evaluated) summary.push(`已评 ${ability.evaluated} / ${ability.points.length} 项得分点，命中 ${ability.hitCount} 项。`);
    if(firstReview) summary.push(`建议先回看「${firstReview.group}」第 ${firstReview.number} 题。`);
    byId('endSub').textContent=summary.join(' ');
    const tags=[`${questions.filter(q=>!needsPractice(q)).length} / ${questionCount} 题按时完成`];
    if(stageScore!=null&&ability) tags.push(`${failed?'已完成术中节点均分':'术中综合'} ${stageScore} 分`);
    if(ability) tags.push(ability.simulated?`含模拟 ${ability.simulated} 题`:`实答 ${ability.answered} 题`);
    byId('endTags').innerHTML = tags.map(tag => `<li>${escape(tag)}</li>`).join('');

    const preop = Object.values(state.handoff?.preopResults || {});
    const attempted = state.assessments;
    const metrics = ability ? ability.axes.map(axis=>{
      const point=axis.points.find(item=>item.assessed&&!item.hit)||axis.points[0];
      return [axis.label,axis.score,byNumber.get(point?.row.number)?.id];
    }) : [
      ['术前完成', percent(preop.filter(row => row.status !== 'timeout').length, caseData.preop.stages.length)],
      ['反应速度', average(state.stats, 'speed')],
      ['处置准确', average(state.stats, 'acc')],
      ['患者稳定', average(state.stats, 'stable')],
      ['按时通过', percent(attempted.filter(attempt => attempt.completed && !attempt.timedOut).length, attempted.length)],
      ['术后提交', caseData.review && state.reviewResult ? 100 : null],
    ];
    byId('endRadar').innerHTML = radarMarkup(metrics, escape);
    renderPath(groups);
    renderHighlights(strength?[strength,...first.filter(question=>question!==strength)]:first, review, practice);
    renderDetails(groups);
    byId('endLog').replaceChildren(...[...preopLog, ...state.log.slice().reverse()].map(logRow));
    byId('endFocus').textContent = practice.length ? '查看待补练题' : firstReview ? '复盘差异题' : '查看本次作答';
    if(run) renderChallengeExtras(run, score, state.won, byNumber, state.endedOnTimeout);
    setDetails(false);
    setLog(false);
    openDialog();
    barrage.stop();
    timeoutComments=state.endedOnTimeout;
  }

  function openDialog(){
    delete dialog.dataset.view;
    comparison.hidden=true;
    if(!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    byId('endTitle').focus({preventScroll:true});
  }

  function openPractice(id){
    const record=practices.get(id), attempt=comparisons.get(id);
    if(!record||!attempt) return;
    barrage.stop(dialog);
    selectedComparison=id;
    const {before,group}=record;
    const operative=group.kind==='operative';
    byId('endPracticeTitle').textContent=questionRange(group)+'重练对比';
    byId('endPracticeAgain').textContent='再练'+questionRange(group);
    byId('endPracticeTiming').textContent=operative?'两次使用同一病例起点。模拟用时含等待与操作。':'两次使用相同题目，记录实际作答用时。';
    let timeChange='';
    if(before.duration!=null&&attempt.duration!=null){
      const delta=Math.round((attempt.duration-before.duration)*10)/10;
      timeChange=delta===0?'用时相同':(delta<0?'缩短 ':'增加 ')+elapsedText(Math.abs(delta));
    }
    byId('endPracticeTotals').innerHTML = `
      <div><dt>${operative?'按时完成':'完成题数'} · 首次 → 重练</dt><dd>${before.passed} / ${before.rows.length} → ${attempt.passed} / ${attempt.rows.length}</dd></div>
      <div><dt>${operative?'模拟用时':'作答用时'} · 首次 → 重练</dt><dd>${elapsedText(before.duration)} → ${elapsedText(attempt.duration)}</dd>
        ${timeChange?`<small>${timeChange}</small>`:''}</div>`;
    byId('endPracticeRows').innerHTML=attempt.rows.map((row,index)=>`
      <article class="practice-row" data-question="${row.number}">
        <h4>第 ${row.number} 题 · ${escape(row.title)}</h4>
        <div class="practice-pair">${practiceSide('首次完整病例',before.rows[index],operative)}${practiceSide('本次重练',row,operative)}</div>
      </article>`).join('');
    dialog.dataset.view='practice';
    comparison.hidden=false;
    if(!dialog.open) dialog.showModal();
    dialog.scrollTop=0;
    byId('endPracticeTitle').focus({preventScroll:true});
  }

  function renderPractice(id,attempt){
    if(!practices.has(id)) return;
    comparisons.set(id,attempt);
    latestComparison=id;
    byId('endPracticeView').hidden=false;
    byId('endAnswers').querySelector(`[data-practice-comparison="${id}"]`).hidden=false;
    openPractice(id);
  }

  function practiceSide(label,row,operative){
    const marks=row.points ? `得分点 ${row.points.hit} / ${row.points.count}${row.points.simulated?' · 模拟判定':''}` : '得分点待评估';
    const duration=Number.isFinite(row.duration)?' · '+elapsedText(row.duration):'';
    const actions=row.actions.map(({title,duration})=>`<li>${escape(title)}${Number.isFinite(duration)?` <small>${elapsedText(duration)}</small>`:''}</li>`).join('');
    const status=!operative&&row.status==='passed'?'已完成':practiceOutcome[row.status];
    return `<div class="practice-side">
      <h5>${label}</h5>
      <p class="practice-status" data-status="${row.status}">${status}${duration}</p>
      <p><small>${marks}</small></p>
      ${actions?`<ol aria-label="操作顺序">${actions}</ol>`:'<small>无操作记录</small>'}
    </div>`;
  }

  function playNodeComments(number){
    if(challengeRun) barrage.play(report.notesAt(challengeRun,number),dialog);
  }
  byId('endGhostReplay').onclick=()=>playNodeComments(Number(ghostQuestion.value));
  byId('endGhostForm').onsubmit = event => {
    event.preventDefault();
    const input = byId('endGhostInput');
    const note = input.value.trim();
    if(!note || !challengeRun) return;
    const number=Number(ghostQuestion.value);
    report.post(challengeRun,number,note);
    input.value = '';
    barrage.play([{author:'我',text:note}],dialog);
  };

  function renderLedger(run){
    return `<ol class="challenge-ledger">${run.history.map(item => {
      const { after, start, end, requestedCost } = item;
      const before = item.before;
      const timing = end === start ? `${end} 秒` : `${start}–${end} 秒`;
      const cost = requestedCost != null ? ` · 标注耗时 ${requestedCost} 秒` : '';
      const location = item.where || `第 ${item.number} 题`;
      const readings=before?.hr==null ? '' : [
        ['MAP','map'], ['心率','hr'], ['血氧','spo2','%'], ['循环储备','reserve'],
      ].filter(([,key])=>before[key]!=null&&after[key]!=null).map(([label,key,unit=''])=>
        `${label} ${before[key]}${unit} → ${after[key]}${unit}`).join(' · ');
      return `<li data-type="${item.type}"><time>${timing} · ${escape(location)}${cost}</time>
        <h4>${escape(item.title)}</h4><p>${escape(item.note)}</p>
        ${readings ? `<small>${readings}</small>` : ''}</li>`;
    }).join('')}</ol>`;
  }

  function renderChallengeExtras(run, score, won, byNumber, timedOut){
    byId('endLogTitle').textContent = '操作回放与事件记录';
    byId('endLog').insertAdjacentHTML('afterbegin', renderLedger(run) + '<h4 class="challenge-case-log">全程病例记录</h4>');
    const available=window.CaseMechanics.phases.filter(phase=>byNumber.has(phase.number));
    if(available.length){
      ghostQuestion.replaceChildren(...available.map(phase=>new Option(`第 ${phase.number} 题 · ${phase.title}`,phase.number)));
      const review=report.reviewNumber(run);
      if(available.some(phase=>phase.number===review)) ghostQuestion.value=String(review);
      byId('endGhostInput').value = '';
      byId('endGhost').hidden=false;
    }
    const {entries,locked,completed}=report.ranking(run,score,won);
    byId('endBoardNote').textContent=`${run.period.key} · ${run.period.scenario.title} · ${locked?'已锁榜':'榜单开放'}`;
    const challengeStatus=byId('endChallengeStatus');
    const outcome=report.challengeOutcome(run,won);
    challengeStatus.dataset.outcome=outcome.failed.length?'failed':'';
    const result=timedOut?'本局挑战失败 · 答题超时':outcome.passed?'本局挑战通过':outcome.failed.length
      ?`本局挑战失败 · 第 ${outcome.failed.join('、')} 题危机未解除`:'本局挑战中断';
    challengeStatus.textContent=result+(locked?' · 本次用于复盘':'');
    challengeStatus.hidden=false;
    nodeStats.innerHTML=`<p class="result-board-note">模拟节点通过率 · 按时稳定 / 到达</p>${report.nodeStatistics(run)
      .filter(row=>byNumber.has(row.number)).map(({number,title,total,passed,percent})=>`
      <button class="result-cohort" id="endQ${number}Summary" type="button" aria-controls="endDetails"
        data-result-target="${byNumber.get(number).id}" data-ghost-question="${number}"
        aria-label="第 ${number} 题 ${escape(title)}，${passed} / ${total} 名模拟学员按时稳定">
        <span><b>第 ${number} 题</b><small id="endQ${number}Sample">${passed} / ${total}</small></span>
        <strong id="endQ${number}Rate">${percent==null?'—':percent+'%'}</strong>
      </button>`).join('')}<p class="result-board-note">周榜稳定完成 ${completed} / ${entries.length}</p>`;
    nodeStats.hidden=false;
    byId('endRanking').innerHTML = entries.map((entry, index) =>
      `<li${entry.local ? ' aria-current="true"' : ''}><span>${index + 1}</span><b>${escape(entry.name)} <small>${entry.passed?'稳定完成':entry.completed?'含危机未解除':'中途结束'}</small></b><span>${entry.score==null?'—':entry.score+' 分'}</span></li>`).join('');
    byId('endBoardPlayer').hidden=!locked&&entries.some(entry=>entry.local);
    byId('endRanking').hidden=false;
    byId('endPoster').hidden=false;
  }
  return {show,playBarrage,renderPractice,reopen:openDialog,close:()=>dialog.close(),get open(){ return dialog.open; }};
}

window.createResults = createResults;
})();
