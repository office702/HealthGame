/* 同一病例的两期演示赛程，以及用于周榜、通过率和留言的模拟学员记录。 */
(function(){
const day=86400000;
const week=7*day;
// 上海时间周一 08:00 对应 UTC 周一 00:00。
const firstMonday=Date.UTC(2026,10,30);
const scenarios=[
  {id:'standard',title:'标准处置',crisisPenalty:0,events:[
    {prompt:'护士：门外家属想了解进展，谁方便去沟通？',delegate:'请同事先说明进展'},
    {prompt:'术者：恢复室在询问交接时间，现在需要回电吗？',delegate:'请巡回护士协调交接时间'},
    {prompt:'同组学员：我需要确认下一组的分工，可以现在聊吗？',delegate:'交给空闲同事对接'},
  ]},
  {id:'response',title:'危机响应加练',crisisPenalty:4,events:[
    {prompt:'护士：接手同事想提前核对交接清单，谁方便对接？',delegate:'请巡回护士核对交接清单'},
    {prompt:'术者：病区在询问后续去向，谁来回电？',delegate:'请空闲同事回复病区'},
    {prompt:'护士：家属留了一个备用联系电话，需要现在登记吗？',delegate:'请同事登记备用联系方式'},
  ]},
];
const learners=[
  {last:16,score:97,elapsed:110,incidents:{5:'wrong-answer',10:'observe10'}},
  {last:16,score:94,elapsed:124,incidents:{6:'wrong-answer',14:'wrong-answer'},pressure:{11:'compare'}},
  {last:16,score:92,elapsed:131,incidents:{7:'wrong-answer',12:'timeout'},pressure:{9:'wait9'}},
  {last:16,score:88,elapsed:142,incidents:{9:'wait9',15:'wrong-answer'}},
  {last:16,score:86,elapsed:156,incidents:{11:'compare',12:'wrong-answer'}},
  {last:16,score:83,elapsed:159,incidents:{13:'watch-alarm',14:'timeout'}},
  {last:16,score:82,elapsed:163,incidents:{5:'timeout',10:'wrong-answer',15:'timeout'}},
  {last:16,score:79,elapsed:172,incidents:{6:'timeout',9:'wrong-answer'}},
  {last:16,score:74,elapsed:178,incidents:{7:'timeout',11:'wrong-answer',13:'wrong-answer'}},
  {last:11,score:null,elapsed:130,incidents:{8:'records',9:'timeout',10:'timeout',11:'timeout'}},
  {last:14,score:null,elapsed:163,incidents:{8:'observe8',11:'timeout',13:'timeout'}},
  {last:8,score:null,elapsed:96,incidents:{8:'wrong-answer'}},
];
const comments={
  5:{'wrong-answer':'我只写了自己的核对项，漏掉了三方确认。',timeout:'我反复翻看核查记录，等想组织确认时已经超时。'},
  6:{'wrong-answer':'我认出了设备，漏写了怎样确认监护信号。',timeout:'我停在设备记录上太久，没赶上连接和核对。'},
  7:{'wrong-answer':'我急着写用药思路，漏掉了气道准备和团队分工。',timeout:'我一直在整理准备清单，倒计时走完才提交。'},
  8:{records:'我先翻了完整资料，第二次点开时倒计时就用完了。',observe8:'我一直等下一次监护读数，回过神时已经超时。','wrong-answer':'我没复核监护就提交，返工时已经来不及了。'},
  9:{wait9:'我一直等下一组数据，团队还在等我交代下一步。','wrong-answer':'我说了自己的判断，漏掉了团队怎样配合。',timeout:'我反复查看记录，最后没在限时内确认优先级。'},
  10:{observe10:'我观察了很久，忘了先调取本局模拟检验。','wrong-answer':'我只复述了检验值，漏掉趋势和交接。',timeout:'我把时间全花在看趋势上，来不及完成复评。'},
  11:{compare:'我先逐页翻前次记录，没留出复核当前变化的时间。','wrong-answer':'我沿用了前一个节点的判断，漏做了再次评估。',timeout:'监护第二次变化时，我没能在限时内同步团队。'},
  12:{'wrong-answer':'我写了备血准备，漏了核对和分工。',timeout:'我把时间用在调阅备血记录，最后忘了确认。'},
  13:{'watch-alarm':'我等报警再响一遍，才发现等待也会消耗储备。','wrong-answer':'我先给了结论，漏写复核当前信号和团队配合。',timeout:'新报警出现后，我一直犹豫到倒计时耗尽。'},
  14:{'wrong-answer':'我只看了当前结果，漏了前后趋势和复查。',timeout:'我临近超时才申请模拟复查，没来得及同步。'},
  15:{'wrong-answer':'我核对了回输流程，漏了最后要交接的事项。',timeout:'我先整理全部处置时间，最后核对没赶上。'},
};
const historyClue={
  prompt:'模拟病史线索：家属说患者近期在外院新增过一项用药，带来了纸质药单。',
  available:'家属已提供模拟药单，交接时可安排查阅并核对药名和末次用药时间。',
  checked:'已记录模拟药单，药名和末次用药时间已列入交接待核对项。',
  pending:'外院用药记录待补问，可请接手同事继续向家属核实。',
};

function period(selection='current',now=Date.now()){
  const current=Math.floor((now-firstMonday)/week);
  const offset=selection==='previous'?-1:selection==='next'?1:0;
  const index=current+offset;
  const startsAt=firstMonday+index*week;
  const locksAt=startsAt+week-10*60000;
  return {
    key:new Date(startsAt).toISOString().slice(0,10),
    scenario:scenarios[((index%scenarios.length)+scenarios.length)%scenarios.length],startsAt,locksAt,
    preview:offset===1,
    demoAt:offset===1?startsAt+day:offset===-1?locksAt+5*60000:null,
  };
}
function locked(value,now=Date.now()){ return (value.demoAt??now)>=value.locksAt; }
function cohort(value){
  return learners.map(({pressure,incidents,...record},index)=>({
    ...record, name:'模拟学员 '+String(index+1).padStart(2,'0'),
    incidents:value.scenario.id==='response'?{...incidents,...pressure}:incidents,
  }));
}

window.CaseChallengeScenarios={period,locked,cohort,comments,historyClue};
})();
