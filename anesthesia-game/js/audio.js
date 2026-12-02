/* =====================================================================
 * 音效：除术前环境录音外均用 Web Audio 合成，局域网离线可用。
 *  - 心跳"嘀"声：音高随 SpO₂ 下降而降低（真实监护仪行为）
 *  - 报警音：提醒 / 预警 / 危险三档，参考 IEC 60601-1-8 节奏
 *  - 呼吸机送气声、环境底噪、UI 提示音、倒计时滴答
 *  - 术前交互音效；术前环境声使用 assets/audio 下的真实录音（录音时自动压低）
 * ===================================================================== */
(function(){
let ctx=null, master=null, ambient=null, muted=false;

function ensure(){
  if(ctx) return ctx;
  const AC=window.AudioContext||window.webkitAudioContext;
  if(!AC) return null;
  ctx=new AC();
  master=ctx.createGain(); master.gain.value=muted?0:0.6; master.connect(ctx.destination);
  return ctx;
}
function tone(freq,dur,{type='sine',vol=0.2,at=0,attack=0.008,release=0.06}={}){
  if(!ctx) return;
  const t=ctx.currentTime+at;
  const o=ctx.createOscillator(), g=ctx.createGain();
  o.type=type; o.frequency.value=freq;
  g.gain.setValueAtTime(0,t);
  g.gain.linearRampToValueAtTime(vol,t+attack);
  g.gain.setValueAtTime(vol,t+Math.max(attack,dur-release));
  g.gain.linearRampToValueAtTime(0,t+dur);
  o.connect(g); g.connect(master);
  o.start(t); o.stop(t+dur+0.02);
}
function noiseBuffer(sec){
  const b=ctx.createBuffer(1,ctx.sampleRate*sec,ctx.sampleRate), d=b.getChannelData(0);
  for(let i=0;i<d.length;i++) d[i]=Math.random()*2-1;
  return b;
}
let sharedNoise=null, bed=null, ambBus=null;
function noise(){ return sharedNoise||(sharedNoise=noiseBuffer(4)); }
/* 一次滤波噪声冲击：键盘、脚步、纸张等短促声 */
function hit(at,{freq=1000,q=1,vol=.05,dur=.05,type='bandpass',attack=.002}={}){
  if(!ctx) return;
  const t=ctx.currentTime+at;
  const s=ctx.createBufferSource(); s.buffer=noise();
  const f=ctx.createBiquadFilter(); f.type=type; f.frequency.value=freq; f.Q.value=q;
  const g=ctx.createGain();
  g.gain.setValueAtTime(0,t); g.gain.linearRampToValueAtTime(vol,t+attack); g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  s.connect(f); f.connect(g); g.connect(master);
  s.start(t,Math.random()*3); s.stop(t+dur+.03);
}
/* 滤波频率扫动的噪声：气流、门、走纸 */
function sweep(f0,f1,dur,{at=0,vol=.05,q=1,type='bandpass'}={}){
  if(!ctx) return;
  const t=ctx.currentTime+at;
  const s=ctx.createBufferSource(); s.buffer=noise();
  const f=ctx.createBiquadFilter(); f.type=type; f.Q.value=q;
  f.frequency.setValueAtTime(f0,t); f.frequency.exponentialRampToValueAtTime(f1,t+dur);
  const g=ctx.createGain();
  g.gain.setValueAtTime(0,t); g.gain.linearRampToValueAtTime(vol,t+dur*.35); g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  s.connect(f); f.connect(g); g.connect(master);
  s.start(t,Math.random()*2); s.stop(t+dur+.03);
}
/* 音高滑动的提示音 */
function glide(f0,f1,dur,{at=0,vol=.06,type='sine'}={}){
  if(!ctx) return;
  const t=ctx.currentTime+at, o=ctx.createOscillator(), g=ctx.createGain();
  o.type=type; o.frequency.setValueAtTime(f0,t); o.frequency.exponentialRampToValueAtTime(f1,t+dur);
  g.gain.setValueAtTime(0,t); g.gain.linearRampToValueAtTime(vol,t+.01); g.gain.linearRampToValueAtTime(0,t+dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t+dur+.02);
}

/* ---------- 术前环境声：assets/audio 下的真实录音循环 ----------
 * 术前所有节点都播放医院走廊环境音；每进入一个节点，从录音中随机位置重新开始（与上一段交叉淡化）。
 * 录音首尾有淡入淡出：循环时裁掉首尾并交叉淡化，避免每圈出现空档；音量按录音典型响度自动归一。 */
const AMBIENCE={
  hospital:{url:'assets/audio/医院走廊的环境音_爱给网_aigei_com.mp3'},
};
const PREOP_SOUND='hospital';
/* 环境声整体响度（dBFS，主音量之前）：嫌吵调小（如 -38），嫌小调大（如 -30） */
const AMBIENCE_DB=-34;
const TRIM=1.5, XFADE=3;
// 页面打开就开始下载，进入术前时通常已就绪
for(const a of Object.values(AMBIENCE)){
  a.data=fetch(encodeURI(a.url)).then(r=>{ if(!r.ok) throw new Error('HTTP '+r.status); return r.arrayBuffer(); })
    .catch(e=>{ console.warn('环境声加载失败',a.url,e); return null; });
}
function loadAmbience(key){
  const a=AMBIENCE[key];
  if(!a.buffer) a.buffer=a.data.then(ab=>ab&&ctx.decodeAudioData(ab)).then(buf=>{
    if(!buf) return null;
    // 取每秒响度的中位数，不让录音里个别很响的片段拉低整体音量
    const sr=buf.sampleRate, d=buf.getChannelData(0), blocks=[];
    for(let s=Math.floor(sr*TRIM);s+sr<=d.length-sr*TRIM;s+=sr){
      let sum=0; for(let i=s;i<s+sr;i+=4) sum+=d[i]*d[i];
      blocks.push(Math.sqrt(sum/(sr/4)));
    }
    blocks.sort((x,y)=>x-y);
    const typical=blocks[Math.floor(blocks.length/2)]||1e-3;
    a.gain=Math.pow(10,AMBIENCE_DB/20)/Math.max(typical,1e-5);
    return buf;
  }).catch(e=>{ console.warn('环境声解码失败',a.url,e); return null; });
  return a.buffer;
}
/* 交叉淡化循环：始终提前排好下一圈，后台标签页定时器变慢也不会断 */
function looper(buf,dest){
  const start=TRIM, end=buf.duration-TRIM, len=end-start, srcs=new Set();
  const seg=(t,offset,fadeIn)=>{
    const dur=end-offset, s=ctx.createBufferSource(), g=ctx.createGain();
    s.buffer=buf; s.connect(g); g.connect(dest);
    g.gain.setValueAtTime(0,t); g.gain.linearRampToValueAtTime(1,t+fadeIn);
    g.gain.setValueAtTime(1,t+dur-XFADE); g.gain.linearRampToValueAtTime(0,t+dur);
    s.start(t,offset,dur); srcs.add(s); s.onended=()=>srcs.delete(s);
    return t+dur-XFADE;
  };
  // 每次从录音中随机位置开始（留出一次交叉淡化的余量）
  let nextAt=seg(ctx.currentTime+.05,start+Math.random()*Math.max(0,len-XFADE*3),1.2);
  const fill=()=>{ while(nextAt<ctx.currentTime+len) nextAt=seg(Math.max(nextAt,ctx.currentTime+.05),start,XFADE); };
  fill();
  const timer=setInterval(fill,5000);
  return {stop(t){ clearInterval(timer); srcs.forEach(s=>{ try{ s.stop(t); }catch(e){} }); }};
}
function ensureBus(){ if(!ambBus){ ambBus=ctx.createGain(); ambBus.connect(master); } return ambBus; }

const Audio={
  unlock(){
    ensure();
    if(ctx && ctx.state==='suspended') ctx.resume();
    if(window.speechSynthesis){
      try{
        Audio._voiceCache = speechSynthesis.getVoices() || [];
        if(speechSynthesis.paused) speechSynthesis.resume();
      }catch(e){}
    }
  },
  get muted(){ return muted; },
  setMuted(m){ muted=m; if(master) master.gain.value=m?0:0.6; if(m) Audio.stopSpeech(); },

  /* 心跳嘀声：SpO₂ 100% ≈ 880 Hz，每降 1% 约降 2.5% 音高 */
  beat(spo2){
    if(!ctx||muted) return;
    const f=880*Math.pow(0.975,Math.max(0,100-spo2));
    tone(f,0.07,{type:'sine',vol:0.09});
  },

  /* 报警：按「类型」区分旋律，按「等级」决定重复次数、速度与音量
   *   循环（低血压 / 高血压）：下行三音  C6→A5→F5
   *   氧合（低氧）          ：上行急促音  高音区
   *   心律（心动过速 / 过缓）：不规则间隔的短促"嘀"
   *   通气（EtCO₂ / 气道压） ：低沉的锯齿双音
   *   麻醉深度（BIS）        ：柔和铃音
   * level 1 提醒 / 2 预警 / 3 危险 */
  alarm(level,kind){
    if(!ctx||muted) return;
    const reps=level>=3?3:level===2?2:1, gap=level>=3?.55:.8, vol=level>=3?0.09:level===2?0.075:0.06;
    const P={
      map:  {notes:[[1047,0],[880,.16],[698,.32]],dur:.14,type:'triangle'},
      spo2: {notes:[[1175,0],[1397,.1],[1568,.2],[1760,.3]],dur:.08,type:'square',v:.7},
      hr:   {notes:[[880,0],[880,.13],[880,.36],[880,.45]],dur:.06,type:'square',v:.8},
      co2:  {notes:[[330,0],[294,.22]],dur:.2,type:'sawtooth',v:.6},
      paw:  {notes:[[330,0],[294,.22]],dur:.2,type:'sawtooth',v:.6},
      bis:  {notes:[[784,0],[1175,.18]],dur:.35,type:'sine'},
    }[kind]||{notes:[[698,0],[698,.2],[698,.4]],dur:.16,type:'triangle'};
    for(let r=0;r<reps;r++){
      P.notes.forEach(([f,at])=>tone(f,P.dur,{type:P.type,vol:vol*(P.v||1),at:r*gap+at}));
    }
  },

  /* 呼吸机送气：带通滤波噪声 */
  breath(){
    if(!ctx||muted) return;
    const s=ctx.createBufferSource(); s.buffer=noiseBuffer(1.4);
    const f=ctx.createBiquadFilter(); f.type='bandpass'; f.frequency.value=520; f.Q.value=0.7;
    const g=ctx.createGain(), t=ctx.currentTime;
    g.gain.setValueAtTime(0,t); g.gain.linearRampToValueAtTime(0.05,t+0.35);
    g.gain.linearRampToValueAtTime(0.0,t+1.3);
    s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t+1.4);
  },

  /* 手术间环境底噪（空调 / 设备嗡声） */
  ambientOn(){
    if(!ctx||ambient) return;
    const s=ctx.createBufferSource(); s.buffer=noiseBuffer(4); s.loop=true;
    const f=ctx.createBiquadFilter(); f.type='lowpass'; f.frequency.value=260;
    const g=ctx.createGain(); g.gain.value=0.035;
    const hum=ctx.createOscillator(); hum.frequency.value=100; const hg=ctx.createGain(); hg.gain.value=0.006;
    s.connect(f); f.connect(g); g.connect(master); hum.connect(hg); hg.connect(master);
    s.start(); hum.start(); ambient={s,hum};
  },
  ambientOff(){ if(ambient){ try{ambient.s.stop();ambient.hum.stop();}catch(e){} ambient=null; } },

  /* 手术器械碰撞声：多个非谐波分音 + 快速衰减 */
  clink(){
    if(!ctx||muted) return;
    const base=2200+Math.random()*1800, at=Math.random()*.05;
    [1,1.53,2.37,3.1].forEach((r,i)=>tone(base*r,0.35-i*.06,{vol:0.018/(i+1),at,attack:0.002,release:0.3}));
    if(Math.random()<.4) [1,1.61,2.5].forEach((r,i)=>tone(base*0.8*r,0.25,{vol:0.012/(i+1),at:at+0.12,attack:0.002,release:0.22}));
  },
  /* 电刀 / 电凝的嗡嗡声 */
  cautery(sec=1.2){
    if(!ctx||muted) return;
    const o=ctx.createOscillator(), f=ctx.createBiquadFilter(), g=ctx.createGain(), t=ctx.currentTime;
    o.type='sawtooth'; o.frequency.value=180+Math.random()*40;
    f.type='bandpass'; f.frequency.value=1400; f.Q.value=2;
    g.gain.setValueAtTime(0,t); g.gain.linearRampToValueAtTime(0.025,t+0.05);
    g.gain.setValueAtTime(0.025,t+sec-0.1); g.gain.linearRampToValueAtTime(0,t+sec);
    o.connect(f); f.connect(g); g.connect(master); o.start(t); o.stop(t+sec+0.05);
  },
  /* 危急状态下的低频心跳"咚"声，制造紧张感 */
  thump(){
    if(!ctx||muted) return;
    const o=ctx.createOscillator(), g=ctx.createGain(), t=ctx.currentTime;
    o.frequency.setValueAtTime(70,t); o.frequency.exponentialRampToValueAtTime(38,t+0.18);
    g.gain.setValueAtTime(0.22,t); g.gain.exponentialRampToValueAtTime(0.001,t+0.25);
    o.connect(g); g.connect(master); o.start(t); o.stop(t+0.3);
  },

  /* 医护语音 & 考官播报：本地优先 + 防 Chrome 假死 + 防垃圾回收 */
  speechOn:true,
  _voiceCache:[],
  _speechTimer:null,
  _activeUtterance:null,
  _speaking:false,
  _listeners:[],

  _getBestVoice(who){
    if(!window.speechSynthesis) return null;
    let list = Audio._voiceCache;
    if(!list || !list.length){
      try{ list = speechSynthesis.getVoices() || []; Audio._voiceCache = list; }catch(e){ list = []; }
    }
    if(!list.length) return null;

    // 所有中文语音
    const zh = list.filter(v => /zh|Chinese/i.test((v.lang || '') + ' ' + (v.name || '')));
    if(!zh.length) return list[0];

    // 关键优化：优先选用本地离线语音（如 Microsoft Huihui 等），彻底避免 Chrome 选中 Google 云端语音导致因网络不通而静音
    const localZh = zh.filter(v => v.localService === true || /Huihui|Yaoyao|Kangkang|Desktop/i.test(v.name));
    const pool = localZh.length ? localZh : zh.filter(v => !/Google/i.test(v.name)).concat(zh);

    // 角色音色映射
    if(who === 'nurse'){
      const f = pool.find(v => /Huihui|Yaoyao|Female|女/i.test(v.name));
      if(f) return f;
    } else if(who === 'surgeon' || who === 'senior'){
      const m = pool.find(v => /Kangkang|Male|男/i.test(v.name));
      if(m) return m;
    }
    return pool[0] || zh[0];
  },

  onSpeechChange(fn){
    if(typeof fn === 'function') Audio._listeners.push(fn);
  },
  _emitSpeech(active, text){
    Audio._speaking = active;
    Audio._listeners.forEach(fn => { try{ fn(active, text); }catch(e){} });
  },

  say(text,who,onEnd){
    return Audio.speak(text,{who, onEnd, rate:{surgeon:1.15,senior:1.0}[who]||1.08, pitch:{surgeon:0.85,senior:0.8}[who]||1.1});
  },

  saySequence(lines){
    const play = index => {
      const line = lines[index];
      if(line) Audio.say(line.text,line.who,()=>play(index+1));
    };
    play(0);
  },

  readQuestion(text){
    if(!text) return false;
    const clean = text.replace(/[\r\n]+/g,'，').replace(/[·•]/g,' ').trim();
    return Audio.speak(clean,{who:'examiner', rate:1.05, pitch:1.0, isQuestion:true});
  },

  speak(text, {who='examiner', rate=1.05, pitch=1.0, volume=1.0, isQuestion=false, onEnd}={}){
    if(muted || !Audio.speechOn || !window.speechSynthesis) return false;
    clearTimeout(Audio._speechTimer);
    Audio._activeUtterance = null;
    try{ speechSynthesis.cancel(); }catch(e){}

    if(!text || !text.trim()){
      Audio._emitSpeech(false, '');
      return false;
    }

    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'zh-CN';
    const voice = Audio._getBestVoice(who);
    if(voice) u.voice = voice;
    u.rate = rate;
    u.pitch = pitch;
    u.volume = volume;

    u.onstart = () => {
      if(Audio._activeUtterance !== u) return;
      Audio._speaking = true;
      Audio._emitSpeech(true, text);
    };
    u.onend = () => {
      if(Audio._activeUtterance === u){
        Audio._activeUtterance = null;
        Audio._speaking = false;
        Audio._emitSpeech(false, text);
        onEnd?.();
      }
    };
    u.onerror = (e) => {
      console.warn('SpeechSynthesis error:', e);
      if(Audio._activeUtterance === u){
        Audio._activeUtterance = null;
        Audio._speaking = false;
        Audio._emitSpeech(false, text);
      }
    };

    Audio._activeUtterance = u;
    window._activeSpeechUtterance = u; // 阻止 V8 引擎过早 GC 垃圾回收正在播报的实例

    // Chrome 关键：cancel 与 speak 间必须留微小延时，并在 speak 前确保 resume()
    Audio._speechTimer = setTimeout(() => {
      try{
        if(speechSynthesis.paused) speechSynthesis.resume();
        speechSynthesis.speak(u);
      }catch(err){
        console.error('TTS speak failed:', err);
        Audio._emitSpeech(false, text);
      }
    }, 60);

    return true;
  },

  stopSpeech(){
    clearTimeout(Audio._speechTimer);
    Audio._activeUtterance = null;
    Audio._speaking = false;
    Audio._emitSpeech(false, '');
    if(window.speechSynthesis){
      try{ speechSynthesis.cancel(); }catch(e){}
    }
  },
  isSpeaking(){ return Audio._speaking; },

  /* ---------- 术前环境声（录音）：每个节点调用一次，旧的淡出、新的从随机位置淡入 ---------- */
  sceneAmbient(){
    if(!ensure()) return;
    Audio.sceneAmbientOff();
    const out=ctx.createGain(); out.gain.value=0; out.connect(ensureBus());
    const b=bed={out,loop:null,off:false};
    loadAmbience(PREOP_SOUND).then(buf=>{
      if(!buf||b.off) return;
      const now=ctx.currentTime;
      out.gain.setValueAtTime(0,now); out.gain.linearRampToValueAtTime(AMBIENCE[PREOP_SOUND].gain,now+1.2);
      b.loop=looper(buf,out);
    });
  },
  sceneAmbientOff(){
    Audio.duck(false);
    if(!bed) return;
    const b=bed, t=ctx.currentTime; bed=null; b.off=true;
    b.out.gain.cancelScheduledValues(t); b.out.gain.setValueAtTime(b.out.gain.value,t); b.out.gain.linearRampToValueAtTime(0,t+.8);
    if(b.loop) b.loop.stop(t+.9);
  },

  /* ---------- 术前交互音效 ---------- */
  /* 勾选核查项：笔尖打勾；取消勾选：低一点的轻音 */
  mark(on){
    if(!ctx) return;
    if(on){ hit(0,{freq:3800,q:1,vol:.035,dur:.035}); hit(.05,{freq:3200,q:1,vol:.03,dur:.05}); tone(1568,.06,{vol:.035,at:.03}); }
    else tone(740,.06,{vol:.03});
  },
  /* 下拉选择 */
  select(){ if(!ctx) return; tone(1100,.04,{type:'triangle',vol:.045}); tone(1650,.05,{type:'triangle',vol:.04,at:.045}); },
  /* 提交记录：盖章"咚" + 上行确认铃 */
  stamp(){
    if(!ctx) return;
    hit(0,{freq:170,q:.8,vol:.22,dur:.2,type:'lowpass'}); hit(0,{freq:2400,q:.8,vol:.04,dur:.06});
    tone(784,.22,{vol:.06,at:.14}); tone(1175,.3,{vol:.06,at:.26}); tone(1568,.45,{vol:.045,at:.38,release:.35});
  },
  /* 提交时有待完成事项：柔和的下行提示，不像报警那么刺耳 */
  notice(){ if(!ctx) return; tone(523,.12,{type:'triangle',vol:.08}); tone(392,.22,{type:'triangle',vol:.08,at:.13}); },
  /* 呼叫协助：寻呼机双音 ×3，随后对方回应的提示音 */
  pager(){
    if(!ctx) return;
    for(let i=0;i<3;i++){ tone(1568,.07,{type:'square',vol:.028,at:i*.2}); tone(1319,.07,{type:'square',vol:.028,at:i*.2+.1}); }
    tone(880,.12,{vol:.06,at:1.0}); tone(1320,.22,{vol:.06,at:1.11});
  },
  /* 报告回传：打印机走纸 */
  printer(at=0){
    if(!ctx) return;
    sweep(300,900,1.1,{at,vol:.03,q:.8});
    for(let i=0;i<14;i++) hit(at+.1+i*.065,{freq:1500,q:3,vol:.014,dur:.03});
    sweep(2500,5000,.35,{at:at+1.1,vol:.025,type:'highpass'});
  },
  /* 录音开始 / 结束 */
  recStart(){ if(!ctx) return; glide(660,990,.14,{vol:.07}); Audio.duck(true); },
  recStop(){ if(!ctx) return; glide(990,620,.16,{vol:.06}); Audio.duck(false); },
  /* 录音时把环境声压到 20%，避免背景声录进回答里 */
  duck(on){ if(ambBus) ambBus.gain.setTargetAtTime(on?.2:1,ctx.currentTime,.12); },
  /* 节点过场：气流"嗖" */
  whoosh(){ if(!ctx) return; sweep(380,2200,.32,{vol:.05,q:1.1}); sweep(2200,500,.4,{at:.3,vol:.035,q:1.1}); },
  /* 翻开手术通知单：纸张沙沙声 */
  paper(){
    if(!ctx) return;
    [0,.06,.14,.2,.3].forEach((at,i)=>hit(at,{freq:2600+Math.random()*2200,q:.7,vol:.035-i*.004,dur:.1+Math.random()*.1,attack:.02,type:'highpass'}));
    sweep(1800,4200,.45,{at:.05,vol:.02,type:'highpass'});
  },
  /* 进入手术室：自动感应门气动开启 */
  door(){
    if(!ctx) return;
    sweep(3000,5000,.35,{vol:.03,type:'highpass'});
    sweep(160,420,1.3,{at:.15,vol:.08,q:.7,type:'lowpass'});
    hit(1.4,{freq:130,q:.9,vol:.1,dur:.2,type:'lowpass'});
  },

  ok(){ if(!ctx) return; tone(660,0.12,{vol:0.12}); tone(990,0.18,{vol:0.12,at:.12}); },
  bad(){ if(!ctx) return; tone(220,0.22,{type:'sawtooth',vol:0.08}); tone(180,0.3,{type:'sawtooth',vol:0.08,at:.18}); },
  click(){ if(!ctx) return; tone(1400,0.03,{type:'square',vol:0.03}); },
  tick(){ if(!ctx) return; tone(1200,0.04,{type:'square',vol:0.04}); },
  step(){ if(!ctx) return; tone(760,0.06,{vol:0.07}); },
  arrest(){ if(!ctx) return; tone(880,2.4,{type:'sine',vol:0.12,release:0.3}); },
};
if(typeof window !== 'undefined' && window.speechSynthesis){
  const initVoices = () => {
    try{ Audio._voiceCache = speechSynthesis.getVoices() || []; }catch(e){}
  };
  initVoices();
  window.speechSynthesis.onvoiceschanged = initVoices;
}
window.SimAudio=Audio;
})();
