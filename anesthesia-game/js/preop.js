/* 术前流程、节点交互与入室交接 */
(function () {
  function element(tag, text, className) {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (className) el.className = className;
    return el;
  }
  // 音效（audio.js 未加载时静默跳过）
  const sfx = (name, ...args) => window.SimAudio?.[name]?.(...args);

  function createPreop(config, { loadScenePhoto, setSceneVideo, shiftSubject, refreshDrawer, onStage, onHandoffReview, onHandoff, log }) {
    const byId = id => document.getElementById(id);
    const stages = config.stages;
    const pilot = config.visitPilot;
    const plan = config.planPilot;
    const replies = config.communicationReplies || [];
    const historyClue = config.historyClue;
    const visitReplies = [];
    const visitGrades = [];
    const grading = window.AnswerGrading;
    // 朗读只念题干，不念小标题和「考题 N」。
    const questionText = stage => stage.text || String(stage.question || '').replace(/^考题\s*\d+\s*[·.、：:]\s*/, '');
    const states = new Map();
    const workspace = byId('preopWorkspace');
    const progress = byId('preopProgress');
    const tasks = byId('preopTasks');
    const answer = byId('preopAnswer');
    const feedback = byId('preopFeedback');
    const visitReview = byId('visitReview');
    const airway = byId('preopAirway');
    const communication = byId('preopCommunication');
    const replyChoice = byId('preopCommunicationChoice');
    const replyClue = byId('preopCommunicationClue');
    const history = byId('preopHistoryClue');
    const historyText = byId('preopHistoryText');
    const historyAction = byId('preopHistoryAction');
    let activeView = 0;
    let sceneRequest = 0;
    const voicePlaceholder = workspace.querySelector('[data-voice-for="preopAnswer"]');
    const submitButton = byId('preopSubmit');
    const simPass = byId('preopSimPass');
    const simFail = byId('preopSimFail');
    const talkButton = byId('preopTalk');
    const recording = byId('preopRecording');
    const voiceStatus = byId('preopVoiceStatus');
    const voiceAvailable = window.isSecureContext && !!navigator.mediaDevices?.getUserMedia && !!window.MediaRecorder;
    let index = -1;
    let handedOff = false;
    let reviewingVisitRound = false;
    let communicationReply = '';
    let medicationList = 'pending';
    let practicing = false;
    let capture;
    let timerId = null;
    let timeLeft = 100;
    const TOTAL_TIME = 100;
    let lastSec = -1;

    replyChoice.append(new Option('请选择回应',''), ...replies.map(reply=>new Option(reply.label,reply.id)));
    replyChoice.addEventListener('change', () => {
      communicationReply = replyChoice.value;
      medicationList = communicationReply === 'ask' ? 'revealed' : 'pending';
      const reply = replies.find(item=>item.id===communicationReply);
      if(reply) currentState().actions.push({title:reply.label});
      renderCommunication();
      sfx('select');
    });
    historyAction.onclick=()=>{
      const state=currentState();
      if(!state||state.submitted||history.hidden||medicationList==='checked') return;
      const title=historyAction.textContent;
      medicationList=medicationList==='pending'?'revealed':'checked';
      state.actions.push({title});
      log(title,'info');
      renderHistoryClue();
      sfx('select');
    };

    function pad(n) { return String(Math.floor(n)).padStart(2, '0'); }
    function formatTime(t) { return `${pad(t / 60)}:${pad(t % 60)}`; }

    function updateTimerUI() {
      const timerEl = byId('preopTimer');
      const timeVal = byId('preopTime');
      const barEl = byId('preopBar');
      const barWrap = byId('preopBarWrap');
      if (!timerEl || !timeVal || !barEl) return;
      const state = currentState();
      if (!state || state.submitted) {
        timerEl.className = 'qtimer idle';
        timeVal.textContent = '已完成';
        barEl.style.width = '0%';
        if (barWrap) barWrap.className = 'qbar';
        return;
      }
      if (visitActive() || planRound()) {
        const round = visitActive() ? visitRoundIndex() : planRoundIndex();
        const total = visitActive() ? pilot.rounds.length : plan.rounds.length;
        timerEl.className = 'qtimer idle';
        timeVal.textContent = `第 ${round + 1} / ${total} 轮`;
        barEl.style.width = `${round / total * 100}%`;
        if (barWrap) barWrap.className = 'qbar';
        return;
      }
      const t = Math.max(0, timeLeft);
      timeVal.textContent = formatTime(Math.ceil(t));
      const isCrit = t <= 10;
      const isWarn = t <= 20;
      timerEl.className = 'qtimer' + (isCrit ? ' crit' : isWarn ? ' warn' : '');
      if (barWrap) barWrap.className = 'qbar' + (isCrit ? ' crit' : isWarn ? ' warn' : '');
      barEl.style.width = Math.min(100, Math.max(0, (t / TOTAL_TIME) * 100)) + '%';
    }

    function stopTimer() {
      if (timerId) { clearInterval(timerId); timerId = null; }
      updateTimerUI();
    }

    function startTimer() {
      stopTimer();
      const state = currentState();
      if (!state || state.submitted || visitActive() || planRound()) return;
      timeLeft = TOTAL_TIME;
      lastSec = -1;
      updateTimerUI();
      timerId = setInterval(() => {
        if (document.body.dataset.phase !== 'preop' || handedOff) {
          stopTimer();
          return;
        }
        if (state.grading) return;
        timeLeft -= 0.5;
        const sec = Math.ceil(Math.max(0, timeLeft));
        if (sec !== lastSec) {
          lastSec = sec;
          if (sec <= 10 && sec > 0) sfx('tick');
        }
        updateTimerUI();
        if (timeLeft <= 0) {
          stopTimer();
          sfx('stopSpeech');
          sfx('notice');
          log(`答题超时「${currentStage().name}」`, 'warn');
          completeStage(false,true);
          setFeedback('bad', '⏱ 答题超时 · 已记录', '已超时自动转入参考解析。\n' + (currentStage().reference || ''));
        }
      }, 500);
    }

    const currentStage = () => stages[index];
    const currentState = () => states.get(currentStage()?.id);
    const visitActive = () => !!pilot && currentStage()?.number === 1;
    const visitRoundIndex = () => Math.min(visitReplies.length - Number(reviewingVisitRound), pilot.rounds.length - 1);
    const visitRound = () => pilot.rounds[visitRoundIndex()];
    const planRoundIndex = () => plan?.rounds.findIndex(round => round.number === currentStage()?.number) ?? -1;
    const planRound = () => plan?.rounds[planRoundIndex()];
    const lastPlanRound = () => !!planRound() && planRoundIndex() === plan.rounds.length - 1;
    const activeQuestion = () => visitActive() ? visitRound().question
      : planRound()?.question || questionText(currentStage());

    function speakStageQuestion() {
      if (visitActive() || planRound()) sfx('say', activeQuestion(), 'senior');
      else sfx('readQuestion', activeQuestion());
    }

    function speakStageCompletion() {
      if (visitActive()) sfx('say', pilot.closing, 'senior');
      if (lastPlanRound()) {
        const recap = stages.filter(stage => plan.rounds.some(round => round.number === stage.number))
          .flatMap(stage => [stage.name, ...stage.reference.split('\n').filter(Boolean)]);
        sfx('saySequence', ['下面回顾本例的参考要点。', ...recap, plan.closing].map(text => ({text, who: 'senior'})));
      }
    }

    function paintBackdrop(backdrop, ...sources) {
      const request = ++sceneRequest;
      setSceneVideo(backdrop,sources[0]?.video);
      loadScenePhoto(...sources).then(photo => {
        if (!photo || request !== sceneRequest || !backdrop.isConnected) return;
        if (photo.custom) backdrop.dataset.custom = '';
        backdrop.style.setProperty('--scene-photo', `url("${photo.url}")`);
      });
    }

    function selectAirwayView(index) {
      activeView = index;
      [...airway.children].forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
      const backdrop = byId('preopBackdrop').firstElementChild;
      backdrop.dataset.airway = '';
      paintBackdrop(backdrop, {imageDirs: [pilot.views[index].imageDir]}, currentStage());
    }

    for (const [i, view] of (pilot?.views || []).entries()) {
      const button = element('button', view.label, 'btn ghost');
      button.type = 'button';
      button.onclick = () => selectAirwayView(i);
      airway.append(button);
    }

    function reviewRound(round,roundIndex,visiting){
      const stage=visiting ? stages.find(item=>item.number===1) : stages.find(item=>item.number===round.number);
      const state=states.get(stage.id);
      const fields=stage.fields||[];
      const choices=fields.filter(field=>state.fields[field.id]).map(field=>state.fields[field.id]);
      const reply=visiting ? visitReplies[roundIndex] : [...choices,state.answer.trim()].filter(Boolean).join('。');
      const simulated=state.simulated&&(!visiting||roundIndex>=visitReplies.length);
      const grade=visiting?visitGrades[roundIndex]:state.grade;
      const points=grade?grading.entries(grade):round.points.map(point=>{
        const field=point.field&&fields.find(item=>item.label===point.field);
        const matched=!simulated&&!!(field ? state.fields[field.id]===field.expected : reply&&point.matches?.test(reply));
        return [point.label,matched];
      });
      return {stage,reply,points,source:grade?.source,simulated,timedOut:state.timedOut,number:stage.number,label:visiting?`术前访视 · 第 ${roundIndex+1} 轮`:stage.name};
    }

    function renderVisitReview() {
      visitReview.replaceChildren();
      visitReview.hidden = !(visitActive() || lastPlanRound()) || !currentState().submitted;
      if (visitReview.hidden) return;
      const visiting = visitActive();
      const rounds = visiting ? pilot.rounds : plan.rounds;
      visitReview.append(element('h3', visiting ? '术前访视得分点' : '麻醉计划讨论 · 三轮回顾'));
      let matchedCount = 0;
      let total = 0;
      const result = element('p');
      visitReview.append(result);
      for (const [roundIndex, round] of rounds.entries()) {
        const {stage,reply,simulated,source,points:checks} = reviewRound(round,roundIndex,visiting);
        const details = element('details', null, 'visit-round-review');
        details.open = visiting || roundIndex === 0;
        const title = visiting ? round.question : `考题 ${round.number} · ${stage.name}`;
        details.append(element('summary', `第 ${roundIndex + 1} 轮 · ${title}`));
        details.append(element('p', simulated ? '本轮使用模拟通过。' : `你的回答：${reply}`));
        const points = element('ul');
        for (const [label,matched] of checks) {
          if (!simulated) total++;
          if (matched) matchedCount++;
          const status = simulated ? '得分点' : matched ? '命中' : source==='deepseek'?'未得分':'待复核';
          points.append(element('li', `${status} · ${label}`, matched ? 'point-hit' : ''));
        }
        details.append(points);
        if (!visiting) {
          const reference = element('details', null, 'plan-reference');
          reference.append(element('summary', '病例参考答案'), element('p', stage.reference, 'clinical-copy'));
          details.append(reference);
        }
        visitReview.append(details);
      }
      result.textContent = total
        ? `得分点命中 ${matchedCount} / ${total} 项。`
        : '本次通过模拟完成，得分点供查看。';
    }

    const steps = stages.map(stage => {
      const item = element('li', stage.short);
      item.title = stage.name;
      return item;
    });
    byId('preopSteps').append(...steps);
    function renderProgress() {
      const completed = [...states.values()].filter(state => state.submitted).length;
      const title = completed === stages.length ? '术前准备完成' : planRound() ? plan.title : currentStage().name;
      byId('preopStatus').textContent = `术前 · ${title} · ${completed}/${stages.length}`;
      byId('preopCount').textContent = `第 ${index + 1} / ${config.total || stages.length} 题`;
      const metaEl = byId('preopMeta');
      if (metaEl) metaEl.textContent = planRound() ? plan.title : `节点 ${index + 1} / ${stages.length} · ${currentStage().name}`;
      steps.forEach((item, i) => {
        item.classList.toggle('done', states.get(stages[i].id).submitted);
        if (i === index) item.setAttribute('aria-current', 'step');
        else item.removeAttribute('aria-current');
      });
    }

    function setFeedback(type, title, text) {
      feedback.className = `q-feedback show ${type}`;
      feedback.replaceChildren(element('b', title), element('p', text));
    }

    function renderTasks() {
      const stage = currentStage();
      const state = currentState();
      tasks.replaceChildren();
      if (stage.fields) {
        const fields = element('div', null, 'preop-fields');
        for (const field of stage.fields) {
          const fieldGroup = element('div');
          const label = element('label', field.label);
          const select = element('select');
          select.id = `preop-${stage.id}-${field.id}`;
          label.htmlFor = select.id;
          const placeholder = element('option', '请选择');
          placeholder.value = '';
          select.append(placeholder, ...field.options.map(option => element('option', option)));
          select.value = state.fields[field.id] || '';
          select.disabled = state.submitted||state.grading;
          select.addEventListener('change', () => { state.fields[field.id] = select.value; sfx('select'); });
          fieldGroup.append(label, select);
          fields.append(fieldGroup);
        }
        tasks.append(fields);
      }
    }

    function renderCommunication() {
      communication.hidden = !replies.length || currentStage()?.number !== 1;
      if (communication.hidden) return;
      replyChoice.disabled = currentState().submitted || reviewingVisitRound;
      const reply = replies.find(item=>item.id===communicationReply);
      replyClue.textContent = [reply?.clue,medicationList==='revealed'?historyClue?.prompt:''].filter(Boolean).join(' ');
      replyClue.hidden = !replyClue.textContent;
    }
    function renderHistoryClue(){
      history.hidden=!historyClue||![3,4].includes(currentStage()?.number);
      if(history.hidden) return;
      historyText.textContent=medicationList==='checked'?historyClue.checked
        : medicationList==='revealed'?historyClue.prompt:historyClue.pending;
      historyAction.hidden=medicationList==='checked';
      historyAction.disabled=currentState().submitted;
      historyAction.textContent=medicationList==='pending'?'向家属补问外院用药':'查看模拟药单并记录待核对项';
    }

    function renderVoice(message = '') {
      const state = currentState();
      talkButton.disabled = !voiceAvailable || state.submitted;
      talkButton.classList.toggle('recording', !!capture?.recorder);
      talkButton.textContent = capture?.recorder ? '松开结束' : '按住说话';
      voiceStatus.textContent = message || (!voiceAvailable ? '此访问环境无法录音，请使用文字输入。' : '');
      voiceStatus.hidden = visitActive() || !!planRound() || !voiceStatus.textContent;
      recording.hidden = !state.audio;
      if (state.audio) {
        if (recording.getAttribute('src') !== state.audio) recording.src = state.audio;
      } else if (recording.hasAttribute('src')) {
        recording.removeAttribute('src');
        recording.load();
      }
    }

    async function startRecording() {
      const state = currentState();
      if (talkButton.disabled || talkButton.hidden || capture) return;
      const attempt = { state };
      capture = attempt;
      renderVoice('等待麦克风授权…');
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        attempt.stream = stream;
        if (capture !== attempt) {
          stream.getTracks().forEach(track => track.stop());
          return;
        }
        const recorder = new MediaRecorder(stream);
        const chunks = [];
        attempt.recorder = recorder;
        recorder.addEventListener('dataavailable', event => { if (event.data.size) chunks.push(event.data); });
        recorder.addEventListener('stop', () => {
          clearTimeout(attempt.limit);
          stream.getTracks().forEach(track => track.stop());
          if (capture !== attempt) return;
          capture = undefined;
          sfx('recStop');
          if (chunks.length) {
            if (state.audio) URL.revokeObjectURL(state.audio);
            state.audio = URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType }));
          }
          renderVoice(chunks.length ? '录音已保留在本次练习，可回放后提交。' : '未录到内容，请重试或使用文字。');
        });
        recorder.addEventListener('error', () => failRecording(attempt));
        recorder.start();
        sfx('recStart');
        attempt.limit = setTimeout(stopRecording, 90000);
        renderVoice('正在录音，松开按键结束。');
      } catch (error) {
        failRecording(attempt);
      }
    }

    function failRecording(attempt) {
      clearTimeout(attempt.limit);
      sfx('duck', false);
      attempt.stream?.getTracks().forEach(track => track.stop());
      if (capture !== attempt) return;
      capture = undefined;
      renderVoice('麦克风不可用，请检查授权或使用文字输入。');
    }

    function stopRecording() {
      if (!capture) return;
      if (capture.recorder) {
        if (capture.recorder.state !== 'inactive') capture.recorder.stop();
      } else {
        capture = undefined;
        renderVoice('授权后请再次按住说话。');
      }
    }

    function renderStage() {
      const stage = currentStage();
      const state = currentState();
      byId('preopTitle').textContent = stage.name;
      const visit = visitActive();
      const planned = planRound();
      const conversation = visit || !!planned;
      byId('preopLocation').textContent = planned ? plan.location : stage.location;
      const speaker = byId('visitSpeaker');
      speaker.hidden = !conversation;
      speaker.textContent = visit ? pilot.speaker : planned ? plan.speaker : '';
      const closing = visit ? '术前访视完成' : '麻醉计划三轮讨论完成';
      byId('preopQuestion').textContent = !conversation ? stage.question
        : state.submitted && (visit || lastPlanRound()) ? closing : activeQuestion();
      airway.hidden = !visit || !pilot.views?.length;
      const locked = state.submitted || reviewingVisitRound;
      const answerLabel = byId('preopAnswerLabel');
      answerLabel.textContent = (stage.answerLabel || '作答记录')+(grading.prefill?' · 已预填示例':'');
      answerLabel.hidden = answer.hidden = conversation && locked;
      answer.placeholder = stage.answerPlaceholder || '写下你的判断与理由';
      answer.value = state.answer;
      answer.disabled = locked;
      voicePlaceholder.disabled = locked;
      voicePlaceholder.hidden = talkButton.hidden = conversation;
      simPass.hidden = simFail.hidden = grading.enabled;
      simPass.disabled = simFail.disabled = locked;
      if (state.submitted) {
        if (lastPlanRound()) submitButton.textContent = index === stages.length - 1 ? '确认方案，进入手术当日 →' : '确认方案，继续 →';
        else if (planned) submitButton.textContent = '进入下一轮 →';
        else if (visit && plan) submitButton.textContent = '进入麻醉计划讨论 →';
        else submitButton.textContent = index === stages.length - 1 ? '进入手术室 →' : '下一题 →';
      } else if (reviewingVisitRound) {
        submitButton.textContent = '进入下一轮 →';
      } else {
        submitButton.textContent = conversation ? '提交本轮作答' : '提交作答';
      }
      if (reviewingVisitRound) {
        const grade=visitGrades[visitRoundIndex()];
        setFeedback(grade&&grade.points.some(point=>!point.earned)?'bad':'good',
          `第 ${visitRoundIndex() + 1} 轮点评`,
          [grade&&grading.summary(grade), visitRound().feedback].filter(Boolean).join('\n\n'));
      } else if (state.submitted) {
        const result = state.simulated ? '模拟通过' : '已记录';
        const closing = visit ? pilot.closing : lastPlanRound() ? plan.closing : '';
        const roundFeedback = visit && visitReplies.length === pilot.rounds.length ? visitRound().feedback : '';
        const grade = visit ? visitGrades.at(-1) : state.grade;
        const title = roundFeedback ? `第 ${visitReplies.length} 轮点评` : `${result} · 参考要点`;
        setFeedback(grade&&grade.points.some(point=>!point.earned)?'bad':'good', title,
          [grade&&grading.summary(grade), roundFeedback, stage.reference, closing].filter(Boolean).join('\n\n'));
      } else {
        feedback.className = 'q-feedback';
        feedback.replaceChildren();
      }
      renderProgress();
      renderTasks();
      renderCommunication();
      renderHistoryClue();
      renderVoice();
      renderVisitReview();
      updateTimerUI();
    }

    function enterStage(nextIndex) {
      const wasPlanning = !!planRound();
      index = nextIndex;
      const stage = currentStage();
      const state=currentState();
      state.startedAt=performance.now();
      if(grading.prefill){
        state.answer=grading.example(stage.number);
        for(const field of stage.fields||[]) state.fields[field.id]=field.expected;
      }
      const planning = !!planRound();
      const continuingPlan = wasPlanning && planning;
      workspace.classList.toggle('plan-discussion', planning);
      const scene = planning ? 'office' : stage.scene;
      if (!continuingPlan) {
        const backdropRoot = byId('preopBackdrop');
        setSceneVideo(backdropRoot.firstElementChild);
        const backdrop = element('div', null, 'preop-backdrop-image');
        backdrop.dataset.location = scene;
        backdropRoot.replaceChildren(backdrop);
        const shifted = !planning && shiftSubject(stage);
        workspace.classList.toggle('subject-right', shifted);
        backdrop.classList.toggle('subject-right', shifted);
        if (visitActive() && pilot.views?.length) {
          selectAirwayView(activeView);
          for (const view of pilot.views) void loadScenePhoto({imageDirs: [view.imageDir]});
        } else paintBackdrop(backdrop, planning ? {imageDirs: [plan.imageDir],video:plan.video} : stage);
        const cam = workspace.querySelector('.preop-cam');
        cam.classList.remove('cam-settle'); void cam.offsetWidth; cam.classList.add('cam-settle');
        sfx('sceneAmbient', scene);
      }
      // 备注「示意图：人体」：画面中间显示示意图。
      const diagram = byId('preopDiagram');
      if (diagram) {
        diagram.hidden = planning || !stage.diagram;
        if (!diagram.hidden) {
          diagram.src = stage.diagram;
          diagram.classList.remove('enter'); void diagram.offsetWidth; diagram.classList.add('enter');
        }
      }
      renderStage();
      onStage(stage.tab, continuingPlan, planning ? plan.title : undefined);
      workspace.querySelector('.preop-question-content').scrollTop = 0;
      byId('preopQuestion').focus({preventScroll:true});
      log(`进入「${currentStage().name}」`, 'stage');
      startTimer();
      speakStageQuestion();
    }

    function answerSummary(state, fallback = '模拟通过') {
      return state.answer.trim() || (state.audio ? '已在术前录音中作答' : fallback);
    }

    function discardCapture(){
      if(!capture) return;
      const attempt=capture;
      capture=undefined;
      clearTimeout(attempt.limit);
      if(attempt.recorder?.state==='recording') attempt.recorder.stop();
      attempt.stream?.getTracks().forEach(track=>track.stop());
      sfx('duck',false);
    }
    function hideWorkspace(){
      handedOff = true;
      stopTimer();
      discardCapture();
      sfx('stopSpeech');
      sfx('sceneAmbientOff');
      workspace.hidden = progress.hidden = true;
      setSceneVideo(byId('preopBackdrop').firstElementChild);
      ++sceneRequest;
      recording.removeAttribute('src');
      recording.load();
    }
    async function handoff() {
      handedOff = true;
      const learning=[...(pilot?.rounds||[]).map((round,i)=>reviewRound(round,i,true)),
        ...(plan?.rounds||[]).map((round,i)=>reviewRound(round,i,false))];
      const rows = [];
      const preopResults = {};
      for (const stage of stages) {
        const state = states.get(stage.id);
        // 下拉选项（如 ASA 分级）的选择放在作答摘要前面。
        const picked = (stage.fields || []).map(field => state.fields[field.id]).filter(Boolean);
        const status = state.timedOut ? 'timeout' : state.simulated ? 'simulated' : 'submitted';
        const answer = [...picked,answerSummary(state,state.timedOut?'':'模拟通过')].filter(Boolean).join('，');
        rows.push([stage.name,answer || '超时']);
        preopResults[stage.id] = {status,answer,duration:state.duration,actions:state.actions.slice()};
      }
      if(!practicing&&grading.enabled){
        sfx('stopSpeech');
        await onHandoffReview(learning);
      }
      hideWorkspace();
      if(!practicing) sfx('door');
      onHandoff({learning,rows,preopResults,communicationReply,medicationList});
    }

    function completeStage(simulated = false, timedOut = false) {
      stopTimer();
      sfx('stopSpeech');
      const stage = currentStage();
      const state = currentState();
      state.submitted = true;
      state.simulated = simulated;
      state.timedOut = timedOut;
      state.duration=Math.round((performance.now()-state.startedAt-(state.gradingMs||0))/100)/10;
      for(const field of stage.fields||[]){
        if(state.fields[field.id]) state.actions.push({title:field.label+' · '+state.fields[field.id]});
      }
      const response = answerSummary(state, '');
      if(!timedOut) log(`${simulated ? '模拟通过' : '完成'}「${stage.name}」${response ? ` · ${response}` : ''}`, 'ok', state.audio);
      sfx('stamp');
      renderStage();
      refreshDrawer();
      feedback.scrollIntoView({ block: 'start' });
      if (visitActive() || lastPlanRound()) {
        speakStageCompletion();
      }
    }

    async function submit() {
      if (index < 0 || handedOff) return;
      const stage = currentStage();
      const state = currentState();
      if (state.grading) return;
      if (state.submitted) {
        if (index === stages.length - 1) handoff();
        else enterStage(index + 1);
        return;
      }
      if (reviewingVisitRound) {
        reviewingVisitRound = false;
        state.answer = grading.example(stage.number,visitReplies.length+1);
        renderStage();
        if (visitReplies.length === 1 && pilot.views?.length > 1) selectAirwayView(1);
        answer.focus({preventScroll:true});
        workspace.querySelector('.preop-question-content').scrollTop = 0;
        speakStageQuestion();
        return;
      }
      const field = stage.fields?.find(field => planRound() ? !state.fields[field.id] : state.fields[field.id] !== field.expected);
      let issue = '';
      if (capture) issue = '请结束录音后再提交作答。';
      else if (field) issue = state.fields[field.id] ? field.feedback || `请复核「${field.label}」的选择。` : `请选择「${field.label}」。`;
      else if (!state.answer.trim() && (grading.enabled||!state.audio)) issue = `${stage.answerLabel || '作答记录'}需要填写后提交${voiceAvailable&&!grading.enabled ? '，也可以录音作答' : ''}。`;
      if (issue) {
        sfx('notice');
        setFeedback('bad', '待完成事项', issue);
        feedback.scrollIntoView({ block: 'nearest' });
        return;
      }
      if(grading.enabled){
        const round=visitActive()?visitRoundIndex()+1:undefined;
        const selection=stage.fields?.find(field=>field.label==='ASA 分级');
        state.grading=true;
        submitButton.disabled=answer.disabled=simPass.disabled=simFail.disabled=true;
        submitButton.textContent='AI 核验中…';
        renderTasks();
        setFeedback('good','正在核验作答','DeepSeek 正在核对本轮得分点。');
        const started=performance.now();
        const grade=await grading.grade(stage.number,state.answer.trim(),{round,selection:selection&&state.fields[selection.id]});
        state.gradingMs=(state.gradingMs||0)+performance.now()-started;
        state.grading=false;
        if(handedOff||currentState()!==state) return;
        submitButton.disabled=false;
        if(grade.error){
          renderStage();
          setFeedback('bad','评分暂未完成',grade.error);
          feedback.scrollIntoView({block:'nearest'});
          return;
        }
        if(round) visitGrades.push(grade);
        else state.grade=grade;
      }
      if (visitActive()) {
        visitReplies.push(state.answer.trim());
        state.actions.push({title:`提交术前访视第 ${visitReplies.length} 轮`});
        log(`术前访视 · 第 ${visitReplies.length} 轮：${state.answer.trim()}`, 'info');
        if (visitReplies.length < pilot.rounds.length) {
          reviewingVisitRound = true;
          sfx('stopSpeech');
          renderStage();
          feedback.scrollIntoView({ block: 'start' });
          submitButton.focus({ preventScroll: true });
          return;
        }
        state.answer = visitReplies.map((reply, i) => `第 ${i + 1} 轮：${reply}`).join('\n');
      }
      completeStage();
    }

    function simulate(passed) {
      const state = currentState();
      if (!state || state.grading || state.submitted || reviewingVisitRound || handedOff) return;
      const stage = currentStage();
      if (!passed) {
        state.actions.push({title:'模拟回答错误'});
        log(`模拟失败「${stage.name}」`, 'bad');
        sfx('bad');
        setFeedback('bad', '模拟失败', '请继续核查并重新提交，或选择「模拟通过」测试下一节点。');
        feedback.scrollIntoView({ block: 'nearest' });
        return;
      }
      discardCapture();
      for (const field of stage.fields || []) state.fields[field.id] = field.expected;
      completeStage(true);
    }

    answer.addEventListener('input', () => { currentState().answer = answer.value; });
    submitButton.addEventListener('click', submit);
    simPass.addEventListener('click', () => simulate(true));
    simFail.addEventListener('click', () => simulate(false));
    const preopSpeechBtn = byId('preopSpeechBtn');
    if (preopSpeechBtn) {
      preopSpeechBtn.addEventListener('click', () => {
        if (window.SimAudio?.isSpeaking?.()) {
          sfx('stopSpeech');
        } else {
          if (currentStage()) speakStageQuestion();
        }
      });
      window.SimAudio?.onSpeechChange?.((speaking) => {
        preopSpeechBtn.classList.toggle('speaking', speaking);
        preopSpeechBtn.textContent = speaking ? '🔊 播报中…' : '🔊 播报';
      });
    }
    talkButton.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      event.preventDefault();
      talkButton.setPointerCapture(event.pointerId);
      startRecording();
    });
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) talkButton.addEventListener(name, stopRecording);
    talkButton.addEventListener('keydown', event => {
      if (event.key !== ' ' && event.key !== 'Enter') return;
      event.preventDefault();
      if (!event.repeat) startRecording();
    });
    talkButton.addEventListener('keyup', event => {
      if (event.key === ' ' || event.key === 'Enter') stopRecording();
    });
    window.addEventListener('blur', stopRecording);

    return {
      start({practice=false}={}) {
        practicing=practice;
        for(const stage of stages){
          states.set(stage.id,{fields:{},answer:'',audio:'',submitted:false,simulated:false,timedOut:false,actions:[]});
        }
        index=-1;
        handedOff=reviewingVisitRound=false;
        visitReplies.length=0;
        visitGrades.length=0;
        activeView=0;
        communicationReply=replyChoice.value='';
        medicationList='pending';
        workspace.hidden = progress.hidden = false;
        enterStage(0);
      },
      stop(){
        hideWorkspace();
        if(practicing) for(const state of states.values()) if(state.audio) URL.revokeObjectURL(state.audio);
      },
      get active() { return index >= 0 && !handedOff; },
      get visiting() { return !handedOff && visitActive(); },
    };
  }

  window.createPreop = createPreop;
})();
