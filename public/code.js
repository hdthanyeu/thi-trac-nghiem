// Thi lập trình: soạn code Python/C++, chạy thử, nộp bài chấm tự động
const LANG = { python: 'Python', cpp: 'C++' };
const TEMPLATE = { python: '', cpp: '#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    \n    return 0;\n}\n' };
const VERDICT = { AC: ['✓ Đúng', 'ok'], WA: ['✗ Sai kết quả', 'bad'], TLE: ['⏱ Quá thời gian', 'bad'], RE: ['⚠ Lỗi khi chạy', 'bad'], MLE: ['⚠ Quá bộ nhớ', 'bad'], CE: ['⚠ Lỗi biên dịch', 'bad'], EMPTY: ['Chưa làm', 'bad'], ERR: ['⚠ Lỗi máy chấm', 'bad'] };

// ---- Trình soạn code (CodeMirror 5) có gợi ý lệnh ----
let cmLoad;
const loadCM = () => cmLoad ||= new Promise(ok => {
  const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = '/cm/cm.css?v=1'; document.head.append(css);
  const e = document.createElement('script'); e.src = '/cm/cm.js?v=1'; e.onload = () => ok(!!window.CodeMirror); e.onerror = () => ok(false); document.head.append(e);
});
const W = s => s.split(/\s+/).filter(Boolean);
const HINT = {
  cpp: W(`alignas auto bool break case catch char class const constexpr continue default delete do double else enum explicit extern false float for friend goto if inline int long namespace new noexcept nullptr operator private protected public register return short signed sizeof static struct switch template this throw true try typedef typename union unsigned using virtual void volatile while
  #include #define #ifdef #ifndef #endif #pragma
  bits/stdc++.h iostream cstdio cstdlib cstring cmath algorithm vector string map set unordered_map unordered_set queue stack deque list bitset numeric fstream sstream iomanip climits cctype ctime cassert functional utility tuple array random chrono
  std cin cout cerr endl getline printf scanf puts gets fgets sscanf sprintf freopen fopen fclose fscanf fprintf getchar putchar ios sync_with_stdio tie ifstream ofstream stringstream istringstream ostringstream setprecision fixed setw setfill
  vector pair make_pair map multimap set multiset unordered_map unordered_set queue priority_queue stack deque list bitset string to_string stoi stol stoll stod size_t int64_t uint64_t long ll ull
  sort stable_sort reverse unique lower_bound upper_bound binary_search max min swap abs fill memset memcpy accumulate iota next_permutation prev_permutation max_element min_element count find find_if for_each all_of any_of none_of nth_element partial_sum gcd lcm
  sqrt pow floor ceil round fabs log log2 log10 exp sin cos tan atan2 hypot INT_MAX INT_MIN LLONG_MAX LLONG_MIN
  push_back pop_back emplace_back emplace insert erase clear empty size begin end rbegin rend front back top push pop first second substr find_first_of c_str length resize reserve assign count at swap data`),
  python: W(`and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield None True False
  print input int float str list dict set tuple bool len range enumerate zip map filter sum min max abs sorted reversed round pow divmod any all open isinstance type chr ord bin hex oct id iter next repr format
  append extend insert remove pop clear index count sort reverse copy keys values items get update setdefault add discard union intersection difference split join strip lstrip rstrip replace upper lower title startswith endswith find rfind isdigit isalpha isalnum format read readline readlines write writelines close splitlines
  sys stdin stdout readline math sqrt floor ceil gcd lcm factorial pi inf log log2 log10 sin cos tan fabs comb perm isqrt collections deque Counter defaultdict OrderedDict heapq heappush heappop heapify bisect bisect_left bisect_right itertools permutations combinations product accumulate functools reduce lru_cache random randint choice shuffle sample`)
};
const SNIP = {
  cpp: { for: 'for (int i = 0; i < n; i++) {\n    \n}', while: 'while () {\n    \n}', if: 'if () {\n    \n}', main: 'int main() {\n    \n    return 0;\n}', '#include': '#include <>', freopen: 'freopen("INPUT.INP", "r", stdin);\nfreopen("OUTPUT.OUT", "w", stdout);' },
  python: { for: 'for i in range(n):\n    ', while: 'while :\n    ', if: 'if :\n    ', def: 'def ():\n    ', main: 'def main():\n    \n\nmain()' }
};
function hintFn(lang) {
  return cm => {
    const cur = cm.getCursor(), line = cm.getLine(cur.line), end = cur.ch; let st = end;
    while (st > 0 && /[\w#]/.test(line[st - 1])) st--;
    const word = line.slice(st, end); if (!word) return null;
    const lw = word.toLowerCase(), set = new Map();
    const inc = /^\s*#\s*include\s*[<"]\w*$/.test(line.slice(0, end));
    const add = (w, kind) => { if (w !== word && w.toLowerCase().startsWith(lw) && !set.has(w)) set.set(w, kind); };
    (HINT[lang] || []).forEach(w => add(w, 'k'));
    (cm.getValue().match(/[A-Za-z_]\w{2,}/g) || []).forEach(w => add(w, 'v'));
    const list = [...set].sort((a, b) => (a[1] === b[1] ? a[0].length - b[0].length : a[1] === 'k' ? -1 : 1)).slice(0, 30).map(([w, k]) => {
      const sn = SNIP[lang]?.[w];
      return { text: inc ? w : (sn || w), displayText: (sn ? w + '  ⟨mẫu⟩' : w), className: 'hint-' + k, render: el => { el.textContent = sn ? w + '  ⟨mẫu lệnh⟩' : w; }, hint: sn ? (c, d) => { const t = d.text; c.replaceRange(t, { line: cur.line, ch: st }, { line: cur.line, ch: end }); const i = t.indexOf('()') >= 0 ? t.indexOf('()') + 1 : t.indexOf('\n    \n') >= 0 ? t.indexOf('\n    \n') + 5 : -1; if (i >= 0) { const base = c.indexFromPos({ line: cur.line, ch: st }); c.setCursor(c.posFromIndex(base + i)); } } : undefined };
    });
    return list.length ? { list, from: { line: cur.line, ch: st }, to: { line: cur.line, ch: end }, completeSingle: false } : null;
  };
}

function codeUI() {
  const practice = S.mode === 'practice', redo = !!S.redo || practice, done = new Set(redo ? [] : S.submitted || []); let cur = 0, busy = false, view = 'split', fs = +store.get('cfs') || 15, zm = +store.get('czm') || 100, cm = null;
  const probs = S.problems;
  const saveLocal = () => { if (redo) return; dirty = true; store.set('ans:' + S.attemptId, answers); };
  const entry = i => answers[i] ||= { lang: probs[i].langs[0], code: TEMPLATE[probs[i].langs[0]] || '' };
  const stdins = probs.map(p => p.samples?.[0]?.in || '');
  const modeOf = l => l === 'cpp' ? 'text/x-c++src' : 'python';
  app.innerHTML = `<div class="codewrap v-split" id="cw">
    <section class="cpane" id="pstmt"><div class="ctool"><b>Đề bài</b><span id="tabs"></span><span class="sp"></span>
      <button class="mini" id="zo" title="Thu nhỏ đề">−</button><span id="zp" class="zp">100%</span><button class="mini" id="zi" title="Phóng to đề">+</button><button class="mini" id="zf" title="Vừa chiều rộng">⇔</button>
      <button class="mini" id="mx1" title="Phóng to khung đề / thu về">⛶</button></div>
      <div class="cscroll" id="stmt"></div></section>
    <section class="cpane" id="pcode"><div class="ctool"><label>Ngôn ngữ <select id="lang"></select></label><span class="muted" id="status">Tự động lưu.</span><span class="sp"></span>
      <button class="mini" id="fo" title="Chữ nhỏ lại">A−</button><button class="mini" id="fi" title="Chữ to lên">A+</button>
      <button class="mini" id="mx2" title="Phóng to khung code / thu về">⛶</button></div>
      <div class="cscroll ccol"><div id="nextbox" class="nextbox" hidden></div><div id="edwrap" class="edwrap"><textarea id="src" class="src" spellcheck="false" autocomplete="off" autocapitalize="off" wrap="off"></textarea></div>
        <div class="cbot"><label>Dữ liệu nhập khi chạy thử<textarea id="stdin" class="stdin" spellcheck="false"></textarea></label>
        <div class="crow"><button id="run">▶ Chạy thử</button>${redo ? `<button id="submit">${practice ? 'Nộp bài (chấm ngay)' : 'Nộp lại (không tính điểm chính thức)'}</button><button id="exit" class="alt">Thoát</button>` : probs.length > 1 ? '<button id="subp">Nộp bài này</button><button id="submit" class="alt">Kết thúc bài thi</button>' : '<button id="submit" class="alt">Nộp bài</button>'}</div>
        <pre class="cout" id="out">Kết quả chạy thử sẽ hiện ở đây.</pre></div></div></section></div>`;
  const setView = v => { view = v; $('#cw').className = 'codewrap v-' + v; $('#mx1').textContent = v === 'stmt' ? '🗗' : '⛶'; $('#mx2').textContent = v === 'code' ? '🗗' : '⛶'; cm && setTimeout(() => cm.refresh(), 30); };
  $('#mx1').onclick = () => setView(view === 'stmt' ? 'split' : 'stmt');
  $('#mx2').onclick = () => setView(view === 'code' ? 'split' : 'code');
  const applyFs = () => { $('#edwrap').style.setProperty('--fs', fs + 'px'); store.set('cfs', fs); cm && cm.refresh(); };
  $('#fo').onclick = () => { fs = Math.max(10, fs - 1); applyFs(); }; $('#fi').onclick = () => { fs = Math.min(32, fs + 1); applyFs(); };
  const applyZm = () => { $('#zp').textContent = zm + '%'; store.set('czm', zm); const el = $('#stmt .zoomable'); if (el) el.style.setProperty('--z', zm / 100); };
  $('#zo').onclick = () => { zm = Math.max(50, zm - 10); applyZm(); }; $('#zi').onclick = () => { zm = Math.min(300, zm + 10); applyZm(); };
  $('#zf').onclick = () => { zm = 100; applyZm(); };
  $('#tabs').innerHTML = probs.length > 1 ? probs.map((p, i) => `<button class="mini tab" data-p="${i}">Bài ${i + 1}</button>`).join('') : '';
  const sanitize = html => {
    const d = new DOMParser().parseFromString(html, 'text/html');
    d.querySelectorAll('script,style,iframe,object,embed,link,meta,form').forEach(n => n.remove());
    d.querySelectorAll('*').forEach(n => { [...n.attributes].forEach(a => { if (/^on/i.test(a.name) || /^\s*javascript:/i.test(a.value) || (a.name === 'src' && !/^(data:image\/|\/)/i.test(a.value))) n.removeAttribute(a.name); }); });
    return d.body.innerHTML;
  };
  const stmtHTML = (p, i) => {
    const samples = (p.samples || []).map((x, k) => `<div class="csample"><div><b>Ví dụ ${k + 1} — nhập</b><pre>${esc(x.in)}</pre></div><div><b>Kết quả</b><pre>${esc(x.out)}</pre></div></div>`).join('');
    const meta = `<div class="muted">Thời gian ${p.timeLimit} giây · Bộ nhớ ${p.memLimit} MB${p.fileIn ? ` · Tệp vào ${esc(p.fileIn)}, tệp ra ${esc(p.fileOut)} (viết qua tệp hay bàn phím đều được)` : ''}</div>`;
    if (p.pages) return `<div class="zoomable pages">${meta}${Array.from({ length: p.pages }, (_, n) => `<div class="pg" data-n="${n}"><span class="muted">Đang tải trang ${n + 1}…</span></div>`).join('')}${samples}</div>`;
    if (p.html) return `<div class="zoomable wordv">${meta}<div class="cbody html">${sanitize(p.html)}</div>${samples}</div>`;
    return `<div class="zoomable">${meta}<div class="cbody">${rich(p.statement, {})}</div>${samples}</div>`;
  };
  const loadPages = async i => {
    const p = probs[i]; if (!p.pages) return;
    for (let n = 0; n < p.pages; n++) {
      if (cur !== i) return; const box = $(`#stmt .pg[data-n="${n}"]`); if (!box) return;
      try { p._pg ||= {}; const src = p._pg[n] ||= (await api('docPage', { ...ids(), pi: i, n })).data; if (cur === i) box.innerHTML = `<img src="${src}" alt="Trang ${n + 1} của đề" draggable="false">`; }
      catch (e) { box.innerHTML = `<span class="err">Không tải được trang ${n + 1}: ${esc(e.message)}</span>`; }
    }
  };
  const makeCM = (a, p) => {
    if (cm) { cm.toTextArea(); cm = null; }
    if (!window.CodeMirror) { $('#src').value = a.code; return; }
    cm = CodeMirror.fromTextArea($('#src'), { mode: modeOf(a.lang), theme: 'darcula', lineNumbers: true, indentUnit: 4, tabSize: 4, indentWithTabs: false, smartIndent: true, matchBrackets: true, autoCloseBrackets: true, styleActiveLine: true, lineWrapping: false,
      extraKeys: { Tab: c => { if (c.somethingSelected()) c.indentSelection('add'); else c.replaceSelection('    ', 'end'); }, 'Shift-Tab': c => c.indentSelection('subtract'), 'Ctrl-Space': c => c.showHint({ hint: hintFn(entry(cur).lang) }), 'Ctrl-/': c => { const f = c.getCursor('from'), t = c.getCursor('to'), cm_ = entry(cur).lang === 'cpp' ? '//' : '#'; for (let l = f.line; l <= t.line; l++) { const x = c.getLine(l); c.replaceRange(x.trimStart().startsWith(cm_) ? x.replace(cm_ + ' ', '').replace(cm_, '') : cm_ + ' ' + x, { line: l, ch: 0 }, { line: l, ch: x.length }); } } } });
    cm.setValue(a.code);
    cm.on('change', (c, ch) => {
      const code = c.getValue(); entry(cur).code = code; saveLocal();
      if (ch.origin === '+input' && ch.text.length === 1 && /^[\w#]$/.test(ch.text[0])) {
        const ln = c.getLine(c.getCursor().line).slice(0, c.getCursor().ch), m = /[\w#]+$/.exec(ln);
        if (m && m[0].length >= 2 && !c.state.completionActive) c.showHint({ hint: hintFn(entry(cur).lang), completeSingle: false });
      }
    });
    applyFs();
  };
  const show = i => {
    cur = i; const p = probs[i], a = entry(i);
    app.querySelectorAll('[data-p]').forEach(b => { b.classList.toggle('on', +b.dataset.p === i); b.textContent = `Bài ${+b.dataset.p + 1}${done.has(+b.dataset.p) ? ' ✓' : ''}`; });
    $('#stmt').innerHTML = stmtHTML(p, i); applyZm(); mathify($('#stmt')); loadPages(i);
    $('#lang').innerHTML = p.langs.map(l => `<option value="${l}" ${l === a.lang ? 'selected' : ''}>${LANG[l]}</option>`).join('');
    $('#stdin').value = stdins[i]; $('#out').textContent = 'Kết quả chạy thử sẽ hiện ở đây.'; $('#out').className = 'cout';
    if (cm) { cm.setOption('mode', modeOf(a.lang)); cm.setValue(a.code); cm.clearHistory(); } else $('#src').value = a.code;
    lock();
  };
  // Bài đã nộp thì khoá lại, không sửa được nữa
  const lock = () => {
    const d = done.has(cur); $('#nextbox').hidden = !d && $('#nextbox').dataset.open !== '1';
    cm && cm.setOption('readOnly', d ? 'nocursor' : false); $('#src').readOnly = d; $('#lang').disabled = d; $('#run').disabled = d; if ($('#subp')) $('#subp').disabled = d;
    if (d) $('#status').textContent = '✓ Bài này đã nộp.'; else if (!busy) $('#status').textContent = 'Tự động lưu.';
  };
  const nextPanel = () => {
    const nb = $('#nextbox'); nb.dataset.open = '1'; nb.hidden = false;
    nb.innerHTML = `<b>✓ Đã nộp Bài ${cur + 1}.</b> ${done.size < probs.length ? 'Chọn bài tiếp theo để làm:' : 'Em đã nộp hết các bài.'} ` +
      probs.map((p, i) => done.has(i) ? `<button class="mini" disabled>Bài ${i + 1} ✓</button>` : `<button class="mini" data-go="${i}">Làm Bài ${i + 1}</button>`).join(' ') +
      ` <button class="mini alt" id="fin">Kết thúc bài thi</button>`;
    nb.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { nb.dataset.open = '0'; nb.hidden = true; show(+b.dataset.go); });
    $('#fin').onclick = () => $('#submit').click();
  };
  app.querySelectorAll('[data-p]').forEach(b => b.onclick = () => show(+b.dataset.p));
  $('#lang').onchange = e => {
    const a = entry(cur), old = a.lang, l = e.target.value;
    // Đổi ngôn ngữ: nếu chưa viết gì thì đặt khung chương trình mẫu của ngôn ngữ mới
    if (!a.code.trim() || a.code === TEMPLATE[old]) a.code = TEMPLATE[l] || '';
    a.lang = l; if (cm) { cm.setOption('mode', modeOf(l)); cm.setValue(a.code); } else $('#src').value = a.code; saveLocal();
  };
  $('#src').oninput = e => { entry(cur).code = e.target.value; saveLocal(); };
  $('#src').onkeydown = e => {
    if (e.key !== 'Tab') return;
    e.preventDefault(); const t = e.target, s = t.selectionStart;
    t.value = t.value.slice(0, s) + '    ' + t.value.slice(t.selectionEnd); t.selectionStart = t.selectionEnd = s + 4;
    t.dispatchEvent(new Event('input'));
  };
  $('#stdin').oninput = e => { stdins[cur] = e.target.value; };
  $('#run').onclick = async () => {
    if (busy) return; busy = true; const b = $('#run'); b.disabled = true; const out = $('#out');
    out.className = 'cout'; out.textContent = '⏳ Đang chạy…';
    try {
      const a = entry(cur), r = await api('run', { ...ids(), pi: cur, lang: a.lang, code: a.code, stdin: stdins[cur] });
      const v = VERDICT[r.verdict];
      const body = r.verdict === 'CE' ? r.compile : (r.stdout || '') + (r.stderr ? '\n--- Lỗi ---\n' + r.stderr : '');
      out.className = 'cout ' + (r.verdict === 'OK' ? 'ok' : 'bad');
      out.textContent = (r.verdict === 'OK' ? `Chạy xong (${r.time}s)` : v ? v[0] : r.status) + '\n' + (body || '(không có kết quả in ra)');
    } catch (e) { out.className = 'cout bad'; out.textContent = e.message; }
    finally { setTimeout(() => { busy = false; b.disabled = false; }, 800); }
  };
  if ($('#subp')) $('#subp').onclick = async () => {
    const a = entry(cur); if (!a.code.trim()) return alert('Em chưa viết chương trình cho bài này.');
    lastWarn = Date.now(); if (!confirm(`Nộp Bài ${cur + 1}? Nộp rồi không sửa được bài này nữa.`)) return;
    const i = cur; $('#subp').disabled = true;
    try { await api('submitProblem', { ...ids(), pi: i, lang: a.lang, code: a.code }); done.add(i); lock(); nextPanel(); show_tabs();
      api('gradeBg', { ...ids(), pi: i }).catch(() => {}); } // chấm ngầm, không báo kết quả
    catch (e) { $('#subp').disabled = false; alert(e.message); }
  };
  const show_tabs = () => app.querySelectorAll('[data-p]').forEach(b => b.textContent = `Bài ${+b.dataset.p + 1}${done.has(+b.dataset.p) ? ' ✓' : ''}`);
  if (redo) {
    const leave = () => practice ? (store.set('current', null), S = null, location.reload()) : showResult(window.__codeR);
    $('#exit').onclick = leave;
    $('#submit').onclick = async () => {
      if (!practice && !confirm('Nộp lại để máy chấm kiểm tra? Kết quả lần này chỉ để em tham khảo, không tính vào điểm chính thức.')) return;
      const b = $('#submit'); b.disabled = true; $('#out').className = 'cout'; $('#out').textContent = '⏳ Đang chấm…';
      try { const r = await api('redoSubmit', { ...ids(), answers }); app.innerHTML = codeRedoResult(r); $('#again').onclick = () => practice ? (S.redo = true, codeUI()) : startRedo(); $('#exit').onclick = leave; scrollTo(0, 0); }
      catch (e) { b.disabled = false; $('#out').className = 'cout bad'; $('#out').textContent = e.message; }
    };
    show(0); loadCM().then(ok => { if (ok && $('#src')) makeCM(entry(cur), probs[cur]); }); return;
  }
  $('#submit').onclick = () => {
    const left = probs.filter((_, i) => !done.has(i) && !answers[i]?.code?.trim()).length;
    const ok = confirm(left ? `Còn ${left} bài chưa viết. Vẫn nộp bài?` : 'Em chắc chắn nộp bài? Sau khi nộp không sửa được.');
    lastWarn = Date.now();
    if (ok) { $('#submit').disabled = $('#run').disabled = true; $('#status').textContent = '⏳ Đang chấm bài, em chờ một lát…'; submit(); }
  };
  show(0);
  // Nạp trình soạn nâng cao; nếu không tải được thì vẫn dùng ô soạn thường
  loadCM().then(ok => { if (ok && $('#src')) { makeCM(entry(cur), probs[cur]); } });
}

function codeResult(r) {
  window.__codeR = r;
  return `<div class="card"><h2>Đã nộp bài</h2><p>${esc(r.name)} — ${esc(r.cls)}</p>${r.reason === 'violation' ? '<p class="err">Bài bị thu tự động do em rời màn hình thi quá số lần cho phép.</p>' : ''}
    <p>Bài làm của em đã được ghi nhận. Giáo viên sẽ công bố kết quả sau.</p>
    <div id="board"></div>
    <div class="crow"><button id="seeMine" class="alt">👁 Xem lại bài làm của em</button><span id="after"></span></div>
    <button class="alt" id="home">Về trang chủ</button></div>`;
}
// Các nút sau khi nộp bài: xem bài mình, xem code của các bạn, nộp lại (chỉ hiện khi đã hết giờ nếu giáo viên bật)
async function codeAfterUI() {
  codeBoardUI();
  const back = () => showResult(window.__codeR);
  const codeCards = (title, d) => `<div class="card"><button class="alt" id="bk">← Quay lại</button><h2>${esc(title)}</h2><p>${esc(d.name)} — ${esc(d.cls)}</p></div>` +
    d.problems.map((p, i) => `<section class="card"><b>Bài ${i + 1}. ${esc(p.title)}</b> <span class="muted">${LANG[p.lang] || ''}</span><pre class="cout">${esc(p.code || '(bỏ trống)')}</pre></section>`).join('');
  const bind = fn => { $('#bk').onclick = fn; scrollTo(0, 0); };
  $('#seeMine').onclick = async () => { try { app.innerHTML = codeCards('Bài làm của em', await api('mine', ids())); bind(back); } catch (e) { alert(e.message); } };
  let info; try { info = await api('afterInfo', ids()); } catch { return; }
  const box = $('#after'); if (!box) return;
  if (info.share) { box.innerHTML += '<button class="alt" id="seeAll">👥 Xem code của các bạn</button> '; $('#seeAll').onclick = async () => {
    try {
      const { list } = await api('codeList', ids());
      app.innerHTML = `<div class="card"><button class="alt" id="bk">← Quay lại</button><h2>Code của các bạn</h2>${list.length ? list.map(x => `<button class="alt" data-t="${x.id}" style="margin:4px">${esc(x.name)} (${esc(x.cls)})</button>`).join('') : '<p>Chưa có bạn nào nộp bài.</p>'}</div>`; bind(back);
      app.querySelectorAll('[data-t]').forEach(b => b.onclick = async () => { try { const d = await api('codeView', { ...ids(), target: b.dataset.t }); app.innerHTML = codeCards('Code của bạn', d); bind(back); } catch (e) { alert(e.message); } });
    } catch (e) { alert(e.message); } }; }
  if (info.redo) { box.innerHTML += '<button id="redoBtn">🔁 Nộp lại (không tính điểm chính thức)</button>'; $('#redoBtn').onclick = startRedo; }
}
async function startRedo() {
  try {
    const d = await api('redoStart', ids());
    S = { ...S, kind: 'code', mode: 'redo', redo: true, problems: d.problems, submitted: [] }; answers = d.answers.map(a => a || null);
    document.body.classList.remove('home'); codeUI(); scrollTo(0, 0);
  } catch (e) { alert(e.message); }
}
function codeRedoResult(r) {
  const chip = t => { const v = VERDICT[t.v] || VERDICT.ERR; return `<span class="chip ${v[1]}" title="${v[0]}">${t.v}</span>`; };
  return `<div class="card"><h2>Kết quả nộp lại</h2><p class="muted">Lần nộp lại này chỉ để em tham khảo, không tính vào điểm chính thức.</p><p>Điểm lần này</p><div class="score">${r.score}<small> / ${r.max}</small></div>
    <button id="again">Sửa và nộp lại</button> <button class="alt" id="exit">Thoát</button></div>` +
    r.detail.map((d, i) => `<div class="card"><b>Bài ${i + 1}. ${esc(d.title)}</b> — đạt ${d.passed}/${d.total} test ${d.lang ? '(' + LANG[d.lang] + ')' : ''}
      <div class="tests">${d.tests.map((t, k) => `<span class="tcase">Test ${k + 1} ${chip(t)}</span>`).join('')}</div>
      ${testsView(d)}</div>`).join('');
}
// Test sai: chỉ có dữ liệu khi giáo viên cho xem test
function testsView(d) {
  return (d.compile ? `<pre class="cout bad">${esc(d.compile)}</pre>` : '') + (d.fails || []).map(f => `<details class="tfail"><summary>Test ${f.k} — ${(VERDICT[f.v] || VERDICT.ERR)[0]}</summary>
    <b>Dữ liệu vào</b><pre class="cout">${esc(f.in)}</pre><b>Kết quả đúng</b><pre class="cout ok">${esc(f.out)}</pre>${f.o ? `<b>Chương trình của em in ra</b><pre class="cout bad">${esc(f.o)}</pre>` : ''}${f.e ? `<pre class="cout bad">${esc(f.e)}</pre>` : ''}</details>`).join('');
}
// Bảng "Kết quả làm bài" khi giáo viên công bố
async function codeBoardUI() {
  const box = $('#board'); if (!box) return;
  let d; try { d = await api('board', ids()); } catch { return; }
  if (!d.published) return;
  const chip = t => { const v = VERDICT[t.v] || VERDICT.ERR; return `<span class="chip ${v[1]}" title="${v[0]}">${t.v}</span>`; };
  const when = t => t ? new Date(t).toLocaleString('vi-VN') : '';
  const mine = d.rows.find(r => r.id === d.mineId);
  box.innerHTML = `<div class="card"><h3>Kết quả của em</h3>${!d.mine ? '<p>⏳ Bài của em đang được chấm. <button class="alt" id="bref">Làm mới</button></p>' : `<p>Điểm: <b class="score" style="font-size:1.6em">${d.mine.score}</b> / ${d.max}${mine ? ` · Test đúng ${mine.ok} · Test sai ${mine.bad}` : ''}</p>` +
    d.mine.detail.map((x, i) => `<p><b>Bài ${i + 1}. ${esc(x.title)}</b> — đạt ${x.passed}/${x.total} test (${LANG[x.lang] || ''})</p><div class="tests">${x.tests.map((t, k) => `<span class="tcase">Test ${k + 1} ${chip(t)}</span>`).join('')}</div>${testsView(x)}`).join('') + (d.showTests ? '' : '<p class="muted">Giáo viên không cho xem nội dung test sai.</p>')}</div>
    <div class="card"><h3>Danh sách kết quả cả lớp</h3><div style="overflow:auto"><table><tr><th>#</th><th>Họ tên</th><th>Lớp</th><th>Số bài đã làm</th><th>Điểm</th><th>Test đúng</th><th>Test sai</th><th>Thời gian chấm</th></tr>${d.rows.map((r, i) => `<tr ${r.id === d.mineId ? 'style="background:#eff6ff;font-weight:600"' : ''}><td>${i + 1}</td><td>${esc(r.name)}</td><td>${esc(r.cls)}</td><td>${r.pending ? '—' : r.done + '/' + r.total}</td><td>${r.pending ? 'đang chấm' : r.score}</td><td>${r.pending ? '' : r.ok}</td><td>${r.pending ? '' : r.bad}</td><td>${r.pending ? '' : when(r.at)}</td></tr>`).join('')}</table></div>
    <button class="alt" id="bref2">Làm mới</button></div>`;
  box.querySelectorAll('#bref,#bref2').forEach(b => b.onclick = () => codeBoardUI());
  if (!d.mine) setTimeout(codeBoardUI, 5000);
}
