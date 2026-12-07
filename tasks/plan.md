# Implementation Plan: Personal System (V1)

Source spec: `spec/SPEC-v1.md` (`spec/capability-map.md`)

## Overview
Xây dựng ứng dụng quản lý cá nhân theo kiến trúc 1 codebase Front-end (React + TypeScript + Vite + Tailwind) kết nối Supabase (PostgreSQL + Auth 1 tài khoản + Realtime + Edge Functions gọi Gemini Pro), sau đó đóng gói thành App cài đặt riêng bằng Capacitor (Android) và Tauri (Windows).

## Architecture Decisions
- **Supabase PostgreSQL làm nguồn chân lý duy nhất:** SQL mạnh cho tổng hợp chi tiêu, đối soát cuối ngày và tính % tăng/giảm cuối tháng (RPC `get_monthly_growth`).
- **Đồng bộ Focus Timer bằng mốc thời gian (`started_at`):** Client tự đếm ngược từ `started_at` thay vì bắn WebSocket mỗi giây, đảm bảo chính xác và tiết kiệm hạn mức Supabase Realtime Free (2 triệu tin nhắn/tháng).
- **AI Gateway qua Supabase Edge Functions:** Bảo vệ `GEMINI_API_KEY` trong Secrets phía server; hỗ trợ bật/tắt `googleSearch` grounding và ép đầu ra JSON có cấu trúc cho thẻ lịch duyệt 1 chạm.
- **Chuẩn hóa múi giờ `Asia/Ho_Chi_Minh` (`UTC+7`):** Tránh lệch mốc 0h khiến streak hoặc bảng cuối ngày bị cắt sai ngày.

## Task List

### Phase 0: Foundation (Nền tảng)
- [ ] Task 0.1: Khởi tạo Git repo, tài liệu Spec/Plan/Todo, `.gitignore`, `.env.example`
- [ ] Task 0.2: Viết và triển khai SQL Migration `0001_initial_schema.sql` lên Supabase (`powenptmrhiwzlsocjqs`)
- [ ] Task 0.3: Khởi tạo dự án React + TypeScript + Vite + Tailwind + Vitest và cấu hình Supabase client
- [ ] Task 0.4: Xây dựng luồng đăng nhập 1 tài khoản + màn hình Cài đặt (`user_settings`) + Layout Desktop/Mobile

### Checkpoint 0: Foundation
- [ ] Typecheck, lint, unit tests và build đều pass
- [ ] Đăng nhập 1 tài khoản thành công trên Supabase; truy vấn không có phiên bị RLS chặn

### Phase 1: Schedule & Focus Realtime
- [ ] Task 1.1: CRUD Nhiệm vụ (`tasks`) + giao diện Backlog và Timeline ngày/tuần
- [ ] Task 1.2: Bộ đếm tập trung (`focus_sessions`) + đồng bộ Realtime qua `started_at` + tự cộng `actual_focus_minutes`

### Checkpoint 1: Core Discipline Loop
- [ ] Mở 2 thiết bị/tab cùng tài khoản, bấm Focus đồng bộ chính xác giây và cộng phút tập trung thật vào nhiệm vụ

### Phase 2: Personal Finance
- [ ] Task 2.1: CRUD Ví (`wallets`), Hạng mục (`expense_categories`) và Ghi nhận Thu/Chi nhanh 2 chạm (`transactions`)
- [ ] Task 2.2: Ngân sách tháng (`budgets`), cảnh báo vượt ngưỡng và bảng lọc lịch sử giao dịch

### Checkpoint 2: Finance Accuracy
- [ ] Thêm/sửa/xóa giao dịch -> số dư ví tự tính chính xác qua Trigger PostgreSQL

### Phase 3: Habits, Streak, Goals & Smart Notes
- [ ] Task 3.1: CRUD Thói quen (`habits`, `habit_logs`) + hàm tính `current_streak`/`best_streak` theo `UTC+7` + Heatmap
- [ ] Task 3.2: CRUD Mục tiêu dài hạn (`goals`) liên kết tiến độ với `tasks`
- [ ] Task 3.3: CRUD Ghi chú / Nhật ký (`notes`) tách riêng với lọc thẻ

### Checkpoint 3: Tracking Integrity
- [ ] Test đơn vị cho logic streak qua ranh giới 00:00 `UTC+7` pass 100%; ghi chú mới không tự làm rác Lịch

### Phase 4: AI Gemini Pro & Daily Quote
- [ ] Task 4.1: Edge Function `ai-chat-plan` (Gemini Pro + công tắc `googleSearch` grounding + trích dẫn nguồn + thẻ `proposed_tasks`)
- [ ] Task 4.2: Edge Functions `ai-auto-schedule` và `ai-extract-tasks` + UI duyệt 1 chạm đưa vào Lịch
- [ ] Task 4.3: Edge Function `daily-quote-sync` + hiển thị trích dẫn sách thực dụng hằng ngày trên màn hình Hôm nay

### Checkpoint 4: AI Integration
- [ ] Kiểm thử câu lệnh lập lịch tập Calisthenics Upper/Lower PPL có bật tra cứu web -> trả nguồn và đẩy vào Lịch trong 1 chạm

### Phase 5: End-of-Day Review & Monthly Growth
- [ ] Task 5.1: Màn hình Tổng kết Cuối ngày (bảng 2 cột Hoàn thành / Chưa hoàn thành + dời sang mai / chia nhỏ / bỏ + lưu `daily_reviews`)
- [ ] Task 5.2: Dashboard Thống kê Cuối tháng gọi RPC `get_monthly_growth` hiển thị số liệu và cột % tăng/giảm so với tháng trước

### Checkpoint 5: Reporting Accuracy
- [ ] Đối chiếu số liệu tháng hiện tại và tháng trước khớp tuyệt đối với bảng gốc

### Phase 6: Native Packaging (Mobile APK & Desktop EXE)
- [ ] Task 6.1: Tích hợp Capacitor cho Android APK + Local Notifications nhắc lịch & hết phiên Focus
- [ ] Task 6.2: Tích hợp Tauri cho Desktop Windows `.exe` + tối ưu PWA manifest & cache offline

### Checkpoint 6: Production Ready (Personal)
- [ ] Chạy thực tế trên Web, Android và Windows đồng bộ 3 chiều ổn định; rà soát bảo mật không lộ secret

## Risks and Mitigations
| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| Lộ `GEMINI_API_KEY` trên client/APK | High | Mọi lệnh gọi Gemini đi qua Supabase Edge Functions; khóa lưu trong Supabase Secrets |
| Lệch múi giờ làm gãy Streak lúc 17h/0h | High | Chuẩn hóa `AT TIME ZONE user_timezone` (`Asia/Ho_Chi_Minh`) ở cả SQL và client |
| Tạm dừng Supabase Free sau 7 ngày không truy cập | Med | Dùng ứng dụng hằng ngày; cảnh báo rõ trong hướng dẫn vận hành |
| Vượt hạn mức miễn phí Google Search Grounding | Med | Làm công tắc bật/tắt tra cứu web chủ động + cache `daily_quotes` 1 lần/ngày |

## Open Questions
- Xác nhận tên model Gemini Pro mặc định trên tài khoản Google AI Studio (cấu hình trong Supabase Secrets, dễ thay đổi).
