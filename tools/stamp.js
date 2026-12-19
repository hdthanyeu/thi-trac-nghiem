// Chạy khi Vercel build: gắn mã phiên bản vào địa chỉ tệp js/css để trình duyệt nhớ tệp lâu mà vẫn nhận bản mới ngay khi có cập nhật.
import { readFileSync, writeFileSync } from 'node:fs';
try {
  const v = (process.env.VERCEL_GIT_COMMIT_SHA || '').slice(0, 8) || Date.now().toString(36);
  for (const f of ['public/index.html', 'public/admin.html']) writeFileSync(f, readFileSync(f, 'utf8').replaceAll('__V__', v));
  console.log('Đã gắn phiên bản', v);
} catch (e) { console.log('Bỏ qua gắn phiên bản:', e.message); }
