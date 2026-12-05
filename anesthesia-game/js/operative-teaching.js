/* LMX 第 7–16 题的病例问答与复盘。 */
window.createOperativeTeaching = function (config, {escapeHTML, notify, loadScenePhoto}) {
  const panel = document.querySelector('#operativeTeaching');
  const report = document.querySelector('#gasReport');
  let question, firstReply, selected, followupActive;

  function lesson(q) {
    return config?.questions[q?.number];
  }

  function render(q) {
    question=q;
    firstReply='';
    selected=[];
    followupActive=false;
    panel.replaceChildren();
    panel.hidden=!lesson(q);
    if(panel.hidden) return;
    renderNote(lesson(q).note);
    if(q.number===7){
      const drugs=document.createElement('fieldset');
      drugs.className='prep-group';
      drugs.id='inductionChoices';
      const preset=window.AnswerGrading.prefill?.inductionDrugs;
      drugs.innerHTML='<legend>诱导用药（可多选）</legend>'+config.drugs.map((drug,i)=>
        `<label><input type="checkbox" value="${i}"${preset?.includes(drug.name)?' checked':''}> ${escapeHTML(drug.name)}</label>`).join('');
      panel.append(drugs);
    }
    if(q.number===10){
      const button=document.createElement('button');
      button.className='btn ghost'; button.type='button'; button.textContent='查看 15:31 血气报告';
      button.onclick=openReport;
      panel.append(button);
    }
    const equipment=lesson(q).equipment;
    if(equipment){
      const details=document.createElement('details');
      details.className='question-context equipment-reference';
      const summary=document.createElement('summary');
      summary.textContent=equipment.label;
      details.append(summary);
      details.addEventListener('toggle',async()=>{
        if(!details.open||details.querySelector('img')) return;
        const photo=await loadScenePhoto({imageDirs:[equipment.imageDir]});
        if(!photo||!details.isConnected||details.querySelector('img')) return;
        const image=document.createElement('img');
        image.alt=equipment.label;
        image.src=photo.url;
        details.append(image);
      });
      panel.append(details);
    }
  }

  function renderNote(text){
    if(!text) return;
    const note=document.createElement('p');
    note.className='teaching-note';
    note.textContent=text;
    panel.prepend(note);
  }

  function openReport(){
    report.querySelector('tbody').innerHTML=config.bloodGas.map(([name,value,unit])=>
      `<tr><th scope="row">${escapeHTML(name)}</th><td>${escapeHTML(value)}</td><td>${escapeHTML(unit)}</td></tr>`).join('');
    if(!report.open) report.showModal();
  }

  function advanceRound(input){
    followupActive=true;
    panel.querySelector('.teaching-note')?.remove();
    renderNote(lesson(question).followupNote);
    input.value=window.AnswerGrading.example(question.number,2);
    if(question.number===7){
      panel.querySelector('#inductionChoices').remove();
      const doses=document.createElement('div');
      doses.id='inductionDoses';
      const withDefaults=selected.some(drug=>Number.isFinite(drug.dose)&&drug.dose>0&&drug.unit);
      doses.innerHTML=(withDefaults?'<button id="inductionDoseDefaults" class="btn ghost" type="button">填入本例预设剂量</button>':'')+selected.map(({name,unit},i)=>`
        <label for="induction-dose-${i}">${escapeHTML(name)}</label>
        <input type="number" min="0" step="any" inputmode="decimal" id="induction-dose-${i}" aria-label="${escapeHTML(name)}总量">
        <select aria-label="${escapeHTML(name)}单位"><option value="">单位</option><option${unit==='mg'?' selected':''}>mg</option><option${unit==='μg'?' selected':''}>μg</option></select>
      `).join('');
      panel.append(doses);
      if(withDefaults) doses.querySelector('#inductionDoseDefaults').onclick=()=>{
        const units=doses.querySelectorAll('select');
        selected.forEach(({dose,unit},i)=>{
          const input=doses.querySelector(`#induction-dose-${i}`);
          if(input.value||!Number.isFinite(dose)||dose<=0||!unit) return;
          input.value=dose;
          units[i].value=unit;
        });
      };
      if(window.AnswerGrading.prefill) doses.querySelector('#inductionDoseDefaults')?.click();
      const links=selected.filter(drug=>drug.label).map(drug=>`<li>${labelLink(drug,drug.name)}</li>`);
      if(links.length){
        const labels=document.createElement('details');
        labels.className='question-context induction-labels';
        labels.innerHTML=`<summary>说明书资料</summary><ul class="entry-points">${links.join('')}</ul>`;
        panel.append(labels);
      }
    }
  }

  function labelLink(drug,text){
    return `<a href="${escapeHTML(drug.label)}" target="_blank" rel="noopener noreferrer">${escapeHTML(text)}</a>`;
  }

  function doseFeedback(doses, q) {
    const rows=config.drugs.filter(drug=>drug.dose!=null||doses.has(drug.name)).map(drug=>{
      const submitted=doses.get(drug.name);
      const documented=drug.dose!=null;
      const mg=(value,unit)=>unit==='μg'?value/1000:value;
      const result=!submitted?'未选择':!documented?'本次诱导无该药记录'
        : Math.abs(mg(submitted.value,submitted.unit)-mg(drug.dose,drug.unit))<1e-9?'与病例一致':'与病例用量不同';
      const label=drug.label?labelLink(drug,'说明书资料'):'—';
      return `<tr><th scope="row">${escapeHTML(drug.name)}</th>
        <td>${submitted?escapeHTML(submitted.value+' '+submitted.unit):'—'}</td>
        <td>${documented?escapeHTML(drug.dose+' '+drug.unit):'—'}</td><td>${result}</td><td>${label}</td></tr>`;
    }).join('');
    return `<div class="exp clinical-copy"><em>本例实际用药记录</em>${escapeHTML(q.context)}</div>
      <div class="case-table-scroll"><table class="case-table"><thead><tr><th>药物</th><th>作答</th><th>病例</th><th>核对</th><th>资料</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p>病例记录用于回顾。用量有差异时，可结合对应制剂、给药方式及联合用药复核说明书。</p>`;
  }

  function submit(input) {
    const q=question, item=lesson(q), text=input.value.trim();
    if(q.number===7){
      if(!followupActive){
        const drugs=[...panel.querySelectorAll('#inductionChoices input:checked')].map(el=>config.drugs[Number(el.value)]);
        if(!drugs.length){ notify('请至少选择一种诱导药物。'); return null; }
        const names=drugs.map(drug=>drug.name).join('、');
        const answer=[`诱导选择：${names}`,text&&`用药与维持思路：${text}`].filter(Boolean).join('\n');
        return {next:true,answer,accept(){ selected=drugs; firstReply=answer; },roundFeedback:`已记录你的用药选择：${names}。`};
      }
      const doses=new Map();
      const units=panel.querySelectorAll('#inductionDoses select');
      for(const [i, drug] of selected.entries()){
        const field=panel.querySelector(`#induction-dose-${i}`);
        const value=field.valueAsNumber, unit=units[i].value;
        if(!Number.isFinite(value)||value<=0||!unit){
          notify('请填写 '+drug.name+' 的正数总量，并选择单位。');
          (Number.isFinite(value)&&value>0 ? units[i] : field).focus();
          return null;
        }
        doses.set(drug.name,{value,unit});
      }
      const wrote=[...doses].map(([name,{value,unit}])=>`${name} ${value} ${unit}`).join('、');
      return {answer:[firstReply,`拟用总量：${wrote}`,text&&`补充：${text}`].filter(Boolean).join('\n'), feedback:doseFeedback(doses,q), speech:item.closing};
    }
    if(!text){ notify('请先填写你的判断与处理。'); input.focus(); return null; }
    if(item.followup&&!followupActive){
      return {next:true,answer:text,accept(){ firstReply=text; },roundFeedback:item.roundFeedback||'已记录你的初步判断。'};
    }
    const answer=firstReply ? `初步判断：${firstReply}\n追问作答：${text}` : text;
    const caseNote=q.number===15 ? '病例复盘记录回收并回输自体血 350 mL，指出胆道感染与胆汁污染风险。病程记录于 23:40 带管转入 SICU。'
      : q.number===14 ? '病例血气记录血钾 6.4～6.5 mmol/L。随后记录了碳酸氢钠、胰岛素与葡萄糖等处置。'
      : q.context;
    const feedback=`<p>${escapeHTML(item.recap)}</p>`+
      (caseNote?`<div class="exp clinical-copy"><em>本例病程记录</em>${escapeHTML(caseNote)}</div>`:'');
    return {answer,feedback,speech:item.recap};
  }

  function lock(){
    panel.querySelectorAll('input, select, #inductionDoseDefaults').forEach(control=>control.disabled=true);
  }

  function draft(input){
    const text=input.value.trim();
    if(question.number!==7){
      if(!followupActive) return firstReply||text;
      return [`初步判断：${firstReply}`,text&&`追问作答：${text}`].filter(Boolean).join('\n');
    }
    if(!followupActive){
      const names=[...panel.querySelectorAll('#inductionChoices input:checked')]
        .map(el=>config.drugs[Number(el.value)].name);
      return firstReply||[names.length&&'诱导选择：'+names.join('、'),text].filter(Boolean).join('\n');
    }
    const units=panel.querySelectorAll('#inductionDoses select');
    const doses=selected.flatMap(({name},i)=>{
      const value=panel.querySelector('#induction-dose-'+i).value;
      return value ? [[name,value,units[i].value].filter(Boolean).join(' ')] : [];
    });
    return [firstReply,doses.length&&'拟用总量：'+doses.join('、'),text&&'补充：'+text].filter(Boolean).join('\n');
  }

  function questionText(q){
    const item=lesson(q);
    return q===question&&followupActive ? item?.followup : item?.question;
  }

  function points(q, answer){
    return lesson(q)?.points.map(([label,...patterns])=>[label,!!answer&&patterns.every(re=>re.test(answer))])||[];
  }

  return {lesson, render, submit, advanceRound, lock, draft, questionText, points, get followup(){return followupActive;}};
};
