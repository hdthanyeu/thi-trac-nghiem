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
const lessonView = l => `<div class="card"><h2>${esc(l.title)}</h2>${l.subject ? `<p class="muted">${esc(l.subject)}</p>` : ''}
  <div class="lesson word">${cleanHtml(l.html, l.images)}</div><div class="lesson">${rich(l.text, l.images)}</div>${(l.videos || []).map(videoView).join('')}</div>`;

const PROGRAMS = [['chuyen', 'Chương trình chuyên'], ['coban', 'Chương trình cốt lõi (cơ bản)']];
const GRADES = ['10', '11', '12'];
const groupName = x => [PROGRAMS.find(p => p[0] === x.program)?.[1], x.grade && 'Khối ' + x.grade].filter(Boolean).join(' · ') || 'Chưa phân loại';
// Hai ô chọn chương trình và khối trong trang giáo viên
const groupSelects = x => `<label>Chương trình<select id="program">${[['', 'Chưa phân loại'], ...PROGRAMS].map(([v, t]) => `<option value="${v}" ${v === (x.program || '') ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
  <label>Khối<select id="grade">${['', ...GRADES].map(v => `<option value="${v}" ${v === (x.grade || '') ? 'selected' : ''}>${v ? 'Khối ' + v : 'Chưa chọn'}</option>`).join('')}</select></label>`;

// Cặp rồng vàng uốn đứng, quay đầu vào nhau (SVG tự vẽ, thân uốn lượn nhờ hoạt ảnh)
function dragonPair() {
  const wave = `<animate attributeName="d" dur="3s" repeatCount="indefinite" calcMode="spline" keySplines=".45 0 .55 1;.45 0 .55 1" keyTimes="0;.5;1" values="M170 36 C120 70 110 120 150 160 C195 205 170 260 110 275 C75 284 45 280 42 262;M170 36 C128 76 104 118 150 160 C190 208 176 254 110 275 C72 288 50 274 42 262;M170 36 C120 70 110 120 150 160 C195 205 170 260 110 275 C75 284 45 280 42 262"/>`;
  // Thân thon dần từ đuôi đến bụng: vẽ từng đoạn của đường cong với bề dày khác nhau
  const seg = (from, to, w, stroke, extra = '') => `<path d="M170 36 C120 70 110 120 150 160 C195 205 170 260 110 275 C75 284 45 280 42 262" pathLength="100" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-dasharray="${to - from} ${100 - to + from}" stroke-dashoffset="${-from}" ${extra}>${wave}</path>`;
  const layer = (grow, stroke, extra) => seg(0, 34, 10 + grow, stroke, extra) + seg(24, 60, 18 + grow, stroke, extra) + seg(50, 100, 28 + grow, stroke, extra);
  const claw = (x, y, r) => `<g transform="translate(${x} ${y}) rotate(${r})" stroke="#92400e" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M0 0 q10 -4 24 2" fill="none" stroke-width="7"/><path d="M0 0 q10 -4 24 2" fill="none" stroke="url(#gold)" stroke-width="4"/><g fill="#fffbeb"><path d="M22 2 q8 -6 14 -4 q-4 4 -8 8z"/><path d="M22 2 q9 1 14 6 q-6 1 -10 -2z"/><path d="M20 0 q6 -10 12 -10 q-2 6 -6 11z"/></g></g>`;
  const one = flip => `<svg class="dr" viewBox="-20 -10 250 350" xmlns="http://www.w3.org/2000/svg" ${flip ? 'style="transform:scaleX(-1)"' : ''}><g class="drb" style="animation-delay:${flip ? '-1.6s' : '0s'}">
    <g class="flame"><path d="M172 40 C150 20 160 4 166 -8 C170 6 178 8 176 -6 C186 8 190 26 180 38 C190 30 196 18 194 8 C206 28 194 46 172 40z" fill="url(#fire)" stroke="#b45309" stroke-width="1.6"/><path d="M172 38 C160 30 156 18 162 8 C166 18 170 20 172 14 C178 22 180 30 172 38z" fill="#fef08a"/></g>
    ${layer(10, '#92400e')}${layer(0, 'url(#gold)')}
    <path d="M170 36 C120 70 110 120 150 160 C195 205 170 260 110 275 C75 284 45 280 42 262" pathLength="100" fill="none" stroke="#fffbeb" stroke-width="5" stroke-linecap="round" stroke-dasharray="46 54" stroke-dashoffset="-48" opacity=".65" transform="translate(-5 -7)">${wave}</path>
    ${claw(156, 152, -20)}${claw(112, 288, 80)}${claw(168, 236, 25)}
    <g transform="translate(42 262) rotate(-28) scale(.95)"><g class="head">
      <path d="M-8 -14 q-18 -28 -50 -22 q14 8 4 20 q-18 -6 -32 6 q22 14 48 8 q16 6 30 -12z" fill="url(#fire)" stroke="#b45309" stroke-width="2"/>
      <path d="M2 -20 C0 -42 -14 -52 -30 -58 C-12 -48 -8 -36 14 -24z" fill="#fef3c7" stroke="#92400e" stroke-width="2"/>
      <path d="M-14 -16 C8 -30 40 -26 60 -10 C70 -4 68 8 56 10 L42 10 C46 24 30 30 12 24 C-6 18 -16 6 -14 -16z" fill="url(#gold)" stroke="#92400e" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M14 24 C34 34 56 26 58 12 L42 10 C40 20 28 24 14 24z" fill="#b91c1c" stroke="#92400e" stroke-width="2"/><path d="M44 10l3 8 3-8zM52 10l3 7 2-7z" fill="#fff"/><circle cx="58" cy="-2" r="2" fill="#92400e"/>
      <path d="M10 -14 q10 -8 22 -2" stroke="#92400e" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="24" cy="-6" r="5" fill="#fff" stroke="#92400e" stroke-width="1.5"/><circle cx="25.5" cy="-6" r="2.6" fill="#7f1d1d"/>
      <g class="whisk" fill="none" stroke="#fbbf24" stroke-width="2.5" stroke-linecap="round"><path d="M56 8 C80 24 100 10 112 30"/><path d="M54 -4 C80 -10 96 -30 116 -24"/></g>
    </g></g></g></svg>`;
  return `<div class="dragons" aria-hidden="true"><svg width="0" height="0"><defs>
    <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff7c2"/><stop offset=".45" stop-color="#fbbf24"/><stop offset="1" stop-color="#d97706"/></linearGradient>
    <linearGradient id="fire" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fde047"/><stop offset="1" stop-color="#ef4444"/></linearGradient></defs></svg>${one(false)}${one(true)}</div>`;
}
