# Capability Map: Personal System (V1)

Dự án ứng dụng quản lý kỷ luật, lịch tự động, chi tiêu cá nhân và trợ lý Gemini Pro cho 1 tài khoản duy nhất ("ký chủ"), đồng bộ thời gian thực qua Supabase trên Web App, Mobile App (Capacitor) và Desktop App (Tauri).

| Module id | Responsibility | Depends on |
| :--- | :--- | :--- |
| `foundation` | Auth 1 tài khoản, cài đặt múi giờ (`Asia/Ho_Chi_Minh`), layout Desktop/Mobile, Supabase client & RLS | — |
| `schedule-focus` | Quản lý công việc, lịch ngày/tuần, bộ đếm tập trung (Focus/Pomodoro) đồng bộ Realtime qua `started_at` | `foundation` |
| `finance` | Ví tiền, danh mục thu/chi, ghi nhận giao dịch nhanh, ngân sách tháng & trigger cập nhật số dư | `foundation` |
| `habits-goals` | Thói quen hằng ngày, tính chuỗi streak theo `UTC+7`, lưới nhiệt và mục tiêu dài hạn gắn với nhiệm vụ | `foundation`, `schedule-focus` |
| `notes` | Ghi chú / Nhật ký tách riêng, phân loại thẻ, nút duyệt 1 chạm đẩy việc sang lịch | `foundation`, `schedule-focus` |
| `ai-gemini` | Edge Functions gọi Gemini Pro (`@google/genai`), công tắc Google Search Grounding, AI xếp lịch tự động, AI tách việc từ ghi chú, trích dẫn sách thực dụng hằng ngày | `foundation`, `schedule-focus`, `notes`, `finance` |
| `reviews-growth` | Bảng đối soát cuối ngày (Hoàn thành / Chưa hoàn thành + dời việc) và bảng thống kê kế hoạch + tăng/giảm cuối tháng | `schedule-focus`, `finance`, `habits-goals`, `ai-gemini` |
| `packaging` | Đóng gói Mobile APK (Capacitor + Local Notifications) và Desktop Windows EXE (Tauri) từ chung 1 codebase | `reviews-growth` |

**Thứ tự xây dựng (Build order):**
`foundation` -> `schedule-focus`, `finance` -> `habits-goals`, `notes` -> `ai-gemini` -> `reviews-growth` -> `packaging`
