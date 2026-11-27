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

  function createPreop(config, { loadScenePhoto, shiftSubject, refreshDrawer, onStage, onHandoff, log }) {
    const byId = id => document.getElementById(id);
    const stages = config.stages;
    // 朗读只念题干，不念小标题和「考题 N」。
    const questionText = stage => stage.text || String(stage.question || '').replace(/^考题\s*\d+\s*[·.、：:]\s*/, '');
    const states = new Map(stages.map(stage => [stage.id, {
      fields: {}, answer: '', audio: '', submitted: false, simulated: false,
    }]));
    const workspace = byId('preopWorkspace');
    const progress = byId('preopProgress');
    const tasks = byId('preopTasks');
    const answer = byId('preopAnswer');
    const feedback = byId('preopFeedback');
    const submitButton = byId('preopSubmit');
    const simPass = byId('preopSimPass');
    const simFail = byId('preopSimFail');
    const talkButton = byId('preopTalk');
    const recording = byId('preopRecording');
    const voiceStatus = byId('preopVoiceStatus');
    const voiceAvailable = window.isSecureContext && !!navigator.mediaDevices?.getUserMedia && !!window.MediaRecorder;
    let index = -1;
    let handedOff = false;
    let capture;
    let timerId = null;
    let timeLeft = 100;
    const TOTAL_TIME = 100;
    let lastSec = -1;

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
      if (!state || state.submitted) return;
      timeLeft = TOTAL_TIME;
      lastSec = -1;
      updateTimerUI();
      timerId = setInterval(() => {
        if (document.body.dataset.phase !== 'preop' || handedOff) {
          stopTimer();
          return;
        }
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
          completeStage(false);
          setFeedback('bad', '⏱ 答题超时 · 已记录', '已超时自动转入参考解析。\n' + (currentStage().reference || ''));
        }
      }, 500);
    }

    const currentStage = () => stages[index];
    const currentState = () => states.get(currentStage()?.id);

    const steps = stages.map(stage => {
      const item = element('li', stage.short);
      item.title = stage.name;
      return item;
    });
    byId('preopSteps').append(...steps);
    function renderProgress() {
      const completed = [...states.values()].filter(state => state.submitted).length;
      const title = completed === stages.length ? '术前准备完成' : currentStage().name;
      byId('preopStatus').textContent = `术前 · ${title} · ${completed}/${stages.length}`;
      byId('preopCount').textContent = `第 ${index + 1} / ${config.total || stages.length} 题`;
      const metaEl = byId('preopMeta');
      if (metaEl && currentStage()) metaEl.textContent = `节点 ${index + 1} / ${stages.length} · ${currentStage().name}`;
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
          select.disabled = state.submitted;
          select.addEventListener('change', () => { state.fields[field.id] = select.value; sfx('select'); });
          fieldGroup.append(label, select);
          fields.append(fieldGroup);
        }
        tasks.append(fields);
      }
    }

    function renderVoice(message = '') {
      const state = currentState();
      talkButton.disabled = !voiceAvailable || state.submitted;
      talkButton.classList.toggle('recording', !!capture?.recorder);
      talkButton.textContent = capture?.recorder ? '松开结束' : '按住说话';
      voiceStatus.textContent = message || (!voiceAvailable ? '此访问环境无法录音，请使用文字输入。' : '');
      voiceStatus.hidden = !voiceStatus.textContent;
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
      byId('preopLocation').textContent = stage.location;
      byId('preopQuestion').textContent = stage.question;
      byId('preopAnswerLabel').textContent = stage.answerLabel || '作答记录';
      answer.placeholder = stage.answerPlaceholder || '写下你的判断与理由';
      answer.value = state.answer;
      answer.disabled = state.submitted;
      workspace.querySelector('[data-voice-for="preopAnswer"]').disabled = state.submitted;
      simPass.disabled = simFail.disabled = state.submitted;
      submitButton.textContent = state.submitted
        ? index === stages.length - 1 ? '进入手术室 →' : '下一题 →'
        : '提交作答';
      if (state.submitted) {
        const result = state.simulated ? '模拟通过' : '已记录';
        setFeedback('good', `${result} · 参考要点`, stage.reference);
      } else feedback.className = 'q-feedback';
      renderProgress();
      renderTasks();
      renderVoice();
    }

    function enterStage(nextIndex) {
      index = nextIndex;
      const stage = currentStage();
      const backdrop = element('div', null, 'preop-backdrop-image');
      backdrop.dataset.location = stage.scene;
      byId('preopBackdrop').replaceChildren(backdrop);
      const shifted = shiftSubject(stage);
      workspace.classList.toggle('subject-right', shifted);
      loadScenePhoto(stage).then(photo => {
        if (!photo || !backdrop.isConnected) return;
        if (photo.custom) backdrop.dataset.custom = '';
        backdrop.classList.toggle('subject-right', shifted);
        backdrop.style.setProperty('--scene-photo', `url("${photo.url}")`);
      });
      // 备注「示意图：人体」：画面中间显示示意图。
      const diagram = byId('preopDiagram');
      if (diagram) {
        diagram.hidden = !stage.diagram;
        if (stage.diagram) {
          diagram.src = stage.diagram;
          diagram.classList.remove('enter'); void diagram.offsetWidth; diagram.classList.add('enter');
        }
      }
      // 与术中共用的镜头落定（动画定义在 app.css 的 .cam-settle）。
      const cam = workspace.querySelector('.preop-cam');
      cam.classList.remove('cam-settle'); void cam.offsetWidth; cam.classList.add('cam-settle');
      sfx('sceneAmbient', stage.scene);
      renderStage();
      onStage(stage.tab);
      workspace.querySelector('.preop-question-content').scrollTop = 0;
      byId('preopQuestion').focus({preventScroll:true});
      log(`进入「${currentStage().name}」`, 'stage');
      startTimer();
      sfx('readQuestion', questionText(stage));
    }

    function answerSummary(state, fallback = '模拟通过') {
      return state.answer.trim() || (state.audio ? '已在术前录音中作答' : fallback);
    }

    function handoff() {
      handedOff = true;
      stopTimer();
      sfx('stopSpeech');
      sfx('sceneAmbientOff');
      sfx('door');
      workspace.hidden = progress.hidden = true;
      recording.removeAttribute('src');
      recording.load();
      onHandoff({rows: stages.map(stage => {
        const state = states.get(stage.id);
        // 下拉选项（如 ASA 分级）的选择放在作答摘要前面。
        const picked = (stage.fields || []).map(field => state.fields[field.id]).filter(Boolean);
        return [stage.name, (picked.length ? picked.join('，') + '，' : '') + answerSummary(state)];
      })});
    }

    function completeStage(simulated = false) {
      stopTimer();
      sfx('stopSpeech');
      const stage = currentStage();
      const state = currentState();
      state.submitted = true;
      state.simulated = simulated;
      const response = answerSummary(state, '');
      log(`${simulated ? '模拟通过' : '完成'}「${stage.name}」${response ? ` · ${response}` : ''}`, 'ok', state.audio);
      sfx('stamp');
      renderStage();
      refreshDrawer();
      feedback.scrollIntoView({ block: 'nearest' });
    }

    function submit() {
      if (index < 0 || handedOff) return;
      const stage = currentStage();
      const state = currentState();
      if (state.submitted) {
        if (index === stages.length - 1) handoff();
        else enterStage(index + 1);
        return;
      }
      const field = stage.fields?.find(field => state.fields[field.id] !== field.expected);
      let issue = '';
      if (capture) issue = '请结束录音后再提交作答。';
      else if (field) issue = state.fields[field.id] ? field.feedback || `请复核「${field.label}」的选择。` : `请选择「${field.label}」。`;
      else if (!state.answer.trim() && !state.audio) issue = `${stage.answerLabel || '作答记录'}需要填写后提交${voiceAvailable ? '，也可以录音作答' : ''}。`;
      if (issue) {
        sfx('notice');
        setFeedback('bad', '待完成事项', issue);
        feedback.scrollIntoView({ block: 'nearest' });
        return;
      }
      completeStage();
    }

    function simulate(passed) {
      const state = currentState();
      if (!state || state.submitted || handedOff) return;
      const stage = currentStage();
      if (!passed) {
        log(`模拟失败「${stage.name}」`, 'bad');
        sfx('bad');
        setFeedback('bad', '模拟失败', '请继续核查并重新提交，或选择「模拟通过」测试下一节点。');
        feedback.scrollIntoView({ block: 'nearest' });
        return;
      }
      if (capture) {
        const attempt = capture;
        capture = undefined;
        clearTimeout(attempt.limit);
        attempt.stream?.getTracks().forEach(track => track.stop());
        sfx('duck', false);
      }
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
          const stage = currentStage();
          if (stage) sfx('readQuestion', questionText(stage));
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
      start() {
        workspace.hidden = progress.hidden = false;
        enterStage(0);
      },
      get active() { return index >= 0 && !handedOff; },
    };
  }

  window.createPreop = createPreop;
})();
