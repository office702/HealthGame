/* 由 server/publish_case.py 从《案例信息填写表》生成，请勿手改；改表格后重新发布。 */
window.CASE_DATA = {
 "id": "lmx-liver",
 "system": "临床镜像",
 "surgery": "右半肝切除 + 肝内结石取出 + 胆肠吻合口切除重建术",
 "notice": [
  [
   "性别 / 年龄",
   "男 / 56 岁"
  ],
  [
   "身高 / 体重",
   "175 cm / 58 kg"
  ],
  [
   "体质指数",
   "18.95"
  ],
  [
   "拟行手术",
   "右半肝切除 + 肝内结石取出 + 胆肠吻合口切除重建术"
  ],
  [
   "术前诊断",
   "肝内胆管结石伴胆管炎、胆汁性肝硬化。"
  ],
  [
   "术前访视",
   "患者消瘦，神志清楚，能配合。既往有 4 次胆道手术史。吸烟 40 年，未戒烟。"
  ]
 ],
 "info": {
  "case": {
   "title": "病例",
   "sections": [
    {
     "h": "术前基本情况",
     "rows": [
      [
       "患者",
       "男性，56 岁"
      ],
      [
       "身高 / 体重",
       "175 cm / 58 kg，BMI 18.95"
      ],
      [
       "生命体征",
       "BP 128/76 mmHg，HR 54 次/分，SpO₂ 100%，呼吸 20 次/分"
      ],
      [
       "神志",
       "清楚，能配合"
      ],
      [
       "诊断",
       "肝内胆管结石伴胆管炎、胆汁性肝硬化"
      ],
      [
       "拟行手术",
       "右半肝切除 + 肝内结石取出 + 胆肠吻合口切除重建术"
      ],
      [
       "既往史",
       "4 次胆道手术史；双肺肺气肿、慢性炎症"
      ],
      [
       "个人史",
       "吸烟 40 年，每日 1～2 包，未戒烟"
      ],
      [
       "过敏史",
       "未提供"
      ]
     ]
    }
   ]
  },
  "anes": {
   "title": "麻醉",
   "sections": [
    {
     "h": "床旁气道评估",
     "rows": [
      [
       "张口度",
       "待评估"
      ],
      [
       "头颈活动度",
       "待评估"
      ],
      [
       "Mallampati（马氏）分级",
       "待评估"
      ],
      [
       "牙齿与假牙",
       "待评估"
      ]
     ]
    }
   ]
  },
  "lab": {
   "title": "检验",
   "sections": [
    {
     "h": "术前检查",
     "rows": [
      [
       "心电图",
       "窦性心动过缓，54～60 次/分",
       "warn"
      ],
      [
       "肺部检查",
       "双肺肺气肿、慢性炎症",
       "warn"
      ],
      [
       "肝功能",
       "ALT 63、AST 61、GGT 611、ALP 324 升高",
       "warn"
      ],
      [
       "肾功能",
       "尿量与肌酐正常"
      ],
      [
       "凝血",
       "术前大致正常，需复查"
      ],
      [
       "PCT / 血栓弹力图",
       "术前未查"
      ]
     ]
    }
   ]
  },
  "drug": {
   "title": "用药",
   "sections": [
    {
     "h": "术前用药记录",
     "rows": [
      [
       "长期用药",
       "未提供"
      ],
      [
       "特殊用药",
       "未提供"
      ]
     ]
    }
   ]
  }
 },
 "preop": {
  "stages": [
   {
    "id": "q1",
    "number": 1,
    "name": "麻醉前访视",
    "short": "麻醉前访视",
    "scene": "ward",
    "tab": "case",
    "location": "病房床旁",
    "question": "考题 1 · 麻醉前访视的重点是什么？",
    "text": "麻醉前访视的重点是什么？",
    "reference": "①基本情况：56岁男，58kg/175cm，BMI 18.95（消瘦、营养不良）；BP 128/76、HR 54（窦缓）、SpO₂ 100%、R 20；神志清、能配合。\n②心：窦缓54～60次/分，问有无头晕、黑矇、晕厥及活动耐量；胆道手术易发生胆心反射，备阿托品。\n③肺：吸烟40年（1～2包/日，未戒烟）＋双肺肺气肿、慢性炎症，问咳嗽咳痰与气促，术后肺部并发症风险高。\n④脑：意识与认知状态，有无肝性脑病表现（肝硬化患者）。\n⑤肝：肝内胆管结石伴胆管炎、胆汁性肝硬化——观察黄疸、腹水、肝掌蜘蛛痣；ALT 63、AST 61、GGT 611、ALP 324升高，提示胆道梗阻伴肝损害。\n⑥肾：尿量与肌酐（本例正常）。\n⑦凝血：阻塞性黄疸致维生素K吸收障碍，查PT/APTT；本例凝血大致正常，术前仍需复查。\n⑧其他：4次胆道手术史→腹腔粘连重、预计出血多；气道评估（张口度、Mallampati分级、颈椎活动、牙齿）；禁食禁饮时间、过敏史、既往麻醉史与长期用药。",
    "imageDirs": [
     "assets/scenes/lmx-liver/1-术前/1-病例浏览与床旁访视/q01-麻醉前访视",
     "assets/scenes/lmx-liver/1-术前/1-病例浏览与床旁访视"
    ]
   },
   {
    "id": "q2",
    "number": 2,
    "name": "ASA 分级",
    "short": "ASA 分级",
    "scene": "ward",
    "tab": "anes",
    "location": "病房床旁",
    "question": "考题 2 · 该患者的ASA分级及依据？",
    "text": "该患者的ASA分级及依据？",
    "reference": "ASA Ⅲ级。\n依据：存在重度系统性疾病但未丧失工作能力——肝内胆管结石伴胆管炎、胆汁性肝硬化、双肺肺气肿、窦缓（54～60次/分）。\n意义：需完善术前准备、备足血源、加强术中监测、预留ICU床位。",
    "fields": [
     {
      "id": "f2",
      "label": "ASA 分级",
      "options": [
       "Ⅰ 级",
       "Ⅱ 级",
       "Ⅲ 级",
       "Ⅳ 级"
      ],
      "expected": "Ⅲ 级"
     }
    ],
    "answerLabel": "分级依据",
    "imageDirs": [
     "assets/scenes/lmx-liver/1-术前/1-病例浏览与床旁访视/q02-ASA分级",
     "assets/scenes/lmx-liver/1-术前/1-病例浏览与床旁访视"
    ]
   },
   {
    "id": "q3",
    "number": 3,
    "name": "麻醉方式选择",
    "short": "麻醉方式选择",
    "scene": "preparation",
    "tab": "anes",
    "location": "麻醉科 · 术前讨论",
    "question": "考题 3 · 该患者的麻醉方式如何选择？",
    "text": "该患者的麻醉方式如何选择？",
    "reference": "气管插管全身麻醉（静吸复合）。\n理由：①开腹右半肝切除＋取石＋胆肠吻合，创伤大、时间长、出血多，需控制呼吸与可靠气道；②需良好肌松与可控血压／低中心静脉压；③术后可能带气管导管转ICU。",
    "imageDirs": [
     "assets/scenes/lmx-liver/1-术前/2-麻醉前准备/q03-麻醉方式选择",
     "assets/scenes/lmx-liver/1-术前/2-麻醉前准备"
    ]
   },
   {
    "id": "q4",
    "number": 4,
    "name": "麻醉管理要点",
    "short": "麻醉管理要点",
    "scene": "preparation",
    "tab": "anes",
    "location": "手术室 · 麻醉前准备",
    "question": "考题 4 · 肝脏手术的麻醉管理要点（列出5点）。",
    "text": "肝脏手术的麻醉管理要点（列出5点）。",
    "reference": "五个要点：\n①循环：桡动脉有创测压＋中心静脉压；断肝期控制性低中心静脉压（CVP<5cmH₂O）、限制液体入量，维持MAP≥65mmHg。\n②出血与凝血：备足红细胞、血浆、血小板；动态查Hb、凝血功能、血小板，及时成分输血并补钙。\n③体温：监测体温，变温毯＋加温输液，维持体温>36℃。\n④呼吸：肺保护性通气（小潮气量、适度PEEP），避免低氧血症与气道压过高。\n⑤内环境与尿量：定时血气、血糖、血钾血钙；尿量≥0.5ml/(kg·h)，保护肾功能。",
    "imageDirs": [
     "assets/scenes/lmx-liver/1-术前/2-麻醉前准备/q04-麻醉管理要点",
     "assets/scenes/lmx-liver/1-术前/2-麻醉前准备"
    ],
    "diagram": "assets/diagrams/body-circulation.svg"
   }
  ]
 },
 "stages": [
  {
   "id": "entry-n3",
   "name": "入室与三方核查",
   "clock": 0,
   "scene": "入室与三方核查",
   "intro": "手术室。患者入室，平卧于手术床，外科医生、麻醉医生、手术护士均已到场，正在进行三方核查，尚未连接监护仪。",
   "navHint": "anes",
   "imageDirs": [
    "assets/scenes/lmx-liver/2-术中/1-入室与三方核查"
   ],
   "questions": [
    {
     "text": "术前核对（三方核查）包括哪些内容？",
     "reference": "①患者身份：姓名、住院号、血型。\n②手术部位与术式：右半肝切除＋肝内结石取出＋胆肠吻合口切除重建，确认与知情同意一致。\n③知情同意：麻醉同意书、手术同意书已签署。\n④禁食禁饮时间符合要求。\n⑤过敏史、既往史、术前用药。\n⑥预防性抗菌药物已在切皮前30～60分钟使用。\n⑦配血是否到位、血源是否可及。\n⑧麻醉机、监护仪、吸引器、抢救药品、困难气道车是否备齐。\n⑨体位与受压点、眼睛与肢体保护。\n由外科、麻醉、护理三方共同核对并签字。",
     "context": "10:40 入室：BP 138/76mmHg，HR 60次/分（窦性），SpO₂ 100%；10:44 局麻下右颈内静脉穿刺置管（单腔）；10:46 局麻下桡动脉穿刺置管并持续测压；10:51 术前血气：pH 7.39、PaO₂ 230、PaCO₂ 45、K⁺3.7、Na⁺138、Ca⁺⁺1.11、Glu 4.6、Lac 1.2、HCT 41、BE 2.2、THBc 15.2。",
     "type": "written",
     "number": 5,
     "time": 100,
     "options": [],
     "record": {
      "at": "10:40 入室",
      "bp": "138/76",
      "hr": 60,
      "spo2": 100
     },
     "tabs": [
      "anes",
      "lab"
     ],
     "scene": "手术室。患者入室，平卧于手术床，外科医生、麻醉医生、手术护士均已到场，正在进行三方核查，尚未连接监护仪。",
     "imageDirs": [
      "assets/scenes/lmx-liver/2-术中/1-入室与三方核查/q05-三方核查"
     ],
     "monitor": false
    },
    {
     "text": "该患者的监护项目如何选择？",
     "reference": "①常规监测：心电图、SpO₂、无创血压、呼气末CO₂、体温、尿量。\n②本例增加：桡动脉有创动脉压（连续测压、指导输血与升压）、中心静脉压（指导容量管理与低CVP）、肌松监测（TOF）、麻醉深度（BIS）、定时血气分析。\n理由：大手术、出血风险高、需实施控制性低中心静脉压与大量输血。",
     "context": "",
     "type": "written",
     "number": 6,
     "time": 100,
     "options": [],
     "record": {
      "at": "10:40 入室",
      "bp": "138/76",
      "hr": 60,
      "spo2": 100
     },
     "tabs": [],
     "scene": "手术室。患者平卧于手术床，外科医生、麻醉医生、手术护士均已到场，监护仪已连接。",
     "imageDirs": [
      "assets/scenes/lmx-liver/2-术中/1-入室与三方核查/q06-连接监护"
     ]
    }
   ],
   "gesture": "entry",
   "anesthetized": false,
   "intubated": false
  },
  {
   "id": "induction-n4",
   "name": "麻醉诱导",
   "clock": 840,
   "scene": "麻醉诱导",
   "intro": "手术室。麻醉医生经静脉推注诱导药物，气管插管成功后接麻醉机机械通气，护士在旁协助。",
   "navHint": "drug",
   "imageDirs": [
    "assets/scenes/lmx-liver/2-术中/2-麻醉诱导"
   ],
   "questions": [
    {
     "text": "该患者麻醉诱导及维持用药如何选择？",
     "reference": "【诱导】原则：减量、缓慢、分次，避免诱导后低血压。\n①镇静：丙泊酚（按去脂体重减量）或依托咪酯（对循环影响小）；\n②镇痛：舒芬太尼（减量，缓慢推注）；\n③肌松：罗库溴铵（肝功能不全时作用时间延长，用TOF监测，备拮抗药）；\n④抗胆碱：戊乙奎醚或阿托品，减少分泌物并预防胆心反射；\n⑤充分去氮给氧后插管，确认呼气末CO₂波形与双侧呼吸音。\n\n【维持】静吸复合：丙泊酚＋瑞芬太尼＋七氟烷／地氟烷＋顺式阿曲库铵，根据血压、BIS、肌松监测调整；避免麻醉过深、低血压与低体温。",
     "context": "10:54 诱导：盐酸戊乙奎醚0.5mg → 艾司氯胺酮10mg → 丙泊酚50mg → 依托咪酯8mg → 舒芬太尼30μg → 罗库溴铵50mg，静脉快速诱导；10:57 气管插管成功；接麻醉机行机械通气。",
     "type": "written",
     "number": 7,
     "time": 100,
     "options": [],
     "record": {
      "at": "10:40 入室",
      "bp": "138/76",
      "hr": 60,
      "spo2": 100
     },
     "tabs": [
      "drug",
      "anes"
     ],
     "scene": "手术室。麻醉医生经静脉推注诱导药物，气管插管成功后接麻醉机机械通气，护士在旁协助。",
     "imageDirs": [
      "assets/scenes/lmx-liver/2-术中/2-麻醉诱导/q07-诱导用药"
     ]
    }
   ],
   "gesture": "induction",
   "anesthetized": false,
   "intubated": false
  },
  {
   "id": "surgery-n5",
   "name": "手术开始",
   "clock": 2700,
   "scene": "手术开始",
   "intro": "手术室：麻醉维持阶段。",
   "navHint": "lab",
   "imageDirs": [
    "assets/scenes/lmx-liver/2-术中/3-手术开始"
   ],
   "questions": [],
   "history": "11:25 手术开始：开腹见腹腔粘连严重；行胆总管切开取石、左右肝管取石并反复冲水取石。13:41 血气：pH 7.33、PaO₂ 26.1kPa(261)、PaCO₂ 51、K⁺4.8、Ca⁺⁺1.08、Glu 6.0、Lac 1.6、HCT 39、BE 1.0、THBc 14.4。此阶段循环尚平稳（ABP 105～127/57～77）。",
   "record": {
    "at": "13:41",
    "bp": "105～127/57～77"
   },
   "anesthetized": true,
   "intubated": true
  },
  {
   "id": "bloodloss-n6",
   "name": "第一次低血压",
   "clock": 12000,
   "scene": "第一次低血压",
   "intro": "手术进行中，右半肝离断阶段。监护显示血压进行性下降、心率增快（ABP 最低53/21mmHg、MAP 31mmHg，HR 95次/分）；与台上台下共同评估出血量约2300ml；SpO₂ 100%。",
   "navHint": "case",
   "imageDirs": [
    "assets/scenes/lmx-liver/2-术中/4-第一次低血压"
   ],
   "questions": [
    {
     "text": "该患者目前的诊断与处理？术中低血压的常见原因？",
     "reference": "本例诊断：失血性休克（低血容量性）——右半肝离断＋出血约2300ml，接近血容量的60%。\n处理：①呼叫帮助、通知外科，与台上台下共同核实出血量；②减浅麻醉，加快加温输液并输血（红细胞、血浆）；③去甲肾上腺素泵入维持MAP≥65mmHg；④复查血气、Hb、凝血、体温，纠正低钙。\n常见原因：①麻醉因素（麻醉过深、血管扩张、通气过度）；②手术因素（出血、牵拉致胆心反射、压迫大血管）；③患者因素（术前容量不足、心功能差）；④过敏反应；⑤气栓、急性心肌梗死等。",
     "context": "14:00 ABP 92/56mmHg、HR 79次/分；14:30 监护记录 ABP 70/52mmHg、HR 132次/分；术野为右半肝离断阶段；累计出血评估2300ml；SpO₂仍100%。\n右半肝离断阶段，血压最低记录为 53/21 mmHg，MAP 31 mmHg，HR 95 次/分。",
     "type": "written",
     "number": 8,
     "time": 100,
     "options": [],
     "record": {
      "at": "14:30",
      "bp": "70/52",
      "hr": 132,
      "spo2": 100
     },
     "tabs": [
      "case"
     ],
     "event": "第一次低血压",
     "scene": "手术进行中，右半肝离断阶段。监护显示血压进行性下降、心率增快（ABP 最低53/21mmHg、MAP 31mmHg，HR 95次/分）；与台上台下共同评估出血量约2300ml；SpO₂ 100%。",
     "series": [
      {
       "at": "14:00",
       "bp": "92/56",
       "hr": 79
      },
      {
       "at": "14:30",
       "bp": "70/52",
       "hr": 132,
       "spo2": 100
      }
     ],
     "imageDirs": [
      "assets/scenes/lmx-liver/2-术中/4-第一次低血压/q08-发现低血压"
     ]
    },
    {
     "text": "血管活性药物如何选择？各自优缺点？",
     "reference": "①麻黄碱：直接＋间接作用，升压温和、增快心率、作用时间短；适合诱导后轻度低血压。\n②去氧肾上腺素（纯α）：收缩血管升压，反射性减慢心率；适合心率偏快的低血压；可减少心输出量。\n③去甲肾上腺素：α为主＋β作用，升压可靠，是各类休克的首选升压药；缺点是大剂量减少肾与肠道灌注，需经中心静脉给药，外渗可致组织坏死。\n④多巴胺：中小剂量强心、大剂量升压；缺点是心律失常发生率高，已不作为首选。\n本例：失血性休克以容量复苏＋去甲为主",
     "context": "",
     "type": "written",
     "number": 9,
     "time": 100,
     "options": [],
     "record": {
      "at": "14:30",
      "bp": "70/52",
      "hr": 132,
      "spo2": 100
     },
     "tabs": [],
     "scene": "手术进行中，右半肝离断阶段。监护显示血压进行性下降、心率增快（ABP 最低53/21mmHg、MAP 31mmHg，HR 95次/分）；与台上台下共同评估出血量约2300ml；SpO₂ 100%。",
     "imageDirs": [
      "assets/scenes/lmx-liver/2-术中/4-第一次低血压/q09-血管活性药物"
     ]
    },
    {
     "text": "如何判读这份血气分析？",
     "reference": "15:31血气：pH 7.24↓、PaO₂ 266↑、PaCO₂ 50↑、K⁺5.3↑、Ca⁺⁺0.93↓、Lac 3.7↑、BE -6.3↓、HCT 38、THBc 14.1。\n判读顺序：①看pH→酸血症；②看PaCO₂→轻度升高（通气相关）；③看BE→-6.3，代谢性酸中毒；④看乳酸→3.7mmol/L，提示组织低灌注；⑤看钾钙→血钾偏高、低钙；⑥看氧合→PaO₂ 266mmHg过高",
     "context": "15:31 血气：pH 7.24、PaO₂ 266、PaCO₂ 50、K⁺5.3、Na⁺135、Ca⁺⁺0.93、Glu 7.7、Lac 3.7、HCT 38、BE -6.3、THBc 14.1；同时监护 SpO₂ 100%、ABP 波动于58/37～111/69、HR 100～135。已给葡萄糖酸钙1g ivgtt。",
     "type": "written",
     "number": 10,
     "time": 100,
     "options": [],
     "record": {
      "at": "15:31",
      "bp": "58/37～111/69",
      "hr": "100～135",
      "spo2": 100
     },
     "tabs": [
      "lab",
      "drug"
     ],
     "scene": "手术进行中，右半肝离断阶段。监护显示血压进行性下降、心率增快（ABP 最低53/21mmHg、MAP 31mmHg，HR 95次/分）；与台上台下共同评估出血量约2300ml；SpO₂ 100%。",
     "imageDirs": [
      "assets/scenes/lmx-liver/2-术中/4-第一次低血压/q10-血气分析"
     ]
    }
   ],
   "gesture": "decision",
   "anesthetized": true,
   "intubated": true
  },
  {
   "id": "shock-n7",
   "name": "第二次低血压",
   "clock": 26400,
   "scene": "第二次低血压",
   "intro": "手术进行中，手术约6小时，右半肝已切除、胆肠吻合过半。肝创面弥漫渗血，外科多种止血方法无效，但无明确大血管出血灶；血压持续低、心率快，反复出现室上速与室速，循环难以维持。",
   "navHint": "case",
   "imageDirs": [
    "assets/scenes/lmx-liver/2-术中/5-第二次低血压"
   ],
   "questions": [
    {
     "text": "该患者目前的诊断与处理？",
     "reference": "诊断：感染性休克（胆源性）合并DIC，叠加残余失血性休克（混合型）。\n依据：①肝内胆管结石伴反复胆管炎；②术中反复胆道冲洗取石，细菌与内毒素入血；③创面弥漫渗血、无大血管出血灶、外科止血无效→提示凝血功能障碍；④外周血管阻力下降，需大剂量去甲肾上腺素；⑤乳酸进行性升高（7.9→9.6mmol/L）；⑥凝血：PT 46s、APTT>170s、纤维蛋白原0.6g/L、血小板下降；⑦血培养为革兰阳性菌。\n处理：①立即经验性广谱抗菌药物，并留取血培养；②上调去甲肾上腺素，必要时加血管加压素、氢化可的松；③输血小板、冷沉淀／纤维蛋白原，纠正凝血；④补钙、保温、纠正酸中毒；⑤损伤控制手术：纱布填塞压迫、关腹，带管转ICU；⑥呼叫上级、启动多学科会诊。",
     "context": "18:00 手术已进行约6.5h：右半肝切除完成、胆肠吻合过半；术野见肝创面弥漫渗血、外科多种止血手段无效，但无明确大血管出血灶。ABP 72/52mmHg、HR 128次/分、SpO₂ 100%；累计出血5000ml；唯捷流示SVV 25～30、SVR明显下降；18:25 血气 pH 7.16、Lac 7.9、BE -13.4、Ca⁺⁺0.89、K⁺5.0、HCT 26、THBc 9.6。",
     "type": "written",
     "number": 11,
     "time": 100,
     "options": [],
     "record": {
      "at": "18:00",
      "bp": "72/52",
      "hr": 128,
      "spo2": 100
     },
     "tabs": [
      "case",
      "lab"
     ],
     "event": "第二次低血压",
     "scene": "手术进行中，手术约6小时，右半肝已切除、胆肠吻合过半。肝创面弥漫渗血，外科多种止血方法无效，但无明确大血管出血灶；血压持续低、心率快，反复出现室上速与室速，循环难以维持。",
     "imageDirs": [
      "assets/scenes/lmx-liver/2-术中/5-第二次低血压/q11-诊断与处理"
     ]
    },
    {
     "text": "输血的原则是什么？",
     "reference": "①Hb<70g/L输红细胞；70～100g/L结合症状与出血速度决定；急性大出血不等Hb结果。\n②大量输血按红细胞:血浆:血小板≈1:1:1。\n③凝血指标明显异常（PT/APTT超过正常1.5倍）输新鲜冰冻血浆。\n④血小板<50×10⁹/L且有出血倾向时输血小板。\n⑤纤维蛋白原<1.5g/L输冷沉淀。\n⑥输血前双人核对、血液加温、全程观察输血反应。",
     "context": "累计出血8600ml（约2.1倍血容量）；已输红细胞19U、血浆1300ml、晶体6000ml、佳乐施3000ml、万汶1000ml；尿量800ml。",
     "type": "written",
     "number": 12,
     "time": 100,
     "options": [],
     "record": {
      "at": "18:00",
      "bp": "72/52",
      "hr": 128,
      "spo2": 100
     },
     "tabs": [
      "case"
     ],
     "scene": "手术进行中，手术约6小时，右半肝已切除、胆肠吻合过半。肝创面弥漫渗血，外科多种止血方法无效，但无明确大血管出血灶；血压持续低、心率快，反复出现室上速与室速，循环难以维持。",
     "imageDirs": [
      "assets/scenes/lmx-liver/2-术中/5-第二次低血压/q12-输血原则"
     ]
    },
    {
     "text": "心律失常如何处理？",
     "reference": "①先判断血流动力学是否稳定；\n②不稳定（低血压、意识改变）→立即同步电复律或除颤；\n③稳定→药物治疗：室上速可用艾司洛尔或胺碘酮，室速用胺碘酮150mg缓慢静注（10分钟），随后1mg/min维持；\n④同时纠因：高钾／低钾、低镁、低钙、缺氧、酸中毒、低体温；\n⑤本例为室速，胺碘酮150mg后转窦性；血钾6.4mmol/L是重要诱因，必须同步处理。",
     "context": "20:17 血气：pH 7.11、PaO₂ 515、PaCO₂ 44、K⁺6.4、Na⁺135、Ca⁺⁺0.91、Glu 4.5、Lac 9.0、HCT 25、BE -15.5、THBc 9.3。19:50 HR 167次/分（室上速/室速）；20:00 艾司洛尔10mg；20:22 1%利多卡因10ml；20:24 5%碳酸氢钠静滴；20:27～20:45 2%利多卡因泵入；20:35 胺碘酮150mg缓慢静推后转窦性；20:48 血气 pH 7.33、K⁺6.5、Lac 9.6、HCT 18；21:07 胰岛素10U＋10%葡萄糖500ml。",
     "type": "written",
     "number": 13,
     "time": 100,
     "options": [],
     "record": {
      "at": "19:50",
      "hr": 167
     },
     "tabs": [
      "lab",
      "drug"
     ],
     "event": "心律失常",
     "scene": "手术进行中，手术约6小时，右半肝已切除、胆肠吻合过半。肝创面弥漫渗血，外科多种止血方法无效，但无明确大血管出血灶；血压持续低、心率快，反复出现室上速与室速，循环难以维持。",
     "imageDirs": [
      "assets/scenes/lmx-liver/2-术中/5-第二次低血压/q13-心律失常"
     ]
    },
    {
     "text": "高钾血症如何处理？",
     "reference": "①停用含钾液体与库存血；②10%葡萄糖酸钙10ml缓慢静推，稳定心肌膜电位（一线）；③胰岛素10U＋葡萄糖促进钾向细胞内转移；④合并严重酸中毒时用碳酸氢钠；⑤呋塞米或血液净化（血钾>6.0mmol/L或心电图异常、药物无效时）。本例血钾6.4～6.5mmol/L，按上述处理。",
     "context": "",
     "type": "written",
     "number": 14,
     "time": 100,
     "options": [],
     "record": {
      "at": "19:50",
      "hr": 167
     },
     "tabs": [],
     "scene": "手术进行中，手术约6小时，右半肝已切除、胆肠吻合过半。肝创面弥漫渗血，外科多种止血方法无效，但无明确大血管出血灶；血压持续低、心率快，反复出现室上速与室速，循环难以维持。",
     "imageDirs": [
      "assets/scenes/lmx-liver/2-术中/5-第二次低血压/q14-高钾血症"
     ]
    },
    {
     "text": "自体血回输的适应证与禁忌证？",
     "reference": "适应证：预计出血>1000ml的大手术（肝切除、大血管手术）、稀有血型、拒绝异体输血、急诊体腔出血。\n禁忌证：①血液被胆汁、胃肠液、粪便或感染伤口污染；②菌血症或脓毒症；③恶性肿瘤污染血液；④严重肝肾功能不全；⑤凝血功能障碍。",
     "context": "18:00起去甲肾上腺素0.18→1.0→2.0μg/(kg·min)仍需间断推注间羟胺；ABP 62/45～147/87、HR 100～157；累计出血8600ml、尿量800ml。23:40 行腹腔及肝创面纱条填塞压迫止血，关腹，带气管导管转入SICU。",
     "type": "written",
     "number": 15,
     "time": 100,
     "options": [],
     "record": {
      "at": "18:00",
      "bp": "62/45～147/87",
      "hr": "100～157"
     },
     "tabs": [
      "case",
      "drug"
     ],
     "scene": "手术进行中，手术约6小时，右半肝已切除、胆肠吻合过半。肝创面弥漫渗血，外科多种止血方法无效，但无明确大血管出血灶；血压持续低、心率快，反复出现室上速与室速，循环难以维持。",
     "imageDirs": [
      "assets/scenes/lmx-liver/2-术中/5-第二次低血压/q15-自体血回输"
     ]
    }
   ],
   "gesture": "decision",
   "anesthetized": true,
   "intubated": true
  }
 ],
 "review": {
  "number": 16,
  "text": "该患者的诊断与处理是否正确、合理？（复盘）",
  "reference": "【合理的部分】\n①早期按失血性休克处理（补液、输血、去甲肾上腺素）方向正确；\n②后期识别感染性休克合并DIC，采取损伤控制手术（纱布填塞、关腹、带管入ICU）正确；\n③有创动脉压、中心静脉压与血气动态复查到位；\n④术后抗感染、抗休克、二次手术取出纱条，患者转归良好。\n\n【不足与可改进】\n①诊断转换偏晚：创面弥漫渗血时未及时查凝血与TEG，凝血结果迟至21:48才回报；\n②凝血复苏不完整：纤维蛋白原仅0.6g/L，却未输血小板与冷沉淀；\n③全程未记录体温；\n④脓毒症状态下使用羟乙基淀粉（万汶），指南不推荐；\n⑤胆道感染、胆汁污染情况下行自体血回收并回输350ml，属禁忌；\n⑥多学科会诊启动偏晚；\n⑦术前未查PCT与血栓弹力图、未戒烟。\n\n【结论】救治总体成功，主要问题是\"诊断滞后\"与\"凝血复苏不完整\"。",
  "context": "21:48 实验室：PT 46s、APTT>170s、纤维蛋白原0.6g/L、AT-Ⅲ13.6%、D-二聚体9.01mg/L，Hb 35g/L（血气THBc 6.7、HCT 18%）。全程未输血小板、未用TEG\n23:40 带管入SICU。术后第1天（4.7）：Hb 86g/L、PLT 24×10⁹/L、PT 16.8s、纤维蛋白原4.55g/L、Cr 122μmol/L、K⁺4.2、Ca 1.88、cTnI 4.42ng/ml、NT-proBNP 377.4pg/ml；ICU诊断：失血性休克、脓毒症、脓毒性休克、DIC、多器官功能衰竭。4.7～4.11予抗感染、抗休克、大量输血、补充凝血因子、保肝、制酸、营养支持。4.11 全麻下腹腔镜取出止血纱条；4.12 转普通病房；5.27 一般情况好转，家属要求出院转地方医院继续治疗。",
  "imageDirs": [
   "assets/scenes/lmx-liver/3-术后/1-术后随访与复盘/q16-术后复盘",
   "assets/scenes/lmx-liver/3-术后/1-术后随访与复盘"
  ]
 },
 "totalQuestions": 16,
 "flow": [
  {
   "phase": "术前",
   "numbers": [
    1,
    2,
    3,
    4
   ]
  },
  {
   "phase": "术中",
   "numbers": [
    5,
    6,
    7,
    8,
    9,
    10,
    11,
    12,
    13,
    14,
    15
   ]
  },
  {
   "phase": "术后",
   "numbers": [
    16
   ]
  }
 ],
 "sceneIndex": {
  "assets/scenes/lmx-liver/1-术前/1-病例浏览与床旁访视": [
   "node-01-ward-round-alt.png",
   "node-01-ward-round-v3.png",
   "病房床旁.webp"
  ],
  "assets/scenes/lmx-liver/1-术前/1-病例浏览与床旁访视/q01-麻醉前访视": [
   "q01-preanesthetic-visit-alt.png"
  ],
  "assets/scenes/lmx-liver/1-术前/1-病例浏览与床旁访视/q02-ASA分级": [
   "q02-asa-assessment-alt.png"
  ],
  "assets/scenes/lmx-liver/1-术前/1-病例浏览与床旁访视/气道评估-张口": [
   "患者张口.webp"
  ],
  "assets/scenes/lmx-liver/1-术前/1-病例浏览与床旁访视/气道评估-闭口后仰": [
   "患者闭口后仰.webp"
  ],
  "assets/scenes/lmx-liver/1-术前/2-麻醉前准备": [
   "node-02-empty-or-alt.png",
   "node-02-empty-or-v3.png",
   "空手术室.webp"
  ],
  "assets/scenes/lmx-liver/1-术前/2-麻醉前准备/q03-麻醉方式选择": [
   "q03-anesthesia-discussion-alt.png",
   "临时占位_麻醉科办公室.webp"
  ],
  "assets/scenes/lmx-liver/1-术前/2-麻醉前准备/q04-麻醉管理要点": [
   "q04-anesthesia-setup-alt.png"
  ],
  "assets/scenes/lmx-liver/1-术前/麻醉计划制定与确认": [
   "办公室投影讨论.webp"
  ],
  "assets/scenes/lmx-liver/2-术中/1-入室与三方核查": [
   "entry.png",
   "node-03-entry-monitoring-alt.png",
   "node-03-entry-monitoring-v3.png"
  ],
  "assets/scenes/lmx-liver/2-术中/1-入室与三方核查/q05-三方核查": [
   "q05-timeout-wide-alt.png"
  ],
  "assets/scenes/lmx-liver/2-术中/1-入室与三方核查/q06-连接监护": [
   "q06-monitor-setup-alt.png",
   "q06-monitor-setup.png"
  ],
  "assets/scenes/lmx-liver/2-术中/1-入室与三方核查/监护已连接": [
   "连接监护-实体屏.webp"
  ],
  "assets/scenes/lmx-liver/2-术中/2-麻醉诱导": [
   "induction.png",
   "node-04-post-intubation-alt.png",
   "node-04-post-intubation-v3.png"
  ],
  "assets/scenes/lmx-liver/2-术中/2-麻醉诱导/q07-诱导用药": [
   "q07-induction-drugs-alt.png",
   "q07-intubation-pov-alt.png"
  ],
  "assets/scenes/lmx-liver/2-术中/2-麻醉诱导/可视喉镜与监护": [
   "可视喉镜与监护.webp"
  ],
  "assets/scenes/lmx-liver/2-术中/2-麻醉诱导/可视喉镜插管": [
   "可视喉镜插管.webp"
  ],
  "assets/scenes/lmx-liver/2-术中/2-麻醉诱导/导管固定与通气": [
   "插管完成.webp"
  ],
  "assets/scenes/lmx-liver/2-术中/2-麻醉诱导/导管固定与通气-体位修正": [
   "插管完成-体位修正.webp"
  ],
  "assets/scenes/lmx-liver/2-术中/3-手术开始": [
   "node-05-surgery-wide-alt.png",
   "node-05-surgery-wide-v3.png",
   "surgery.png"
  ],
  "assets/scenes/lmx-liver/2-术中/3-手术开始/切皮前核查": [
   "切皮前核查.webp"
  ],
  "assets/scenes/lmx-liver/2-术中/4-第一次低血压": [
   "bloodloss.png",
   "node-06-first-hypotension-alt.png",
   "node-06-first-hypotension-v3.png"
  ],
  "assets/scenes/lmx-liver/2-术中/4-第一次低血压/q08-发现低血压": [
   "q08-hypotension-alert-alt.png",
   "q08-hypotension-alert.png"
  ],
  "assets/scenes/lmx-liver/2-术中/4-第一次低血压/q09-血管活性药物": [
   "q09-vasopressor-alt.png",
   "q09-vasopressor.png"
  ],
  "assets/scenes/lmx-liver/2-术中/4-第一次低血压/q10-血气分析": [
   "q10-blood-gas-alt.png"
  ],
  "assets/scenes/lmx-liver/2-术中/4-第一次低血压/开腹出血现场": [
   "第一次低血压-纱布血迹.webp"
  ],
  "assets/scenes/lmx-liver/2-术中/4-第一次低血压/开腹术中": [
   "第一次低血压.webp"
  ],
  "assets/scenes/lmx-liver/2-术中/4-第一次低血压/开腹术野": [
   "第一次低血压-腹部切口.webp"
  ],
  "assets/scenes/lmx-liver/2-术中/4-第一次低血压/微量泵参考": [
   "微量泵.webp"
  ],
  "assets/scenes/lmx-liver/2-术中/5-第二次低血压": [
   "node-07-second-hypotension-alt.png",
   "node-07-second-hypotension-v3.png"
  ],
  "assets/scenes/lmx-liver/2-术中/5-第二次低血压/q11-诊断与处理": [
   "q11-oozing-field-alt.png"
  ],
  "assets/scenes/lmx-liver/2-术中/5-第二次低血压/q12-输血原则": [
   "q12-transfusion-alt.png"
  ],
  "assets/scenes/lmx-liver/2-术中/5-第二次低血压/q13-心律失常": [
   "q13-arrhythmia-alt.png",
   "q13-arrhythmia.png"
  ],
  "assets/scenes/lmx-liver/2-术中/5-第二次低血压/q13-心律失常/开腹术野": [
   "心律失常-腹部切口.webp"
  ],
  "assets/scenes/lmx-liver/2-术中/5-第二次低血压/q14-高钾血症": [
   "q14-hyperkalemia-alt.png"
  ],
  "assets/scenes/lmx-liver/2-术中/5-第二次低血压/q15-自体血回输": [
   "q15-cell-salvage-alt.png"
  ],
  "assets/scenes/lmx-liver/2-术中/5-第二次低血压/创面渗血": [
   "第二次低血压.webp"
  ],
  "assets/scenes/lmx-liver/2-术中/5-第二次低血压/持续渗血现场": [
   "第二次低血压-纱布血迹.webp"
  ],
  "assets/scenes/lmx-liver/2-术中/5-第二次低血压/自体血回收参考": [
   "自体血回收设备.webp"
  ],
  "assets/scenes/lmx-liver/3-术后/1-术后随访与复盘": [
   "node-08-postop-icu-alt.png",
   "node-08-postop-icu-v3.png",
   "术后ICU.webp"
  ],
  "assets/scenes/lmx-liver/3-术后/1-术后随访与复盘/q16-术后复盘": [
   "q16-icu-debrief-alt.png"
  ],
  "assets/scenes/lmx-liver/现实场景实拍图【病人脸部眼部已打码】": [
   "a29ec08c525cd56227ef79c42344a59a(1).jpg",
   "微信图片_20261125133524.jpg",
   "微信图片_20261125133539.jpg",
   "微信图片_20261125133543.jpg"
  ]
 },
 "source": {
  "file": "案例信息填写表_右半肝切除.xlsx",
  "sheet": "院方填写模板",
  "parsedAt": "2026-12-02T11:39:40"
 }
};
