# Hướng dẫn Đóng gói App cài đặt riêng (Android APK & Windows EXE)

Dự án dùng chung 1 bộ mã nguồn React + Vite (`dist/`) cho cả 3 nền tảng: **Web/PWA**, **Android (Capacitor)** và **Desktop Windows (Tauri v2)**.

## 1. Đóng gói Android (`.apk`) bằng Capacitor
- Thư mục native đã được cấu hình sẵn tại `android/` cùng plugin `@capacitor/local-notifications` nhắc hết phiên tập trung.
- Mỗi khi cập nhật mã nguồn Web, chạy trong PowerShell tại `C:\Projects\personal-system`:
  ```powershell
  npm run cap:sync
  ```
- Để xuất file `.apk` cài thẳng lên điện thoại Android:
  1. Cài **Android Studio** (có thể đặt Android SDK sang ổ E để tiết kiệm ổ C).
  2. Mở thư mục `C:\Projects\personal-system\android` trong Android Studio (hoặc chạy `npm run cap:open`).
  3. Chọn **Build -> Build Bundle(s) / APK(s) -> Build APK(s)** để nhận file `app-debug.apk` (hoặc ký bản release cho máy cá nhân).

## 2. Đóng gói Desktop Windows (`.exe` / `.msi`) bằng Tauri v2
- Cấu hình Tauri v2 đã được dựng sẵn trong `src-tauri/` (dùng WebView2 có sẵn trên Windows 10/11, giới hạn CSP chỉ kết nối Supabase project của bạn, quyền tối thiểu `core:default`).
- Yêu cầu 1 lần duy nhất để biên dịch `.exe` trên máy Windows:
  1. Cài **Rust (`rustup`)** và **Visual Studio C++ Build Tools**.
  2. Chạy trong PowerShell tại `C:\Projects\personal-system`:
     ```powershell
     npm run tauri:build
     ```
  3. File cài đặt gọn nhẹ (`.exe` / `.msi`) sẽ nằm tại `src-tauri/target/release/bundle/`.

## 3. Lưu ý bảo mật trước khi build APK / EXE
- Tệp `.env` chỉ chứa `VITE_SUPABASE_URL` và `VITE_SUPABASE_ANON_KEY` (công khai, bảo vệ bằng RLS).
- Tuyệt đối không đưa `GEMINI_API_KEY` hay `service_role` key vào `.env` hoặc gói cài đặt; toàn bộ AI chạy qua Supabase Edge Functions.
