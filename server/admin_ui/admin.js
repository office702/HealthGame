/* 病例管理后台：登录 → 病例列表 → 病例详情（缺项当场填写写回表格、发布、试玩）。
 * 接口说明见 server/app.py。 */
(function(){
const $=s=>document.querySelector(s);
const app=$('#app');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LEVEL={error:'必须修改',warning:'提醒',info:'已自动处理'};
const PHASE_ORDER=['术前','术中','术后'];

async function api(method,path,body,opts={}){
  const headers={'X-Requested-With':'case-admin'};
  let payload;
  if(opts.file){ payload=opts.file; headers['Content-Type']='application/octet-stream'; headers['X-Filename']=encodeURIComponent(opts.file.name); }
  else if(body!==undefined){ payload=JSON.stringify(body); headers['Content-Type']='application/json'; }
  const res=await fetch(path,{method,headers,body:payload,credentials:'same-origin'});
  const data=await res.json().catch(()=>({error:`服务器返回 ${res.status}`}));
  if(res.status===401 && path!=='/api/login'){ boot(); throw new Error(data.error||'请先登录。'); }
  if(!res.ok) throw new Error(data.error||`请求失败（${res.status}）`);
  return data;
}
let toastT;
function toast(msg,bad=false){
  const t=$('#toast'); t.textContent=msg; t.classList.toggle('bad',bad); t.classList.add('show');
  clearTimeout(toastT); toastT=setTimeout(()=>t.classList.remove('show'),bad?6000:2600);
}
function busy(btn,on){ if(btn){ btn.disabled=on; btn.dataset.label??=btn.textContent; btn.textContent=on?'处理中…':btn.dataset.label; } }

/* ---------------- 登录 ---------------- */
async function boot(){
  let st;
  try{ st=await api('GET','/api/status'); }catch(e){ app.innerHTML=`<section class="card narrow"><h1>连不上服务器</h1><p>${esc(e.message)}</p></section>`; return; }
  // 免密模式（服务器默认）：不显示登录状态和退出按钮。
  $('#who').hidden=$('#logoutBtn').hidden=!st.user||!!st.open;
  $('#who').textContent=st.user?`已登录：${st.user}`:'';
  if(!st.setup){ app.replaceChildren($('#tplSetup').content.cloneNode(true)); return; }
  if(!st.user){ renderLogin(); return; }
  route();
}
function renderLogin(){
  app.replaceChildren($('#tplLogin').content.cloneNode(true));
  const form=$('#loginForm');
  form.password.focus();
  form.onsubmit=async e=>{
    e.preventDefault();
    const btn=form.querySelector('button'); busy(btn,true); $('#loginError').textContent='';
    try{
      await api('POST','/api/login',{username:form.username.value,password:form.password.value});
      form.password.value=''; boot();
    }catch(err){ $('#loginError').textContent=err.message; form.password.select(); }
    finally{ busy(btn,false); }
  };
}
$('#logoutBtn').onclick=async()=>{ await api('POST','/api/logout').catch(()=>{}); location.hash='#/'; boot(); };

/* ---------------- 路由 ---------------- */
function route(){
  const m=location.hash.match(/^#\/case\/([A-Za-z0-9_-]+)/);
  if(m) renderCase(m[1]); else renderList();
}
window.addEventListener('hashchange',()=>{ if(!$('#loginForm')) route(); });

function statusChip(c){
  if(c.problem) return '<span class="chip err">表格缺失</span>';
  if(!c.published) return '<span class="chip">未发布</span>';
  if(c.stale) return '<span class="chip warn">已发布 · 表格有新修改未发布</span>';
  return '<span class="chip ok">已发布</span>';
}

/* ---------------- 病例列表 ---------------- */
async function renderList(){
  app.innerHTML='<p class="muted">正在读取病例…</p>';
  let data;
  try{ data=await api('GET','/api/cases'); }catch(e){ app.innerHTML=`<p class="form-error">${esc(e.message)}</p>`; return; }
  app.innerHTML=`
    <div class="page-head"><div><h1>病例</h1><p class="muted">每个病例对应一张《案例信息填写表》。改好表格并发布后，学生刷新游戏即可看到。</p></div>
      <a class="btn" href="/api/template">下载空白填写表</a></div>
    <section class="card">
      ${data.cases.length?`<table><thead><tr><th>病例 ID</th><th>手术</th><th>状态</th><th>考题</th><th>表格检查</th><th>表格修改时间</th></tr></thead><tbody>
      ${data.cases.map(c=>`<tr class="link" data-id="${esc(c.id)}" tabindex="0">
        <td><a href="#/case/${encodeURIComponent(c.id)}">${esc(c.id)}</a></td><td>${esc(c.surgery||c.problem||'')}</td><td>${statusChip(c)}</td>
        <td class="num">${c.questions}</td>
        <td>${c.error?`<span class="chip err">必须修改 ${c.error}</span> `:''}${c.warning?`<span class="chip warn">提醒 ${c.warning}</span>`:''}${!c.error&&!c.warning&&!c.problem?'<span class="chip ok">无问题</span>':''}</td>
        <td class="small-muted">${esc(c.modified)}</td></tr>`).join('')}
      </tbody></table>`:'<p class="empty">还没有病例，用下面的表单上传第一张填写表。</p>'}
    </section>
    <section class="card">
      <h2>新建病例</h2>
      <form id="newForm" class="form" style="max-width:520px">
        <label>病例 ID（英文字母、数字、- 或 _，会出现在游戏网址里，例如 lap-chole）<input name="caseId" required pattern="[A-Za-z0-9_\\-]{1,40}"></label>
        <label>案例信息填写表（.xlsx）<input name="file" type="file" accept=".xlsx" required></label>
        <p class="form-error" id="newError" role="alert"></p>
        <div><button class="btn primary" type="submit">上传并检查</button></div>
      </form>
    </section>`;
  app.querySelectorAll('tr.link').forEach(tr=>{
    const go=()=>location.hash='#/case/'+encodeURIComponent(tr.dataset.id);
    tr.onclick=go; tr.onkeydown=e=>{ if(e.key==='Enter') go(); };
  });
  const form=$('#newForm');
  form.onsubmit=async e=>{
    e.preventDefault();
    const btn=form.querySelector('button'); busy(btn,true); $('#newError').textContent='';
    try{
      const id=form.caseId.value.trim();
      await api('POST','/api/cases/new?id='+encodeURIComponent(id),undefined,{file:form.file.files[0]});
      toast('已上传，下面是检查结果。'); location.hash='#/case/'+encodeURIComponent(id);
    }catch(err){ $('#newError').textContent=err.message; }
    finally{ busy(btn,false); }
  };
}

/* ---------------- 病例详情 ---------------- */
async function renderCase(id,keepScroll=false){
  const y=window.scrollY;
  if(!keepScroll) app.innerHTML='<p class="muted">正在检查表格…</p>';
  let d;
  try{ d=await api('GET','/api/cases/'+encodeURIComponent(id)); }
  catch(e){ app.innerHTML=`<a class="crumb" href="#/">← 病例列表</a><p class="form-error">${esc(e.message)}</p>`; return; }
  drawCase(d);
  if(keepScroll) window.scrollTo(0,y);
}

function issueCard(i,idx){
  const editable=!!i.cell;
  const canClear=i.code==='REVIEW_COMMENT';
  const hasSuggestion=i.suggestion!=='' && i.suggestion!==undefined;
  return `<div class="issue ${i.level}" data-idx="${idx}">
    <div class="issue-head"><span class="chip ${i.level==='error'?'err':i.level==='warning'?'warn':''}">${LEVEL[i.level]}</span>
      ${i.cell?`<span class="cell">${esc(i.cell)}</span>`:''}${i.field?`<span class="field">${esc(i.field)}</span>`:''}</div>
    <div class="issue-msg">${esc(i.message)}</div>
    ${editable?`<textarea aria-label="${esc(i.cell)} 的内容" rows="${Math.min(10,Math.max(2,String(i.current||'').split('\n').length+1))}">${esc(i.current||'')}</textarea>
    <div class="issue-actions">
      <button class="btn primary small" data-act="save">写入表格 ${esc(i.cell)}</button>
      ${hasSuggestion?'<button class="btn small" data-act="suggest">按建议改写</button>':''}
      ${canClear?'<button class="btn small" data-act="clear">清空这一格</button>':''}
    </div>`:''}
  </div>`;
}

function drawCase(d){
  const c=d.case, issues=c.issues;
  const nodes=Object.fromEntries(c.nodes.map(n=>[n.id,n]));
  const groups=['error','warning','info'].map(lv=>({lv,items:issues.map((x,i)=>[x,i]).filter(([x])=>x.level===lv)}));
  const rec=r=>r?Object.entries(r).filter(([k])=>k!=='at').map(([k,v])=>`${{bp:'BP',hr:'HR',spo2:'SpO₂'}[k]||k} ${v}`).join('，')+(r.at?`（${r.at}）`:''):'';
  app.innerHTML=`
    <a class="crumb" href="#/">← 病例列表</a>
    <div class="page-head">
      <div><h1>${esc(d.surgery||d.id)}</h1>
        <p class="muted">病例 ID：${esc(d.id)} · 表格：${esc(d.sheet)} · 修改于 ${esc(d.modified)}</p>
        <div>${statusChip(d)}</div></div>
      <div class="toolbar">
        <button class="btn primary" id="pubBtn" ${d.error?'disabled title="表格还有必须修改的问题"':''}>${d.published?'重新发布':'发布'}</button>
        ${d.published?`<a class="btn" href="/?case=${encodeURIComponent(d.id)}" target="_blank" rel="noopener">试玩</a><button class="btn danger" id="unpubBtn">下线</button>`:''}
        <a class="btn" href="/api/cases/${encodeURIComponent(d.id)}/download">下载表格</a>
        <label class="btn">上传新版本<input id="uploadInput" type="file" accept=".xlsx" hidden></label>
        <button class="btn ghost" id="reloadBtn" title="在 Excel 里改完表格后点这里重新检查">重新检查</button>
      </div>
    </div>
    <section class="card">
      <h2>检查结果</h2>
      <div class="stats">
        <div class="stat"><b>${c.nodes.length}</b><span>节点</span></div>
        <div class="stat"><b>${c.questions.length}</b><span>考题</span></div>
        <div class="stat ${d.error?'err':''}"><b>${d.error}</b><span>必须修改</span></div>
        <div class="stat ${d.warning?'warn':''}"><b>${d.warning}</b><span>提醒</span></div>
      </div>
      ${d.error?'<p class="muted" style="margin-top:12px">「必须修改」的问题全部解决后才能发布。</p>':''}
      ${groups.map(g=>g.items.length?`
        ${g.lv==='info'?'<details><summary class="group-title">':'<div class="group-title">'}${LEVEL[g.lv]}（${g.items.length}）${g.lv==='info'?'</summary>':'</div>'}
        ${g.items.map(([x,i])=>issueCard(x,i)).join('')}
        ${g.lv==='info'?'</details>':''}`:'').join('')}
      ${!issues.length?'<p class="empty" style="margin-top:12px">没有发现问题。</p>':''}
    </section>
    <section class="card">
      <h2>识别到的考题</h2>
      <table><thead><tr><th>题号</th><th>阶段 · 节点</th><th>考题</th><th>答案</th><th>监护读数</th></tr></thead><tbody>
      ${c.questions.map(q=>`<tr><td class="num">${q.number}</td><td>${esc(q.phase)} · ${esc(nodes[q.node]?.name||'')}</td>
        <td class="q-text">${esc(q.text)}</td><td class="num small-muted">${q.reference.length} 字</td><td class="small-muted">${esc(rec(q.record))}</td></tr>`).join('')}
      </tbody></table>
    </section>
    <section class="card">
      <h2>手术通知单与资料抽屉</h2>
      <p>${c.notice&&!c.notice.placeholder?(c.notice.items||[]).map(i=>`<b>${esc(i.label)}</b>：${esc(i.value)}`).join('<br>'):'<span class="muted">未填写</span>'}</p>
      <p class="small-muted">资料抽屉：${Object.keys(c.drawerSpec||{}).length?Object.entries(c.drawerSpec).map(([k,v])=>`${esc(k)} ${v.length} 项`).join('，'):'未填写'}</p>
    </section>
    <section class="card">
      <h2>历史版本</h2>
      ${d.history.length?`<p class="muted">每次写入或上传前自动保存，最近 30 个：</p>${d.history.map(h=>
        `<div><a href="/api/cases/${encodeURIComponent(d.id)}/history/${encodeURIComponent(h.name)}">${esc(h.name)}</a></div>`).join('')}`:'<p class="empty">还没有历史版本。</p>'}
      <details style="margin-top:12px"><summary>完整检查报告（文字版）</summary><pre class="report">${esc(d.report)}</pre></details>
    </section>`;

  app.querySelectorAll('.issue').forEach(card=>{
    const i=issues[+card.dataset.idx], ta=card.querySelector('textarea');
    card.querySelectorAll('button').forEach(btn=>btn.onclick=async()=>{
      if(btn.dataset.act==='suggest'){ ta.value=i.suggestion; ta.focus(); return; }
      if(btn.dataset.act==='clear'){ ta.value=''; }
      busy(btn,true);
      try{
        await api('POST',`/api/cases/${encodeURIComponent(d.id)}/cells`,{cells:{[i.cell]:ta.value}});
        toast(`已写入表格 ${i.cell}，并重新检查。`);
        renderCase(d.id,true);
      }catch(e){ toast(e.message,true); busy(btn,false); }
    });
  });
  $('#reloadBtn').onclick=()=>renderCase(d.id,true);
  $('#pubBtn').onclick=async e=>{
    busy(e.target,true);
    try{ await api('POST',`/api/cases/${encodeURIComponent(d.id)}/publish`); toast('已发布，学生刷新游戏页面即可看到。'); renderCase(d.id,true); }
    catch(err){ toast(err.message,true); busy(e.target,false); }
  };
  const un=$('#unpubBtn');
  if(un) un.onclick=async()=>{
    if(!confirm(`确定下线「${d.surgery||d.id}」？学生将无法再打开这个病例，表格本身保留，可以随时重新发布。`)) return;
    busy(un,true);
    try{ await api('POST',`/api/cases/${encodeURIComponent(d.id)}/unpublish`); toast('已下线。'); renderCase(d.id,true); }
    catch(err){ toast(err.message,true); busy(un,false); }
  };
  $('#uploadInput').onchange=async e=>{
    const f=e.target.files[0]; if(!f) return;
    try{ await api('POST',`/api/cases/${encodeURIComponent(d.id)}/upload`,undefined,{file:f}); toast('已上传新版本（旧版本已存入历史版本），下面是新的检查结果。'); renderCase(d.id); }
    catch(err){ toast(err.message,true); }
    e.target.value='';
  };
}

boot();
})();
