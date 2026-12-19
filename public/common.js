const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Các dòng mã lập trình (từ dòng thứ hai) được hiển thị trong khung chữ đều nét
const isCode = l => /^(\s{2,}|\t)\S/.test(l) || /^\s*(def |for .+:|while .+:|if .+:|elif |else:|print\(|return\b|import |from \w+ import|class \w+|#|<\/?[a-z!]|SELECT |FROM |WHERE )/.test(l)
  || /^\s*[A-Za-z_][\w\[\]]*\s*([-+*\/]?=)(?!=)[^$]*$/.test(l) || /^\s*[A-Za-z_][\w.]*\(.*\)\s*;?$/.test(l);
function blocks(s) {
  let out = '', code = [], text = [];
  const flush = () => {
    if (code.length) out += (text.length ? esc(text.join('\n')) : '') + `<code class="block">${esc(code.join('\n'))}</code>`, text = [], code = [];
  };
  String(s ?? '').split('\n').forEach((l, i) => {
    if (i && isCode(l)) code.push(l);
    else { flush(); text.push(l); }
  });
  flush();
  return out + esc(text.join('\n'));
}
const rich = (s, images) => blocks(s).replace(/\[\[img:(\w+)\]\]/g, (m, k) =>
  /^data:image\/(png|jpeg|gif);base64,[\w+/=]+$/.test(images?.[k] || '') ? `<img src="${images[k]}" alt="hình">` : '');
const mathify = el => window.renderMathInElement && renderMathInElement(el, { ignoredTags: ['script', 'style', 'textarea', 'pre', 'code'], delimiters: [
  { left: '$$', right: '$$', display: true }, { left: '$', right: '$', display: false }], throwOnError: false });
async function api(action, data = {}) {
  const r = await fetch('/api', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...data }) });
  const j = await r.json().catch(() => ({ error: 'Máy chủ không phản hồi (' + r.status + ').' }));
  if (!r.ok) throw Object.assign(new Error(j.error), { status: r.status });
  return j;
}
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};
const explainHtml = (t, images) => t ? `<div class="explain">💡 <b>Giải thích:</b> ${rich(t, images)}</div>` : '';
// Chỉ giữ các thẻ trình bày của tài liệu Word, bỏ mọi thuộc tính lạ
function cleanHtml(html, images) {
  const ok = /^(P|H[1-6]|UL|OL|LI|TABLE|THEAD|TBODY|TR|TD|TH|STRONG|EM|U|BR|SUP|SUB|S)$/;
  const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
  const walk = n => [...n.childNodes].map(c => {
    if (c.nodeType === 3) return rich(c.textContent, images);
    if (c.nodeType !== 1 || /^(SCRIPT|STYLE|IFRAME)$/.test(c.tagName)) return '';
    if (!ok.test(c.tagName)) return walk(c);
    const tag = c.tagName.toLowerCase();
    if (tag === 'br') return '<br>';
    const span = ['colspan', 'rowspan'].map(a => /^\d+$/.test(c.getAttribute(a) || '') ? ` ${a}="${c.getAttribute(a)}"` : '').join('');
    return `<${tag}${span}>${walk(c)}</${tag}>`;
  }).join('');
  return walk(doc.body);
}
// Một câu hỏi đang làm (chưa có đáp án)
function questionBody(q, j, a, images) {
  return q.type === 'mc' ? q.opts.map((o, i) => `<label class="opt"><input type="radio" name="q${j}" value="${i}" ${a === i ? 'checked' : ''}><b>${'ABCD'[i]}.</b> ${rich(o, images)}</label>`).join('')
    : q.type === 'tf' ? q.items.map((t, i) => `<div class="opt tf"><span><b>${'abcd'[i]})</b> ${rich(t, images)}</span><span>
        <label><input type="radio" name="q${j}_${i}" value="1" ${a?.[i] === true ? 'checked' : ''}>Đúng</label><label><input type="radio" name="q${j}_${i}" value="0" ${a?.[i] === false ? 'checked' : ''}>Sai</label></span></div>`).join('')
    : `<input name="q${j}" maxlength="30" placeholder="Nhập đáp án" value="${esc(a ?? '')}">`;
}
function readAnswer(el, questions, answers) {
  const m = /^q(\d+)(?:_(\d+))?$/.exec(el.name || ''); if (!m) return false;
  const j = +m[1], q = questions[j];
  if (q.type === 'mc') answers[j] = +el.value;
  else if (q.type === 'tf') { answers[j] = answers[j] || q.items.map(() => null); answers[j][+m[2]] = el.value === '1'; }
  else answers[j] = el.value;
  return true;
}
function answerView(result) {
  return result.review.map((q, j) => {
    let body = '';
    if (q.type === 'mc') body = q.opts.map((o, i) => `<div class="opt ${i === q.correct ? 'ok' : i === q.chosen ? 'bad' : ''}"><b>${'ABCD'[i]}.</b> <span>${rich(o, result.images)}</span>${i === q.chosen ? ' <i>(em chọn)</i>' : ''}</div>`).join('');
    else if (q.type === 'tf') body = q.items.map((t, i) => {
      const c = q.chosen?.[i];
      return `<div class="opt ${c === q.correct[i] ? 'ok' : 'bad'}"><b>${'abcd'[i]})</b> <span>${rich(t, result.images)}</span> <i>Đáp án: ${q.correct[i] ? 'Đúng' : 'Sai'} · Em chọn: ${c === true ? 'Đúng' : c === false ? 'Sai' : '—'}</i></div>` + explainHtml(q.itemExplain?.[i], result.images);
    }).join('');
    else body = `<div class="opt">Đáp án: <b>${esc(q.correct)}</b> · Em trả lời: <b>${esc(q.chosen || '—')}</b></div>`;
    return `<section class="card"><p class="q"><b>Câu ${j + 1}.</b> ${rich(q.q, result.images)}</p>${body}${explainHtml(q.explain, result.images)}</section>`;
  }).join('');
}

// Video: YouTube, Google Drive hoặc file mp4/webm
function videoView(url) {
  const yt = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/.exec(url);
  const dr = /drive\.google\.com\/(?:file\/d\/|open\?id=)([\w-]+)/.exec(url);
  const frame = src => `<div class="video"><iframe src="${src}" allow="fullscreen; encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`;
  if (yt) return frame('https://www.youtube-nocookie.com/embed/' + yt[1]);
  if (dr) return frame(`https://drive.google.com/file/d/${dr[1]}/preview`);
  if (/^https:\/\/[^\s"']+\.(mp4|webm)(\?[^\s"']*)?$/i.test(url)) return `<video class="video-file" controls preload="metadata" src="${esc(url)}"></video>`;
  return /^https:\/\//.test(url) ? `<p><a href="${esc(url)}" target="_blank" rel="noopener">${esc(url)}</a></p>` : '';
}
// Bài giảng PowerPoint: xem từng slide, nút Trước/Tiếp, phím mũi tên, toàn màn hình
// Chuyển liên kết giáo viên dán thành địa chỉ nhúng. Tệp .ppt/.pptx công khai được chiếu bằng PowerPoint trực tuyến nên giữ nguyên hiệu ứng.
function embedUrl(raw) {
  let u = String(raw || '').trim();
  const fr = /<iframe[^>]*\ssrc=["']([^"']+)["']/i.exec(u); if (fr) u = fr[1].replace(/&amp;/g, '&');
  if (!u) return '';
  // Tệp PowerPoint trên Google Drive: mặc định chiếu bằng PowerPoint trực tuyến (giữ hiệu ứng); gõ "xem:" trước liên kết để dùng trình xem của Drive
  const dr = /^(xem:)?\s*https?:\/\/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?[^#]*?id=)([\w-]{15,})/i.exec(u);
  if (dr) return dr[1] ? `https://drive.google.com/file/d/${dr[2]}/preview` : 'https://view.officeapps.live.com/op/embed.aspx?src=' + encodeURIComponent('https://drive.google.com/uc?export=download&id=' + dr[2]);
  if (/drive\.google\.com\/drive\/(u\/\d+\/)?folders/i.test(u)) return '';
  if (!/^https?:\/\//i.test(u)) u = location.origin + '/bai-giang/' + encodeURIComponent(u.replace(/^\/?(bai-giang\/)?/, ''));
  u = u.replace(/^http:/i, 'https:');
  let g;
  if ((g = /^(https:\/\/docs\.google\.com\/presentation\/d\/(?:e\/)?[\w-]+)\/(?:pub|edit|view|preview|embed)?/.exec(u)))
    return g[1] + '/' + (/\/d\/e\//.test(u) ? 'embed' : 'embed') + '?start=false&loop=false&delayms=3000';
  if (/\.pptx?($|[?#])/i.test(u) && !/officeapps\.live\.com/.test(u)) return 'https://view.officeapps.live.com/op/embed.aspx?src=' + encodeURIComponent(u);
  return u;
}
const embedView = l0 => { const l = { ...l0, embed: embedUrl(l0.embed) || l0.embed }; return `<div class="deck embedded"><div class="eframe"><iframe src="${esc(l.embed)}" allowfullscreen allow="fullscreen" loading="lazy" title="Bài giảng"></iframe></div>
  <div class="dctl"><button type="button" class="alt dfull">⛶ Toàn màn hình</button><a class="btnlink" href="${esc(l.embed)}" target="_blank" rel="noopener">↗ Mở ở cửa sổ mới</a></div></div>`; };
const deckView = l => l.embed ? embedView(l) : !l.slides?.length ? '' : `<div class="deck" tabindex="0"><div class="dbar"><b class="dcount">1 / ${l.slides.length}</b><div class="dprog"><i></i></div></div>
  <div class="stage">${l.slides.map((s, i) => `<section class="slide${i ? '' : ' on'}">${s.title ? `<h3>${esc(s.title)}</h3>` : ''}<div class="sbody">${rich(s.body, l.images)}</div></section>`).join('')}</div>
  <div class="dctl"><button type="button" class="alt dprev">← Slide trước</button><button type="button" class="alt dfull">⛶ Toàn màn hình</button><button type="button" class="dnext">Slide tiếp →</button></div></div>`;
function initDeck(root) {
  root.querySelectorAll('.deck.embedded').forEach(d => { d.querySelector('.dfull').onclick = () => document.fullscreenElement ? document.exitFullscreen() : d.requestFullscreen?.(); });
  root.querySelectorAll('.deck:not(.embedded)').forEach(d => {
    const sl = [...d.querySelectorAll('.slide')]; let i = 0;
    const show = n => { i = Math.min(Math.max(n, 0), sl.length - 1); sl.forEach((s, k) => s.classList.toggle('on', k === i));
      d.querySelector('.dcount').textContent = `${i + 1} / ${sl.length}`; d.querySelector('.dprog i').style.width = ((i + 1) / sl.length * 100) + '%';
      d.querySelector('.dprev').disabled = i === 0; d.querySelector('.dnext').disabled = i === sl.length - 1; mathify(sl[i]); };
    d.querySelector('.dprev').onclick = () => show(i - 1); d.querySelector('.dnext').onclick = () => show(i + 1);
    d.querySelector('.dfull').onclick = () => document.fullscreenElement ? document.exitFullscreen() : d.requestFullscreen?.();
    d.onkeydown = e => { if (e.key === 'ArrowRight' || e.key === 'PageDown') { show(i + 1); e.preventDefault(); } if (e.key === 'ArrowLeft' || e.key === 'PageUp') { show(i - 1); e.preventDefault(); } };
    show(0);
  });
}
const lessonView = l => `<div class="card"><h2>${esc(l.title)}</h2>${l.subject ? `<p class="muted">${esc(l.subject)}</p>` : ''}${deckView(l)}
  <div class="lesson word">${cleanHtml(l.html, l.images)}</div><div class="lesson">${rich(l.text, l.images)}</div>${(l.videos || []).map(videoView).join('')}</div>`;

const PROGRAMS = [['chuyen', 'Chương trình chuyên'], ['coban', 'Chương trình cốt lõi (cơ bản)']];
const GRADES = ['10', '11', '12'];
const groupName = x => [PROGRAMS.find(p => p[0] === x.program)?.[1], x.grade && 'Khối ' + x.grade].filter(Boolean).join(' · ') || 'Chưa phân loại';
// Hai ô chọn chương trình và khối trong trang giáo viên
const groupSelects = x => `<label>Chương trình<select id="program">${[['', 'Chưa phân loại'], ...PROGRAMS].map(([v, t]) => `<option value="${v}" ${v === (x.program || '') ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
  <label>Khối<select id="grade">${['', ...GRADES].map(v => `<option value="${v}" ${v === (x.grade || '') ? 'selected' : ''}>${v ? 'Khối ' + v : 'Chưa chọn'}</option>`).join('')}</select></label>`;
