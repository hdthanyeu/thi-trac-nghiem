// Đọc đề từ văn bản. Đánh dấu đáp án: dấu * trước phương án (hoặc gạch chân trong Word), hoặc dòng "Đáp án: ..."
(function (root) {
  function parseExam(text) {
    const questions = [], errors = [];
    let cur = null, last = null;
    const lines = String(text).normalize('NFC').replace(/\r/g, '')
      // tách các phương án viết trên cùng một dòng
      .replace(/[ \t]+(?=\*?[B-D][.)][ \t])/g, '\n').split('\n');
    const close = () => {
      if (!cur) return;
      const n = questions.length + 1, key = (cur.key || '').trim();
      let q = null;
      if (cur.opts.length) {
        let ans = cur.opts.findIndex(o => o.mark);
        if (/^[A-Da-d]$/.test(key)) ans = 'ABCD'.indexOf(key.toUpperCase());
        if (ans < 0 || cur.opts.length < 2) errors.push('Câu ' + n + ': chưa đánh dấu đáp án đúng.');
        q = { type: 'mc', q: cur.q, opts: cur.opts.map(o => o.t), ans };
      } else if (cur.items.length) {
        const k = key.toUpperCase().replace(/[^ĐDS]/g, '');
        q = { type: 'tf', q: cur.q, items: cur.items.map((o, i) => ({ t: o.t, v: k.length === cur.items.length ? k[i] !== 'S' : o.mark })) };
        if (key && k.length !== cur.items.length) errors.push('Câu ' + n + ': đáp án Đúng/Sai cần đủ ' + cur.items.length + ' ký tự.');
      } else {
        if (!key) errors.push('Câu ' + n + ': thiếu phương án hoặc dòng "Đáp án:".');
        q = { type: 'sa', q: cur.q, ans: key };
      }
      questions.push(q); cur = null;
    };
    for (let raw of lines) {
      raw = raw.replace(/\u00a0/g, ' ').trimEnd(); // giữ thụt đầu dòng cho đoạn mã lập trình
      const line = raw.trim();
      if (!line) continue;
      let m;
      if ((m = /^Câu\s*\d+\s*[.:)]?\s*(.*)$/i.exec(line))) { close(); cur = { q: m[1], opts: [], items: [] }; last = null; }
      else if (/^PHẦN\s+[IVX\d]+/i.test(line)) { close(); }
      else if (!cur) continue;
      else if ((m = /^Đáp\s*án\s*[:.]\s*(.+)$/i.exec(line))) cur.key = m[1];
      else if ((m = /^(\*)?\s*([A-D])[.)]\s*(.*)$/.exec(line))) cur.opts.push(last = { t: m[3], mark: !!m[1] });
      else if ((m = /^(\*)?\s*([a-d])\)\s*(.*)$/.exec(line))) cur.items.push(last = { t: m[3], mark: !!m[1] });
      else if (last) last.t += (last.t ? '\n' : '') + (last.t ? raw : line);
      else cur.q += cur.q ? '\n' + raw : line;
    }
    close();
    return { questions, errors };
  }
  root.parseExam = parseExam;
})(typeof window !== 'undefined' ? window : globalThis);
