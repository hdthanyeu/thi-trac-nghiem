// Máy chấm: nói chuyện với Judge0 (bản công cộng, RapidAPI hoặc máy chủ riêng của giáo viên).
// Đổi máy chấm chỉ cần đổi địa chỉ trong trang giáo viên, không phải sửa mã.

const b64 = s => Buffer.from(String(s ?? ''), 'utf8').toString('base64');
const unb64 = s => s == null ? '' : Buffer.from(String(s), 'base64').toString('utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));

export class JudgeError extends Error { constructor(m, transient = true) { super(m); this.transient = transient; } }

const FIELDS = 'token,status,stdout,stderr,compile_output,message,time,memory';

function headers(cfg) {
  const h = { 'Content-Type': 'application/json' };
  if (cfg.key) {
    if (/rapidapi/i.test(cfg.url)) { h['X-RapidAPI-Key'] = cfg.key; h['X-RapidAPI-Host'] = new URL(cfg.url).host; }
    else h['X-Auth-Token'] = cfg.key; // máy tự cài và onlinecompiler.io đều nhận X-Auth-Token
  }
  return h;
}

// Giới hạn số lượt gọi máy chấm cùng lúc (máy chấm công cộng hay trả 429/502 khi bị dồn)
const MAXC = 10; let running = 0; const waiting = [];
const slot = async f => { if (running >= MAXC) await new Promise(r => waiting.push(r)); running++; try { return await f(); } finally { running--; waiting.shift()?.(); } };
const jitter = ms => ms * (0.7 + Math.random() * 0.6);

// Gọi một máy chấm; gặp lỗi tạm thời (429, 5xx, mạng) thì tự thử lại với thời gian chờ tăng dần
async function http(cfg, path, init = {}, tries = 3) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await slot(() => fetch(cfg.url.replace(/\/+$/, '') + path, { ...init, headers: headers(cfg), signal: AbortSignal.timeout(25000) }));
      if (r.status === 429 || r.status >= 500) {
        last = new JudgeError('Máy chấm đang bận (' + r.status + ').');
        const ra = Number(r.headers.get('retry-after')); await sleep(jitter(ra > 0 ? Math.min(ra, 6) * 1000 : 800 * 2 ** i)); continue;
      }
      if (!r.ok) { const t = await r.text(), ti = t.match(/<title>([^<]*)/i); throw new JudgeError(`Máy chấm báo lỗi ${r.status} tại ${cfg.url.replace(/\/+$/, '')}${path.split('?')[0]}: ` + (ti ? ti[1] : t.slice(0, 200)) + (r.status === 404 ? ' — địa chỉ máy chấm có thể sai, kiểm tra lại ở ⚙️ Máy chấm.' : ''), false); }
      return await r.json();
    } catch (e) {
      if (e instanceof JudgeError) { if (!e.transient) throw e; last = e; continue; }
      last = new JudgeError('Không kết nối được máy chấm.'); await sleep(jitter(600 * 2 ** i));
    }
  }
  throw last;
}

// Nhiều máy chấm: dùng máy tốt trước, máy nào lỗi thì nghỉ ít giây và chuyển sang máy khác
const bad = new Map();
const urlsOf = cfg => { const all = cfg.urls?.length ? cfg.urls : [cfg.url]; return [...all].sort((a, b) => (bad.get(a) > Date.now() ? 1 : 0) - (bad.get(b) > Date.now() ? 1 : 0)); };
async function viaJudge(cfg, f, budget = 42000) {
  const t0 = Date.now(), urls = urlsOf(cfg); let last;
  for (let round = 0; ; round++) {
    for (const url of urls) {
      const c = url === cfg.url ? { ...cfg, until: t0 + budget + 3000 } : { ...cfg, url, ids: {}, onId: null, until: t0 + budget + 3000 };
      try { const r = await f(c); bad.delete(url); return r; }
      catch (e) { if (!(e instanceof JudgeError) || !e.transient) throw e; last = e; bad.set(url, Date.now() + 15000); }
    }
    if (Date.now() - t0 > budget - 4000 * (round + 1) || round >= 3) throw last;
    await sleep(jitter(1200 * (round + 1)));
  }
}

const langCache = new Map();
// Tìm mã ngôn ngữ trong máy chấm theo tên (Python mới nhất, C++ GCC mới nhất)
export async function languageId(cfg, lang) {
  if (cfg.ids?.[lang]) return cfg.ids[lang]; // đã nhớ từ lần trước: bớt một lượt gọi mạng
  let list = langCache.get(cfg.url);
  if (!list || Date.now() > list.until) {
    list = { until: Date.now() + 3600000, items: await http(cfg, '/languages') };
    langCache.set(cfg.url, list);
  }
  const re = lang === 'python' ? /^Python \(3/ : /^C\+\+ \(GCC/;
  const ver = n => (/(\d+)\.(\d+)(?:\.(\d+))?/.exec(n) || []).slice(1).map(Number);
  const pick = list.items.filter(l => re.test(l.name)).sort((a, b) => { const x = ver(a.name), y = ver(b.name); return (y[0] - x[0]) || (y[1] - x[1]) || ((y[2] || 0) - (x[2] || 0)); })[0];
  if (!pick) throw new JudgeError('Máy chấm chưa hỗ trợ ' + (lang === 'python' ? 'Python' : 'C++') + '.', false);
  cfg.onId?.(lang, pick.id);
  return pick.id;
}

// Bài nhập xuất qua tệp (ví dụ COIN.INP / COIN.OUT) và bài nhập xuất bằng bàn phím đều chấm được:
// - trước khi chạy: dữ liệu test được ghi ra tệp vào và vẫn giữ nguyên ở đầu vào chuẩn
// - sau khi chạy: nếu chương trình có ghi tệp ra thì lấy nội dung tệp làm kết quả, không thì lấy kết quả in ra màn hình
const okName = n => /^[\w.-]{1,40}$/.test(n || '');
export function wrapSource(lang, code, io) {
  if (!io || !okName(io.in) || !okName(io.out)) return code;
  // Chương trình chỉ dùng bàn phím/màn hình (không đụng tới tệp) thì chạy nguyên bản, không bọc: ít lỗi và nhanh hơn
  if (!/freopen|fopen|ifstream|ofstream|fstream|\bopen\s*\(|\.INP|\.OUT|\.inp|\.out/.test(code) && !code.toLowerCase().includes(io.in.toLowerCase()) && !code.toLowerCase().includes(io.out.toLowerCase())) return code;
  if (lang === 'python') {
    return `def __judge_main(SRC, IN, OUT):
    import sys, os, io, gc, traceback
    data = sys.stdin.buffer.read()
    try:
        with open(IN, 'wb') as f: f.write(data)
    except Exception: pass
    real = sys.stdout
    sys.stdin = io.TextIOWrapper(io.BytesIO(data), encoding='utf-8')
    buf = io.TextIOWrapper(io.BytesIO(), encoding='utf-8', write_through=True)
    sys.stdout = buf
    code = 0
    g = {'__name__': '__main__', '__file__': 'main.py'}
    try:
        exec(compile(SRC, 'main.py', 'exec'), g)
    except SystemExit as e:
        code = e.code if isinstance(e.code, int) else (0 if e.code is None else 1)
    except BaseException:
        traceback.print_exc(file=sys.stderr); code = 1
    finally:
        sys.stdout = real
        try: sys.stdout.flush()
        except Exception: pass
        g.clear(); gc.collect()
        out = None
        try:
            if os.path.exists(OUT) and os.path.getsize(OUT) > 0:
                with open(OUT, 'rb') as f: out = f.read()
        except Exception: pass
        if out is None: out = buf.buffer.getvalue()
        real.buffer.write(out); real.flush()
    os._exit(code)
__judge_main(${JSON.stringify(code)}, ${JSON.stringify(io.in)}, ${JSON.stringify(io.out)})
`;
  }
  return `#include <unistd.h>
#include <fcntl.h>
#include <cstdio>
#include <cstdlib>
#include <iostream>
#include <string>
namespace jg__ {
static int saved = -1, tmpfd = -1;
static const char *IN = ${JSON.stringify(io.in)}, *OUT = ${JSON.stringify(io.out)};
static void put(int fd, const std::string& s) { size_t o = 0; while (o < s.size()) { ssize_t w = write(fd, s.data() + o, s.size() - o); if (w <= 0) break; o += w; } }
static void fin() {
  fflush(NULL); std::cout.flush(); std::cerr.flush();
  std::string out; FILE* f = fopen(OUT, "rb");
  if (f) { char b[65536]; size_t n; while ((n = fread(b, 1, sizeof b, f)) > 0) out.append(b, n); fclose(f); }
  if (out.empty() && tmpfd >= 0) { lseek(tmpfd, 0, SEEK_SET); char b[65536]; ssize_t n; while ((n = read(tmpfd, b, sizeof b)) > 0) out.append(b, n); }
  put(saved, out);
}
struct Init { Init() {
  std::string in; char b[65536]; ssize_t n;
  while ((n = read(0, b, sizeof b)) > 0) in.append(b, n);
  int f = open(IN, O_WRONLY | O_CREAT | O_TRUNC, 0644); if (f >= 0) { put(f, in); close(f); }
  int r = open(IN, O_RDONLY); if (r >= 0) { dup2(r, 0); close(r); }
  saved = dup(1); char t[] = "./jgXXXXXX"; tmpfd = mkstemp(t); if (tmpfd >= 0) { unlink(t); dup2(tmpfd, 1); }
  atexit(fin);
} } init__;
}
#line 1 "main.cpp"
${code}`;
}

const body = (id, code, stdin, o) => ({
  language_id: id, source_code: b64(code), stdin: b64(stdin),
  cpu_time_limit: o.timeLimit, wall_time_limit: Math.max(o.timeLimit * 3, 5), memory_limit: o.memLimit * 1000
});

// Mô tả kết quả một lần chạy
function outcome(s) {
  const st = s.status?.id;
  const stdout = unb64(s.stdout), stderr = unb64(s.stderr), compile = unb64(s.compile_output), message = unb64(s.message);
  let verdict = 'OK';
  if (st === 6) verdict = 'CE';
  else if (st === 5) verdict = 'TLE';
  else if (st >= 7 && st <= 12) verdict = /memory/i.test(s.status.description || '') || /memory/i.test(stderr) ? 'MLE' : 'RE';
  else if (st === 13 || st === 14) verdict = 'ERR';
  else if (st !== 3) verdict = 'ERR';
  return { verdict, stdout: stdout.slice(0, 20000), stderr: (stderr || message || (verdict === 'RE' ? `${s.status?.description || 'Runtime Error'}${s.exit_code != null ? ' (mã thoát ' + s.exit_code + ')' : ''}${s.exit_signal ? ' tín hiệu ' + s.exit_signal : ''}` : '')).slice(0, 4000), compile: compile.slice(0, 4000),
    time: s.time == null ? 0 : Number(s.time), memory: Number(s.memory) || 0, status: s.status?.description || '' };
}

// Chạy thử một lần (chạy thử trực tiếp trên màn hình học sinh)
// Chạy thử nhanh: gửi lên máy chấm; nếu sau ~1,5 giây chưa có kết quả thì gửi song song sang Wandbox,
// lấy kết quả nào về trước. (Chỉ dùng cho nút "Chạy thử"; chấm bài chính thức luôn qua máy chấm Judge0.)
const WANDBOX = () => (process.env.WANDBOX_URL || 'https://wandbox.org').replace(/\/+$/, '');
const wbNames = {};
async function wandboxCompiler(lang) {
  const ck = WANDBOX() + lang; if (wbNames[ck]) return wbNames[ck];
  let name = lang === 'python' ? 'cpython-head' : 'gcc-head';
  try {
    const list = await (await fetch(WANDBOX() + '/api/list.json', { signal: AbortSignal.timeout(6000) })).json();
    const want = lang === 'python' ? ['Python', 'cpython-'] : ['C++', 'gcc-'];
    const ver = n => n.replace(/^[^\d]*/, '').split('.').map(Number);
    const c = list.filter(x => x.language === want[0] && x.name.startsWith(want[1]) && /\d/.test(x.name) && !/head/.test(x.name)).sort((x, y) => { const a = ver(x.name), b = ver(y.name); for (let i = 0; i < 3; i++) if ((b[i] || 0) !== (a[i] || 0)) return (b[i] || 0) - (a[i] || 0); return 0; })[0];
    if (c) name = c.name;
  } catch (e) { if (process.env.JUDGE_DEBUG) console.log('wandbox list', e.message); }
  return wbNames[ck] = name;
}
async function runWandbox({ lang, code, stdin = '' }) {
  const compiler = await wandboxCompiler(lang);
  const r = await fetch(WANDBOX() + '/api/compile.json', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(20000),
    body: JSON.stringify({ compiler, code, stdin, options: '', 'compiler-option-raw': lang === 'cpp' ? '-O2\n-std=gnu++17' : '', save: false }) });
  if (!r.ok) throw new JudgeError('Wandbox lỗi ' + r.status);
  const j = await r.json(), st = Number(j.status) || 0;
  const hasRun = 'program_output' in j || 'program_error' in j || 'program_message' in j;
  const stdout = String(j.program_output ?? '').slice(0, 20000), stderr = String(j.program_error ?? '').slice(0, 4000);
  if (!hasRun && st !== 0) return { verdict: 'CE', stdout: '', stderr: '', compile: String(j.compiler_error || j.compiler_message || '').slice(0, 4000), time: 0, memory: 0, status: 'Compilation Error' };
  return { verdict: st === 0 && !j.signal ? 'OK' : 'RE', stdout, stderr: stderr || (j.signal ? String(j.signal) : ''), compile: '', time: 0, memory: 0, status: st === 0 ? 'Accepted' : 'Runtime Error' };
}
export async function runOne(cfg, o) {
  const main = viaJudge(cfg, c => runOne1(c, o), 25000);
  const usesFiles = /freopen|fopen|ifstream|ofstream|\bopen\s*\(|\.INP|\.OUT/i.test(o.code || '');
  if (cfg.fast === false || usesFiles) return main;
  // Wandbox chỉ được tin khi chạy thành công (hoặc lỗi biên dịch); kết quả lỗi lạ của nó bỏ qua, chờ máy chấm chính
  let wbp; const wb = () => wbp ||= runWandbox(o).then(r => { if (r.verdict !== 'OK' && r.verdict !== 'CE') throw new Error('wandbox-unsure'); return r; });
  let fin = false; main.catch(() => {}).finally(() => { fin = true; });
  return new Promise((ok, no) => {
    main.then(ok, e => wb().then(ok, () => no(e))); // máy chấm chính bận/lỗi: chuyển ngay sang Wandbox
    sleep(1500).then(() => { if (!fin) wb().then(ok, () => {}); }); // chính chậm quá 1,5 giây: chạy song song, ai xong trước thì lấy
  });
}
async function runOne1(cfg, { lang, code, stdin = '', timeLimit = 2, memLimit = 256, io }) {
  const id = await languageId(cfg, lang);
  code = wrapSource(lang, code, io);
  const o = { timeLimit: lang === 'python' ? timeLimit * 2 : timeLimit, memLimit };
  const s = await http(cfg, `/submissions?base64_encoded=true&wait=true&fields=${FIELDS}`, { method: 'POST', body: JSON.stringify(body(id, code, stdin, o)) });
  if (s.token && !s.status) return outcome((await waitTokens(cfg, [s.token]))[0]);
  return outcome(s);
}

async function waitTokens(cfg, tokens) {
  const deadline = Math.min(cfg.until || Infinity, Date.now() + 45000); let n = 0;
  for (;;) {
    const r = await http(cfg, `/submissions/batch?base64_encoded=true&fields=${FIELDS}&tokens=${tokens.join(',')}`);
    const list = r.submissions || [];
    if (list.length === tokens.length && list.every(s => s && s.status && s.status.id > 2)) return list;
    if (Date.now() > deadline) throw new JudgeError('Máy chấm trả kết quả quá chậm. Em thử lại sau ít giây.');
    await sleep(Math.min(600, 120 + n++ * 120)); // hỏi dồn lúc đầu, thưa dần
  }
}

// Chạy nhiều bộ test cùng một lúc
export async function runMany(cfg, { lang, code, inputs, timeLimit = 2, memLimit = 256, io }) {
  code = wrapSource(lang, code, io);
  const o = { timeLimit: lang === 'python' ? timeLimit * 2 : timeLimit, memLimit };
  const chunks = [];
  for (let i = 0; i < inputs.length; i += 20) chunks.push(inputs.slice(i, i + 20));
  // Các lô chạy song song; gửi cả lô trong một lượt
  const done = await Promise.all(chunks.map(chunk => viaJudge(cfg, async c => {
    const id = await languageId(c, lang); let list;
    try {
      const made = await http(c, '/submissions/batch?base64_encoded=true', { method: 'POST', body: JSON.stringify({ submissions: chunk.map(x => body(id, code, x, o)) }) });
      list = await waitTokens(c, made.map(m => m.token));
    } catch (e) {
      // Máy chấm không có chế độ gửi cả lô: chạy từng test (song song)
      if (!(e instanceof JudgeError) || !/lỗi 4\d\d/.test(e.message)) throw e;
      list = await Promise.all(chunk.map(x => http(c, `/submissions?base64_encoded=true&wait=true&fields=${FIELDS}`, { method: 'POST', body: JSON.stringify(body(id, code, x, o)) })));
    }
    return list.map(outcome);
  })));
  return done.flat();
}

// So sánh kết quả: bỏ khoảng trắng thừa cuối dòng và dòng trống cuối bài
const lines = s => String(s ?? '').replace(/\r/g, '').split('\n').map(l => l.trimEnd());
export function sameOutput(got, want, mode = 'lines') {
  if (mode === 'tokens') return String(got ?? '').trim().split(/\s+/).join(' ') === String(want ?? '').trim().split(/\s+/).join(' ');
  const a = lines(got), b = lines(want);
  while (a.length && a[a.length - 1] === '') a.pop();
  while (b.length && b[b.length - 1] === '') b.pop();
  return a.length === b.length && a.every((l, i) => l === b[i]);
}

// Chấm một bài lập trình: trả về từng test và điểm theo tỉ lệ trọng số test đạt
export async function gradeProblem(cfg, problem, lang, code) {
  const tests = problem.tests || [];
  if (!String(code || '').trim()) return { lang: lang || '', passed: 0, total: tests.length, earned: 0, weight: tests.reduce((s, t) => s + (t.w || 1), 0), tests: tests.map(() => ({ v: 'EMPTY' })), compile: '' };
  let res = await runMany(cfg, { lang, code, inputs: tests.map(t => t.in), timeLimit: problem.timeLimit || 2, memLimit: problem.memLimit || 256, io: problem.fileIn && problem.fileOut ? { in: problem.fileIn, out: problem.fileOut } : null });
  // Lỗi do máy chấm (ERR) hoặc quá giờ có thể chỉ vì máy chấm đang quá tải: chạy lại các test đó trước khi kết luận
  const rerun = async (verdict, times) => {
    for (let k = 0; k < times; k++) {
      const idx = res.map((r, i) => r.verdict === verdict ? i : -1).filter(i => i >= 0); if (!idx.length) return;
      if (verdict === 'ERR') await sleep(jitter(1500 * (k + 1)));
      const again = await runMany(cfg, { lang, code, inputs: idx.map(i => tests[i].in), timeLimit: problem.timeLimit || 2, memLimit: problem.memLimit || 256, io: problem.fileIn && problem.fileOut ? { in: problem.fileIn, out: problem.fileOut } : null });
      idx.forEach((i, j) => { if (verdict === 'ERR' || again[j].verdict !== 'TLE') res[i] = again[j]; });
    }
  };
  await rerun('ERR', 2);
  if (res.some(r => r.verdict === 'ERR')) throw new JudgeError('Máy chấm gặp lỗi tạm thời, bài sẽ được chấm lại.');
  await rerun('TLE', 1);
  let earned = 0, weight = 0, passed = 0, compile = '';
  const detail = res.map((r, i) => {
    const t = tests[i], w = t.w || 1; weight += w;
    let v = r.verdict;
    if (v === 'OK') v = sameOutput(r.stdout, t.out, problem.cmp) ? 'AC' : 'WA';
    if (v === 'AC') { earned += w; passed++; }
    if (v === 'CE' && !compile) compile = r.compile;
    return { v, t: r.time, m: r.memory, ...(v === 'RE' && { e: r.stderr.slice(0, 300) }), ...(v === 'WA' && { o: String(r.stdout ?? '').slice(0, 300) }) };
  });
  return { lang, passed, total: tests.length, earned, weight, tests: detail, compile };
}
