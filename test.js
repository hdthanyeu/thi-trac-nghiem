import assert from 'node:assert/strict';
process.env.MEMORY_DB = '1'; process.env.ADMIN_PASSWORD = 'matkhauthu1';
const { default: handler } = await import('./api/index.js');
await import('./public/parser.js');
async function call(action, data = {}, cookie = '') {
  let code, out;
  const res = { setHeader() {}, status(c) { code = c; return this; }, json(o) { out = o; } };
  await handler({ method: 'POST', headers: { cookie }, body: { action, ...data } }, res);
  return { code, ...out };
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
const solve = s => s.questions.map(q => q.type === 'mc' ? q.opts.indexOf('hai') : q.type === 'tf' ? q.items.map(t => t === 'x' || t === 'z') : '2.5');
const a = await call('start', { examId: id, name: 'nguyễn văn an', cls: '12a1', device: 'device-0001' });
assert.ok(!JSON.stringify(a.questions).includes('"ans"'));
assert.equal((await call('start', { examId: id, name: 'Trần Thị Bình', cls: '12A1', device: 'device-0001' })).code, 400, 'mỗi máy một lần');
assert.equal((await call('start', { examId: id, name: 'Nguyễn Văn An', cls: '12A1', device: 'device-0002' })).code, 400, 'mỗi học sinh một lần');
assert.equal((await call('start', { examId: id, name: 'Người Lạ', cls: '12A1', device: 'device-0003' })).code, 400);
const r1 = await call('submit', { examId: id, attemptId: a.attemptId, key: a.key, answers: solve(a) });
assert.equal(r1.result.score, 10);
assert.equal(r1.result.review, null, 'chưa đủ người thì chưa xem đáp án');
const b = await call('start', { examId: id, name: 'Trần Thị Bình', cls: '12A1', device: 'device-0002' });
assert.equal((await call('submit', { examId: id, attemptId: b.attemptId, key: b.key, answers: [] })).result.score, 0);
assert.ok((await call('resume', { examId: id, attemptId: a.attemptId, key: a.key })).result.review);
assert.equal((await call('results', { token, id })).rows.length, 2);
await call('allowRetake', { token, id, attemptId: a.attemptId });
assert.equal((await call('start', { examId: id, name: 'Nguyễn Văn An', cls: '12A1', device: 'device-0001' })).code, 200);
console.log('TẤT CẢ KIỂM TRA ĐẠT');

const l = await call('saveLesson', { token, lesson: { title: 'Bài 1', text: 'Nội dung', videos: ['https://youtu.be/abcdefghijk', 'javascript:alert(1)'], published: true } });
assert.equal((await call('home')).lessons.length, 1);
assert.deepEqual((await call('lesson', { id: l.id })).lesson.videos, ['https://youtu.be/abcdefghijk']);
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
