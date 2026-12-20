// Bảng danh sách nộp bài, bảng xếp hạng và xem chi tiết mã nguồn (dùng chung cho giáo viên và học sinh)
let cmLoad;
const loadCM = () => cmLoad ||= new Promise(ok => {
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = '/cm/cm.css?v=1'; document.head.append(css);
  const e = document.createElement('script'); e.src = '/cm/cm.js?v=1'; e.onload = () => ok(!!window.CodeMirror); e.onerror = () => ok(false); document.head.append(e);
});
const SUB_V = { AC: ['Đúng', 'ac'], WA: ['Sai kết quả', 'wa'], RE: ['Lỗi chạy', 're'], TLE: ['Quá thời gian', 'tle'], MLE: ['Quá bộ nhớ', 'mle'], CE: ['Lỗi biên dịch', 'ce'], ERR: ['Lỗi chấm', 'err'], PENDING: ['Đang chấm', 'pend'] };
const SUB_LANG = { cpp: 'C++', python: 'Python' };
const subWhen = t => { if (!t) return ''; const d = new Date(t), p = n => String(n).padStart(2, '0'); return `${p(d.getHours())}:${p(d.getMinutes())} ${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`; };
const subEsc = x => String(x ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const subInit = n => subEsc((String(n).trim().split(/\s+/).pop() || '?')[0].toUpperCase());

// Bảng nộp bài: lọc theo kết quả, sắp theo thời gian, tìm theo tên; onOpen(row) khi bấm "Xem chi tiết"
function subList(box, rows, { canOpen = () => true, onOpen, showClass = true } = {}) {
  let filter = '', asc = false, q = '';
  const tabs = [['', 'Tất cả'], ['AC', 'AC'], ['WA', 'WA'], ['RE', 'RE'], ['TLE', 'TLE'], ['MLE', 'MLE'], ['CE', 'CE'], ['ERR', 'Lỗi chấm']];
  const draw = () => {
    const list = rows.filter(r => (!filter || r.v === filter) && (!q || (r.name + ' ' + r.title + ' ' + r.cls).toLowerCase().includes(q))).sort((a, b) => asc ? a.at - b.at : b.at - a.at);
    box.innerHTML = `<div class="sub"><div class="subtabs">${tabs.map(([k, l]) => `<button class="${filter === k ? 'on' : ''}" data-f="${k}">${l}${k ? ` <small>${rows.filter(r => r.v === k).length}</small>` : ` <small>${rows.length}</small>`}</button>`).join('')}<input class="subq" placeholder="Tìm học sinh, bài…" value="${subEsc(q)}"></div>
      <div class="subwrap"><table class="subt"><tr><th>Người nộp</th><th class="srt" data-s>Thời gian ${asc ? '▲' : '▼'}</th><th>Bài tập</th><th>Ngôn ngữ</th><th>Kết quả</th><th>Runtime</th><th>Bộ nhớ</th><th>Điểm</th><th></th></tr>
      ${list.map((r, i) => { const v = SUB_V[r.v] || SUB_V.ERR; return `<tr class="sv-${v[1]}"><td><span class="av">${subInit(r.name)}</span> ${subEsc(r.name)}${showClass ? ` <small class="muted">${subEsc(r.cls)}</small>` : ''}</td><td>${subWhen(r.at)}</td><td class="sptl">${subEsc(r.title)}</td><td><span class="lg">${SUB_LANG[r.lang] || ''}</span></td><td><span class="bd bd-${v[1]}">${v[0]}</span></td><td>${r.ms} <small>ms</small></td><td>${r.mb} <small>MB</small></td><td><b class="${r.score >= r.max ? 'full' : ''}">${r.score}</b>/${r.max}</td><td>${canOpen(r) ? `<button class="vbtn" data-i="${i}">👁 Xem chi tiết</button>` : ''}</td></tr>`; }).join('') || '<tr><td colspan="9" class="muted" style="text-align:center;padding:20px">Chưa có bài nộp.</td></tr>'}</table></div></div>`;
    box.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { filter = b.dataset.f; draw(); });
    box.querySelector('[data-s]').onclick = () => { asc = !asc; draw(); };
    const inp = box.querySelector('.subq'); inp.oninput = () => { q = inp.value.trim().toLowerCase(); const p = inp.selectionStart; draw(); const n = box.querySelector('.subq'); n.focus(); n.setSelectionRange(p, p); };
    box.querySelectorAll('[data-i]').forEach(b => b.onclick = () => onOpen(list[+b.dataset.i]));
  };
  draw();
}

// Bảng xếp hạng: rows = [{ id, name, cls, done, total, score, ok, bad, at, pending }]
function rankList(box, rows, max, mineId) {
  const list = rows.filter(r => !r.pending && r.score != null).sort((a, b) => b.score - a.score || (a.at || 0) - (b.at || 0));
  let rank = 0, last = null;
  box.innerHTML = `<div class="sub"><div class="subwrap"><table class="subt"><tr><th>Hạng</th><th>Người nộp</th><th>Số bài đã làm</th><th>Điểm</th><th>Test đúng</th><th>Test sai</th><th>Thời gian chấm</th></tr>
    ${list.map((r, i) => { if (r.score !== last) { rank = i + 1; last = r.score; } return `<tr class="${r.id === mineId ? 'me' : ''}"><td><b class="rk rk${rank <= 3 ? rank : ''}">${rank}</b></td><td><span class="av">${subInit(r.name)}</span> ${subEsc(r.name)} <small class="muted">${subEsc(r.cls)}</small></td><td>${r.done}/${r.total}</td><td><b class="${max && r.score >= max ? 'full' : ''}">${r.score}</b>${max ? '/' + max : ''}</td><td class="okc">${r.ok}</td><td class="badc">${r.bad}</td><td>${subWhen(r.at)}</td></tr>`; }).join('') || '<tr><td colspan="7" class="muted" style="text-align:center;padding:20px">Chưa có kết quả.</td></tr>'}</table></div></div>`;
}

// Cửa sổ chi tiết: thông tin bài nộp, từng test và mã nguồn
async function subDetail(d) {
  document.getElementById('subModal')?.remove();
  const v = SUB_V[d.v] || SUB_V.ERR, m = document.createElement('div'); m.id = 'subModal'; m.className = 'submodal';
  const chip = t => { const k = (SUB_V[t.v] || SUB_V.ERR)[1]; return `<span class="bd bd-${k}" title="${(SUB_V[t.v] || SUB_V.ERR)[0]}">${t.v}</span>`; };
  m.innerHTML = `<div class="subbox"><div class="subhead"><div><b>${subEsc(d.name)}</b> <small class="muted">${subEsc(d.cls || '')}</small><br><span class="sptl">${subEsc(d.title)}</span></div><button class="vbtn" id="subX">✕ Đóng</button></div>
    <div class="submeta"><span class="lg">${SUB_LANG[d.lang] || ''}</span> <span class="bd bd-${v[1]}">${v[0]}</span> <span>⏱ ${d.ms} ms</span> <span>💾 ${d.mb} MB</span> <span>Điểm <b>${d.score}</b>/${d.max}</span> <span class="muted">${subWhen(d.at)}</span></div>
    ${(d.tests || []).length ? `<div class="subtests">${d.tests.map((t, k) => `<span class="tcase2">Test ${k + 1} ${chip(t)}</span>`).join('')}</div>` : ''}
    ${d.compile ? `<pre class="subpre bad">${subEsc(d.compile)}</pre>` : ''}
    ${(d.fails || []).map(f => `<details class="tfail2"><summary>Test ${f.k} — ${(SUB_V[f.v] || SUB_V.ERR)[0]}</summary><b>Dữ liệu vào</b><pre class="subpre">${subEsc(f.in)}</pre><b>Kết quả đúng</b><pre class="subpre ok">${subEsc(f.out)}</pre>${f.o ? `<b>Chương trình in ra</b><pre class="subpre bad">${subEsc(f.o)}</pre>` : ''}${f.e ? `<pre class="subpre bad">${subEsc(f.e)}</pre>` : ''}</details>`).join('')}
    <div class="subcode"><textarea id="subSrc"></textarea></div></div>`;
  document.body.append(m);
  const close = () => m.remove(); m.querySelector('#subX').onclick = close; m.onclick = e => { if (e.target === m) close(); };
  const ta = m.querySelector('#subSrc'); ta.value = d.code || '(bỏ trống)';
  if (await loadCM()) { const cm = CodeMirror.fromTextArea(ta, { mode: d.lang === 'cpp' ? 'text/x-c++src' : 'python', theme: 'darcula', lineNumbers: true, readOnly: true, matchBrackets: true }); setTimeout(() => cm.refresh(), 30); }
}
