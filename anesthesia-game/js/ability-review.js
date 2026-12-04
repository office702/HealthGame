/* LMX 病例的得分点按能力维度汇总。 */
(function(){
const domains=[
  {id:'assessment',label:'术前评估',questions:[1,2],practice:'先列出病例依据，再说明它如何影响术前风险判断。'},
  {id:'plan',label:'麻醉方案与实施',questions:[3,4,7],practice:'按准备与实施顺序说明麻醉选择及依据。'},
  {id:'monitoring',label:'安全核查与监测',questions:[5,6,10],practice:'逐项核对准备内容，并说明监护或检验结果如何影响判断。'},
  {id:'emergency',label:'危急情况处置',questions:[8,9,11,13,14],practice:'按「判断和依据 → 优先操作 → 复查什么」练习一次处置。'},
  {id:'transfusion',label:'输血与血液管理',questions:[12,15],practice:'结合病例说明输血时机、核查内容和回输限制。'},
  {id:'review',label:'术后复盘',questions:[16],practice:'各写一项合理处置、一个疏漏和一项下次能执行的改进。'},
];
const domainByQuestion=new Map(domains.flatMap(domain=>domain.questions.map(number=>[number,domain.id])));
const planPointDomains=new Map([
  ['循环监测与管理','monitoring'],
  ['出血与凝血管理','transfusion'],
  ['体温监测和保温','monitoring'],
  ['内环境、尿量及肾功能','monitoring'],
]);
const priority=[8,11,13,14,7,5,6,9,10,12,15,1,2,3,4,16];
const demoRankings=[
  ['演示学员 A',98],['演示学员 B',94],['演示学员 C',91],['演示学员 D',87],['演示学员 E',82],
];
const hasAnswer=row=>!!row.reply?.trim()&&!row.simulated&&!row.timedOut;
const percent=(hit,total)=>Math.round(hit*100/total);

function summarize(rows,totalQuestions,completed){
  const questions=new Map();
  const simulatedQuestions=new Set();
  const points=rows.flatMap(row=>{
    const simulated=row.simulated&&!row.timedOut;
    const actual=hasAnswer(row)&&row.points.length>0;
    const assessed=actual||(simulated&&row.points.length>0);
    if(simulated) simulatedQuestions.add(row.number);
    const question=questions.get(row.number)??{actual:true,assessed:true};
    questions.set(row.number,{actual:question.actual&&actual,assessed:question.assessed&&assessed});
    return row.points.map(([label,hit])=>({
      row,label,assessed,hit:assessed&&(simulated||hit),
      domain:(row.number===4&&planPointDomains.get(label))||domainByQuestion.get(row.number),
    }));
  });
  const questionResults=[...questions.values()];
  const answered=questionResults.filter(question=>question.actual).length;
  const scored=questionResults.filter(question=>question.assessed).length;
  const evaluated=points.filter(point=>point.assessed);
  const hitCount=evaluated.filter(point=>point.hit).length;
  const axes=domains.map(domain=>{
    const all=points.filter(point=>point.domain===domain.id);
    const assessed=all.filter(point=>point.assessed);
    const hit=assessed.filter(point=>point.hit).length;
    return {...domain,points:all,assessed:assessed.length,hit,score:assessed.length?percent(hit,assessed.length):null};
  });
  const score=completed&&scored===totalQuestions&&evaluated.length&&evaluated.length===points.length
    ? percent(hitCount,points.length) : null;
  const actualPoints=evaluated.filter(point=>!point.row.simulated);
  const strength=actualPoints.find(point=>point.hit);
  const [gap]=actualPoints.filter(point=>!point.hit).sort((a,b)=>priority.indexOf(a.row.number)-priority.indexOf(b.row.number));
  const enough=answered>=4&&new Set(actualPoints.map(point=>point.domain)).size>=2;
  return {axes,points,answered,simulated:simulatedQuestions.size,evaluated:evaluated.length,hitCount,score,strength,gap,enough};
}

function drawRadar(canvas,axes){
  const ctx=canvas.getContext('2d');
  if(!ctx) return;
  const width=canvas.width/2, height=canvas.height/2;
  const x=width/2, y=height/2, radius=89;
  ctx.scale(2,2);
  const positions=axes.map((_,i)=>{
    const angle=i*Math.PI/3-Math.PI/2;
    return distance=>[x+Math.cos(angle)*distance,y+Math.sin(angle)*distance];
  });
  const path=(vertices,closed=false)=>{
    ctx.beginPath();
    ctx.moveTo(...vertices[0]);
    for(const vertex of vertices.slice(1)) ctx.lineTo(...vertex);
    if(closed) ctx.closePath();
  };
  ctx.strokeStyle='#36535e';
  ctx.lineWidth=1;
  for(const scale of [.25,.5,.75,1]){
    path(positions.map(at=>at(radius*scale)),true);
    ctx.stroke();
  }
  for(const at of positions){
    path([[x,y],at(radius)]);
    ctx.stroke();
  }
  const vertices=axes.map(({score},i)=>score===null?null:positions[i](radius*score/100));
  ctx.strokeStyle='#53e0da';
  ctx.lineWidth=2.5;
  if(vertices.every(Boolean)){
    path(vertices,true);
    ctx.fillStyle='#2fd6d044';
    ctx.fill();
    ctx.stroke();
  }else{
    vertices.forEach((vertex,i)=>{
      const next=vertices[(i+1)%vertices.length];
      if(vertex&&next){ path([vertex,next]); ctx.stroke(); }
    });
  }
  ctx.font='600 14px system-ui, sans-serif';
  ctx.textBaseline='middle';
  axes.forEach(({label,score},i)=>{
    const [labelX,labelY]=positions[i](radius+20);
    ctx.textAlign=i===0||i===3?'center':i<3?'left':'right';
    ctx.fillStyle=score===null?'#a0bec8':'#dff5f5';
    ctx.fillText(label,labelX,labelY);
    ctx.beginPath();
    ctx.arc(...(vertices[i]||positions[i](radius)),score===null?3:4,0,Math.PI*2);
    if(score===null){
      ctx.strokeStyle='#86a4b0';
      ctx.lineWidth=1.5;
      ctx.stroke();
    }else{
      ctx.fillStyle='#75f3e8';
      ctx.fill();
    }
  });
}

window.renderAbilityReview=function(panel,rows,totalQuestions,escapeHTML,completed){
  const report=summarize(rows,totalQuestions,completed);
  const {axes,points,answered,simulated,evaluated,hitCount,score,strength,gap,enough}=report;
  const gapAxis=gap&&axes.find(axis=>axis.id===gap.domain);
  const title=simulated?(score===null?'模拟成绩未完成':'模拟成绩已生成'):enough
    ? (gapAxis?`优先练习${gapAxis.label}`:'本次作答覆盖了已评估的要点')
    : '作答样本不足';
  const cite=point=>`第 ${point.row.number} 题 · ${escapeHTML(point.label)}`;
  panel.innerHTML=`
    <section class="ability-summary" aria-labelledby="abilityStatus">
      <div class="ability-total">
        <span>总分 · ${simulated?'模拟成绩':'规则初评'}</span>
        ${score===null?'<strong class="ability-incomplete">评估未完成</strong>':`<strong>${score}<small> / 100</small></strong>`}
        <span>实答 ${answered} / ${totalQuestions} 题</span>
      </div>
      <div class="ability-conclusion">
        <h3 id="abilityStatus">${title}</h3>
        <dl>
          ${strength?`<div><dt>已体现</dt><dd>${cite(strength)}</dd></div>`:''}
          ${gap?`<div><dt>待复核</dt><dd>${cite(gap)}</dd></div>`:''}
          ${gapAxis||!simulated?`<div><dt>补练建议</dt><dd>${gapAxis?`重做第 ${gap.row.number} 题。${gapAxis.practice}`
            :enough?'换一个病例复练，说明哪些新线索需要重新判断。':'补做术前评估与术中处置题。'}</dd></div>`:''}
        </dl>
        <p class="ability-method">${evaluated?`已评得分点${simulated?'计入':'命中'} ${hitCount} / ${evaluated} 项。`:''}${simulated?`含模拟 ${simulated} 题，模拟通过按对应得分点满分计入。`:'关键词匹配供带教复核。'}</p>
      </div>
    </section>
    <div class="ability-overview">
      <section class="ability-radar" aria-labelledby="abilityRadarTitle">
        <header><h3 id="abilityRadarTitle">六维能力图</h3><span>每项满分 100</span></header>
        <div class="ability-radar-layout">
          <canvas class="ability-chart" width="840" height="536" aria-hidden="true"></canvas>
          <div class="ability-axes" aria-label="按能力查看得分点">
            ${axes.map(axis=>`<button type="button" data-ability-axis="${axis.id}" aria-pressed="false" aria-controls="abilityEvidence">
              <span>${axis.label}<small>${axis.assessed?`${simulated?'得分':'命中'} ${axis.hit} / ${axis.assessed} 项`:'无作答记录'}${axis.id==='review'?' · 1 题':''}</small></span>
              <strong>${axis.score===null?'未评估':`${axis.score} 分`}</strong>
            </button>`).join('')}
          </div>
        </div>
        <p class="ability-method">点击能力名称查看作答和得分点。${score===null?'各维度按已评得分点计算。':''}</p>
      </section>
      <aside class="ability-ranking" aria-labelledby="abilityRankingTitle">
        <header><h3 id="abilityRankingTitle">病例排行榜</h3><span>演示数据</span></header>
        <ol>
          ${demoRankings.map(([name,value],i)=>`<li><span class="rank-number">${i+1}</span><span>${name}</span><b>${value}<small> 分</small></b></li>`).join('')}
        </ol>
      </aside>
    </div>
    <details class="review-detail" id="abilityEvidence">
      <summary>逐题得分与待复核项</summary>
      <div class="ability-evidence"></div>
    </details>`;
  drawRadar(panel.querySelector('.ability-chart'),axes);

  const evidence=panel.querySelector('#abilityEvidence');
  const summary=evidence.querySelector('summary');
  const content=evidence.querySelector('.ability-evidence');
  const buttons=[...panel.querySelectorAll('[data-ability-axis]')];
  function renderEvidence(axis){
    summary.textContent=axis?`${axis.label} · 作答与得分点`:'逐题得分与待复核项';
    const byRow=new Map();
    for(const point of axis?.points||points){
      const group=byRow.get(point.row)||[];
      group.push(point);
      byRow.set(point.row,group);
    }
    content.innerHTML=`${axis?'<button type="button" class="btn ghost ability-all">查看全部题目</button>':''}
      ${[...byRow].map(([row,group])=>{
        const actual=hasAnswer(row);
        const matched=group.filter(point=>point.hit).length;
        const simulated=row.simulated&&!row.timedOut;
        const status=simulated?`模拟通过 · 得分 ${matched} / ${group.length} 项`:row.timedOut?'超时':actual?`命中 ${matched} / ${group.length} 项`:'无有效作答';
        const reference=row.reference||row.stage?.reference;
        return `<details><summary>第 ${row.number} 题 · ${escapeHTML(row.label)} · ${status}</summary>
          ${actual?`<p class="ability-reply">你的作答 · ${escapeHTML(row.reply)}</p>`:''}
          <ul>${group.map(point=>`<li class="${actual&&!point.hit?'pending':''}">${simulated?'模拟得分 · ':actual?(point.hit?'已匹配 · ':'待复核 · '):''}${escapeHTML(point.label)}</li>`).join('')}</ul>
          ${reference?`<details><summary>院方参考答案</summary><p class="clinical-copy">${escapeHTML(reference)}</p></details>`:''}</details>`;
      }).join('')}`;
    buttons.forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.abilityAxis===axis?.id)));
    content.querySelector('.ability-all')?.addEventListener('click',()=>{
      renderEvidence();
      summary.focus({preventScroll:true});
    });
  }
  for(const button of buttons){
    button.addEventListener('click',()=>{
      renderEvidence(axes.find(axis=>axis.id===button.dataset.abilityAxis));
      evidence.open=true;
      summary.focus({preventScroll:true});
      summary.scrollIntoView({block:'nearest'});
    });
  }
  renderEvidence();
  panel.hidden=false;
};
})();
