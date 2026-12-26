# Đưa phần mềm thi trắc nghiệm lên mạng (miễn phí, khoảng 15 phút)

## 1. Đưa mã nguồn lên GitHub
1. Đăng ký/đăng nhập https://github.com bằng Gmail của thầy/cô.
2. Bấm **+ → New repository**, đặt tên `thi-trac-nghiem`, chọn **Private**, bấm **Create**.
3. Giải nén file zip. Trên trang kho vừa tạo, bấm **uploading an existing file**, kéo **toàn bộ nội dung bên trong** thư mục (gồm cả các thư mục api, lib, public) vào, bấm **Commit changes**.

## 2. Tạo trang web trên Vercel
1. Vào https://vercel.com → **Continue with GitHub**, chọn gói **Hobby** (miễn phí).
2. **Add New → Project → Import** kho `thi-trac-nghiem`.
3. **Project Name**: tên muốn có trong địa chỉ, ví dụ `thi-thpt-hongduc` (nếu trùng, Vercel sẽ đổi khác).
4. Mở **Environment Variables**, thêm `ADMIN_PASSWORD` = một mật khẩu quản trị **mới**, ít nhất 8 ký tự.
5. Bấm **Deploy**.

## 3. Gắn cơ sở dữ liệu (bắt buộc)
1. Trong dự án, mở **Storage** → chọn **Upstash → Redis**, gói **Free**, khu vực Singapore nếu có.
2. **Connect** với dự án (giữ tiền tố mặc định `KV` nếu được hỏi).
3. Mở **Deployments** → dấu **⋯** ở bản mới nhất → **Redeploy**.

## 4. Địa chỉ sử dụng
Xem ở mục **Domains** của dự án, dạng `https://TEN-DU-AN.vercel.app`.
- Học sinh: địa chỉ trên
- Giáo viên: thêm `/giaovien` (không có nút nào dẫn tới trang này ở màn hình học sinh)

## 5. Dùng lần đầu
Lớp học → nhập Excel → Đề thi → Tạo đề mới → Mở đề. Hãy thi thử bằng một máy trước khi dùng thật.

## Lưu ý
- Giám sát màn hình chỉ chạy trên máy tính (Chrome/Edge); học sinh phải đồng ý chia sẻ toàn màn hình. Điện thoại không hỗ trợ: hãy tắt tuỳ chọn này. Ảnh màn hình tự xoá sau 15 phút.
- "Đánh dấu máy" dựa trên trình duyệt: đổi trình duyệt hoặc dùng ẩn danh sẽ thành máy khác. Giới hạn một lần theo học sinh trong danh sách vẫn có hiệu lực.
- Gói miễn phí có hạn mức; hãy xem mức dùng Upstash sau buổi thi đầu.
  
