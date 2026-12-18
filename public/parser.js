// Đọc đề từ văn bản. Đánh dấu đáp án: dấu * trước phương án (hoặc gạch chân trong Word), hoặc dòng "Đáp án: ..."
(function (root) {
  function parseExam(text) {
    const questions = [], errors = [];
    let cur = null, last = null, skipped = 0, context = ''; // tình huống dẫn trước câu hỏi
    const lines = String(text).normalize('NFC').replace(/\r/g, '')
      // tách các phương án viết trên cùng một dòng
      .replace(/[ \t]+(?=\*?[B-D][.)][ \t])/g, '\n').split('\n');
    const close = () => {
      if (!cur) return;
      const key = (cur.key || '').trim();
      // "[Đáp án: SAI (giải thích)]" ghi ngay sau ý: tách ra để học sinh không nhìn thấy trước
      for (const o of [...cur.items, ...cur.opts]) {
        const tag = /\s*\[\s*Đáp\s*án\s*:\s*(ĐÚNG|SAI)\s*(?:\(([\s\S]*)\))?\s*\.?\s*\]\s*\.?\s*$/iu.exec(o.t);
        if (!tag) continue;
        o.t = o.t.slice(0, tag.index);
        o.mark = /^đ/i.test(tag[1]);
        if (tag[2]) o.ex = tag[2].trim();
      }
      let q = null, bad = '';
      if (cur.opts.length) {
        let ans = cur.opts.findIndex(o => o.mark);
        if (/^[A-Da-d]$/.test(key)) ans = 'ABCD'.indexOf(key.toUpperCase());
        if (cur.opts.length < 2) bad = 'chỉ có 1 phương án';
        else if (ans < 0 || ans >= cur.opts.length) bad = 'chưa đánh dấu đáp án đúng';
        q = { type: 'mc', q: cur.q, opts: cur.opts.map(o => o.t), ans };
      } else if (cur.items.length) {
        const k = key.toUpperCase().replace(/[^ĐDS]/g, '');
        q = { type: 'tf', q: cur.q, items: cur.items.map((o, i) => ({ t: o.t, v: k.length === cur.items.length ? k[i] !== 'S' : o.mark, ...(o.ex && { ex: o.ex }) })) };
        if (cur.items.length < 2) bad = 'chỉ có 1 ý';
        else if (key && k.length !== cur.items.length) bad = 'đáp án Đúng/Sai cần đủ ' + cur.items.length + ' ký tự';
        else if (!key && !cur.items.some(o => o.mark || o.ex)) bad = 'chưa đánh dấu ý Đúng/Sai (nếu cả ' + cur.items.length + ' ý đều sai, thêm dòng "Đáp án: ' + 'S'.repeat(cur.items.length) + '")';
      } else {
        if (!key) bad = 'thiếu phương án hoặc dòng "Đáp án:"';
        q = { type: 'sa', q: cur.q, ans: key };
      }
      // Câu lỗi được bỏ qua để các câu còn lại vẫn nạp được
      if (bad || !cur.q) errors.push('Câu thứ ' + (++skipped + questions.length) + ' (' + cur.head + '): ' + (bad || 'không có nội dung') + '.');
      else questions.push(cur.ex ? { ...q, explain: cur.ex.t.trim() } : q);
      cur = null;
    };
    for (let raw of lines) {
      raw = raw.replace(/\u00a0/g, ' ').trimEnd(); // giữ thụt đầu dòng cho đoạn mã lập trình
      const line = raw.trim();
      if (!line) continue;
      let m;
      if ((m = /^Câu\s*\d+\s*(?:\([^)]{0,80}\))?\s*[.:)]?\s*(.*)$/i.exec(line))) { close(); cur = { head: line.length > 60 ? line.slice(0, 60) + '…' : line, q: context ? context + '\n' + m[1] : m[1], opts: [], items: [] }; context = ''; last = null; }
      else if (/^PHẦN\s+[IVX\d]+/i.test(line) || /^[-–— ]*(HẾT|HƯỚNG DẪN CHẤM.*|BẢNG ĐÁP ÁN.*|ĐÁP ÁN VÀ .*)[-–— ]*$/.test(line)) { close(); }
      else if (!cur) { if (context || /^(TÌNH HUỐNG|Tình huống|Đọc (đoạn|thông tin|tình huống))/.test(line)) context += (context ? '\n' : '') + line; }
      else if ((m = /^(?:Giải\s*thích|Hướng\s*dẫn(?:\s*giải)?|Lời\s*giải)\s*[:.]\s*(.*)$/i.exec(line))) cur.ex = last = { t: m[1] };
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
