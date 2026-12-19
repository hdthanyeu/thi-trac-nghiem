// Thi lập trình: soạn code Python/C++, chạy thử, nộp bài chấm tự động
const LANG = { python: 'Python', cpp: 'C++' };
const TEMPLATE = { python: '', cpp: '#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    \n    return 0;\n}\n' };
const VERDICT = { AC: ['✓ Đúng', 'ok'], WA: ['✗ Sai kết quả', 'bad'], TLE: ['⏱ Quá thời gian', 'bad'], RE: ['⚠ Lỗi khi chạy', 'bad'], MLE: ['⚠ Quá bộ nhớ', 'bad'], CE: ['⚠ Lỗi biên dịch', 'bad'], EMPTY: ['Chưa làm', 'bad'], ERR: ['⚠ Lỗi máy chấm', 'bad'] };

function codeUI() {
  let cur = 0, busy = false;
  const probs = S.problems;
  const saveLocal = () => { dirty = true; store.set('ans:' + S.attemptId, answers); };
  const entry = i => answers[i] ||= { lang: probs[i].langs[0], code: TEMPLATE[probs[i].langs[0]] || '' };
  app.innerHTML = `<div class="codewrap">
    <div class="card nav">${probs.map((p, i) => `<button data-p="${i}">Bài ${i + 1}</button>`).join('')}</div>
    <div class="codecols"><section class="card cstate" id="stmt"></section>
    <section class="card ceditor"><div class="crow"><label>Ngôn ngữ <select id="lang"></select></label><span class="muted" id="status">Bài làm được lưu tự động.</span></div>
      <textarea id="src" class="src" spellcheck="false" autocomplete="off" autocapitalize="off" wrap="off"></textarea>
      <label>Dữ liệu nhập khi chạy thử<textarea id="stdin" class="stdin" spellcheck="false"></textarea></label>
      <div class="crow"><button id="run">▶ Chạy thử</button><button id="submit" class="alt">Nộp bài</button></div>
      <pre class="cout" id="out">Kết quả chạy thử sẽ hiện ở đây.</pre></section></div></div>`;
  const stdins = probs.map(p => p.samples?.[0]?.in || '');
  const show = i => {
    cur = i; const p = probs[i], a = entry(i);
    app.querySelectorAll('[data-p]').forEach(b => b.classList.toggle('on', +b.dataset.p === i));
    $('#stmt').innerHTML = `<h3>Bài ${i + 1}. ${esc(p.title)}</h3><div class="muted">Thời gian ${p.timeLimit} giây · Bộ nhớ ${p.memLimit} MB</div><div class="cbody">${rich(p.statement, {})}</div>` +
      (p.samples || []).map((x, k) => `<div class="csample"><div><b>Ví dụ ${k + 1} — nhập</b><pre>${esc(x.in)}</pre></div><div><b>Kết quả</b><pre>${esc(x.out)}</pre></div></div>`).join('');
    $('#lang').innerHTML = p.langs.map(l => `<option value="${l}" ${l === a.lang ? 'selected' : ''}>${LANG[l]}</option>`).join('');
    $('#src').value = a.code; $('#stdin').value = stdins[i]; $('#out').textContent = 'Kết quả chạy thử sẽ hiện ở đây.'; $('#out').className = 'cout';
    mathify($('#stmt'));
  };
  app.querySelectorAll('[data-p]').forEach(b => b.onclick = () => show(+b.dataset.p));
  $('#lang').onchange = e => {
    const a = entry(cur), old = a.lang, l = e.target.value;
    // Đổi ngôn ngữ: nếu chưa viết gì thì đặt khung chương trình mẫu của ngôn ngữ mới
    if (!a.code.trim() || a.code === TEMPLATE[old]) a.code = TEMPLATE[l] || '';
    a.lang = l; $('#src').value = a.code; saveLocal();
  };
  $('#src').oninput = e => { entry(cur).code = e.target.value; saveLocal(); };
  $('#stdin').oninput = e => { stdins[cur] = e.target.value; };
  $('#src').onkeydown = e => {
    if (e.key !== 'Tab') return;
    e.preventDefault(); const t = e.target, s = t.selectionStart;
    t.value = t.value.slice(0, s) + '    ' + t.value.slice(t.selectionEnd); t.selectionStart = t.selectionEnd = s + 4;
    t.dispatchEvent(new Event('input'));
  };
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
  $('#submit').onclick = () => {
    const left = probs.filter((_, i) => !answers[i]?.code?.trim()).length;
    const ok = confirm(left ? `Còn ${left} bài chưa viết. Vẫn nộp bài?` : 'Em chắc chắn nộp bài? Sau khi nộp không sửa được.');
    lastWarn = Date.now();
    if (ok) { $('#submit').disabled = $('#run').disabled = true; $('#status').textContent = '⏳ Đang chấm bài, em chờ một lát…'; submit(); }
  };
  show(0);
}

function codeResult(r) {
  const chip = t => { const v = VERDICT[t.v] || VERDICT.ERR; return `<span class="chip ${v[1]}" title="${v[0]}">${t.v}</span>`; };
  return `<div class="card"><h2>Đã nộp bài</h2><p>${esc(r.name)} — ${esc(r.cls)}</p>${r.reason === 'violation' ? '<p class="err">Bài bị thu tự động do em rời màn hình thi quá số lần cho phép.</p>' : ''}
    ${r.pending ? '<p class="err">Bài đã nộp nhưng máy chấm đang bận, chưa có điểm. Em bấm "Kiểm tra lại" sau ít phút.</p><button id="again">Kiểm tra lại</button>'
      : `<p>Điểm của em</p><div class="score">${r.score}</div>`}
    <button class="alt" id="home">Về trang chủ</button></div>` +
    (r.pending ? '' : r.detail.map((d, i) => `<div class="card"><b>Bài ${i + 1}. ${esc(d.title)}</b> — đạt ${d.passed}/${d.total} test ${d.lang ? '(' + LANG[d.lang] + ')' : ''}
      <div class="tests">${d.tests.map((t, k) => `<span class="tcase">Test ${k + 1} ${chip(t)}</span>`).join('')}</div>
      ${d.compile ? `<pre class="cout bad">${esc(d.compile)}</pre>` : ''}</div>`).join(''));
}
