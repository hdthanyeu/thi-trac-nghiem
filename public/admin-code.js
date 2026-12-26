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

// ---- Nhập đề bài từ Word (.docx, .doc) hoặc PDF ----
const tidy = t => t.replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

async function pdfText(file) {
  const V = '3.11.174', base = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${V}/`;
  if (!window.pdfjsLib) await loadScript(base + 'pdf.min.js');
  // Trình duyệt không cho tạo luồng chạy nền từ địa chỉ khác nguồn, nên tải thư viện về rồi chạy từ bộ nhớ
  if (!pdfjsLib.GlobalWorkerOptions.workerSrc) pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([await (await fetch(base + 'pdf.worker.min.js')).text()], { type: 'text/javascript' }));
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pages = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const items = (await (await pdf.getPage(n)).getTextContent()).items.filter(it => it.str !== '' || it.hasEOL);
    // Gom theo dòng (cùng độ cao), sắp từ trái sang phải rồi nối: dấu thanh, dấu mũ tiếng Việt thường là mục chữ riêng
    const rows = [];
    for (const it of items) {
      const y = it.transform[5], r = rows.find(r => Math.abs(r.y - y) <= Math.max(2, (it.height || 10) * .35));
      if (r) r.items.push(it); else rows.push({ y, items: [it] });
    }
    rows.sort((a, b) => b.y - a.y);
    pages.push(rows.map(r => {
      r.items.sort((a, b) => a.transform[4] - b.transform[4]);
      let line = '', endX = null;
      for (const it of r.items) {
        const x = it.transform[4], h = it.height || 10;
        if (endX !== null && x - endX > h * .25 && !/^\s/.test(it.str) && !/\s$/.test(line)) line += ' ';
        line += it.str; endX = Math.max(endX ?? 0, x + it.width);
      }
      return line;
    }).join('\n'));
  }
  return tidy(pages.join('\n\n'));
}

// Tệp .doc (Word 97-2003): đọc đúng cấu trúc tệp để lấy chữ của văn bản chính
function docText(buf) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf);
  if (dv.getUint32(0, true) !== 0xE011CFD0) throw new Error('not cfb');
  const ss = 1 << dv.getUint16(0x1E, true), mss = 1 << dv.getUint16(0x20, true), cutoff = dv.getUint32(0x38, true);
  const sec = n => u8.subarray((n + 1) * ss, (n + 2) * ss);
  const fatSecs = [];
  for (let i = 0; i < 109; i++) { const v = dv.getInt32(0x4C + i * 4, true); if (v >= 0) fatSecs.push(v); }
  let dif = dv.getInt32(0x44, true);
  while (dif >= 0 && fatSecs.length < 5000) { const d = new DataView(buf, (dif + 1) * ss, ss); for (let i = 0; i < ss / 4 - 1; i++) { const v = d.getInt32(i * 4, true); if (v >= 0) fatSecs.push(v); } dif = d.getInt32(ss - 4, true); }
  const fat = []; for (const f of fatSecs) { const d = new DataView(buf, (f + 1) * ss, ss); for (let i = 0; i < ss / 4; i++) fat.push(d.getInt32(i * 4, true)); }
  const chain = (start, table) => { const out = []; for (let n = start, g = 0; n >= 0 && g < 100000; n = table[n], g++) out.push(n); return out; };
  const readBig = (start, size) => { const out = new Uint8Array(size); let o = 0; for (const n of chain(start, fat)) { const c = sec(n); out.set(c.subarray(0, Math.min(ss, size - o)), o); o += ss; if (o >= size) break; } return out; };
  const dirBytes = readBig(dv.getInt32(0x30, true), chain(dv.getInt32(0x30, true), fat).length * ss);
  const dirs = [];
  for (let o = 0; o + 128 <= dirBytes.length; o += 128) {
    const d = new DataView(dirBytes.buffer, dirBytes.byteOffset + o, 128), len = d.getUint16(0x40, true);
    let name = ''; for (let i = 0; i < Math.max(0, len / 2 - 1); i++) name += String.fromCharCode(d.getUint16(i * 2, true));
    dirs.push({ name, type: d.getUint8(0x42), start: d.getInt32(0x74, true), size: d.getUint32(0x78, true) });
  }
  const mini = (() => {
    const root = dirs[0], data = readBig(root.start, root.size);
    const mf = []; const mfs = chain(dv.getInt32(0x3C, true), fat);
    for (const f of mfs) { const d = new DataView(buf, (f + 1) * ss, ss); for (let i = 0; i < ss / 4; i++) mf.push(d.getInt32(i * 4, true)); }
    return { data, mf };
  })();
  const stream = name => {
    const d = dirs.find(x => x.type === 2 && x.name === name); if (!d) throw new Error('no ' + name);
    if (d.size >= cutoff) return readBig(d.start, d.size);
    const out = new Uint8Array(d.size); let o = 0;
    for (const n of chain(d.start, mini.mf)) { out.set(mini.data.subarray(n * mss, n * mss + Math.min(mss, d.size - o)), o); o += mss; if (o >= d.size) break; }
    return out;
  };
  const wd = stream('WordDocument'), w = new DataView(wd.buffer, wd.byteOffset, wd.byteLength);
  const tbl = stream(w.getUint16(0x0A, true) & 0x200 ? '1Table' : '0Table'), t = new DataView(tbl.buffer, tbl.byteOffset, tbl.byteLength);
  const ccpText = w.getInt32(0x4C, true), fcClx = w.getUint32(0x1A2, true), lcbClx = w.getUint32(0x1A6, true);
  let p = fcClx; const end = fcClx + lcbClx;
  while (p < end && tbl[p] === 1) p += 3 + t.getUint16(p + 1, true);
  if (tbl[p] !== 2) throw new Error('no pcdt');
  const lcb = t.getUint32(p + 1, true), plc = p + 5, n = Math.floor((lcb - 4) / 12);
  const win = new TextDecoder('windows-1252');
  let text = '';
  for (let i = 0; i < n && text.length < ccpText; i++) {
    const cp0 = t.getInt32(plc + i * 4, true), cp1 = t.getInt32(plc + (i + 1) * 4, true), fc = t.getUint32(plc + (n + 1) * 4 + i * 8 + 2, true), len = cp1 - cp0;
    if (fc & 0x40000000) { const o = (fc & 0x3FFFFFFF) >> 1; text += win.decode(wd.subarray(o, o + len)); }
    else text += new TextDecoder('utf-16le').decode(wd.subarray(fc, fc + len * 2));
  }
  text = text.slice(0, ccpText).replace(/\x13[^\x14\x15]*\x14?/g, '').replace(/\x15/g, '').replace(/[\x07]/g, '\t').replace(/[\x0B\r]/g, '\n').replace(/[\x00-\x08\x0C-\x1F]/g, '');
  return tidy(text);
}

// Giữ nguyên định dạng: Word -> HTML, PDF -> ảnh từng trang (tối đa 12 trang)
async function wordHtml(file) {
  await lib('mammoth');
  const buf = await file.arrayBuffer();
  let html = (await mammoth.convertToHtml({ arrayBuffer: buf })).value;
  if (html.length > 450000) html = (await mammoth.convertToHtml({ arrayBuffer: buf }, { convertImage: mammoth.images.imgElement(() => Promise.resolve({ src: '' })) })).value.replace(/<img[^>]*>/g, '');
  if (html.length > 450000) throw new Error('Tệp Word quá dài. Hãy chia thành nhiều bài hoặc bỏ tick "Giữ nguyên định dạng".');
  return html;
}
async function pdfImages(file, onPage) {
  const doc = await pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  if (doc.numPages > 12) throw new Error('Tệp PDF có ' + doc.numPages + ' trang, tối đa 12 trang. Hãy cắt bớt hoặc bỏ tick "Giữ nguyên định dạng".');
  const key = 'd' + Math.random().toString(36).slice(2, 12) + Date.now().toString(36).slice(-4), out = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const pg = await doc.getPage(n), vp0 = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: Math.min(2, 1100 / vp0.width) });
    const cv = document.createElement('canvas'); cv.width = Math.ceil(vp.width); cv.height = Math.ceil(vp.height);
    const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
    await pg.render({ canvasContext: ctx, viewport: vp }).promise;
    let q = .78, d = cv.toDataURL('image/jpeg', q); while (d.length > 600000 && q > .3) { q -= .12; d = cv.toDataURL('image/jpeg', q); }
    onPage?.(n, doc.numPages); await call('uploadPage', { key, n: n - 1, data: d }); out.push(d.length);
  }
  return { key, pages: doc.numPages };
}

async function readStatement(file) {
  const name = file.name.toLowerCase();
  if (name.endsWith('.pdf')) { const t = await pdfText(file); if (t.length < 20) throw new Error('Tệp PDF không có chữ (có thể là ảnh chụp). Hãy dùng tệp Word hoặc PDF có chữ.'); return t; }
  if (name.endsWith('.docx')) {
    await lib('mammoth');
    return tidy((await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value);
  }
  if (name.endsWith('.doc')) {
    let t = '';
    try { t = docText(await file.arrayBuffer()); } catch {}
    if (t.length < 20) throw new Error('Không đọc được tệp .doc này. Em hãy mở bằng Word, chọn Lưu thành (Save As) định dạng .docx rồi nạp lại.');
    return t;
  }
  throw new Error('Chỉ nhận tệp .docx, .doc hoặc .pdf.');
}

function editCode(e) {
  clearInterval(poll);
  const x = e || { kind: 'code', duration: 45, classes: [], monitor: true, lobby: true, maxViolations: 2, problems: [] };
  const sig = ts => JSON.stringify((ts || []).map(t => [t.in, t.out, t.w]));
  const problems = (x.problems || []).map(p => ({ ...p, _sig: '', tests: p.tests ? p.tests.map(t => ({ ...t })) : (p.tk ? undefined : []) }));
  if (!problems.length) problems.push(newProblem());
  // Đề cũ chấm theo thang 10 với trọng số: đổi sang điểm thật, tổng vẫn là 10
  if (x.id && x.scoring !== 'sum') { const sum = problems.reduce((a, p) => a + (Number(p.points) || 1), 0) || 1; problems.forEach(p => p.points = +(10 * (Number(p.points) || 1) / sum).toFixed(2)); x.scoring = 'sum'; }
  const local = t => t ? new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
  const chk = (id, on, label) => `<label><input type="checkbox" id="${id}" ${on ? 'checked' : ''}>${label}</label>`;
  const loadT = async i => { const p = problems[i]; if (p.tests) return; p.tests = (await call('getTests', { id: x.id, pid: p.id })).tests; p._sig = sig(p.tests); };
  const draw = () => {
    app.innerHTML = `<div class="card"><h2>${e ? 'Sửa đề lập trình' : 'Tạo đề lập trình'}</h2><div class="grid">
      <label>Loại đề<select id="mode"><option value="exam" ${x.mode !== 'practice' ? 'selected' : ''}>Kiểm tra (nộp một lần, có giám sát)</option><option value="practice" ${x.mode === 'practice' ? 'selected' : ''}>Ôn tập (học sinh nộp bao nhiêu lần cũng được, chấm ngay)</option></select></label>
      <label>Tên đề<input id="title" value="${esc(x.title || '')}"></label>
      ${compSel(x.comp)}
      <label>Môn<input id="subject" list="sj" value="${esc(x.subject || '')}"><datalist id="sj">${(data.catalog || []).map(m => `<option value="${esc(m)}">`).join('')}</datalist></label>
      ${groupSelects(x)}
      <label>Thời gian (phút, 0 = không giới hạn)<input type="number" min="0" id="duration" value="${x.duration}"></label>
      <label>Số lần rời màn hình thì tự thu bài (0 = không thu)<input type="number" min="0" id="maxVio" value="${x.maxViolations ?? 2}"></label>
      <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="tabKick" ${x.tabKick ? 'checked' : ''}> Chuyển sang tab/cửa sổ trình duyệt khác thì thu bài ngay</label>
      <label>Mở lúc (bỏ trống nếu không hẹn)<input type="datetime-local" id="opensAt" value="${local(x.opensAt)}"></label>
      <label>Đóng lúc (bỏ trống nếu không hẹn)<input type="datetime-local" id="closesAt" value="${local(x.closesAt)}"></label></div>
      <p>${chk('monitor', x.monitor, 'Giám sát màn hình (học sinh phải chia sẻ toàn bộ màn hình, rời màn hình bị ghi nhận)')}</p>
      <p>${chk('publish', x.publish === true, 'Công bố bảng "Kết quả làm bài" cho học sinh (danh sách học sinh, số bài, điểm, số test đúng/sai, giờ chấm)')}<br>${chk('showTests', x.showTests === true, 'Cho học sinh xem test sai (dữ liệu vào, kết quả đúng, kết quả chương trình của em)')}</p>
      <p>${chk('shareCode', x.shareCode ?? !x.id, 'Khi hết thời gian, cho học sinh xem code của nhau')}<br>${chk('allowRedo', x.allowRedo ?? !x.id, 'Khi hết thời gian, cho học sinh nộp lại và xem kết quả (không tính vào điểm chính thức)')}</p>
      <p><b>Lớp được thi</b> (không chọn = tất cả)<br>${Object.keys(data.classes).map(c => `<label style="display:inline;margin-right:14px"><input type="checkbox" class="cl" value="${esc(c)}" ${(x.classes || []).includes(c) ? 'checked' : ''}>${esc(c)}</label>`).join('') || '<span class="muted">Chưa có lớp.</span>'}</p></div>
      <p id="sumpts" class="muted"></p>
      <div id="probs"></div><div class="card"><button class="alt" id="addp">+ Thêm bài</button> <button class="alt" id="bulkd">📄 Nạp nhiều đề bài (mỗi tệp một bài)</button><input type="file" id="bulkdf" multiple accept=".docx,.doc,.pdf" hidden> <button class="alt" id="bulkz">📦 Nạp test nhiều bài từ 1 zip (mỗi thư mục một bài)</button><input type="file" id="bulkzf" accept=".zip" hidden> <button id="save">Lưu đề</button> <button class="alt" id="cancel">Huỷ</button></div>`;
    $('#probs').innerHTML = problems.map((p, i) => problemCard(p, i)).join('');
    bind();
  };
  const grab = () => {
    // Lưu lại những gì đang gõ trước khi vẽ lại giao diện
    if ($('#title')) Object.assign(x, { program: $('#program').value, grade: $('#grade').value, title: $('#title').value, subject: $('#subject').value, duration: $('#duration').value, maxViolations: $('#maxVio').value, tabKick: $('#tabKick').checked, comp: $('#comp').value,
      opensAt: $('#opensAt').value ? new Date($('#opensAt').value).getTime() : 0, closesAt: $('#closesAt').value ? new Date($('#closesAt').value).getTime() : 0,
      monitor: $('#monitor').checked, shareCode: $('#shareCode').checked, allowRedo: $('#allowRedo').checked, publish: $('#publish').checked, showTests: $('#showTests').checked, mode: $('#mode').value, classes: [...document.querySelectorAll('.cl:checked')].map(c => c.value) });
    problems.forEach((p, i) => {
      const c = document.querySelector(`.prob[data-i="${i}"]`); if (!c) return;
      p.title = c.querySelector('.pt').value; p.statement = c.querySelector('.ps').value;
      p.timeLimit = c.querySelector('.ptl').value; p.memLimit = c.querySelector('.pml').value; p.points = c.querySelector('.ppt').value;
      p.cmp = c.querySelector('.pcmp').value;
      p.docKey = p.docKey; 
      p.fileIn = c.querySelector('.pfi').value.trim(); p.fileOut = c.querySelector('.pfo').value.trim();
      p.langs = [...c.querySelectorAll('.plang:checked')].map(l => l.value);
      // Chỉ những test đang mở (đã có ô nhập) mới đọc lại từ màn hình; các test khác giữ nguyên dữ liệu
      if (p.tests) c.querySelectorAll('details.tst').forEach(d => { const ti = d.querySelector('.ti'); if (ti) { const t = p.tests[+d.dataset.k]; t.in = ti.value; t.out = d.querySelector('.to').value; } });
    });
  };
  const bind = () => {
    const sumPts = () => { const t = problems.reduce((a, p) => a + (Number(document.querySelector(`.prob[data-i="${problems.indexOf(p)}"] .ppt`)?.value ?? p.points) || 0), 0); $('#sumpts').textContent = `Tổng điểm cả đề: ${+t.toFixed(2)} điểm (${problems.length} bài)`; };
    sumPts(); app.querySelectorAll('.ppt').forEach(i => i.oninput = sumPts);
    const norm = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]/g, '');
    const findProb = name => { const n = norm(name); return n ? problems.findIndex(p => { const t = norm(p.title); return t && (t === n || t.includes(n) || n.includes(t)); }) : -1; };
    const emptyFirst = () => problems.length === 1 && !problems[0].title.trim() && !problems[0].statement.trim() && !hasTests(problems[0]);
    $('#bulkd').onclick = () => $('#bulkdf').click(); $('#bulkz').onclick = () => $('#bulkzf').click();
    $('#bulkdf').onchange = guard(async ev => {
      grab(); const files = [...ev.target.files].sort((a, b) => natural(a.name, b.name)); if (!files.length) return;
      if (emptyFirst()) problems.length = 0;
      const keep = document.querySelector('#keepfmt')?.checked !== false; let n = 0;
      for (const f of files) {
        const base = f.name.replace(/\.[^.]+$/, ''), nm = f.name.toLowerCase(); let k = findProb(base), p;
        if (k < 0) { p = newProblem(); p.title = base; problems.push(p); } else p = problems[k];
        let text = ''; try { text = await readStatement(f); } catch (er) { if (!keep || nm.endsWith('.doc')) throw er; }
        if (keep && nm.endsWith('.docx')) { p.html = await wordHtml(f); delete p.docKey; delete p.pages; }
        else if (keep && nm.endsWith('.pdf')) { const r = await pdfImages(f); p.docKey = r.key; p.pages = r.pages; delete p.html; text = ''; }
        p.statement = text || `(Đề bài là tệp ${f.name} — xem ở khung đề bài.)`;
        const fi = /\b([\w-]+\.(?:INP|IN|INPUT))\b/i.exec(text), fo = /\b([\w-]+\.(?:OUT|OUTPUT|ANS))\b/i.exec(text); if (fi && fo) { p.fileIn = fi[1]; p.fileOut = fo[1]; }
        n++;
      }
      draw(); alert(`Đã nạp ${n} đề bài. Bước tiếp theo: nạp test cho các bài (nút "Nạp test nhiều bài từ 1 zip").`);
    });
    $('#bulkzf').onchange = guard(async ev => {
      const f = ev.target.files[0]; if (!f) return; grab();
      if (!window.JSZip) await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js');
      const zip = await JSZip.loadAsync(await f.arrayBuffer()), groups = new Map();
      for (const [path, ent] of Object.entries(zip.files)) {
        if (ent.dir || /(^|\/)__MACOSX\//.test(path)) continue; const parts = path.split('/'); if (parts.length < 2) continue;
        const g = groups.get(parts[0]) || []; g.push({ path: parts.slice(1).join('/'), text: await ent.async('string') }); groups.set(parts[0], g);
      }
      if (!groups.size) return alert('Trong zip chưa có thư mục nào. Cần dạng: TênBài/Test01/TênBài.INP, TênBài.OUT …');
      if (emptyFirst()) problems.length = 0;
      const names = [...groups.keys()].sort(natural); let sum = []; const used = new Set();
      names.forEach((nm, gi) => {
        const tests = pairTests(groups.get(nm)); if (!tests.length) return;
        let k = findProb(nm);
        if (k < 0) k = problems.findIndex(p => !hasTests(p) && !used.has(problems.indexOf(p)) && !names.some(o => findProb(o) === problems.indexOf(p)));
        if (k < 0) { const p = newProblem(); p.title = nm; problems.push(p); k = problems.length - 1; }
        used.add(k); problems[k].tests = tests; sum.push(`${nm}: ${tests.length} test → Bài ${k + 1}`);
      });
      draw(); alert(sum.length ? 'Đã nạp:\n' + sum.join('\n') : 'Không ghép được test trong zip.');
    });
    $('#addp').onclick = () => { grab(); problems.push(newProblem()); draw(); };
    $('#cancel').onclick = guard(home);
    app.querySelectorAll('[data-delp]').forEach(b => b.onclick = () => { if (problems.length > 1 && confirm('Xoá bài này?')) { grab(); problems.splice(+b.dataset.delp, 1); draw(); } });
    app.querySelectorAll('[data-addt]').forEach(b => b.onclick = guard(async () => { grab(); await loadT(+b.dataset.addt); problems[+b.dataset.addt].tests.push({ in: '', out: '', w: 1, open: true }); draw(); }));
    app.querySelectorAll('[data-loadt]').forEach(b => b.onclick = guard(async () => { grab(); b.textContent = 'Đang tải…'; await loadT(+b.dataset.loadt); draw(); }));
    // Ô nhập/kết quả của từng test chỉ được tạo khi mở test đó (đề lớn không làm đứng máy)
    const fillT = d => { const b = d.querySelector('.tb'); if (!d.open || b.dataset.on) return; const p = problems[+d.closest('.prob').dataset.i], t = p.tests[+d.dataset.k]; b.dataset.on = 1; b.innerHTML = `<label>Nhập<textarea class="ti" rows="3"></textarea></label><label>Kết quả đúng<textarea class="to" rows="3"></textarea></label>`; b.querySelector('.ti').value = t.in; b.querySelector('.to').value = t.out; };
    app.querySelectorAll('details.tst').forEach(d => { d.addEventListener('toggle', () => fillT(d)); fillT(d); });
    app.querySelectorAll('[data-delt]').forEach(b => b.onclick = ev => { ev.preventDefault(); grab(); const [i, k] = b.dataset.delt.split('.').map(Number); problems[i].tests.splice(k, 1); draw(); });
    app.querySelectorAll('[data-tall]').forEach(b => b.onclick = () => { const [i, on] = b.dataset.tall.split('.'); document.querySelectorAll(`.prob[data-i="${i}"] details.tst`).forEach(d => d.open = on === '1'); });
    app.querySelectorAll('[data-clrdoc]').forEach(b => b.onclick = () => { grab(); const p = problems[+b.dataset.clrdoc]; delete p.html; delete p.docKey; delete p.pages; draw(); });
    app.querySelectorAll('#keepfmt').forEach(c => c.onchange = () => { window.__keepfmt = c.checked; });
    app.querySelectorAll('.sfile').forEach(inp => inp.onchange = guard(async () => {
      const f = inp.files[0]; if (!f) return;
      grab(); const i = +inp.dataset.i, p = problems[i];
      const keep = document.querySelector('#keepfmt')?.checked !== false, nm = f.name.toLowerCase();
      let text = '', fmtNote = '';
      try { text = await readStatement(f); } catch (er) { if (!keep || nm.endsWith('.doc')) throw er; }
      if (keep && nm.endsWith('.docx')) { p.html = await wordHtml(f); delete p.docKey; delete p.pages; fmtNote = ' Đã giữ nguyên định dạng Word (bảng, chữ đậm, ảnh).'; }
      else if (keep && nm.endsWith('.pdf')) {
        const b = inp.parentElement.querySelector('.fstat') || inp, note = t => { inp.title = t; };
        const r = await pdfImages(f, (n, t) => note(`Đang xử lý trang ${n}/${t}`)); p.docKey = r.key; p.pages = r.pages; delete p.html; fmtNote = ` Đã giữ nguyên ${r.pages} trang PDF làm ảnh.`;
        text = '';
        if (!text) text = `(Đề bài là tệp PDF ${f.name}, ${r.pages} trang — xem ở khung đề bài của học sinh.)`;
      } else { delete p.html; delete p.docKey; delete p.pages; }
      if (p.statement && p.statement.trim() && !confirm('Đề bài đang có nội dung. Thay bằng nội dung từ tệp?')) return draw();
      p.statement = text;
      if (keep) { const fn = /\b([\w-]+\.(?:INP|IN|INPUT))\b/i.exec(text), fo = /\b([\w-]+\.(?:OUT|OUTPUT|ANS))\b/i.exec(text); if (fn && fo) { p.fileIn = fn[1]; p.fileOut = fo[1]; } }
      // Tên bài và tên đề lấy từ dòng đầu của tệp nếu đang để trống
      const first = p.pages ? '' : text.split('\n').find(l => l.trim());
      if (!p.title?.trim() && first) p.title = first.trim().slice(0, 100);
      if (!x.title?.trim() && first) x.title = first.trim().slice(0, 100);
      draw(); alert(`Đã nhập đề bài (${text.length} ký tự). Thầy/cô xem lại nội dung${/\.doc$/i.test(f.name) ? ', đặc biệt vì tệp .doc cũ có thể lẫn ký tự lạ' : ''}. ${fmtNote || ' Hình ảnh trong tệp không được nhập.'}`);
    }));
    app.querySelectorAll('.tfile').forEach(inp => inp.onchange = guard(async () => {
      grab(); const i = +inp.dataset.i, got = await readTestFiles(inp.files);
      if (!got.length) return alert('Không ghép được cặp tệp nhập/kết quả. Tên tệp cần dạng 1.in – 1.out, test01.inp – test01.out (hoặc thư mục chứa INPUT.TXT và OUTPUT.TXT).');
      if (!hasTests(problems[i]) || confirm(`Đã có test cũ. Thay bằng ${got.length} test mới? (Bấm Huỷ để thêm vào cuối)`)) problems[i].tests = got; else { await loadT(i); problems[i].tests.push(...got); }
      draw(); alert(`Đã nạp ${got.length} test.`);
    }));
    $('#save').onclick = guard(async () => {
      grab();
      const time = id => $(id).value ? new Date($(id).value).getTime() : 0;
      const exam = { id: x.id, kind: 'code', program: $('#program').value, grade: $('#grade').value, title: $('#title').value, subject: $('#subject').value, duration: $('#duration').value, maxViolations: $('#maxVio').value, tabKick: $('#tabKick').checked, comp: $('#comp').value,
        opensAt: time('#opensAt'), closesAt: time('#closesAt'), monitor: $('#monitor').checked, shareCode: $('#shareCode').checked, allowRedo: $('#allowRedo').checked, publish: $('#publish').checked, showTests: $('#showTests').checked, mode: $('#mode').value, lobby: x.lobby !== false, open: !!x.open,
        classes: [...document.querySelectorAll('.cl:checked')].map(c => c.value), problems };
      // Mỗi bài tải bộ test lên riêng (chỉ bài nào có thay đổi), rồi mới lưu đề nên không bị giới hạn dung lượng
      const btn = $('#save'); const label = btn?.textContent;
      // Nén gzip, cắt thành mảnh nhỏ rồi tải song song (bộ test lớn không còn bị giới hạn 1 MB)
      const todo = problems.map((p, i) => ({ p, i })).filter(({ p }) => p.tests && !(p.tk && p._sig === sig(p.tests)));
      const show = t => { if (btn) btn.textContent = t; };
      try {
        // Nén bài này trong lúc các bài trước đang tải lên; mảnh lớn hơn, 8 luồng song song, xác nhận các bài cùng lúc
        const PART = 2000000; let sent = 0, all = 0, active = 0; const mb = v => (v / 1e6).toFixed(1), q = []; let wake;
        const pump = async () => { for (;;) { const j = q.shift(); if (!j) { if (done && !active) return; await new Promise(r => { wake = r; setTimeout(r, 60); }); continue; }
          active++; try { await call('putTestPart', { key: j.t.key, i: j.n, data: j.data }).catch(e => { throw new Error(`Bài ${j.t.i + 1}: ${e.message}`); }); sent += j.data.length; show(`Đang tải ${mb(sent)}/${mb(all)} MB…`); } finally { active--; } } };
        let done = false;
        const workers = Array.from({ length: 8 }, pump);
        const compress = (async () => {
          for (const t of todo) {
            show(`Đang nén bộ test bài ${t.i + 1}…`);
            const tests = t.p.tests.slice(0, 100).map(q2 => ({ in: String(q2.in).replace(/\r/g, ''), out: String(q2.out).replace(/\r/g, ''), w: q2.w }));
            t.tmeta = tests.map(q2 => [q2.in.split('\n').filter(Boolean).length, q2.out.split('\n').filter(Boolean).length, Number(q2.w) || 1]);
            t.key = 'k' + Math.random().toString(36).slice(2, 12) + Date.now().toString(36).slice(-5);
            const b64 = await gzipB64(tests);
            if (b64 == null) { t.plain = tests; continue; }
            t.n = Math.ceil(b64.length / PART); if (t.n > 60) throw new Error(`Bài ${t.i + 1}: bộ test quá lớn (sau khi nén vẫn hơn 100 MB). Hãy bớt test hoặc rút gọn dữ liệu.`);
            all += b64.length; for (let n = 0; n < t.n; n++) q.push({ t, n, data: b64.slice(n * PART, (n + 1) * PART) }); wake?.();
          }
        })();
        try { await compress; } finally { done = true; wake?.(); }
        await Promise.all(workers);
        show('Đang xác nhận các bài…');
        await Promise.all(todo.map(async t => {
          const r = t.plain ? await call('putTests', { key: t.key, tests: t.plain }) : await call('commitTests', { key: t.key, n: t.n, tmeta: t.tmeta });
          t.p.tk = t.key; t.p.tmeta = r.tmeta; t.p._sig = sig(t.p.tests);
        }));
      } catch (e) { show(label); throw e; }
      const slim = { ...exam, problems: problems.map(({ tests, _sig, samples, ...p }) => p) };
      if (JSON.stringify(slim).length > 4000000) { if (btn) btn.textContent = label; return alert('Phần đề bài (Word/hình) quá lớn, hãy bớt tệp hoặc bỏ tick "Giữ nguyên định dạng".'); }
      try { await call('saveExam', { exam: slim }); } finally { if (btn) btn.textContent = label; }
      await home();
    });
  };
  draw();
}

const newProblem = () => ({ title: '', statement: '', langs: ['python', 'cpp'], timeLimit: 2, memLimit: 256, points: 10, cmp: 'lines', tests: [{ in: '', out: '', w: 1 }] });

const gzipB64 = async tests => {
  if (typeof CompressionStream === 'undefined') return null;
  const buf = new Uint8Array(await new Response(new Blob([JSON.stringify(tests)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
  let bin = ''; for (let i = 0; i < buf.length; i += 32768) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 32768));
  return btoa(bin);
};
const hasTests = p => p.tests ? p.tests.some(t => t.in || t.out) : (p.tmeta || []).length > 0;
const tcount = p => p.tests ? p.tests.length : (p.tmeta || []).length;
const pts = p => { const n = Math.max(1, p.tests ? p.tests.reduce((a, t) => a + (Number(t.w) || 1), 0) : (p.tmeta || []).reduce((a, m) => a + (Number(m[2]) || 1), 0)); return +((Number(p.points) || 10) / n).toFixed(3); };
function problemCard(p, i) {
  return `<section class="card prob" data-i="${i}"><div class="crow"><h3 style="margin:0">Bài ${i + 1}</h3><button class="red" data-delp="${i}">Xoá bài</button></div>
    <label>Tên bài<input class="pt" value="${esc(p.title || '')}"></label>
    <p><b>Đề bài</b> — gõ trực tiếp hoặc nhập từ tệp máy tính: <input type="file" class="sfile" data-i="${i}" accept=".docx,.doc,.pdf"> <label style="display:inline;margin-left:10px"><input type="checkbox" id="keepfmt" ${window.__keepfmt === false ? '' : 'checked'}> Giữ nguyên định dạng của tệp (khuyên dùng)</label></p>
    ${p.pages ? `<p class="muted">📄 Đang dùng đề dạng PDF ${p.pages} trang. <button class="alt" data-clrdoc="${i}">Bỏ, dùng chữ</button></p>` : p.html ? `<p class="muted">📄 Đang dùng đề giữ định dạng Word. <button class="alt" data-clrdoc="${i}">Bỏ, dùng chữ</button></p>` : ''}
    <label>Nội dung đề bài (mô tả, khuôn dạng dữ liệu vào/ra, giới hạn)<textarea class="ps" rows="9">${esc(p.statement || '')}</textarea></label>
    <div class="grid"><label>Thời gian (giây, Python tự nhân đôi)<input class="ptl" type="number" min="0.1" max="10" step="0.1" value="${p.timeLimit ?? 2}"></label>
      <label>Bộ nhớ (MB)<input class="pml" type="number" min="16" max="512" value="${p.memLimit ?? 256}"></label>
      <label>Tổng điểm của bài (các test chia đều)<input class="ppt" type="number" min="0" step="0.5" value="${p.points ?? 10}"></label>
      <label>So sánh kết quả<select class="pcmp"><option value="lines" ${p.cmp !== 'tokens' ? 'selected' : ''}>Từng dòng (bỏ qua khoảng trắng cuối dòng)</option><option value="tokens" ${p.cmp === 'tokens' ? 'selected' : ''}>Từng từ (bỏ qua xuống dòng, khoảng trắng)</option></select></label></div>
    <div class="grid"><label>Tên tệp vào (để trống nếu đọc từ bàn phím, ví dụ COIN.INP)<input class="pfi" value="${esc(p.fileIn || '')}" placeholder="tự nhận từ đề bài"></label>
      <label>Tên tệp ra (ví dụ COIN.OUT)<input class="pfo" value="${esc(p.fileOut || '')}" placeholder="tự nhận từ đề bài"></label></div>
    <p class="muted" style="margin:2px 0 8px">Nếu có tên tệp: học sinh viết nhập/xuất qua tệp hay qua bàn phím (cin/cout, input/print) đều được chấm đúng. Để trống cả hai: hệ thống tự tìm tên tệp .INP/.OUT trong đề bài.</p>
    <p>Ngôn ngữ cho phép: ${['python', 'cpp'].map(l => `<label style="display:inline;margin-right:14px"><input type="checkbox" class="plang" value="${l}" ${(p.langs || ['python', 'cpp']).includes(l) ? 'checked' : ''}>${CODE_LANG[l]}</label>`).join('')}</p>
    <h4>Bộ test chấm điểm (học sinh không thấy) — ${tcount(p)} test</h4>
    <p class="muted">Nạp test từ tệp .zip (một bài): trong zip có một thư mục, thư mục đó chứa các thư mục Test01, Test02… và mỗi thư mục có một tệp nhập (.INP) và một tệp kết quả (.OUT). Cũng nhận nhiều tệp rời (1.in – 1.out, 2.in – 2.out…). Hoặc nhập tay từng test bên dưới.</p>
    <p><input type="file" class="tfile" data-i="${i}" multiple accept=".zip,.in,.inp,.out,.ans,.txt,.input,.output"></p>
    <p><button class="alt" data-tall="${i}.1">Hiện tất cả test</button> <button class="alt" data-tall="${i}.0">Ẩn tất cả test</button></p>
    ${p.tests ? p.tests.map((t, k) => `<details class="tst" data-k="${k}" ${t.open ? 'open' : ''}><summary><b>Test ${k + 1}</b> <span class="muted">— ${t.in.length > 3000 ? Math.round(t.in.length / 1000) + ' KB' : String(t.in).split('\n').filter(Boolean).length + ' dòng'} nhập · ${pts(p)} điểm</span> <button class="red" data-delt="${i}.${k}">✕</button></summary><div class="crow tb"></div></details>`).join('')
      : `<p class="muted">Bộ test đã lưu (${tcount(p)} test) không tải về trình duyệt cho nhẹ máy. <button class="alt" data-loadt="${i}">✏️ Xem / sửa test của bài này</button></p><div class="tmeta">${(p.tmeta || []).map((m, k) => `<span class="tcase">Test ${k + 1}: ${m[0]}→${m[1]} dòng</span>`).join('')}</div>`}
    <button class="alt" data-addt="${i}">+ Thêm test</button></section>`;
}

async function judgeSettings() {
  clearInterval(poll);
  const j = await call('getJudge');
  app.innerHTML = `<div class="card"><h2>⚙️ Máy chấm bài lập trình</h2>
    <p class="muted">Bài lập trình được chạy và chấm trên một "máy chấm" bên ngoài (Judge0). Mặc định dùng máy chấm công cộng miễn phí, có thể bị giới hạn lượt khi cả lớp nộp cùng lúc. Khi có máy chấm riêng, chỉ cần đổi địa chỉ ở đây.</p>
    <label>Địa chỉ máy chấm <span class="muted">(mỗi dòng một địa chỉ: máy đầu được ưu tiên, các máy sau là dự phòng khi máy trước bận hoặc lỗi)</span><textarea id="jurl" rows="3">${esc(j.url)}</textarea></label>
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
  for (let guardN = 0; guardN < 300; guardN++) {
    let r; try { r = await call('gradeCode', { id, all, rev }); } catch (e) { say('Máy chấm phản hồi chậm (' + e.message + '). Tự thử lại…'); await new Promise(ok => setTimeout(ok, 6000)); continue; }
    say(r.failed ? `Máy chấm đang bận (${r.err}). Tự chấm lại… còn ${r.left} bài` : `Đang chấm… còn ${r.left} bài`);
    if (!r.left) break;
    if (r.failed && !r.done && !r.progress) await new Promise(ok => setTimeout(ok, 6000));
  }
}

// Danh sách nộp bài / bảng xếp hạng kiểu bảng chấm; bấm "Xem chi tiết" để xem mã nguồn
async function submissionsPage(id, exam, tab) {
  clearInterval(poll);
  const [sub, ge] = await Promise.all([call('submissions', { id }), call('getExam', { id })]);
  exam = ge.exam;
  const max = sub.max, rank = sub.rank; // cùng một nguồn số liệu với bảng xếp hạng trong phòng thi
  app.innerHTML = `<button class="alt" id="back">← Kết quả</button> <button id="t1" class="${tab === 'list' ? '' : 'alt'}">📋 Danh sách nộp bài (${sub.rows.length})</button> <button id="t2" class="${tab === 'rank' ? '' : 'alt'}">🏆 Bảng xếp hạng</button> <button class="alt" id="rf">Làm mới</button>
    <h2>${esc(exam.title)}</h2><div id="subbox"></div>`;
  $('#back').onclick = guard(() => results(id)); $('#t1').onclick = guard(() => submissionsPage(id, exam, 'list')); $('#t2').onclick = guard(() => submissionsPage(id, exam, 'rank')); $('#rf').onclick = guard(() => submissionsPage(id, exam, tab));
  if (tab === 'rank') return rankList($('#subbox'), rank, max);
  subList($('#subbox'), sub.rows, { onOpen: async r => {
    const d = await call('papers', { id, attemptIds: [r.aid] }), p = d.papers[0], q = p?.problems[r.pi];
    if (!q) return alert('Không đọc được bài nộp.');
    subDetail({ ...r, code: q.code, tests: q.tests || [], compile: q.compile || '' });
  } });
}

// Xuất code của học sinh thành tệp zip: Lớp / Họ tên_mã / BaiN_tên.cpp|py, kèm bảng điểm ketqua.csv
async function zipCode(id, cls, rows, exam) {
  const list = rows.filter(r => r.submittedAt && (!cls || r.cls === cls));
  if (!list.length) return alert('Chưa có bài nộp nào để tải.');
  if (!window.JSZip) await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js');
  const zip = new JSZip(), clean = t => String(t || '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'x';
  const ext = { cpp: 'cpp', python: 'py' }, csv = ['Lớp,Mã,Họ tên,Điểm'], btn = $('#zipCode');
  for (let i = 0; i < list.length; i += 15) {
    btn.textContent = `Đang gom ${Math.min(i + 15, list.length)}/${list.length}…`;
    const d = await call('papers', { id, attemptIds: list.slice(i, i + 15).map(r => r.id) });
    for (const p of d.papers) {
      const dir = `${clean(p.cls)}/${clean(p.name)}_${clean(p.code)}/`;
      p.problems.forEach((q, k) => { if (q.code) zip.file(`${dir}Bai${k + 1}_${clean(q.title)}.${ext[q.lang] || 'txt'}`, q.code); });
      (p.redos || []).forEach((rd, n) => (rd.problems || []).forEach((q, k) => q && q.code && zip.file(`${dir}nop_lai_${n + 1}/Bai${k + 1}.${ext[q.lang] || 'txt'}`, q.code)));
      csv.push([p.cls, p.code, p.name, p.pending ? 'chờ chấm' : p.score].map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','));
    }
  }
  zip.file('ketqua.csv', '\ufeff' + csv.join('\r\n'));
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' }), a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `code_${clean(exam.title)}${cls ? '_' + clean(cls) : ''}.zip`; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 20000); btn.textContent = '📦 Tải code (zip)';
}

function codePaperView(id, d, p) {
  const ids = window.__rowIds || [], at = ids.indexOf(p.id), prev = ids[at - 1], next = ids[at + 1];
  const V = { AC: '✓', WA: '✗ sai', TLE: '⏱ quá giờ', RE: '⚠ lỗi chạy', MLE: '⚠ bộ nhớ', CE: '⚠ biên dịch', EMPTY: 'chưa làm', ERR: '⚠' };
  app.innerHTML = `<button class="alt" id="back">← Kết quả</button> ${prev ? '<button class="alt" id="pv">← Bạn trước</button>' : ''}${next ? '<button class="alt" id="nx">Bạn sau →</button>' : ''} <button class="alt" id="dl1">⬇ Tải code bài này</button><div class="card"><h2>${esc(p.name)} — ${esc(p.cls)}</h2>
    ${(p.redos || []).length ? `<p class="muted">Học sinh đã nộp lại ${p.redos.length} lần (không tính điểm chính thức): ${p.redos.map(r => `${r.score}/${r.max} lúc ${when(r.at)}`).join('; ')}</p>` : ''}
    <p>Điểm hiện tại: <b>${p.pending ? 'chờ chấm' : p.score}</b>${p.edited ? ` (điểm gốc ${p.original?.score ?? ''}; sửa lúc ${when(p.edited.at)}: ${esc(p.edited.note)})` : ''}</p></div>` +
    p.problems.map((q, k) => `<section class="card"><b>Bài ${k + 1}. ${esc(q.title)}</b> ${q.tests ? `— đạt ${q.passed}/${q.total} test (${CODE_LANG[q.lang] || ''})` : ''}
      <div class="tests">${(q.tests || []).map((t, n) => `<span class="tcase">Test ${n + 1}: ${V[t.v] || t.v}${t.t ? ' · ' + t.t + 's' : ''}</span>`).join('')}</div>
      ${q.compile ? `<pre class="cout bad">${esc(q.compile)}</pre>` : ''}<pre class="cout">${esc(q.code || '(bỏ trống)')}</pre></section>`).join('') +
    `<div class="card"><label>Sửa điểm thủ công (không vượt tổng điểm của đề)<input type="number" id="score" min="0" step="0.05" value="${p.edited?.manual ? p.score : ''}"></label>
    <label>Lý do chỉnh sửa (bắt buộc)<input id="note" maxlength="300"></label><button id="saveEdit">Lưu điểm</button></div>`;
  scrollTo(0, 0);
  $('#back').onclick = guard(() => results(id));
  if (prev) $('#pv').onclick = guard(() => paper(id, prev)); if (next) $('#nx').onclick = guard(() => paper(id, next));
  $('#dl1').onclick = guard(async () => {
    if (!window.JSZip) await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js');
    const zip = new JSZip(), ext = { cpp: 'cpp', python: 'py' }, nm = t => String(t || '').replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 60) || 'x';
    p.problems.forEach((q, k) => q.code && zip.file(`Bai${k + 1}_${nm(q.title)}.${ext[q.lang] || 'txt'}`, q.code));
    const a = document.createElement('a'); a.href = URL.createObjectURL(await zip.generateAsync({ type: 'blob' })); a.download = `${nm(p.cls)}_${nm(p.name)}.zip`; a.click();
  });
  $('#saveEdit').onclick = guard(async () => {
    if (!$('#note').value.trim()) return alert('Hãy ghi lý do chỉnh sửa.');
    await call('editResult', { id, attemptId: p.id, score: $('#score').value, note: $('#note').value });
    alert('Đã lưu.'); await results(id);
  });
}
