/* LMX「院方填写模板」：按临床阶段组织题目，监护读数保留原始时点和范围。 */
(function(){
  const bank=window.CLINICAL_QUESTIONS;
  const surgery='右半肝切除 + 肝内结石取出 + 胆肠吻合口切除重建术';
  const admission={at:'10:40 入室',bp:'138/76',hr:60,spo2:100};
  const surgeryStart={at:'手术开始至 13:41',bp:'105～127/57～77'};
  const firstLow={at:'14:30',bp:'70/52',hr:132,spo2:100};
  const secondLow={at:'18:00',bp:'72/52',hr:128,spo2:100};
  const rhythm={at:'19:50',hr:167};
  const course='11:25 手术开始：开腹见腹腔粘连严重；行胆总管切开取石、左右肝管取石并反复冲水取石。13:41 血气：pH 7.33、PaO₂ 26.1kPa(261)、PaCO₂ 51、K⁺4.8、Ca⁺⁺1.08、Glu 6.0、Lac 1.6、HCT 39、BE 1.0、THBc 14.4。此阶段循环尚平稳（ABP 105～127/57～77）。';
  const lowest='右半肝离断阶段，血压最低记录为 53/21 mmHg，MAP 31 mmHg，HR 95 次/分。';
  function question(number,record,tabs=[],extra={}){
    return {...bank[number],type:'written',number,time:100,options:[],record,tabs,...extra};
  }
  window.CASE_LC={
    id:'hx',system:'临床镜像',surgery,
    info:{
      case:{title:'病例',sections:[
        {h:'术前基本情况',rows:[['患者','男性，56 岁'],['身高 / 体重','175 cm / 58 kg，BMI 18.95'],['生命体征','BP 128/76 mmHg，HR 54 次/分，SpO₂ 100%，呼吸 20 次/分'],['神志','清楚，能配合'],['诊断','肝内胆管结石伴胆管炎、胆汁性肝硬化'],['拟行手术',surgery],['既往史','4 次胆道手术史；双肺肺气肿、慢性炎症'],['个人史','吸烟 40 年，每日 1～2 包，未戒烟'],['过敏史','未提供']]}
      ]},
      anes:{title:'麻醉',sections:[{h:'床旁气道评估',rows:[['张口度','待评估'],['头颈活动度','待评估'],['Mallampati（马氏）分级','待评估'],['牙齿与假牙','待评估']]}]},
      lab:{title:'检验',sections:[{h:'术前检查',rows:[
        ['心电图','窦性心动过缓，54～60 次/分','warn'],['肺部检查','双肺肺气肿、慢性炎症','warn'],
        ['肝功能','ALT 63、AST 61、GGT 611、ALP 324 升高','warn'],['肾功能','尿量与肌酐正常'],['凝血','术前大致正常，需复查'],['PCT / 血栓弹力图','术前未查']
      ]}]},
      drug:{title:'用药',sections:[{h:'术前用药记录',rows:[['长期用药','未提供'],['特殊用药','未提供']]}]}
    },
    stages:[
      {id:'entry',name:'入室与三方核查',clock:0,scene:'患者入室与三方核查',intro:'患者平卧于手术床，三方到场，已连接监护仪。',gesture:'entry',bpLabel:'NIBP',navHint:'case',
        questions:[question(5,admission,['anes','lab']),question(6,admission)]},
      {id:'induction',name:'麻醉诱导',clock:14*60,scene:'静脉诱导与气管插管',intro:'麻醉医生经静脉推注诱导药物，气管插管成功后接麻醉机机械通气，护士协助。',gesture:'induction',navHint:'drug',
        questions:[question(7,admission,['drug','anes'])]},
      {id:'surgery',name:'手术开始',clock:45*60,scene:'手术开始 · 麻醉维持',intro:'阅读开腹所见及术中血气记录。',history:course,record:surgeryStart,navHint:'lab',questions:[]},
      {id:'bloodloss',name:'第一次低血压',clock:200*60,scene:'右半肝离断阶段',intro:'监护显示血压进行性下降，台上台下共同评估出血量。',gesture:'decision',navHint:'case',
        questions:[
          question(8,firstLow,['case'],{event:'第一次低血压',context:bank[8].context.replace('、、','、')+'\n'+lowest}),
          question(9,firstLow),
          question(10,{at:'15:31',bp:'58/37～111/69',hr:'100～135',spo2:100},['lab','drug'])
        ]},
      {id:'shock',name:'第二次低血压',clock:440*60,scene:'肝创面弥漫渗血',intro:'肝创面弥漫渗血，未见明确大血管出血灶，循环难以维持。',gesture:'decision',navHint:'case',
        questions:[
          question(11,secondLow,['case','lab'],{event:'第二次低血压'}),
          question(12,secondLow,['case']),
          question(13,rhythm,['lab','drug'],{event:'心律失常'}),
          question(14,rhythm),
          question(15,{at:'18:00 起 · 病程范围',bp:'62/45～147/87',hr:'100～157'},['case','drug'])
        ]}
    ]
  };
})();
