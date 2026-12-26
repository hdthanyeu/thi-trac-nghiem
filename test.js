import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
process.env.MEMORY_DB = '1'; process.env.ADMIN_PASSWORD = 'matkhauthu1';
const { default: handler } = await import('./api/index.js');
await import('./public/parser.js');
// Cộng điểm đề trắc nghiệm theo cấu trúc 12 câu Phần I (0,25), 4 câu Phần II (1), 6 câu Phần III (0,5) = 10 điểm
{
  const { grade } = await import('./lib/exam.js');
  const qs = [...Array(12)].map(() => ({ type: 'mc', q: 'q', opts: ['a', 'b', 'c', 'd'], ans: 1 })), tfv = [true, false, true, false];
  for (let i = 0; i < 4; i++) qs.push({ type: 'tf', q: 'q', items: tfv.map((v, k) => ({ t: 'x' + k, v })) });
  for (let i = 0; i < 6; i++) qs.push({ type: 'sa', q: 'q', ans: '3,5|3.50' });
  const ex = { questions: qs, points: { mc: .25, tf: 1, sa: .5 }, tfPts: [.1, .25, .5, 1] }, lay = qs.map((q, qi) => ({ qi, order: q.type === 'sa' ? [] : [0, 1, 2, 3] }));
  const ans = f => lay.map(({ qi }) => f(qs[qi]));
  assert.equal(grade(ex, lay, ans(q => q.type === 'mc' ? 1 : q.type === 'tf' ? tfv : '3.5')).score, 10);
  assert.equal(grade(ex, lay, []).score, 0);
  for (const [n, pts] of [[1, .1], [2, .25], [3, .5], [4, 1]]) assert.equal(grade(ex, lay, ans(q => q.type === 'tf' ? tfv.map((v, k) => k < n ? v : !v) : null)).raw, pts * 4, 'Phần II đúng ' + n + ' ý');
  // Mặc định chia đều theo ý: câu 2 điểm, sai 1 ý còn 1,5 điểm
  const ev = { questions: qs.slice(12, 13), points: { mc: .25, tf: 2, sa: .5 } }; // chưa nhập bốn mức: chia đều
  assert.equal(grade(ev, [{ qi: 0, order: [0, 1, 2, 3] }], [[true, false, true, true]]).raw, 1.5, 'sai 1 ý trừ 0,5 điểm');
  assert.equal(grade(ev, [{ qi: 0, order: [0, 1, 2, 3] }], [[true, false, false, true]]).raw, 1, 'sai 2 ý trừ 1 điểm');
  assert.equal(grade(ev, [{ qi: 0, order: [0, 1, 2, 3] }], [tfv]).raw, 2);
  const own = { questions: qs.slice(12, 13), points: { mc: .25, tf: 2, sa: .5 }, tfPts: [.3, .7, 1.5, 2] };
  for (const [n, v] of [[0, 0], [1, .3], [2, .7], [3, 1.5], [4, 2]]) assert.equal(grade(own, [{ qi: 0, order: [0, 1, 2, 3] }], [tfv.map((x, k) => k < n ? x : !x)]).raw, v, 'bốn mức tự nhập: đúng ' + n + ' ý');
  assert.equal(grade(ex, lay, ans(q => q.type === 'sa' ? '3,5' : null)).raw, 3);
  assert.equal(grade(ex, lay, ans(q => q.type === 'sa' ? '4' : null)).raw, 0);
}
async function call(action, data = {}, cookie = '') {
  let code, out;
  const res = { setHeader() {}, status(c) { code = c; return this; }, json(o) { out = o; } };
  await handler({ method: 'POST', headers: { cookie }, body: { action, ...data } }, res);
  const r = { code, ...out };
  // Các kiểm tra cũ: mở đề xong cho bắt đầu luôn
  if (action === 'saveExam' && data.exam.open && !data.hold && code === 200) await call('startNow', { token: data.token, id: r.id });
  return r;
}
const p = parseExam(`Câu 1. Chọn
A. một *B. hai C. ba D. bốn
Câu 2. Đúng sai
*a) x
b) y
*c) z
d) t
Câu 3. Số?
Đáp án: 2,5`);
assert.deepEqual(p.errors, []);
assert.deepEqual(p.questions.map(q => q.type), ['mc', 'tf', 'sa']);
assert.equal(p.questions[0].ans, 1);
assert.equal((await call('overview')).code, 401);
const { token } = await call('login', { password: 'matkhauthu1' });
await call('saveClass', { token, cls: '12A1', students: [{ code: 'HS1', name: 'Nguyễn Văn An' }, { code: 'HS2', name: 'Trần Thị Bình' }] });
const { id } = await call('saveExam', { token, exam: { title: 'T', questions: p.questions, open: true, shuffleQ: true, shuffleA: true, showAnswers: 'all', classes: ['12A1'], duration: 10, points: { mc: .25, tf: 1, sa: .25 } } });
await call('saveClassSubjects', { token, cls: '12A1', subjects: ['Tin'] });
const solve = s => s.questions.map(q => q.type === 'mc' ? q.opts.indexOf('hai') : q.type === 'tf' ? q.items.map(t => t === 'x' || t === 'z') : '2.5');
const a = await call('start', { examId: id, name: 'nguyễn văn an', cls: '12a1', device: 'device-0001' });
assert.ok(!JSON.stringify(a.questions).includes('"ans"'));
assert.equal((await call('start', { examId: id, name: 'Nguyễn Văn An', cls: '12A1', device: 'device-0002' })).code, 400, 'mỗi học sinh một lần');
assert.equal((await call('start', { examId: id, name: 'Người Lạ', cls: '12A1', device: 'device-0003' })).code, 400);
const r1 = await call('submit', { examId: id, attemptId: a.attemptId, key: a.key, answers: solve(a) });
assert.equal(r1.result.score, 10);
assert.equal(r1.result.review, null, 'chưa đủ người thì chưa xem đáp án');
const b = await call('start', { examId: id, name: 'Trần Thị Bình', cls: '12A1', device: 'device-0001' }); // chung máy vẫn thi được
assert.equal(b.code, 200);
// Phần II chia đều theo ý; sửa đáp án hoặc cách tính thì điểm bài đã nộp tự đổi
{
  await call('saveClass', { token, cls: 'RS1', students: [{ code: 'R1', name: 'Lê Văn Cảnh' }] });
  await call('saveClassSubjects', { token, cls: 'RS1', subjects: ['Tin'] });
  const qz = [{ type: 'tf', q: 'q', items: [true, false, true, false].map((v, k) => ({ t: 'ý' + k, v })) }];
  const base = { title: 'RS', subject: 'Tin', questions: qz, open: true, classes: ['RS1'], duration: 10, showAnswers: 'all', points: { mc: .25, tf: 2, sa: .25 } };
  const ex = await call('saveExam', { token, exam: base }); assert.equal(ex.code, 200, JSON.stringify(ex));
  const st = await call('start', { examId: ex.id, name: 'Lê Văn Cảnh', cls: 'RS1', device: 'device-rs1' });
  assert.equal(st.code, 200, JSON.stringify(st));
  const mine = st.questions[0].items.map(t => ['ý0', 'ý2'].includes(t)); // làm đúng cả 4 ý theo đáp án gốc
  const wrong = st.questions[0].items.map((t, k) => t === 'ý3' ? !mine[k] : mine[k]); // sai đúng 1 ý (ý 4)
  await call('submit', { examId: ex.id, attemptId: st.attemptId, key: st.key, answers: [wrong] });
  const sc = async () => (await call('results', { token, id: ex.id })).rows.find(r => r.name === 'Lê Văn Cảnh').score;
  assert.equal(await sc(), 7.5, 'câu 2 điểm sai 1 ý chỉ mất 0,5 điểm');
  // Giáo viên sửa đáp án ý 4 thành Đúng: bài đã nộp tự chấm lại
  const fixed = [{ ...qz[0], items: qz[0].items.map((x, k) => k === 3 ? { ...x, v: true } : x) }];
  const sv = await call('saveExam', { token, exam: { ...base, id: ex.id, questions: fixed } });
  assert.equal(sv.code, 200, JSON.stringify(sv)); assert.equal(sv.rescored.changed, 1);
  assert.equal(await sc(), 10, 'sửa đáp án thì điểm tự đổi');
  // Đổi sang thang đề 2025: đúng 3 ý = 50%
  await call('saveExam', { token, exam: { ...base, id: ex.id, questions: qz, tfPts: [.2, .5, 1, 2] } });
  assert.equal(await sc(), 5, 'thang 2025: đúng 3/4 ý = 50% điểm câu');
  // Giáo viên tự nhập bốn mức điểm: đúng 3 ý được 1,8/2 điểm
  const cs = await call('saveExam', { token, exam: { ...base, id: ex.id, questions: qz, tfPts: [.5, 1, 1.8, 2] } });
  assert.equal(cs.rescored.changed, 1); assert.equal(await sc(), 9, 'đúng 3 ý được 1,8 điểm của câu 2 điểm');
  assert.equal((await call('getExam', { token, id: ex.id })).exam.points.tf, 2);
  // Sửa nhanh đáp án từng câu (setKey): đặt ý 4 = Sai như ban đầu, đúng 4 ý
  const sk = await call('setKey', { token, id: ex.id, keys: [{ i: 0, items: [true, false, true, true] }] });
  assert.equal(sk.code, 200, JSON.stringify(sk)); assert.equal(sk.rescored.total, 1);
  assert.equal(await sc(), 10, 'setKey: điểm tự chấm lại');
  assert.equal((await call('setKey', { token, id: ex.id, keys: [{ i: 0, items: [true] }] })).code, 400);
  assert.equal((await call('setKey', { token, id: ex.id, keys: [{ i: 5, ans: 1 }] })).code, 400);
  // Thêm ý mới khi đã có bài làm thì bị chặn
  const more = [{ ...qz[0], items: [...qz[0].items, { t: 'ý5', v: true }] }];
  assert.equal((await call('saveExam', { token, exam: { ...base, id: ex.id, questions: more } })).code, 400);
}
// Năng lực số: đề gắn miền, tuân thủ quy định, nhập điểm cả lớp
{
  await call('saveClass', { token, cls: 'CP1', students: [{ code: 'C1', name: 'Phạm Văn Cường' }, { code: 'C2', name: 'Đỗ Thị Dung' }] });
  await call('saveClassSubjects', { token, cls: 'CP1', subjects: ['Tin'] });
  const qs = [{ type: 'mc', q: 'q1', opts: ['a', 'b', 'c', 'd'], ans: 0 }];
  const ex = await call('saveExam', { token, exam: { title: 'CP', subject: 'Tin', questions: qs, open: true, classes: ['CP1'], duration: 10, comps: [2, 4], lobby: false, monitor: true, points: { mc: .25, tf: 1, sa: .25 } } });
  assert.equal(ex.code, 200, JSON.stringify(ex));
  assert.deepEqual((await call('getExam', { token, id: ex.id })).exam.comps, [2, 4]);
  const st = await call('start', { examId: ex.id, name: 'Phạm Văn Cường', cls: 'CP1', device: 'device-cp1' });
  assert.equal(st.code, 200, JSON.stringify(st));
  const right = st.questions[0].opts.indexOf('a');
  await call('submit', { examId: ex.id, attemptId: st.attemptId, key: st.key, answers: [right] });
  const row = async () => (await call('competency', { token })).students.find(x => x.code === 'C1' && x.cls === 'CP1').periods[0];
  let p0 = await row();
  assert.equal(p0.auto[2], 10, 'đề gắn miền Sáng tạo nội dung số: điểm đề vào miền 3');
  assert.equal(p0.auto[3], 10, 'không rời màn hình: miền An toàn đạt 10');
  assert.equal(p0.src[2], 1); assert.equal(p0.auto[4], 10, 'đề gắn nhiều miền: tính vào cả miền 5'); assert.equal(p0.src[4], 1);
  assert.equal(p0.auto[1], null, 'miền chưa có nguồn thì để trống');
  const bk = await call('saveCompBulk', { token, cls: 'CP1', period: 0, rows: [{ code: 'C1', scores: [8, 7, null, null, null, 6] }, { code: 'C2', scores: [9, 9, 9, 9, 9, 9] }, { code: 'XX', scores: [1, 1, 1, 1, 1, 1] }] });
  assert.equal(bk.saved, 2);
  p0 = await row(); assert.deepEqual(p0.manual, [8, 7, null, null, null, 6]);
  assert.equal((await call('saveCompBulk', { token, cls: 'CP1', period: 0, rows: [{ code: 'C1', scores: [8, 7, null, null, null, 6] }] })).saved, 0, 'không đổi thì không ghi');
  assert.equal((await call('saveCompBulk', { token, cls: 'CP1', period: 0, rows: [{ code: 'C1', scores: [11, 0, 0, 0, 0, 0] }] })).code, 400);
  assert.equal((await call('saveExam', { token, exam: { id: ex.id, title: 'CP', subject: 'Tin', questions: qs, classes: ['CP1'], duration: 10, comps: [9, 'x'], points: { mc: .25, tf: 1, sa: .25 } } })).code, 200);
  assert.deepEqual((await call('getExam', { token, id: ex.id })).exam.comps, [], 'miền không hợp lệ thì bỏ');
}
assert.equal((await call('submit', { examId: id, attemptId: b.attemptId, key: b.key, answers: [] })).result.score, 0);
assert.ok((await call('resume', { examId: id, attemptId: a.attemptId, key: a.key })).result.review);
assert.equal((await call('results', { token, id })).rows.length, 2);
await call('allowRetake', { token, id, attemptId: a.attemptId });
assert.equal((await call('start', { examId: id, name: 'Nguyễn Văn An', cls: '12A1', device: 'device-0001' })).code, 200);
console.log('TẤT CẢ KIỂM TRA ĐẠT');

const l = await call('saveLesson', { token, lesson: { title: 'Bài 1', text: 'Nội dung', videos: ['https://youtu.be/abcdefghijk', 'javascript:alert(1)'], published: true } });
assert.equal((await call('home', { cls: '12A1' })).lessons.length, 1);
assert.deepEqual((await call('lesson', { id: l.id, name: 'Nguyễn Văn An', cls: '12A1' })).lesson.videos, ['https://youtu.be/abcdefghijk']);
await call('saveLesson', { token, lesson: { id: l.id, title: 'Bài 1', published: false } });
assert.equal((await call('lesson', { id: l.id })).code, 404);
assert.equal((await call('saveLesson', { lesson: { title: 'x' } })).code, 401);
console.log('KIỂM TRA TÀI LIỆU ĐẠT');

const ex = await call('saveExam', { token, exam: { title: 'E', open: true, questions: p.questions, points: { mc: .25, tf: 1, sa: .25 } } });
const s1 = await call('start', { examId: ex.id, name: 'Nguyễn Văn An', cls: '12A1', device: 'device-edit1' });
const key = { examId: ex.id, attemptId: s1.attemptId, key: s1.key };
const edit = { token, id: ex.id, attemptId: s1.attemptId, answers: solve(s1), note: 'Phúc khảo' };
assert.equal((await call('editResult', edit)).code, 400, 'chưa nộp thì chưa sửa');
await call('submit', { ...key, answers: [] });
assert.equal((await call('editResult', { ...edit, note: '' })).code, 400);
await call('editResult', { ...edit, score: '' });
let pp = (await call('papers', { token, id: ex.id, attemptIds: [s1.attemptId] })).papers[0];
assert.equal(pp.score, 10); assert.equal(pp.original.score, 0);
await call('editResult', { ...edit, score: '8.5' });
pp = (await call('papers', { token, id: ex.id, attemptIds: [s1.attemptId] })).papers[0];
assert.equal(pp.score, 8.5); assert.equal(pp.original.score, 0);
assert.equal((await call('papers', { id: ex.id, attemptIds: [] })).code, 401);
assert.equal((await call('editResult', { ...edit, token: undefined })).code, 401);
console.log('KIỂM TRA SỬA ĐIỂM ĐẠT');

// Ngân hàng đề: bỏ câu lỗi, rút số câu bất kỳ mỗi phần; rời màn hình 2 lần thì thu bài
const many = [];
for (let i = 1; i <= 16; i++) many.push(`Câu ${i}. MC ${i}\nA. sai\n*B. đúng`);
for (let i = 17; i <= 20; i++) many.push(`Câu ${i}. TF ${i}\n*a) x\nb) y`);
for (let i = 21; i <= 26; i++) many.push(`Câu ${i}. SA ${i}\nĐáp án: ${i}`);
const bank = parseExam(many.join('\n') + '\nCâu 27. Thiếu đáp án\nCâu 28. Chưa đánh dấu\na) x\nb) y\nHƯỚNG DẪN CHẤM\nÝ a)\nĐÚNG');
assert.equal(bank.questions.length, 26);
assert.equal(bank.errors.length, 2);
assert.equal(parseExam('Câu 1. S\na) x\nb) y\nĐáp án: SS').errors.length, 0);
const save = extra => call('saveExam', { token, exam: { title: 'NH', open: true, shuffleQ: true, questions: bank.questions, ...extra } });
const nh = await save({ pick: { mc: '12', tf: '99', sa: '0' } });
assert.equal((await call('home', { cls: '12A1' })).exams.find(e => e.id === nh.id).count, 16);
const hs = await call('start', { examId: nh.id, name: 'Nguyễn Văn An', cls: '12A1', device: 'device-bank1' });
assert.deepEqual(['mc', 'tf', 'sa'].map(t => hs.questions.filter(q => q.type === t).length), [12, 4, 0]);
const hk = { examId: nh.id, attemptId: hs.attemptId, key: hs.key };
const v1 = await call('event', { ...hk, answers: [] });
assert.equal(v1.violations, 1); assert.equal(v1.result, undefined);
const right = hs.questions.map(q => q.type === 'mc' ? q.opts.indexOf('đúng') : q.items.map(t => t === 'x'));
const v2 = await call('event', { ...hk, answers: right });
assert.equal(v2.result.score, 10); assert.equal(v2.result.reason, 'violation');
assert.equal((await call('results', { token, id: nh.id })).rows[0].total, 16);
assert.equal((await save({ pick: { mc: 0, tf: 0, sa: 0 } })).code, 400);
const off = await save({ maxViolations: '0', duration: 1 });
const s3 = await call('start', { examId: off.id, name: 'Nguyễn Văn An', cls: '12A1', device: 'device-bank2' });
const k3 = { examId: off.id, attemptId: s3.attemptId, key: s3.key };
for (let i = 0; i < 4; i++) assert.equal((await call('event', k3)).result, undefined);
const realNow = Date.now; Date.now = () => realNow() + 120000;
const { token: t2 } = await call('login', { password: 'matkhauthu1' });
assert.ok((await call('results', { token: t2, id: off.id })).rows[0].submittedAt, 'hết giờ thì tự thu');
Date.now = realNow;
console.log('KIỂM TRA NGÂN HÀNG ĐỀ, VI PHẠM, HẾT GIỜ ĐẠT');

// Đã thi thì chỉ xem kết quả; tất cả thi xong mới thấy đáp án; giáo viên cho phép mới thi lại
const { token: t3 } = await call('login', { password: 'matkhauthu1' });
const kq = await call('saveExam', { token: t3, exam: { title: 'KQ', open: true, showAnswers: 'all', questions: p.questions } });
const an = { examId: kq.id, name: 'Nguyễn Văn An', cls: '12a1' }, binh = { ...an, name: 'Trần Thị Bình' };
assert.equal((await call('lookup', an)).result, undefined);
const x1 = await call('start', { ...an, device: 'device-kq-1' });
assert.equal((await call('lookup', an)).result, undefined, 'đang làm thì chưa có kết quả');
await call('submit', { examId: kq.id, attemptId: x1.attemptId, key: x1.key, answers: [] });
assert.equal((await call('lookup', an)).result.review, null);
assert.equal((await call('start', { ...an, device: 'device-kq-1' })).code, 400);
const x2 = await call('start', { ...binh, device: 'device-kq-2' });
await call('submit', { examId: kq.id, attemptId: x2.attemptId, key: x2.key, answers: [] });
assert.ok((await call('lookup', an)).result.review, 'đề không chọn lớp: cả lớp nộp xong thì thấy đáp án');
await call('toggle', { token: t3, id: kq.id });
assert.equal((await call('home', { cls: '12A1' })).exams.find(e => e.id === kq.id).closed, true);
assert.ok((await call('lookup', an)).result);
await call('allowRetake', { token: t3, id: kq.id, attemptId: x1.attemptId });
assert.equal((await call('lookup', an)).code, 400);
await call('toggle', { token: t3, id: kq.id });
assert.equal((await call('start', { ...an, device: 'device-kq-9' })).code, 200);
console.log('KIỂM TRA XEM KẾT QUẢ ĐẠT');

// Đếm lượt truy cập và phân loại ôn tập
const { token: t4 } = await call('login', { password: 'matkhauthu1' });
await call('clearVisits', { token: t4 });
const bai = await call('saveLesson', { token: t4, lesson: { title: 'CT', program: 'chuyen', grade: '10', published: true } });
assert.equal((await call('lesson', { id: bai.id })).code, 400);
assert.equal((await call('lesson', { id: bai.id, name: 'Người Lạ', cls: '12A1' })).code, 400);
for (let i = 0; i < 2; i++) await call('lesson', { id: bai.id, name: 'nguyễn văn an', cls: '12a1' });
assert.equal((await call('visits', { token: t4 })).counts['12a1|HS1|tailieu'], 2);
assert.equal((await call('visits')).code, 401);
assert.deepEqual((await call('getLesson', { token: t4, id: bai.id })).lesson.grade, '10');
console.log('KIỂM TRA LƯỢT TRUY CẬP ĐẠT');

// Ôn tập nguyên tệp: đọc lý thuyết đủ phút mới được luyện tập, làm không giới hạn, có giải thích
const q5 = parseExam(`PHẦN II. ĐÚNG SAI
TÌNH HUỐNG: Lan học Python.
Câu 1 (Đánh giá): Đúng hay sai?
*a) x [Đáp án: ĐÚNG]
b) y [Đáp án: SAI (vì z (thế)).]
PHẦN III
Câu 2. Số?
Đáp án: 2
Giải thích: vì vậy`);
assert.deepEqual(q5.errors, []);
assert.ok(q5.questions[0].q.startsWith('TÌNH HUỐNG'));
assert.deepEqual(q5.questions[0].items, [{ t: 'x', v: true }, { t: 'y', v: false, ex: 'vì z (thế)' }]);
assert.equal(q5.questions[1].explain, 'vì vậy');
const { token: t5 } = await call('login', { password: 'matkhauthu1' });
const ot = await call('saveLesson', { token: t5, lesson: { title: 'B16', html: '<p>Lý thuyết</p>', quiz: q5.questions, readMinutes: 1, published: true } });
const clock = Date.now; let skew = 0; Date.now = () => clock() + skew;
const d1 = await call('lesson', { id: ot.id, name: 'Nguyễn Văn An', cls: '12A1' });
assert.equal(d1.lesson.quiz, undefined); assert.equal(d1.waitLeft, 58);
assert.equal((await call('practice', { ticket: d1.ticket })).code, 400);
skew += 600000; assert.ok((await call('reading', { ticket: d1.ticket })).waitLeft > 0, 'rời trang lâu không được tính');
skew += 30000; await call('reading', { ticket: d1.ticket });
for (let i = 0; i < 2; i++) {
  const pr = await call('practice', { ticket: d1.ticket });
  assert.ok(!/"v"|"ex"|explain|"ans"/.test(JSON.stringify(pr.questions)));
  const rs = await call('answer', { sheet: pr.sheet, answers: [] });
  assert.equal(rs.review.find(q => q.type === 'sa').explain, 'vì vậy');
}
assert.equal((await call('practice', { ticket: d1.ticket + 'x' })).code, 400);
Date.now = clock;
console.log('KIỂM TRA ÔN TẬP NGUYÊN TỆP ĐẠT');

// Cả tệp bị dán vào ô chữ (kể cả bài đã lưu từ trước): vẫn phải tách câu hỏi, không lộ đáp án
const { token: t6 } = await call('login', { password: 'matkhauthu1' });
const all = 'TÓM TẮT KIẾN THỨC VÀ ĐỀ KIỂM TRA\nPHẦN A. KIẾN THỨC\nPython ra đời 1991.\nPHẦN B. ĐỀ KIỂM TRA\nPHẦN I. TRẮC NGHIỆM (7.0 điểm)\nCâu 1 (Nhận biết): Lệnh in?\n  A. input()\n  *B. print()\n  Giải thích: in ra';
const { redis, setH } = await import('./lib/store.js');
await redis('SET', 'lesson:cu', JSON.stringify({ text: all }));
await setH('lessons', 'cu', { id: 'cu', title: 'Cũ', published: true, classes: [] });
const c1 = await call('lesson', { id: 'cu', name: 'Nguyễn Văn An', cls: '12A1' });
assert.ok(!/\*B|print|PHẦN B/.test(JSON.stringify(c1.lesson)));
assert.equal(c1.lesson.count, 1); assert.equal(c1.waitLeft, 298);
const moi = await call('saveLesson', { token: t6, lesson: { title: 'Mới', text: all, html: '<p>Lý thuyết</p>', readMinutes: 0, published: true } });
const g = (await call('getLesson', { token: t6, id: moi.id })).lesson;
assert.equal(g.text, ''); assert.equal(g.quiz[0].ans, 1); assert.equal(g.points.mc, 7);
console.log('KIỂM TRA TỰ TÁCH CÂU HỎI ĐẠT');

// Đăng nhập một lần và phòng chờ
const { token: t7 } = await call('login', { password: 'matkhauthu1' });
assert.equal((await call('signin', { name: 'nguyễn văn an', cls: '12a1' })).name, 'Nguyễn Văn An');
assert.equal((await call('signin', { name: 'An', cls: '99Z' })).code, 400);
const pc = await call('saveExam', { token: t7, hold: true, exam: { title: 'PC', open: true, questions: p.questions } });
const who = { examId: pc.id, name: 'Nguyễn Văn An', cls: '12A1', device: 'device-wait1' };
const w = await call('start', who);
assert.equal(w.waiting, true); assert.equal(w.questions, undefined);
assert.equal((await call('results', { token: t7, id: pc.id })).queue.length, 1);
assert.equal((await call('ready', { ticket: w.ticket })).waiting, true);
assert.equal((await call('startNow', { id: pc.id })).code, 401);
await call('startNow', { token: t7, id: pc.id });
assert.equal((await call('ready', { ticket: w.ticket })).waiting, false);
assert.ok((await call('start', who)).questions);
const hen = await call('saveExam', { token: t7, hold: true, exam: { title: 'H', open: true, opensAt: Date.now() + 60000, questions: p.questions } });
assert.equal((await call('start', { ...who, examId: hen.id })).waiting, true);
const c0 = Date.now; Date.now = () => c0() + 61000;
assert.ok((await call('start', { ...who, examId: hen.id })).questions, 'đến giờ tự mở');
Date.now = c0;
console.log('KIỂM TRA ĐĂNG NHẬP VÀ PHÒNG CHỜ ĐẠT');

// Dòng "→ Giải thích chi tiết" không được dính vào phương án khi đang ôn tập; thống kê học tập
const { token: t8 } = await call('login', { password: 'matkhauthu1' });
const gt = 'PHẦN I. TRẮC NGHIỆM (7.0 điểm)\nCâu 1 (Nhận biết): Biểu mẫu là gì?\n  A. Công cụ nhập liệu\n  → Giải thích chi tiết: Biểu mẫu dùng để nhập dữ liệu.\n  *B. Giao diện\n  C. Báo cáo\n  D. Truy vấn';
const pg = parseExam(gt).questions[0];
assert.equal(pg.opts[0], 'Công cụ nhập liệu'); assert.equal(pg.explain, 'Biểu mẫu dùng để nhập dữ liệu.');
const cleaned = cleanQuiz([{ type: 'mc', q: 'Q', opts: ['A1\n→ Giải thích chi tiết: vì sao', 'B1'], ans: 1 }])[0];
assert.equal(cleaned.opts[0], 'A1'); assert.equal(cleaned.explain, 'vì sao');
const ls = await call('saveLesson', { token: t8, lesson: { title: 'TK', html: '<p>LT</p>', quiz: [{ type: 'mc', q: 'Q?', opts: ['A1\n→ Giải thích chi tiết: lộ', 'B1'], ans: 1 }], readMinutes: 0, grade: '10', program: 'coban', published: true } });
const dd = await call('lesson', { id: ls.id, name: 'Nguyễn Văn An', cls: '12A1' });
await call('reading', { ticket: dd.ticket });
const pq = await call('practice', { ticket: dd.ticket });
assert.ok(!/Giải thích|lộ/.test(JSON.stringify(pq.questions)), 'không lộ giải thích khi đang làm');
const a1 = await call('answer', { sheet: pq.sheet, answers: [] });
await call('answer', { sheet: pq.sheet, answers: [] });
assert.ok(/lộ/.test(JSON.stringify(a1.review)), 'nộp xong mới có giải thích');
const pq2 = await call('practice', { ticket: dd.ticket });
await call('answer', { sheet: pq2.sheet, answers: [] });
const stt = await call('lessonStats', { token: t8 });
const tr = stt.data[ls.id].tries['12a1|' + Object.keys(stt.seen).find(k => k.startsWith('12a1|')).split('|')[1]];
assert.equal(tr.length, 2, 'lần 1, lần 2; nộp trùng một phiếu chỉ tính một lần');
assert.ok(stt.data[ls.id].read && (await call('lessonStats', {})).code === 401);
assert.equal((await call('speed', { token: t8 })).region, 'máy cục bộ');
console.log('KIỂM TRA GIẢI THÍCH VÀ THỐNG KÊ HỌC TẬP ĐẠT');

// Chờ thi cùng / không chờ: bỏ chọn thì mở đề là vào thi ngay; chọn thì vào phòng chờ
const { token: t9 } = await call('login', { password: 'matkhauthu1' });
const nl = await call('saveExam', { token: t9, hold: true, exam: { title: 'KhongCho', open: true, lobby: false, questions: p.questions } });
const w9 = await call('start', { examId: nl.id, name: 'Nguyễn Văn An', cls: '12A1', device: 'device-nl1' });
assert.ok(w9.questions && !w9.waiting, 'không chờ: vào thi ngay');
assert.equal((await call('exams', { token: t9 })).exams?.find?.(e => e.id === nl.id)?.waiting ?? false, false);
const cl = await call('saveExam', { token: t9, hold: true, exam: { title: 'CoCho', open: true, lobby: true, questions: p.questions } });
assert.equal((await call('start', { examId: cl.id, name: 'Nguyễn Văn An', cls: '12A1', device: 'device-nl2' })).waiting, true);
await call('toggle', { token: t9, id: nl.id }); await call('toggle', { token: t9, id: nl.id });
assert.ok((await call('start', { examId: nl.id, name: 'Nguyễn Văn An', cls: '12A1', device: 'device-nl1' })).questions, 'mở lại vẫn không chờ');
console.log('KIỂM TRA CHỜ THI CÙNG ĐẠT');

// Nút "Thi luôn" / "Thi cùng" trên danh sách đề
const { token: t10 } = await call('login', { password: 'matkhauthu1' });
const nb = await call('saveExam', { token: t10, hold: true, exam: { title: 'Nut', open: false, questions: p.questions } });
await call('toggle', { token: t10, id: nb.id, how: 'now' });
assert.ok((await call('start', { examId: nb.id, name: 'Nguyễn Văn An', cls: '12A1', device: 'device-nb1' })).questions, 'Thi luôn: vào làm ngay');
const nc = await call('saveExam', { token: t10, hold: true, exam: { title: 'Nut2', open: false, questions: p.questions } });
await call('toggle', { token: t10, id: nc.id, how: 'together' });
const own = { examId: nc.id, name: 'Nguyễn Văn An', cls: '12A1', device: 'device-nb2' };
assert.equal((await call('start', own)).waiting, true, 'Thi cùng: vào phòng chờ');
await call('startNow', { token: t10, id: nc.id });
assert.ok((await call('start', own)).questions);
console.log('KIỂM TRA NÚT THI LUÔN VÀ THI CÙNG ĐẠT');

// Học AI: bài giảng PowerPoint (slide) + trắc nghiệm
const { token: t11 } = await call('login', { password: 'matkhauthu1' });
const ai = await call('saveLesson', { token: t11, lesson: { title: 'AI 1', topic: 'ai', html: '', slides: [{ title: 'AI là gì', body: 'Trí tuệ nhân tạo' }, { title: 'B', body: 'x' }], quiz: q5.questions, readMinutes: 1, published: true } });
const aih = await call('home', { cls: '12A1' });
assert.equal(aih.lessons.find(l => l.id === ai.id).topic, 'ai'); assert.equal(aih.lessons.find(l => l.id === ai.id).slideCount, 2);
const aid = await call('lesson', { id: ai.id, name: 'Nguyễn Văn An', cls: '12A1' });
assert.equal(aid.lesson.slides.length, 2); assert.equal(aid.lesson.quiz, undefined); assert.ok(aid.waitLeft > 0);
assert.equal((await call('practice', { ticket: aid.ticket })).code, 400, 'chưa đủ thời gian học thì chưa làm trắc nghiệm');
console.log('KIỂM TRA HỌC AI ĐẠT');

// Bài giảng trình chiếu nhúng
const { token: t12 } = await call('login', { password: 'matkhauthu1' });
const em = await call('saveLesson', { token: t12, lesson: { title: 'AI 2', topic: 'ai', embed: 'https://view.officeapps.live.com/op/embed.aspx?src=x', embedRaw: 'bai1.pptx', quiz: q5.questions, readMinutes: 1, published: true } });
const emd = await call('lesson', { id: em.id, name: 'Nguyễn Văn An', cls: '12A1' });
assert.ok(emd.lesson.embed.startsWith('https://view.officeapps')); assert.equal((await call('home', { cls: '12A1' })).lessons.find(l => l.id === em.id).deck, true);
const bad = await call('saveLesson', { token: t12, lesson: { title: 'AI 3', topic: 'ai', embed: 'javascript:alert(1)', published: true } });
assert.equal((await call('lesson', { id: bad.id, name: 'Nguyễn Văn An', cls: '12A1' })).lesson.embed, '');
console.log('KIỂM TRA BÀI GIẢNG NHÚNG ĐẠT');

// Phương án viết "A . nội dung" (có dấu cách trước dấu chấm)
const sp = parseExam('Câu 1 (Mức độ Nhận biết): Hỏi?\nA . một\n*B . hai\nC . ba\nD . bốn\nGiải thích: vì hai');
assert.equal(sp.errors.length, 0); assert.equal(sp.questions[0].opts[1], 'hai'); assert.equal(sp.questions[0].ans, 1);
console.log('KIỂM TRA PHƯƠNG ÁN "A ." ĐẠT');

// Sửa đáp án câu hỏi ôn tập: chấm lại bài đã làm, em đang làm dở vẫn nộp được
const { token: t13 } = await call('login', { password: 'matkhauthu1' });
const qz = [{ type: 'mc', q: 'Một?', opts: ['a', 'b', 'c', 'd'], ans: 0 }, { type: 'mc', q: 'Hai?', opts: ['a', 'b'], ans: 1 }];
const e1 = await call('saveLesson', { token: t13, lesson: { title: 'Sua', quiz: qz, readMinutes: 0, published: true } });
const e1d = await call('lesson', { id: e1.id, name: 'Nguyễn Văn An', cls: '12A1' });
const pa = await call('practice', { ticket: e1d.ticket });
const pb = await call('practice', { ticket: e1d.ticket });   // em thứ hai đang làm dở (phiếu cũ)
// đáp án đúng ban đầu: câu 1 = a (gốc 0), câu 2 = b (gốc 1); học sinh chọn theo nội dung
const pick = (p, by) => p.questions.map(q => q.opts.indexOf(by[q.q]));
await call('answer', { sheet: pa.sheet, answers: pick(pa, { 'Một?': 'a', 'Hai?': 'b' }) });
const lsAll = await call('lessons', { token: t13 });
const cur = (await call('getLesson', { token: t13, id: e1.id })).lesson ?? (await call('getLesson', { token: t13, id: e1.id }));
const q2 = cur.quiz.map(q => ({ ...q })); q2[0].ans = 2;      // sửa: đáp án câu 1 là c
const sv = await call('saveLesson', { token: t13, lesson: { ...cur, quiz: q2 } });
assert.equal(sv.regraded.total, 1); assert.equal(sv.regraded.changed, 1, 'điểm bài đã làm được chấm lại');
const ra = await call('answer', { sheet: pb.sheet, answers: pick(pb, { 'Một?': 'c', 'Hai?': 'b' }) });
assert.equal(ra.score, 10, 'phiếu cũ vẫn nộp được và chấm theo đáp án mới');
const stt2 = await call('lessonStats', { token: t13 });
assert.ok(Object.values(stt2.data[e1.id].tries).some(a => a.some(x => x.score === 5)), 'lần làm cũ còn 5 điểm sau khi đổi đáp án');
console.log('KIỂM TRA SỬA ĐÁP ÁN VÀ CHẤM LẠI ĐẠT');

// ---- Môn học gán cho lớp ----
{
  const T = (await call('login', { password: 'matkhauthu1' })).token;
  await call('saveClass', { token: T, cls: '11B', students: [{ code: 'B1', name: 'Lê Văn Cường' }, { code: 'B2', name: 'Phạm Văn Dũng' }, { code: 'B3', name: 'Võ Thị Em' }] });
  const lm = await call('saveLesson', { token: T, lesson: { title: 'Bài Toán', subject: 'Toán', text: 'x', published: true } });
  const ln = await call('saveLesson', { token: T, lesson: { title: 'Bài Tin', subject: 'Tin', text: 'x', published: true } });
  const toan = await call('saveExam', { token: T, exam: { title: 'Đề Toán', subject: 'Toán', questions: p.questions, open: true, classes: [], duration: 10, showAnswers: 'all' } });
  const who = { name: 'Nguyễn Văn An', cls: '12A1' };
  const h = await call('home', { cls: '12A1' });
  assert.ok(h.lessons.some(x => x.id === ln.id) && !h.lessons.some(x => x.id === lm.id), 'lớp chỉ thấy môn được gán');
  assert.ok(!h.exams.some(x => x.id === toan.id));
  assert.equal((await call('lesson', { id: lm.id, ...who })).code, 400, 'không vào được bài môn khác');
  assert.equal((await call('lesson', { id: ln.id, ...who })).code, 200);
  assert.equal((await call('start', { examId: toan.id, ...who, device: 'device-m001' })).code, 400, 'không thi được môn khác');
  assert.equal((await call('signin', { name: 'Lê Văn Cường', cls: '11B' })).code, 400, 'lớp chưa gán môn không đăng nhập được');
  assert.equal((await call('home', { cls: '11B' })).noSubject, true);
  const ov = await call('overview', { token: T });
  assert.ok(ov.catalog.includes('Toán') && ov.csubj['12A1'].includes('Tin'));
  await call('saveClassSubjects', { token: T, cls: '12A1', subjects: ['Tin', 'Toán'] });
  assert.equal((await call('lesson', { id: lm.id, ...who })).code, 200, 'gán thêm môn thì vào được');
  console.log('KIỂM TRA GÁN MÔN HỌC CHO LỚP ĐẠT');
}

// ---- Đề lập trình (máy chấm giả lập chạy python3 và g++ trên máy này) ----
{
  const { startMock } = await import('./tools/mockjudge.js');
  const mock = await startMock();
  const T = (await call('login', { password: 'matkhauthu1' })).token;
  await call('saveJudge', { token: T, url: mock.url });
  const tj = await call('testJudge', { token: T });
  assert.ok(tj.python && tj.cpp, 'máy chấm thử đạt');
  await call('saveClassSubjects', { token: T, cls: '12A1', subjects: ['Tin', 'Toán'] });
  const sumTests = [['1 2\n', '3\n'], ['10 20\n', '30\n'], ['-5 5\n', '0\n']].map(([i, o]) => ({ in: i, out: o }));
  const mk = await call('saveExam', { token: T, exam: { kind: 'code', title: 'Lập trình 1', subject: 'Tin', open: true, lobby: false, classes: ['12A1'], duration: 30, monitor: false, maxViolations: 2,
    problems: [
      { title: 'Tổng hai số', statement: 'Nhập a, b. In a + b.', langs: ['python', 'cpp'], samples: [{ in: '1 2', out: '3' }], tests: sumTests, timeLimit: 1, points: 5 },
      { title: 'Bình phương', statement: 'Nhập n. In n*n.', langs: ['python', 'cpp'], tests: [{ in: '3\n', out: '9\n' }, { in: '4\n', out: '16\n' }], timeLimit: 1, points: 5 }] } });
  assert.ok(mk.id, 'tạo đề lập trình ' + JSON.stringify(mk));
  const ge = await call('getExam', { token: T, id: mk.id });
  assert.equal(ge.exam.problems[0].tmeta.length, 3, 'giáo viên đọc lại được tóm tắt bộ test'); assert.equal((await call('getTests', { token: T, id: ge.exam.id, pid: ge.exam.problems[0].id })).tests.length, 3);
  // Đề bài dạng ảnh trang PDF và HTML Word
  const jpg = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
  const up = await call('uploadPage', { token: T, key: 'dockey12345', n: 0, data: jpg }); assert.equal(up.code, 200, JSON.stringify(up));
  assert.notEqual((await call('uploadPage', { token: T, key: 'dockey12345', n: 0, data: 'data:text/html;base64,AAAA' })).code, 200, 'chỉ nhận ảnh jpeg');
  const mk2 = await call('saveExam', { token: T, exam: { kind: 'code', title: 'Đề dạng PDF', subject: 'Tin', open: true, lobby: false, classes: ['12A1'], duration: 30, monitor: false, problems: [
    { title: 'A', statement: '', docKey: 'dockey12345', pages: 1, tests: [{ in: '1\n', out: '1\n' }] }, { title: 'B', statement: '', html: '<p>Đề <b>Word</b></p>', tests: [{ in: '1\n', out: '1\n' }] }] } });
  assert.ok(mk2.id, JSON.stringify(mk2));
  const st0 = await call('start', { examId: mk2.id, name: 'Trần Thị Bình', cls: '12A1', device: 'device-doc1' });
  assert.equal(st0.code, 200, JSON.stringify(st0)); assert.equal(st0.problems[0].pages, 1); assert.ok(st0.problems[1].html.includes('Word'));
  const dp = await call('docPage', { examId: mk2.id, attemptId: st0.attemptId, key: st0.key, pi: 0, n: 0 }); assert.equal(dp.data, jpg);
  assert.notEqual((await call('docPage', { examId: mk2.id, attemptId: st0.attemptId, key: st0.key, pi: 1, n: 0 })).code, 200);
  assert.notEqual((await call('docPage', { examId: mk2.id, attemptId: st0.attemptId, key: 'sai', pi: 0, n: 0 })).code, 200, 'phải có khoá bài làm');
  const who = { name: 'Nguyễn Văn An', cls: '12A1' };
  const st = await call('start', { examId: mk.id, ...who, device: 'device-code1' });
  assert.equal(st.code, 200, JSON.stringify(st));
  assert.equal(st.kind, 'code'); assert.equal(st.problems.length, 2);
  assert.ok(!JSON.stringify(st).includes('"tests"') && !JSON.stringify(st).includes('30\\n'), 'không lộ bộ test cho học sinh');
  const ids = { examId: mk.id, attemptId: st.attemptId, key: st.key };
  const r1 = await call('run', { ...ids, pi: 0, lang: 'python', code: 'a,b=map(int,input().split())\nprint(a+b)', stdin: '7 8' });
  assert.equal(r1.code, 200, JSON.stringify(r1)); assert.equal(r1.stdout.trim(), '15'); assert.equal(r1.verdict, 'OK');
  assert.equal((await call('run', { ...ids, pi: 0, lang: 'python', code: 'print(1)', stdin: '' })).code, 429, 'chạy dồn dập bị chặn');
  await new Promise(r => setTimeout(r, 2600));
  const r2 = await call('run', { ...ids, pi: 1, lang: 'cpp', code: 'int main(){ return', stdin: '' });
  assert.equal(r2.verdict, 'CE'); assert.ok(r2.compile.length > 0, 'báo lỗi biên dịch');
  const answers = [
    { lang: 'python', code: 'a,b=map(int,input().split())\nprint(a+b)' },
    { lang: 'cpp', code: '#include <iostream>\nint main(){long long n;std::cin>>n;std::cout<<n*n+(n==4?1:0)<<"\\n";}' }];
  assert.equal((await call('save', { ...ids, answers })).code, 200);
  const sub = await call('submit', { ...ids, answers });
  assert.equal(sub.code, 200, JSON.stringify(sub));
  assert.equal(sub.result.kind, 'code');
  assert.equal(sub.result.hidden, true); assert.ok(!('score' in sub.result) && !('detail' in sub.result), 'học sinh không thấy điểm');
  assert.equal((await call('gradeBg', ids)).code, 200); // chấm ngầm
  const rc1 = (await call("results", { token: T, id: mk.id })).rows.find(r => r.id === st.attemptId);
  assert.equal(rc1.score, 7.5, 'bài 1 đủ 3/3 (5 điểm), bài 2 được 1/2 (2.5 điểm) → 7.5'); assert.ok(!rc1.pending);
  assert.ok(!/"(in|out|tests|fails)"/.test(JSON.stringify(sub.result)), 'kết quả không lộ dữ liệu test');
  assert.equal((await call('run', { ...ids, pi: 0, lang: 'python', code: 'print(1)' })).code, 400, 'đã nộp thì không chạy thử nữa');
  // Học sinh khác: vòng lặp vô hạn bị TLE, bài bỏ trống
  const st2 = await call('start', { examId: mk.id, name: 'Trần Thị Bình', cls: '12A1', device: 'device-code2' });
  const ids2 = { examId: mk.id, attemptId: st2.attemptId, key: st2.key };
  const sub2 = await call('submit', { ...ids2, answers: [{ lang: 'python', code: 'while True: pass' }, null] });
  await call('gradeBg', ids2);
  const pp2 = await call('papers', { token: T, id: mk.id, attemptIds: [st2.attemptId] });
  const rc2 = (await call("results", { token: T, id: mk.id })).rows.find(r => r.id === st2.attemptId); assert.equal(rc2.score, 0);
  // Nộp riêng từng bài rồi chọn bài tiếp theo
  const mk3 = await call('saveExam', { token: T, exam: { kind: 'code', title: 'Nhiều bài', subject: 'Tin', open: true, lobby: false, classes: ['11B'], duration: 30, monitor: false, problems: [
    { title: 'A', statement: 'x', points: 6, tests: [{ in: '1 2\n', out: '3\n' }] }, { title: 'B', statement: 'y', points: 4, tests: [{ in: '3\n', out: '9\n' }] }] } });
  await call('saveClassSubjects', { token: T, cls: '11B', subjects: ['Tin'] });
  const s3 = await call('start', { examId: mk3.id, name: 'Lê Văn Cường', cls: '11B', device: 'device-m3' }); assert.equal(s3.code, 200, JSON.stringify(s3));
  const i3 = { examId: mk3.id, attemptId: s3.attemptId, key: s3.key };
  const sp = await call('submitProblem', { ...i3, pi: 0, lang: 'python', code: 'print(0)' }); assert.deepEqual(sp.submitted, [0]);
  const sp2 = await call('submitProblem', { ...i3, pi: 0, lang: 'python', code: 'a,b=map(int,input().split())\nprint(a+b)' }); assert.equal(sp2.code, 200, 'lưu rồi vẫn sửa và lưu lại được');
  assert.deepEqual((await call('resume', i3)).submitted, [0]);
  assert.equal((await call('results', { token: T, id: mk3.id })).rows[0].submittedAt || 0, 0, 'lưu bài chưa phải là nộp');
  const fin3 = await call('submit', { ...i3, answers: [{ lang: 'python', code: 'a,b=map(int,input().split())\nprint(a+b)' }, { lang: 'python', code: 'print(int(input())**2)' }] });
  assert.equal(fin3.result.hidden, true); await call('gradeBg', i3);
  const rc3 = (await call('results', { token: T, id: mk3.id })).rows[0]; assert.equal(rc3.score, 10, 'bài 1 (6) + bài 2 (4) = 10');
  assert.notEqual((await call('submitProblem', { ...i3, pi: 0, lang: 'python', code: 'print(0)' })).code, 200, 'đã kết thúc thì không lưu nữa');
  await call('deleteExam', { token: T, id: mk3.id }).catch(() => {});
  // "Nộp bài này": chấm ngay từng bài, bảng xếp hạng trong lúc thi, dùng lại kết quả khi kết thúc, 3 bộ dữ liệu chạy thử
  const mkq = await call('saveExam', { token: T, exam: { kind: 'code', title: 'Nộp từng bài', subject: 'Tin', open: true, lobby: false, classes: ['11B'], duration: 30, monitor: false, publish: true, problems: [
    { title: 'A', statement: 'x', points: 6, tests: [{ in: '1 2\n', out: '3\n' }, { in: '4 5\n', out: '9\n' }] }, { title: 'B', statement: 'y', points: 4, tests: [{ in: '3\n', out: '9\n' }] }] } });
  const sq4 = await call('start', { examId: mkq.id, name: 'Phạm Văn Dũng', cls: '11B', device: 'device-m4' }), iq4 = { examId: mkq.id, attemptId: sq4.attemptId, key: sq4.key };
  const sq5 = await call('start', { examId: mkq.id, name: 'Võ Thị Em', cls: '11B', device: 'device-m5' }), iq5 = { examId: mkq.id, attemptId: sq5.attemptId, key: sq5.key };
  assert.equal(sq4.code, 200, JSON.stringify(sq4)); assert.equal(sq5.code, 200, JSON.stringify(sq5));
  const lb0 = await call('liveBoard', iq4); assert.equal(lb0.code, 200, JSON.stringify(lb0)); assert.equal(lb0.rows.length, 0, 'chưa ai nộp thì bảng trống');
  const good = 'a,b=map(int,input().split())\nprint(a+b)';
  const go = await call('gradeOne', { ...iq4, pi: 0, lang: 'python', code: 'a,b=map(int,input().split())\nprint(a+b+1)' });
  assert.equal(go.code, 200, JSON.stringify(go)); assert.equal(go.detail.passed, 0); assert.equal(go.score, 0); assert.ok(!('fails' in go.detail) || !go.detail.fails, 'không lộ test');
  assert.equal((await call('gradeOne', { ...iq4, pi: 0, lang: 'python', code: good })).code, 429, 'nộp dồn dập bị chặn vài giây');
  assert.equal((await call('run', { ...iq4, pi: 0, lang: 'python', code: 'print(7)', stdins: ['', 'x', ''] })).results.length, 3, 'chạy 3 bộ dữ liệu một lượt');
  const goq5 = await call('gradeOne', { ...iq5, pi: 1, lang: 'python', code: 'print(int(input())**2)' }); assert.equal(goq5.score, 4);
  const lb = await call('liveBoard', iq4); assert.equal(lb.rows.length, 2); assert.equal(lb.rows.find(r => r.id === sq5.attemptId).score, 4);
  const sq5fin = await call('submit', { ...iq5, answers: [null, { lang: 'python', code: 'print(int(input())**2)' }] }); assert.equal(sq5fin.code, 200);
  await call('gradeBg', iq5);
  assert.equal((await call('results', { token: T, id: mkq.id })).rows.find(r => r.id === sq5.attemptId).score, 4, 'kết quả nộp từng bài được dùng lại');
  const rsq = await call('results', { token: T, id: mkq.id }); assert.deepEqual(rsq.probs.map(p => p.max), [6, 4]);
  assert.deepEqual(rsq.rows.find(r => r.id === sq5.attemptId).pscores, [0, 4], 'điểm từng bài');
  assert.deepEqual(rsq.rows.find(r => r.id === sq4.attemptId).pscores, [0, null], 'bài đã nộp tạm cũng có điểm');
  // Học sinh đang làm đã "Nộp bài này": giáo viên thấy điểm tạm và số test ngay
  const rq4 = rsq.rows.find(r => r.id === sq4.attemptId); assert.equal(rq4.provScore, 0); assert.ok(rq4.bad > 0 && rq4.ok === 0, 'test đúng/sai tạm tính');
  const rkT = await call('submissions', { token: T, id: mkq.id }), rkS = await call('board', iq5);
  assert.deepEqual(rkT.rank.map(r => [r.id, r.score, r.ok, r.bad, r.done]).sort(), rkS.rows.map(r => [r.id, r.score, r.ok, r.bad, r.done]).sort(), 'bảng xếp hạng phòng thi và giáo viên phải giống nhau');
  assert.equal(rkT.max, rkS.max); assert.equal(rkT.rows.length, rkS.subs.length);
  // Chuyển tab thì thu bài ngay (khi giáo viên bật), rời màn hình thường vẫn tính theo số lần
  const mkt = await call('saveExam', { token: T, exam: { kind: 'code', title: 'Thu bài khi chuyển tab', subject: 'Tin', open: true, lobby: false, classes: ['11B'], duration: 30, monitor: false, maxViolations: 5, tabKick: true, problems: [{ title: 'A', statement: 'x', points: 10, tests: [{ in: '1\n', out: '1\n' }] }] } });
  const stk = await call('start', { examId: mkt.id, name: 'Phạm Văn Dũng', cls: '11B', device: 'device-tab1' }), idk = { examId: mkt.id, attemptId: stk.attemptId, key: stk.key };
  assert.equal(stk.tabKick, true);
  const e1 = await call('event', { ...idk, answers: [] }); assert.ok(!e1.result && e1.violations === 1, 'rời màn hình thường chưa thu bài');
  const e2 = await call('event', { ...idk, answers: [], tab: true }); assert.ok(e2.result, 'chuyển tab thì thu bài ngay');
  // Đếm thời gian rời màn hình và số lần cho thi lại
  const stk2 = await call('start', { examId: mkt.id, name: 'Võ Thị Em', cls: '11B', device: 'device-tab2' }), idk2 = { examId: mkt.id, attemptId: stk2.attemptId, key: stk2.key };
  assert.equal((await call('away', { ...idk2, ms: 7000 })).code, 200); await call('away', { ...idk2, ms: 3000 }); await call('away', { ...idk2, ms: 200 });
  let rk = (await call('results', { token: T, id: mkt.id })).rows.find(r => r.id === stk2.attemptId); assert.equal(rk.awayMs, 10000, 'cộng dồn thời gian rời'); assert.equal(rk.retakes, 0);
  await call('allowRetake', { token: T, id: mkt.id, attemptId: stk2.attemptId });
  const stk3 = await call('start', { examId: mkt.id, name: 'Võ Thị Em', cls: '11B', device: 'device-tab2' });
  rk = (await call('results', { token: T, id: mkt.id })).rows.find(r => r.id === stk3.attemptId); assert.equal(rk.retakes, 1, 'đếm lần thi lại'); assert.equal(rk.awayMs, 0);
  // Thi lại: giữ code lần trước; bài đã "Nộp bài này" bị khoá, bài chỉ "Lưu" vẫn làm tiếp
  const mkr = await call('saveExam', { token: T, exam: { kind: 'code', title: 'Thi lại giữ code', subject: 'Tin', open: true, lobby: false, classes: ['11B'], duration: 30, monitor: false, problems: [
    { title: 'A', statement: 'x', points: 5, tests: [{ in: '3\n', out: '9\n' }] }, { title: 'B', statement: 'y', points: 5, tests: [{ in: '2\n', out: '4\n' }] }] } });
  const str1 = await call('start', { examId: mkr.id, name: 'Phạm Văn Dũng', cls: '11B', device: 'device-rk1' }), idr1 = { examId: mkr.id, attemptId: str1.attemptId, key: str1.key };
  const codeA = 'print(int(input())**2)', codeB = 'print(1)';
  assert.equal((await call('gradeOne', { ...idr1, pi: 0, lang: 'python', code: codeA })).code, 200);
  assert.equal((await call('submitProblem', { ...idr1, pi: 1, lang: 'python', code: codeB })).code, 200);
  await call('save', { ...idr1, answers: [{ lang: 'python', code: codeA }, { lang: 'python', code: codeB }] });
  await call('allowRetake', { token: T, id: mkr.id, attemptId: str1.attemptId });
  const str2 = await call('start', { examId: mkr.id, name: 'Phạm Văn Dũng', cls: '11B', device: 'device-rk1' }), idr2 = { examId: mkr.id, attemptId: str2.attemptId, key: str2.key };
  assert.equal(str2.code, 200, JSON.stringify(str2)); assert.deepEqual(str2.locked, [0], 'bài đã nộp bị khoá');
  const rsr2 = await call("resume", idr2); assert.deepEqual(rsr2.answers.map(a => a?.code), [codeA, codeB], 'code lần trước không mất');
  assert.notEqual((await call('submitProblem', { ...idr2, pi: 0, lang: 'python', code: 'print(0)' })).code, 200, 'bài đã nộp không nộp lại');
  assert.notEqual((await call('gradeOne', { ...idr2, pi: 0, lang: 'python', code: 'print(0)' })).code, 200);
  assert.equal((await call('submitProblem', { ...idr2, pi: 1, lang: 'python', code: 'print(int(input())**2)' })).code, 200, 'bài chỉ lưu vẫn sửa được');
  await call('save', { ...idr2, answers: [{ lang: 'python', code: 'print(0)' }, { lang: 'python', code: 'print(int(input())**2)' }] });
  assert.equal((await call('resume', idr2)).answers[0].code, codeA, 'lưu không đè bài đã khoá');
  const fr = await call('submit', { ...idr2, answers: [{ lang: 'python', code: 'print(0)' }, { lang: 'python', code: 'print(int(input())**2)' }] }); assert.equal(fr.code, 200, JSON.stringify(fr));
  await call('gradeBg', idr2);
  assert.equal((await call('results', { token: T, id: mkr.id })).rows.find(r => r.id === str2.attemptId).score, 10, 'chấm bằng code đã khoá của lần trước');
  // Chụp ảnh màn hình đã tắt: gửi ảnh lên cũng không lưu
  assert.equal((await call('snapshot', { ...idr2, image: 'data:image/jpeg;base64,AAAA' })).want, false);
  assert.equal((await call('snapshots', { token: T, id: mkr.id, ids: [str2.attemptId] })).images[str2.attemptId], null);
  await call('deleteExam', { token: T, id: mkr.id }).catch(() => {});
  await call('deleteExam', { token: T, id: mkt.id }).catch(() => {});
  await call('deleteExam', { token: T, id: mkq.id }).catch(() => {});
  // Xem lại bài, xem code của bạn, nộp lại sau khi hết giờ
  const mk4 = await call('saveExam', { token: T, exam: { kind: 'code', title: 'Chia sẻ', subject: 'Tin', open: true, lobby: false, classes: ['11B', '12A1'], duration: 30, monitor: false, shareCode: true, allowRedo: true, problems: [
    { title: 'A', statement: 'x', points: 10, tests: [{ in: '3\n', out: '9\n' }, { in: '4\n', out: '16\n' }] }] } });
  const s4 = await call('start', { examId: mk4.id, name: 'Lê Văn Cường', cls: '11B', device: 'device-m4' }); assert.equal(s4.code, 200, JSON.stringify(s4));
  const i4 = { examId: mk4.id, attemptId: s4.attemptId, key: s4.key };
  await call('submit', { ...i4, answers: [{ lang: 'python', code: 'print(0)' }] });
  assert.ok((await call('mine', i4)).problems[0].code.includes('print(0)'), 'xem lại bài của mình');
  let ai = await call('afterInfo', i4); assert.equal(ai.share, false); assert.equal(ai.redo, false, 'chưa hết giờ thì chưa nộp lại/xem code');
  assert.notEqual((await call('codeList', i4)).code, 200); assert.notEqual((await call('redoSubmit', { ...i4, answers: [] })).code, 200);
  await call('toggleOpen', { token: T, id: mk4.id, open: false }).catch(() => {}); 
  const ex4 = await call('getExam', { token: T, id: mk4.id });
  await call('saveExam', { token: T, exam: { ...ex4.exam, open: false } });
  ai = await call('afterInfo', i4); assert.equal(ai.share, true); assert.equal(ai.redo, true, 'hết giờ thì được');
  await call('gradeBg', i4);
  const rd = await call('redoSubmit', { ...i4, answers: [{ lang: 'python', code: 'print(int(input())**2)' }] });
  assert.equal(rd.score, 10); assert.equal(rd.official, false);
  const off = (await call('results', { token: T, id: mk4.id })).rows[0]; assert.equal(off.score, 0, 'nộp lại không đổi điểm chính thức');
  assert.equal((await call('papers', { token: T, id: mk4.id, attemptIds: [s4.attemptId] })).papers[0].redos.length, 1);
  // Bảng "Kết quả làm bài" và test sai
  const mk5 = await call('saveExam', { token: T, exam: { kind: 'code', title: 'Công bố', subject: 'Tin', open: true, lobby: false, classes: ['11B'], duration: 30, monitor: false, publish: true, showTests: true, problems: [
    { title: 'A', statement: 'x', points: 10, tests: [{ in: '3\n', out: '9\n' }, { in: '4\n', out: '16\n' }] }] } });
  const s5 = await call('start', { examId: mk5.id, name: 'Lê Văn Cường', cls: '11B', device: 'device-m5' }); const i5 = { examId: mk5.id, attemptId: s5.attemptId, key: s5.key };
  await call('submit', { ...i5, answers: [{ lang: 'python', code: 'n=int(input())\nprint(n*n if n==3 else 0)' }] }); await call('gradeBg', i5);
  const bd = await call('board', i5);
  assert.equal(bd.published, true); assert.equal(bd.rows[0].ok, 1); assert.equal(bd.rows[0].bad, 1); assert.equal(bd.mine.score, 5);
  assert.equal(bd.mine.detail[0].fails[0].in, '4\n'); assert.equal(bd.mine.detail[0].fails[0].out, '16\n');
  const noShow = await call('saveExam', { token: T, exam: { ...(await call('getExam', { token: T, id: mk5.id })).exam, showTests: false } });
  assert.ok(!('fails' in (await call('board', i5)).mine.detail[0]), 'không cho xem test thì không lộ test');
  await call('saveExam', { token: T, exam: { ...(await call('getExam', { token: T, id: mk5.id })).exam, publish: false } });
  assert.equal((await call('board', i5)).published, false);
  const bd2 = await call('saveExam', { token: T, exam: { ...(await call('getExam', { token: T, id: mk5.id })).exam, publish: true, showTests: true } });
  const sb = await call('board', i5); assert.equal(sb.subs.length, 1); assert.equal(sb.subs[0].v, 'WA'); assert.equal(sb.subs[0].score, 5); assert.equal(sb.subs[0].max, 10);
  const sd = await call('subDetail', { ...i5, target: s5.attemptId, pi: 0 }); assert.ok(sd.code.includes('n*n')); assert.equal(sd.fails[0].k, 2);
  const tsub = await call('submissions', { token: T, id: mk5.id }); assert.equal(tsub.rows.length, 1);
  assert.notEqual((await call('subDetail', { ...i5, target: 'khongco', pi: 0 })).code, 200, 'xem code bạn khi chưa cho phép');
  // Đề 5 bài, mỗi bài bộ test hàng trăm KB: tải riêng từng bài rồi lưu đề
  const big = Array.from({ length: 20 }, (_, k) => ({ in: String(k + 1) + '\n' + 'x'.repeat(12000) + '\n', out: String((k + 1) ** 2) + '\n' }));
  const pr5 = [];
  for (let i = 0; i < 5; i++) {
    const key = 'bigkey' + i + 'abcd', up5 = await call('putTests', { token: T, key, tests: big }); assert.equal(up5.code, 200, JSON.stringify(up5).slice(0, 120));
    pr5.push({ title: 'Bài ' + (i + 1), statement: 'đề', points: 2, tk: key });
  }
  const mk7 = await call('saveExam', { token: T, exam: { kind: 'code', title: 'Năm bài', subject: 'Tin', open: true, classes: [], duration: 30, problems: pr5 } }); assert.ok(mk7.id, JSON.stringify(mk7).slice(0, 200));
  const g7 = await call('getExam', { token: T, id: mk7.id }); assert.equal(g7.exam.problems.length, 5); assert.equal(g7.exam.problems[4].tmeta.length, 20); assert.equal(g7.exam.problems[4].tests, undefined); assert.equal((await call('getTests', { token: T, id: mk7.id, pid: g7.exam.problems[4].id })).tests.length, 20);
  assert.notEqual((await call('putTests', { token: T, key: 'toolargekey1', tests: Array.from({ length: 100 }, () => ({ in: randomBytes(9000).toString('hex'), out: '1' })) })).code, 200, 'một bài quá lớn thì báo');
  assert.notEqual((await call('saveExam', { token: T, exam: { kind: 'code', title: 'Lỗi', subject: 'Tin', problems: [{ title: 'A', statement: 'x', tk: 'chuatailen123' }] } })).code, 200, 'khoá test chưa tải lên thì báo');
  // Đề ôn tập lập trình: nộp nhiều lần, chấm ngay
  const mk6 = await call('saveExam', { token: T, exam: { kind: 'code', mode: 'practice', title: 'Ôn tập code', subject: 'Tin', open: true, classes: [], duration: 30, showTests: true, problems: [
    { title: 'A', statement: 'x', points: 10, tests: [{ in: '3\n', out: '9\n' }] }] } });
  const s6 = await call('start', { examId: mk6.id, name: 'Lê Văn Cường', cls: '11B', device: 'device-m6' }); assert.equal(s6.code, 200, JSON.stringify(s6)); assert.equal(s6.mode, 'practice');
  const i6 = { examId: mk6.id, attemptId: s6.attemptId, key: s6.key };
  const p1 = await call('redoSubmit', { ...i6, answers: [{ lang: 'python', code: 'print(1)' }] }); assert.equal(p1.score, 0); assert.equal(p1.detail[0].fails[0].out, '9\n');
  await new Promise(r => setTimeout(r, 4100));
  const p2 = await call('redoSubmit', { ...i6, answers: [{ lang: 'python', code: 'print(int(input())**2)' }] }); assert.equal(p2.score, 10);
  // Giáo viên: kết quả, xem bài, thu bài chờ chấm
  const rs = await call('results', { token: T, id: mk.id });
  assert.equal(rs.rows.length, 2);
  const pp = await call('papers', { token: T, id: mk.id, attemptIds: [st.attemptId] });
  assert.equal(pp.kind, 'code'); assert.ok(pp.papers[0].problems[0].code.includes('print(a+b)'));
  await call('editResult', { token: T, id: mk.id, attemptId: st2.attemptId, score: 4, note: 'Chấm tay' });
  const st3 = await call('start', { examId: mk.id, name: 'Lê Văn Cường', cls: '12A1', device: 'device-code3' }).catch(() => null);
  // Lê Văn Cường không thuộc 12A1 trong dữ liệu thử nên bỏ qua; thử thu bài chờ chấm bằng học sinh khác của lớp 11B
  await call('saveClassSubjects', { token: T, cls: '11B', subjects: ['Tin'] });
  await call('saveExam', { token: T, exam: { id: mk.id, kind: 'code', title: 'Lập trình 1', subject: 'Tin', open: true, lobby: false, classes: ['12A1', '11B'], duration: 30, problems: ge.exam.problems } });
  const st4 = await call('start', { examId: mk.id, name: 'Lê Văn Cường', cls: '11B', device: 'device-code4' });
  assert.equal(st4.code, 200, JSON.stringify(st4));
  await call('save', { examId: mk.id, attemptId: st4.attemptId, key: st4.key, answers: [{ lang: 'python', code: 'a,b=map(int,input().split())\nprint(a+b)' }, null] });
  await call('forceSubmit', { token: T, id: mk.id, attemptId: st4.attemptId });
  const rs2 = await call('results', { token: T, id: mk.id });
  assert.ok(rs2.rows.find(r => r.id === st4.attemptId).pending, 'thu bài thì chờ chấm');
  // Máy chấm hỏng: bài vẫn "chờ chấm", có ghi lý do và không làm hỏng dữ liệu; khi máy chấm tốt lại thì tự chấm được
  await call('saveJudge', { token: T, url: 'http://127.0.0.1:1' });
  const gbad = await call('gradeCode', { token: T, id: mk.id });
  assert.equal(gbad.failed, 1); assert.ok(gbad.left >= 1 && gbad.err, 'báo lỗi máy chấm');
  const rbad = (await call('results', { token: T, id: mk.id })).rows.find(r => r.id === st4.attemptId);
  assert.ok(rbad.pending && rbad.gradeErr, 'giữ chờ chấm và ghi lý do');
  await call('saveJudge', { token: T, url: mock.url });
  const gc = await call('gradeCode', { token: T, id: mk.id });
  assert.equal(gc.done, 1);
  const rs3 = await call('results', { token: T, id: mk.id });
  assert.equal(rs3.rows.find(r => r.id === st4.attemptId).score, 5, 'chấm bù: bài 1 đủ, bài 2 trống → 5 điểm');
  const rg = await call('gradeCode', { token: T, id: mk.id, all: true, rev: 'r1' });
  assert.equal(rg.left + rg.done >= 2, true);
  // Đổi máy chấm sang địa chỉ sai: học sinh nộp bài báo lỗi để thử lại, bài làm không mất
  await call('saveJudge', { token: T, url: 'http://127.0.0.1:9' });
  const st5 = await call('start', { examId: mk.id, name: 'Lê Văn Cường', cls: '11B', device: 'device-code9' });
  assert.equal(st5.code, 400, 'một học sinh chỉ vào thi một lần');
  mock.close();
  console.log('KIỂM TRA ĐỀ LẬP TRÌNH ĐẠT');
}

// ---- Nhập xuất qua tệp và qua bàn phím ----
{
  const { startMock } = await import('./tools/mockjudge.js');
  const { runOne, gradeProblem } = await import('./lib/judge.js');
  const mock = await startMock(); const cfg = { url: mock.url, key: '' };
  const io = { in: 'COIN.INP', out: 'COIN.OUT' };
  const progs = {
    python: {
      stdin: 'n=int(input())\nprint(n*2)',
      stdin_buffer: 'import sys\nn=int(sys.stdin.buffer.readline())\nsys.stdout.write(str(n*2)+"\\n")',
      file: 'f=open("COIN.INP");n=int(f.readline());g=open("COIN.OUT","w");g.write(str(n*2)+"\\n")',
      both: 'n=int(open("COIN.INP").read());print("debug");open("COIN.OUT","w").write(str(n*2)+"\\n")'
    },
    cpp: {
      stdin: '#include <bits/stdc++.h>\nusing namespace std;\nint main(){long long n;cin>>n;cout<<n*2<<"\\n";}',
      fast: '#include <bits/stdc++.h>\nint main(){std::ios::sync_with_stdio(false);std::cin.tie(0);long long n;std::cin>>n;std::cout<<n*2<<"\\n";}',
      freopen: '#include <cstdio>\nint main(){freopen("COIN.INP","r",stdin);freopen("COIN.OUT","w",stdout);long long n;scanf("%lld",&n);printf("%lld\\n",n*2);}',
      stream: '#include <fstream>\nusing namespace std;\nint main(){ifstream f("COIN.INP");ofstream g("COIN.OUT");long long n;f>>n;g<<n*2<<"\\n";}'
    }
  };
  const prob = { tests: [{ in: '21\n', out: '42\n' }, { in: '5\n', out: '10\n' }], timeLimit: 2, fileIn: io.in, fileOut: io.out };
  for (const [lang, set] of Object.entries(progs)) for (const [name, code] of Object.entries(set)) {
    const g = await gradeProblem(cfg, prob, lang, code);
    assert.equal(g.passed, 2, `${lang}/${name} phải đạt 2/2: ${JSON.stringify(g.tests)}`);
  }
  // Đề không dùng tệp: không bọc mã, vẫn chấm bình thường
  const plain = await gradeProblem(cfg, { ...prob, fileIn: '', fileOut: '' }, 'cpp', progs.cpp.stdin);
  assert.equal(plain.passed, 2);
  // Lỗi biên dịch vẫn báo đúng dòng của học sinh, lỗi chạy Python hiện đúng dòng
  const ce = await runOne(cfg, { lang: 'cpp', code: 'int main(){\n  int x = ;\n}', io });
  assert.equal(ce.verdict, 'CE'); assert.ok(/main\.cpp:2/.test(ce.compile) || /:2:/.test(ce.compile), 'báo đúng dòng 2: ' + ce.compile.slice(0, 200));
  const re = await runOne(cfg, { lang: 'python', code: 'print(1)\nx = 1/0', stdin: '', io });
  assert.equal(re.verdict, 'RE'); assert.ok(/line 2/.test(re.stderr));
  mock.close();
  console.log('KIỂM TRA NHẬP XUẤT QUA TỆP ĐẠT');
}

{
  // TÀI KHOẢN GIÁO VIÊN THEO LỚP, ĐỔI MẬT KHẨU, TẢI BỘ TEST LỚN THEO MẢNH
  const { gzipSync } = await import('node:zlib');
  const { token: A } = await call('login', { password: 'matkhauthu1' });
  await call('saveClass', { token: A, cls: 'TA1', students: [{ code: 'A1', name: 'An Một' }] });
  await call('saveClass', { token: A, cls: 'TB1', students: [{ code: 'B1', name: 'Bình Một' }] });
  assert.equal((await call('saveTeacher', { token: A, user: 'co.lan', name: 'Cô Lan', password: 'matkhaulan1', classes: ['TA1'] })).code, 200);
  assert.notEqual((await call('saveTeacher', { token: A, user: 'admin', name: 'x', password: 'matkhaulan1', classes: [] })).code, 200, 'không dùng tên admin');
  assert.equal((await call('login', { user: 'co.lan', password: 'sai-mat-khau' })).code, 401);
  const L = await call('login', { user: 'co.lan', password: 'matkhaulan1' }); assert.equal(L.code, 200); const TL = L.token;
  const ov = await call('overview', { token: TL }); assert.deepEqual(Object.keys(ov.classes), ['TA1']); assert.equal(ov.admin, false);
  assert.equal((await call('listTeachers', { token: TL })).code, 403, 'giáo viên không quản lý tài khoản');
  assert.equal((await call('deleteClass', { token: TL, cls: 'TA1' })).code, 403);
  assert.equal((await call('saveClass', { token: TL, cls: 'TB1', students: [{ code: 'x', name: 'Lạ' }] })).code, 403, 'không sửa lớp khác');
  assert.equal((await call('saveExam', { token: TL, exam: { title: 'Của lớp B', questions: p.questions, classes: ['TB1'], duration: 10, points: { mc: .25, tf: 1, sa: .25 } } })).code, 403);
  assert.equal((await call('saveExam', { token: TL, exam: { title: 'Không chọn lớp', questions: p.questions, classes: [], duration: 10, points: { mc: .25, tf: 1, sa: .25 } } })).code, 403);
  const mine = await call('saveExam', { token: TL, exam: { title: 'Của lớp A', questions: p.questions, classes: ['TA1'], duration: 10, points: { mc: .25, tf: 1, sa: .25 } } }); assert.equal(mine.code, 200);
  const other = await call('saveExam', { token: A, exam: { title: 'Của lớp B', questions: p.questions, classes: ['TB1'], duration: 10, points: { mc: .25, tf: 1, sa: .25 } } });
  const ov2 = await call('overview', { token: TL }); assert.deepEqual(ov2.exams.map(e => e.title), ['Của lớp A']);
  assert.equal((await call('results', { token: TL, id: other.id })).code, 403, 'không xem kết quả lớp khác');
  assert.equal((await call('results', { token: TL, id: mine.id })).code, 200);
  // Đổi mật khẩu
  assert.equal((await call('changePassword', { token: TL, old: 'sai', neu: 'matkhaumoi1' })).code, 400);
  assert.equal((await call('changePassword', { token: TL, old: 'matkhaulan1', neu: 'matkhaumoi1' })).code, 200);
  assert.equal((await call('login', { user: 'co.lan', password: 'matkhaulan1' })).code, 401);
  assert.equal((await call('login', { user: 'co.lan', password: 'matkhaumoi1' })).code, 200);
  // Khoá tài khoản thì token cũ hết hiệu lực
  await call('saveTeacher', { token: A, user: 'co.lan', name: 'Cô Lan', classes: ['TA1'], active: false });
  assert.equal((await call('overview', { token: TL })).code, 401);
  // Quản trị đổi mật khẩu trong trình duyệt
  assert.equal((await call('changePassword', { token: A, old: 'matkhauthu1', neu: 'Mk-test-pass-77' })).code, 200);
  assert.equal((await call('login', { password: 'matkhauthu1' })).code, 401);
  const A2 = (await call('login', { password: 'Mk-test-pass-77' })).token; assert.ok(A2);
  assert.equal((await call('changePassword', { token: A2, old: 'Mk-test-pass-77', neu: 'matkhauthu1' })).code, 200);
  // Bộ test lớn theo mảnh
  const big = Array.from({ length: 30 }, (_, i) => ({ in: randomBytes(60000).toString('base64'), out: String(i), w: 1 }));
  const b64 = gzipSync(JSON.stringify(big)).toString('base64'); assert.ok(b64.length > 1000000, 'lớn hơn 1 MB sau khi nén');
  const A3 = (await call('login', { password: 'matkhauthu1' })).token, n = Math.ceil(b64.length / 700000);
  await Promise.all(Array.from({ length: n }, (_, i) => call('putTestPart', { token: A3, key: 'bigkey001', i, data: b64.slice(i * 700000, (i + 1) * 700000) })));
  const cm = await call('commitTests', { token: A3, key: 'bigkey001', n, tmeta: big.map(q => [1, 1, 1]) }); assert.equal(cm.code, 200); assert.equal(cm.tmeta.length, 30);
  const mkB = await call('saveExam', { token: A3, exam: { kind: 'code', title: 'Test lớn', classes: ['TA1'], duration: 10, problems: [{ title: 'A', statement: 'đề', tk: 'bigkey001', tmeta: cm.tmeta, langs: ['python'] }] } });
  assert.equal(mkB.code, 200, JSON.stringify(mkB));
  const gt = await call('getTests', { token: A3, id: mkB.id, pid: (await call('getExam', { token: A3, id: mkB.id })).exam.problems[0].id }); assert.equal(gt.tests.length, 30); assert.equal(gt.tests[29].out, '29');
  await call('deleteExam', { token: A3, id: mkB.id });
  console.log('KIỂM TRA TÀI KHOẢN GIÁO VIÊN, ĐỔI MẬT KHẨU, TEST LỚN THEO MẢNH ĐẠT');
}

{
  // MÁY CHẤM BẬN / LỖI: tự thử lại và chuyển sang máy dự phòng, không bao giờ chấm sai vì lỗi máy chấm
  const { startMock } = await import('./tools/mockjudge.js');
  const { runOne, runMany } = await import('./lib/judge.js');
  const deadM = await startMock({ dead: true }), flakyM = await startMock({ flaky: 0.5 }), goodM = await startMock();
  const cfg = { url: deadM.url, urls: [deadM.url, goodM.url], ids: {}, fast: false };
  const r1 = await runOne(cfg, { lang: 'python', code: 'print(2+3)' }); assert.equal(r1.stdout.trim(), '5', 'chuyển sang máy dự phòng');
  const cfg2 = { url: flakyM.url, urls: [flakyM.url], ids: {} };
  const many = await runMany(cfg2, { lang: 'python', code: 'print(int(input())*2)', inputs: Array.from({ length: 25 }, (_, i) => i + '\n') });
  assert.deepEqual(many.map(x => x.stdout.trim()), Array.from({ length: 25 }, (_, i) => String(i * 2)), 'máy chấm chập chờn vẫn ra đúng kết quả');
  const T = (await call('login', { password: 'matkhauthu1' })).token;
  assert.equal((await call('saveJudge', { token: T, url: deadM.url + '\n' + goodM.url })).code, 200);
  assert.equal((await call('getJudge', { token: T })).url.split('\n').length, 2);
  assert.ok((await call('testJudge', { token: T })).python, 'thử máy chấm qua máy dự phòng');
  [deadM, flakyM, goodM].forEach(m => m.close());
  console.log('KIỂM TRA MÁY CHẤM BẬN: TỰ THỬ LẠI VÀ DỰ PHÒNG ĐẠT');
}

{
  // CHẠY THỬ NHANH: máy chấm chính chậm/lỗi thì Wandbox trả lời trước
  const http = await import('node:http'), { runOne } = await import('./lib/judge.js'), { startMock } = await import('./tools/mockjudge.js');
  const wb = http.createServer(async (req, res) => {
    let raw = ''; for await (const c of req) raw += c;
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/api/list.json') return res.end(JSON.stringify([{ name: 'gcc-13.2.0', language: 'C++' }, { name: 'gcc-head', language: 'C++' }, { name: 'cpython-3.12.7', language: 'Python' }, { name: 'cpython-head', language: 'Python' }]));
    const b = JSON.parse(raw); wb.last = b;
    if (/syntaxerror/.test(b.code)) return res.end(JSON.stringify({ status: '1', compiler_error: 'bad code' }));
    res.end(JSON.stringify({ status: '0', program_output: 'WB:' + b.stdin.trim() + '\n', program_error: '' }));
  });
  await new Promise(ok => wb.listen(0, '127.0.0.1', ok)); process.env.WANDBOX_URL = 'http://127.0.0.1:' + wb.address().port;
  const dead = await startMock({ dead: true }), cfg = { url: dead.url, urls: [dead.url], ids: {} };
  let t = Date.now(); const r = await runOne(cfg, { lang: 'python', code: 'print(1)', stdin: '7\n' });
  assert.equal(r.stdout.trim(), 'WB:7'); assert.ok(Date.now() - t < 6000, 'trả lời nhanh nhờ Wandbox'); assert.equal(wb.last.compiler, 'cpython-3.12.7');
  const ce = await runOne(cfg, { lang: 'cpp', code: 'syntaxerror', stdin: '' }); assert.equal(ce.verdict, 'CE'); assert.equal(wb.last.compiler, 'gcc-13.2.0');
  // Bài dùng tệp (freopen) chỉ chạy qua máy chấm chính
  await assert.rejects(runOne({ ...cfg, urls: [dead.url] }, { lang: 'cpp', code: 'freopen("A.INP","r",stdin);', stdin: '' }), /bận|kết nối/);
  dead.close(); wb.close();
  console.log('KIỂM TRA CHẠY THỬ NHANH (WANDBOX) ĐẠT');
}

{ // Biểu đồ năng lực số
  const { token } = await call('login', { password: 'matkhauthu1' });
  await call('saveClass', { token, cls: 'NL1', students: [{ code: 'N1', name: 'Lê Thử' }] });
  await call('saveClassSubjects', { token, cls: 'NL1', subjects: ['Tin'] });
  const les = await call('saveLesson', { token, lesson: { title: 'NL', published: true, quiz: p.questions } });
  const d = await call('lesson', { id: les.id, name: 'Lê Thử', cls: 'NL1' });
  const sh = await call('practice', { ticket: d.ticket });
  await call('answer', { sheet: sh.sheet, answers: [] });
  const get = async () => (await call('competency', { token })).students.find(s => s.cls === 'NL1');
  let s = await get();
  assert.equal(s.periods[0].auto[0], 0); assert.equal(s.periods[0].evidence.tries, 1); assert.equal(s.periods[0].auto[4], null);
  const save = scores => call('saveCompetency', { token, cls: 'NL1', code: 'N1', period: 0, scores, note: 'ổn' });
  assert.equal((await save([11, null, null, null, null, null])).code, 400);
  assert.equal((await save([null, 7, '', 8.5, null, 0])).code, 200);
  s = await get();
  assert.deepEqual(s.periods[0].manual, [null, 7, null, 8.5, null, 0]);
  // Đặt mốc trước lúc làm bài: dữ liệu chuyển sang cuối kỳ
  await call('saveCompSplit', { token, split: 1 });
  s = await get();
  assert.equal(s.periods[0].auto[0], null); assert.equal(s.periods[1].auto[0], 0);
  assert.equal((await call('competency')).code, 401);
  console.log('KIỂM TRA NĂNG LỰC SỐ ĐẠT');
}
