/* =====================================================================
 * 选择病例并按顺序加载：cases/<病例>/case.js → 音频 / 引擎 / 术前 / 界面脚本。
 *   ?case=<病例目录名> 指定病例；只发布了一个病例时直接进入；
 *   发布了多个病例且网址没有指定时，先显示病例选择。
 * 病例列表 cases/index.js 和病例文件由 server/publish_case.py 从案例信息填写表生成。
 * ===================================================================== */
(function(){
  const loader=document.currentScript;
  const scripts=(loader.dataset.scripts||'').split(',').map(s=>s.trim()).filter(Boolean);
  const list=window.CASE_INDEX||[];
  const params=new URLSearchParams(location.search);
  const wanted=params.get('case');
  const pick=list.find(c=>c.id===wanted) || (!wanted && list.length===1 ? list[0] : null);

  function message(html){
    document.getElementById('startOverlay')?.classList.remove('show');
    const box=document.createElement('div');
    box.className='overlay show case-picker';
    box.innerHTML=`<section class="card">${html}</section>`;
    document.body.appendChild(box);
    return box;
  }
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  if(!list.length){
    message('<h2>还没有发布病例</h2><p class="case-picker-tip">请到<a href="/admin/">病例管理</a>上传并发布病例表格。</p>');
    return;
  }
  if(!pick){
    const box=message(`<h2>选择病例</h2>
      ${wanted?`<p class="case-picker-tip">没有找到病例「${esc(wanted)}」，请从下面选择。</p>`:''}
      <div class="case-picker-list">${list.map(c=>
        `<a class="case-picker-item" href="?case=${encodeURIComponent(c.id)}"><b>${esc(c.surgery)}</b><small>${c.questions} 道考题</small></a>`).join('')}
      </div>
      <p class="case-picker-tip" style="margin:14px 0 0"><a href="/admin/">⚙ 病例管理</a></p>`);
    box.querySelector('a')?.focus();
    return;
  }

  // 多个病例时，顶栏提供返回病例选择的入口。
  if(list.length>1){
    const back=document.createElement('a');
    back.className='icon-btn case-switch'; back.href='./'; back.title='切换病例'; back.textContent='⇄';
    document.querySelector('.top-right')?.prepend(back);
  }
  const prefill=params.get('prefill')??document.querySelector('meta[name="healthgame-prefill"]')?.content;
  if(pick.id==='lmx-liver'&&(prefill==='1'||prefill==='default')){
    scripts.unshift('cases/lmx-liver/grading-examples.js?v=20261205_02');
  }
  // 先取场景图片的最新清单（文件夹里新放的图刷新即可随机到），取不到就用发布时记录的清单。
  // async=false：动态插入的脚本按插入顺序执行，游戏脚本运行时病例数据已就绪。
  const load=()=>{
    for(const src of [`cases/${encodeURIComponent(pick.id)}/case.js?v=${pick.version}`, ...scripts]){
      const s=document.createElement('script');
      s.src=src; s.async=false;
      document.body.appendChild(s);
    }
  };
  const timer=new Promise(r=>setTimeout(r,2500));
  Promise.race([fetch(`/api/scene-index?case=${encodeURIComponent(pick.id)}`,{cache:'no-store'})
      .then(r=>r.ok?r.json():null).then(idx=>{ if(idx) window.SCENE_INDEX=idx; }), timer])
    .catch(()=>{}).finally(load);
})();
