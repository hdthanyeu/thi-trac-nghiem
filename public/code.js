// Thi lập trình: soạn code Python/C++, chạy thử, nộp bài chấm tự động
const LANG = { python: 'Python', cpp: 'C++' };
const TEMPLATE = { python: '', cpp: '#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    \n    return 0;\n}\n' };
const VERDICT = { AC: ['✓ Đúng', 'ok'], WA: ['✗ Sai kết quả', 'bad'], TLE: ['⏱ Quá thời gian', 'bad'], RE: ['⚠ Lỗi khi chạy', 'bad'], MLE: ['⚠ Quá bộ nhớ', 'bad'], CE: ['⚠ Lỗi biên dịch', 'bad'], EMPTY: ['Chưa làm', 'bad'], ERR: ['⚠ Lỗi máy chấm', 'bad'] };

// ---- Trình soạn code (CodeMirror 5) có gợi ý lệnh ----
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
// Mẫu lệnh (code block): $1, $2… là các vị trí con trỏ, bấm Tab để nhảy sang vị trí kế; $0 là vị trí cuối
const SNIP = {
  cpp: {
    '#include': ['#include <$1>$0', 'thêm thư viện'],
    template: ['#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n    $1\n    return 0;\n}\n$0', 'khung chương trình'],
    main: ['int main() {\n    $1\n    return 0;\n}$0', 'hàm main'],
    fast: ['ios::sync_with_stdio(false);\ncin.tie(nullptr);\n$0', 'nhập xuất nhanh'],
    freopen: ['freopen("$1.INP", "r", stdin);\nfreopen("$1.OUT", "w", stdout);\n$0', 'vào/ra qua tệp'],
    for: ['for (int i = 0; i < $1; i++) {\n    $2\n}$0', 'vòng for'],
    fori: ['for (int i = 1; i <= $1; i++) {\n    $2\n}$0', 'vòng for 1..n'],
    forr: ['for (int i = $1 - 1; i >= 0; i--) {\n    $2\n}$0', 'vòng for lùi'],
    foreach: ['for (auto &x : $1) {\n    $2\n}$0', 'duyệt phần tử'],
    while: ['while ($1) {\n    $2\n}$0', 'vòng while'],
    if: ['if ($1) {\n    $2\n}$0', 'câu lệnh if'],
    ifelse: ['if ($1) {\n    $2\n} else {\n    $3\n}$0', 'if … else'],
    else: ['else {\n    $1\n}$0', 'nhánh else'],
    switch: ['switch ($1) {\n    case $2:\n        $3\n        break;\n    default:\n        break;\n}$0', 'switch … case'],
    func: ['$1 $2($3) {\n    $4\n}$0', 'hàm'],
    struct: ['struct $1 {\n    $2\n};$0', 'kiểu struct'],
    class: ['class $1 {\npublic:\n    $2\n};$0', 'lớp'],
    vector: ['vector<$1> $2($3);$0', 'khai báo vector'],
    testcase: ['int t;\ncin >> t;\nwhile (t--) {\n    $1\n}$0', 'nhiều bộ test'],
    readn: ['int n;\ncin >> n;\nvector<int> a(n);\nfor (int &x : a) cin >> x;\n$0', 'đọc n và mảng'],
    sort: ['sort($1.begin(), $1.end());$0', 'sắp xếp'],
    cout: ['cout << $1 << "\\n";$0', 'in ra'],
    cin: ['cin >> $1;$0', 'đọc vào'],
    printf: ['printf("$1\\n"$2);$0', 'printf'],
    lambda: ['auto $1 = [&]($2) {\n    $3\n};$0', 'hàm lambda'],
    try: ['try {\n    $1\n} catch (...) {\n    $2\n}$0', 'try … catch'],
    define: ['#define $1 $2$0', 'macro'],
    typedef: ['typedef long long ll;$0', 'll = long long']
  },
  python: {
    template: ['import sys\ninput = sys.stdin.readline\n\ndef main():\n    $1\n\nmain()\n$0', 'khung chương trình'],
    main: ['def main():\n    $1\n\nif __name__ == "__main__":\n    main()$0', 'hàm main'],
    fast: ['import sys\ninput = sys.stdin.readline\n$0', 'nhập nhanh'],
    for: ['for i in range($1):\n    $2$0', 'vòng for'],
    fori: ['for i in range(1, $1 + 1):\n    $2$0', 'vòng for 1..n'],
    forr: ['for i in range($1 - 1, -1, -1):\n    $2$0', 'vòng for lùi'],
    foreach: ['for x in $1:\n    $2$0', 'duyệt phần tử'],
    while: ['while $1:\n    $2$0', 'vòng while'],
    if: ['if $1:\n    $2$0', 'câu lệnh if'],
    ifelse: ['if $1:\n    $2\nelse:\n    $3$0', 'if … else'],
    elif: ['elif $1:\n    $2$0', 'nhánh elif'],
    else: ['else:\n    $1$0', 'nhánh else'],
    def: ['def $1($2):\n    $3$0', 'hàm'],
    class: ['class $1:\n    def __init__(self$2):\n        $3$0', 'lớp'],
    readn: ['n = int(input())\na = list(map(int, input().split()))\n$0', 'đọc n và mảng'],
    readints: ['$1 = list(map(int, input().split()))$0', 'đọc nhiều số'],
    testcase: ['t = int(input())\nfor _ in range(t):\n    $1$0', 'nhiều bộ test'],
    try: ['try:\n    $1\nexcept $2:\n    $3$0', 'try … except'],
    with: ['with open("$1", "r") as f:\n    $2$0', 'đọc/ghi tệp'],
    lambda: ['lambda $1: $2$0', 'hàm lambda'],
    print: ['print($1)$0', 'in ra']
  }
};
const HEADERS = W('bits/stdc++.h iostream cstdio cstdlib cstring cmath algorithm vector string map set unordered_map unordered_set queue stack deque list bitset numeric fstream sstream iomanip climits cctype ctime cassert functional utility tuple array random chrono');

// Chèn mẫu lệnh, giữ thụt dòng hiện tại; Tab nhảy qua các vị trí $1, $2…
function expandSnippet(c, tpl, from, to) {
  c.state.snip?.marks.forEach(m => m.clear()); c.state.snip = null;
  const ind = /^\s*/.exec(c.getLine(from.line))[0], stops = []; let text = '';
  for (let i = 0; i < tpl.length; i++) {
    const ch = tpl[i];
    if (ch === '$' && /\d/.test(tpl[i + 1] || '')) { stops.push({ n: +tpl[i + 1], at: text.length }); i++; }
    else text += ch === '\n' ? '\n' + ind : ch;
  }
  const base = c.indexFromPos(from);
  c.replaceRange(text, from, to);
  const order = stops.sort((x, y) => (x.n || 99) - (y.n || 99)), seen = new Set(), marks = [];
  order.forEach(st => { if (seen.has(st.n)) return; seen.add(st.n); marks.push(c.setBookmark(c.posFromIndex(base + st.at))); });
  if (!marks.length) { c.setCursor(c.posFromIndex(base + text.length)); return; }
  const first = marks.shift().find(); c.setCursor(first);
  if (marks.length) c.state.snip = { marks };
}
function snipNext(c) {
  const sn = c.state.snip; if (!sn) return false;
  while (sn.marks.length) { const m = sn.marks.shift(), p = m.find(); m.clear(); if (p) { c.setCursor(p); if (!sn.marks.length) c.state.snip = null; return true; } }
  c.state.snip = null; return false;
}
function hintFn(lang) {
  return cm => {
    const cur = cm.getCursor(), line = cm.getLine(cur.line), end = cur.ch;
    const pre = line.slice(0, end), inc = /^\s*#\s*include\s*[<"]([\w\/+.]*)$/.exec(pre);
    if (inc) { // gợi ý tên thư viện
      const w = inc[1], st = end - w.length, close = line[end] === '>' || line[end] === '"' ? '' : (pre.includes('"') ? '"' : '>');
      const list = HEADERS.filter(h => h.startsWith(w) && h !== w).map(h => ({ text: h + close, displayText: h, className: 'hint-k' }));
      return list.length ? { list, from: { line: cur.line, ch: st }, to: { line: cur.line, ch: end }, completeSingle: false } : null;
    }
    let st = end; while (st > 0 && /[\w#]/.test(line[st - 1])) st--;
    const word = line.slice(st, end); if (!word) return null;
    const lw = word.toLowerCase(), set = new Map();
    const add = (w, kind) => { if ((w !== word || kind === 's') && w.toLowerCase().startsWith(lw) && !set.has(w)) set.set(w, kind); };
    const sn = SNIP[lang] || {};
    Object.keys(sn).forEach(w => add(w, 's'));
    (HINT[lang] || []).forEach(w => add(w, 'k'));
    (cm.getValue().match(/[A-Za-z_]\w{2,}/g) || []).forEach(w => add(w, 'v'));
    const rank = { s: 0, k: 1, v: 2 };
    const list = [...set].sort((a, b) => rank[a[1]] - rank[b[1]] || a[0].length - b[0].length || a[0].localeCompare(b[0])).slice(0, 30).map(([w, k]) => {
      if (k === 's') { const [tpl, note] = sn[w]; return { text: w, className: 'hint-s', render: el => { el.innerHTML = `<b>${w}</b> <span class="hn">⟨${note}⟩</span>`; }, hint: (c, data) => { expandSnippet(c, tpl, data.from, data.to); if (w === '#include') setTimeout(() => c.showHint({ hint: hintFn(lang), completeSingle: false }), 0); } }; }
      return { text: w, className: 'hint-' + k };
    });
    return list.length ? { list, from: { line: cur.line, ch: st }, to: { line: cur.line, ch: end }, completeSingle: false } : null;
  };
}

function codeUI() {
  const practice = S.mode === 'practice', redo = !!S.redo || practice, saved = {}; let cur = 0, busy = false, view = 'split', fs = +store.get('cfs') || 15, zm = +store.get('czm') || 100, cm = null;
  const probs = S.problems;
  const saveLocal = () => { if (redo) return; dirty = true; store.set('ans:' + S.attemptId, answers); tabMark?.(); status?.(); };
  const entry = i => answers[i] ||= { lang: probs[i].langs[0], code: TEMPLATE[probs[i].langs[0]] || '' };
  if (!redo) (S.submitted || []).forEach(i => saved[i] = entry(i).code);
  const stdins = probs.map(() => ['', '', '']);
  const modeOf = l => l === 'cpp' ? 'text/x-c++src' : 'python';
  app.innerHTML = `<div class="codewrap v-split" id="cw">
    <section class="cpane" id="pstmt"><div class="ctool"><b>Đề bài</b><span class="sp"></span>
      <button class="mini" id="zo" title="Thu nhỏ đề">−</button><span id="zp" class="zp">100%</span><button class="mini" id="zi" title="Phóng to đề">+</button><button class="mini" id="zf" title="Vừa chiều rộng">⇔</button>
      <button class="mini" id="mx1" title="Phóng to khung đề / thu về">⛶</button></div>
      <div class="cscroll" id="stmt"></div></section>
    <section class="cpane" id="pcode"><div class="ctool"><label>Ngôn ngữ <select id="lang"></select></label><span class="muted" id="status">Tự động lưu.</span><span class="sp"></span>
      <button class="mini" id="fo" title="Chữ nhỏ lại">A−</button><button class="mini" id="fi" title="Chữ to lên">A+</button>
      <button class="mini" id="mx2" title="Phóng to khung code / thu về">⛶</button></div>
      <div class="cscroll ccol"><div id="edwrap" class="edwrap"><textarea id="src" class="src" spellcheck="false" autocomplete="off" autocapitalize="off" wrap="off"></textarea></div>
        <div class="cbot"><div class="muted">Dữ liệu nhập khi chạy thử (3 bộ, ô nào có dữ liệu thì được chạy)</div><div class="sdgrid">${[0, 1, 2].map(k => `<div class="sdbox"><div class="sdh"><span>Dữ liệu ${k + 1}</span><button class="mini sdrun" data-k="${k}" title="Chỉ chạy dữ liệu ${k + 1}">▶</button></div><textarea class="stdin" data-k="${k}" spellcheck="false"></textarea></div>`).join('')}</div>
        <div class="crow"><button id="run">▶ Chạy thử</button>${redo ? `<button id="submit">${practice ? 'Nộp bài (chấm ngay)' : 'Nộp lại (không tính điểm chính thức)'}</button><button id="exit" class="alt">Thoát</button>` : probs.length > 1 ? '<button id="subp" class="alt" title="Lưu nháp, chưa chấm">Lưu bài này</button><button id="grade1" title="Nộp bài này cho máy chấm chấm ngay">📤 Nộp bài này</button><button id="submit" class="alt">Kết thúc bài thi</button>' : '<button id="submit" class="alt">Nộp bài</button>'}</div>
        <pre class="cout" id="out">Kết quả chạy thử sẽ hiện ở đây.</pre></div></div></section></div>`;
  const setView = v => { view = v; $('#cw').className = 'codewrap v-' + v; $('#mx1').textContent = v === 'stmt' ? '🗗' : '⛶'; $('#mx2').textContent = v === 'code' ? '🗗' : '⛶'; cm && setTimeout(() => cm.refresh(), 30); };
  $('#mx1').onclick = () => setView(view === 'stmt' ? 'split' : 'stmt');
  $('#mx2').onclick = () => setView(view === 'code' ? 'split' : 'code');
  const applyFs = () => { $('#edwrap').style.setProperty('--fs', fs + 'px'); store.set('cfs', fs); cm && cm.refresh(); };
  $('#fo').onclick = () => { fs = Math.max(10, fs - 1); applyFs(); }; $('#fi').onclick = () => { fs = Math.min(32, fs + 1); applyFs(); };
  const applyZm = () => { $('#zp').textContent = zm + '%'; store.set('czm', zm); const el = $('#stmt .zoomable'); if (el) el.style.setProperty('--z', zm / 100); };
  $('#zo').onclick = () => { zm = Math.max(50, zm - 10); applyZm(); }; $('#zi').onclick = () => { zm = Math.min(300, zm + 10); applyZm(); };
  $('#zf').onclick = () => { zm = 100; applyZm(); };
  // Danh sách bài nằm ngang hàng với tên bài trên thanh tiêu đề để dành chỗ cho phần lập trình
  $('#htabs')?.remove(); $('#rkbtn')?.remove();
  if (probs.length > 1 && !redo) {
    const t = document.createElement('span'); t.id = 'htabs'; t.innerHTML = probs.map((p, i) => `<button class="htab" data-p="${i}" title="${esc(p.title)}"></button>`).join('');
    document.querySelector('header').insertBefore(t, $('#timer'));
  }
  if (!redo) {
    const rb = document.createElement('button'); rb.id = 'rkbtn'; rb.className = 'mini rkbtn'; rb.textContent = '🏆 Bảng xếp hạng'; rb.title = 'Bảng xếp hạng các bạn đã nộp bài';
    document.querySelector('header').insertBefore(rb, $('#timer'));
    rb.onclick = async () => {
      document.getElementById('subModal')?.remove();
      const m = document.createElement('div'); m.id = 'subModal'; m.className = 'submodal';
      m.innerHTML = '<div class="subbox"><div class="subhead"><b>🏆 Bảng xếp hạng (các bài đã nộp)</b><span><button class="vbtn" id="rkR">⟳ Làm mới</button> <button class="vbtn" id="subX">✕ Đóng</button></span></div><div id="rkBody" class="muted" style="padding:12px">Đang tải…</div></div>';
      document.body.appendChild(m); m.onclick = e => { if (e.target === m) m.remove(); }; $('#subX').onclick = () => m.remove();
      const load = async () => { const box = $('#rkBody'); if (!box) return; try { const d = await api('liveBoard', ids()); if (!d.published) box.innerHTML = 'Giáo viên chưa cho xem bảng xếp hạng.'; else if (!d.rows.length) box.innerHTML = 'Chưa có ai nộp bài. Bấm "📤 Nộp bài này" để lên bảng.'; else rankList(box, d.rows, d.max, d.mineId); } catch (e) { box.textContent = e.message; } };
      $('#rkR').onclick = load; load();
    };
  }
  const tabMark = () => app.ownerDocument.querySelectorAll('#htabs [data-p]').forEach(b => { const i = +b.dataset.p, st = saved[i] === undefined ? '' : saved[i] === entry(i).code ? ' ✓' : ' ✎'; b.classList.toggle('on', i === cur); b.classList.toggle('sv', st === ' ✓'); b.textContent = `Bài ${i + 1}${st}`; });
  const sanitize = html => {
    const d = new DOMParser().parseFromString(html, 'text/html');
    d.querySelectorAll('script,style,iframe,object,embed,link,meta,form').forEach(n => n.remove());
    d.querySelectorAll('*').forEach(n => { [...n.attributes].forEach(a => { if (/^on/i.test(a.name) || /^\s*javascript:/i.test(a.value) || (a.name === 'src' && !/^(data:image\/|\/)/i.test(a.value))) n.removeAttribute(a.name); }); });
    return d.body.innerHTML;
  };
  const stmtHTML = (p, i) => {
    const samples = '';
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
    try { cm = CodeMirror.fromTextArea($('#src'), { mode: modeOf(a.lang), theme: 'darcula', lineNumbers: true, indentUnit: 4, tabSize: 4, indentWithTabs: false, smartIndent: true, matchBrackets: true, autoCloseBrackets: { pairs: '()[]{}\'\'""', explode: '[]{}' }, styleActiveLine: true, lineWrapping: false,
      extraKeys: { Tab: c => { if (c.somethingSelected()) c.indentSelection('add'); else if (!snipNext(c)) c.replaceSelection('    ', 'end'); }, Esc: c => { c.state.snip?.marks.forEach(m => m.clear()); c.state.snip = null; return CodeMirror.Pass; }, 'Shift-Tab': c => c.indentSelection('subtract'), 'Ctrl-Space': c => c.showHint({ hint: hintFn(entry(cur).lang) }), 'Ctrl-/': c => { const f = c.getCursor('from'), t = c.getCursor('to'), cm_ = entry(cur).lang === 'cpp' ? '//' : '#'; for (let l = f.line; l <= t.line; l++) { const x = c.getLine(l); c.replaceRange(x.trimStart().startsWith(cm_) ? x.replace(cm_ + ' ', '').replace(cm_, '') : cm_ + ' ' + x, { line: l, ch: 0 }, { line: l, ch: x.length }); } } } }); } catch (e) { cm = null; $('#src').value = a.code; applyLock(); return; } // trình soạn code lỗi: dùng ô nhập thường để học sinh vẫn gõ được
    cm.setValue(a.code);
    cm.on('change', (c, ch) => {
      const code = c.getValue(); entry(cur).code = code; saveLocal();
      if (ch.origin === '+input' && ch.text.length === 1 && /^[\w#<"]$/.test(ch.text[0])) {
        const ln = c.getLine(c.getCursor().line).slice(0, c.getCursor().ch), m = /[\w#]+$/.exec(ln) || /^\s*#\s*include\s*[<"]$/.exec(ln);
        if (m && (m[0].length >= 2 || /include/.test(ln)) && !c.state.completionActive) c.showHint({ hint: hintFn(entry(cur).lang), completeSingle: false });
      }
    });
    applyFs(); applyLock(); watchCM();
  };
  // Trình soạn code đôi khi dựng sai kích thước (máy lạ, phóng to/thu nhỏ, toàn màn hình): vẽ lại khi cần, hỏng hẳn thì chuyển sang ô nhập thường, không để học sinh mất khả năng gõ
  let cmWatch = false;
  const cmOk = () => { try { const w = cm.getWrapperElement(), g = w.querySelector('.CodeMirror-gutters'); return w.clientWidth > 120 && w.clientHeight > 60 && cm.getScrollerElement().clientWidth > 120 && (!g || g.getBoundingClientRect().width < w.clientWidth * .5); } catch { return false; } };
  const plainEditor = () => { if (!cm) return; const v = entry(cur).code; try { cm.toTextArea(); } catch {} cm = null; $('#src').value = v; applyLock(); };
  const watchCM = () => {
    [0, 150, 600].forEach(t => setTimeout(() => cm && cm.refresh(), t));
    setTimeout(() => { if (cm && !cmOk()) { cm.refresh(); setTimeout(() => { if (cm && !cmOk()) plainEditor(); }, 500); } }, 900);
    if (cmWatch) return; cmWatch = true;
    const re = () => cm && cm.refresh();
    try { new ResizeObserver(re).observe($('#edwrap')); } catch {}
    ['resize', 'fullscreenchange'].forEach(ev => window.addEventListener(ev, re)); document.addEventListener('fullscreenchange', re); document.addEventListener('visibilitychange', () => { if (!document.hidden) re(); });
  };
  const isLocked = i => !redo && (S.locked || []).includes(i);
  const applyLock = () => {
    const lk = isLocked(cur);
    if (cm) cm.setOption('readOnly', lk ? true : false); else $('#src').readOnly = lk;
    ['#grade1', '#subp'].forEach(q => { if ($(q)) $(q).disabled = lk; }); $('#lang').disabled = lk;
    $('#edwrap').classList.toggle('locked', lk);
  };
  const show = i => {
    cur = i; const p = probs[i], a = entry(i);
    tabMark();
    $('#stmt').innerHTML = stmtHTML(p, i); applyZm(); mathify($('#stmt')); addCopy(); loadPages(i);
    $('#lang').innerHTML = p.langs.map(l => `<option value="${l}" ${l === a.lang ? 'selected' : ''}>${LANG[l]}</option>`).join('');
    document.querySelectorAll('.stdin').forEach(t => t.value = stdins[i][+t.dataset.k]); $('#out').textContent = 'Kết quả chạy thử sẽ hiện ở đây.'; $('#out').className = 'cout';
    if (cm) { cm.setOption('mode', modeOf(a.lang)); cm.setValue(a.code); cm.clearHistory(); } else $('#src').value = a.code;
    applyLock(); status();
  };
  const status = () => { if (!busy && $('#status') && isLocked(cur)) { $('#status').textContent = '🔒 Bài này em đã nộp ở lần thi trước nên không sửa được. Em làm các bài còn lại.'; return; } if (!busy && $('#status')) $('#status').textContent = saved[cur] === undefined ? 'Tự động lưu trên máy.' : saved[cur] === entry(cur).code ? '✓ Đã lưu bài này (vẫn sửa được).' : '✎ Em đã sửa sau khi lưu — bấm "Lưu bài này" để lưu lại.'; };
  // Chép dữ liệu mẫu trong đề: bôi đen đoạn chữ trong đề để Copy hoặc đưa thẳng vào một trong 3 ô dữ liệu; khối <pre> có sẵn nút chép
  const copyText = async t => { try { await navigator.clipboard.writeText(t); } catch { const x = document.createElement('textarea'); x.value = t; document.body.appendChild(x); x.select(); document.execCommand('copy'); x.remove(); } };
  const toBox = (k, t) => { const v = t.replace(/\r/g, '').replace(/\u00a0/g, ' ').replace(/\n{3,}/g, '\n\n').trim() + '\n'; stdins[cur][k] = v; document.querySelector(`.stdin[data-k="${k}"]`).value = v; };
  document.getElementById('selbar')?.remove(); const selbar = document.createElement('div'); selbar.id = 'selbar'; selbar.className = 'selbar'; selbar.hidden = true;
  selbar.innerHTML = '<button data-a="c">📋 Copy</button><button data-a="0">→ Dữ liệu 1</button><button data-a="1">→ 2</button><button data-a="2">→ 3</button>'; document.body.appendChild(selbar);
  let selTxt = '';
  selbar.onmousedown = e => e.preventDefault();
  selbar.onclick = async e => { const a = e.target.dataset?.a; if (!a) return; if (a === 'c') { await copyText(selTxt); e.target.textContent = '✓ Đã chép'; setTimeout(() => { selbar.hidden = true; e.target.textContent = '📋 Copy'; }, 700); } else { toBox(+a, selTxt); selbar.hidden = true; getSelection().removeAllRanges(); } };
  const onSel = () => setTimeout(() => {
    const sl = getSelection(), t = sl.toString();
    if (!t.trim() || !sl.rangeCount || !$('#stmt')?.contains(sl.anchorNode)) { selbar.hidden = true; return; }
    selTxt = t; const r = sl.getRangeAt(0).getBoundingClientRect(); selbar.hidden = false;
    selbar.style.left = Math.max(4, Math.min(innerWidth - selbar.offsetWidth - 4, r.left)) + 'px'; selbar.style.top = Math.max(4, r.top - 40) + 'px';
  }, 10);
  $('#stmt').addEventListener('mouseup', onSel); $('#stmt').addEventListener('touchend', onSel); $('#stmt').addEventListener('scroll', () => { selbar.hidden = true; });
  const addCopy = () => $('#stmt').querySelectorAll('pre').forEach(pr => { if (pr.querySelector('.cpbtn') || pr.textContent.trim().length < 2) return; pr.classList.add('cpwrap'); const b = document.createElement('button'); b.className = 'cpbtn'; b.type = 'button'; b.textContent = '📋'; b.title = 'Chép vào bộ nhớ'; b.contentEditable = 'false'; b.onclick = async () => { const t = pr.cloneNode(true); t.querySelector('.cpbtn')?.remove(); await copyText(t.textContent); b.textContent = '✓'; setTimeout(() => b.textContent = '📋', 800); }; pr.appendChild(b); });
  document.querySelectorAll('#htabs [data-p]').forEach(b => b.onclick = () => show(+b.dataset.p));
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
  document.querySelectorAll('.stdin').forEach(t => t.oninput = () => { stdins[cur][+t.dataset.k] = t.value; });
  const runSel = async only => {
    if (busy) return; busy = true; const bs = document.querySelectorAll('#run,.sdrun'); bs.forEach(x => x.disabled = true); const out = $('#out');
    out.className = 'cout'; out.textContent = '⏳ Đang chạy…';
    try {
      const a = entry(cur), all = stdins[cur];
      let ks = only != null ? [only] : [0, 1, 2].filter(k => all[k].trim()); if (!ks.length) ks = [0];
      let r;
      for (let n = 1; ; n++) { // máy chấm bận: tự thử lại, học sinh không phải bấm lại
        try { r = await api('run', { ...ids(), pi: cur, lang: a.lang, code: a.code, stdins: ks.map(k => all[k]) }); break; }
        catch (e) { if (n >= 5 || !/bận|kết nối|chậm|tạm thời/.test(e.message)) throw e; out.textContent = `⏳ Máy chấm đang bận, tự thử lại (${n}/4)…`; await new Promise(r => setTimeout(r, 2700 + 800 * n)); }
      }
      const rs = r.results || [r];
      out.className = 'cout ' + (rs.every(x => x.verdict === 'OK') ? 'ok' : 'bad');
      out.textContent = rs.map((x, j) => {
        const v = VERDICT[x.verdict], body = x.verdict === 'CE' ? x.compile : (x.stdout || '') + (x.stderr ? '\n--- Lỗi ---\n' + x.stderr : '');
        return (rs.length > 1 || only != null ? `═══ Dữ liệu ${ks[j] + 1} ═══\n` : '') + (x.verdict === 'OK' ? `Chạy xong (${x.time}s)` : v ? v[0] : x.status) + '\n' + (body || '(không có kết quả in ra)');
      }).join('\n\n');
    } catch (e) { out.className = 'cout bad'; out.textContent = e.message; }
    finally { setTimeout(() => { busy = false; bs.forEach(x => x.disabled = false); }, 800); }
  };
  $('#run').onclick = () => runSel();
  document.querySelectorAll('.sdrun').forEach(b => b.onclick = () => runSel(+b.dataset.k));
  // "Nộp bài này": lưu bài ngay rồi đưa vào hàng đợi chấm chạy ngầm, từng bài một. Học sinh làm tiếp bài khác bình thường,
  // kết quả chỉ xem trên bảng xếp hạng. Máy chấm bận thì tự thử lại, không làm gián đoạn việc làm bài.
  const gq = [], gs = {}; let gw = false;
  const gshow = () => { const el = $('#gst'); if (el) el.innerHTML = Object.keys(gs).sort().map(i => `<span>Bài ${+i + 1}: ${gs[i]}</span>`).join(''); };
  const gwork = async () => {
    if (gw) return; gw = true;
    while (gq.length) {
      const { i, a } = gq.shift();
      for (let n = 1; ; n++) {
        gs[i] = '⚙️ đang chấm…'; gshow();
        try { await api('gradeOne', { ...ids(), pi: i, lang: a.lang, code: a.code }); gs[i] = '✓ đã nộp, xem điểm ở 🏆 Bảng xếp hạng'; break; }
        catch (e) {
          if (n >= 12 || /đã nộp bài|hết giờ|Không có bài|chưa viết/.test(e.message)) { gs[i] = '⚠️ chưa chấm được, hệ thống sẽ tự chấm khi em kết thúc bài thi'; break; }
          gs[i] = `⏳ máy chấm đang bận, tự thử lại (${n})…`; gshow(); await new Promise(r => setTimeout(r, Math.min(30000, 5000 + n * 3000)));
        }
      }
      gshow();
    }
    gw = false;
  };
  if ($('#grade1')) {
    const cr = $('#grade1').parentNode, g = document.createElement('div'); g.id = 'gst'; g.className = 'gst'; cr.parentNode.insertBefore(g, cr.nextSibling);
    $('#grade1').onclick = async () => {
      const a = { ...entry(cur) }, i = cur; if (!a.code.trim()) return alert('Em chưa viết chương trình cho bài này.');
      try { await api('submitProblem', { ...ids(), pi: i, lang: a.lang, code: a.code }); } catch (e) { return alert(e.message); }
      saved[i] = a.code; tabMark(); status();
      const k = gq.findIndex(x => x.i === i); if (k >= 0) gq.splice(k, 1);
      gq.push({ i, a }); gs[i] = '⏳ đang chờ chấm…'; gshow(); gwork();
    };
  }
  if ($('#subp')) $('#subp').onclick = async () => {
    const a = entry(cur); if (!a.code.trim()) return alert('Em chưa viết chương trình cho bài này.');
    const i = cur, b = $('#subp'); b.disabled = true;
    try { await api('submitProblem', { ...ids(), pi: i, lang: a.lang, code: a.code }); saved[i] = a.code; tabMark(); status(); }
    catch (e) { alert(e.message); } finally { b.disabled = false; }
  };
  if (redo) {
    const leave = () => practice ? toHome() : showResult(window.__codeR);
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
    const left = probs.filter((_, i) => !answers[i]?.code?.trim()).length;
    const ok = confirm((left ? `Còn ${left} bài chưa viết. ` : '') + (probs.length > 1 ? 'Kết thúc bài thi? Tất cả các bài sẽ được nộp vào hệ thống và em thoát khỏi phòng thi, không sửa được nữa.' : 'Em chắc chắn nộp bài? Sau khi nộp không sửa được.'));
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
    <div class="card"><div class="crow"><button id="tabS">📋 Danh sách nộp bài</button><button class="alt" id="tabR">🏆 Bảng xếp hạng</button><button class="alt" id="bref2">Làm mới</button></div><div id="boardTab"></div></div>`;
  const tab = $('#boardTab'), open = async r => { try { subDetail(await api('subDetail', { ...ids(), target: r.aid, pi: r.pi })); } catch (e) { alert(e.message); } };
  const showS = () => { $('#tabS').className = ''; $('#tabR').className = 'alt'; subList(tab, d.subs || [], { canOpen: r => r.aid === d.mineId || d.share, onOpen: open }); };
  const showR = () => { $('#tabR').className = ''; $('#tabS').className = 'alt'; rankList(tab, d.rows, d.max, d.mineId); };
  $('#tabS').onclick = showS; $('#tabR').onclick = showR; showS();
  box.querySelectorAll('#bref,#bref2').forEach(b => b.onclick = () => codeBoardUI());
  if (!d.mine) setTimeout(codeBoardUI, 5000);
}
