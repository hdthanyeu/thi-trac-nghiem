import { randomInt } from 'node:crypto';

export function shuffle(a) {
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const range = n => [...Array(n).keys()];

// Số câu mỗi học sinh làm ở từng phần: để trống = tất cả; nhiều hơn ngân hàng thì lấy hết
export function drawCounts(exam) {
  const out = {};
  for (const type of ['mc', 'tf', 'sa']) {
    const have = exam.questions.filter(q => q.type === type).length, want = exam.pick?.[type];
    out[type] = want == null ? have : Math.min(want, have);
  }
  return out;
}

// Đảo câu trong từng phần, đảo phương án (Phần I) và đảo ý a-d (Phần II)
export function makeLayout(exam) {
  const out = [], counts = drawCounts(exam);
  for (const type of ['mc', 'tf', 'sa']) {
    let ids = range(exam.questions.length).filter(i => exam.questions[i].type === type);
    // Rút ngẫu nhiên từ ngân hàng; không đảo câu thì giữ thứ tự gốc
    if (counts[type] < ids.length) ids = shuffle(ids).slice(0, counts[type]).sort((a, b) => a - b);
    if (exam.shuffleQ) ids = shuffle(ids);
    for (const qi of ids) {
      const q = exam.questions[qi];
      const n = type === 'mc' ? q.opts.length : type === 'tf' ? q.items.length : 0;
      out.push({ qi, order: exam.shuffleA ? shuffle(range(n)) : range(n) });
    }
  }
  return out;
}

// Đề gửi cho học sinh: không bao giờ kèm đáp án
export function publicQuestions(exam, layout) {
  return layout.map(({ qi, order }) => {
    const q = exam.questions[qi];
    return { type: q.type, q: q.q,
      opts: q.type === 'mc' ? order.map(i => q.opts[i]) : undefined,
      items: q.type === 'tf' ? order.map(i => q.items[i].t) : undefined };
  });
}

export const normShort = s => {
  const t = String(s ?? '').trim().replace(/\s+/g, '').replace(/,/g, '.').replace(/−/g, '-').toLowerCase();
  return /^-?\d*\.?\d+$/.test(t) ? String(Number(t)) : t;
};

// Phần II mặc định chia đều theo ý (4 ý, mỗi ý = 1/4 điểm câu). Chọn tfMode = 'official' để dùng thang đề từ 2025: đúng 1/2/3/4 ý = 10% / 25% / 50% / 100% điểm câu
export function grade(exam, layout, answers) {
  const p = exam.points;
  let raw = 0, max = 0;
  layout.forEach(({ qi, order }, j) => {
    const q = exam.questions[qi], a = answers?.[j];
    if (q.type === 'mc') {
      max += p.mc;
      if (Number.isInteger(a) && order[a] === q.ans) raw += p.mc;
    } else if (q.type === 'tf') {
      max += p.tf;
      const right = order.filter((i, k) => typeof a?.[k] === 'boolean' && a[k] === q.items[i].v).length;
      const n = q.items.length;
      raw += p.tf * (exam.tfMode === 'official' && n === 4 ? [0, .1, .25, .5, 1][right] : right / n);
    } else {
      max += p.sa;
      const ok = String(q.ans).split('|').map(normShort);
      if (normShort(a) !== '' && ok.includes(normShort(a))) raw += p.sa;
    }
  });
  return { raw: +raw.toFixed(3), max: +max.toFixed(3), score: max ? +(raw / max * 10).toFixed(2) : 0 };
}

export function review(exam, layout, answers) {
  return publicQuestions(exam, layout).map((pub, j) => {
    const { qi, order } = layout[j], q = exam.questions[qi];
    const correct = q.type === 'mc' ? order.indexOf(q.ans) : q.type === 'tf' ? order.map(i => q.items[i].v) : q.ans;
    const explain = q.type === 'tf' && q.items.some(x => x.ex) ? order.map(i => q.items[i].ex || '') : undefined;
    return { ...pub, correct, chosen: answers?.[j] ?? null, explain: q.explain, itemExplain: explain };
  });
}
