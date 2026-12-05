/* 原考点 2–4 的投影讨论。参考答案由已发布的病例提供。 */
window.LMX_PLAN_PILOT = {
  title: '麻醉计划制定与确认',
  location: '麻醉科办公室 · 投影讨论',
  speaker: '带教老师',
  imageDir: 'assets/scenes/lmx-liver/1-术前/麻醉计划制定与确认',
  video: 'assets/scenes/lmx-liver/videos/office-discussion.mp4',
  closing: '三轮讨论结束。麻醉方案已制定，请核对病例参考要点，再确认并进入手术当日。',
  rounds: [
    {
      number: 2,
      question: '我们在投影上回顾一下刚才的访视。综合这位患者的情况，你会把他的 ASA 定为几级？哪些发现支持你的分级，这个判断对术前准备有什么影响？',
      points: [
        { label: 'ASA Ⅲ 级', field: 'ASA 分级' },
        { label: '结合系统性疾病及患者功能情况说明依据', matches: /严重系统性疾病|重度系统性疾病|肝硬化|胆管炎|肺气肿|窦缓|心动过缓|未丧失工作能力/ },
        { label: '分级对术前准备、备血、监测和术后去向的意义', matches: /术前准备|备血|血源|术中监测|ICU/i },
      ],
    },
    {
      number: 3,
      question: '分级讨论到这里。再看这台开腹肝胆手术，你会选什么麻醉方式？结合术式、气道和术后安排，说说理由。',
      points: [
        { label: '气管插管全身麻醉与静吸复合', matches: /(?=.*(?:全身麻醉|全麻))(?=.*插管)(?=.*静吸复合)/s },
        { label: '结合手术创伤、时间、出血风险及呼吸控制', matches: /手术创伤|创伤大|时间长|出血|控制呼吸|可靠气道/ },
        { label: '良好肌松与循环管理', matches: /肌松|可控血压|低中心静脉压|低CVP/i },
        { label: '可能带气管导管转入 ICU', matches: /带管|保留气管导管|ICU|重症监护/i },
      ],
    },
    {
      number: 4,
      question: '最后，在确认方案前，请把这台肝脏手术的麻醉管理重点列成五项，便于手术团队逐项核对。',
      points: [
        { label: '循环监测与管理', matches: /桡动脉|有创测压|有创血压|中心静脉压|CVP|MAP/i },
        { label: '出血与凝血管理', matches: /出血|凝血|备血|输血|血小板|血浆/ },
        { label: '体温监测和保温', matches: /体温|变温毯|加温输液|保温/ },
        { label: '呼吸管理与肺保护性通气', matches: /肺保护|潮气量|PEEP|通气|气道压/i },
        { label: '内环境、尿量及肾功能', matches: /内环境|血气|血糖|血钾|血钙|尿量|肾功能/ },
      ],
    },
  ],
};
