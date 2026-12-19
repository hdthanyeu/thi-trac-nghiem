// Giáo viên: đề lập trình (bài tập, bộ test), cấu hình máy chấm, xem bài nộp
const CODE_LANG = { python: 'Python', cpp: 'C++' };
const natural = (a, b) => a.localeCompare(b, 'en', { numeric: true });

// Ghép tệp test thành từng cặp (nhập, kết quả): ví dụ 1.in/1.out, test01.inp/test01.out, hoặc thư mục có INPUT.TXT/OUTPUT.TXT
function pairTests(files) {
  const map = new Map();
  for (const f of files) {
    const parts = f.path.replace(/\\/g, '/').split('/'), name = parts.pop(), dot = name.lastIndexOf('.');
    const base = (dot > 0 ? name.slice(0, dot) : name).toLowerCase(), ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
    let kind = '', key = [...parts, base].join('/');
    if (/^(in|inp|input)$/.test(ext) || base === 'input' || base === 'inp') kind = 'in';
    else if (/^(out|ans|output|sol|a)$/.test(ext) || base === 'output' || base === 'out') kind = 'out';
    else continue;
    if (base === 'input' || base === 'output' || base === 'inp' || base === 'out') key = parts.join('/') || 'x';
    const e = map.get(key) || {}; e[kind] = f.text; map.set(key, e);
  }
  return [...map.entries()].filter(([, e]) => e.in != null && e.out != null).sort((a, b) => natural(a[0], b[0])).map(([, e]) => ({ in: e.in, out: e.out, w: 1 }));
}

async function readTestFiles(fileList) {
  const out = [];
  for (const f of fileList) {
    if (/\.zip$/i.test(f.name)) {
      if (!window.JSZip) await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js');
      const zip = await JSZip.loadAsync(await f.arrayBuffer());
      for (const [path, ent] of Object.entries(zip.files)) if (!ent.dir) out.push({ path, text: await ent.async('string') });
    } else out.push({ path: f.webkitRelativePath || f.name, text: await f.text() });
  }
  return pairTests(out);
}

function editCode(e) {
  clearInterval(poll);
  const x = e || { kind: 'code', duration: 45, classes: [], monitor: true, lobby: true, maxViolations: 2, problems: [] };
  const problems = (x.problems || []).map(p => ({ ...p, tests: (p.tests || []).map(t => ({ ...t })), samples: (p.samples || []).map(s => ({ ...s })) }));
  if (!problems.length) problems.push(newProblem());
  const local = t => t ? new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
  const chk = (id, on, label) => `<label><input type="checkbox" id="${id}" ${on ? 'checked' : ''}>${label}</label>`;
  const draw = () => {
    app.innerHTML = `<div class="card"><h2>${e ? 'Sửa đề lập trình' : 'Tạo đề lập trình'}</h2><div class="grid">
      <label>Tên đề<input id="title" value="${esc(x.title || '')}"></label>
      <label>Môn<input id="subject" list="sj" value="${esc(x.subject || '')}"><datalist id="sj">${(data.catalog || []).map(m => `<option value="${esc(m)}">`).join('')}</datalist></label>
      ${groupSelects(x)}
      <label>Thời gian (phút, 0 = không giới hạn)<input type="number" min="0" id="duration" value="${x.duration}"></label>
      <label>Số lần rời màn hình thì tự thu bài (0 = không thu)<input type="number" min="0" id="maxVio" value="${x.maxViolations ?? 2}"></label>
      <label>Mở lúc (bỏ trống nếu không hẹn)<input type="datetime-local" id="opensAt" value="${local(x.opensAt)}"></label>
      <label>Đóng lúc (bỏ trống nếu không hẹn)<input type="datetime-local" id="closesAt" value="${local(x.closesAt)}"></label></div>
      <p>${chk('monitor', x.monitor, 'Giám sát màn hình (học sinh phải chia sẻ toàn bộ màn hình, rời màn hình bị ghi nhận)')}</p>
      <p><b>Lớp được thi</b> (không chọn = tất cả)<br>${Object.keys(data.classes).map(c => `<label style="display:inline;margin-right:14px"><input type="checkbox" class="cl" value="${esc(c)}" ${(x.classes || []).includes(c) ? 'checked' : ''}>${esc(c)}</label>`).join('') || '<span class="muted">Chưa có lớp.</span>'}</p></div>
      <div id="probs"></div><div class="card"><button class="alt" id="addp">+ Thêm bài</button> <button id="save">Lưu đề</button> <button class="alt" id="cancel">Huỷ</button></div>`;
    $('#probs').innerHTML = problems.map((p, i) => problemCard(p, i)).join('');
    bind();
  };
  const grab = () => {
    // Lưu lại những gì đang gõ trước khi vẽ lại giao diện
    if ($('#title')) Object.assign(x, { program: $('#program').value, grade: $('#grade').value, title: $('#title').value, subject: $('#subject').value, duration: $('#duration').value, maxViolations: $('#maxVio').value,
      opensAt: $('#opensAt').value ? new Date($('#opensAt').value).getTime() : 0, closesAt: $('#closesAt').value ? new Date($('#closesAt').value).getTime() : 0,
      monitor: $('#monitor').checked, classes: [...document.querySelectorAll('.cl:checked')].map(c => c.value) });
    problems.forEach((p, i) => {
      const c = document.querySelector(`.prob[data-i="${i}"]`); if (!c) return;
      p.title = c.querySelector('.pt').value; p.statement = c.querySelector('.ps').value;
      p.timeLimit = c.querySelector('.ptl').value; p.memLimit = c.querySelector('.pml').value; p.points = c.querySelector('.ppt').value;
      p.cmp = c.querySelector('.pcmp').value;
      p.langs = [...c.querySelectorAll('.plang:checked')].map(l => l.value);
      p.samples = [...c.querySelectorAll('.sam')].map(s => ({ in: s.querySelector('.si').value, out: s.querySelector('.so').value })).filter(s => s.in || s.out);
      p.tests = [...c.querySelectorAll('.tst')].map(t => ({ in: t.querySelector('.ti').value, out: t.querySelector('.to').value, w: t.querySelector('.tw').value }));
    });
  };
  const bind = () => {
    $('#addp').onclick = () => { grab(); problems.push(newProblem()); draw(); };
    $('#cancel').onclick = guard(home);
    app.querySelectorAll('[data-delp]').forEach(b => b.onclick = () => { if (problems.length > 1 && confirm('Xoá bài này?')) { grab(); problems.splice(+b.dataset.delp, 1); draw(); } });
    app.querySelectorAll('[data-addt]').forEach(b => b.onclick = () => { grab(); problems[+b.dataset.addt].tests.push({ in: '', out: '', w: 1 }); draw(); });
    app.querySelectorAll('[data-addsam]').forEach(b => b.onclick = () => { grab(); problems[+b.dataset.addsam].samples.push({ in: '', out: '' }); draw(); });
    app.querySelectorAll('[data-delt]').forEach(b => b.onclick = () => { grab(); const [i, k] = b.dataset.delt.split('.').map(Number); problems[i].tests.splice(k, 1); draw(); });
    app.querySelectorAll('.tfile').forEach(inp => inp.onchange = guard(async () => {
      grab(); const i = +inp.dataset.i, got = await readTestFiles(inp.files);
      if (!got.length) return alert('Không ghép được cặp tệp nhập/kết quả. Tên tệp cần dạng 1.in – 1.out, test01.inp – test01.out (hoặc thư mục chứa INPUT.TXT và OUTPUT.TXT).');
      if (!problems[i].tests.some(t => t.in || t.out) || confirm(`Đã có test cũ. Thay bằng ${got.length} test mới? (Bấm Huỷ để thêm vào cuối)`)) problems[i].tests = got; else problems[i].tests.push(...got);
      draw(); alert(`Đã nạp ${got.length} test.`);
    }));
    $('#save').onclick = guard(async () => {
      grab();
      const time = id => $(id).value ? new Date($(id).value).getTime() : 0;
      const exam = { id: x.id, kind: 'code', program: $('#program').value, grade: $('#grade').value, title: $('#title').value, subject: $('#subject').value, duration: $('#duration').value, maxViolations: $('#maxVio').value,
        opensAt: time('#opensAt'), closesAt: time('#closesAt'), monitor: $('#monitor').checked, lobby: x.lobby !== false, open: !!x.open,
        classes: [...document.querySelectorAll('.cl:checked')].map(c => c.value), problems };
      if (JSON.stringify(exam).length > 900000) return alert('Bộ test quá lớn. Hãy bớt dữ liệu hoặc số test.');
      await call('saveExam', { exam }); await home();
    });
  };
  draw();
}

const newProblem = () => ({ title: '', statement: '', langs: ['python', 'cpp'], timeLimit: 2, memLimit: 256, points: 1, cmp: 'lines', samples: [{ in: '', out: '' }], tests: [{ in: '', out: '', w: 1 }] });

function problemCard(p, i) {
  return `<section class="card prob" data-i="${i}"><div class="crow"><h3 style="margin:0">Bài ${i + 1}</h3><button class="red" data-delp="${i}">Xoá bài</button></div>
    <label>Tên bài<input class="pt" value="${esc(p.title || '')}"></label>
    <label>Đề bài (mô tả, khuôn dạng dữ liệu vào/ra, giới hạn)<textarea class="ps" rows="7">${esc(p.statement || '')}</textarea></label>
    <div class="grid"><label>Thời gian (giây, Python tự nhân đôi)<input class="ptl" type="number" min="0.1" max="10" step="0.1" value="${p.timeLimit ?? 2}"></label>
      <label>Bộ nhớ (MB)<input class="pml" type="number" min="16" max="512" value="${p.memLimit ?? 256}"></label>
      <label>Điểm của bài (trọng số)<input class="ppt" type="number" min="0" step="0.5" value="${p.points ?? 1}"></label>
      <label>So sánh kết quả<select class="pcmp"><option value="lines" ${p.cmp !== 'tokens' ? 'selected' : ''}>Từng dòng (bỏ qua khoảng trắng cuối dòng)</option><option value="tokens" ${p.cmp === 'tokens' ? 'selected' : ''}>Từng từ (bỏ qua xuống dòng, khoảng trắng)</option></select></label></div>
    <p>Ngôn ngữ cho phép: ${['python', 'cpp'].map(l => `<label style="display:inline;margin-right:14px"><input type="checkbox" class="plang" value="${l}" ${(p.langs || ['python', 'cpp']).includes(l) ? 'checked' : ''}>${CODE_LANG[l]}</label>`).join('')}</p>
    <h4>Ví dụ hiện cho học sinh</h4>${(p.samples || []).map(s => `<div class="sam crow"><label>Nhập<textarea class="si" rows="3">${esc(s.in)}</textarea></label><label>Kết quả<textarea class="so" rows="3">${esc(s.out)}</textarea></label></div>`).join('')}
    <button class="alt" data-addsam="${i}">+ Thêm ví dụ</button>
    <h4>Bộ test chấm điểm (học sinh không thấy) — ${(p.tests || []).length} test</h4>
    <p class="muted">Nạp nhanh nhiều test cùng lúc: chọn nhiều tệp (1.in, 1.out, 2.in, 2.out…) hoặc một tệp .zip chứa các cặp tệp đó. Hoặc nhập tay từng test bên dưới.</p>
    <p><input type="file" class="tfile" data-i="${i}" multiple accept=".zip,.in,.inp,.out,.ans,.txt,.input,.output"></p>
    ${(p.tests || []).map((t, k) => `<div class="tst crow"><b>${k + 1}</b><label>Nhập<textarea class="ti" rows="2">${esc(t.in)}</textarea></label><label>Kết quả đúng<textarea class="to" rows="2">${esc(t.out)}</textarea></label>
      <label>Điểm<input class="tw" type="number" min="0" step="0.5" value="${t.w ?? 1}" style="width:70px"></label><button class="red" data-delt="${i}.${k}">✕</button></div>`).join('')}
    <button class="alt" data-addt="${i}">+ Thêm test</button></section>`;
}

async function judgeSettings() {
  clearInterval(poll);
  const j = await call('getJudge');
  app.innerHTML = `<div class="card"><h2>⚙️ Máy chấm bài lập trình</h2>
    <p class="muted">Bài lập trình được chạy và chấm trên một "máy chấm" bên ngoài (Judge0). Mặc định dùng máy chấm công cộng miễn phí, có thể bị giới hạn lượt khi cả lớp nộp cùng lúc. Khi có máy chấm riêng, chỉ cần đổi địa chỉ ở đây.</p>
    <label>Địa chỉ máy chấm<input id="jurl" value="${esc(j.url)}"></label>
    <label>Khoá truy cập (bỏ trống nếu máy chấm không yêu cầu)<input id="jkey" placeholder="${j.hasKey ? 'Đã lưu khoá (để trống = giữ nguyên)' : ''}" autocomplete="off"></label>
    <p><button id="jsave">Lưu</button> <button class="alt" id="jtest">Thử máy chấm</button></p><pre id="jout" class="muted"></pre></div>`;
  $('#jsave').onclick = guard(async () => { await call('saveJudge', { url: $('#jurl').value, ...($('#jkey').value ? { key: $('#jkey').value } : {}) }); $('#jout').textContent = 'Đã lưu.'; });
  $('#jtest').onclick = guard(async () => {
    $('#jout').textContent = '⏳ Đang thử Python và C++…';
    await call('saveJudge', { url: $('#jurl').value, ...($('#jkey').value ? { key: $('#jkey').value } : {}) });
    try { const r = await call('testJudge'); $('#jout').textContent = `Python: ${r.python ? '✓ chạy được' : '✗ lỗi'}\nC++: ${r.cpp ? '✓ chạy được' : '✗ lỗi'}\nThời gian: ${r.ms} ms${r.note ? '\n' + r.note : ''}`; }
    catch (e) { $('#jout').textContent = '✗ ' + e.message; }
  });
}

// Chấm các bài chờ chấm / chấm lại tất cả, lặp đến khi xong
async function gradeLoop(id, all, say) {
  const rev = 'r' + Date.now();
  for (let guardN = 0; guardN < 200; guardN++) {
    const r = await call('gradeCode', { id, all, rev });
    say(`Đang chấm… còn ${r.left} bài`);
    if (!r.left) break;
  }
}

function codePaperView(id, d, p) {
  const V = { AC: '✓', WA: '✗ sai', TLE: '⏱ quá giờ', RE: '⚠ lỗi chạy', MLE: '⚠ bộ nhớ', CE: '⚠ biên dịch', EMPTY: 'chưa làm', ERR: '⚠' };
  app.innerHTML = `<button class="alt" id="back">← Kết quả</button><div class="card"><h2>${esc(p.name)} — ${esc(p.cls)}</h2>
    <p>Điểm hiện tại: <b>${p.pending ? 'chờ chấm' : p.score}</b>${p.edited ? ` (điểm gốc ${p.original?.score ?? ''}; sửa lúc ${when(p.edited.at)}: ${esc(p.edited.note)})` : ''}</p></div>` +
    p.problems.map((q, k) => `<section class="card"><b>Bài ${k + 1}. ${esc(q.title)}</b> ${q.tests ? `— đạt ${q.passed}/${q.total} test (${CODE_LANG[q.lang] || ''})` : ''}
      <div class="tests">${(q.tests || []).map((t, n) => `<span class="tcase">Test ${n + 1}: ${V[t.v] || t.v}${t.t ? ' · ' + t.t + 's' : ''}</span>`).join('')}</div>
      ${q.compile ? `<pre class="cout bad">${esc(q.compile)}</pre>` : ''}<pre class="cout">${esc(q.code || '(bỏ trống)')}</pre></section>`).join('') +
    `<div class="card"><label>Sửa điểm thủ công (0–10)<input type="number" id="score" min="0" max="10" step="0.05" value="${p.edited?.manual ? p.score : ''}"></label>
    <label>Lý do chỉnh sửa (bắt buộc)<input id="note" maxlength="300"></label><button id="saveEdit">Lưu điểm</button></div>`;
  scrollTo(0, 0);
  $('#back').onclick = guard(() => results(id));
  $('#saveEdit').onclick = guard(async () => {
    if (!$('#note').value.trim()) return alert('Hãy ghi lý do chỉnh sửa.');
    await call('editResult', { id, attemptId: p.id, score: $('#score').value, note: $('#note').value });
    alert('Đã lưu.'); await results(id);
  });
}
