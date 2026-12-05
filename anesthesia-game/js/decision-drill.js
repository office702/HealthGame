/* 第 8 题的演练。模拟分支只向监护界面提供预览，病程和评分由原题管理。 */
window.createDecisionDrill = function (panel, config, {setActive, refreshVitals, alarm}) {
  let question, baseline, run, frame, transition;

  function element(tag,text,className){
    const node=document.createElement(tag);
    if(text) node.textContent=text;
    if(className) node.className=className;
    return node;
  }
  function button(text,action,style='ghost'){
    const node=element('button',text,'btn '+style);
    node.type='button';
    node.onclick=action;
    return node;
  }
  const elapsed=()=>{
    const seconds=run.time;
    return '+'+String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');
  };
  function updateFrame(severity=0){
    const [sys,dia,hr]=run.values;
    const map=Math.round((sys+2*dia)/3);
    frame={
      record:{at:'演练 '+elapsed(),bp:sys+'/'+dia,hr,spo2:run.spo2,map},
      vitals:{map,hr,spo2:run.spo2},
      levels:severity?{map:severity,hr:severity}:null,
      alarm:{level:severity,items:severity?[{text:severity===3?'演练 · 循环报警':'演练 · 持续低血压'}]:[]},
    };
  }
  function render(q){
    question=q;
    frame=transition=run=null;
    baseline=config&&q?.number===config.number
      ? [...(q.series||[]),q.record].find(record=>Number.isFinite(record?.hr)&&/^\d+\/\d+$/.test(record.bp))
      : null;
    panel.hidden=!baseline;
    panel.replaceChildren();
    if(!panel.hidden) renderLaunch();
  }
  function renderLaunch(){
    const heading=element('h3','处置演练（可选）');
    const intro=element('p','在同一个低血压决策点尝试不同操作。可以直接提交本题作答。');
    panel.replaceChildren(heading,intro,button('开始处置演练',start,'primary'));
  }
  function start(){
    if(!baseline||!setActive(true)) return;
    run={
      time:0, values:[...baseline.bp.split('/').map(Number),baseline.hr],
      spo2:baseline.spo2??question.record?.spo2,
      found:new Set(), attempts:[], checkpoint:null, result:null,
    };
    updateFrame();
    refreshVitals();
    renderRound();
    panel.querySelector('button')?.focus({preventScroll:true});
  }
  function observe(item){
    if(transition||run.result||run.found.has(item.id)) return;
    run.found.add(item.id);
    run.time+=item.seconds;
    const severity=frame.alarm.level;
    updateFrame(severity);
    renderRound();
    panel.querySelector(`[data-evidence="${item.id}"]`)?.focus({preventScroll:true});
  }
  function choose(choice){
    if(transition||run.result) return;
    run.checkpoint={time:run.time,values:run.values.slice(),found:new Set(run.found)};
    transition={choice,elapsed:0,alarmPlayed:false};
    renderRound();
  }
  function tick(dt){
    if(!transition) return;
    const {choice}=transition;
    transition.elapsed+=dt;
    const progress=Math.min(transition.elapsed/1.6,1);
    run.time=run.checkpoint.time+Math.round(choice.seconds*progress);
    run.values=run.checkpoint.values.map((value,i)=>Math.round(value+(choice.target[i]-value)*progress));
    const severity=progress>=.55?choice.alarm:0;
    if(severity>=2&&!transition.alarmPlayed){
      transition.alarmPlayed=true;
      alarm(severity);
    }
    updateFrame(severity);
    panel.querySelector('.decision-time').textContent=elapsed();
    if(progress<1) return;
    run.result=choice;
    run.attempts.push({label:choice.label,bp:frame.record.bp,hr:frame.record.hr,time:elapsed()});
    transition=null;
    renderRound();
    panel.querySelector('[data-rewind]').focus({preventScroll:true});
  }
  function rewind(){
    if(!run.checkpoint||transition) return;
    const {time,values,found}=run.checkpoint;
    Object.assign(run,{time,values,found,result:null,checkpoint:null});
    updateFrame();
    refreshVitals();
    renderRound();
    panel.querySelector('.decision-choices button')?.focus({preventScroll:true});
  }
  function leave(){
    if(!setActive(false)) return;
    frame=transition=run=null;
    refreshVitals();
    renderLaunch();
    panel.querySelector('button')?.focus({preventScroll:true});
  }
  function renderRound(){
    const header=element('div',null,'decision-header');
    header.append(element('h3','处置演练'),element('span',elapsed(),'decision-time'));
    header.lastElementChild.setAttribute('aria-label','累计演练时间');
    const body=element('div',null,'decision-body');
    panel.replaceChildren(header,element('p','演练数值随操作变化。','decision-label'),body);
    if(transition){
      const status=element('p',`执行中 · ${transition.choice.label}`);
      status.setAttribute('role','status');
      body.append(status);
    }else if(run.result){
      const outcome=element('div',null,'decision-outcome');
      outcome.setAttribute('role','status');
      outcome.append(element('h4','本次演练路径'),element('p',run.result.label),element('p',run.result.outcome));
      const comparison=element('div',null,'decision-comparison');
      comparison.append(element('h4','真实病例处置'),element('p',config.casePath));
      const back=button('回到决策点',rewind,'primary');
      back.dataset.rewind='';
      body.append(outcome,comparison,back);
    }else{
      const checks=element('div',null,'decision-checks');
      for(const item of config.observations){
        if(run.found.has(item.id)){
          const note=element('p',item.detail);
          note.dataset.evidence=item.id;
          note.tabIndex=-1;
          checks.append(note);
        }else checks.append(button(`${item.label} · ${item.seconds} 秒`,()=>observe(item)));
      }
      const choices=element('div',null,'decision-choices');
      choices.append(element('h4','你会怎么做？'));
      for(const choice of config.choices){
        choices.append(button(`${choice.label} · ${choice.seconds} 秒`,()=>choose(choice)));
      }
      body.append(checks,choices);
    }
    if(run.attempts.length){
      const history=element('details',null,'decision-history');
      history.append(element('summary',`演练记录 · ${run.attempts.length} 次`));
      const list=element('ol');
      for(const item of run.attempts){
        list.append(element('li',`${item.label} · ${item.time} · ABP ${item.bp} · HR ${item.hr}`));
      }
      history.append(list);
      body.append(history);
    }
    panel.append(button('返回第 8 题',leave));
  }
  return {render,tick,get frame(){return frame;},get available(){return !!baseline;}};
};
