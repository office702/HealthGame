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
const hasAnswer=row=>!!row.reply?.trim()&&!row.simulated&&!row.timedOut;
const percent=(hit,total)=>Math.round(hit*100/total);

function summarize(rows,totalQuestions,completed,gradedMode=false){
  const questions=new Map();
  const simulatedQuestions=new Set();
  const points=rows.flatMap(row=>{
    const simulated=row.simulated&&!row.timedOut;
    const actual=!row.timedOut&&!row.simulated&&(gradedMode?row.source==='deepseek':hasAnswer(row))&&row.points.length>0;
    const assessed=actual||((simulated||gradedMode&&row.timedOut)&&row.points.length>0);
    if(simulated) simulatedQuestions.add(row.number);
    const question=questions.get(row.number)??{actual:true,assessed:true};
    questions.set(row.number,{actual:question.actual&&actual,assessed:question.assessed&&assessed});
    return row.points.map(([label,hit,evidence])=>({
      row,label,evidence,assessed,hit:actual&&hit||assessed&&simulated,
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
  const perfect=gradedMode&&completed&&answered===totalQuestions&&points.length>0&&hitCount===points.length;
  const actualPoints=evaluated.filter(point=>!point.row.simulated);
  const strength=actualPoints.find(point=>point.hit);
  const [gap]=actualPoints.filter(point=>!point.hit).sort((a,b)=>priority.indexOf(a.row.number)-priority.indexOf(b.row.number));
  return {axes,points,answered,simulated:simulatedQuestions.size,gradedMode,evaluated:evaluated.length,hitCount,score,perfect,strength,gap};
}

window.summarizeAbilityReview=summarize;
})();
