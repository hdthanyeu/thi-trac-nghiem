let S = null, answers = [], timer, saver, shooter, stream, dirty = false, submitting = false, lastWarn = 0;
const app = $('#app');
let device = store.get('device') || (crypto.randomUUID ? crypto.randomUUID() : 'd' + Date.now() + Math.random().toString(36).slice(2));
store.set('device', device);

// Đăng nhập một lần: cookie phiên, tự mất khi thoát trình duyệt
const me = { name: '', cls: '', code: '' };
try { Object.assign(me, JSON.parse(decodeURIComponent(/(?:^|; )hs=([^;]*)/.exec(document.cookie)[1]))); } catch {}
const saveMe = remember => document.cookie = 'hs=' + encodeURIComponent(JSON.stringify(me)) + '; path=/; SameSite=Lax' + (remember ? '; Max-Age=31536000' : '');
function logout() {
  document.cookie = 'hs=; path=/; Max-Age=0'; store.set('current', null); location.reload();
}
let queueTimer;

// ---- Điều hướng: nút Quay lại của trình duyệt không thoát khỏi trang web mà về thao tác trước ----
let curView = 'home', extra = false, skipPop = 0;
function setView(v) {
  if (v !== 'home' && curView === 'home' && !extra) { history.pushState({ view: 1 }, ''); extra = true; }
  curView = v; if ($('#hb')) $('#hb').hidden = v === 'home' || v === 'exam';
}
function note(t) { document.querySelector('.note')?.remove(); const d = document.createElement('div'); d.className = 'note'; d.textContent = t; document.body.append(d); setTimeout(() => d.remove(), 3500); }
function toHome() { // nút "Trang chủ"
  store.set('current', null); S = null; $('#htabs')?.remove(); $('#title').textContent = 'Thi trắc nghiệm online';
  return home();
}
history.replaceState({ root: 1 }, ''); history.pushState({ home: 1 }, '');
addEventListener('popstate', ev => {
  if (skipPop) { skipPop--; return; }
  if (ev.state?.root) { history.pushState({ home: 1 }, ''); return; } // đang ở trang chủ: ở lại trang
  if (curView === 'exam') { history.pushState({ view: 1 }, ''); extra = true; note('Đang làm bài: em dùng nút "Kết thúc bài thi" / "Nộp bài" để thoát.'); return; }
  extra = false; if (curView !== 'home') toHome();
});
$('#hb').onclick = () => toHome();

async function home() {
  clearTimeout(queueTimer); stopReading(); cleanup();
  if (extra) { extra = false; skipPop++; history.back(); }
  setView('home');
  const h = me.name ? await api('home', { cls: me.cls }) : { lessons: [], exams: [] };
  const list = m => h.exams.filter(e => e.mode === m).map(e => `
    <div class="card item"><b>${esc(e.title)}</b><div class="muted">${esc(e.subject)} · ${e.count} ${e.kind === 'code' ? 'bài lập trình' : 'câu'} · ${e.duration ? e.duration + ' phút' : 'không giới hạn giờ'}${e.classes.length ? ' · Lớp ' + esc(e.classes.join(', ')) : ''}${e.monitor ? ' · Có giám sát màn hình' : ''}${e.maxViolations ? ` · Rời màn hình ${e.maxViolations} lần sẽ bị thu bài` : ''}</div>
    <button data-id="${e.id}" data-mon="${e.monitor ? 1 : ''}" data-phone="${e.allowPhone ? 1 : ''}" data-closed="${e.closed ? 1 : ''}">${e.closed ? 'Xem điểm và đáp án' : e.waiting ? 'Vào phòng chờ' : m === 'exam' ? 'Vào thi / Xem kết quả' : 'Luyện tập'}</button>${e.waiting ? `<div class="muted">⏳ ${e.opensAt ? 'Bắt đầu lúc ' + new Date(e.opensAt).toLocaleString('vi') : 'Chờ giáo viên cho bắt đầu'}</div>` : ''}</div>`).join('') || '<p class="muted">Chưa có đề đang mở.</p>';
  const lessonCard = l => `<div class="card item"><b>${esc(l.title)}</b><div class="muted">${esc([l.subject, l.classes.length ? 'Lớp ' + l.classes.join(', ') : ''].filter(Boolean).join(' · '))}</div>
    ${l.count ? `<div class="muted">📝 ${l.count} câu luyện tập${l.readMinutes ? ` · đọc lý thuyết ${l.readMinutes} phút để mở` : ''}</div>` : ''}<button data-lesson="${l.id}">Xem bài</button></div>`;
  const practice = h.exams.filter(e => e.mode === 'practice');
  const card = e => `<div class="card item"><b>${esc(e.title)}</b><div class="muted">${esc(e.subject)} · ${e.count} ${e.kind === 'code' ? 'bài lập trình' : 'câu'} · ${e.duration ? e.duration + ' phút' : 'không giới hạn giờ'}</div>
    <button data-id="${e.id}" data-mon="" data-phone="1">Luyện tập</button></div>`;
  const content = match => {
    const ls = h.lessons.filter(match), ex = practice.filter(match);
    return { n: ls.length + ex.length, html: (ls.length ? '<h4>Tài liệu học</h4>' + ls.map(lessonCard).join('') : '') + (ex.length ? '<h4>Đề luyện tập</h4>' + ex.map(card).join('') : '') || '<p class="muted">Chưa có nội dung.</p>' };
  };
  const known = x => PROGRAMS.some(p => p[0] === x.program) && GRADES.includes(x.grade);
  const mini = l => `<button class="row" data-lesson="${l.id}"><span class="ico">${l.topic === 'ai' ? '🤖' : '📖'}</span><span><b>${esc(l.title)}</b><small>${l.deck ? '🎞 Bài giảng trình chiếu · ' : l.slideCount ? `🎞 ${l.slideCount} slide · ` : ''}${l.count ? `📝 ${l.count} câu luyện tập${l.readMinutes ? ` · đọc ${l.readMinutes} phút để mở` : ''}` : 'Tài liệu'}${l.subject ? ' · ' + esc(l.subject) : ''}</small></span></button>`;
  const miniEx = e => `<button class="row" data-id="${e.id}" data-title="${esc(e.title)}" data-mon="" data-phone="1"><span class="ico">🧩</span><span><b>${esc(e.title)}</b><small>Đề luyện tập · ${e.count} ${e.kind === 'code' ? 'bài lập trình' : 'câu'}</small></span></button>`;
  const grade = (title, sub, match, cls = '') => {
    const ls = h.lessons.filter(match), ex = practice.filter(match), n = ls.length + ex.length;
    return `<div class="grade ${cls}" tabindex="0"><div class="gbtn"><b>${title}</b><small>${n ? n + ' nội dung' : 'Sắp có'}</small></div>
      <div class="pop"><div class="pophead">${sub}</div>${ls.map(mini).join('')}${ex.map(miniEx).join('') || ''}${n ? '' : '<p class="muted">Chưa có nội dung.</p>'}</div></div>`;
  };
  // Phần thi: cùng cách chia chương trình và khối
  const tests = h.exams.filter(e => e.mode === 'exam');
  const testRow = e => `<button class="row" data-id="${e.id}" data-title="${esc(e.title)}" data-mon="${e.monitor ? 1 : ''}" data-phone="${e.allowPhone ? 1 : ''}" data-closed="${e.closed ? 1 : ''}"><span class="ico">${e.closed ? '📊' : e.waiting ? '⏳' : '📝'}</span><span><b>${esc(e.title)}</b>
    <small>${esc(e.subject)} · ${e.count} ${e.kind === 'code' ? 'bài lập trình' : 'câu'} · ${e.duration ? e.duration + ' phút' : 'không giới hạn giờ'}${e.classes.length ? ' · Lớp ' + esc(e.classes.join(', ')) : ''}</small>
    <small>${e.closed ? 'Đã đóng · bấm để xem điểm và đáp án' : e.waiting ? (e.opensAt ? 'Phòng chờ · bắt đầu lúc ' + new Date(e.opensAt).toLocaleString('vi') : 'Phòng chờ · chờ giáo viên cho bắt đầu') : 'Đang mở · bấm để vào thi / xem kết quả'}${e.monitor ? ' · giám sát màn hình' : ''}</small></span></button>`;
  // Thanh điều hướng: mục lớn → bảng menu chia theo chương trình và khối
  const normal = h.lessons.filter(l => l.topic !== 'ai'), aiLessons = h.lessons.filter(l => l.topic === 'ai');
  const lessonItems = match => normal.filter(match).map(mini).join('') + practice.filter(match).map(miniEx).join('');
  const mega = (items, other) => {
    const col = (cls, title, rows) => `<div class="mcol ${cls}"><h4>${title}</h4>${rows}</div>`;
    const cols = PROGRAMS.map(([p, t], i) => col('p' + i, t, GRADES.map(g => {
      const r = items(x => x.program === p && x.grade === g);
      return `<h5>Khối ${g}</h5>${r || '<p class="none">Chưa có</p>'}`;
    }).join('')));
    const o = items(x => !known(x));
    if (o) cols.push(col('', 'Khác', o));
    return `<div class="mega">${cols.join('')}</div>`;
  };
  const count = (list, match) => list.filter(match).length;
  const navItem = (ico, title, n, body) => `<div class="ni"><button class="nt" type="button">${ico} ${title}<span class="nb">${n}</span><i>▾</i></button>${body}</div>`;
  const nav = `<nav class="mainnav">${navItem('📝', 'Thi, kiểm tra', tests.length, mega(m => tests.filter(m).map(testRow).join('')))}
    ${navItem('📚', 'Ôn tập', normal.length + practice.length, mega(lessonItems))}
    ${navItem('🤖', 'Học AI', aiLessons.length, `<div class="mega"><div class="mcol p2"><h4>Bài giảng Trí tuệ nhân tạo</h4>${aiLessons.map(mini).join('') || '<p class="none">Sắp có bài giảng.</p>'}</div></div>`)}</nav>`;
  document.body.classList.add('home');
  app.innerHTML = `<div class="topbar"><div class="marquee"><span>Chúc các em học tập đạt kết quả tốt nhất</span></div>
      ${me.name ? `<div class="userchip">👋 <b>${esc(me.name)}</b><span>Lớp <b>${esc(me.cls)}</b></span><button class="alt" id="out">Đăng xuất</button></div>` : ''}</div>
    <div class="hero"><img src="/logo.svg" alt="Logo"><h1>Thi và ôn tập trực tuyến</h1></div>
    ${me.name ? `<p class="err" id="err"></p>`
      : `<form class="card who" id="signin"><h3>Đăng nhập một lần để thi và ôn tập</h3><div class="grid">
      <label>Họ và tên<input id="name" autocomplete="off" placeholder="Nguyễn Văn An"></label>
      <label>Lớp<input id="cls" placeholder="12A1"></label></div>
      <label id="codeBox" class="hide">Mã học sinh (lớp có bạn trùng tên)<input id="code"></label><label class="rem"><input type="checkbox" id="rem" checked> Ghi nhớ tên và lớp, lần sau vào luôn (bỏ chọn nếu dùng máy chung)</label><button>Đăng nhập</button><p class="err" id="err"></p></form>`}
    ${me.name ? (h.noSubject ? '<p class="card err">Lớp của em chưa được giáo viên gán môn học nên chưa vào học được. Em báo giáo viên.</p>' : nav) : ''}
    <footer class="foot"><div class="fbrand"><img src="/logo.svg" alt=""><div><b>Thi và ôn tập trực tuyến</b><small>Dao có mài mới sắc, người có học mới nên</small></div></div>
      <div class="fcopy">© ${new Date().getFullYear()} · Trang web phục vụ học tập tại lớp</div></footer>`;
  if (me.name) $('#out').onclick = logout;
  else $('#signin').onsubmit = async e => {
    e.preventDefault();
    const err = $('#err'); err.textContent = '';
    try {
      const { home: first, ...who } = await api('signin', { name: $('#name').value, cls: $('#cls').value, code: $('#codeBox').classList.contains('hide') ? '' : $('#code').value });
      Object.assign(me, who); window.__h0 = Promise.resolve(first);
      const rem = $('#rem').checked; store.set('last', rem ? { name: me.name, cls: me.cls, code: me.code } : null);
      saveMe(rem); await home();
    } catch (x) {
      if (x.message === 'NEED_CODE') { $('#codeBox').classList.remove('hide'); err.textContent = 'Em nhập thêm mã học sinh rồi bấm lại.'; }
      else err.textContent = x.message;
    }
  };
  // Nhập tên xong bấm Enter: nhảy sang ô Lớp; nhập lớp xong bấm Enter: đăng nhập luôn
  if (!me.name) {
    $('#name').enterKeyHint = 'next'; $('#cls').enterKeyHint = 'go'; $('#code').enterKeyHint = 'go';
    $('#name').onkeydown = e => { if (e.key === 'Enter' && !$('#cls').value.trim()) { e.preventDefault(); $('#cls').focus(); } };
    const last = store.get('last');
    if (last) { $('#name').value = last.name || ''; $('#cls').value = last.cls || ''; }
    if (matchMedia('(hover:hover)').matches) $('#name').focus();
  }
  // Rê chuột để mở menu; trên điện thoại chạm để mở/đóng
  const items = [...app.querySelectorAll('.ni')];
  items.forEach(n => n.querySelector('.nt').onclick = e => { e.stopPropagation(); const on = n.classList.contains('open'); items.forEach(x => x.classList.remove('open')); n.classList.toggle('open', !on); });
  document.onclick = e => { if (!e.target.closest('.ni')) items.forEach(x => x.classList.remove('open')); };
  app.querySelectorAll('button[data-lesson]').forEach(b => b.onclick = () => openLesson(b.dataset.lesson));
  app.querySelectorAll('button[data-id]').forEach(b => b.onclick = () => start(b));
}

async function openLesson(id) {
  const err = $('#err'); err.textContent = '';
  const fail = m => { err.textContent = m; err.scrollIntoView({ block: 'center' }); };
  if (!me.name) return fail('Em hãy đăng nhập để xem bài.');
  try { showLesson(await api('lesson', { id, ...me })); }
  catch (e) { fail(e.message); }
}

let reading;
const stopReading = () => clearInterval(reading);
const leaveLesson = () => { stopReading(); $('#title').textContent = 'Thi trắc nghiệm online'; home(); };

// Lý thuyết; đọc đủ số phút thì nút luyện tập mới mở (đồng hồ dừng khi rời trang)
function showLesson(d) {
  setView('lesson');
  stopReading();
  const { lesson, ticket } = d;
  let left = d.waitLeft, tickCount = 0, busy = false;
  document.body.classList.remove('home');
  $('#title').textContent = lesson.topic === 'ai' ? 'Học AI' : 'Ôn tập';
  app.innerHTML = '<button class="alt" id="back">← Về trang chủ</button>' + lessonView(lesson) +
    (lesson.count ? `<div class="card readbar"><h3>Luyện tập (${lesson.count} câu, làm không giới hạn số lần)</h3><p class="muted" id="wait"></p><button id="go">Làm bài luyện tập</button></div><div id="quizbox"></div>` : '');
  initDeck(app); mathify(app); scrollTo(0, 0);
  $('#back').onclick = leaveLesson;
  const paint = () => {
    if (!lesson.count) return;
    $('#go').disabled = left > 0;
    $('.readbar').classList.toggle('waiting', left > 0);
    $('#wait').textContent = left > 0 ? `⏳ Em ${lesson.slides?.length ? 'học bài giảng' : 'đọc lý thuyết'} thêm ${Math.floor(left / 60)} phút ${left % 60} giây nữa để mở phần luyện tập.` : '✅ Em đã có thể làm bài.';
  };
  const sync = async () => {
    if (busy) return;
    busy = true;
    try { left = (await api('reading', { ticket })).waitLeft; paint(); } catch {} finally { busy = false; }
  };
  paint();
  // Báo thời gian đang đọc về máy chủ (cả khi không bắt buộc) để giáo viên thống kê
  reading = setInterval(() => {
    if (document.hidden) return;
    const before = left;
    if (left > 0) left--;
    paint();
    if (++tickCount % 30 === 0 || (before > 0 && left === 0)) sync();
  }, 1000);
  if (lesson.count) $('#go').onclick = () => { if (lesson.embed) $('.readbar').classList.add('hide'); doPractice(d, lesson.embed ? $('#quizbox') : app); };
}

// box: nơi hiện bài làm. Bài giảng trình chiếu làm ngay bên dưới slide, không chuyển trang
async function doPractice(d, box = app) {
  stopReading();
  const inline = box !== app;
  try {
    const p = await api('practice', { ticket: d.ticket }), ans = p.questions.map(() => null);
    const again = (inline ? '' : `<button class="alt" id="theory">Xem lại lý thuyết</button>`) + `<button class="alt" id="back">Về trang chủ</button>`;
    const bind = () => { $('#back').onclick = leaveLesson; if (!inline) $('#theory').onclick = () => showLesson({ ...d, waitLeft: 0 }); };
    const top = () => inline ? box.scrollIntoView({ behavior: 'smooth', block: 'start' }) : scrollTo(0, 0);
    box.innerHTML = (inline ? '<h3>📝 Phần trắc nghiệm</h3>' : `<h3>${esc(d.lesson.title)}</h3>`) + p.questions.map((q, j) => `<section class="card"><p class="q"><b>Câu ${j + 1}.</b> ${rich(q.q, p.images)}</p>${questionBody(q, j, null, p.images)}</section>`).join('') +
      `<div class="card"><button id="done">Nộp bài</button>${again}<p class="err" id="err"></p></div>`;
    mathify(box); top(); bind();
    box.oninput = e => readAnswer(e.target, p.questions, ans);
    $('#done').onclick = async () => {
      const miss = p.questions.filter((q, j) => !isDone(q, ans[j])).length;
      if (miss && !confirm(`Còn ${miss} câu chưa làm xong. Vẫn nộp bài?`)) return;
      try {
        const r = await api('answer', { sheet: p.sheet, answers: ans });
        box.innerHTML = `<div class="card"><h2>Kết quả luyện tập</h2><div class="score">${r.score}</div><button id="redo">Làm lại</button>${again}</div>` + answerView(r);
        mathify(box); top(); bind();
        $('#redo').onclick = () => doPractice(d, box);
      } catch (e) { $('#err').textContent = e.message; }
    };
  } catch (e) { alert(e.message); }
}

// Điện thoại, máy tính bảng không chia sẻ được màn hình (iPad đời mới tự nhận là máy Mac)
const isPhone = /Android|iPhone|iPod|iPad|Mobile/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

async function askScreen() {
  if (!navigator.mediaDevices?.getDisplayMedia) throw new Error('Đề này yêu cầu giám sát màn hình. Em hãy thi trên máy tính (Chrome hoặc Edge).');
  const s = await navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: 'monitor' }, audio: false });
  const surface = s.getVideoTracks()[0].getSettings().displaySurface;
  if (surface && surface !== 'monitor') { s.getTracks().forEach(t => t.stop()); throw new Error('Em phải chọn chia sẻ "Toàn bộ màn hình".'); }
  return s;
}

let notTaken = '';
async function start(btn) {
  const err = $('#err'); err.textContent = ''; btn.disabled = true;
  try {
    if (!me.name) throw new Error('Em hãy đăng nhập trước.');
    const who = { examId: btn.dataset.id, ...me };
    // Hỏi máy chủ trước: em đã nộp bài thì chỉ xem kết quả, không cần chia sẻ màn hình
    if (notTaken !== JSON.stringify(who)) {
      const old = await api('lookup', who);
      if (old.result) { S = { examId: old.examId, attemptId: old.attemptId, key: old.key }; showResult(old.result); return scrollTo(0, 0); }
      if (btn.dataset.closed) throw new Error('Đề đã đóng.');
      notTaken = JSON.stringify(who);
    }
    if (btn.dataset.mon && isPhone && !btn.dataset.phone) throw new Error('Đề này chỉ cho thi trên máy tính.');
    if (btn.dataset.mon && !isPhone) { stream = await askScreen(); document.documentElement.requestFullscreen?.().catch(() => {}); }
    const req = { ...who, device, phone: isPhone }, data = await api('start', req);
    if (data.waiting) waitRoom(data, req, btn.dataset.title || ''); else open_(data);
  } catch (e) {
    stopStream();
    err.textContent = e.message;
    err.scrollIntoView({ block: 'center' });
  } finally { btn.disabled = false; }
}

// Phòng chờ: tự vào làm bài khi đến giờ hoặc khi giáo viên bấm bắt đầu
function waitRoom(d, req, title) {
  setView('wait');
  clearTimeout(queueTimer);
  document.body.classList.remove('home');
  app.innerHTML = `<div class="card" style="text-align:center"><h2>⏳ Phòng chờ</h2><h3>${esc(title)}</h3><p>${esc(me.name)} — ${esc(me.cls)}</p>
    <div class="score" id="count"></div><p class="muted">Em giữ nguyên trang này. Bài sẽ tự mở, không cần bấm gì thêm.</p><button class="alt" id="leave">Rời phòng chờ</button><p class="err" id="err"></p></div>`;
  let info = d, offset = d.serverNow - Date.now(), next = Date.now() + 10000, done = false;
  const quit = () => { done = true; clearTimeout(queueTimer); stopStream(); if (document.fullscreenElement) document.exitFullscreen(); home(); };
  $('#leave').onclick = quit;
  if (stream) stream.getVideoTracks()[0].onended = () => { stream = null; quit(); };
  const enter = async () => {
    try {
      const data = await api('start', req);
      if (data.waiting) { info = data; return tick(); }
      done = true; open_(data);
    } catch (e) { if ($('#err')) $('#err').textContent = e.message; queueTimer = setTimeout(enter, 5000); }
  };
  const tick = async () => {
    if (done) return;
    const left = info.opensAt ? Math.max(0, Math.ceil((info.opensAt - Date.now() - offset) / 1000)) : null;
    $('#count').textContent = left === null ? 'Chờ giáo viên' : [Math.floor(left / 3600), Math.floor(left / 60) % 60, left % 60].map(n => String(n).padStart(2, '0')).join(':');
    if (left === 0) return void (queueTimer = setTimeout(enter, Math.random() * 3000)); // giãn các máy vào cùng lúc
    if (Date.now() >= next) {
      next = Date.now() + 10000;
      try {
        info = await api('ready', { ticket: d.ticket }); offset = info.serverNow - Date.now(); $('#err').textContent = '';
        if (!info.waiting) return void (queueTimer = setTimeout(enter, Math.random() * 3000));
      } catch (e) { $('#err').textContent = e.message; }
    }
    if (!done) queueTimer = setTimeout(tick, 1000);
  };
  tick();
}

const ids = () => ({ examId: S.examId, attemptId: S.attemptId, key: S.key });
const isDone = (q, a) => q.type === 'tf' ? !!a && q.items.every((_, i) => typeof a[i] === 'boolean') : a !== null && a !== undefined && a !== '';

function open_(data) {
  S = data; submitting = false; setView(data.mode === 'exam' ? 'exam' : 'practice');
  clearInterval(timer); clearInterval(saver);
  document.body.classList.remove('home');
  const local = store.get('ans:' + S.attemptId);
  answers = (S.kind === 'code' ? S.problems : S.questions).map((_, i) => local?.[i] ?? S.answers[i] ?? null);
  store.set('current', ids());
  $('#title').textContent = `${S.title} — ${S.name} (${S.cls})`;
  const offset = S.serverNow - Date.now();
  if (S.deadline) {
    const tick = () => {
      const s = Math.max(0, Math.round((S.deadline - Date.now() - offset) / 1000));
      $('#timer').textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
      if (!s) submit();
    };
    timer = setInterval(tick, 1000); tick();
  }
  if (S.monitor && !stream && !(isPhone && S.allowPhone)) return resumeGate();
  if (S.kind === 'code') codeUI(); else {
  let lastType = '';
  app.innerHTML = `<div class="card nav">${S.questions.map((_, i) => `<button data-go="${i}">${i + 1}</button>`).join('')}</div>` +
    S.questions.map((q, j) => {
      const head = q.type !== lastType ? `<h3>${{ mc: 'PHẦN I. Trắc nghiệm nhiều phương án lựa chọn', tf: 'PHẦN II. Trắc nghiệm đúng sai', sa: 'PHẦN III. Trắc nghiệm trả lời ngắn' }[lastType = q.type]}</h3>` : '';
      const a = answers[j];
      const body = questionBody(q, j, a, S.images);
      return head + `<section class="card" id="c${j}"><p class="q"><b>Câu ${j + 1}.</b> ${rich(q.q, S.images)}</p>${body}</section>`;
    }).join('') + `<div class="card"><button id="submit">Nộp bài</button> <span class="muted" id="status">Bài làm được lưu tự động.${S.monitor && isPhone ? ' Không chuyển sang ứng dụng khác hay tắt màn hình: mỗi lần rời đi đều bị ghi lại.' : ''}</span></div>`;
  mathify(app); mark();
  app.oninput = e => {
    if (!readAnswer(e.target, S.questions, answers)) return;
    dirty = true; store.set('ans:' + S.attemptId, answers); mark();
  };
  app.querySelectorAll('[data-go]').forEach(b => b.onclick = () => $('#c' + b.dataset.go).scrollIntoView({ behavior: 'smooth', block: 'center' }));
  $('#submit').onclick = () => {
    const left = S.questions.filter((q, j) => !isDone(q, answers[j])).length;
    const ok = confirm(left ? `Còn ${left} câu chưa làm xong. Vẫn nộp bài?` : 'Em chắc chắn nộp bài?');
    lastWarn = Date.now(); // hộp thoại hỏi nộp bài không tính là rời màn hình
    if (ok) submit();
  };
  }
  saver = setInterval(save, 45000);
  if (stream) {
    stream.getVideoTracks()[0].onended = () => { stream = null; violation(); clearInterval(saver); clearTimeout(shooter); resumeGate(); };
    // đã tắt chụp ảnh màn hình định kỳ để không tốn dung lượng; vẫn yêu cầu chia sẻ màn hình để giám sát
  }
}

function resumeGate() {
  setView('exam');
  app.innerHTML = '<div class="card"><h3>Cần chia sẻ toàn bộ màn hình để tiếp tục</h3><p class="muted">Đồng hồ vẫn đang chạy.</p><button id="share">Chia sẻ màn hình</button><p class="err" id="err"></p></div>';
  $('#share').onclick = async () => {
    try { stream = await askScreen(); document.documentElement.requestFullscreen?.().catch(() => {}); open_(await api('resume', ids())); }
    catch (e) { $('#err').textContent = e.message; }
  };
}

function mark() { S.questions.forEach((q, j) => $(`[data-go="${j}"]`)?.classList.toggle('done', isDone(q, answers[j]))); }

async function save() {
  if (!dirty || submitting) return;
  dirty = false;
  try { const r = await api('save', { ...ids(), answers }); if (r.submitted) submit(); else $('#status').textContent = 'Đã lưu lúc ' + new Date().toLocaleTimeString('vi'); }
  catch (e) { dirty = true; if ($('#status')) $('#status').textContent = 'Chưa lưu được: ' + e.message; }
}

function startShots() {
  const v = document.createElement('video'); v.muted = true; v.srcObject = stream; v.play();
  const c = document.createElement('canvas');
  let want = false;
  // Chỉ gửi ảnh khi giáo viên đang mở xem; không thì chỉ hỏi nhẹ 1 phút một lần
  const shoot = async () => {
    let image;
    if (want && v.videoWidth) {
      c.width = 480; c.height = Math.round(480 * v.videoHeight / v.videoWidth);
      c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
      image = c.toDataURL('image/jpeg', .4);
    }
    try { want = !!(await api('snapshot', { ...ids(), image })).want; } catch {}
    clearTimeout(shooter); shooter = setTimeout(shoot, want ? 30000 : 60000);
  };
  clearTimeout(shooter); shooter = setTimeout(shoot, 2000 + Math.random() * 8000);
}

// Hộp thoại alert/confirm của chính trang làm trình duyệt báo mất focus: không tính là rời màn hình
let dlgAt = 0;
['alert', 'confirm', 'prompt'].forEach(k => { const f = window[k].bind(window); window[k] = (...a) => { dlgAt = Date.now() + 1e9; try { return f(...a); } finally { dlgAt = Date.now(); } }; });
async function violation(tab) {
  if (Date.now() - dlgAt < 1200) return;
  if (!S || S.mode !== 'exam' || submitting || Date.now() - lastWarn < 1500 || !$('#timer')) return;
  lastWarn = Date.now();
  try {
    const r = await api('event', { ...ids(), answers, tab: tab === true });
    if (r.result) { submitting = true; return showResult(r.result); }
    const msg = `Cảnh báo: em đã rời màn hình thi ${r.violations} lần.` + (r.max ? ` Đủ ${r.max} lần bài sẽ tự động bị thu.` : '');
    let w = $('#warn');
    if (!w) { w = document.createElement('div'); w.id = 'warn'; document.body.append(w); }
    w.textContent = msg + ' (Bấm để đóng)'; w.onclick = () => w.remove();
  } catch {}
}
// Đếm thời gian rời màn hình: bắt đầu khi mất focus/ẩn tab, báo về máy chủ khi quay lại
let awayAt = 0;
const awayStart = () => { if (!awayAt && S?.mode === 'exam' && Date.now() - dlgAt >= 1200) awayAt = Date.now(); };
const awayEnd = () => { if (!awayAt) return; const ms = Date.now() - awayAt; awayAt = 0; if (S?.mode === 'exam' && ms >= 1000 && !submitting && $('#timer')) api('away', { ...ids(), ms }).catch(() => {}); };
document.addEventListener('visibilitychange', () => { if (document.hidden) { awayStart(); violation(true); } else awayEnd(); });
window.addEventListener('blur', () => { awayStart(); violation(); });
window.addEventListener('focus', awayEnd);
document.addEventListener('fullscreenchange', () => !document.fullscreenElement && stream && violation());
['copy', 'contextmenu'].forEach(t => document.addEventListener(t, e => S?.mode === 'exam' && !e.target.closest?.('.CodeMirror, .src') && e.preventDefault()));

async function submit() {
  if (submitting) return;
  submitting = true; clearInterval(timer); clearInterval(saver);
  try { showResult((await api('submit', { ...ids(), answers })).result); }
  catch (e) { submitting = false; if ($('#status')) $('#status').textContent = 'Nộp chưa được, đang thử lại… ' + e.message; setTimeout(submit, 5000); }
}

function stopStream() { stream?.getTracks().forEach(t => { t.onended = null; t.stop(); }); stream = null; }
function cleanup() { $('#htabs')?.remove(); clearInterval(timer); clearInterval(saver); clearTimeout(shooter); $('#timer').textContent = ''; }

function showResult(r) {
  setView('result');
  $('#title').textContent = 'Kết quả làm bài'; cleanup(); stopStream(); $('#warn')?.remove(); document.body.classList.remove('home'); if (document.fullscreenElement) document.exitFullscreen();
  const saved = ids();
  if (r.kind === 'code') {
    app.innerHTML = codeResult(r); codeAfterUI();
    // Chấm ngầm, tự thử lại khi máy chấm bận (học sinh không phải làm gì)
    const bg = (n = 0) => api('gradeBg', saved).then(x => x?.pending && n < 30 && setTimeout(() => bg(n + 1), 5000)).catch(() => { if (n < 30) setTimeout(() => bg(n + 1), Math.min(4000 + n * 2000, 20000)); });
    bg();
    $('#home').onclick = () => toHome();
    if ($('#again')) $('#again').onclick = async () => showResult((await api('resume', saved)).result);
    return scrollTo(0, 0);
  }
  const wait = r.review ? '' : r.answersPolicy === 'all' ? 'Đáp án sẽ mở khi tất cả thi xong.' : 'Giáo viên không công bố đáp án.';
  app.innerHTML = `<div class="card"><h2>Đã nộp bài</h2><p>${esc(r.name)} — ${esc(r.cls)}</p>${r.reason === 'violation' ? '<p class="err">Bài bị thu tự động do em rời màn hình thi quá số lần cho phép.</p>' : ''}<div class="score">${r.score}</div><p class="muted">${wait}</p>
    ${!r.review && r.answersPolicy === 'all' ? '<button id="again">Kiểm tra đáp án</button>' : ''}<button class="alt" id="home">Về trang chủ</button></div>` + (r.review ? answerView(r) : '');
  mathify(app);
  $('#home').onclick = () => toHome();
  if ($('#again')) $('#again').onclick = async () => showResult((await api('resume', saved)).result);
}

(async () => {
  try {
    const cur = store.get('current');
    if (cur) {
      try {
        const d = await api('resume', cur);
        S = { ...cur, ...d };
        // Đã thoát trình duyệt thì không hiện lại kết quả của lần đăng nhập trước
        if (d.result && !me.name) { S = null; store.set('current', null); return await home(); }
        if (d.result) return showResult(d.result);
        return open_(d);
      } catch (e) { if (e.status !== 404) throw e; store.set('current', null); }
    }
    await home();
  } catch (e) { app.innerHTML = `<div class="card err">${esc(e.message)}</div>`; }
})();
