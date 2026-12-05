(function(){
  const params=new URLSearchParams(location.search);
  const demo=params.get('demo')==='1'||location.protocol==='file:';
  const enabled=window.CASE_DATA.id==='lmx-liver'&&!demo;
  const prefill=enabled?window.LMX_GRADING_EXAMPLES:null;
  const example=(question,round=1)=>prefill?.answers[question]?.[round-1]||'';

  async function grade(question, answer, {round, selection}={}){
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),60000);
    try{
      const response=await fetch('/api/grade',{
        method:'POST', signal:controller.signal,
        headers:{'Content-Type':'application/json','X-Requested-With':'healthgame'},
        body:JSON.stringify({case:window.CASE_DATA.id,question,answer,round,selection}),
      });
      const result=await response.json().catch(()=>null);
      if(!response.ok||result?.source!=='deepseek'||!result.points?.length){
        return {error:result?.error||'暂未收到有效的 AI 评分，作答已保留，请重新提交。'};
      }
      return result;
    }catch{
      return {error:'连接评分服务超时或中断，作答已保留，请重新提交。'};
    }finally{
      clearTimeout(timer);
    }
  }

  function summary(result){
    const hits=result.points.filter(point=>point.earned);
    const missed=result.points.filter(point=>!point.earned);
    return [`AI 核验 · 得分 ${hits.length} / ${result.points.length}`,
      hits.length&&`已得分：${hits.map(point=>point.label).join('、')}`,
      missed.length&&`未得分：${missed.map(point=>point.label).join('、')}`].filter(Boolean).join('\n');
  }

  function entries(result){
    return result.points.map(({label,earned,evidence})=>[label,earned,evidence]);
  }

  function showPhaseReview(phase, review, overall=false){
    const dialog=document.getElementById('phaseReview');
    const total=review.points.length;
    const timedOut=review.points.some(({row})=>row.timedOut);
    const perfect=total>0&&review.hitCount===total&&review.score===100&&!timedOut;
    dialog.dataset.phase=phase;
    dialog.dataset.perfect=String(perfect);
    const title=document.getElementById('phaseReviewTitle');
    const label=document.getElementById('phaseReviewLabel');
    label.textContent=overall?'总评分':phase+'阶段回顾';
    label.hidden=overall&&perfect;
    title.textContent=perfect?(overall?'记忆完美同步！':'完美同步！')
      :overall?'已完成总评':phase+'阶段完成';
    document.getElementById('phaseReviewMessage').textContent=perfect
      ?overall?'你完全复现了【高飞】医生的所有操作！':'你完美复刻了高飞医生该阶段的操作'
      :timedOut?'有考题超时，请查看复盘记录':'还有得分点待补齐';
    document.getElementById('phaseReviewPoints').textContent=`得分点 ${review.hitCount} / ${total}`;
    return new Promise(resolve=>{
      const timer=setTimeout(()=>dialog.close(),2600);
      dialog.addEventListener('close',()=>{
        clearTimeout(timer);
        resolve();
      },{once:true});
      // 术后和总评连续展示，先提交关闭状态，重新播放渐显。
      void dialog.offsetWidth;
      dialog.showModal();
      title.focus({preventScroll:true});
    });
  }

  window.AnswerGrading={enabled,prefill,example,grade,summary,entries,showPhaseReview};
})();
