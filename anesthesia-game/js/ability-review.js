/* 根据已提交的得分点证据生成 LMX 复盘结论。 */
window.renderAbilityReview = function (panel, rows, totalQuestions, escapeHTML) {
  const domains=[
    {last:4,label:'术前评估与计划',practice:'先列出病例依据，再说明它如何影响麻醉计划。'},
    {last:7,label:'核查与麻醉诱导',practice:'按准备顺序逐项核对，并说明选择依据。'},
    {last:15,label:'术中识别与处置',practice:'按「判断与依据 → 优先操作 → 复查什么」完成一次处置。'},
    {last:16,label:'反思与改进',practice:'各写一项合理处置和一个疏漏，再说明下次如何避免。'},
  ];
  const domainFor=number=>domains.find(domain=>number<=domain.last);
  const actual=row=>!!row.reply?.trim()&&!row.simulated&&!row.timedOut;
  const evidence=rows.filter(actual);
  const answered=new Set(evidence.map(row=>row.number)).size;
  const scope=new Set(evidence.map(row=>domainFor(row.number))).size;
  const enough=answered>=4&&scope>=2;
  const points=evidence.flatMap(row=>row.points.map(([label,hit])=>({label,hit,number:row.number})));
  const matched=points.filter(point=>point.hit);
  const priorityOrder=[8,11,13,14,7,5,6,9,10,12,15,1,2,3,4,16];
  const [gap]=points.filter(point=>!point.hit).sort((a,b)=>priorityOrder.indexOf(a.number)-priorityOrder.indexOf(b.number));
  const strength=matched[0];
  const practice=gap ? domainFor(gap.number).practice
    : enough ? '用另一个病例复练，说明病情变化后需要重新判断的线索。'
    : '补做术前评估与术中处置题，形成可比较的作答记录。';
  const cite=point=>`第 ${point.number} 题 · ${escapeHTML(point.label)}`;
  const title=enough
    ? (gap ? `优先练习${domainFor(gap.number).label}` : '本次作答覆盖了已评估的要点')
    : '作答样本不足';
  panel.innerHTML=`<section class="ability-summary" aria-labelledby="abilityStatus">
    <div class="ability-status"><h3 id="abilityStatus">${title}</h3>
      <span>实答 ${answered} / ${totalQuestions} 题</span></div>
    ${!enough ? '<p>当前记录只支持个别观察。至少实答 4 题并覆盖 2 项能力后，可生成整体结论。</p>' : ''}
    <dl>
      <div><dt>已体现</dt><dd>${strength ? cite(strength) : '暂未匹配到可作为优势的得分点。'}</dd></div>
      <div><dt>待复核</dt><dd>${gap ? cite(gap) : '本次已提交作答中暂无待复核项。'}</dd></div>
      <div><dt>下一次练什么</dt><dd>${gap ? `重做第 ${gap.number} 题。 ` : ''}${practice}</dd></div>
    </dl>
    <p class="ability-method">按本地得分点核对作答，关键词匹配供带教复核。</p>
  </section>
  <details class="review-detail"><summary>逐题得分与待复核项</summary>
    ${points.length ? `<p>实答命中 ${matched.length} / ${points.length} 项。本病例共 ${rows.reduce((total,row)=>total+row.points.length,0)} 个得分点。</p>` : ''}
    ${rows.map(row=>{
      const label=row.simulated?'模拟通过':row.timedOut?'超时':actual(row)?`${row.points.filter(([,hit])=>hit).length} / ${row.points.length} 项`:'无有效作答';
      return `<details><summary>第 ${row.number} 题 · ${escapeHTML(row.label)} · ${label}</summary>
        <ul>${row.points.map(([point,hit])=>`<li class="${actual(row)&&!hit?'pending':''}">${actual(row) ? (hit?'已匹配 · ':'待复核 · ') : ''}${escapeHTML(point)}</li>`).join('')}</ul></details>`;
    }).join('')}
  </details>`;
  panel.hidden=false;
};
