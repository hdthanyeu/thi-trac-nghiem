let token = store.get('token'), data, poll;
const app = $('#app');
const call = async (a, d = {}) => {
  try { return await api(a, { ...d, token }); }
  catch (e) { if (e.status === 401) { token = null; store.set('token', null); login(); } throw e; }
};
const guard = f => async (...a) => { try { await f(...a); } catch (e) { alert(e.message); } };
const sheet = async (rows, name) => { await lib('xlsx'); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Sheet1'); XLSX.writeFile(wb, name); };

function login() {
  clearInterval(poll); $('#nav').innerHTML = '';
  app.innerHTML = '<form class="card" id="f"><h2>Đăng nhập giáo viên</h2><label>Tên đăng nhập <span class="muted">(quản trị để trống)</span><input id="un" autocomplete="username"></label><label>Mật khẩu<input type="password" id="pw" autocomplete="current-password"></label><button>Đăng nhập</button><p class="err" id="err"></p></form>';
  $('#f').onsubmit = async e => {
    e.preventDefault();
    try { token = (await api('login', { user: $('#un').value, password: $('#pw').value })).token; store.set('token', token); home(); }
    catch (x) { $('#err').textContent = x.message; }
  };
}

async function load() {
  clearInterval(poll);
  $('#print')?.remove();
  data = await call('overview');
  $('#nav').innerHTML = '<button class="alt" id="n1">Đề thi</button><button class="alt" id="n2">Lớp học</button><button class="alt" id="n9">📈 Năng lực số</button>' + (data.admin ? '<button class="alt" id="n4">Tài liệu ôn tập</button><button class="alt" id="n5">Lượt truy cập</button><button class="alt" id="n6">⚡ Tốc độ</button><button class="alt" id="n7">👥 Giáo viên</button><button class="alt" id="n10">💾 Sao lưu</button>' : '') + `<button class="alt" id="n8">🔑 Đổi mật khẩu</button><button class="alt" id="n3">Thoát (${esc(data.name || '')})</button>`;
  $('#n8').onclick = guard(changePw);
  if (data.admin) { $('#n4').onclick = guard(lessons); $('#n5').onclick = guard(visits); $('#n7').onclick = guard(teachers); $('#n10').onclick = guard(backupPage); }
  if (data.admin) $('#n6').onclick = guard(async () => {
    const ms = async f => { const t = performance.now(); await f(); return Math.round(performance.now() - t); };
    const file = await ms(() => fetch('/logo.svg?' + Date.now(), { cache: 'no-store' }));
    let r; const first = await ms(async () => { r = await call('speed'); });
    const second = await ms(() => call('speed'));
    alert('Máy chủ Vercel đặt tại vùng: ' + r.region + '\nMáy chủ → cơ sở dữ liệu: ' + r.redisMs + ' ms\n\nMáy này → trang tĩnh: ' + file + ' ms\nMáy này → máy chủ, lần 1: ' + first + ' ms\nMáy này → máy chủ, lần 2: ' + second + ' ms\n\nLần 1 chậm hơn hẳn lần 2: máy chủ vừa "thức dậy". Cả ba đều chậm: do đường truyền mạng từ nơi thầy/cô ngồi.');
  });
  $('#n1').onclick = guard(home); $('#n2').onclick = guard(classes);
  $('#n9').onclick = guard(competency);
  $('#n3').onclick = () => { token = null; store.set('token', null); login(); };
}

async function home() {
  await load();
  app.innerHTML = '<button id="new">+ Tạo đề mới</button><button id="newcode" class="green">💻 Tạo đề lập trình</button>' + (data.admin ? '<button id="judge" class="alt">⚙️ Máy chấm</button>' : '') + data.exams.map(e => `<div class="card"><b>${esc(e.title)}</b>
    <div class="muted">${e.kind === 'code' ? '💻 Lập trình' : e.mode === 'exam' ? 'Kiểm tra' : 'Ôn tập · ' + esc(groupName(e))} · ${esc(e.subject)} · ${e.count} ${e.kind === 'code' ? 'bài' : 'câu'} · ${e.waiting ? '⏳ Phòng chờ' + (e.opensAt ? ', tự bắt đầu lúc ' + when(e.opensAt) : '') : e.open ? '🟢 Đang mở' : '⚪ Đang đóng'}</div>
    <div data-id="${e.id}">${e.open ? '<button data-a="toggle">Đóng đề</button>' : e.mode === 'exam' ? '<button data-a="now" class="green">▶ Thi luôn</button><button data-a="together">👥 Thi cùng</button>' : '<button data-a="toggle">Mở đề</button>'}${e.waiting ? '<button data-a="go" class="red">▶ Bắt đầu thi ngay</button>' : ''}<button data-a="results" class="alt">Kết quả & giám sát</button>${e.kind === 'code' ? '' : '<button data-a="key" class="alt">Đáp án</button>'}
    <button data-a="edit" class="alt">Sửa</button><button data-a="del" class="red">Xoá</button></div></div>`).join('');
  $('#new').onclick = () => edit();
  $('#newcode').onclick = () => editCode();
  if (data.admin) $('#judge').onclick = guard(judgeSettings);
  app.querySelectorAll('[data-a]').forEach(b => b.onclick = guard(async () => {
    const id = b.parentElement.dataset.id, a = b.dataset.a;
    if (a === 'toggle') { await call('toggle', { id }); await home(); }
    if (a === 'now' || a === 'together') { await call('toggle', { id, how: a }); await home(); }
    if (a === 'go' && confirm('Cho học sinh trong phòng chờ bắt đầu làm bài ngay?')) { await call('startNow', { id }); await home(); }
    if (a === 'results') await results(id);
    if (a === 'key') await keyPage(id);
    if (a === 'edit') { const ex = (await call('getExam', { id })).exam; if (ex.kind === 'code') editCode(ex); else edit(ex); }
    if (a === 'del' && confirm('Xoá đề và toàn bộ kết quả?')) { await call('deleteExam', { id }); await home(); }
  }));
}

// Sửa nhanh đáp án từng câu; lưu xong tự chấm lại các bài đã nộp
async function keyPage(id) {
  clearInterval(poll);
  const ex = (await call('getExam', { id })).exam;
  const L = 'ABCDEFGH', short = t => { t = String(t || '').replace(/\s+/g, ' '); return t.length > 110 ? t.slice(0, 110) + '…' : t; };
  const rows = ex.questions.map((q, i) => {
    let ctl = '';
    if (q.type === 'mc') ctl = q.opts.map((o, k) => `<label class="kopt"><input type="radio" name="k${i}" value="${k}" ${q.ans === k ? 'checked' : ''}> <b>${L[k]}</b></label>`).join(' ');
    else if (q.type === 'tf') ctl = q.items.map((it, k) => `<label class="kopt">${'abcd'[k] || k + 1}) <select data-tf="${i}:${k}" style="width:auto"><option value="1" ${it.v ? 'selected' : ''}>Đúng</option><option value="0" ${it.v ? '' : 'selected'}>Sai</option></select></label>`).join(' ');
    else ctl = `<input data-sa="${i}" value="${esc(q.ans)}" placeholder="Đáp án (nhiều đáp án ngăn bằng |)" style="max-width:320px">`;
    return `<div class="krow" style="padding:8px 0;border-bottom:1px solid #e5e7eb"><div><b>Câu ${i + 1}</b> <span class="muted">${esc(short(q.q))}</span></div><div>${ctl}</div></div>`;
  }).join('');
  app.innerHTML = `<div class="card"><h2>Đáp án: ${esc(ex.title)}</h2><p class="muted">Chọn lại đáp án đúng của câu cần sửa rồi bấm Lưu. Hệ thống tự chấm lại các bài đã nộp (bài thầy/cô đã sửa điểm tay được giữ nguyên).</p>
  <button id="ksave">Lưu và chấm lại</button><button class="alt" id="kback">← Quay lại</button><span class="muted" id="kmsg"></span><div>${rows}</div><button id="ksave2">Lưu và chấm lại</button></div>`;
  $('#kback').onclick = guard(home);
  const save = guard(async () => {
    const keys = [];
    ex.questions.forEach((q, i) => {
      if (q.type === 'mc') { const r = app.querySelector(`input[name=k${i}]:checked`); const v = r ? Number(r.value) : q.ans; if (v !== q.ans) keys.push({ i, ans: v }); }
      else if (q.type === 'tf') { const v = q.items.map((_, k) => app.querySelector(`[data-tf="${i}:${k}"]`).value === '1'); if (v.some((x, k) => x !== q.items[k].v)) keys.push({ i, items: v }); }
      else { const v = app.querySelector(`[data-sa="${i}"]`).value.trim(); if (v !== String(q.ans)) keys.push({ i, ans: v }); }
    });
    if (!keys.length) return alert('Chưa có đáp án nào thay đổi.');
    const r = await call('setKey', { id, keys });
    alert(`Đã sửa ${keys.length} câu.` + (r.rescored?.total ? ` Chấm lại ${r.rescored.total} bài đã nộp: ${r.rescored.changed} bài đổi điểm.` : ''));
    await home();
  });
  $('#ksave').onclick = save; $('#ksave2').onclick = save;
}

const compList = x => [...new Set((Array.isArray(x?.comps) ? x.comps : x?.comp === '' || x?.comp == null ? [] : [Number(x.comp)]).map(Number).filter(n => n >= 0 && n <= 5))];
const compSel = x => { const on = compList(x); return `<div style="grid-column:1/-1"><b>Miền năng lực số</b> <span class="muted">(chọn một hoặc nhiều miền; điểm bài này được tính vào mọi miền đã chọn, không chọn thì không tính)</span><div style="display:flex;flex-wrap:wrap;gap:6px 18px;margin-top:4px">${COMP.map((n, i) => `<label style="display:flex;gap:6px;align-items:center;margin:0"><input type="checkbox" class="compck" value="${i}" ${on.includes(i) ? 'checked' : ''}> ${i + 1}. ${n}</label>`).join('')}</div></div>`; };
const compRead = () => [...document.querySelectorAll('.compck:checked')].map(c => Number(c.value));

function toText(e) {
  return e.questions.map((q, i) => `Câu ${i + 1}. ${q.q}\n` + (q.type === 'mc' ? q.opts.map((o, k) => `${k === q.ans ? '*' : ''}${'ABCD'[k]}. ${o}`).join('\n')
    : q.type === 'tf' ? q.items.map((x, k) => `${x.v ? '*' : ''}${'abcd'[k]}) ${x.t}${x.ex ? ` [Đáp án: ${x.v ? 'ĐÚNG' : 'SAI'} (${x.ex})]` : ''}`).join('\n') : `Đáp án: ${q.ans}`) + (q.explain ? '\nGiải thích: ' + q.explain : '') + (q.type === 'tf' && !q.items.some(x => x.v) ? '\nĐáp án: ' + 'S'.repeat(q.items.length) : '')).join('\n\n');
}

const SAMPLE = `Câu 1. Đạo hàm của hàm số $y = x^2$ là
A. $x$
*B. $2x$
C. $2$
D. $x^3$

Câu 2. Cho hàm số $f(x) = x^2 - 2x$. Mỗi ý sau đúng hay sai?
*a) $f(0) = 0$
b) $f(1) = 1$
*c) $f(2) = 0$
d) $f(3) = 0$

Câu 3. Tính $f(5)$ với $f(x) = 2x + 1$.
Đáp án: 11`;

async function shrink(src, width = 700, quality = .75) {
  const img = new Image(); img.src = src; await img.decode();
  const k = Math.min(1, width / img.width), c = document.createElement('canvas');
  c.width = img.width * k; c.height = img.height * k;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', quality);
}

// Đọc tệp PowerPoint (.pptx): lấy chữ và hình ảnh của từng slide theo đúng thứ tự
const loadScript = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('Không tải được thư viện đọc tệp. Kiểm tra kết nối mạng.')); document.head.append(s); });
async function readPptx(file, images) {
  if (!window.JSZip) await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js');
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const xml = async p => { const f = zip.file(p); return f ? new DOMParser().parseFromString(await f.async('string'), 'application/xml') : null; };
  const at = (base, t) => new URL(t, 'http://x/' + base).pathname.slice(1);
  const relOf = doc => Object.fromEntries(doc ? [...doc.getElementsByTagName('Relationship')].map(r => [r.getAttribute('Id'), r.getAttribute('Target')]) : []);
  const pres = await xml('ppt/presentation.xml'), prel = relOf(await xml('ppt/_rels/presentation.xml.rels'));
  if (!pres) throw new Error('Tệp không phải PowerPoint (.pptx).');
  const files = [...pres.getElementsByTagName('p:sldId')].map(n => prel[n.getAttribute('r:id')]).filter(Boolean).map(t => at('ppt/', t));
  if (!files.length) throw new Error('Không tìm thấy slide nào trong tệp.');
  const txt = n => [...n.getElementsByTagName('a:t')].map(t => t.textContent).join('');
  const build = async (width, quality) => {
    for (const k of Object.keys(images)) if (/^s\d+_/.test(k)) delete images[k];
    const slides = [], skipped = [];
    for (let i = 0; i < files.length; i++) {
      const doc = await xml(files[i]); if (!doc) continue;
      const dir = files[i].replace(/[^/]+$/, ''), rels = relOf(await xml(dir + '_rels/' + files[i].split('/').pop() + '.rels'));
      let title = '', lines = [], n = 0;
      const walk = async node => {
        for (const c of node.children) {
          const nm = c.nodeName;
          if (nm === 'p:grpSp') await walk(c);
          else if (nm === 'p:sp') {
            const ph = c.getElementsByTagName('p:ph')[0], type = ph?.getAttribute('type') || '';
            const paras = [...c.getElementsByTagName('a:p')].map(p => {
              const t = [...p.childNodes].map(x => x.nodeName === 'a:br' ? '\n' : /^a:(r|fld)$/.test(x.nodeName) ? txt(x) : '').join('').trim();
              return { t, lvl: Number(p.getElementsByTagName('a:pPr')[0]?.getAttribute('lvl') || 0), nobullet: !!p.getElementsByTagName('a:buNone')[0] };
            }).filter(p => p.t);
            if (/^(title|ctrTitle)$/.test(type)) title = title || paras.map(p => p.t).join(' ');
            else for (const p of paras) lines.push('  '.repeat(p.lvl) + (ph && type !== 'subTitle' && !p.nobullet ? '• ' : '') + p.t);
          } else if (nm === 'p:graphicFrame') {
            for (const r of c.getElementsByTagName('a:tr')) lines.push([...r.getElementsByTagName('a:tc')].map(txt).join('  |  '));
          } else if (nm === 'p:pic') {
            const t = rels[c.getElementsByTagName('a:blip')[0]?.getAttribute('r:embed')], f = t && zip.file(at(dir, t));
            if (!f) continue;
            if (!/\.(png|jpe?g|gif|bmp|webp)$/i.test(f.name)) { skipped.push(i + 1); continue; }
            const url = URL.createObjectURL(await f.async('blob')), key = `s${i + 1}_${++n}`;
            try { images[key] = await shrink(url, width, quality); lines.push(`[[img:${key}]]`); } catch { skipped.push(i + 1); } finally { URL.revokeObjectURL(url); }
          }
        }
      };
      await walk(doc.getElementsByTagName('p:spTree')[0]);
      slides.push({ title, body: lines.join('\n') });
    }
    return { slides, skipped };
  };
  // Tệp lưu tối đa khoảng 900 KB: thu nhỏ dần hình cho đến khi vừa
  let res;
  for (const [w, q] of [[900, .72], [700, .65], [520, .55], [400, .45]]) {
    res = await build(w, q);
    if (JSON.stringify(images).length + JSON.stringify(res.slides).length < 760000) break;
  }
  res.big = JSON.stringify(images).length + JSON.stringify(res.slides).length >= 760000;
  return res;
}

// Word tự đánh chữ cái A, B, C, D cho danh sách (không phải chữ gõ): đọc kiểu đánh số và dấu gạch chân của chữ cái từ chính tệp
async function listInfo(file) {
  try {
    if (!window.JSZip) await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js');
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    const X = async p => { const f = zip.file(p); return f ? new DOMParser().parseFromString(await f.async('string'), 'application/xml') : null; };
    const [doc, num, sty] = [await X('word/document.xml'), await X('word/numbering.xml'), await X('word/styles.xml')];
    if (!doc) return null;
    const attr = (n, a) => n?.getAttribute(a), first = (n, t) => n?.getElementsByTagName(t)[0];
    const abs = {}, fmtOf = {};
    for (const a of num?.getElementsByTagName('w:abstractNum') || []) for (const l of a.getElementsByTagName('w:lvl')) abs[attr(a, 'w:abstractNumId') + '|' + attr(l, 'w:ilvl')] = attr(first(l, 'w:numFmt'), 'w:val');
    for (const n of num?.getElementsByTagName('w:num') || []) for (let k = 0; k < 9; k++) fmtOf[attr(n, 'w:numId') + '|' + k] = abs[attr(first(n, 'w:abstractNumId'), 'w:val') + '|' + k];
    const styleNum = {};
    for (const s of sty?.getElementsByTagName('w:style') || []) { const np = first(first(s, 'w:pPr'), 'w:numPr'); if (np) styleNum[attr(s, 'w:styleId')] = { id: attr(first(np, 'w:numId'), 'w:val'), lvl: attr(first(np, 'w:ilvl'), 'w:val') || '0' }; }
    const out = [];
    for (const p of doc.getElementsByTagName('w:p')) {
      const pPr = [...p.children].find(c => c.nodeName === 'w:pPr');
      const np = first(pPr, 'w:numPr'), st = styleNum[attr(first(pPr, 'w:pStyle'), 'w:val')];
      const id = np ? attr(first(np, 'w:numId'), 'w:val') : st?.id, lvl = (np && attr(first(np, 'w:ilvl'), 'w:val')) || st?.lvl || '0';
      if (!id || id === '0') continue;
      const rPr = [...(pPr?.children || [])].find(c => c.nodeName === 'w:rPr'), u = first(rPr, 'w:u');
      out.push({ fmt: fmtOf[id + '|' + lvl] || '', ul: !!u && attr(u, 'w:val') !== 'none' });
    }
    return out;
  } catch { return null; }
}

async function docxDom(file, images) {
  await lib('mammoth');
  // Đoạn văn thụt lề bằng thước của Word: đổi thành dấu cách để giữ thụt đầu dòng
  const transformDocument = mammoth.transforms.paragraph(p => {
    const spaces = Math.round(Number(p.indent?.start || 0) / 180);
    if (!(spaces > 0) || p.numbering) return p;
    return { ...p, children: [{ type: 'run', children: [{ type: 'text', value: ' '.repeat(Math.min(spaces, 24)) }] }, ...p.children] };
  });
  const r = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() }, { styleMap: ['u => u'], transformDocument });
  const doc = new DOMParser().parseFromString(r.value, 'text/html');
  let n = 0;
  for (const img of doc.querySelectorAll('img')) {
    while (images['h' + (++n)]);
    const k = 'h' + n;
    try { images[k] = await shrink(img.src); img.replaceWith(`[[img:${k}]]`); } catch { img.replaceWith('[hình không đọc được]'); }
  }
  // Danh sách Word tự đánh chữ cái: thêm lại "A.", "B." vào đầu dòng; chữ cái gạch chân (hoặc cả dòng gạch chân) là đáp án đúng
  const info = await listInfo(file), lis = [...doc.querySelectorAll('li')];
  if (info && info.length === lis.length) lis.forEach((li, i) => li._i = info[i]);
  for (const ol of doc.querySelectorAll('ol')) {
    const items = [...ol.children].filter(c => c.tagName === 'LI');
    if (!items.length) continue;
    const prev = ol.previousElementSibling?.textContent || '';
    const guess = !/Letter$/.test(items[0]._i?.fmt || '') && items.length >= 2 && items.length <= 4 && /^\s*Câu\s*\d+/i.test(prev) ? 'upperLetter' : '';
    items.forEach((li, k) => {
      const fmt = /Letter$/.test(li._i?.fmt || '') ? li._i.fmt : guess;
      if (!/Letter$/.test(fmt) || /^\s*\*?\s*[A-Da-d][.)]\s/.test(li.textContent)) return;
      const whole = [...li.querySelectorAll('u')].some(u => u.textContent.trim() && u.textContent.trim() === li.textContent.trim());
      const upper = fmt === 'upperLetter';
      li.prepend((li._i?.ul || whole ? '*' : '') + (upper ? 'ABCDEFGH'[k] + '. ' : 'abcdefgh'[k] + ') '));
    });
  }
  // Phương án được gạch chân nghĩa là đáp án đúng
  for (const u of doc.querySelectorAll('u')) {
    const p = u.closest('p,li,td') || u.parentElement, before = document.createRange();
    before.setStart(p, 0); before.setEndBefore(u);
    const pre = before.toString(), t = u.textContent;
    const direct = /^\s*[A-Da-d]\s*([.)]|$)/.test(t) && (!pre.trim() || /\s$/.test(pre));
    if (direct) u.prepend('*');
  }
  // Xuống dòng mềm (Shift+Enter)
  for (const br of doc.querySelectorAll('br')) br.replaceWith('\n');
  return doc.body;
}
const linesOf = nodes => { const box = document.createElement('div'); box.append(...nodes.map(n => n.cloneNode(true))); return [...box.querySelectorAll('p,li,h1,h2,h3,h4')].map(p => p.textContent).join('\n'); };
const readDocx = async (file, images) => linesOf([...(await docxDom(file, images)).children]);

// Một tệp gồm hai phần: kiến thức (giữ nguyên trình bày) và luyện tập (đọc thành câu hỏi)
async function readLessonFile(file, images) {
  const nodes = [...(await docxDom(file, images)).children];
  let at = nodes.findIndex(n => PRACTICE_HEAD.test(n.textContent));
  if (at < 0) at = nodes.findIndex(n => /^\s*(PHẦN\s+I(?![IVX])|Câu\s*1\b)/i.test(n.textContent));
  if (at < 0) at = nodes.length; // tệp chỉ có kiến thức
  // Bỏ dấu * đánh dấu gạch chân trong phần lý thuyết (nếu có)
  const theory = nodes.slice(0, at).map(n => { const c = n.cloneNode(true); c.querySelectorAll('u').forEach(u => { if (u.firstChild?.textContent === '*') u.firstChild.remove(); }); return c.outerHTML; }).join('');
  const rest = linesOf(nodes.slice(at)), parsed = parseExam(rest);
  return { html: theory, quiz: parsed.questions, errors: parsed.errors, points: sectionPoints(rest, parsed.questions) };
}

// Sửa từng câu hỏi luyện tập: nội dung, phương án, đáp án đúng, giải thích
function quizEditor(box, getQuiz, onEdit) {
  const L = 'ABCDEFGH', l2 = 'abcdefgh', val = v => esc(v ?? '');
  const card = (q, i) => `<div class="card qe" data-i="${i}"><div class="qh"><b>Câu ${i + 1}</b> <span class="muted">${q.type === 'mc' ? 'Phần I · nhiều phương án' : q.type === 'tf' ? 'Phần II · Đúng/Sai' : 'Phần III · trả lời ngắn'}</span><button type="button" class="red qdel">Xoá câu</button></div>
    <label>Nội dung câu hỏi<textarea class="qq">${val(q.q)}</textarea></label>
    ${q.type === 'mc' ? q.opts.map((o, k) => `<div class="qo"><label class="rad"><input type="radio" name="ans${i}" value="${k}" ${q.ans === k ? 'checked' : ''}> ${L[k]} (đáp án đúng)</label><input class="qopt" data-k="${k}" value="${val(o)}"></div>`).join('') + `<button type="button" class="alt qaddopt">+ Phương án</button><button type="button" class="alt qdelopt" ${q.opts.length <= 2 ? 'disabled' : ''}>− Bớt phương án</button>`
    : q.type === 'tf' ? q.items.map((o, k) => `<div class="qo"><b>${l2[k]})</b> <input class="qit" data-k="${k}" value="${val(o.t)}"><select class="qv" data-k="${k}"><option value="1" ${o.v ? 'selected' : ''}>Đúng</option><option value="0" ${o.v ? '' : 'selected'}>Sai</option></select><input class="qie" data-k="${k}" placeholder="Giải thích ý này (không bắt buộc)" value="${val(o.ex)}"></div>`).join('')
    : `<label>Đáp án (nhiều đáp án chấp nhận thì cách nhau dấu |)<input class="qa" value="${val(q.ans)}"></label>`}
    <label>Giải thích (hiện sau khi học sinh nộp bài)<textarea class="qx">${val(q.explain)}</textarea></label></div>`;
  const draw = () => { box.innerHTML = getQuiz().map(card).join('') + `<p><b>Thêm câu:</b> <button type="button" class="alt qadd" data-t="mc">+ Nhiều phương án</button><button type="button" class="alt qadd" data-t="tf">+ Đúng/Sai</button><button type="button" class="alt qadd" data-t="sa">+ Trả lời ngắn</button></p>`; };
  box.oninput = box.onchange = e => {
    const c = e.target.closest('.qe'); if (!c) return;
    const q = getQuiz()[+c.dataset.i], t = e.target, k = +t.dataset.k, cl = t.classList;
    if (cl.contains('qq')) q.q = t.value;
    else if (cl.contains('qopt')) q.opts[k] = t.value;
    else if (t.type === 'radio') q.ans = +t.value;
    else if (cl.contains('qit')) q.items[k].t = t.value;
    else if (cl.contains('qv')) q.items[k].v = t.value === '1';
    else if (cl.contains('qie')) { if (t.value.trim()) q.items[k].ex = t.value; else delete q.items[k].ex; }
    else if (cl.contains('qa')) q.ans = t.value;
    else if (cl.contains('qx')) { if (t.value.trim()) q.explain = t.value; else delete q.explain; }
    onEdit();
  };
  box.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    const quiz = getQuiz(), c = b.closest('.qe'), q = c && quiz[+c.dataset.i];
    if (b.classList.contains('qdel') && confirm('Xoá câu này? Các bài học sinh đã làm sẽ được chấm lại không tính câu này.')) quiz.splice(+c.dataset.i, 1);
    else if (b.classList.contains('qaddopt')) { if (q.opts.length < 8) q.opts.push(''); }
    else if (b.classList.contains('qdelopt')) { if (q.opts.length > 2) { q.opts.pop(); if (q.ans >= q.opts.length) q.ans = 0; } }
    else if (b.classList.contains('qadd')) quiz.push({ mc: { type: 'mc', q: '', opts: ['', '', '', ''], ans: 0 }, tf: { type: 'tf', q: '', items: [0, 1, 2, 3].map(() => ({ t: '', v: true })) }, sa: { type: 'sa', q: '', ans: '' } }[b.dataset.t]);
    else return;
    draw(); onEdit();
  };
  draw();
}

function quizView(quiz, images) {
  return quiz.map((q, i) => `<div class="card"><p class="q"><b>Câu ${i + 1}.</b> ${rich(q.q, images)}</p>${q.type === 'mc' ? q.opts.map((o, k) => `<div class="opt ${k === q.ans ? 'ok' : ''}">${'ABCD'[k]}. ${rich(o, images)}</div>`).join('')
    : q.type === 'tf' ? q.items.map((o, k) => `<div class="opt ${o.v ? 'ok' : 'bad'}">${'abcd'[k]}) ${rich(o.t, images)} — <i>${o.v ? 'Đúng' : 'Sai'}</i></div>${explainHtml(o.ex, images)}`).join('')
    : `<div class="opt ok">Đáp án: ${esc(q.ans)}</div>`}${explainHtml(q.explain, images)}</div>`).join('');
}

// Điểm cả câu Phần II khi đúng 1/2/3/4 ý (giống máy chủ): đề cũ chưa nhập thì suy từ điểm câu
function tfT(x) { const t = x.tfPts; if (Array.isArray(t) && t.length === 4) return t; const f = Number(x.points?.tf ?? 1); return (x.tfMode === 'official' ? [.1, .25, .5, 1] : [.25, .5, .75, 1]).map(r => +(f * r).toFixed(4)); }
function edit(e) {
  clearInterval(poll);
  const x = e || { mode: 'exam', duration: 45, classes: [], shuffleQ: true, shuffleA: true, monitor: true, allowPhone: true, lobby: true, showAnswers: 'all', points: { mc: .25, tf: 1, sa: .25 }, images: {} };
  let images = { ...x.images };
  const pick = x.pick || {};
  const local = t => t ? new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
  const opt = (v, cur, label) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${label}</option>`;
  const chk = (id, on, label) => `<label><input type="checkbox" id="${id}" ${on ? 'checked' : ''}>${label}</label>`;
  app.innerHTML = `<div class="card"><h2>${e ? 'Sửa đề' : 'Tạo đề mới'}</h2><div class="grid">
    <label>Tên đề<input id="title" value="${esc(x.title || '')}"></label><label>Môn<input id="subject" list="sj" value="${esc(x.subject || '')}"><datalist id="sj">${(data.catalog || []).map(m => `<option value="${esc(m)}">`).join('')}</datalist></label>${groupSelects(x)}
    ${compSel(x)}
    <label>Loại<select id="mode">${opt('exam', x.mode, 'Kiểm tra')}${opt('practice', x.mode, 'Ôn tập (làm nhiều lần, xem đáp án)')}</select></label>
    <label>Thời gian (phút, 0 = không giới hạn)<input type="number" min="0" id="duration" value="${x.duration}"></label>
    <label>Xem đáp án<select id="showAnswers">${opt('now', x.showAnswers, 'Cho xem ngay khi nộp')}${opt('never', x.showAnswers, 'Không cho xem')}${opt('all', x.showAnswers, 'Cho xem khi tất cả thi xong')}</select></label>
    <label>Mở lúc (bỏ trống nếu không hẹn)<input type="datetime-local" id="opensAt" value="${local(x.opensAt)}"></label>
    <label>Đóng lúc<input type="datetime-local" id="closesAt" value="${local(x.closesAt)}"></label>
    <label>Điểm mỗi câu Phần I<input type="number" step="0.05" id="pmc" value="${x.points.mc}"></label>
    <label>Điểm mỗi câu Phần III (Toán: 0.5)<input type="number" step="0.05" id="psa" value="${x.points.sa}"></label></div>
    <p><b>Điểm Phần II</b> <span class="muted">(điểm của cả câu có 4 ý, tuỳ theo số ý học sinh trả lời đúng)</span></p><div class="grid">
    ${[1, 2, 3, 4].map(k => `<label>Đúng ${k} ý<input type="number" min="0" step="0.05" id="tf${k}" value="${tfT(x)[k - 1]}"></label>`).join('')}</div>
    <p class="muted">Điền nhanh theo điểm đúng 4 ý: <button type="button" class="alt" id="tfEven">Chia đều (25-50-75-100%)</button> <button type="button" class="alt" id="tf25">Thang 2025 (10-25-50-100%)</button></p>
    <p><b>Số câu mỗi học sinh làm</b> <span class="muted">(rút ngẫu nhiên từ ngân hàng đề; để trống = lấy tất cả, 0 = bỏ phần đó)</span></p><div class="grid">
    ${[['mc', 'I'], ['tf', 'II'], ['sa', 'III']].map(([t, r]) => `<label>Số câu Phần ${r}<input type="number" min="0" step="1" id="n${t}" value="${pick[t] ?? ''}" placeholder="Tất cả"></label>`).join('')}
    <label>Rời màn hình mấy lần thì tự thu bài (0 = không thu)<input type="number" min="0" step="1" id="maxVio" value="${x.maxViolations ?? 2}"></label>
    <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="tabKick" ${x.tabKick ? 'checked' : ''}> Chuyển sang tab/cửa sổ trình duyệt khác thì thu bài ngay</label></div>
    <p><b>Lớp được thi</b> (không chọn = tất cả)<br>${Object.keys(data.classes).map(c => `<label style="display:inline;margin-right:14px"><input type="checkbox" class="cl" value="${esc(c)}" ${x.classes.includes(c) ? 'checked' : ''}>${esc(c)}</label>`).join('') || '<span class="muted">Chưa có lớp.</span>'}</p>
    <div class="grid">${chk('shuffleQ', x.shuffleQ, 'Đảo thứ tự câu')}${chk('shuffleA', x.shuffleA, 'Đảo phương án và ý a, b, c, d')}${chk('monitor', x.monitor, 'Giám sát màn hình')}${chk('allowPhone', x.allowPhone !== false, 'Cho phép thi trên điện thoại (chỉ ghi số lần rời màn hình)')}</div></div>
    <div class="card"><h3>Nội dung đề</h3><p class="muted">Tải file Word (.docx) hoặc dán văn bản. Đáp án đúng: gạch chân chữ cái A/B/C/D trong Word, hoặc thêm dấu * phía trước, hoặc dòng "Đáp án: B". Công thức gõ dạng $...$ (LaTeX); công thức Equation của Word cần đổi sang LaTeX hoặc chụp thành ảnh.</p>
    <input type="file" id="file" accept=".docx,.txt"><textarea id="text" placeholder="${esc(SAMPLE)}">${e ? esc(toText(e)) : ''}</textarea>
    <button class="alt" id="prev">Xem trước</button><button id="save">Lưu đề</button><button class="alt" id="sample">Chèn đề mẫu</button><div id="preview"></div></div>`;
  $('#sample').onclick = () => $('#text').value = SAMPLE;
  $('#file').onchange = guard(async ev => {
    const f = ev.target.files[0]; if (!f) return;
    images = {};
    $('#text').value = f.name.endsWith('.docx') ? await readDocx(f, images) : await f.text();
    preview();
  });
  const preview = () => {
    const p = parseExam($('#text').value);
    const n = t => p.questions.filter(q => q.type === t).length;
    const draw = ['mc', 'tf', 'sa'].map(t => { const w = $('#n' + t).value; return w === '' ? n(t) : Math.min(Math.floor(Number(w)), n(t)); });
    const short = ['mc', 'tf', 'sa'].map((t, i) => Number($('#n' + t).value) > n(t) ? `Phần ${'I'.repeat(i + 1)} chỉ có ${n(t)} câu hợp lệ nên sẽ lấy ${n(t)} câu.` : '').filter(Boolean);
    $('#preview').innerHTML = `<p><b>Ngân hàng: ${p.questions.length} câu hợp lệ</b> (Phần I: ${n('mc')}, Phần II: ${n('tf')}, Phần III: ${n('sa')})<br>
      <b>Mỗi học sinh làm: ${draw[0] + draw[1] + draw[2]} câu</b> (Phần I: ${draw[0]}, Phần II: ${draw[1]}, Phần III: ${draw[2]})</p>${short.map(m => `<p class="muted">${m}</p>`).join('')}
      ${p.errors.length ? `<details class="err"><summary>Bỏ qua ${p.errors.length} câu lỗi (bấm để xem)</summary>${p.errors.map(m => `<div>${esc(m)}</div>`).join('')}</details>` : ''}` +
      quizView(p.questions, images);
    mathify($('#preview'));
    return p;
  };
  $('#prev').onclick = preview;
  const fillTf = r => { const m = Number($('#tf4').value) || 1; r.forEach((v, k) => $('#tf' + (k + 1)).value = +(m * v).toFixed(4)); };
  $('#tfEven').onclick = () => fillTf([.25, .5, .75, 1]); $('#tf25').onclick = () => fillTf([.1, .25, .5, 1]);
  for (const t of ['mc', 'tf', 'sa']) $('#n' + t).onchange = () => $('#text').value && preview();
  $('#save').onclick = guard(async () => {
    const p = preview();
    if (!p.questions.length) return alert('Chưa có câu hỏi hợp lệ.');
    if (p.errors.length && !confirm(`Có ${p.errors.length} câu lỗi sẽ KHÔNG được lưu vào đề:\n\n${p.errors.slice(0, 8).join('\n')}${p.errors.length > 8 ? '\n…' : ''}\n\nVẫn lưu ${p.questions.length} câu hợp lệ?`)) return;
    const used = JSON.stringify(p.questions), time = id => $(id).value ? new Date($(id).value).getTime() : 0;
    const exam = { id: x.id, program: $('#program').value, grade: $('#grade').value, title: $('#title').value, subject: $('#subject').value, mode: $('#mode').value, duration: $('#duration').value,
      showAnswers: $('#showAnswers').value, opensAt: time('#opensAt'), closesAt: time('#closesAt'),
      pick: { mc: $('#nmc').value, tf: $('#ntf').value, sa: $('#nsa').value }, maxViolations: $('#maxVio').value, tabKick: $('#tabKick').checked, comps: compRead(),
      points: { mc: $('#pmc').value, tf: $('#tf4').value, sa: $('#psa').value }, tfPts: [1, 2, 3, 4].map(k => $('#tf' + k).value), classes: [...document.querySelectorAll('.cl:checked')].map(c => c.value),
      shuffleQ: $('#shuffleQ').checked, shuffleA: $('#shuffleA').checked, monitor: $('#monitor').checked, allowPhone: $('#allowPhone').checked, lobby: x.lobby !== false, open: !!x.open,
      questions: p.questions, images: Object.fromEntries(Object.entries(images).filter(([k]) => used.includes(`[[img:${k}]]`))) };
    if (JSON.stringify(exam).length > 900000) return alert('Đề quá nặng (nhiều ảnh). Hãy giảm số ảnh hoặc tách đề.');
    const sv = await call('saveExam', { exam }); await home();
    if (sv.rescored?.total) alert(`Đã lưu. Chấm lại ${sv.rescored.total} bài đã nộp: ${sv.rescored.changed} bài đổi điểm.`);
  });
}

// Đọc Excel: tự tìm các cột "Mã", "Họ và tên" (hoặc Họ đệm + Tên), "Lớp"
function readRoster(wb) {
  const out = {};
  for (const sn of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: false, defval: '' });
    const low = v => String(v).normalize('NFC').trim().toLowerCase();
    const h = rows.findIndex(r => r.some(c => /họ.*tên|^tên$/.test(low(c))));
    if (h < 0) continue;
    const head = rows[h].map(low), col = re => head.findIndex(c => re.test(c));
    let name = col(/họ.*(và|&).*tên|họ tên/); const code = col(/^mã|mã h|số báo danh|sbd/), cls = col(/^lớp/);
    const last = col(/^họ( và tên)? đệm$|^họ$/), first = col(/^tên$/);
    if (name < 0 && first >= 0 && last < 0) name = first;
    for (const r of rows.slice(h + 1)) {
      const full = (name >= 0 ? r[name] : `${r[last] ?? ''} ${r[first] ?? ''}`).trim();
      if (!full) continue;
      const c = String(cls >= 0 && r[cls] ? r[cls] : sn).trim();
      (out[c] = out[c] || []).push({ code: code >= 0 ? String(r[code]).trim() : '', name: full });
    }
  }
  return out;
}

const subjPicker = (id, sel = []) => `<div class="subj" id="${id}">${(data.catalog || []).map(m => `<label class="chk"><input type="checkbox" value="${esc(m)}" ${sel.includes(m) ? 'checked' : ''}> ${esc(m)}</label>`).join('') || '<span class="muted">Chưa có môn nào, hãy thêm môn mới ở ô bên dưới.</span>'}<input class="newsub" placeholder="Thêm môn mới (nhiều môn cách nhau dấu phẩy)"></div>`;
const pickedSubj = el => [...el.querySelectorAll('input[type=checkbox]:checked')].map(i => i.value).concat(el.querySelector('.newsub').value.split(',')).map(x => x.trim()).filter(Boolean);
async function classes() {
  await load();
  app.innerHTML = `<div class="card"><h3>Nhập danh sách từ Excel</h3><p class="muted">Cột: Mã HS, Họ và tên, Lớp. Nếu không có cột Lớp thì tên sheet là tên lớp. Lớp trùng tên sẽ được thay danh sách mới.</p>
    <p><b>Môn học gán cho các lớp vừa nhập</b> <span class="muted">(học sinh chỉ học được các môn này; không chọn thì giữ nguyên môn đã gán)</span></p>${subjPicker('impSubj')}
    <input type="file" id="xl" accept=".xlsx,.xls,.csv"><button class="alt" id="tpl">Tải file mẫu</button></div>` +
    Object.entries(data.classes).map(([c, l]) => `<details class="card"><summary><b>${esc(c)}</b> — ${l.length} học sinh · ${(data.csubj[c] || []).length ? 'Môn: ' + esc(data.csubj[c].join(', ')) : '<span class="err">⚠ Chưa gán môn, học sinh chưa vào học được</span>'}</summary>
      <div class="card"><b>Môn học của lớp ${esc(c)}</b>${subjPicker('sj_' + esc(c).replace(/\W/g, '_'), data.csubj[c] || [])}<button data-sub="${esc(c)}">Lưu môn học</button></div><table><tr><th>Mã</th><th>Họ và tên</th></tr>${l.map(s => `<tr><td>${esc(s.code)}</td><td>${esc(s.name)}</td></tr>`).join('')}</table>${data.admin ? `<button class="red" data-del="${esc(c)}">Xoá lớp</button>` : ''}</details>`).join('');
  $('#tpl').onclick = () => sheet([{ 'Mã HS': 'HS001', 'Họ và tên': 'Nguyễn Văn An', 'Lớp': '12A1' }, { 'Mã HS': 'HS002', 'Họ và tên': 'Trần Thị Bình', 'Lớp': '12A1' }], 'mau-danh-sach.xlsx');
  $('#xl').onchange = guard(async e => {
    await lib('xlsx');
    const found = readRoster(XLSX.read(await e.target.files[0].arrayBuffer()));
    const names = Object.keys(found);
    if (!names.length) return alert('Không tìm thấy cột "Họ và tên".');
    if (!data.admin && names.some(c => !data.classes[c])) return alert('Thầy/cô chỉ nhập được danh sách của lớp mình phụ trách: ' + Object.keys(data.classes).join(', '));
    if (!confirm('Nhập: ' + names.map(c => `${c} (${found[c].length} HS)`).join(', ') + '?')) return;
    const subs = pickedSubj($('#impSubj'));
    for (const c of names) { await call('saveClass', { cls: c, students: found[c] }); if (subs.length) await call('saveClassSubjects', { cls: c, subjects: subs }); }
    await classes();
  });
  app.querySelectorAll('[data-sub]').forEach(b => b.onclick = guard(async () => {
    const r = await call('saveClassSubjects', { cls: b.dataset.sub, subjects: pickedSubj(b.parentElement.querySelector('.subj')) });
    alert(r.subjects.length ? 'Đã lưu. Lớp ' + b.dataset.sub + ' học: ' + r.subjects.join(', ') : 'Lớp ' + b.dataset.sub + ' chưa có môn nào nên học sinh chưa vào học được.'); await classes();
  }));
  app.querySelectorAll('[data-del]').forEach(b => b.onclick = guard(async () => { if (confirm('Xoá lớp ' + b.dataset.del + '?')) { await call('deleteClass', { cls: b.dataset.del }); await classes(); } }));
}

async function results(id) {
  clearInterval(poll);
  const exam = data.exams.find(e => e.id === id);
  app.innerHTML = `<div class="card"><h2>${esc(exam.title)}</h2><button id="ref">Làm mới</button><select id="pdfCls" style="width:auto"><option value="">Tất cả các lớp</option></select><button id="pdfAll">Lưu PDF bài làm</button><button class="alt" id="exp">Xuất Excel</button>${exam.kind === 'code' ? '<button id="gradeP">Chấm bài chờ chấm</button><button class="alt" id="gradeAll">Chấm lại tất cả (khi đổi bộ test)</button><button class="alt" id="zipCode">📦 Tải code (zip)</button><button id="subList">📋 Danh sách nộp bài</button><button class="alt" id="subRank">🏆 Bảng xếp hạng</button><span class="muted" id="gradeMsg"></span>' : ''}<button class="red" id="clr">Xoá toàn bộ kết quả</button><div id="queue"></div><p class="muted" id="sum"></p><div id="tbl"></div></div>
    <div class="card hide"><h3>Màn hình đang thi (ảnh mới sau khoảng 45 giây)</h3><p><button class="alt" id="pgPrev">← Trang trước</button> <b id="pgInfo"></b> <button class="alt" id="pgNext">Trang sau →</button></p><div class="shots" id="shots"></div></div>`;
  let rows = [], busy = false, page = 0;
  const turn = d => guard(async () => { page += d; await refresh(); });
  const refresh = async () => {
    if (busy || !$('#tbl')) return;
    busy = true;
    try {
      const got = await call('results', { id });
      const q = $('#queue');
      q.innerHTML = got.waiting ? `<p><b>⏳ Phòng chờ: ${got.queue.length} em</b> ${got.opensAt ? '· tự bắt đầu lúc ' + when(got.opensAt) : ''} <button class="red" id="go">▶ Bắt đầu thi ngay</button></p><p class="muted">${got.queue.map(w => esc(`${w.name} (${w.cls})`)).join(', ')}</p>` : '';
      if (got.waiting) $('#go').onclick = guard(async () => { if (confirm(`Cho ${got.queue.length} em đang chờ bắt đầu ngay?`)) { await call('startNow', { id }); await refresh(); } });
      clearInterval(poll); poll = setInterval(() => { if (!document.hidden) refresh().catch(() => {}); }, got.waiting ? 10000 : 45000); // không tải khi tab bị ẩn
      rows = got.rows.sort((a, b) => a.cls.localeCompare(b.cls) || a.name.localeCompare(b.name, 'vi')); window.__probs = got.probs; window.__rowIds = rows.filter(r => r.submittedAt).map(r => r.id);
      // Danh sách lớp có bài đã nộp, giữ nguyên lớp đang chọn
      const picked = $('#pdfCls').value;
      const withPapers = [...new Set(rows.filter(r => r.submittedAt).map(r => r.cls))].sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
      if (document.activeElement !== $('#pdfCls')) {
        $('#pdfCls').innerHTML = '<option value="">Tất cả các lớp</option>' + withPapers.map(c => `<option value="${esc(c)}">Lớp ${esc(c)} (${rows.filter(r => r.submittedAt && r.cls === c).length} bài)</option>`).join('');
        $('#pdfCls').value = withPapers.includes(picked) ? picked : '';
      }
      const roster = Object.entries(data.classes).filter(([c]) => !exam.classes.length || exam.classes.includes(c)).flatMap(([c, l]) => l.map(s => ({ ...s, cls: c })));
      const missing = roster.filter(s => !rows.some(r => r.cls === s.cls && r.code === s.code));
      if (exam.kind === 'code' && rows.some(r => r.pending && r.submittedAt)) setTimeout(() => window.__autoGrade?.(), 0);
      $('#sum').textContent = `Đã nộp ${rows.filter(r => r.submittedAt).length} · Đang làm ${rows.filter(r => !r.submittedAt).length} · Chưa vào ${missing.length}` + (missing.length && missing.length <= 30 ? ': ' + missing.map(s => `${s.name} (${s.cls})`).join(', ') : '');
      $('#tbl').innerHTML = `<table><tr><th>Lớp</th><th>Mã</th><th>Họ tên</th><th>Đã làm</th><th>Điểm</th>${got.probs ? got.probs.map((p, i) => `<th title="${esc(p.title)} (tối đa ${p.max})">B${i + 1}<br><small>/${p.max}</small></th>`).join('') : ''}${exam.kind === 'code' ? '<th>Test đúng</th><th>Test sai</th><th>Giờ chấm</th>' : ''}<th>Rời màn hình</th><th>Thời gian rời</th><th>Máy</th><th></th></tr>${rows.map(r => `<tr><td>${esc(r.cls)}</td><td>${esc(r.code)}</td><td>${esc(r.name)}</td><td>${r.answered}/${r.total}</td><td>${r.score ?? (r.provScore != null ? `<span class="muted" title="Điểm tạm tính từ các bài đã nộp, chưa phải điểm cuối">${r.provScore} (tạm)</span>` : 'đang làm')}${r.edited ? ' <i title="Giáo viên đã chỉnh sửa">✏️</i>' : ''}</td>${got.probs ? got.probs.map((p, i) => `<td${r.submittedAt ? '' : ' class="muted"'}>${r.pscores?.[i] ?? '–'}</td>`).join('') : ''}${exam.kind === 'code' ? `<td>${r.ok ?? ''}</td><td>${r.bad ?? ''}</td><td>${r.gradedAt ? new Date(r.gradedAt).toLocaleString('vi-VN') : r.pending ? `<span title="${esc(r.gradeErr || 'đang chờ tới lượt chấm')}">chờ chấm${r.gradeErr ? ' ⚠️' : ''}</span>` : ''}</td>` : ''}<td class="${r.violations ? 'err' : ''}">${r.violations}${r.reason === 'violation' ? ' ⛔ đã thu' : ''}</td><td class="${r.awayMs ? 'err' : ''}">${r.awayMs ? fmtAway(r.awayMs) : ''}</td><td>${r.phone ? '📱 ' : '💻 '}${esc(r.device)}</td>
        <td>${r.submittedAt ? `<button data-v="${r.id}">Xem / Sửa</button>${exam.kind === 'code' ? '' : `<button data-p="${r.id}">PDF</button>`}` : `<button data-f="${r.id}">Thu bài</button>`}<button class="alt" data-r="${r.id}">Cho thi lại${r.retakes ? ` (đã ${r.retakes} lần)` : ''}</button></td></tr>`).join('')}</table>`;
      $('#tbl').querySelectorAll('[data-v]').forEach(b => b.onclick = guard(() => paper(id, b.dataset.v)));
      $('#tbl').querySelectorAll('[data-p]').forEach(b => b.onclick = guard(() => { const r = rows.find(x => x.id === b.dataset.p); return printPapers(id, [b.dataset.p], '', r ? r.cls + ' - ' + r.name + ' - ' + exam.title : ''); }));
      $('#tbl').querySelectorAll('[data-f]').forEach(b => b.onclick = guard(async () => { await call('forceSubmit', { id, attemptId: b.dataset.f }); await refresh(); }));
      $('#tbl').querySelectorAll('[data-r]').forEach(b => b.onclick = guard(async () => { if (confirm('Xoá bài này và cho thi lại?')) { await call('allowRetake', { id, attemptId: b.dataset.r }); await refresh(); } }));
      const all = rows.filter(r => !r.submittedAt), pages = Math.max(1, Math.ceil(all.length / 30));
      page = Math.min(Math.max(page, 0), pages - 1);
      const doing = all.slice(page * 30, page * 30 + 30);
      $('#pgInfo').textContent = `Trang ${page + 1}/${pages} — ${all.length} em đang thi`;
      if (false) { // đã tắt chụp ảnh màn hình
        const { images } = await call('snapshots', { id, ids: doing.map(r => r.id) });
        $('#shots').innerHTML = doing.map(r => `<figure>${/^data:image\/jpeg;base64,[\w+/=]+$/.test(images[r.id] || '') ? `<img src="${images[r.id]}">` : `<div class="opt">${r.phone ? '📱 Thi bằng điện thoại' : 'Chưa có hình'}<br>Rời màn hình: ${Number(r.violations)} lần</div>`}<figcaption>${esc(r.name)} — ${esc(r.cls)}</figcaption></figure>`).join('');
        $('#shots').querySelectorAll('img').forEach(i => i.onclick = () => i.classList.toggle('big'));
      }
    } finally { busy = false; }
  };
  $('#ref').onclick = guard(refresh);
  if ($('#subList')) { $('#subList').onclick = guard(() => submissionsPage(id, exam, 'list')); $('#subRank').onclick = guard(() => submissionsPage(id, exam, 'rank')); }
  if ($('#zipCode')) $('#zipCode').onclick = guard(() => zipCode(id, $('#pdfCls').value, rows, exam));
  $('#pdfAll').onclick = guard(async () => {
    const cls = $('#pdfCls').value, given = n => n.split(' ').pop();
    const done = rows.filter(r => r.submittedAt && (!cls || r.cls === cls)).sort((a, b) => a.cls.localeCompare(b.cls, 'vi', { numeric: true })
      || given(a.name).localeCompare(given(b.name), 'vi') || a.name.localeCompare(b.name, 'vi')).map(r => r.id);
    if (!done.length) return alert('Chưa có bài nào đã nộp.');
    await printPapers(id, done, cls);
  });
  $('#pgPrev').onclick = turn(-1); $('#pgNext').onclick = turn(1);
  $('#exp').onclick = guard(async () => exportResults(rows));
  if (exam.kind === 'code') {
    $('#pdfCls').classList.add('hide'); $('#pdfAll').classList.add('hide');
    const grade = all => guard(async () => { if (all && !confirm('Chấm lại toàn bộ bài đã nộp bằng bộ test hiện tại? Điểm sửa tay sẽ bị thay bằng điểm máy chấm.')) return; await gradeLoop(id, all, m => $('#gradeMsg').textContent = m); $('#gradeMsg').textContent = 'Đã chấm xong.'; await refresh(); });
    $('#gradeP').onclick = grade(false); $('#gradeAll').onclick = grade(true);
  }
  // Bài chờ chấm được tự động chấm khi trang kết quả đang mở (thầy/cô không phải bấm nút)
  let autoOn = false;
  async function autoGrade() {
    if (autoOn || exam.kind !== 'code') return; autoOn = true;
    try {
      for (let n = 0; n < 400 && document.body.contains($('#gradeMsg')); n++) {
        let r; try { r = await call('gradeCode', { id }); } catch (e) { if ($('#gradeMsg')) $('#gradeMsg').textContent = 'Máy chấm phản hồi chậm (' + e.message + '). Tự thử lại…'; await new Promise(ok => setTimeout(ok, 8000)); continue; }
        $('#gradeMsg').textContent = r.left ? (r.failed ? `Máy chấm đang bận (${r.err}). Tự chấm lại… còn ${r.left} bài` : `Đang tự chấm… còn ${r.left} bài`) : 'Đã chấm xong.';
        await refresh().catch(() => {});
        if (!r.left) break;
        if (r.failed && !r.done && !r.progress) await new Promise(ok => setTimeout(ok, 8000));
      }
    } catch (e) { if ($('#gradeMsg')) $('#gradeMsg').textContent = 'Tự chấm tạm dừng: ' + e.message; } finally { autoOn = false; }
  }
  window.__autoGrade = autoGrade;
  $('#clr').onclick = guard(async () => { if (confirm('Xoá toàn bộ bài làm của đề này?')) { await call('clearResults', { id }); await refresh(); } });
  await refresh();
}

async function lessons() {
  await load();
  const { lessons: list } = await call('lessons');
  app.innerHTML = '<button id="new">+ Thêm tài liệu</button><button class="alt" id="stat">📊 Thống kê học tập</button>' + (list.map(l => `<div class="card"><b>${l.topic === 'ai' ? '🤖 ' : ''}${esc(l.title)}</b>
    <div class="muted">${l.topic === 'ai' ? 'Học AI' : esc(groupName(l))}${l.slideCount ? ' · 🎞 ' + l.slideCount + ' slide' : ''} · ${esc(l.subject)} · ${l.published ? '🟢 Học sinh đang xem được' : '⚪ Đang ẩn'}</div>
    <div data-id="${l.id}"><button data-a="edit" class="alt">Sửa</button><button data-a="del" class="red">Xoá</button></div></div>`).join('') || '<p class="muted">Chưa có tài liệu nào.</p>');
  $('#new').onclick = () => editLesson();
  $('#stat').onclick = guard(lessonStats);
  app.querySelectorAll('[data-a]').forEach(b => b.onclick = guard(async () => {
    const id = b.parentElement.dataset.id;
    if (b.dataset.a === 'edit') editLesson((await call('getLesson', { id })).lesson);
    else if (confirm('Xoá tài liệu này?')) { await call('deleteLesson', { id }); await lessons(); }
  }));
}

function editLesson(x = { published: true, classes: [], images: {}, videos: [], text: '' }) {
  const images = { ...x.images };
  let html = x.html || '', quiz = x.quiz || [], points = x.points, errors = [], slides = x.slides || [];
  app.innerHTML = `<div class="card"><h2>${x.id ? 'Sửa tài liệu' : 'Thêm tài liệu ôn tập'}</h2><div class="grid">
    <label>Tên bài<input id="title" value="${esc(x.title || '')}"></label><label>Môn<input id="subject" list="sj" value="${esc(x.subject || '')}"><datalist id="sj">${(data.catalog || []).map(m => `<option value="${esc(m)}">`).join('')}</datalist></label>
    <label>Mục hiển thị cho học sinh<select id="topic"><option value="">Ôn tập (theo chương trình, khối)</option><option value="ai" ${x.topic === 'ai' ? 'selected' : ''}>🤖 Học AI</option></select></label>${compSel(x)}${groupSelects(x)}</div>
    <div class="card"><h3>🎞 Bài giảng trình chiếu (PowerPoint .ppt / .pptx)</h3>
    <p class="muted">Bài giảng được chiếu <b>đúng như tệp gốc</b> (giữ hiệu ứng, chuyển slide, âm thanh) bằng PowerPoint trực tuyến. Có 3 cách, chỉ cần làm một:<br>
    <b>1. Bài giảng chạy ngay trên trang web (nên dùng):</b> gửi tệp .ppt/.pptx cho Claude, bài được chuyển thành ảnh từng slide và đặt vào thư mục <code>public/bai-giang</code>. Ở đây chỉ cần gõ <b>tên bài</b>, ví dụ <code>bai-a1-du-lieu-thong-tin</code>. Học sinh xem trong trang với nút Lùi, Tiến, Toàn màn hình, Thoát (không hiện thanh của Google). Hiệu ứng động không có.<br><b>2. Liên kết Google Trình chiếu:</b> mở bài trong Google Slides → Tệp → Chia sẻ → "Bất kỳ ai có đường liên kết đều xem được" → dán liên kết.<br>
    <b>3. OneDrive / PowerPoint trực tuyến:</b> Tệp → Chia sẻ → Nhúng → dán đường link (hoặc cả đoạn mã nhúng).</p>
    <label>Tên tệp hoặc liên kết bài giảng<input id="embed" value="${esc(x.embedRaw || x.embed || '')}" placeholder="bai-a1-du-lieu-thong-tin   hoặc   liên kết Google Trình chiếu"></label><p id="einfo" class="muted"></p>
    <details><summary>Cách dự phòng: tải .pptx để lấy chữ và hình (mất hiệu ứng)</summary>
    <input type="file" id="pptx" accept=".pptx"><p id="pinfo"></p><button class="alt" id="pdrop">Bỏ phần chữ và hình đã lấy</button></details></div>
    <p><b>Dành cho lớp</b> (chỉ để ghi chú)<br>${Object.keys(data.classes).map(c => `<label style="display:inline;margin-right:14px"><input type="checkbox" class="cl" value="${esc(c)}" ${x.classes.includes(c) ? 'checked' : ''}>${esc(c)}</label>`).join('') || '<span class="muted">Chưa có lớp.</span>'}</p>
    <div class="card"><h3>Tải nguyên tệp ôn tập (Word .docx)</h3><p class="muted">Tệp gồm <b>phần kiến thức</b> rồi đến <b>phần luyện tập</b> (bắt đầu bằng "PHẦN B" hoặc "LUYỆN TẬP"). Đáp án: gạch chân chữ cái đầu. Giải thích: thêm dòng "Giải thích: ..." ngay dưới các phương án.</p>
    <input type="file" id="whole" accept=".docx"><p id="info"></p><button class="alt" id="drop">Bỏ tệp đã tải</button>
    <p><button type="button" class="alt" id="qtoggle">✏️ Sửa từng câu hỏi và đáp án</button></p><div id="qedit" class="hide"></div>
    <label>Số phút học sinh phải đọc lý thuyết mới được luyện tập (0 = không bắt buộc)<input type="number" min="0" max="180" id="mins" value="${x.readMinutes ?? 5}"></label>
    <label><input type="checkbox" id="mix" ${x.shuffle === false ? '' : 'checked'}>Đảo câu và phương án mỗi lần làm</label></div>
    <label>Nội dung gõ thêm (không bắt buộc)<textarea id="text" placeholder="Gõ hoặc dán nội dung ôn tập">${esc(x.text)}</textarea></label>
    <label>Chèn hình ảnh (đặt con trỏ vào chỗ muốn chèn rồi chọn ảnh)<input type="file" id="pics" accept="image/*" multiple></label>
    <label>Video: mỗi dòng một đường link YouTube hoặc Google Drive<textarea id="videos" style="min-height:90px">${esc(x.videos.join('\n'))}</textarea></label>
    <label><input type="checkbox" id="pub" ${x.published ? 'checked' : ''}>Cho học sinh xem</label>
    <button class="alt" id="prev">Xem trước</button><button id="save">Lưu tài liệu</button></div><div id="preview"></div>`;
  const read = () => ({ id: x.id, program: $('#program').value, grade: $('#grade').value, title: $('#title').value, subject: $('#subject').value, text: $('#text').value,
    classes: [...document.querySelectorAll('.cl:checked')].map(c => c.value), published: $('#pub').checked,
    html, quiz, points, slides, embed: embedUrl($('#embed').value), embedRaw: $('#embed').value.trim(), topic: $('#topic').value, comps: compRead(), readMinutes: $('#mins').value, shuffle: $('#mix').checked,
    videos: $('#videos').value.split(/\s+/).filter(Boolean),
    images: Object.fromEntries(Object.entries(images).filter(([k]) => ($('#text').value + html + JSON.stringify(quiz) + JSON.stringify(slides)).includes(`[[img:${k}]]`))) });
  const info = () => {
    $('#info').innerHTML = html || quiz.length ? `<b>Đã có phần kiến thức và ${quiz.length} câu luyện tập</b> (${quiz.filter(q => q.explain || q.items?.some(i => i.ex)).length} câu có giải thích). Bấm "Xem trước" để kiểm tra.${errors.map(m => `<span class="err"><br>Bỏ qua: ${esc(m)}</span>`).join('')}` : '';
    $('#drop').classList.toggle('hide', !html && !quiz.length);
  };
  const pinfo = () => { $('#pinfo').innerHTML = slides.length ? `<b>Đã có bài giảng ${slides.length} slide.</b> Bấm "Xem trước" để kiểm tra.` : ''; $('#pdrop').classList.toggle('hide', !slides.length); };
  const topicUi = () => ['program', 'grade'].forEach(id => $('#' + id).parentElement.classList.toggle('hide', $('#topic').value === 'ai'));
  $('#topic').onchange = topicUi; topicUi(); pinfo();
  $('#embed').oninput = () => { const u = embedUrl($('#embed').value), raw = $('#embed').value; if (/drive\.google\.com\/drive\/(u\/\d+\/)?folders/i.test(raw)) { $('#einfo').innerHTML = '<span class="err">✗ Đây là liên kết của THƯ MỤC. Hãy mở thư mục, bấm chuột phải vào đúng tệp bài giảng → Chia sẻ → Sao chép đường liên kết, rồi dán vào đây.</span>'; return; } $('#einfo').textContent = u ? '✓ Sẽ chiếu: ' + u.slice(0, 110) + (u.length > 110 ? '…' : '') : ''; };
  $('#embed').oninput();
  $('#pptx').onchange = guard(async e => {
    const f = e.target.files[0]; if (!f) return;
    $('#pinfo').textContent = 'Đang đọc bài giảng…';
    const r = await readPptx(f, images); slides = r.slides;
    if (!$('#title').value) $('#title').value = f.name.replace(/\.pptx$/i, '');
    if (!$('#mins').value || $('#mins').value === '0') $('#mins').value = 10;
    e.target.value = ''; pinfo();
    if (r.skipped.length) $('#pinfo').innerHTML += `<span class="err"><br>Một số hình (định dạng đặc biệt) không đưa vào được ở slide: ${[...new Set(r.skipped)].join(', ')}.</span>`;
    if (r.big) $('#pinfo').innerHTML += '<span class="err"><br>Bài giảng nhiều hình nên đã thu nhỏ hình mạnh; nếu không lưu được hãy tách thành hai bài.</span>';
    $('#prev').click();
  });
  $('#pdrop').onclick = () => { slides = []; for (const k of Object.keys(images)) if (/^s\d+_/.test(k)) delete images[k]; pinfo(); $('#preview').innerHTML = ''; };
  const qsum = () => { $('#qtoggle').textContent = `✏️ Sửa từng câu hỏi và đáp án (${quiz.length} câu)`; };
  const qopen = () => { quizEditor($('#qedit'), () => quiz, () => { qsum(); info(); }); };
  $('#qtoggle').onclick = () => { const b = $('#qedit'); b.classList.toggle('hide'); if (!b.classList.contains('hide')) qopen(); };
  qsum();
  info();
  $('#whole').onchange = guard(async e => {
    const f = e.target.files[0]; if (!f) return;
    ({ html, quiz, points, errors } = await readLessonFile(f, images)); qsum(); if (!$('#qedit').classList.contains('hide')) qopen();
    if (!$('#title').value) $('#title').value = f.name.replace(/\.docx$/i, '');
    e.target.value = ''; info(); $('#prev').click();
  });
  $('#drop').onclick = () => { html = ''; quiz = []; errors = []; info(); $('#preview').innerHTML = ''; };
  const insert = s => { const t = $('#text'); t.setRangeText(s, t.selectionStart, t.selectionEnd, 'end'); };
  $('#pics').onchange = guard(async e => {
    let i = 0;
    for (const f of e.target.files) {
      const url = URL.createObjectURL(f), k = 'a' + Date.now().toString(36) + (i++);
      try { images[k] = await shrink(url); insert(`\n[[img:${k}]]\n`); } finally { URL.revokeObjectURL(url); }
    }
    e.target.value = '';
  });
  $('#prev').onclick = () => {
    const l = splitLesson(read()), bad = l.videos.filter(v => !v.startsWith('https://'));
    if (bad.length) alert('Đường link phải bắt đầu bằng https:// — ' + bad.join(', '));
    $('#preview').innerHTML = lessonView(l) + (l.quiz?.length ? '<h3>Phần luyện tập (học sinh chỉ thấy đáp án sau khi nộp)</h3>' + quizView(l.quiz, images) : ''); initDeck($('#preview')); mathify($('#preview'));
  };
  $('#save').onclick = guard(async () => {
    const r = await call('saveLesson', { lesson: read() });
    if (r.regraded) alert(`Đã lưu và cập nhật đáp án.\nChấm lại ${r.regraded.total} lần làm bài của học sinh: ${r.regraded.changed} lần đổi điểm.` + (r.regraded.noAnswers ? `\n${r.regraded.noAnswers} lần làm cũ (trước khi có chức năng này) không lưu bài làm nên giữ nguyên điểm.` : ''));
    await lessons();
  });
}

const when = t => new Date(t).toLocaleString('vi');

// Thống kê học tập theo lớp: thời gian đọc, thời gian làm bài, điểm lần 1 và lần 2
async function lessonStats() {
  await load();
  const st = await call('lessonStats');
  const norm = s => String(s || '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
  const people = new Map();
  for (const [cls, list] of Object.entries(data.classes)) for (const s of list) people.set(norm(cls) + '|' + s.code, { cls, code: s.code, name: s.name });
  for (const [k, v] of Object.entries(st.seen)) if (!people.has(k)) people.set(k, { cls: v.cls, code: v.code, name: v.name });
  const clsNames = [...new Set([...people.values()].map(p => p.cls))].sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
  const dur = s => !s ? '—' : s < 60 ? '< 1 phút' : s < 3600 ? Math.round(s / 60) + ' phút' : Math.floor(s / 3600) + ' giờ ' + Math.round(s % 3600 / 60) + ' phút';
  const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  const num = v => v == null ? '—' : String(Math.round(v * 100) / 100).replace('.', ',');
  app.innerHTML = `<div class="card"><h2>📊 Thống kê học tập (ôn tập)</h2>
    <div class="grid"><label>Lớp<select id="sc"><option value="">Tất cả các lớp</option>${clsNames.map(c => `<option>${esc(c)}</option>`).join('')}</select></label>
    <label>Bài ôn tập<select id="sl"><option value="">Tất cả các bài</option>${st.lessons.map(l => `<option value="${l.id}">${esc(l.title)}</option>`).join('')}</select></label></div>
    <button class="alt" id="sr">Làm mới</button><button class="alt" id="sx">Xuất Excel</button><button class="alt" id="sb">← Tài liệu ôn tập</button>
    <p class="muted">Thời gian đọc: tính khi học sinh mở bài và đang xem trang (rời trang hoặc chuyển tab thì dừng). Lần 1, lần 2: điểm của lần làm bài luyện tập thứ nhất, thứ hai. Chọn "Tất cả các bài" thì lấy điểm trung bình các bài.</p>
    <h3>Tổng hợp theo lớp</h3><div id="byc"></div><h3>Chi tiết từng học sinh</h3><div id="bys"></div></div>`;
  let rows = [];
  const compute = () => {
    const ids = $('#sl').value ? [$('#sl').value] : st.lessons.map(l => l.id), only = $('#sc').value;
    rows = [...people.entries()].filter(([, p]) => !only || p.cls === only).map(([k, p]) => {
      let read = 0, took = 0, tries = 0, best = null, studied = false; const firsts = [], seconds = [], lasts = [];
      for (const id of ids) {
        const d = st.data[id] || {}, r = d.read?.[k], t = d.tries?.[k] || [];
        if (r) { read += r.sec; studied = true; }
        for (const x of t) took += x.took || 0;
        tries += t.length;
        if (t.length) { studied = true; firsts.push(t[0].score); lasts.push(t[t.length - 1].score); if (t[1]) seconds.push(t[1].score); const mx = Math.max(...t.map(x => x.score)); best = best == null ? mx : Math.max(best, mx); }
      }
      const first = avg(firsts), second = avg(seconds);
      return { ...p, read, took, tries, best, studied, first, second, last: avg(lasts), gain: first != null && second != null ? avg(ids.map(id => { const t = st.data[id]?.tries?.[k]; return t?.[1] ? t[1].score - t[0].score : null; }).filter(x => x != null)) : null };
    }).sort((a, b) => a.cls.localeCompare(b.cls, 'vi', { numeric: true }) || a.name.split(' ').pop().localeCompare(b.name.split(' ').pop(), 'vi') || a.name.localeCompare(b.name, 'vi'));
    const byClass = {};
    for (const r of rows) (byClass[r.cls] ||= []).push(r);
    $('#byc').innerHTML = `<table><tr><th>Lớp</th><th>Sĩ số</th><th>Đã học</th><th>Đã làm bài</th><th>Tổng giờ học</th><th>TB đọc / em</th><th>TB lần 1</th><th>TB lần 2</th><th>Tăng (lần 2 − lần 1)</th></tr>` +
      Object.entries(byClass).map(([c, l]) => { const s = l.filter(r => r.studied);
        return `<tr><td><b>${esc(c)}</b></td><td>${l.length}</td><td>${s.length}</td><td>${l.filter(r => r.tries).length}</td><td>${dur(l.reduce((a, r) => a + r.read + r.took, 0))}</td><td>${dur(avg(s.map(r => r.read)) || 0)}</td><td>${num(avg(l.filter(r => r.first != null).map(r => r.first)))}</td><td>${num(avg(l.filter(r => r.second != null).map(r => r.second)))}</td><td>${num(avg(l.filter(r => r.gain != null).map(r => r.gain)))}</td></tr>`; }).join('') + '</table>';
    $('#bys').innerHTML = `<table><tr><th>Lớp</th><th>Mã</th><th>Họ và tên</th><th>Đọc lý thuyết</th><th>Làm bài</th><th>Tổng thời gian học</th><th>Số lần làm</th><th>Lần 1</th><th>Lần 2</th><th>Cao nhất</th><th>Lần cuối</th></tr>` +
      rows.map(r => `<tr class="${r.studied ? '' : 'muted'}"><td>${esc(r.cls)}</td><td>${esc(r.code)}</td><td>${esc(r.name)}</td><td>${dur(r.read)}</td><td>${dur(r.took)}</td><td><b>${dur(r.read + r.took)}</b></td><td>${r.tries || '—'}</td><td>${num(r.first)}</td><td>${num(r.second)}</td><td>${num(r.best)}</td><td>${num(r.last)}</td></tr>`).join('') + '</table>';
  };
  $('#sc').onchange = $('#sl').onchange = compute;
  $('#sr').onclick = guard(lessonStats); $('#sb').onclick = guard(lessons);
  $('#sx').onclick = guard(() => sheet(rows.map(r => ({ 'Lớp': r.cls, 'Mã HS': r.code, 'Họ và tên': r.name, 'Đọc lý thuyết (phút)': Math.round(r.read / 6) / 10, 'Làm bài (phút)': Math.round(r.took / 6) / 10, 'Tổng thời gian học (phút)': Math.round((r.read + r.took) / 6) / 10, 'Số lần làm': r.tries, 'Lần 1': r.first ?? '', 'Lần 2': r.second ?? '', 'Cao nhất': r.best ?? '', 'Lần cuối': r.last ?? '' })), 'thong-ke-hoc-tap.xlsx'));
  compute();
}

async function visits() {
  await load();
  const { counts, seen } = await call('visits');
  const kinds = [['kiem', 'Vào kiểm tra'], ['luyen', 'Luyện tập'], ['tailieu', 'Xem tài liệu'], ['ketqua', 'Xem kết quả']];
  // Cả lớp trong danh sách (kể cả em chưa vào lần nào) và người ngoài danh sách đã vào ôn tập
  const all = new Map(Object.entries(data.classes).flatMap(([cls, l]) => l.map(s => [cls.toLowerCase() + '|' + s.code, { ...s, cls }])));
  for (const [k, v] of Object.entries(seen)) all.set(k, { ...all.get(k), ...v });
  const list = [...all].map(([k, s]) => { const n = kinds.map(([t]) => counts[k + '|' + t] || 0); return { ...s, n, total: n.reduce((a, b) => a + b, 0) }; })
    .sort((a, b) => a.cls.localeCompare(b.cls, 'vi', { numeric: true }) || a.name.split(' ').pop().localeCompare(b.name.split(' ').pop(), 'vi'));
  const names = [...new Set(list.map(s => s.cls))];
  app.innerHTML = `<div class="card"><h2>Lượt truy cập của học sinh</h2><label>Lớp<select id="vc"><option value="">Tất cả</option>${names.map(c => `<option>${esc(c)}</option>`).join('')}</select></label>
    <button id="ref">Làm mới</button><button class="alt" id="exp">Xuất Excel</button><button class="red" id="clr">Đếm lại từ đầu</button><p class="muted" id="sum"></p><div id="tbl"></div></div>`;
  const shown = () => list.filter(s => !$('#vc').value || s.cls === $('#vc').value);
  const draw = () => {
    const l = shown();
    $('#sum').textContent = `${l.length} học sinh · ${l.filter(s => s.total).length} em đã vào · ${l.reduce((a, s) => a + s.total, 0)} lượt`;
    $('#tbl').innerHTML = `<table><tr><th>Lớp</th><th>Mã</th><th>Họ tên</th>${kinds.map(k => `<th>${k[1]}</th>`).join('')}<th>Tổng</th><th>Lần cuối</th></tr>${l.map(s => `<tr><td>${esc(s.cls)}</td><td>${esc(s.code)}</td><td>${esc(s.name)}</td>${s.n.map(n => `<td>${n}</td>`).join('')}<td><b>${s.total}</b></td><td>${s.last ? when(s.last) : ''}</td></tr>`).join('')}</table>`;
  };
  $('#vc').onchange = draw; $('#ref').onclick = guard(visits);
  $('#exp').onclick = () => sheet(shown().map(s => ({ 'Lớp': s.cls, 'Mã HS': s.code, 'Họ và tên': s.name, ...Object.fromEntries(kinds.map((k, i) => [k[1], s.n[i]])), 'Tổng': s.total, 'Lần cuối': s.last ? when(s.last) : '' })), 'luot-truy-cap.xlsx');
  $('#clr').onclick = guard(async () => { if (confirm('Xoá toàn bộ số lượt truy cập đã đếm?')) { await call('clearVisits'); await visits(); } });
  draw();
}

// Một tệp Excel nhiều sheet. Sheet đầu (danh sách kết quả) giữ nguyên như cũ.
const fmtAway = ms => { const s = Math.round(ms / 1000); return s >= 3600 ? `${Math.floor(s / 3600)}g ${Math.floor(s % 3600 / 60)}p` : s >= 60 ? `${Math.floor(s / 60)}p ${s % 60}s` : s + 's'; };
async function exportResults(rows) {
  await lib('xlsx');
  const wb = XLSX.utils.book_new();
  const add = (name, data, widths, percentCols = []) => {
    const ws = XLSX.utils.aoa_to_sheet(data);
    ws['!cols'] = widths.map(wch => ({ wch }));
    data.forEach((r, i) => percentCols.forEach(c => {
      const cell = typeof r[c] === 'number' && ws[XLSX.utils.encode_cell({ r: i, c })];
      if (cell) cell.z = '0.0%';
    }));
    XLSX.utils.book_append_sheet(wb, ws, name);
  };
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.map(r => ({ 'Lớp': r.cls, 'Mã HS': r.code, 'Họ và tên': r.name, 'Điểm': r.score ?? '', ...Object.fromEntries((window.__probs || []).map((p, i) => ['Bài ' + (i + 1) + ' (' + p.max + ')', r.pscores?.[i] ?? ''])), 'Rời màn hình': r.violations, 'Thời gian rời màn hình (giây)': Math.round((r.awayMs || 0) / 1000), 'Số lần cho thi lại': r.retakes || 0, 'Nộp lúc': r.submittedAt ? new Date(r.submittedAt).toLocaleString('vi') : '' }))), 'Sheet1');

  const done = rows.filter(r => typeof r.score === 'number');
  const classes = [...new Set(done.map(r => r.cls))].sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
  const groups = [['Toàn bộ', done], ...classes.map(c => [c, done.filter(r => r.cls === c)])];
  const bands = [['Giỏi (8 – 10)', s => s >= 8], ['Khá (6,5 – dưới 8)', s => s >= 6.5 && s < 8], ['Trung bình (5 – dưới 6,5)', s => s >= 5 && s < 6.5],
    ['Yếu (3,5 – dưới 5)', s => s >= 3.5 && s < 5], ['Kém (dưới 3,5)', s => s < 3.5], ['Từ 5 điểm trở lên', s => s >= 5]];
  const stats = [];
  for (const [name, list] of groups) {
    const scores = list.map(r => r.score), n = scores.length;
    stats.push([name === 'Toàn bộ' ? 'TOÀN BỘ' : 'LỚP ' + name], ['Số bài đã nộp', n]);
    if (n) stats.push(['Điểm trung bình', +(scores.reduce((a, b) => a + b, 0) / n).toFixed(2)], ['Cao nhất', Math.max(...scores)], ['Thấp nhất', Math.min(...scores)]);
    stats.push(['Mức điểm', 'Số học sinh', 'Tỉ lệ'], ...bands.map(([label, test]) => { const k = scores.filter(test).length; return [label, k, n ? k / n : 0]; }), []);
  }
  add('Thống kê', stats, [28, 14, 10], [2]);

  // Các mức điểm từ cao xuống thấp; trong cùng mức xếp theo lớp rồi tên
  const levels = [...new Set(done.map(r => r.score))].sort((a, b) => b - a);
  const same = levels.map(s => done.filter(r => r.score === s).sort((a, b) => a.cls.localeCompare(b.cls, 'vi', { numeric: true })
    || a.name.split(' ').pop().localeCompare(b.name.split(' ').pop(), 'vi') || a.name.localeCompare(b.name, 'vi')));
  add('Tỉ lệ từng mức điểm', [['Điểm', 'Số học sinh', 'Tỉ lệ'], ...levels.map((s, i) => [s, same[i].length, same[i].length / done.length]), ['Tổng', done.length, done.length ? 1 : 0]], [10, 14, 10], [2]);
  add('Danh sách theo điểm', [['Điểm', 'Số HS cùng điểm', 'STT', 'Lớp', 'Mã HS', 'Họ và tên'],
    ...same.flatMap(list => list.map((r, i) => [r.score, list.length, i + 1, r.cls, r.code, r.name]))], [8, 17, 6, 10, 12, 30]);
  XLSX.writeFile(wb, 'ket-qua.xlsx');
}

function paperHtml(d, p) {
  const answers = p.review.map(q => {
    let body;
    if (q.type === 'mc') body = q.opts.map((o, i) => `<div class="opt ${i === q.correct ? 'ok' : i === q.chosen ? 'bad' : ''}">${i === q.chosen ? '●' : '○'} <b>${'ABCD'[i]}.</b> <span>${rich(o, d.images)}</span>${i === q.correct ? ' <b>✓ đáp án đúng</b>' : ''}</div>`).join('') + (q.chosen === null ? '<i>Không trả lời</i>' : '');
    else if (q.type === 'tf') body = q.items.map((t, i) => { const c = q.chosen?.[i]; return `<div class="opt ${c === q.correct[i] ? 'ok' : 'bad'}"><b>${'abcd'[i]})</b> <span>${rich(t, d.images)}</span> — Học sinh: <b>${c === true ? 'Đúng' : c === false ? 'Sai' : 'bỏ trống'}</b> · Đáp án: ${q.correct[i] ? 'Đúng' : 'Sai'}</div>`; }).join('');
    else body = `<div class="opt">Học sinh trả lời: <b>${esc(q.chosen || 'bỏ trống')}</b> · Đáp án: <b>${esc(q.correct)}</b></div>`;
    return body;
  });
  return `<article class="paper"><h2>BÀI LÀM: ${esc(d.title)}</h2>
    <p>Họ và tên: <b>${esc(p.name)}</b> · Lớp: <b>${esc(p.cls)}</b> · Mã HS: ${esc(p.code || '—')} · Môn: ${esc(d.subject || '—')}<br>
    Bắt đầu: ${when(p.startedAt)} · Nộp bài: ${when(p.submittedAt)}<br><span class="mark">Điểm: ${p.score}</span></p>
    ${p.edited ? `<p class="edited">Giáo viên đã chỉnh sửa lúc ${when(p.edited.at)}. Lý do: ${esc(p.edited.note)}. Điểm gốc: ${p.original.score}.${p.edited.manual ? ' Điểm do giáo viên nhập.' : ''}</p>` : ''}
    ${p.review.map((q, j) => `<section class="card"><p class="q"><b>Câu ${j + 1}.</b> ${rich(q.q, d.images)}</p>${answers[j]}</section>`).join('')}
    <p class="sign">Giáo viên xác nhận<br><br><br>…………………………</p></article>`;
}

// Mở hộp thoại in của trình duyệt, chọn "Lưu dưới dạng PDF"
// Tạo PDF ngay trong trình duyệt rồi mở hộp thoại "Lưu thành" để chọn thư mục (Chrome, Edge).
// Trình duyệt không hỗ trợ thì tải về thư mục tải xuống.
async function printPapers(id, attemptIds, cls, label) {
  const exam = data.exams.find(e => e.id === id);
  const fname = ((label || `Bài làm - ${cls ? 'Lớp ' + cls + ' - ' : ''}${exam.title}`) + '.pdf').replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ');
  let handle = null;
  if (window.showSaveFilePicker) {
    try { handle = await showSaveFilePicker({ suggestedName: fname, types: [{ description: 'Tệp PDF', accept: { 'application/pdf': ['.pdf'] } }] }); }
    catch (e) { if (e.name === 'AbortError') return; handle = null; }
  }
  const wait = document.createElement('div');
  wait.style.cssText = 'position:fixed;inset:0;background:#000a;color:#fff;display:flex;align-items:center;justify-content:center;font-size:20px;z-index:99;text-align:center';
  document.body.append(wait);
  const host = document.createElement('div');
  host.className = 'pdfhost';
  host.style.cssText = 'position:fixed;left:-10000px;top:0;width:760px;background:#fff';
  document.body.append(host);
  try {
    await lib('html2canvas', 'jspdf');
    if (!window.html2canvas || !window.jspdf) throw new Error('Chưa tải được thư viện tạo PDF. Kiểm tra mạng rồi thử lại.');
    const pdf = new jspdf.jsPDF({ unit: 'mm', format: 'a4' });
    const W = 210, H = 297, M = 10;
    let first = true, done = 0;
    for (let i = 0; i < attemptIds.length; i += 20) {
      const d = await call('papers', { id, attemptIds: attemptIds.slice(i, i + 20) });
      // Chụp 5 bài một lần (nhanh hơn nhiều so với từng bài), rồi cắt riêng từng bài
      for (let k = 0; k < d.papers.length; k += 5) {
        const group = d.papers.slice(k, k + 5);
        host.innerHTML = group.map(p => paperHtml(d, p)).join(''); mathify(host);
        await Promise.all([...host.querySelectorAll('img')].map(im => im.decode().catch(() => {})));
        const S = 1.3, big = await html2canvas(host, { scale: S, backgroundColor: '#fff', logging: false });
        const base = host.getBoundingClientRect().top;
        for (const el of host.children) {
          wait.textContent = `Đang tạo PDF… ${++done}/${attemptIds.length}`;
          const top = Math.round((el.getBoundingClientRect().top - base) * S), hh = Math.min(Math.round(el.offsetHeight * S), big.height - top);
          const pw = W - 2 * M, ph = H - 2 * M, pxPerPage = Math.floor(big.width * ph / pw);
          for (let y = 0; y < hh; y += pxPerPage) {
            const part = document.createElement('canvas'), h = Math.min(pxPerPage, hh - y);
            part.width = big.width; part.height = h;
            part.getContext('2d').drawImage(big, 0, top + y, big.width, h, 0, 0, big.width, h);
            if (!first) pdf.addPage(); first = false;
            pdf.addImage(part.toDataURL('image/jpeg', 0.7), 'JPEG', M, M, pw, h * pw / big.width);
          }
        }
      }
    }
    if (first) throw new Error('Không có bài đã nộp.');
    const blob = pdf.output('blob');
    if (handle) { const w = await handle.createWritable(); await w.write(blob); await w.close(); }
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fname; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
    wait.remove(); alert('Đã lưu: ' + (handle?.name || fname));
  } catch (e) { alert(e.message); }
  finally { wait.remove(); host.remove(); }
}

async function paper(id, attemptId) {
  clearInterval(poll);
  const d = await call('papers', { id, attemptIds: [attemptId] }), p = d.papers[0];
  if (!p) return alert('Không tìm thấy bài đã nộp.');
  if (d.kind === 'code') return codePaperView(id, d, p);
  const sel = (v, val, label) => `<option value="${val}" ${v === val ? 'selected' : ''}>${label}</option>`;
  app.innerHTML = `<button class="alt" id="back">← Kết quả</button><div class="card"><h2>${esc(p.name)} — ${esc(p.cls)}</h2>
    <p>Điểm hiện tại: <b>${p.score}</b>${p.edited ? ` (điểm gốc ${p.original.score}; sửa lúc ${when(p.edited.at)}: ${esc(p.edited.note)})` : ''}</p></div>` +
    p.review.map((q, j) => `<section class="card"><p class="q"><b>Câu ${j + 1}.</b> ${rich(q.q, d.images)}</p>${
      q.type === 'mc' ? q.opts.map((o, i) => `<label class="opt ${i === q.correct ? 'ok' : ''}"><input type="radio" name="e${j}" value="${i}" ${q.chosen === i ? 'checked' : ''}><b>${'ABCD'[i]}.</b> <span>${rich(o, d.images)}</span></label>`).join('') + `<label class="opt"><input type="radio" name="e${j}" value="" ${q.chosen === null ? 'checked' : ''}>Không trả lời</label>`
      : q.type === 'tf' ? q.items.map((t, i) => `<div class="opt"><b>${'abcd'[i]})</b> <span>${rich(t, d.images)}</span> <i>(đáp án: ${q.correct[i] ? 'Đúng' : 'Sai'})</i><select id="e${j}_${i}">${sel(q.chosen?.[i] ?? null, null, 'Bỏ trống')}${sel(q.chosen?.[i] ?? null, true, 'Đúng')}${sel(q.chosen?.[i] ?? null, false, 'Sai')}</select></div>`).join('')
      : `<label>Trả lời (đáp án: ${esc(q.correct)})<input id="e${j}" maxlength="30" value="${esc(q.chosen ?? '')}"></label>`}</section>`).join('') +
    `<div class="card"><label>Điểm (để trống: tự tính lại theo bài làm)<input type="number" id="score" min="0" max="10" step="0.05" value="${p.edited?.manual ? p.score : ''}"></label>
    <label>Lý do chỉnh sửa (bắt buộc)<input id="note" maxlength="300"></label><button id="saveEdit">Lưu thay đổi</button></div>`;
  mathify(app); scrollTo(0, 0);
  $('#back').onclick = guard(() => results(id));
  $('#saveEdit').onclick = guard(async () => {
    const answers = p.review.map((q, j) => {
      if (q.type === 'mc') { const v = $(`input[name="e${j}"]:checked`)?.value; return v ? Number(v) : null; }
      if (q.type === 'tf') return q.items.map((_, i) => ({ true: true, false: false }[$(`#e${j}_${i}`).value] ?? null));
      return $('#e' + j).value.trim();
    });
    if (!$('#note').value.trim()) return alert('Hãy ghi lý do chỉnh sửa.');
    await call('editResult', { id, attemptId, answers, score: $('#score').value, note: $('#note').value });
    alert('Đã lưu.'); await results(id);
  });
}

token ? guard(home)() : login();


async function changePw() {
  clearInterval(poll);
  app.innerHTML = `<form class="card" id="pf"><h2>🔑 Đổi mật khẩu</h2><label>Mật khẩu hiện tại<input type="password" id="op" autocomplete="current-password"></label>
    <label>Mật khẩu mới (ít nhất 8 ký tự)<input type="password" id="np" autocomplete="new-password"></label><label>Nhập lại mật khẩu mới<input type="password" id="np2" autocomplete="new-password"></label>
    <button>Đổi mật khẩu</button> <button type="button" class="alt" id="cx">Huỷ</button></form>`;
  $('#cx').onclick = guard(home);
  $('#pf').onsubmit = guard(async ev => {
    ev.preventDefault();
    if ($('#np').value !== $('#np2').value) return alert('Hai lần nhập mật khẩu mới chưa giống nhau.');
    await call('changePassword', { old: $('#op').value, neu: $('#np').value });
    alert('Đã đổi mật khẩu. Lần đăng nhập sau dùng mật khẩu mới.'); await home();
  });
}

// Quản trị: tạo tài khoản giáo viên và phân lớp phụ trách
async function teachers() {
  clearInterval(poll);
  const [{ teachers: list }, ov] = await Promise.all([call('listTeachers'), call('overview')]);
  const names = Object.keys(ov.classes).sort((a, b) => a.localeCompare(b, 'vi'));
  const clsBoxes = (sel, cls) => names.map(c => `<label style="display:inline;margin-right:12px"><input type="checkbox" class="${cls}" value="${esc(c)}" ${sel.includes(c) ? 'checked' : ''}>${esc(c)}</label>`).join('') || '<span class="muted">Chưa có lớp nào, hãy nhập danh sách lớp trước.</span>';
  app.innerHTML = `<div class="card"><h2>👥 Tài khoản giáo viên</h2><p class="muted">Giáo viên chỉ thấy và quản lý các lớp được phân công: đề thi, kết quả, danh sách học sinh của lớp đó. Đề thi của giáo viên phải chọn ít nhất một lớp của mình.</p>
    <div class="grid"><label>Tên đăng nhập (chữ không dấu, số)<input id="tu"></label><label>Họ tên giáo viên<input id="tn"></label><label>Mật khẩu (ít nhất 8 ký tự)<input id="tp" type="text" autocomplete="off"></label></div>
    <p><b>Lớp phụ trách</b><br>${clsBoxes([], 'tc')}</p><button id="tadd">Tạo tài khoản</button></div>` +
    list.map((t, i) => `<div class="card" data-t="${esc(t.user)}"><b>${esc(t.user)}</b> — ${esc(t.name)} ${t.active ? '' : '<span class="err">(đã khoá)</span>'}
      <p>${clsBoxes(t.classes, 'tc' + i)}</p><label>Mật khẩu mới (để trống nếu không đổi)<input class="tpw" type="text" autocomplete="off"></label>
      <button data-save="${i}">Lưu</button> <button class="alt" data-lock="${i}">${t.active ? 'Khoá' : 'Mở khoá'}</button> <button class="red" data-rm="${esc(t.user)}">Xoá</button></div>`).join('');
  $('#tadd').onclick = guard(async () => {
    await call('saveTeacher', { user: $('#tu').value, name: $('#tn').value, password: $('#tp').value, classes: [...document.querySelectorAll('.tc:checked')].map(c => c.value) }); await teachers();
  });
  const one = i => { const t = list[i], card = document.querySelector(`[data-t="${CSS.escape(t.user)}"]`); return { user: t.user, name: t.name, password: card.querySelector('.tpw').value, classes: [...card.querySelectorAll('.tc' + i + ':checked')].map(c => c.value), active: t.active }; };
  app.querySelectorAll('[data-save]').forEach(b => b.onclick = guard(async () => { await call('saveTeacher', one(+b.dataset.save)); alert('Đã lưu.'); await teachers(); }));
  app.querySelectorAll('[data-lock]').forEach(b => b.onclick = guard(async () => { const o = one(+b.dataset.lock); o.active = !o.active; await call('saveTeacher', o); await teachers(); }));
  app.querySelectorAll('[data-rm]').forEach(b => b.onclick = guard(async () => { if (confirm('Xoá tài khoản ' + b.dataset.rm + '?')) { await call('deleteTeacher', { user: b.dataset.rm }); await teachers(); } }));
}

// Sao lưu / khôi phục dữ liệu (đề, lớp, bài giảng, bộ test) để chuyển sang bản web mới hoặc phòng khi mất dữ liệu
async function backupPage() {
  clearInterval(poll);
  app.innerHTML = `<div class="card"><h2>💾 Sao lưu và khôi phục</h2>
    <p class="muted">Tệp sao lưu gồm: đề thi (kể cả đề lập trình, bộ test, trang đề), lớp và danh sách học sinh, bài giảng ôn tập, môn học của lớp. <b>Không gồm</b> kết quả thi đã nộp (hãy xuất Excel) và khoá máy chấm (nhập lại sau).</p>
    <label style="display:inline"><input type="checkbox" id="bkT"> Kèm tài khoản giáo viên (mật khẩu đã mã hoá)</label>
    <p><button id="bkGo">⬇ Tải tệp sao lưu về máy</button></p>
    <p class="muted"><b>Giữ tệp này cẩn thận</b>, đừng gửi cho người khác: trong đó có danh sách học sinh và đề thi.</p><div id="bkMsg" class="muted"></div></div>
  <div class="card"><h3>Khôi phục từ tệp</h3><p class="muted">Dùng trên bản web mới (hoặc sau khi dữ liệu bị mất). Mục nào trùng mã sẽ bị ghi đè; mục khác được giữ nguyên.</p>
    <input type="file" id="bkFile" accept=".json,application/json"> <button id="bkRestore" class="red">⬆ Khôi phục</button><div id="bkMsg2" class="muted"></div></div>`;
  const pool = async (list, n, fn, say) => { let i = 0, done = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < list.length) { const x = list[i++]; await fn(x); say(++done, list.length); } })); };
  const retry = async f => { for (let k = 0; ; k++) { try { return await f(); } catch (e) { if (k >= 2 || e.status === 401) throw e; await new Promise(r => setTimeout(r, 800 * (k + 1))); } } };
  $('#bkGo').onclick = guard(async () => {
    const msg = $('#bkMsg'); $('#bkGo').disabled = true;
    try {
      const plan = await call('backupPlan'), withT = $('#bkT').checked;
      const fields = plan.fields.filter(x => withT || x.h !== 'teachers'), items = [];
      const all = [...fields.map(x => ({ ...x })), ...plan.keys.map(k => ({ k }))];
      await pool(all, 4, async x => { const r = await retry(() => call('backupGet', x)); if (r.v != null) items.push({ ...x, v: r.v }); }, (d, t) => msg.textContent = `Đang tải ${d}/${t} mục…`);
      const parts = ['{"app":"thi-trac-nghiem-backup","v":1,"at":' + Date.now() + ',"items":[', ...items.map((x, i) => (i ? ',' : '') + JSON.stringify(x)), ']}'];
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(parts, { type: 'application/json' }));
      a.download = 'sao-luu-thi-' + new Date().toISOString().slice(0, 10) + '.json'; a.click();
      msg.textContent = `✓ Đã sao lưu ${items.length} mục (${(parts.reduce((s, p) => s + p.length, 0) / 1048576).toFixed(1)} MB). Tệp nằm trong thư mục Tải xuống.`;
    } finally { $('#bkGo').disabled = false; }
  });
  $('#bkRestore').onclick = guard(async () => {
    const f = $('#bkFile').files[0]; if (!f) return alert('Hãy chọn tệp sao lưu trước.');
    let d; try { d = JSON.parse(await f.text()); } catch { return alert('Tệp không đọc được.'); }
    if (d.app !== 'thi-trac-nghiem-backup' || !Array.isArray(d.items)) return alert('Đây không phải tệp sao lưu của trang thi.');
    if (!confirm(`Khôi phục ${d.items.length} mục từ tệp sao lưu ngày ${new Date(d.at).toLocaleString('vi')}? Mục trùng mã sẽ bị ghi đè.`)) return;
    const msg = $('#bkMsg2'); $('#bkRestore').disabled = true;
    try {
      // Dữ liệu nặng (test, trang đề) lên trước, danh sách đề/lớp lên sau cùng
      const keys = d.items.filter(x => x.k != null), fields = d.items.filter(x => x.k == null), bad = [];
      for (const [name, list] of [['dữ liệu đề', keys], ['danh sách', fields]])
        await pool(list, 4, async x => { try { await retry(() => call('backupPut', x)); } catch (e) { bad.push(e.message); } }, (n, t) => msg.textContent = `Đang khôi phục ${name} ${n}/${t}…`);
      msg.textContent = bad.length ? `Khôi phục xong nhưng ${bad.length} mục lỗi: ${bad[0]}` : `✓ Đã khôi phục ${d.items.length} mục. Tải lại trang để xem.`;
    } finally { $('#bkRestore').disabled = false; }
  });
}
