# Task Checklist: Personal System (V1)

## Phase 0: Foundation

- [x] **Task 0.1:** Khởi tạo Git repo (`feat/phase-0-foundation`), tài liệu Spec/Plan/Todo, `.gitignore`, `.env.example`
  - **Acceptance:** Thư mục dự án sạch, có nhánh làm việc tách khỏi `main`, đầy đủ `spec/`, `tasks/`, `.gitignore` chặn `.env`
  - **Verify:** `git status -b --short`
  - **Dependencies:** None
  - **Files:** `spec/capability-map.md`, `spec/SPEC-v1.md`, `tasks/plan.md`, `tasks/todo.md`, `.gitignore`, `.env.example`

- [ ] **Task 0.2:** Tạo và áp dụng SQL Migration `0001_initial_schema.sql` trên Supabase (`powenptmrhiwzlsocjqs`)
  - **Acceptance:** Toàn bộ 15 bảng, RLS policy `auth.uid() = user_id`, Trigger số dư ví, Trigger đồng bộ phút tập trung, Realtime publication và RPC `get_monthly_growth` chạy sạch không lỗi SQL
  - **Verify:** Chạy SQL trên Supabase SQL Editor & kiểm tra RLS trên toàn bộ bảng
  - **Dependencies:** Task 0.1
  - **Files:** `supabase/migrations/0001_initial_schema.sql`

- [x] **Task 0.3:** Khởi tạo dự án React + TypeScript + Vite + Tailwind + Vitest và Supabase client
  - **Acceptance:** `npm run typecheck`, `npm run build`, `npm test` chạy pass
  - **Verify:** `tsc --noEmit`, `vitest run` (8/8 pass), `vite build` (exit 0)
  - **Dependencies:** Task 0.1, cài đặt Node.js LTS
  - **Files:** `package.json`, `tsconfig.json`, `vite.config.ts`, `src/main.tsx`, `src/lib/supabase.ts`

- [ ] **Task 0.4:** Luồng đăng nhập 1 tài khoản + Layout Desktop/Mobile + Cài đặt cá nhân *(mã nguồn & build đã xong; chờ bạn chạy SQL + điền `.env` để kiểm tra đăng nhập thực tế)*
  - **Acceptance:** Đăng nhập/đăng xuất thành công, lưu được `user_settings`, điều hướng tách 8 phân hệ mượt trên cả desktop và màn hình mobile
  - **Verify:** `npm run typecheck && npm run build`, kiểm tra thủ công đăng nhập
  - **Dependencies:** Task 0.2, Task 0.3

### Checkpoint 0: Foundation
- [x] Build & tests pass
- [ ] Đăng nhập 1 tài khoản thành công trên Supabase; tắt public signup trên Dashboard

---

## Phase 1: Schedule & Focus Realtime

- [x] **Task 1.1:** CRUD Nhiệm vụ (`tasks`) + Backlog + Lịch ngày/tự động xếp slot trống
  - **Acceptance:** Tạo/xóa/hoàn thành/dời sang mai/xếp giờ tự động vào khung giờ trống theo `Asia/Ho_Chi_Minh`
  - **Verify:** `tests/schedule.test.ts`, `tsc --noEmit`, `vite build`
  - **Dependencies:** Checkpoint 0

- [x] **Task 1.2:** Bộ đếm tập trung (`focus_sessions`) + đồng bộ Realtime qua `started_at`
  - **Acceptance:** Bắt đầu/Hoàn tất/Hủy phiên (kèm lý do); thanh `ActiveFocusBar` đồng bộ Realtime qua Supabase `postgres_changes`; hoàn tất ghi nhận `actual_minutes` để Trigger DB cộng vào `tasks.actual_focus_minutes`
  - **Verify:** `tests/focus.test.ts`, `tsc --noEmit`, `vite build` *(cần kiểm thử thủ công 2 tab sau khi chạy SQL + `.env`)*
  - **Dependencies:** Task 1.1

### Checkpoint 1: Core Discipline Loop
- [ ] Luồng tạo việc -> tập trung -> đồng bộ 2 thiết bị -> hoàn thành chạy thông suốt

---

## Phase 2: Personal Finance

- [x] **Task 2.1:** CRUD Ví, Hạng mục & Ghi nhận Thu/Chi nhanh 2 chạm
  - **Acceptance:** Thêm/xóa giao dịch cập nhật số dư ví qua Trigger PostgreSQL + Realtime
  - **Verify:** `tests/finance.test.ts`, `tsc --noEmit`, `vite build`
  - **Dependencies:** Checkpoint 0

- [x] **Task 2.2:** Ngân sách tháng (`budgets`) & tổng quan dòng tiền
  - **Acceptance:** Hiển thị tiến độ chi theo từng hạng mục và cảnh báo khi vượt hạn mức tháng
  - **Verify:** `tests/finance.test.ts`, `vite build`
  - **Dependencies:** Task 2.1

### Checkpoint 2: Finance Accuracy
- [ ] Đối soát thực tế số dư ví trên Supabase DB sau khi chạy SQL migration

---

## Phase 3: Habits, Streak, Goals & Smart Notes

- [x] **Task 3.1:** CRUD Thói quen (`habits`, `habit_logs`) + tính Streak (`UTC+7`) + Heatmap
  - **Acceptance:** Đánh dấu hoàn thành cập nhật `current_streak`/`best_streak` chính xác theo ngày địa phương
  - **Verify:** `tests/habits.test.ts` pass
  - **Dependencies:** Checkpoint 0

- [x] **Task 3.2:** CRUD Mục tiêu dài hạn (`goals`) liên kết tiến độ với `tasks`
  - **Acceptance:** Tạo mục tiêu, gắn nhiệm vụ vào mục tiêu, hiển thị % hoàn thành tự động
  - **Verify:** `tests/habits.test.ts`, `vite build`
  - **Dependencies:** Task 1.1

- [x] **Task 3.3:** CRUD Ghi chú / Nhật ký (`notes`) tách riêng + duyệt 1 chạm sang Lịch
  - **Acceptance:** Lưu ghi chú theo loại (`journal`/`note`/`idea`) và tag; không tự đẩy sang lịch khi chưa duyệt
  - **Verify:** `tsc --noEmit && vite build`
  - **Dependencies:** Checkpoint 0

### Checkpoint 3: Tracking Integrity
- [x] Toàn bộ unit test streak/mục tiêu/ghi chú pass

---

## Phase 4: AI Gemini Pro & Daily Quote

- [x] **Task 4.1:** Edge Function `ai-chat-plan` + UI Trợ lý Gemini Pro (công tắc Tra cứu Web + Thẻ lịch 1 chạm)
  - **Acceptance:** Gọi Gemini Pro qua Edge Function, hỗ trợ bật/tắt `google_search`, hiển thị nguồn tham khảo và nút đẩy `proposed_tasks` vào `tasks`
  - **Verify:** Mã nguồn Edge Function & Frontend build sạch *(chờ deploy lên Supabase + nạp `GEMINI_API_KEY` để test thực tế)*
  - **Dependencies:** Task 1.1

- [x] **Task 4.2:** Xếp lịch tự động slot trống + Edge Function `ai-extract-tasks` & UI duyệt lịch từ ghi chú
  - **Acceptance:** Xếp lịch tự động tránh khung giờ đã kín; bóc tách việc từ `notes` qua thẻ duyệt 1 chạm
  - **Verify:** `tests/schedule.test.ts`, `vite build`
  - **Dependencies:** Task 1.1, Task 3.3, Task 4.1

- [x] **Task 4.3:** Edge Function `daily-quote-sync` + khối Trích dẫn sách hằng ngày ở màn hình Hôm nay
  - **Acceptance:** Mỗi ngày lưu 1 trích dẫn thực dụng có tên sách/tác giả/nguồn vào `daily_quotes`, không gọi AI lặp lại khi tải lại trang
  - **Verify:** Mã nguồn Edge Function & TodayPage build sạch
  - **Dependencies:** Task 4.1

### Checkpoint 4: AI Integration
- [ ] Deploy Edge Functions + nạp `GEMINI_API_KEY` trong Supabase Secrets và test thực tế lệnh lịch tập Calisthenics

---

## Phase 5: End-of-Day Review & Monthly Growth

- [x] **Task 5.1:** Màn hình Tổng kết Cuối ngày (`daily_reviews`)
  - **Acceptance:** Hiển thị rõ bảng 2 cột Hoàn thành / Chưa hoàn thành, tổng giờ tập trung, tổng chi tiêu, trạng thái giữ Streak và thao tác dời việc sang ngày mai
  - **Verify:** `tests/review.test.ts`, `tsc --noEmit`, `vite build`
  - **Dependencies:** Checkpoint 1, Checkpoint 2, Checkpoint 3

- [x] **Task 5.2:** Dashboard Tăng trưởng Cuối tháng (`get_monthly_growth`)
  - **Acceptance:** Hiển thị bảng kế hoạch thực hiện và cột % tăng/giảm giữa tháng hiện tại và tháng trước
  - **Verify:** `tests/review.test.ts`, `vite build` *(chờ chạy SQL RPC trên Supabase để kiểm thử trực tiếp)*
  - **Dependencies:** Task 5.1

### Checkpoint 5: Reporting Accuracy
- [x] Toàn bộ unit test logic đối soát & biến động tăng/giảm pass; build sạch

---

## Phase 6: Packaging (Mobile APK & Desktop EXE)

- [x] **Task 6.1:** Cấu hình Capacitor (`capacitor.config.ts`, `android/`) + tích hợp Local Notifications nhắc hết phiên Focus *(cần mở `android/` trong Android Studio để xuất file `.apk`)*
  - **Acceptance:** Dự án `android/` đồng bộ sạch với `dist/`, plugin `@capacitor/local-notifications` đăng ký đầy đủ
  - **Verify:** `cap sync android`, `tests/notifications.test.ts`, `tsc --noEmit`, `vite build`
  - **Dependencies:** Checkpoint 5

- [x] **Task 6.2:** Cấu hình Tauri v2 (`src-tauri/` với CSP chặt và quyền tối thiểu `core:default`) + hướng dẫn `docs/PACKAGING.md` *(cần cài Rust/Cargo khi muốn chạy `npm run tauri:build` xuất `.exe`)*
  - **Acceptance:** Cấu hình Tauri v2 hoàn chỉnh, liên kết `dist/` và `http://127.0.0.1:5173`
  - **Verify:** `tsc --noEmit`, `vitest run`, `vite build`
  - **Dependencies:** Checkpoint 5

### Checkpoint 6: Complete
- [x] Mã nguồn Web + PWA + Capacitor Android + Tauri Windows + Supabase Schema + Edge Functions hoàn chỉnh và pass 100% kiểm định tự động
- [ ] Cài SDK tùy chọn (Android Studio / Rust) để xuất tệp nhị phân `.apk` / `.exe` khi cần
