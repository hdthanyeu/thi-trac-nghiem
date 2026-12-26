// Biểu đồ năng lực số (ra-đa 6 miền) cho từng học sinh, so sánh đầu kỳ và cuối kỳ
const COMP = ['Khai thác dữ liệu và thông tin', 'Giao tiếp và hợp tác', 'Sáng tạo nội dung số', 'An toàn', 'Giải quyết vấn đề', 'Ứng dụng trí tuệ nhân tạo'];
const PERIODS = ['Đầu kỳ', 'Cuối kỳ'];
// Điểm dùng để vẽ: giáo viên đã chấm thì lấy điểm giáo viên, chưa thì lấy điểm tự tính
const compScores = p => p.auto.map((v, i) => p.manual[i] ?? v);
const compNum = v => v == null ? '' : String(v).replace('.', ',');

function radarSvg(series) {
  const W = 760, H = 500, cx = 380, cy = 250, R = 170;
  const at = (i, v) => { const a = -Math.PI / 2 + i * Math.PI / 3; return [cx + Math.cos(a) * R * v / 10, cy + Math.sin(a) * R * v / 10].map(n => +n.toFixed(1)); };
  const ring = v => COMP.map((_, i) => at(i, v).join(',')).join(' ');
  let out = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" style="max-width:100%;height:auto" font-family="Arial,sans-serif" role="img" aria-label="Biểu đồ năng lực số"><rect width="${W}" height="${H}" fill="#fff"/>`;
  out += [2, 4, 6, 8, 10].map(v => `<polygon points="${ring(v)}" fill="none" stroke="#cbd5e1"/><text x="${cx + 4}" y="${at(0, v)[1] - 3}" font-size="11" fill="#64748b">${v}</text>`).join('');
  out += COMP.map((name, i) => {
    const [x, y] = at(i, 10), [tx, ty] = at(i, 11.3), anchor = tx > cx + 10 ? 'start' : tx < cx - 10 ? 'end' : 'middle';
    return `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="#cbd5e1"/><text x="${tx}" y="${ty + 4}" font-size="13" fill="#0f172a" text-anchor="${anchor}">${name}</text>`;
  }).join('');
  series.forEach(({ scores, color, dash }) => {
    const pts = scores.map((v, i) => v == null ? null : at(i, v)).filter(Boolean);
    // Đủ từ 3 miền mới nối thành hình; miền chưa có điểm thì bỏ qua
    if (pts.length > 2) out += `<polygon points="${pts.join(' ')}" fill="${color}" fill-opacity=".12" stroke="${color}" stroke-width="2.5"${dash ? ' stroke-dasharray="7 5"' : ''}/>`;
    out += pts.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4" fill="${color}"/>`).join('');
  });
  out += series.map((s, k) => `<rect x="16" y="${18 + k * 22}" width="22" height="5" fill="${s.color}"/><text x="44" y="${25 + k * 22}" font-size="13" fill="#0f172a">${s.label}</text>`).join('');
  return out + '</svg>';
}

function downloadPng(svg, name) {
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas'); c.width = 1520; c.height = 1000;
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const a = document.createElement('a'); a.download = name; a.href = c.toDataURL('image/png'); a.click();
  };
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

async function competency(keep = '') {
  await load();
  const st = await call('competency');
  const names = [...new Set(st.students.map(s => s.cls))];
  if (!names.length) { app.innerHTML = '<div class="card"><h2>📈 Năng lực số</h2><p>Chưa có danh sách lớp. Vào mục "Lớp học" để nhập trước.</p></div>'; return; }
  const day = t => t ? new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 10) : '';
  app.innerHTML = `<div class="card"><h2>📈 Biểu đồ năng lực số</h2>
    <div class="grid"><label>Lớp<select id="cc">${names.map(c => `<option>${esc(c)}</option>`).join('')}</select></label><label>Học sinh<select id="cs"></select></label>
    ${data.admin ? `<label>Ngày bắt đầu đợt cuối kỳ (bỏ trống: mọi dữ liệu tính cho đầu kỳ)<input type="date" id="split" value="${day(st.split)}"></label>` : ''}</div>
    <button class="alt" id="cpng">Tải ảnh biểu đồ</button><button class="alt" id="cx">Xuất Excel cả lớp</button><button id="cbulk">✍️ Nhập điểm cả lớp</button></div>
    <div class="card" id="radar" style="text-align:center"></div>
    <div class="card" id="cform"></div>`;
  const classList = () => st.students.filter(s => s.cls === $('#cc').value);
  const current = () => classList()[$('#cs').selectedIndex - 1] || null; // mục đầu là trung bình cả lớp
  let svg = '';
  const draw = s => {
    svg = radarSvg(s.periods.map((p, i) => ({ label: PERIODS[i], scores: compScores(p), color: i ? '#1d4ed8' : '#94a3b8', dash: !i })));
    $('#radar').innerHTML = `<h3>${esc(s.name)} — ${esc(s.cls)}</h3>` + svg;
  };
  const avgStudent = () => {
    const l = classList(), mean = k => COMP.map((_, i) => { const v = l.map(s => compScores(s.periods[k])[i]).filter(x => x != null); return v.length ? +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : null; });
    return { name: 'Trung bình cả lớp (' + l.length + ' học sinh)', cls: $('#cc').value, periods: [0, 1].map(k => ({ auto: mean(k), manual: [null, null, null, null, null, null] })) };
  };
  const show = () => {
    const s = current();
    if (!s) {
      const a = avgStudent(); draw(a);
      $('#cform').innerHTML = `<h3>Điểm trung bình từng miền của lớp (thang 10)</h3><table><tr><th>Miền năng lực</th>${PERIODS.map(p => `<th>${p}</th>`).join('')}</tr>${COMP.map((n, i) => `<tr><td>${n}</td>${a.periods.map(p => `<td>${compNum(p.auto[i]) || 'chưa có'}</td>`).join('')}</tr>`).join('')}</table><p class="muted">Chọn từng học sinh trong ô "Học sinh" để xem và chấm riêng, hoặc bấm "Nhập điểm cả lớp" để nhập nhanh các miền chưa có dữ liệu tự động.</p>`;
      return;
    }
    draw(s);
    $('#cform').innerHTML = `<h3>Điểm từng miền (thang 10)</h3><p class="muted">Số mờ trong ô là điểm tự tính từ dữ liệu trên web. Để trống ô thì dùng số đó; nhập điểm khác để thay bằng đánh giá của giáo viên.</p>
      <table><tr><th>Miền năng lực</th>${PERIODS.map(p => `<th>${p}</th>`).join('')}</tr>${COMP.map((n, i) => `<tr><td>${n}</td>${s.periods.map((p, k) => `<td><input type="number" min="0" max="10" step="0.1" data-k="${k}" data-i="${i}" value="${p.manual[i] ?? ''}" placeholder="${p.auto[i] ?? 'chưa có'}"></td>`).join('')}</tr>`).join('')}
      <tr><td>Nhận xét</td>${s.periods.map((p, k) => `<td><textarea data-note="${k}" rows="3">${esc(p.note)}</textarea></td>`).join('')}</tr></table>
      <button id="csave">Lưu đánh giá</button> <span class="muted" id="cmsg"></span>
      <h3>Minh chứng từ hệ thống</h3><table><tr><th>Đợt</th><th>Đề lập trình đã chấm</th><th>Test đạt</th><th>WA</th><th>TLE</th><th>RE</th><th>Bài lỗi biên dịch</th><th>Bài ôn đã làm</th><th>Số lần luyện</th><th>Rời màn hình</th></tr>
      ${s.periods.map((p, k) => { const e = p.evidence; return `<tr><td>${PERIODS[k]}</td><td>${e.exams}</td><td>${e.passed}/${e.total}</td><td>${e.WA}</td><td>${e.TLE}</td><td>${e.RE}</td><td>${e.CE}</td><td>${e.lessons}</td><td>${e.tries}</td><td>${e.violations}</td></tr>`; }).join('')}</table>
      <p class="muted">Số nguồn dữ liệu tự tính theo từng miền (đầu kỳ / cuối kỳ): ${COMP.map((n, i) => `${i + 1}. ${n}: ${s.periods[0].src[i]} / ${s.periods[1].src[i]}`).join(' · ')}</p>`;
    const inputs = [...$('#cform').querySelectorAll('input[data-i]')];
    const read = k => inputs.filter(x => +x.dataset.k === k).map(x => x.value === '' ? null : Number(x.value));
    // Vẽ lại ngay khi đang nhập
    inputs.forEach(x => x.oninput = () => draw({ ...s, periods: s.periods.map((p, k) => ({ ...p, manual: read(k) })) }));
    $('#csave').onclick = guard(async () => {
      if (inputs.some(x => !x.checkValidity())) throw new Error('Điểm phải từ 0 đến 10, tối đa một chữ số thập phân.');
      for (const k of [0, 1]) {
        const scores = read(k), note = $(`[data-note="${k}"]`).value;
        await call('saveCompetency', { cls: s.cls, code: s.code, period: k, scores, note });
        Object.assign(s.periods[k], { manual: scores, note });
      }
      $('#cmsg').textContent = 'Đã lưu lúc ' + new Date().toLocaleTimeString('vi');
    });
  };
  const fill = () => { $('#cs').innerHTML = '<option>★ Trung bình cả lớp</option>' + classList().map(s => `<option>${esc(s.name)} (${esc(s.code)})</option>`).join(''); show(); };
  if (names.includes(keep)) $('#cc').value = keep;
  $('#cc').onchange = fill; $('#cs').onchange = show;
  if ($('#split')) $('#split').onchange = guard(async () => {
    const v = $('#split').value;
    await call('saveCompSplit', { split: v ? new Date(v + 'T00:00:00').getTime() : 0 });
    await competency($('#cc').value);
  });
  $('#cpng').onclick = () => downloadPng(svg, current() ? `nang-luc-so-${current().cls}-${current().code}.png` : `nang-luc-so-${$('#cc').value}-trung-binh.png`);
  $('#cbulk').onclick = () => bulkPage(classList(), $('#cc').value);
  $('#cx').onclick = guard(() => sheet(classList().map(s => Object.fromEntries([['Lớp', s.cls], ['Mã HS', s.code], ['Họ và tên', s.name],
    ...s.periods.flatMap((p, k) => [...compScores(p).map((v, i) => [`${PERIODS[k]} - ${COMP[i]}`, v ?? '']), [`${PERIODS[k]} - Nhận xét`, p.note]])])), `nang-luc-so-${$('#cc').value}.xlsx`));
  fill();
}

// Nhập điểm nhiều học sinh một lần: mỗi hàng một học sinh, mỗi cột một miền. Ô trống = dùng điểm tự tính (số mờ)
function bulkPage(list, cls) {
  let k = 0;
  const draw = () => {
    app.innerHTML = `<div class="card"><h2>✍️ Nhập điểm năng lực số — lớp ${esc(cls)}</h2>
      <label>Đợt đánh giá<select id="bp">${PERIODS.map((p, i) => `<option value="${i}" ${i === k ? 'selected' : ''}>${p}</option>`).join('')}</select></label>
      <p class="muted">Số mờ là điểm tự tính từ dữ liệu trên web. Chỉ nhập vào ô cần thay bằng đánh giá của giáo viên (thang 10, ví dụ: 7,5). Ô để trống sẽ dùng điểm tự tính.</p>
      <div style="overflow:auto"><table><tr><th>Học sinh</th>${COMP.map((n, i) => `<th>${i + 1}. ${n}</th>`).join('')}</tr>${list.map((s, r) => `<tr><td>${esc(s.name)} <span class="muted">(${esc(s.code)})</span></td>${COMP.map((_, i) => `<td><input type="number" min="0" max="10" step="0.1" style="width:80px" data-r="${r}" data-i="${i}" value="${s.periods[k].manual[i] ?? ''}" placeholder="${s.periods[k].auto[i] ?? ''}"></td>`).join('')}</tr>`).join('')}</table></div>
      <button id="bsave">Lưu cả lớp</button> <button class="alt" id="bback">← Quay lại biểu đồ</button> <span class="muted" id="bmsg"></span></div>`;
    $('#bp').onchange = () => { k = Number($('#bp').value); draw(); };
    $('#bback').onclick = guard(() => competency(cls));
    $('#bsave').onclick = guard(async () => {
      const inputs = [...app.querySelectorAll('input[data-r]')];
      if (inputs.some(x => !x.checkValidity())) throw new Error('Điểm phải từ 0 đến 10.');
      const rows = list.map((s, r) => ({ code: s.code, scores: COMP.map((_, i) => { const v = app.querySelector(`input[data-r="${r}"][data-i="${i}"]`).value; return v === '' ? null : Number(v); }) }));
      const got = await call('saveCompBulk', { cls, period: k, rows });
      rows.forEach((row, r) => { list[r].periods[k].manual = row.scores; });
      $('#bmsg').textContent = `Đã lưu ${got.saved} học sinh có thay đổi lúc ` + new Date().toLocaleTimeString('vi');
    });
  };
  draw();
}
