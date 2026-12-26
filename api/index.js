import { gzipSync, gunzipSync } from 'node:zlib';
import { createHash, createHmac, randomUUID, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import '../public/parser.js';
import { redis, getH, setH, allH, pipe } from '../lib/store.js';
import { makeLayout, drawCounts, publicQuestions, grade, review, tfTable } from '../lib/exam.js';
import { runOne, gradeProblem, JudgeError } from '../lib/judge.js';

class Fail extends Error { constructor(m, code = 400) { super(m); this.code = code; } }
const need = (c, m, code) => { if (!c) throw new Fail(m, code); };
const norm = s => String(s || '').normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
const password = () => process.env.ADMIN_PASSWORD || '';
const sign = s => createHmac('sha256', password()).update(s).digest('hex');
const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const lobbyOn = e => e.mode === 'exam' && e.lobby !== false;
const examOpen = e => e.open && (lobbyOn(e) || !e.opensAt || Date.now() >= e.opensAt) && (!e.closesAt || Date.now() <= e.closesAt);
// Đề kiểm tra đã mở nhưng chưa tới giờ: học sinh ngồi phòng chờ. hold = chờ giáo viên bấm bắt đầu
const waiting = e => lobbyOn(e) && (e.opensAt ? Date.now() < e.opensAt : !!e.hold);
const waitInfo = e => ({ waiting: waiting(e), opensAt: e.opensAt || 0, serverNow: Date.now() });

// Mật khẩu lưu dạng băm (scrypt) khi đổi trong trình duyệt; chưa đổi thì dùng ADMIN_PASSWORD trên Vercel
const hashPw = (pw, salt = randomBytes(8).toString('hex')) => salt + ':' + scryptSync(String(pw), salt, 32).toString('hex');
const checkPw = (pw, stored) => { try { return same(hashPw(pw, String(stored).split(':')[0]), String(stored)); } catch { return false; } };
const userKey = u => String(u || '').trim().toLowerCase();
// Token: hạn.người dùng.chữ ký (người dùng: a = quản trị, còn lại là mã hex của tên đăng nhập giáo viên)
async function checkAdmin(token) {
  const [exp, u, mac] = String(token || '').split('.');
  need(password() && mac && Number(exp) > Date.now() && same(mac, sign(exp + '.' + u)), 'Vui lòng đăng nhập lại.', 401);
  if (u === 'a') return { admin: true, user: 'admin', name: 'Quản trị' };
  const user = Buffer.from(u, 'hex').toString();
  const t = await getH('teachers', user);
  need(t && t.active !== false, 'Tài khoản không còn hiệu lực. Vui lòng đăng nhập lại.', 401);
  return { admin: false, user, name: t.name || user, classes: t.classes || [] };
}
const TEACHER_ACTIONS = new Set(['overview', 'getExam', 'getTests', 'saveExam', 'setKey', 'putTests', 'uploadPage', 'toggle', 'startNow', 'deleteExam', 'clearResults', 'results', 'submissions', 'papers', 'editResult', 'snapshots', 'forceSubmit', 'allowRetake', 'gradeCode', 'saveClass', 'saveClassSubjects', 'putTestPart', 'commitTests', 'changePassword', 'me', 'competency', 'saveCompetency', 'saveCompBulk']);
const EXAM_ACTIONS = new Set(['getExam', 'getTests', 'setKey', 'toggle', 'startNow', 'deleteExam', 'clearResults', 'results', 'submissions', 'papers', 'editResult', 'forceSubmit', 'allowRetake', 'gradeCode']);
const canExam = (who, e) => who.admin || (!!e && (e.classes || []).length > 0 && e.classes.every(c => who.classes.includes(c)));

// Nhớ tạm trong máy chủ để hàng trăm học sinh không phải đọc lại đề (đề có ảnh rất nặng)
const cache = new Map();
const hall = k => cached('hall:' + k, () => allH(k)); // danh sách dùng chung (đề, lớp, bài giảng): đọc Redis một lần rồi nhớ 15 giây, xoá khi giáo viên lưu
async function cached(key, load, ttl = 15000) {
  const hit = cache.get(key);
  if (hit && Date.now() < hit.until) return hit.value;
  const value = load();
  cache.set(key, { value, until: Date.now() + ttl });
  value.catch(() => cache.delete(key));
  return value;
}

// Chỉ đọc bài làm, không đọc đề: dùng cho lưu bài, ảnh màn hình, cảnh báo
async function onlyAttempt({ examId, attemptId, key }) {
  const att = await getH('att:' + examId, String(attemptId));
  need(att && att.key === key, 'Không tìm thấy bài làm (có thể giáo viên đã cho thi lại).', 404);
  return att;
}

async function getAttempt(b) {
  const att = await onlyAttempt(b), { examId } = b;
  const exam = await getH('exams', examId);
  need(exam, 'Đề thi không còn tồn tại.', 404);
  return { att, exam };
}

const expired = a => a.deadline && Date.now() > a.deadline + 30000;

const classesNow = () => cached('classes', () => allH('classes'));
// Môn học được gán cho từng lớp (giáo viên đặt). Chưa có lớp nào thì chưa hạn chế môn.
const subjectsNow = () => cached('csubj', () => allH('csubj'));
async function subjectsOf(className) {
  const all = await subjectsNow();
  return new Set((all[className] || []).map(norm));
}
const subjectOk = (subs, subject) => !norm(subject) || subs.has(norm(subject));

async function canSeeAnswers(exam) {
  if (exam.mode === 'practice' || exam.showAnswers === 'now') return true;
  if (exam.showAnswers !== 'all') return false;
  return examEnded(exam);
}
// Đề đã hết thời gian: giáo viên đóng đề, quá giờ đóng, hoặc mọi học sinh trong danh sách đã nộp
async function examEnded(exam) {
  if (!exam.open || (exam.closesAt && Date.now() > exam.closesAt)) return true;
  const [classes, attAll, res] = await Promise.all([classesNow(), allH('att:' + exam.id), allH('res:' + exam.id)]);
  const att = Object.values(attAll);
  for (const a of att) if (!res[a.id] && expired(a)) res[a.id] = await finish(exam, a);
  // Đề không chọn lớp: tính các lớp đã có học sinh vào thi
  const names = exam.classes.length ? exam.classes : Object.keys(classes).filter(c => att.some(a => norm(a.cls) === norm(c)));
  const expected = names.flatMap(c => (classes[c] || []).map(s => norm(c) + '|' + s.code));
  if (!expected.length) return false;
  const done = new Set(Object.values(res).map(r => norm(r.cls) + '|' + r.code));
  return expected.every(k => done.has(k));
}

async function resultFor(exam, att, res) {
  if (isCode(exam)) return { kind: 'code', name: att.name, cls: att.cls, submittedAt: res.at, reason: res.reason || '', hidden: true }; // điểm do giáo viên công bố, học sinh không xem
  const show = await canSeeAnswers(exam);
  return { name: att.name, cls: att.cls, score: res.score, raw: res.raw, max: res.max, submittedAt: res.at,
    answersPolicy: exam.showAnswers, reason: res.reason || '', review: show ? review(exam, att.layout, res.answers) : null, images: show ? exam.images : {} };
}

async function finish(exam, att, answers, reason, now = false) {
  const k = 'res:' + exam.id;
  let res = await getH(k, att.id);
  if (res) return res;
  const late = att.deadline && Date.now() > att.deadline + 30000; // quá giờ: chỉ tính bài đã lưu
  const saved = await getH('ans:' + exam.id, att.id) || [];
  const final = !late && Array.isArray(answers) ? answers : saved;
  const who = { at: Date.now(), name: att.name, cls: att.cls, code: att.code, ...(reason && { reason }) };
  if (isCode(exam)) {
    // Học sinh bấm nộp thì chấm ngay; thu bài tự động/hết giờ thì để "chờ chấm", chấm sau khi có người xem kết quả
    const clean = cleanCode(exam, final), ps = await getH('ps:' + exam.id, att.id) || {}, pre = {};
    // Bài học sinh đã "lưu" mà lúc nộp máy lại trống (mất mạng...) thì lấy bản đã lưu
    for (const [i, x] of Object.entries(ps)) if (exam.problems[i] && !clean[i]?.code?.trim()) clean[i] = { lang: x.lang, code: x.code };
    for (const i of att.locked || []) if (ps[i]?.code) clean[i] = { lang: ps[i].lang, code: ps[i].code }; // bài đã khoá từ lần thi trước
    // Bài đã "Nộp bài này" (đã chấm) mà code không đổi thì dùng luôn kết quả, không chấm lại
    for (const [i, x] of Object.entries(ps)) if (x.g && exam.problems[i] && x.v === pver(exam.problems[i]) && clean[i] && clean[i].code === x.code && clean[i].lang === x.lang) pre[i] = x.g;
    // Chấm ngầm: nộp xong là thu bài ngay, bài được chấm sau khi học sinh đã rời trang
    let g = null;
    if (now) { try { g = await withTimeout(gradeCode(exam, clean, pre), 25000); } catch { /* máy chấm bận: để "chờ chấm", hệ thống tự chấm lại */ } }
    res = g ? { ...g, answers: clean, ...who } : { score: 0, raw: 0, max: codeMax(exam), pending: true, answers: clean, pre, ...who };
  } else res = { ...grade(exam, att.layout, final), sv: scoreSig(exam), answers: final, ...who };
  await redis('HSETNX', k, att.id, JSON.stringify(res));
  return getH(k, att.id);
}

// Số lần rời màn hình thì tự thu bài (đề cũ chưa cài đặt: 2 lần; 0 = không thu)
const maxVio = e => e.mode === 'practice' ? 0 : e.maxViolations ?? 2;
const isCode = e => e.kind === 'code';
const total = e => isCode(e) ? e.problems.length : Object.values(drawCounts(e)).reduce((a, b) => a + b, 0);

// ---- Đề lập trình: bộ test lưu riêng (không gửi cho học sinh), chấm qua máy chấm Judge0 ----
const judgeCfg = () => cached('judgecfg', async () => {
  const st = await getH('settings', 'judge') || {}, urls = String(st.url || process.env.JUDGE0_URL || 'https://ce.judge0.com').split(/[\s,;]+/).filter(u => /^https?:\/\//.test(u)).map(u => u.replace(/\/+$/, '')).map(u => /^https?:\/\/(api\.)?onlinecompiler\.io(\/api)?(\/judge0)?$/i.test(u) ? 'https://api.onlinecompiler.io/api/judge0' : u), url = urls[0];
  const known = await getH('settings', 'langids') || {};
  const ids = known.url === url ? { python: known.python, cpp: known.cpp } : {};
  // Nhớ mã ngôn ngữ của máy chấm để lần sau không phải hỏi lại
  const onId = (lang, id) => { if (ids[lang] === id) return; ids[lang] = id; setH('settings', 'langids', { url, ...ids }).catch(() => {}); };
  return { url, urls, key: st.key || process.env.JUDGE0_KEY || '', ids, onId };
});
async function judged(f) {
  try { return await f(await judgeCfg()); }
  catch (e) { if (e instanceof JudgeError) throw new Fail(e.message, 503); throw e; }
}
// Bộ test mỗi bài lưu riêng (khoá tst:<tk>) để không vướng giới hạn kích thước; đề cũ vẫn đọc từ code:<id>
// Bộ test lưu nén gzip (base64, tiền tố gz:) nên nhỏ hơn nhiều lần, ghi/đọc Redis nhanh; vẫn đọc được dạng JSON cũ
const packT = list => 'gz:' + gzipSync(JSON.stringify(list), { level: 6 }).toString('base64');
const unpackT = raw => !raw ? [] : raw.startsWith('gz:') ? JSON.parse(gunzipSync(Buffer.from(raw.slice(3), 'base64')).toString()) : JSON.parse(raw);
// Bộ test rất lớn được cắt thành nhiều mảnh: tst:<tk> = "gzn:<số mảnh>", mảnh nằm ở tst:<tk>:<i>
const readT = async tk => { const raw = await redis('GET', 'tst:' + tk); if (!raw?.startsWith('gzn:')) return unpackT(raw); const n = Number(raw.slice(4)); const gs = []; for (let i = 0; i < n; i += 3) gs.push(redis('MGET', ...Array.from({ length: Math.min(3, n - i) }, (_, k) => 'tst:' + tk + ':' + (i + k)))); return unpackT('gz:' + (await Promise.all(gs)).map(g => g.join('')).join('')); };
const tstKeys = async tk => { const raw = await redis('GET', 'tst:' + tk); return ['tst:' + tk, ...(raw?.startsWith('gzn:') ? Array.from({ length: Number(raw.slice(4)) }, (_, i) => 'tst:' + tk + ':' + i) : [])]; };
const pver = p => [p.tk, p.timeLimit, p.memLimit, p.cmp, p.points].join('|');
const testsFor = (exam, p) => cached('ct:' + (p.tk || exam.id + ':' + p.id), async () => p.tk ? readT(p.tk) : (JSON.parse(await redis('GET', 'code:' + exam.id) || '{}')[p.id] || []), p.tk ? 600000 : 15000); // bộ test lớn: nhớ 10 phút để khỏi tải lại từ Upstash mỗi lần chấm
const metaOf = list => list.map(t => [String(t.in).split('\n').filter(Boolean).length, String(t.out).split('\n').filter(Boolean).length, t.w ?? 1]);
const cleanTests = (list, num) => (Array.isArray(list) ? list : []).slice(0, 100).map(t => ({ in: String(t.in ?? '').replace(/\r/g, ''), out: String(t.out ?? '').replace(/\r/g, ''), w: num(t.w, 1, 0, 100) || 1 }));
const codeLayout = e => e.problems.map((_, i) => ({ qi: i, order: [] }));
const publicProblems = e => e.problems.map(p => ({ id: p.id, title: p.title, statement: p.statement, html: p.html, pages: p.pages, fileIn: p.fileIn, fileOut: p.fileOut, langs: p.langs, timeLimit: p.timeLimit, memLimit: p.memLimit }));
const cleanCode = (e, answers) => e.problems.map((p, i) => {
  const a = answers?.[i];
  if (!a || typeof a.code !== 'string') return null;
  return { lang: p.langs.includes(a.lang) ? a.lang : p.langs[0], code: a.code.slice(0, 60000) };
});
const withTimeout = (p, ms, msg) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Fail(msg || 'Hết thời gian của lượt chấm này, hệ thống sẽ chấm tiếp.', 504)), ms); })]).finally(() => clearTimeout(t)); };
async function gradeCode(exam, answers, pre = {}) {
  const parts = await Promise.all(exam.problems.map(async (p, i) => pre[i] ? pre[i] : judged(async cfg => gradeProblem(cfg, { ...p, tests: await testsFor(exam, p) }, answers[i]?.lang, answers[i]?.code))));
  let raw = 0, max = 0;
  const detail = parts.map((g, i) => { const pts = exam.problems[i].points || 1; max += pts; if (g.weight) raw += pts * g.earned / g.weight; return { title: exam.problems[i].title, ...g }; });
  return { gradedAt: Date.now(), raw: +raw.toFixed(3), max: +max.toFixed(3), score: exam.scoring === 'sum' ? +raw.toFixed(2) : max ? +(raw / max * 10).toFixed(2) : 0, detail,
    pre: Object.fromEntries(Object.entries(pre).map(([k, v]) => [k, v])) };
}
// Test sai của một bài: dữ liệu vào, kết quả đúng, kết quả của em (chỉ gửi khi giáo viên cho xem test)
async function failTests(exam, detail) {
  const lists = await Promise.all(exam.problems.map((p, i) => (detail[i]?.tests || []).some(t => t.v !== 'AC' && t.v !== 'EMPTY') ? testsFor(exam, p) : []));
  return detail.map((d, i) => {
    const list = lists[i] || [];
    return (d.tests || []).map((t, k) => ({ t, k })).filter(x => x.t.v !== 'AC' && x.t.v !== 'EMPTY').slice(0, 8).map(({ t, k }) => ({ k: k + 1, v: t.v, in: String(list[k]?.in ?? '').slice(0, 1500), out: String(list[k]?.out ?? '').slice(0, 1500), o: t.o || '', e: t.e || '' }));
  });
}
const publicDetail = (d, fails) => d.map((x, i) => ({ title: x.title, lang: x.lang, passed: x.passed, total: x.total, tests: x.tests.map(t => ({ v: t.v, t: t.t })), ...(fails ? { compile: x.compile, fails: fails[i] } : {}) }));
// Danh sách nộp bài kiểu bảng chấm: mỗi dòng là một bài của một học sinh
const VPRI = ['CE', 'RE', 'TLE', 'MLE', 'ERR', 'WA'];
function subRows(exam, att, res) {
  return exam.problems.map((p, i) => {
    const d = res.detail?.[i], a = res.answers?.[i];
    if (!a?.code?.trim()) return null;
    const ts = d?.tests || [], sum = exam.scoring === 'sum', pts = sum ? (p.points || 1) : 100;
    const v = res.pending || !d ? 'PENDING' : d.compile ? 'CE' : d.total && d.passed === d.total ? 'AC' : VPRI.find(x => ts.some(t => t.v === x)) || 'WA';
    return { aid: att.id, pi: i, name: att.name, cls: att.cls, at: res.gradedAt || res.at, title: p.title, lang: a.lang || d?.lang || '', v,
      ms: Math.round(Math.max(0, ...ts.map(t => Number(t.t) || 0)) * 1000), mb: +(Math.max(0, ...ts.map(t => t.m || 0)) / 1024).toFixed(1),
      score: d?.weight ? +(pts * d.earned / d.weight).toFixed(2) : 0, max: pts, passed: d?.passed ?? 0, total: d?.total ?? 0 };
  }).filter(Boolean);
}
// Bốn mức điểm Phần II (đúng 1/2/3/4 ý); thiếu hoặc sai thì để trống để dùng cách tính cũ
const tfFields = e => { const t = Array.isArray(e.tfPts) ? e.tfPts.map(v => v === '' || v == null ? NaN : Number(v)) : null; return t && t.length === 4 && t.every(v => Number.isFinite(v) && v >= 0 && v <= 100) && Math.max(...t) > 0 ? { tfPts: t } : {}; };
// Chấm lại điểm các bài trắc nghiệm đã nộp theo đáp án, điểm và cách tính hiện tại (bài giáo viên đã sửa điểm tay thì giữ nguyên)
const compOf = v => v === '' || v == null || !Number.isInteger(Number(v)) || Number(v) < 0 || Number(v) > 5 ? null : Number(v);
// Một đề hoặc bài ôn có thể thuộc nhiều miền năng lực: lưu comps = [0..5]; vẫn đọc được trường comp (một miền) của dữ liệu cũ
const compsOf = v => [...new Set((Array.isArray(v) ? v : [v]).map(compOf).filter(n => n != null))].sort((a, b) => a - b);
const compList = x => Array.isArray(x?.comps) ? compsOf(x.comps) : compsOf(x?.comp);
const scoreSig = e => createHash('md5').update(JSON.stringify([e.points, tfTable(e), (e.questions || []).map(q => [q.type, q.ans, q.opts?.length, q.items?.map(i => i.v)])])).digest('hex').slice(0, 12);
const sameShape = (a, b) => a.length === b.length && a.every((q, i) => q.type === b[i].type && (q.opts?.length || 0) === (b[i].opts?.length || 0) && (q.items?.length || 0) === (b[i].items?.length || 0));
async function rescoreExam(exam, att, res) {
  const sig = scoreSig(exam); let total = 0, changed = 0;
  for (const [id, r] of Object.entries(res)) {
    const a = att[id]; if (!a?.layout || !Array.isArray(r.answers) || r.pending || r.edited?.manual || r.sv === sig) continue;
    total++;
    let g; try { g = grade(exam, a.layout, r.answers); } catch { continue; }
    if (g.score !== r.score || g.raw !== r.raw || g.max !== r.max) changed++;
    Object.assign(r, g, { sv: sig });
    await setH('res:' + exam.id, id, r);
  }
  if (total) cache.delete('rd:' + exam.id);
  return { total, changed };
}
const codeMax = e => +e.problems.reduce((s, p) => s + (p.points || 1), 0).toFixed(3);

// Kết quả tạm của một học sinh từ các bài đã "Nộp bài này" (khi chưa kết thúc bài thi)
function provRes(exam, ps) {
  const ent = Object.entries(ps || {}).filter(([i, x]) => x.g && exam.problems[i] && x.v === pver(exam.problems[i]));
  if (!ent.length) return null;
  const answers = exam.problems.map(() => null), detail = exam.problems.map(() => null); let at = 0, raw = 0;
  for (const [i, x] of ent) { const p = exam.problems[i]; answers[i] = { lang: x.lang, code: x.code }; detail[i] = { title: p.title, lang: x.lang, ...x.g }; at = Math.max(at, x.gat || 0); if (x.g.weight) raw += (p.points || 1) * x.g.earned / x.g.weight; }
  const max = codeMax(exam);
  return { answers, detail, gradedAt: at, at, prov: true, score: exam.scoring === 'sum' ? +raw.toFixed(2) : max ? +(raw / max * 10).toFixed(2) : 0 };
}
// Một nguồn dữ liệu chung cho "danh sách nộp bài" và "bảng xếp hạng" ở cả phòng thi lẫn trang giáo viên
function codeBoard(exam, atts, ress, pss) {
  const merged = { ...ress };
  for (const a of Object.values(atts)) if (!merged[a.id] || (merged[a.id].pending && !merged[a.id].detail)) { const r = provRes(exam, pss?.[a.id]); if (r) merged[a.id] = r; }
  const list = Object.values(atts).filter(a => merged[a.id]);
  const rows = list.map(a => {
    const r = merged[a.id], base = { id: a.id, name: a.name, cls: a.cls, total: exam.problems.length };
    if (r.pending || !r.detail) return { ...base, pending: true };
    const ds = r.detail.filter(Boolean), ok = ds.reduce((x, d) => x + d.passed, 0), all = ds.reduce((x, d) => x + d.total, 0);
    return { ...base, done: (r.answers || []).filter(x => x?.code?.trim()).length, score: r.score, ok, bad: all - ok, at: r.gradedAt || r.at };
  });
  const subs = list.flatMap(a => subRows(exam, a, merged[a.id]).map(x => ({ ...x, code: a.code }))).sort((x, y) => y.at - x.at);
  return { rows, subs, max: exam.scoring === 'sum' ? codeMax(exam) : 10 };
}

// Kiểm tra họ tên, lớp (và mã nếu trùng tên) theo danh sách giáo viên nhập
async function identify(exam, { name, cls, code }) {
  name = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 60);
  cls = String(cls || '').trim().slice(0, 20);
  need(name && cls, 'Em hãy nhập họ tên và lớp.');
  need(!exam.classes.length || exam.classes.map(norm).includes(norm(cls)), 'Đề này không dành cho lớp ' + cls + '.');
  const classes = await classesNow();
  const className = Object.keys(classes).find(c => norm(c) === norm(cls));
  if (!className) {
    need(!Object.keys(classes).length, 'Lớp ' + cls + ' chưa có danh sách. Em báo giáo viên.');
    return { name, cls, code: '', sKey: norm(cls) + '|' + norm(name) };
  }
  let found = classes[className].filter(s => norm(s.name) === norm(name));
  if (code) found = found.filter(s => norm(s.code) === norm(code));
  need(found.length, 'Không tìm thấy em trong danh sách lớp ' + className + '. Hãy nhập đúng họ tên có dấu.');
  need(found.length === 1, 'NEED_CODE');
  const subs = await subjectsOf(className);
  need(subs.size, 'Lớp ' + className + ' chưa được giáo viên gán môn học. Em báo giáo viên.');
  need(subjectOk(subs, exam.subject), 'Lớp ' + className + ' không học môn ' + exam.subject + '.');
  return { name: found[0].name, cls: className, code: found[0].code, sKey: norm(className) + '|' + found[0].code };
}

// Chương trình và khối của tài liệu, đề luyện tập
const groupOf = x => ({ program: ['chuyen', 'coban'].includes(x.program) ? x.program : '', grade: ['10', '11', '12'].includes(String(x.grade)) ? String(x.grade) : '' });

// Đếm lượt truy cập của học sinh: kiem = vào kiểm tra, luyen = luyện tập, tailieu = xem tài liệu, ketqua = xem kết quả
async function track(who, kind) {
  await pipe([['HINCRBY', 'visits', who.sKey + '|' + kind, 1],
    ['HSET', 'seen', who.sKey, JSON.stringify({ name: who.name, cls: who.cls, code: who.code, last: Date.now() })]]);
}

const validQuestion = q => q?.q && (q.type === 'mc' ? q.opts?.length > 1 && q.ans >= 0 && q.ans < q.opts.length
  : q.type === 'tf' ? q.items?.length > 1 && q.items.every(x => typeof x.v === 'boolean')
  : q.type === 'sa' && String(q.ans ?? '') !== '');

// Phiếu có chữ ký của máy chủ: luyện tập không giới hạn lần mà không phải lưu từng bài
const seal = o => { const b = Buffer.from(JSON.stringify(o)).toString('base64url'); return b + '.' + sign('t:' + b); };
function unseal(t) {
  const [b, mac] = String(t || '').split('.');
  need(password() && mac && same(mac, sign('t:' + b)), 'Phiên làm bài không còn hợp lệ. Em mở lại bài.');
  const o = JSON.parse(Buffer.from(b, 'base64url'));
  need(o.until > Date.now(), 'Phiên làm bài đã hết hạn. Em mở lại bài.');
  return o;
}

// Chấm lại các lần luyện tập đã ghi theo câu hỏi, đáp án hiện tại (ghép theo mã câu; câu đã xoá thì bỏ qua)
async function regrade(id, quiz, points) {
  const all = await allH('try:' + id), byId = new Map(quiz.map((q, i) => [q.id, i]));
  let total = 0, changed = 0, noAnswers = 0;
  for (const [k, list] of Object.entries(all)) {
    let dirty = false;
    for (const a of list) {
      if (!a.it) { noAnswers++; continue; }
      const layout = [], answers = [];
      for (const x of a.it) {
        const qi = byId.get(x.id); if (qi == null) continue;
        const q = quiz[qi], n = q.type === 'mc' ? q.opts.length : q.type === 'tf' ? q.items.length : 0, same = x.o.length === n;
        layout.push({ qi, order: same ? x.o : [...Array(n).keys()] }); answers.push(same ? x.a : null);
      }
      if (!layout.length) continue;
      total++;
      const s = grade({ questions: quiz, points }, layout, answers).score;
      if (s !== a.score) { a.score = s; dirty = true; changed++; }
    }
    if (dirty) await setH('try:' + id, k, list);
  }
  return { total, changed, noAnswers };
}

async function lessonData(id) {
  const meta = await cached('lm:' + id, () => getH('lessons', String(id)));
  need(meta && meta.published, 'Tài liệu không còn được mở.', 404);
  return cached('lb:' + id, () => fullLesson(meta));
}

const fullLesson = async meta => splitLesson({ ...meta, ...JSON.parse(await redis('GET', 'lesson:' + meta.id) || '{}') });

// Cộng dồn thời gian đọc lý thuyết; mỗi lần báo tối đa 40 giây nên không tính lúc đã rời trang
async function readLeft(lesson, k, opening) {
  const need_ = lesson.quiz?.length ? (lesson.readMinutes || 0) * 60 : 0;
  const now = Date.now(), old = await getH('read:' + lesson.id, k) || { sec: 0, last: now };
  const sec = old.sec + (opening ? 0 : Math.min((now - old.last) / 1000, 40));
  // Luôn ghi lại thời gian đọc để giáo viên thống kê số giờ học
  await setH('read:' + lesson.id, k, { sec: Math.round(sec), last: now });
  return Math.max(0, Math.ceil(need_ - sec - 2));
}

const student = {
  async signin({ name, cls, code }) {
    const known = Object.keys(await classesNow());
    // Đã có danh sách lớp thì phải đúng lớp, đúng họ tên
    const who = await identify({ classes: [], mode: known.length ? 'exam' : 'practice' }, { name, cls, code });
    // Trả luôn dữ liệu trang chủ để em không phải chờ thêm một lượt gọi nữa
    return { name: who.name, cls: who.cls, code: who.code, home: await student.home({ cls: who.cls }) };
  },
  ping() { return {}; },

  // Học sinh trong phòng chờ hỏi định kỳ xem đã được làm bài chưa
  async ready({ ticket }) {
    const t = unseal(ticket);
    const exam = await cached('exam:' + t.id, () => getH('exams', t.id));
    need(exam && examOpen(exam), 'Đề thi đã đóng.');
    if (waiting(exam)) await setH('wait:' + t.id, t.who.sKey, { name: t.who.name, cls: t.who.cls, at: Date.now() });
    return waitInfo(exam);
  },

  // Trang chủ chỉ hiện các môn lớp của em được học
  async home({ cls } = {}) {
    const [all, classes, csubj] = await Promise.all([cached('home', () => student.freshHome()), classesNow(), subjectsNow()]);
    const className = Object.keys(classes).find(c => norm(c) === norm(cls));
    if (!Object.keys(classes).length) return all;
    if (!className) return { lessons: [], exams: [], noSubject: true };
    const subs = new Set((csubj[className] || []).map(norm));
    if (!subs.size) return { lessons: [], exams: [], noSubject: true };
    return { lessons: all.lessons.filter(l => subjectOk(subs, l.subject)), exams: all.exams.filter(e => subjectOk(subs, e.subject)) };
  },

  async freshHome() {
    const [exams, classes, allLessons] = await Promise.all([hall('exams'), hall('classes'), hall('lessons')]);
    const lessons = Object.values(allLessons).filter(l => l.published).sort((a, b) => b.createdAt - a.createdAt);
    const cand = Object.values(exams).filter(e => !examOpen(e) && e.mode === 'exam' && e.showAnswers !== 'never');
    const has = await Promise.all(cand.map(e => redis('HLEN', 'res:' + e.id)));
    const closed = cand.filter((e, i) => has[i]);
    return { lessons,
      exams: [...Object.values(exams).filter(examOpen), ...closed].sort((a, b) => b.createdAt - a.createdAt).map(e => ({
        id: e.id, title: e.title, subject: e.subject, mode: e.mode, kind: e.kind || 'quiz', duration: e.duration,
        classes: e.classes, ...groupOf(e), monitor: e.monitor, allowPhone: e.allowPhone !== false, maxViolations: maxVio(e), count: total(e), closed: !examOpen(e), waiting: examOpen(e) && waiting(e), opensAt: e.opensAt || 0 })) };
  },

  async lesson({ id, name, cls, code }) {
    const l = await lessonData(id);
    const who = await identify({ classes: [], mode: 'practice', subject: l.subject }, { name, cls, code });
    await track(who, 'tailieu');
    const { quiz, shuffle, points, ...shown } = l; // không gửi câu hỏi, đáp án khi đang đọc
    return { lesson: { ...shown, count: quiz?.length || 0 }, waitLeft: await readLeft(l, who.sKey, true),
      ticket: seal({ id: l.id, who, until: Date.now() + 12 * 3600000 }) };
  },

  async reading({ ticket }) {
    const t = unseal(ticket);
    return { waitLeft: await readLeft(await lessonData(t.id), t.who.sKey) };
  },

  async practice({ ticket }) {
    const t = unseal(ticket), l = await lessonData(t.id);
    need(l.quiz?.length, 'Bài này chưa có phần luyện tập.');
    need(!await readLeft(l, t.who.sKey), 'Em cần đọc đủ thời gian phần lý thuyết trước.');
    await track(t.who, 'luyen');
    const layout = makeLayout({ questions: l.quiz, shuffleQ: l.shuffle, shuffleA: l.shuffle });
    return { questions: publicQuestions({ questions: l.quiz }, layout), images: l.images,
      sheet: seal({ id: l.id, layout, ids: layout.map(x => l.quiz[x.qi].id), at: l.updatedAt, who: t.who, iat: Date.now(), nonce: randomUUID(), until: Date.now() + 12 * 3600000 }) };
  },

  async answer({ sheet, answers }) {
    const t = unseal(sheet), l = await lessonData(t.id);
    // Giáo viên chỉ sửa chữ hoặc đáp án thì em vẫn nộp được; thêm, bớt, đổi dạng câu thì phải làm lại
    const stable = t.ids && t.layout.every((x, j) => { const q = l.quiz[x.qi]; return q && q.id === t.ids[j] && x.order.length === (q.type === 'mc' ? q.opts.length : q.type === 'tf' ? q.items.length : 0); });
    need(stable || l.updatedAt === t.at, 'Giáo viên vừa sửa bài. Em bấm làm lại.');
    const quiz = { questions: l.quiz, points: l.points };
    const { score } = grade(quiz, t.layout, answers);
    // Ghi lại từng lần làm (lần 1, lần 2…) để thống kê; bấm nộp hai lần cùng một phiếu chỉ tính một lần
    if (t.who) {
      const old = await getH('try:' + l.id, t.who.sKey) || [];
      if (!old.some(x => x.n === t.nonce)) {
        const clean = v => Number.isInteger(v) ? v : typeof v === 'string' ? v.slice(0, 60) : Array.isArray(v) ? v.slice(0, 8).map(Boolean) : null;
        old.push({ n: t.nonce, score, at: Date.now(), it: t.layout.map((x, j) => ({ id: l.quiz[x.qi]?.id, o: x.order, a: clean(answers?.[j]) })), took: Math.round(Math.min(Math.max(0, (Date.now() - t.iat) / 1000), 3600)) });
        await setH('try:' + l.id, t.who.sKey, old.slice(-30));
      }
    }
    return { score, review: review(quiz, t.layout, Array.isArray(answers) ? answers : []), images: l.images };
  },

  // Đã nộp bài thì chỉ trả điểm và đáp án, không tạo bài mới
  async lookup({ examId, name, cls, code }) {
    const exam = await getH('exams', String(examId));
    need(exam, 'Đề thi không còn tồn tại.', 404);
    if (exam.mode === 'practice') return {};
    const who = await identify(exam, { name, cls, code });
    const res = await allH('res:' + exam.id);
    const mine = Object.values(await allH('att:' + exam.id)).filter(a => a.sKey === who.sKey);
    let att = mine.find(a => res[a.id]) || mine.find(expired);
    if (!att) {
      need(examOpen(exam), mine.length ? 'Đề đã đóng, bài của em chưa được nộp. Em báo giáo viên.' : 'Đề đã đóng, em không có bài làm.');
      return {};
    }
    const done = res[att.id] || await finish(exam, att);
    await track(who, 'ketqua');
    return { examId: exam.id, attemptId: att.id, key: att.key, result: await resultFor(exam, att, done) };
  },

  async start({ examId, name, cls, code, device, phone }, ctx) {
    const exam = await cached('exam:' + examId, () => getH('exams', String(examId)));
    need(exam && examOpen(exam), 'Đề thi đang đóng.');
    const who = await identify(exam, { name, cls, code });
    ({ name, cls } = who);
    const practice = exam.mode === 'practice';
    const onPhone = !!phone || ctx.phone;
    need(!onPhone || !exam.monitor || exam.allowPhone !== false, 'Đề này chỉ cho thi trên máy tính.');
    // Chưa tới giờ: vào phòng chờ (em đang có bài làm dở thì làm tiếp)
    if (waiting(exam) && !Object.values(await allH('att:' + exam.id)).some(a => a.sKey === who.sKey)) {
      await setH('wait:' + exam.id, who.sKey, { name, cls, at: Date.now() });
      return { ...waitInfo(exam), ticket: seal({ id: exam.id, who, until: Date.now() + 12 * 3600000 }) };
    }
    device = ctx.device || String(device || '').slice(0, 64);
    need(device, 'Không nhận diện được máy.');
    await track(who, practice ? 'luyen' : 'kiem');
    const sKey = who.sKey, id = randomUUID(), key = randomUUID();

    if (!practice) {
      // Còn bài đang làm trên đúng máy này thì cho làm tiếp
      const res = await allH('res:' + exam.id);
      const old = Object.values(await allH('att:' + exam.id)).find(a => a.sKey === sKey && a.device === device && !res[a.id]);
      if (old && (!old.deadline || Date.now() < old.deadline)) return session(exam, old);
      if (old) await finish(exam, old);
      const s = await redis('HINCRBY', 'stu:' + exam.id, sKey, 1);
      if (s > 1) {
        await redis('HINCRBY', 'stu:' + exam.id, sKey, -1);
        throw new Fail('Em đã vào thi đề này rồi. Nếu gặp sự cố, hãy nhờ giáo viên bấm "Cho thi lại".');
      }
    }
    const att = { id, key, name, cls, code: who.code, sKey, device, phone: onPhone, layout: isCode(exam) ? codeLayout(exam) : makeLayout(exam), startedAt: Date.now(),
      deadline: exam.duration ? Date.now() + exam.duration * 60000 : 0 };
    // Cho thi lại: giữ code lần trước; bài đã "Nộp bài này" bị khoá, bài mới "Lưu" vẫn sửa được
    const carry = isCode(exam) && !practice ? await getH('carry:' + exam.id, sKey) : null;
    if (carry) {
      att.locked = (carry.locked || []).filter(i => exam.problems[i]);
      await setH('ans:' + exam.id, id, (carry.answers || []).slice(0, att.layout.length));
      if (Object.keys(carry.ps || {}).length) await setH('ps:' + exam.id, id, carry.ps);
      await redis('HDEL', 'carry:' + exam.id, sKey);
    }
    await setH('att:' + exam.id, id, att);
    return session(exam, att);
  },

  async docPage(b) {
    const { exam } = await getAttempt(b), p = exam.problems?.[b.pi];
    need(p?.docKey && Number.isInteger(b.n) && b.n >= 0 && b.n < p.pages, 'Không có trang này.', 404);
    const data = await cached('dp:' + p.docKey + ':' + b.n, () => redis('GET', 'docp:' + p.docKey + ':' + b.n), 900000); // ảnh trang đề rất nặng: nhớ 15 phút
    need(data, 'Trang đề bị mất, báo thầy/cô.', 404);
    return { data };
  },

  async resume(b) {
    const { att, exam } = await getAttempt(b);
    const res = await getH('res:' + exam.id, att.id);
    if (res) return { result: await resultFor(exam, att, res) };
    if (att.deadline && Date.now() > att.deadline) return { result: await resultFor(exam, att, await finish(exam, att)) };
    return session(exam, att);
  },

  async save(b) {
    const att = await onlyAttempt(b), examId = String(b.examId);
    if (await getH('res:' + examId, att.id)) return { submitted: true };
    need(!att.deadline || Date.now() <= att.deadline + 30000, 'Đã hết giờ.');
    need(JSON.stringify(b.answers ?? []).length < 400000, 'Bài làm quá dài.');
    if (Array.isArray(b.answers)) {
      let list = b.answers.slice(0, att.layout.length);
      if (att.locked?.length) { const was = await getH('ans:' + examId, att.id) || []; list = list.map((x, i) => att.locked.includes(i) ? was[i] ?? x : x); } // bài đã nộp lần trước không sửa được
      await setH('ans:' + examId, att.id, list);
    }
    return { serverNow: Date.now() };
  },

  async event(b) {
    const { att, exam } = await getAttempt(b), max = maxVio(exam);
    const done = await getH('res:' + exam.id, att.id);
    if (done) return { result: await resultFor(exam, att, done) };
    const violations = await redis('HINCRBY', 'vio:' + exam.id, att.id, 1);
    if (b.tab === true && exam.tabKick === true && exam.mode !== 'practice') return { violations, max, result: await resultFor(exam, att, await finish(exam, att, b.answers, 'violation', true)) }; // chuyển sang tab khác: thu bài ngay
    if (!max || violations < max) return { violations, max };
    return { violations, max, result: await resultFor(exam, att, await finish(exam, att, b.answers, 'violation', true)) };
  },

  // Thời gian học sinh rời màn hình thi (máy học sinh báo khi quay lại)
  async away(b) {
    const { att, exam } = await getAttempt(b); const ms = Math.round(Number(b.ms));
    if (!(ms >= 1000) || exam.mode === 'practice' || await getH('res:' + exam.id, att.id)) return {};
    await redis('HINCRBY', 'away:' + exam.id, att.id, Math.min(ms, 6 * 3600000)); return {};
  },

  // Đã tắt chụp ảnh màn hình để không tốn dung lượng: máy cũ gửi ảnh lên cũng không được lưu
  async snapshot() { return { want: false }; },

  // Chạy thử trực tiếp: chạy mã của em với dữ liệu em nhập (không chấm, không tính điểm)
  async run(b) {
    const { att, exam } = await getAttempt(b);
    need(isCode(exam), 'Đề này không có chạy thử.');
    if (await getH('res:' + exam.id, att.id)) need(exam.allowRedo === true && await examEnded(exam), 'Em đã nộp bài rồi.');
    else need(!att.deadline || Date.now() <= att.deadline + 30000, 'Đã hết giờ.');
    const p = exam.problems[Number(b.pi)];
    need(p, 'Không có bài này.');
    const lang = p.langs.includes(b.lang) ? b.lang : p.langs[0];
    const code = String(b.code || ''), ins = (Array.isArray(b.stdins) ? b.stdins : [b.stdin]).slice(0, 3).map(x => String(x ?? ''));
    need(code.trim(), 'Em chưa viết chương trình.');
    need(code.length <= 60000 && ins.every(x => x.length <= 20000), 'Chương trình hoặc dữ liệu nhập quá dài.');
    const last = await getH('runat:' + exam.id, att.id) || { t: 0, n: 0 };
    need(Date.now() - last.t > 2500, 'Em chạy chậm lại vài giây rồi bấm lại.', 429);
    need(last.n < 300, 'Em đã chạy thử quá nhiều lần. Hãy nộp bài hoặc báo giáo viên.', 429);
    await setH('runat:' + exam.id, att.id, { t: Date.now(), n: last.n + ins.length });
    const one = stdin => judged(cfg => runOne(cfg, { lang, code, stdin, timeLimit: p.timeLimit, memLimit: p.memLimit, io: p.fileIn && p.fileOut ? { in: p.fileIn, out: p.fileOut } : null })).then(r => ({ verdict: r.verdict, stdout: r.stdout, stderr: r.stderr, compile: r.compile, time: r.time, status: r.status }));
    const rs = await Promise.all(ins.map(one));
    return { ...rs[0], results: rs };
  },

  async submit(b) {
    const { att, exam } = await getAttempt(b);
    return { result: await resultFor(exam, att, await finish(exam, att, b.answers, '', false)) };
  },

  // Sau khi nộp: xem lại bài của mình; khi hết giờ: xem code của các bạn, nộp lại (không tính điểm chính thức)
  async afterInfo(b) {
    const { att, exam } = await getAttempt(b);
    need(isCode(exam) && await getH('res:' + exam.id, att.id), 'Em chưa nộp bài.');
    const end = (exam.shareCode === true || exam.allowRedo === true) && await examEnded(exam);
    return { share: end && exam.shareCode === true, redo: end && exam.allowRedo === true };
  },
  async mine(b) {
    const { att, exam } = await getAttempt(b), res = await getH('res:' + exam.id, att.id);
    need(isCode(exam) && res, 'Em chưa nộp bài.');
    return { name: att.name, cls: att.cls, problems: exam.problems.map((p, i) => ({ title: p.title, lang: res.answers?.[i]?.lang || '', code: res.answers?.[i]?.code || '' })) };
  },
  async codeList(b) {
    const { att, exam } = await getAttempt(b);
    need(isCode(exam) && exam.shareCode === true && await getH('res:' + exam.id, att.id) && await examEnded(exam), 'Chưa xem được code của các bạn.');
    const [all, res] = [await allH('att:' + exam.id), await allH('res:' + exam.id)];
    return { list: Object.values(all).filter(a => res[a.id] && a.id !== att.id).map(a => ({ id: a.id, name: a.name, cls: a.cls })).sort((x, y) => x.cls.localeCompare(y.cls) || x.name.localeCompare(y.name, 'vi')) };
  },
  async codeView(b) {
    const { att, exam } = await getAttempt(b);
    need(isCode(exam) && exam.shareCode === true && await getH('res:' + exam.id, att.id) && await examEnded(exam), 'Chưa xem được code của các bạn.');
    const t = await getH('att:' + exam.id, String(b.target)), r = t && await getH('res:' + exam.id, t.id);
    need(r, 'Bạn này chưa nộp bài.');
    return { name: t.name, cls: t.cls, problems: exam.problems.map((p, i) => ({ title: p.title, lang: r.answers?.[i]?.lang || '', code: r.answers?.[i]?.code || '' })) };
  },
  async redoStart(b) {
    const { att, exam } = await getAttempt(b);
    need(isCode(exam) && exam.allowRedo === true && await getH('res:' + exam.id, att.id) && await examEnded(exam), 'Chưa nộp lại được.');
    const list = await getH('redo:' + exam.id, att.id) || [], last = list[list.length - 1] || await getH('res:' + exam.id, att.id);
    return { problems: publicProblems(exam), answers: last.answers || [], count: list.length };
  },
  // Nộp lại: chấm ngay và cho học sinh xem kết quả, nhưng không đổi điểm chính thức
  async redoSubmit(b) {
    const { att, exam } = await getAttempt(b);
    need(isCode(exam), 'Đề này không có nộp lại.');
    // Đề ôn tập: nộp bao nhiêu lần cũng được, chấm ngay và cho xem kết quả
    if (exam.mode !== 'practice') need(exam.allowRedo === true && await getH('res:' + exam.id, att.id) && await examEnded(exam), 'Chưa nộp lại được.');
    const list = await getH('redo:' + exam.id, att.id) || [];
    need(!list.length || Date.now() - list[list.length - 1].at > (exam.mode === 'practice' ? 4000 : 8000), 'Em chờ vài giây rồi nộp lại.', 429);
    const clean = cleanCode(exam, b.answers), g = await gradeCode(exam, clean);
    list.push({ at: Date.now(), score: g.score, raw: g.raw, max: g.max, answers: clean });
    await setH('redo:' + exam.id, att.id, list.slice(-20));
    return { score: g.score, max: exam.scoring === 'sum' ? g.max : 10, official: false, detail: publicDetail(g.detail, exam.showTests === true ? await failTests(exam, g.detail) : null) };
  },

  // Bảng "Kết quả làm bài": danh sách học sinh, số bài, điểm, số test đúng/sai, giờ chấm (khi giáo viên công bố)
  // Chi tiết một bài nộp (mã nguồn): của mình, hoặc của bạn khi giáo viên cho xem code sau giờ thi
  async subDetail(b) {
    const { att, exam } = await getAttempt(b), mine = await getH('res:' + exam.id, att.id);
    need(isCode(exam) && mine && exam.publish === true, 'Chưa xem được.');
    const own = !b.target || b.target === att.id;
    if (!own) need(exam.shareCode === true && await examEnded(exam), 'Giáo viên chưa cho xem code của các bạn.');
    const t = own ? att : await getH('att:' + exam.id, String(b.target)), r = own ? mine : t && await getH('res:' + exam.id, t.id), i = Number(b.pi);
    need(r && !r.pending && r.detail?.[i], 'Bài này chưa được chấm.');
    const row = subRows(exam, t, r).find(x => x.pi === i); need(row, 'Bài này bỏ trống.');
    const showT = own && exam.showTests === true;
    return { ...row, code: r.answers[i].code, tests: r.detail[i].tests.map(x => ({ v: x.v, t: x.t })), compile: showT ? r.detail[i].compile : '', fails: showT ? (await failTests(exam, r.detail))[i] : undefined };
  },
  async board(b) {
    const { att, exam } = await getAttempt(b), mine = await getH('res:' + exam.id, att.id);
    need(isCode(exam) && mine, 'Em chưa nộp bài.');
    if (exam.publish !== true) return { published: false };
    const [atts, ress, pss] = await Promise.all([allH('att:' + exam.id), allH('res:' + exam.id), allH('ps:' + exam.id)]);
    const bd = codeBoard(exam, atts, ress, pss), showTests = exam.showTests === true, share = exam.shareCode === true && await examEnded(exam);
    return { published: true, subs: bd.subs.map(({ code, ...x }) => x), share, showTests, max: bd.max, rows: bd.rows, mineId: att.id,
      mine: mine.pending || !mine.detail ? null : { score: mine.score, detail: publicDetail(mine.detail, showTests ? await failTests(exam, mine.detail) : null) } };
  },

  // "Lưu bài": đánh dấu đã làm xong một bài, vẫn sửa được; chỉ khi kết thúc bài thi các bài mới được nộp và chấm
  async submitProblem(b) {
    const { att, exam } = await getAttempt(b), pi = Number(b.pi);
    need(isCode(exam) && exam.problems[pi], 'Không có bài này.');
    need(!att.locked?.includes(pi), 'Bài này em đã nộp ở lần thi trước, không làm lại được.');
    need(!(await getH('res:' + exam.id, att.id)), 'Em đã nộp bài rồi.');
    need(!att.deadline || Date.now() <= att.deadline + 30000, 'Đã hết giờ.');
    const ps = await getH('ps:' + exam.id, att.id) || {};
    const a = cleanCode(exam, { [pi]: { lang: b.lang, code: String(b.code || '') } })[pi];
    need(a?.code.trim(), 'Em chưa viết chương trình cho bài này.');
    const o = ps[pi]; ps[pi] = { ...(o && o.code === a.code && o.lang === a.lang ? { g: o.g, v: o.v, gat: o.gat } : {}), ...a, at: Date.now() };
    await setH('ps:' + exam.id, att.id, ps);
    return { submitted: Object.keys(ps).map(Number) };
  },

  // "Nộp bài này": chấm ngay một bài với toàn bộ test, lưu kết quả tạm; lúc kết thúc bài thi nếu code không đổi thì dùng lại
  async gradeOne(b) {
    const { att, exam } = await getAttempt(b), pi = Number(b.pi);
    need(isCode(exam) && exam.problems[pi], 'Không có bài này.');
    need(!att.locked?.includes(pi), 'Bài này em đã nộp ở lần thi trước, không làm lại được.');
    need(!(await getH('res:' + exam.id, att.id)), 'Em đã nộp bài rồi.');
    need(!att.deadline || Date.now() <= att.deadline + 30000, 'Đã hết giờ.');
    const a = cleanCode(exam, { [pi]: { lang: b.lang, code: String(b.code || '') } })[pi];
    need(a?.code.trim(), 'Em chưa viết chương trình cho bài này.');
    const ps = await getH('ps:' + exam.id, att.id) || {}, old = ps[pi];
    need(!old?.gat || Date.now() - old.gat > 5000, 'Em chờ vài giây rồi bấm lại.', 429);
    ps[pi] = { ...(old && old.code === a.code && old.lang === a.lang ? old : {}), ...a, at: Date.now(), gat: Date.now() };
    await setH('ps:' + exam.id, att.id, ps);
    const p = exam.problems[pi];
    const g = await judged(async cfg => gradeProblem(cfg, { ...p, tests: await testsFor(exam, p) }, a.lang, a.code));
    const cur = await getH('ps:' + exam.id, att.id) || {};
    cur[pi] = { ...(cur[pi] || {}), ...a, at: Date.now(), gat: Date.now(), g, v: pver(p) };
    await setH('ps:' + exam.id, att.id, cur); cache.delete('lb:' + exam.id);
    const pts = p.points || 1, got = g.weight ? +(pts * g.earned / g.weight).toFixed(2) : 0, d = [{ title: p.title, ...g }];
    return { submitted: Object.keys(cur).map(Number), score: got, max: pts, detail: publicDetail(d, exam.showTests === true ? await failTests({ problems: [p] }, d) : null)[0] };
  },
  // Bảng xếp hạng ngay trong lúc thi: tính từ các bài đã "Nộp bài này" (hoặc kết quả cuối nếu đã nộp)
  async liveBoard(b) {
    const { att, exam } = await getAttempt(b);
    need(isCode(exam), 'Đề này không có bảng xếp hạng.');
    if (exam.publish !== true) return { published: false };
    const bd = await cached('lb:' + exam.id, async () => { const [atts, ress, pss] = await Promise.all([allH('att:' + exam.id), allH('res:' + exam.id), allH('ps:' + exam.id)]); const r = codeBoard(exam, atts, ress, pss); return { rows: r.rows, subs: r.subs.map(({ code, ...x }) => x), max: r.max }; });
    return { published: true, rows: bd.rows, subs: bd.subs, max: bd.max, mineId: att.id };
  },

  // Chấm ngầm: máy học sinh tự gọi sau khi nộp, kết quả không trả về cho học sinh
  async gradeBg(b) {
    const { att, exam } = await getAttempt(b);
    if (!isCode(exam)) return {};
    const res = await getH('res:' + exam.id, att.id);
    if (res?.pending) await regradeCode(exam, att, res);
    return { pending: false };
  },

  async login({ password: p, user }, ctx) {
    need(password().length >= 8, 'Chưa đặt biến ADMIN_PASSWORD (ít nhất 8 ký tự) trên Vercel.');
    const k = 'fail:' + ctx.ip;
    need(Number(await redis('GET', k) || 0) < 8, 'Sai quá nhiều lần. Thử lại sau 10 phút.', 429);
    const u = userKey(user); let ok = false, role = 'a', t = null;
    if (!u || u === 'admin') { const stored = await redis('GET', 'adminpw'); ok = stored ? checkPw(p, stored) : same(sign(String(p)), sign(password())); }
    else { t = await getH('teachers', u); ok = !!t && t.active !== false && checkPw(p, t.pw); role = Buffer.from(u).toString('hex'); }
    if (!ok) { await redis('INCR', k); await redis('EXPIRE', k, 600); throw new Fail('Sai tên đăng nhập hoặc mật khẩu.', 401); }
    const exp = String(Date.now() + 12 * 3600000);
    return { token: exp + '.' + role + '.' + sign(exp + '.' + role), admin: !t, name: t ? t.name || u : 'Quản trị', classes: t?.classes || [] };
  }
};

async function session(exam, att) {
  const ps = isCode(exam) ? await getH('ps:' + exam.id, att.id) || {} : {};
  return getH('ans:' + exam.id, att.id).then(answers => ({
    attemptId: att.id, key: att.key, examId: exam.id, title: exam.title, mode: exam.mode, maxViolations: maxVio(exam), tabKick: exam.tabKick === true && exam.mode !== 'practice', monitor: exam.monitor, allowPhone: exam.allowPhone !== false,
    name: att.name, cls: att.cls, deadline: att.deadline, serverNow: Date.now(), answers: answers || [], submitted: Object.keys(ps).map(Number), locked: att.locked || [],
    ...(isCode(exam) ? { kind: 'code', problems: publicProblems(exam), questions: [], images: {} } : { images: exam.images, questions: publicQuestions(exam, att.layout) }) }));
}

// Chấm lại một bài đã nộp (bài chờ chấm hoặc giáo viên đổi bộ test)
// Chấm từng bài một và lưu tiến độ (res.pre) sau mỗi bài; mỗi lượt gọi chỉ chạy tối đa ~45 giây để không bị Vercel ngắt (504),
// lượt sau chấm tiếp các bài còn lại.
async function regradeCode(exam, att, res, rev, budget = 45000) {
  const t0 = Date.now(), answers = res.answers || cleanCode(exam, []);
  const keep = !rev || res.prerev === rev, pre = { ...(keep ? res.pre || {} : {}) };
  const todo = exam.problems.map((_, i) => i).filter(i => !pre[i]);
  const rs = await Promise.all(todo.map(i => withTimeout(judged(async cfg => gradeProblem(cfg, { ...exam.problems[i], tests: await testsFor(exam, exam.problems[i]) }, answers[i]?.lang, answers[i]?.code)), Math.max(5000, budget - (Date.now() - t0)))
    .then(g => ({ i, g }), e => ({ i, e }))));
  let err;
  for (const r of rs) if (r.g) pre[r.i] = r.g; else err ||= r.e;
  if (err) { // còn bài chưa chấm được: lưu phần đã chấm xong, ghi lý do và để hệ thống chấm tiếp
    const bad = { ...res, pre, ...(rev && { prerev: rev }), gradeErr: String(err.message || err).slice(0, 160), tries: (res.tries || 0) + 1 };
    await setH('res:' + exam.id, att.id, bad); return { ...bad, failed: true, progress: todo.length - rs.filter(r => !r.g).length };
  }
  const g = await gradeCode(exam, answers, pre);
  const out = { ...res, ...g, pending: false, ...(rev && { rev }) };
  delete out.pending; delete out.gradeErr; delete out.tries; delete out.prerev;
  await setH('res:' + exam.id, att.id, out);
  return out;
}

const clearExam = id => redis('DEL', 'runat:' + id, 'wait:' + id, 'att:' + id, 'res:' + id, 'ps:' + id, 'redo:' + id, 'ans:' + id, 'vio:' + id, 'away:' + id, 'rt:' + id, 'carry:' + id, 'stu:' + id);

// Tên tệp vào/ra của đề (ví dụ COIN.INP, COIN.OUT): giáo viên điền, hoặc tự nhận từ đề bài
function fileNames(p) {
  const ok = n => /^[\w.-]{1,40}$/.test(n || '') ? n : '';
  let fi = ok(String(p.fileIn || '').trim()), fo = ok(String(p.fileOut || '').trim());
  if (!fi && !fo && !p.noFiles) {
    const t = String(p.statement || '');
    fi = (/\b([\w-]+\.(?:INP|IN|INPUT))\b/i.exec(t) || [])[1] || '';
    fo = (/\b([\w-]+\.(?:OUT|OUTPUT|ANS))\b/i.exec(t) || [])[1] || '';
  }
  return fi && fo ? { fileIn: fi, fileOut: fo } : { fileIn: '', fileOut: '' };
}

async function saveCodeExam(e) {
  need(String(e.title || '').trim(), 'Đề chưa có tên.');
  need(Array.isArray(e.problems) && e.problems.length && e.problems.length <= 10, 'Đề cần từ 1 đến 10 bài lập trình.');
  const old = e.id ? await getH('exams', e.id) : null;
  const num = (v, d, lo, hi) => { const n = Number(v); return v !== '' && v != null && n >= lo ? Math.min(n, hi) : d; };
  const keys = [];
  const problems = await Promise.all(e.problems.map(async (p, i) => {
    const pages = /^[\w-]{8,30}$/.test(p.docKey || '') ? Math.min(12, Math.max(0, Math.floor(Number(p.pages) || 0))) : 0;
    const html = !pages && typeof p.html === 'string' ? p.html.slice(0, 460000) : '';
    need(String(p.title || '').trim() && (String(p.statement || '').trim() || pages || html), 'Bài ' + (i + 1) + ' thiếu tên hoặc đề bài.');
    const id = /^[\w-]{3,20}$/.test(p.id || '') ? p.id : randomUUID().slice(0, 8);
    // Bộ test đã được tải lên trước bằng putTests (khoá tk); nếu gửi kèm trực tiếp thì lưu luôn tại đây
    let tk = /^[\w-]{8,30}$/.test(p.tk || '') ? p.tk : '', tmeta = [];
    if (!tk) {
      const list = cleanTests(p.tests, num); need(list.length, 'Bài ' + (i + 1) + ' chưa có bộ test.');
      const raw = packT(list); need(raw.length < 950000, 'Bài ' + (i + 1) + ' có bộ test quá lớn. Hãy bớt dữ liệu hoặc số test.');
      tk = randomUUID().replace(/-/g, '').slice(0, 16); await redis('SET', 'tst:' + tk, raw); tmeta = metaOf(list);
    } else {
      const same = old?.problems?.find(q => q.tk === tk && q.tmeta);
      if (same) tmeta = same.tmeta; else if (Array.isArray(p.tmeta) && p.tmeta.length && p.tmeta.length <= 100) tmeta = p.tmeta.map(m => [Number(m[0]) || 0, Number(m[1]) || 0, Number(m[2]) || 1]);
      else { need(await redis('GET', 'tst:' + tk), 'Bài ' + (i + 1) + ': bộ test chưa được tải lên, hãy thử lưu lại.'); tmeta = metaOf(await readT(tk)); }
    }
    keys.push(tk);
    const langs = ['python', 'cpp'].filter(l => (p.langs || []).includes(l));
    return { id, tk, tmeta, title: String(p.title).trim().slice(0, 150), statement: String(p.statement || '').slice(0, 20000), ...(pages ? { docKey: p.docKey, pages } : {}), ...(html ? { html } : {}), langs: langs.length ? langs : ['python', 'cpp'],
      ...fileNames(p),
      timeLimit: num(p.timeLimit, 2, .1, 10), memLimit: num(p.memLimit, 256, 16, 512), points: num(p.points, 10, 0, 1000) || 10, cmp: p.cmp === 'tokens' ? 'tokens' : 'lines' };
  }));
  const count = v => v === '' || v == null || !(Number(v) >= 0) ? null : Math.floor(Number(v));
  const out = { id: old?.id || randomUUID().slice(0, 8), createdAt: old?.createdAt || Date.now(), kind: 'code',
    title: String(e.title).trim(), subject: String(e.subject || ''), ...groupOf(e), mode: e.mode === 'practice' ? 'practice' : 'exam',
    duration: e.mode === 'practice' ? 0 : num(e.duration, 45, 0, 600), classes: (e.classes || []).map(String), open: !!e.open, lobby: e.mode !== 'practice' && e.lobby !== false,
    scoring: 'sum', publish: e.publish === true, showTests: e.showTests === true, shareCode: e.shareCode === true, allowRedo: e.allowRedo === true, monitor: e.mode !== 'practice' && !!e.monitor, allowPhone: false, showAnswers: 'never', opensAt: num(e.opensAt, 0, 0, 1e15), closesAt: num(e.closesAt, 0, 0, 1e15),
    maxViolations: count(e.maxViolations) ?? 2, tabKick: e.tabKick === true, comps: compsOf(e.comps ?? e.comp), problems, questions: [], images: {}, points: { mc: 0, tf: 0, sa: 0 }, pick: {} };
  out.hold = lobbyOn(out) && (out.open && !old?.open ? true : !!old?.hold);
  if (out.open && !old?.open && out.opensAt && out.opensAt < Date.now() - 12 * 3600000) out.opensAt = 0;
  await setH('exams', out.id, out);
  // Xoá trang ảnh của đề cũ nếu đã thay bằng tệp khác
  const keep = new Set(problems.map(p => p.docKey).filter(Boolean)), drop = [];
  for (const op of old?.problems || []) if (op.docKey && !keep.has(op.docKey)) for (let n = 0; n < (op.pages || 0); n++) drop.push('docp:' + op.docKey + ':' + n);
  // Xoá bộ test cũ không còn dùng
  for (const op of old?.problems || []) if (op.tk && !keys.includes(op.tk)) drop.push(...await tstKeys(op.tk));
  if (old && old.problems.some(p => !p.tk)) drop.push('code:' + out.id);
  if (drop.length) await redis('DEL', ...drop);
  return { id: out.id };
}

// ---- Năng lực số: 6 miền theo Thông tư 02/2025/TT-BGDĐT, hai đợt đánh giá (đầu kỳ, cuối kỳ) ----
// Điểm tự tính từ dữ liệu trên web (bài ôn, đề gắn miền, đề lập trình, tuân thủ quy định thi); giáo viên có thể chấm bổ sung theo phiếu quan sát
async function competencyData(who) {
  let [classes, exams, lessons, manual, set] = await Promise.all([allH('classes'), allH('exams'), allH('lessons'), allH('comp'), getH('settings', 'compsplit')]);
  if (!who.admin) classes = Object.fromEntries(Object.entries(classes).filter(([c]) => who.classes.includes(c)));
  const split = Number(set) || 0, periodOf = at => split && at >= split ? 1 : 0;
  const blank = () => ({ pool: {}, mc: [], exams: 0, passed: 0, total: 0, best: {}, tries: 0, violations: 0, mon: 0, verdicts: { WA: 0, TLE: 0, RE: 0, CE: 0 } });
  const data = new Map();
  for (const [cls, list] of Object.entries(classes)) for (const s of list) data.set(norm(cls) + '|' + s.code, { cls, code: s.code, name: s.name, p: [blank(), blank()] });
  await Promise.all(Object.values(exams).map(async e => {
    const [att, res, vio] = await Promise.all([allH('att:' + e.id), allH('res:' + e.id), allH('vio:' + e.id)]);
    const tags = compList(e);
    for (const a of Object.values(att)) {
      const st = data.get(a.sKey); if (!st) continue;
      const r = res[a.id], x = st.p[periodOf(a.startedAt)];
      x.violations += Number(vio[a.id]) || 0; if (e.monitor) x.mon++;
      if (!r || r.pending) continue;
      // Đề trắc nghiệm: chỉ tính khi giáo viên gắn đề vào một miền năng lực
      if (!isCode(e)) { if (Number.isFinite(r.score)) for (const t of tags) x.mc.push([t, r.score]); continue; }
      if (!r.detail) continue;
      x.exams++;
      const pls = (tags.length ? tags : [4]).map(d0 => x.pool[d0] ||= { passed: 0, total: 0 });
      for (const d of r.detail) {
        x.passed += d.passed || 0; x.total += d.total || 0; for (const pl of pls) { pl.passed += d.passed || 0; pl.total += d.total || 0; }
        if (d.compile) x.verdicts.CE++;
        else for (const t of d.tests || []) if (t.v in x.verdicts) x.verdicts[t.v]++;
      }
    }
  }));
  await Promise.all(Object.keys(lessons).map(async id => {
    for (const [k, list] of Object.entries(await allH('try:' + id))) {
      const st = data.get(k); if (!st) continue;
      for (const t of list) { const x = st.p[periodOf(t.at)]; x.tries++; x.best[id] = Math.max(x.best[id] ?? 0, t.score); }
    }
  }));
  // Mỗi miền = trung bình các nguồn: bài ôn gắn miền (mặc định miền 1, bài "Học AI" là miền 6), đề trắc nghiệm gắn miền,
  // đề lập trình (mặc định miền 5, đạt/tổng test), và với miền An toàn là mức tuân thủ quy định khi thi (mỗi lần rời màn hình trừ 2 điểm)
  const students = [...data].map(([k, st]) => ({ cls: st.cls, code: st.code, name: st.name, periods: st.p.map((x, i) => {
    const dom = [[], [], [], [], [], []];
    for (const [id, sc] of Object.entries(x.best)) { const l = lessons[id], ds = compList(l); for (const d of ds.length ? ds : [l?.topic === 'ai' ? 5 : 0]) dom[d].push(sc); }
    for (const [d, pl] of Object.entries(x.pool)) if (pl.total) dom[d].push(pl.passed / pl.total * 10);
    for (const [d, sc] of x.mc) dom[d].push(sc);
    if (x.mon) dom[3].push(Math.max(0, 10 - 2 * x.violations / x.mon));
    const auto = dom.map(v => v.length ? +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : null);
    const m = manual[k + '|' + i] || {};
    return { auto, src: dom.map(v => v.length), manual: m.scores || [null, null, null, null, null, null], note: m.note || '',
      evidence: { exams: x.exams, passed: x.passed, total: x.total, lessons: Object.keys(x.best).length, tries: x.tries, violations: x.violations, ...x.verdicts } };
  }) }));
  students.sort((a, b) => a.cls.localeCompare(b.cls, 'vi', { numeric: true }) || a.name.split(' ').pop().localeCompare(b.name.split(' ').pop(), 'vi') || a.name.localeCompare(b.name, 'vi'));
  return { split, students };
}

const admin = {
  async competency(_, ctx) { return competencyData(ctx.who); },
  async saveCompetency({ cls, code, period, scores, note }, ctx) {
    cls = String(cls || ''); code = String(code || '');
    need(ctx.who.admin || ctx.who.classes.includes(cls), 'Lớp này không được phân công cho thầy/cô.', 403);
    need((await getH('classes', cls))?.some(s => s.code === code), 'Không tìm thấy học sinh.');
    need((period === 0 || period === 1) && Array.isArray(scores) && scores.length === 6, 'Dữ liệu chưa hợp lệ.');
    const list = scores.map(v => {
      if (v === null || v === '') return null;
      const n = Number(v); need(n >= 0 && n <= 10, 'Điểm phải từ 0 đến 10.'); return n;
    });
    await setH('comp', norm(cls) + '|' + code + '|' + period, { scores: list, note: String(note || '').slice(0, 1000), by: ctx.who.user, at: Date.now() });
    return {};
  },
  // Nhập điểm nhiều học sinh một lần (phiếu quan sát cả lớp)
  async saveCompBulk({ cls, period, rows }, ctx) {
    cls = String(cls || '');
    need(ctx.who.admin || ctx.who.classes.includes(cls), 'Lớp này không được phân công cho thầy/cô.', 403);
    need((period === 0 || period === 1) && Array.isArray(rows) && rows.length <= 300, 'Dữ liệu chưa hợp lệ.');
    const codes = new Set(((await getH('classes', cls)) || []).map(s => s.code)), old = await allH('comp');
    let saved = 0;
    for (const r of rows) {
      if (!codes.has(String(r?.code)) || !Array.isArray(r.scores) || r.scores.length !== 6) continue;
      const scores = r.scores.map(v => { if (v === null || v === '') return null; const n = Number(v); need(n >= 0 && n <= 10, 'Điểm phải từ 0 đến 10.'); return n; });
      const key = norm(cls) + '|' + r.code + '|' + period, prev = old[key];
      if (JSON.stringify(prev?.scores || [null, null, null, null, null, null]) === JSON.stringify(scores)) continue;
      await setH('comp', key, { scores, note: prev?.note || '', by: ctx.who.user, at: Date.now() }); saved++;
    }
    return { saved };
  },
  // Mốc chia đợt: dữ liệu từ ngày này trở đi tính cho cuối kỳ (chỉ quản trị đặt)
  async saveCompSplit({ split }) { await setH('settings', 'compsplit', Number(split) > 0 ? Number(split) : 0); return {}; },
  // Thống kê học tập: thời gian đọc, thời gian làm bài, các lần làm của từng học sinh
  async lessonStats() {
    const lessons = Object.values(await allH('lessons')).sort((a, b) => b.createdAt - a.createdAt);
    const [seen, classes, ...rest] = await Promise.all([allH('seen'), allH('classes'), ...lessons.flatMap(l => [allH('read:' + l.id), allH('try:' + l.id)])]);
    return { seen, lessons: lessons.map(l => ({ id: l.id, title: l.title, program: l.program, grade: l.grade, count: l.count, readMinutes: l.readMinutes })),
      data: Object.fromEntries(lessons.map((l, i) => [l.id, { read: rest[2 * i], tries: rest[2 * i + 1] }])) };
  },
  // Đo tốc độ: vùng đặt máy chủ và thời gian máy chủ gọi cơ sở dữ liệu
  async speed() {
    const t = Date.now(); await redis('GET', 'ping');
    return { region: process.env.VERCEL_REGION || 'máy cục bộ', redisMs: Date.now() - t };
  },
  async visits() { return { counts: await allH('visits'), seen: await allH('seen') }; },
  async clearVisits() { await redis('DEL', 'visits', 'seen'); return {}; },
  async lessons() { return { lessons: Object.values(await allH('lessons')).sort((a, b) => b.createdAt - a.createdAt) }; },
  async getLesson({ id }) {
    const meta = await getH('lessons', String(id)); need(meta, 'Không có tài liệu.');
    return { lesson: await fullLesson(meta) };
  },
  async saveLesson({ lesson: raw }) {
    need(raw && String(raw.title || '').trim(), 'Tài liệu chưa có tên.');
    const l = splitLesson(raw);
    const quiz = Array.isArray(l.quiz) ? l.quiz : [];
    quiz.forEach((q, i) => need(validQuestion(q), 'Câu luyện tập ' + (i + 1) + ' chưa hợp lệ.'));
    const p = (v, d) => Number(v) > 0 ? Number(v) : d;
    // Mỗi câu có mã riêng để chấm lại bài đã làm khi giáo viên sửa; tải lại cả tệp thì câu cùng vị trí, cùng dạng giữ mã cũ
    const old = l.id ? await getH('lessons', String(l.id)) : null;
    const oldBody = old ? JSON.parse(await redis('GET', 'lesson:' + old.id) || '{}') : {};
    const used = new Set();
    quiz.forEach((q, i) => {
      let id = String(q.id || '').slice(0, 12);
      if (!id && oldBody.quiz?.[i]?.type === q.type) id = oldBody.quiz[i].id || '';
      if (!id || used.has(id)) id = randomUUID().slice(0, 8);
      used.add(id); q.id = id;
    });
    // Bài giảng PowerPoint: mỗi slide gồm tiêu đề và nội dung chữ (hình nằm trong images)
    const embed = /^(https:\/\/[^\s"'<>]{4,900}|slides:[\w-]{1,80})$/.test(String(l.embed || '').trim()) ? String(l.embed).trim() : '';
    const slides = (Array.isArray(l.slides) ? l.slides : []).slice(0, 120).map(s => ({ title: String(s?.title || '').slice(0, 200), body: String(s?.body || '').slice(0, 6000) }));
    const body = JSON.stringify({ embed, embedRaw: String(l.embedRaw || '').slice(0, 1200), slides, text: String(l.text || ''), html: String(l.html || ''), images: l.images || {},
      videos: (l.videos || []).map(v => String(v).trim()).filter(v => /^https:\/\//.test(v)).slice(0, 30),
      quiz, shuffle: l.shuffle !== false, points: { mc: p(l.points?.mc, .25), tf: p(l.points?.tf, 1), sa: p(l.points?.sa, .25) } });
    need(body.length <= 900000, 'Tài liệu quá nặng. Hãy bớt ảnh hoặc tách thành nhiều bài.');
    const meta = { id: old?.id || randomUUID().slice(0, 8), createdAt: old?.createdAt || Date.now(), title: String(l.title).trim().slice(0, 150),
      subject: String(l.subject || '').slice(0, 50), ...groupOf(l), classes: (l.classes || []).map(String), published: !!l.published,
      topic: l.topic === 'ai' ? 'ai' : '', comps: compsOf(l.comps ?? l.comp), slideCount: slides.length, deck: !!embed, count: quiz.length, readMinutes: Math.min(Math.max(Number(l.readMinutes) || 0, 0), 180), updatedAt: Date.now() };
    await redis('SET', 'lesson:' + meta.id, body);
    await setH('lessons', meta.id, meta);
    // Sửa câu hỏi hoặc đáp án: chấm lại luôn các bài học sinh đã làm
    let regraded = null;
    const pts = JSON.parse(body).points;
    if (old && (JSON.stringify(oldBody.quiz || []) !== JSON.stringify(quiz) || JSON.stringify(oldBody.points) !== JSON.stringify(pts))) regraded = await regrade(meta.id, quiz, pts);
    return { id: meta.id, regraded };
  },
  async deleteLesson({ id }) { await redis('HDEL', 'lessons', String(id)); await redis('DEL', 'lesson:' + id, 'read:' + id, 'try:' + id); return {}; },
  async overview(_, ctx) {
    const exams = Object.values(await hall('exams')).filter(e => canExam(ctx.who, e)).sort((a, b) => b.createdAt - a.createdAt);
    let [classes, subj, lessons] = await Promise.all([hall('classes'), hall('csubj'), hall('lessons')]);
    if (!ctx.who.admin) { const mine = o => Object.fromEntries(Object.entries(o).filter(([c]) => ctx.who.classes.includes(c))); classes = mine(classes); subj = mine(subj); lessons = {}; }
    const catalog = [...new Set([...exams.map(e => e.subject), ...Object.values(lessons).map(l => l.subject), ...Object.values(subj).flat()].map(x => String(x || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi'));
    return { admin: ctx.who.admin, name: ctx.who.name, classes, csubj: subj, catalog, exams: exams.map(({ questions, images, problems, ...e }) => ({ ...e, count: e.kind === 'code' ? problems.length : questions.length, waiting: e.open && waiting(e) })) };
  },
  async getExam({ id }) {
    const exam = await getH('exams', id);
    // Chỉ gửi tóm tắt bộ test (số dòng, trọng số); nội dung từng bài tải riêng bằng getTests khi cần sửa
    if (exam && isCode(exam)) exam.problems = await Promise.all(exam.problems.map(async p => { const { tmeta, ...q } = p; return { ...q, tmeta: tmeta || metaOf(await testsFor(exam, p)) }; }));
    return { exam };
  },
  async getTests({ id, pid }) {
    const exam = await getH('exams', id); const p = exam?.problems?.find(q => q.id === pid); need(p, 'Không tìm thấy bài.');
    return { tests: await testsFor(exam, p) };
  },
  async getJudge() { const c = await judgeCfg(); return { url: c.urls.join('\n'), hasKey: !!c.key }; },
  async saveJudge({ url, key }) {
    const list = String(url || '').split(/[\s,;]+/).filter(Boolean); need(list.length && list.length <= 4 && list.every(u => /^https?:\/\/[^\s]{4,200}$/.test(u)), 'Địa chỉ máy chấm chưa đúng (bắt đầu bằng https://; tối đa 4 địa chỉ, mỗi dòng một địa chỉ).');
    const old = await getH('settings', 'judge') || {};
    await setH('settings', 'judge', { url: list.map(u => u.replace(/\/+$/, '')).join('\n'), key: key === undefined ? old.key || '' : String(key).trim().slice(0, 200) });
    return {};
  },
  async testJudge() {
    const t0 = Date.now();
    const [py, cpp] = await Promise.all([judged(cfg => runOne(cfg, { lang: 'python', code: 'print(1+1)' })), judged(cfg => runOne(cfg, { lang: 'cpp', code: '#include <cstdio>\nint main(){puts("2");}' }))]); // chạy song song cho nhanh
    return { python: py.stdout.trim() === '2', cpp: cpp.stdout.trim() === '2', ms: Date.now() - t0, note: [py.compile || py.stderr, cpp.compile || cpp.stderr].filter(Boolean).join(' | ').slice(0, 300) };
  },
  // Chấm các bài chờ chấm (hoặc chấm lại tất cả khi đổi bộ test); mỗi lần chấm vài bài, trình duyệt gọi lặp lại
  async gradeCode({ id, all, rev }) {
    const exam = await getH('exams', id); need(exam && isCode(exam), 'Không có đề lập trình.');
    const [att, res] = [await allH('att:' + id), await allH('res:' + id)];
    for (const a of Object.values(att)) if (!res[a.id] && expired(a)) res[a.id] = await finish(exam, a);
    const todo = Object.values(att).filter(a => res[a.id] && (res[a.id].pending || (all && res[a.id].rev !== rev))).sort((a, b) => (res[a.id].tries || 0) - (res[b.id].tries || 0));
    const batch = todo.slice(0, 1); // mỗi lượt một bài nộp (chấm các bài của em đó song song) để không quá 60 giây
    const outs = await Promise.all(batch.map(a => regradeCode(exam, a, res[a.id], rev)));
    const bad = outs.filter(o => o.failed);
    return { left: todo.length - batch.length + bad.length, done: batch.length - bad.length, failed: bad.length, progress: bad.reduce((x, o) => x + (o.progress || 0), 0), err: bad[0]?.gradeErr || '' };
  },

  async saveClass({ cls, students }) {
    cls = String(cls || '').trim().slice(0, 20);
    need(cls && Array.isArray(students) && students.length, 'Thiếu tên lớp hoặc danh sách.');
    const seen = new Set();
    const list = students.map((s, i) => ({ code: String(s.code || i + 1).trim(), name: String(s.name || '').trim().replace(/\s+/g, ' ') })).filter(s => s.name);
    for (const s of list) { need(!seen.has(norm(s.code)), 'Trùng mã học sinh: ' + s.code); seen.add(norm(s.code)); }
    await setH('classes', cls, list);
    return { count: list.length };
  },
  // Tải bộ test của MỘT bài lên trước khi lưu đề (mỗi bài một yêu cầu nhỏ, tránh quá giới hạn dung lượng)
  async putTests({ key, tests, gz }) {
    need(/^[\w-]{8,30}$/.test(key || ''), 'Khoá bộ test không hợp lệ.');
    if (typeof gz === 'string') { try { tests = JSON.parse(gunzipSync(Buffer.from(gz, 'base64'), { maxOutputLength: 60e6 }).toString()); } catch { throw new Fail('Dữ liệu test nén bị lỗi.'); } }
    const list = cleanTests(tests, (v, d, lo, hi) => { const n = Number(v); return v !== '' && v != null && n >= lo ? Math.min(n, hi) : d; });
    need(list.length, 'Bộ test trống.');
    const raw = packT(list); need(raw.length < 950000, 'Bộ test của bài này quá lớn. Hãy bớt dữ liệu hoặc số test.');
    await redis('SET', 'tst:' + key, raw);
    return { n: list.length, tmeta: metaOf(list) };
  },
  // Bộ test lớn: tải lên từng mảnh nhỏ (song song), rồi xác nhận một lần
  async putTestPart({ key, i, data }) {
    need(/^[\w-]{8,30}$/.test(key || '') && Number.isInteger(i) && i >= 0 && i < 60 && typeof data === 'string' && data.length <= 2100000 && /^[A-Za-z0-9+/=]*$/.test(data), 'Mảnh dữ liệu không hợp lệ.');
    await redis('SET', 'tst:' + key + ':' + i, data); return {};
  },
  async commitTests({ key, n, tmeta }) {
    need(/^[\w-]{8,30}$/.test(key || '') && Number.isInteger(n) && n >= 1 && n <= 60, 'Yêu cầu không hợp lệ.');
    need(Array.isArray(tmeta) && tmeta.length >= 1 && tmeta.length <= 100, 'Mỗi bài cần từ 1 đến 100 test.');
    const ends = await redis('MGET', 'tst:' + key + ':0', 'tst:' + key + ':' + (n - 1)); need(ends.every(Boolean), 'Thiếu mảnh dữ liệu, hãy thử lại.');
    await redis('SET', 'tst:' + key, 'gzn:' + n);
    return { n: tmeta.length, tmeta: tmeta.map(m => [Number(m[0]) || 0, Number(m[1]) || 0, Number(m[2]) > 0 ? Number(m[2]) : 1]) };
  },
  async uploadPage({ key, n, data }) {
    need(/^[\w-]{8,30}$/.test(key || '') && Number.isInteger(n) && n >= 0 && n < 12, 'Trang không hợp lệ.');
    need(/^data:image\/jpeg;base64,[\w+/=]+$/.test(data || '') && data.length < 900000, 'Ảnh trang quá lớn hoặc sai định dạng.');
    await redis('SET', 'docp:' + key + ':' + n, data);
    return {};
  },
  async saveClassSubjects({ cls, subjects }) {
    need(await getH('classes', String(cls)), 'Không có lớp này.');
    const list = [...new Set((Array.isArray(subjects) ? subjects : []).map(x => String(x).trim().slice(0, 50)).filter(Boolean))];
    if (list.length) await setH('csubj', String(cls), list); else await redis('HDEL', 'csubj', String(cls));
    return { subjects: list };
  },
  async deleteClass({ cls }) { await redis('HDEL', 'classes', cls); await redis('HDEL', 'csubj', cls); return {}; },
  async saveExam({ exam: e }) {
    if (e?.kind === 'code') return saveCodeExam(e);
    need(e && String(e.title || '').trim(), 'Đề chưa có tên.');
    need(Array.isArray(e.questions) && e.questions.length, 'Đề chưa có câu hỏi.');
    e.questions.forEach((q, i) => {
      const ok = validQuestion(q);
      need(ok, 'Câu ' + (i + 1) + ' chưa hợp lệ.');
    });
    const old = e.id ? await getH('exams', e.id) : null;
    const count = v => v === '' || v == null || !(Number(v) >= 0) ? null : Math.floor(Number(v));
    const num = (v, d) => Number(v) >= 0 && v !== '' && v != null ? Number(v) : d;
    const out = { id: old?.id || randomUUID().slice(0, 8), createdAt: old?.createdAt || Date.now(),
      title: String(e.title).trim(), subject: String(e.subject || ''), ...groupOf(e), mode: e.mode === 'practice' ? 'practice' : 'exam',
      duration: num(e.duration, 45), classes: (e.classes || []).map(String), open: !!e.open, lobby: e.lobby !== false,
      shuffleQ: !!e.shuffleQ, shuffleA: !!e.shuffleA, monitor: e.mode !== 'practice' && !!e.monitor, allowPhone: e.allowPhone !== false,
      showAnswers: ['now', 'never', 'all'].includes(e.showAnswers) ? e.showAnswers : 'never',
      opensAt: num(e.opensAt, 0), closesAt: num(e.closesAt, 0),
      pick: { mc: count(e.pick?.mc), tf: count(e.pick?.tf), sa: count(e.pick?.sa) }, maxViolations: count(e.maxViolations) ?? 2, tabKick: e.tabKick === true, comps: compsOf(e.comps ?? e.comp), ...tfFields(e),
      points: { mc: num(e.points?.mc, .25), tf: tfFields(e).tfPts ? Math.max(...tfFields(e).tfPts) : num(e.points?.tf, 1), sa: num(e.points?.sa, .25) },
      questions: e.questions, images: e.images || {} };
    need(total(out), 'Số câu mỗi phần đang bằng 0 hết. Hãy nhập lại.');
    // Vừa mở đề kiểm tra: chờ đến giờ hoặc chờ giáo viên bấm bắt đầu
    out.hold = lobbyOn(out) && (out.open && !old?.open ? true : !!old?.hold);
    // Đóng giờ hẹn cũ đã qua để lần mở mới vẫn có phòng chờ
    if (out.open && !old?.open && out.opensAt && out.opensAt < Date.now() - 12 * 3600000) out.opensAt = 0;
    // Đã có bài làm: chỉ cho sửa đáp án/chữ, không đổi số câu, dạng câu, số phương án (để các bài đã làm vẫn chấm lại được)
    const changedQ = old && JSON.stringify(old.questions) !== JSON.stringify(out.questions);
    if (changedQ && !sameShape(old.questions, out.questions))
      need(!Object.keys(await allH('att:' + old.id)).length, 'Đề đã có bài làm nên chỉ sửa được đáp án và nội dung chữ, không thêm/xoá câu hoặc phương án. Hãy tạo đề mới hoặc xoá kết quả.');
    await setH('exams', out.id, out);
    // Sửa đáp án, điểm hoặc cách tính: chấm lại các bài đã nộp ngay
    let rescored = null;
    if (old && !isCode(out) && scoreSig(old) !== scoreSig(out)) { cache.clear(); rescored = await rescoreExam(out, await allH('att:' + out.id), await allH('res:' + out.id)); }
    return { id: out.id, rescored };
  },
  // Sửa nhanh đáp án từng câu (không gửi lại cả đề): chấm lại các bài đã nộp ngay
  async setKey({ id, keys }) {
    const exam = await getH('exams', id); need(exam && !isCode(exam), 'Không có đề.');
    need(Array.isArray(keys) && keys.length, 'Chưa có thay đổi.');
    const before = scoreSig(exam);
    for (const k of keys) {
      const q = exam.questions[k.i]; need(q, 'Không có câu ' + (Number(k.i) + 1) + '.');
      if (q.type === 'mc') { need(Number.isInteger(k.ans) && k.ans >= 0 && k.ans < q.opts.length, 'Đáp án câu ' + (k.i + 1) + ' chưa hợp lệ.'); q.ans = k.ans; }
      else if (q.type === 'tf') { need(Array.isArray(k.items) && k.items.length === q.items.length && k.items.every(v => typeof v === 'boolean'), 'Đáp án câu ' + (k.i + 1) + ' chưa hợp lệ.'); q.items.forEach((it, j) => { it.v = k.items[j]; }); }
      else { need(String(k.ans ?? '').trim(), 'Đáp án câu ' + (k.i + 1) + ' đang trống.'); q.ans = String(k.ans).trim(); }
    }
    await setH('exams', id, exam);
    let rescored = null;
    if (scoreSig(exam) !== before) { cache.clear(); rescored = await rescoreExam(exam, await allH('att:' + id), await allH('res:' + id)); }
    return { rescored };
  },
  // how = 'now': mở là thi luôn; how = 'together': vào phòng chờ, thi cùng khi đến giờ hoặc khi giáo viên bấm bắt đầu
  async toggle({ id, how }) {
    const e = await getH('exams', id); need(e, 'Không có đề.');
    e.open = !e.open;
    if (e.open) {
      if (how === 'now') e.lobby = false; else if (how === 'together') e.lobby = true;
      e.closesAt = 0; e.hold = lobbyOn(e);
      if (e.opensAt <= Date.now() || how === 'now') e.opensAt = 0;
      await redis('DEL', 'wait:' + id);
    }
    await setH('exams', id, e); return {};
  },
  async startNow({ id }) {
    const e = await getH('exams', id); need(e && e.open, 'Hãy mở đề trước.');
    e.hold = false; if (e.opensAt > Date.now()) e.opensAt = 0;
    await setH('exams', id, e); await redis('DEL', 'wait:' + id); return {};
  },
  async deleteExam({ id }) { const ex = await getH('exams', id); await redis('HDEL', 'exams', id); await redis('DEL', 'code:' + id, ...(await Promise.all((ex?.problems || []).filter(p => p.tk).map(p => tstKeys(p.tk)))).flat()); await clearExam(id); return {}; },
  async clearResults({ id }) { await clearExam(id); return {}; },
  async results({ id }) {
    // Các bảng này rất nặng khi lớp đông (có cả code học sinh): nhớ 20 giây để nhiều lần làm mới không tải lại từ Upstash
    const [att, res, ans, vio, away, rt, pssAll] = await cached('rd:' + id, async () => [await allH('att:' + id), await allH('res:' + id), await allH('ans:' + id), await allH('vio:' + id), await allH('away:' + id), await allH('rt:' + id), await getH('exams', id).then(e => e && isCode(e) ? allH('ps:' + id) : {})], process.env.MEMORY_DB === '1' ? 0 : 20000);
    const exam = await getH('exams', id);
    // Thu bài đã hết giờ của học sinh đã tắt trang
    for (const a of Object.values(att))
      if (!res[a.id] && expired(a)) res[a.id] = await finish(exam, a);
    if (!isCode(exam)) await rescoreExam(exam, att, res); // bài cũ chấm theo cách cũ: cập nhật một lần
    const pss = pssAll;
    const provT = a => { if (!isCode(exam)) return null; const g = exam.problems.map((p, i) => pss[a.id]?.[i]?.g && pss[a.id][i].v === pver(p) ? pss[a.id][i].g : null).filter(Boolean); return g.length ? { ok: g.reduce((x, d) => x + d.passed, 0), bad: g.reduce((x, d) => x + d.total - d.passed, 0) } : null; };
    const provScore = ps => { const v = (ps || []).filter(x => x != null); if (!v.length) return null; const raw = v.reduce((x, y) => x + y, 0); return exam.scoring === 'sum' ? +raw.toFixed(2) : +(raw / codeMax(exam) * 10).toFixed(2); };
    // Điểm từng bài: lấy từ kết quả chấm cuối; chưa nộp thì lấy từ các bài đã "Nộp bài này"
    const pscores = a => { if (!isCode(exam)) return undefined; const r = res[a.id]; return exam.problems.map((p, i) => { const d = r?.detail?.[i] ?? (pss[a.id]?.[i]?.g && pss[a.id][i].v === pver(p) ? pss[a.id][i].g : null); return d && d.weight ? +((p.points || 1) * d.earned / d.weight).toFixed(2) : null; }); };
    const queue = Object.entries(await allH('wait:' + id)).filter(([k, w]) => Date.now() - w.at < 40000 && !Object.values(att).some(a => a.sKey === k)).map(([, w]) => ({ name: w.name, cls: w.cls }));
    return { waiting: waiting(exam), opensAt: exam.opensAt || 0, queue, rows: Object.values(att).map(a => ({ reason: res[a.id]?.reason || '', phone: !!a.phone, id: a.id, name: a.name, cls: a.cls, code: a.code, device: a.device.slice(0, 8),
      pending: !!res[a.id]?.pending, gradeErr: res[a.id]?.gradeErr || '', ok: res[a.id]?.detail?.reduce((x, d) => x + d.passed, 0) ?? provT(a)?.ok ?? null, bad: res[a.id]?.detail?.reduce((x, d) => x + d.total - d.passed, 0) ?? provT(a)?.bad ?? null, gradedAt: res[a.id]?.gradedAt || 0, startedAt: a.startedAt, submittedAt: res[a.id]?.at || 0, score: res[a.id]?.score ?? null, edited: !!res[a.id]?.edited, violations: vio[a.id] || 0,
      awayMs: Number(away[a.id]) || 0, retakes: Number(rt[a.sKey]) || 0, pscores: pscores(a), provScore: res[a.id]?.score == null || res[a.id]?.pending ? provScore(pscores(a)) : null, answered: (ans[a.id] || res[a.id]?.answers || []).filter(x => x !== null && x !== '').length, total: a.layout.length })),
      probs: isCode(exam) ? exam.problems.map(p => ({ title: p.title, max: p.points || 1 })) : undefined };
  },
  async submissions({ id }) {
    const exam = await getH('exams', id); need(isCode(exam), 'Không phải đề lập trình.');
    const [atts, ress, pss] = await Promise.all([allH('att:' + id), allH('res:' + id), allH('ps:' + id)]);
    const bd = codeBoard(exam, atts, ress, pss);
    return { rows: bd.subs.map(r => ({ ...r })), rank: bd.rows, max: bd.max };
  },
  async papers({ id, attemptIds }) {
    const exam = await getH('exams', id); need(exam, 'Không có đề.');
    const [att, res] = [await allH('att:' + id), await allH('res:' + id)];
    const redoAll = isCode(exam) ? await allH('redo:' + id) : {};
    if (isCode(exam)) return { title: exam.title, subject: exam.subject, kind: 'code', papers: (attemptIds || []).slice(0, 40).map(String).filter(i => att[i] && res[i]).map(i => {
      const a = att[i], r = res[i];
      return { id: i, name: a.name, cls: a.cls, code: a.code, startedAt: a.startedAt, submittedAt: r.at, score: r.score, raw: r.raw, max: r.max, pending: !!r.pending, edited: r.edited || null,
        redos: (redoAll[i] || []).map(x => ({ at: x.at, score: x.score, max: x.max, problems: x.answers?.map(a => a ? { lang: a.lang, code: a.code } : null) })),
        problems: exam.problems.map((p, k) => ({ title: p.title, lang: r.answers?.[k]?.lang || '', code: r.answers?.[k]?.code || '', ...(r.detail?.[k] ? { passed: r.detail[k].passed, total: r.detail[k].total, tests: r.detail[k].tests, compile: r.detail[k].compile } : {}) })) };
    }) };
    const papers = (attemptIds || []).slice(0, 40).map(String).filter(i => att[i] && res[i]).map(i => {
      const a = att[i], r = res[i];
      return { id: i, name: a.name, cls: a.cls, code: a.code, startedAt: a.startedAt, submittedAt: r.at, score: r.score, raw: r.raw, max: r.max,
        edited: r.edited || null, original: r.original || null, review: review(exam, a.layout, r.answers) };
    });
    return { title: exam.title, subject: exam.subject, images: exam.images, papers };
  },
  async editResult({ id, attemptId, answers, score, note }) {
    const exam = await getH('exams', id), att = await getH('att:' + id, String(attemptId));
    const res = att && await getH('res:' + id, att.id);
    need(exam && res, 'Chỉ sửa được bài đã nộp.');
    note = String(note || '').trim().slice(0, 300);
    need(note, 'Hãy ghi lý do chỉnh sửa.');
    if (isCode(exam)) {
      const top = exam.scoring === 'sum' ? codeMax(exam) : 10;
      need(score !== '' && score != null && Number(score) >= 0 && Number(score) <= top, 'Điểm phải từ 0 đến ' + top + '.');
      await setH('res:' + id, att.id, { ...res, score: +Number(score).toFixed(2), original: res.original || { score: res.score }, edited: { at: Date.now(), note, manual: true } });
      return {};
    }
    need(Array.isArray(answers), 'Thiếu bài làm.');
    const clean = att.layout.map(({ qi }, j) => {
      const q = exam.questions[qi], a = answers[j];
      if (q.type === 'mc') return Number.isInteger(a) && a >= 0 && a < q.opts.length ? a : null;
      if (q.type === 'tf') return q.items.map((_, k) => typeof a?.[k] === 'boolean' ? a[k] : null);
      return a == null ? null : String(a).slice(0, 30);
    });
    const graded = grade(exam, att.layout, clean);
    const manual = score !== '' && score != null;
    if (manual) need(Number(score) >= 0 && Number(score) <= 10, 'Điểm phải từ 0 đến 10.');
    await setH('res:' + id, att.id, { ...res, ...graded, sv: scoreSig(exam), score: manual ? +Number(score).toFixed(2) : graded.score, answers: clean,
      original: res.original || { score: res.score, answers: res.answers }, edited: { at: Date.now(), note, manual } });
    return {};
  },
  async snapshots({ ids, id }) {
    const list = (ids || []).slice(0, 30).map(String), images = {};
    const r = await pipe([...(id ? [['SET', 'snapwant:' + id, '1', 'EX', '150']] : []), ...(list.length ? [['MGET', ...list.map(i => 'snap:' + i)]] : [])]);
    const values = list.length ? r[r.length - 1] : [];
    list.forEach((i, k) => images[i] = values[k]);
    return { images };
  },
  async forceSubmit({ id, attemptId }) {
    const att = await getH('att:' + id, attemptId); need(att, 'Không có bài.');
    await finish(await getH('exams', id), att); return {};
  },
  async allowRetake({ id, attemptId }) {
    const att = await getH('att:' + id, attemptId); need(att, 'Không có bài.');
    const exam = await getH('exams', id);
    if (exam && isCode(exam)) { // giữ code của lần thi trước; bài đã "Nộp bài này" (đã chấm) thì khoá
      const [res, ans, ps] = [await getH('res:' + id, attemptId), await getH('ans:' + id, attemptId), await getH('ps:' + id, attemptId)];
      const answers = exam.problems.map((_, i) => { const f = res?.answers?.[i]?.code?.trim() ? res.answers[i] : ans?.[i]?.code?.trim() ? ans[i] : ps?.[i]; return f?.code ? { lang: f.lang, code: f.code } : null; });
      const locked = Object.entries(ps || {}).filter(([i, x]) => x.g && exam.problems[i]).map(([i]) => +i);
      for (const i of locked) answers[i] = { lang: ps[i].lang, code: ps[i].code };
      await setH('carry:' + id, att.sKey, { answers, ps: ps || {}, locked });
      await redis('HDEL', 'ps:' + id, attemptId);
    }
    for (const p of ['att:', 'res:', 'ans:', 'vio:', 'away:']) await redis('HDEL', p + id, attemptId);
    await redis('HDEL', 'stu:' + id, att.sKey);
    await redis('HINCRBY', 'rt:' + id, att.sKey, 1); // đếm số lần giáo viên cho thi lại
    return {};
  },
  async me(_, ctx) { return { admin: ctx.who.admin, name: ctx.who.name, classes: ctx.who.classes || [] }; },
  // Đổi mật khẩu ngay trên trình duyệt (quản trị hoặc giáo viên tự đổi của mình)
  async changePassword({ old, neu }, ctx) {
    need(String(neu || '').length >= 8, 'Mật khẩu mới cần ít nhất 8 ký tự.');
    if (ctx.who.admin) {
      const stored = await redis('GET', 'adminpw');
      need(stored ? checkPw(old, stored) : same(sign(String(old)), sign(password())), 'Mật khẩu hiện tại không đúng.');
      await redis('SET', 'adminpw', hashPw(neu));
    } else {
      const t = await getH('teachers', ctx.who.user); need(checkPw(old, t.pw), 'Mật khẩu hiện tại không đúng.');
      await setH('teachers', ctx.who.user, { ...t, pw: hashPw(neu) });
    }
    return {};
  },
  // Quản lý tài khoản giáo viên theo lớp (chỉ quản trị)
  async listTeachers() {
    const all = await allH('teachers');
    return { teachers: Object.entries(all).map(([user, t]) => ({ user, name: t.name, classes: t.classes || [], active: t.active !== false })).sort((a, b) => a.user.localeCompare(b.user)) };
  },
  async saveTeacher({ user, name, password: pw, classes, active }) {
    const u = userKey(user); need(/^[a-z0-9._-]{3,30}$/.test(u) && u !== 'admin', 'Tên đăng nhập 3–30 ký tự (chữ không dấu, số, . _ -), không dùng "admin".');
    const old = await getH('teachers', u);
    need(old || String(pw || '').length >= 8, 'Tài khoản mới cần mật khẩu ít nhất 8 ký tự.');
    need(!pw || String(pw).length >= 8, 'Mật khẩu cần ít nhất 8 ký tự.');
    const all = await allH('classes'); const cl = [...new Set((classes || []).map(String))].filter(c => all[c]);
    await setH('teachers', u, { name: String(name || '').trim().slice(0, 60), classes: cl, active: active !== false, pw: pw ? hashPw(pw) : old.pw });
    return {};
  },
  async deleteTeacher({ user }) { await redis('HDEL', 'teachers', userKey(user)); return {}; },

  // Sao lưu / khôi phục (chỉ quản trị): đề, lớp, bài giảng, bộ test, trang đề. Không gồm kết quả thi và khoá máy chấm.
  async backupPlan() {
    const hashes = {}, keys = new Set();
    for (const h of BK_HASHES) hashes[h] = await allH(h);
    for (const e of Object.values(hashes.exams)) {
      let old = false;
      for (const p of e.problems || []) {
        if (p.tk) (await tstKeys(p.tk)).forEach(k => keys.add(k)); else old = true;
        if (p.docKey) for (let n = 0; n < (p.pages || 0); n++) keys.add('docp:' + p.docKey + ':' + n);
      }
      if (old && isCode(e)) keys.add('code:' + e.id);
    }
    for (const id of Object.keys(hashes.lessons)) keys.add('lesson:' + id);
    const fields = BK_HASHES.flatMap(h => Object.keys(hashes[h]).map(f => ({ h, f })));
    if (await getH('settings', 'compsplit') != null) fields.push({ h: 'settings', f: 'compsplit' });
    return { fields, keys: [...keys] };
  },
  async backupGet({ h, f, k }) {
    if (k != null) { need(BK_KEY.test(String(k)), 'Khoá không hợp lệ.'); return { v: await redis('GET', String(k)) }; }
    need(bkField(h, f), 'Mục không hợp lệ.'); return { v: await redis('HGET', h, String(f)) };
  },
  async backupPut({ h, f, k, v }) {
    need(typeof v === 'string' && v.length < 4200000, 'Dữ liệu không hợp lệ hoặc quá lớn.');
    if (k != null) { need(BK_KEY.test(String(k)), 'Khoá không hợp lệ.'); await redis('SET', String(k), v); return {}; }
    need(bkField(h, f), 'Mục không hợp lệ.'); try { JSON.parse(v); } catch { throw new Fail('Dữ liệu bị hỏng.'); }
    await redis('HSET', h, String(f), v); return {};
  }
};
const BK_HASHES = ['exams', 'classes', 'csubj', 'lessons', 'comp', 'teachers'], BK_KEY = /^(tst|docp|lesson|code):[\w:-]{1,80}$/;
const bkField = (h, f) => (BK_HASHES.includes(h) || (h === 'settings' && f === 'compsplit')) && typeof f === 'string' && f.length > 0 && f.length < 200;

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    need(req.method === 'POST', 'Chỉ nhận POST.', 405);
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const action = String(body.action);
    // Đánh dấu máy bằng cookie (kèm mã lưu trong trình duyệt)
    let device = /(?:^|;\s*)dv=([\w-]{8,64})/.exec(req.headers.cookie || '')?.[1];
    if (!device && /^[\w-]{8,64}$/.test(body.device || '')) device = body.device;
    if (device) res.setHeader('Set-Cookie', `dv=${device}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax`);
    const ctx = { device, phone: /Android|iPhone|iPod|iPad|Mobile/i.test(req.headers['user-agent'] || ''), ip: String(req.headers['x-forwarded-for'] || 'x').split(',')[0] };
    let fn;
    if (Object.hasOwn(student, action)) fn = student[action];
    else {
      need(Object.hasOwn(admin, action), 'Yêu cầu không hợp lệ.'); ctx.who = await checkAdmin(body.token); fn = admin[action];
      if (!ctx.who.admin) {
        need(TEACHER_ACTIONS.has(action), 'Tài khoản giáo viên không có quyền này.', 403);
        if (EXAM_ACTIONS.has(action)) need(canExam(ctx.who, await getH('exams', String(body.id))), 'Đề này không thuộc lớp của thầy/cô.', 403);
        if (action === 'saveExam') {
          const cl = (body.exam?.classes || []).map(String); need(cl.length && cl.every(c => ctx.who.classes.includes(c)), 'Hãy chọn lớp được phân công cho thầy/cô.', 403);
          if (body.exam.id) need(canExam(ctx.who, await getH('exams', String(body.exam.id))), 'Đề này không thuộc lớp của thầy/cô.', 403);
        }
        if (action === 'saveClass' || action === 'saveClassSubjects') need(ctx.who.classes.includes(String(body.cls || '').trim()), 'Lớp này không được phân công cho thầy/cô.', 403);
      }
    }
    const out = await fn(body, ctx);
    // Giáo viên vừa thay đổi dữ liệu thì bỏ bản nhớ tạm
    if (Object.hasOwn(admin, action) && /^(save|setKey|delete|toggle|startNow|forceSubmit|allowRetake|editResult|clearResults|gradeCode|backupPut)/.test(action)) cache.clear();
    res.status(200).json(out);
  } catch (e) {
    if (!e.code) console.error(e);
    const full = !e.code && /plan limit|max (daily|monthly|request|data)|quota|exceeded|upgrade/i.test(String(e.message));
    res.status(full ? 503 : e.code || 500).json({ error: full ? 'Hết lưu lượng truy cập.' : e.message });
  }
}
