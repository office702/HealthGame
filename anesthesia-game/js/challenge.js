/* 主界面里的操作、沟通事件和同节点留言。计时和记录由病例引擎管理。 */
(function(){
const M=window.CaseMechanics;
const report=window.CaseMechanicsReport;
const cue=line=>{
  const [role,...rest]=line.split('：');
  return {text:rest.join('：')||line,who:role==='术者'?'surgeon':'nurse'};
};

window.createCaseMechanicsControls=function(engine,onOperation){
  const $=id=>document.getElementById(id);
  const panel=$('challengePanel');
  const card=$('challengeCard');
  const ghost=$('caseGhost');
  const buttons=new Map();
  let rendered='';
  const paused=()=>engine.state.paused||!engine.state.running||engine.state.over;

  function update(){
    const state=engine.state, run=state.mechanics;
    if(!panel.hidden){
      const disabled=paused()||state.qPhase!=='ask';
      const reserve=Math.round(run.reserve);
      const key=[disabled,run.status,run.used.size,reserve,run.feedback].join('|');
      if(key!==rendered){
        rendered=key;
        const message=run.status==='stable' ? run.feedback+' 请继续作答。'
          : run.feedback || '可先操作，也可提交作答，由系统代行模拟操作并计时。';
        $('challengeReserve').textContent=reserve;
        $('challengeFeedback').textContent=message;
        for(const [action,button] of buttons) button.disabled=disabled||!M.canAct(run,action);
      }
    }
    if(!card.hidden){
      const request=run.interlude;
      const waiting=request.status==='waiting';
      const seconds=Math.max(0,Math.ceil(request.expires-run.elapsed));
      const status=waiting?seconds+' 秒':'已记录';
      if($('challengeCardSeconds').textContent!==status) $('challengeCardSeconds').textContent=status;
      $('challengeDelegate').disabled=$('challengeDefer').disabled=!waiting||paused();
      if($('challengeCardResult').textContent!==(request.result||'')) $('challengeCardResult').textContent=request.result||'';
    }
  }

  function render(){
    const state=engine.state;
    const phase=state.operation;
    const request=state.stage?.id==='surgery-n5'&&state.mechanics?.interlude;
    ghost.hidden=true;
    ghost.open=false;
    panel.hidden=!phase;
    card.hidden=!request;
    if(request){
      $('challengeCardPrompt').textContent=request.prompt;
      $('challengeDelegate').textContent=request.delegate;
    }
    if(phase){
      $('challengeQuestion').textContent=phase.title+' · 模拟操作';
      $('challengeReserveLabel').hidden=phase.monitor===false;
      $('challengePrompt').textContent=phase.prompt;
      $('challengeVoice').textContent=phase.voice;
      buttons.clear();
      for(const action of phase.actions){
        const button=document.createElement('button');
        button.type='button';
        button.textContent=action.label;
        const cost=document.createElement('small');
        cost.textContent='+'+action.cost+' 秒';
        button.append(cost);
        button.onclick=()=>{
          if(engine.performOperation(action.id)){
            update();
            onOperation(engine.state.mechanics.status);
          }
        };
        button.dataset.action=action.id;
        buttons.set(action,button);
      }
      $('challengeActions').replaceChildren(...buttons.values());
      rendered='';
    }
    update();
  }

  $('challengeDelegate').onclick=()=>{ engine.answerTeamRequest('delegate'); update(); };
  $('challengeDefer').onclick=()=>{ engine.answerTeamRequest('defer'); update(); };

  return {
    render, update,
    get questionCue(){
      return engine.state.operation ? cue(engine.state.operation.voice) : null;
    },
    get requestCue(){
      const request=engine.state.mechanics?.interlude;
      return !card.hidden&&request?.status==='waiting' ? cue(request.prompt) : null;
    },
    showGhost(number,failure,alsoShowIn){
      const run=engine.state.mechanics;
      if(!run) return false;
      const notes=report.notesAt(run,number,failure);
      const lines=notes.map(({author,text})=>{
        const line=document.createElement('p');
        line.textContent=author+' · '+text;
        return line;
      });
      $('caseGhostText').replaceChildren(...lines);
      if(alsoShowIn) alsoShowIn.replaceChildren(...lines.map(line=>line.cloneNode(true)));
      ghost.hidden=!notes.length;
      ghost.open=notes.length>0;
      return !ghost.hidden;
    },
  };
};
})();
