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

// Hai rồng vàng chạy từ hai bên vào, gặp nhau ở giữa rồi cùng bay thẳng lên trời (SVG tự vẽ)
function dragonPair() {
  const wave = `<animate attributeName="d" dur="1.6s" repeatCount="indefinite" calcMode="spline" keySplines=".45 0 .55 1;.45 0 .55 1" keyTimes="0;.5;1" values="M20 150 C60 85 105 85 145 140 S225 195 270 135 S345 65 396 92;M20 148 C60 112 105 68 145 130 S225 172 270 146 S345 92 396 92;M20 150 C60 85 105 85 145 140 S225 195 270 135 S345 65 396 92"/>`;
  // Thân thon dần: vẽ từng đoạn của đường cong với bề dày khác nhau (đuôi nhỏ, bụng to, cổ vừa)
  const seg = (a, b, w, stroke, extra = '') => `<path d="M20 150 C60 85 105 85 145 140 S225 195 270 135 S345 65 396 92" pathLength="100" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-dasharray="${b - a} ${100 - b + a}" stroke-dashoffset="${-a}" ${extra}>${wave}</path>`;
  const layer = (g, stroke, extra) => seg(0, 28, 12 + g, stroke, extra) + seg(18, 52, 24 + g, stroke, extra) + seg(42, 84, 38 + g, stroke, extra) + seg(74, 100, 28 + g, stroke, extra);
  const leg = (x, y, d) => `<g transform="translate(${x} ${y})"><g class="leg" style="animation-delay:${d}s">
      <path d="M0 0 C9 14 -8 26 -2 42" fill="none" stroke="#92400e" stroke-width="16" stroke-linecap="round"/><path d="M0 0 C9 14 -8 26 -2 42" fill="none" stroke="url(#gold)" stroke-width="10" stroke-linecap="round"/>
      <g fill="none" stroke-linecap="round"><path d="M-2 42 l-11 8 M-2 42 l-1 12 M-2 42 l10 7" stroke="#92400e" stroke-width="6"/><path d="M-2 42 l-11 8 M-2 42 l-1 12 M-2 42 l10 7" stroke="#fffbeb" stroke-width="2.6"/></g></g></g>`;
  const one = side => `<div class="run ${side}"><div class="gal"><svg class="dr" viewBox="-20 0 620 250" xmlns="http://www.w3.org/2000/svg">
    <g transform="translate(20 150) rotate(-105)"><g class="flame"><path d="M0 0 C-22 -20 -12 -36 -6 -50 C-2 -34 6 -32 4 -48 C14 -32 18 -14 8 -2 C18 -10 26 -22 24 -34 C38 -12 22 8 0 0z" fill="url(#fire)" stroke="#b45309" stroke-width="2"/><path d="M0 -2 C-10 -14 -6 -24 0 -32 C6 -20 10 -12 0 -2z" fill="#fef08a"/></g></g>
    ${leg(128, 142, 0)}${leg(160, 140, .3)}
    ${layer(12, '#f59e0b', 'opacity=".95" stroke-dasharray="0.7 2.4" stroke-dashoffset="0"')}
    ${layer(8, '#92400e')}${layer(0, 'url(#gold)')}
    <path d="M20 150 C60 85 105 85 145 140 S225 195 270 135 S345 65 396 92" pathLength="100" fill="none" stroke="#fffbeb" stroke-width="5" stroke-linecap="round" stroke-dasharray="50 50" stroke-dashoffset="-30" opacity=".6" transform="translate(-3 -9)">${wave}</path>
    ${leg(252, 136, .3)}${leg(286, 134, 0)}
    <g transform="translate(396 92) rotate(-8) scale(1.25)"><g class="head">
      <path d="M-8 -14 q-18 -30 -52 -24 q14 8 4 20 q-20 -6 -34 6 q24 16 50 8 q16 6 32 -12z" fill="url(#fire)" stroke="#b45309" stroke-width="2"/>
      <path d="M2 -20 C0 -44 -14 -54 -32 -60 C-12 -50 -8 -38 14 -24z" fill="#fef3c7" stroke="#92400e" stroke-width="2"/>
      <path d="M-14 -16 C8 -30 40 -26 60 -10 C70 -4 68 8 56 10 L42 10 C46 24 30 30 12 24 C-6 18 -16 6 -14 -16z" fill="url(#gold)" stroke="#92400e" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M14 24 C34 34 56 26 58 12 L42 10 C40 20 28 24 14 24z" fill="#b91c1c" stroke="#92400e" stroke-width="2"/><path d="M44 10l3 8 3-8zM52 10l3 7 2-7z" fill="#fff"/><circle cx="58" cy="-2" r="2" fill="#92400e"/>
      <path d="M10 -14 q10 -8 22 -2" stroke="#92400e" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="24" cy="-6" r="5" fill="#fff" stroke="#92400e" stroke-width="1.5"/><circle cx="25.5" cy="-6" r="2.6" fill="#7f1d1d"/>
      <g class="whisk" fill="none" stroke="#fbbf24" stroke-width="2.5" stroke-linecap="round"><path d="M56 8 C80 26 100 10 118 32"/><path d="M54 -4 C80 -10 98 -32 122 -26"/></g>
    </g></g>
    <g class="pearl" transform="translate(555 50)"><circle r="30" fill="url(#glow)"/><circle r="13" fill="url(#pearl)" stroke="#fde047" stroke-width="2"/></g>
  </svg></div></div>`;
  return `<div class="dragons" aria-hidden="true"><svg width="0" height="0"><defs>
    <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff7c2"/><stop offset=".45" stop-color="#fbbf24"/><stop offset="1" stop-color="#d97706"/></linearGradient>
    <linearGradient id="fire" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fde047"/><stop offset="1" stop-color="#ef4444"/></linearGradient>
    <radialGradient id="pearl" cx=".35" cy=".3"><stop offset="0" stop-color="#fff"/><stop offset=".5" stop-color="#bae6fd"/><stop offset="1" stop-color="#38bdf8"/></radialGradient>
    <radialGradient id="glow"><stop offset="0" stop-color="#fde047" stop-opacity=".75"/><stop offset="1" stop-color="#fde047" stop-opacity="0"/></radialGradient></defs></svg>${one('l')}${one('r')}</div>`;
}
