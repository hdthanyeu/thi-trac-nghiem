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

// Rồng vàng bay (SVG tự vẽ, thân uốn lượn nhờ hoạt ảnh)
function dragonSky() {
  const wave = `<animate attributeName="d" dur="2.4s" repeatCount="indefinite" calcMode="spline" keySplines=".45 0 .55 1;.45 0 .55 1" keyTimes="0;.5;1" values="%A;%B;%A"/>`;
  const body = (w, stroke, extra = '') => `<path d="%A" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" ${extra}>${wave}</path>`;
  return `<div class="sky" aria-hidden="true"><div class="fly"><div class="bob"><svg viewBox="-60 -70 520 300" xmlns="http://www.w3.org/2000/svg">
    <defs><linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff7c2"/><stop offset=".45" stop-color="#fbbf24"/><stop offset="1" stop-color="#d97706"/></linearGradient>
    <linearGradient id="fire" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fde047"/><stop offset="1" stop-color="#ef4444"/></linearGradient></defs>
    <g class="mist" fill="#fff" opacity=".18"><ellipse cx="60" cy="190" rx="70" ry="14"/><ellipse cx="250" cy="205" rx="90" ry="12"/><ellipse cx="400" cy="150" rx="50" ry="10"/></g>
    <path d="M24 150 q-34 -4 -52 -34 q22 2 34 16 q-8 -18 -2 -38 q14 16 16 34 q6 -10 18 -12 q-8 14 -14 34z" fill="url(#fire)" stroke="#b45309" stroke-width="2"><animateTransform attributeName="transform" type="rotate" values="-5 24 150;6 24 150;-5 24 150" dur="1.2s" repeatCount="indefinite"/></path>
    ${body(54, '#f59e0b', 'stroke-dasharray="3 15" opacity=".9"')}
    ${body(38, '#92400e')}${body(32, 'url(#gold)')}${body(7, '#fffbeb', 'opacity=".7" transform="translate(0 -9)"')}${body(32, '#b45309', 'stroke-dasharray="1 10" opacity=".35"')}
    <g stroke="#92400e" stroke-width="2" fill="url(#gold)" stroke-linejoin="round"><path d="M94 86q-6 22 -14 34q8 2 10 -4q4 4 8 -2q4 4 8 -2q-6 -12 -2 -26z"/><path d="M225 160q-6 22 -14 34q8 2 10 -4q4 4 8 -2q4 4 8 -2q-6 -12 -2 -26z"/></g>
    <g transform="translate(350 70)"><g class="head">
      <path d="M-8 -14 q-18 -28 -50 -22 q14 8 4 20 q-18 -6 -32 6 q22 14 48 8 q16 6 30 -12z" fill="url(#fire)" stroke="#b45309" stroke-width="2"/>
      <path d="M2 -20 C0 -42 -14 -52 -30 -58 C-12 -48 -8 -36 14 -24z" fill="#fef3c7" stroke="#92400e" stroke-width="2"/>
      <path d="M-14 -16 C8 -30 40 -26 60 -10 C70 -4 68 8 56 10 L42 10 C46 24 30 30 12 24 C-6 18 -16 6 -14 -16z" fill="url(#gold)" stroke="#92400e" stroke-width="2.5" stroke-linejoin="round"/>
      <path d="M14 24 C34 34 56 26 58 12 L42 10 C40 20 28 24 14 24z" fill="#d97706" stroke="#92400e" stroke-width="2"/>
      <path d="M44 10l3 7 3-7zM52 10l3 6 2-6z" fill="#fff"/><circle cx="58" cy="-2" r="2" fill="#92400e"/>
      <path d="M10 -14 q10 -8 22 -2" stroke="#92400e" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="24" cy="-6" r="5" fill="#fff" stroke="#92400e" stroke-width="1.5"/><circle cx="25.5" cy="-6" r="2.6" fill="#7f1d1d"/>
      <g class="whisk" fill="none" stroke="#fbbf24" stroke-width="2.5" stroke-linecap="round"><path d="M56 8 C80 24 100 10 112 30"/><path d="M54 -4 C80 -10 96 -30 116 -24"/></g>
    </g></g>
    <g fill="#fde047"><circle class="tw t1" cx="150" cy="20" r="3"/><circle class="tw t2" cx="300" cy="10" r="2.5"/><circle class="tw t3" cx="60" cy="60" r="2"/><circle class="tw t4" cx="420" cy="40" r="3"/></g>
  </svg></div></div></div>`.replace(/%A/g, "M20 150 C70 60 120 60 160 110 S250 170 290 110 S330 60 350 75").replace(/%B/g, "M20 150 C70 85 120 85 160 110 S250 140 290 110 S330 85 350 75");
}
