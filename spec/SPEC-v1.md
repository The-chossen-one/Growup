# Spec: Personal System — V1

## Objective
Xây dựng hệ thống cá nhân phi thương mại dành cho **duy nhất 1 tài khoản ("ký chủ")**, giao diện điềm tĩnh, thực dụng, dễ nhìn và dễ thao tác trên cả **Web App lẫn App cài đặt riêng (Điện thoại tầm trung đến flagship + Desktop Windows)**, đồng bộ thời gian thực qua **Supabase**.

Mục tiêu cốt lõi: thúc đẩy tự chủ, tự lập, xóa bỏ trì hoãn và lười biếng thông qua lịch tự động, bộ đếm tập trung ghi nhận thời gian thật, cơ chế **streak**, trích dẫn sách thực dụng hằng ngày, bảng đối soát cuối ngày (Hoàn thành / Chưa hoàn thành) và bảng thống kê tăng trưởng (tăng/giảm) cuối tháng.

## Tech Stack
- **Frontend:** React + TypeScript + Vite + Tailwind CSS + TanStack Query
- **Backend / Database / Realtime / Auth:** Supabase (PostgreSQL, Row Level Security, Realtime WebSocket, Edge Functions chạy Deno/TypeScript)
- **AI Gateway:** Google GenAI SDK (`@google/genai`) chạy phía Supabase Edge Functions, mặc định dùng dòng **Gemini Pro** (cấu hình được model và có công tắc bật/tắt `googleSearch` grounding)
- **App Packaging (Giai đoạn 6):** Capacitor (Android APK + Local Notifications) và Tauri (Windows EXE)

## Commands
*(Sẽ kích hoạt sau khi khởi tạo `package.json` ở Bước 0B)*
```text
Dev:       npm run dev
Build:     npm run build
Typecheck: npm run typecheck
Lint:      npm run lint
Test:      npm test
```

## Project Structure
```text
personal-system/
├── spec/                  # Capability map & đặc tả kỹ thuật
├── tasks/                 # plan.md và todo.md theo lát cắt dọc
├── src/
│   ├── app/               # Router, Layout Desktop/Mobile, Theme
│   ├── lib/               # Supabase client, cache cục bộ, timezone helpers
│   ├── components/        # Thành phần UI tái sử dụng (bảng số liệu, thẻ, modal)
│   └── features/          # 8 phân hệ tách biệt: today, schedule, focus, finance, habits, notes, ai, review
├── supabase/
│   ├── migrations/        # SQL schema, RLS, triggers, indexes, RPC
│   └── functions/         # Edge Functions gọi Gemini Pro & auto-schedule
├── android/               # Dự án Capacitor (Giai đoạn 6)
└── src-tauri/             # Dự án Tauri Desktop (Giai đoạn 6)
```

## Code Style
- Định danh code, bảng DB, tên tệp dùng tiếng Anh chuẩn; giao diện người dùng dùng tiếng Việt rõ ràng, thực dụng.
- Hàm đơn trách nhiệm, tệp logic mới giữ dưới 300 dòng, không dùng `any`, không để `catch` rỗng.
- Mọi giá trị số (tiền tệ, đồng hồ, tỷ lệ %) dùng `tabular-nums` để thẳng hàng.

```ts
export function computeRemainingSeconds(startedAtIso: string, plannedMinutes: number, nowMs: number): number {
  const endMs = new Date(startedAtIso).getTime() + plannedMinutes * 60_000;
  return Math.max(0, Math.floor((endMs - nowMs) / 1000));
}
```

## Testing Strategy
- **Unit tests (Vitest):** Logic tính đồng hồ Focus từ `started_at`, logic tính Streak theo múi giờ `Asia/Ho_Chi_Minh`, logic tính % tăng/giảm cuối tháng và validator payload Edge Functions.
- **SQL & RLS verification:** Kiểm tra toàn bộ policy `auth.uid() = user_id`, trigger tự cộng/trừ số dư ví khi thêm/sửa/xóa giao dịch, và RPC `get_monthly_growth`.
- **Manual E2E checkpoints:** Mở song song 2 phiên (Desktop + Mobile/Tab ẩn danh) để kiểm tra đồng bộ Realtime Focus Timer, lưu chi tiêu, và duyệt lịch tập từ Gemini Pro.

## Boundaries
- **Always:** Bật RLS trên 100% bảng Supabase; chuẩn hóa ngày/tháng theo múi giờ người dùng (`Asia/Ho_Chi_Minh`); chạy typecheck/lint/test sau mỗi lát cắt; giữ `GEMINI_API_KEY` hoàn toàn ở phía Supabase Secrets.
- **Ask first:** Cài đặt thêm thư viện mới, sửa đổi schema DB sau khi đã chạy migration lên cloud, hoặc thay đổi cấu hình đóng gói native.
- **Never:** Lưu API key bí mật hoặc `service_role` key vào frontend/Git; bật đăng ký công khai sau khi tạo xong tài khoản cá nhân; tự động đổ toàn bộ nhật ký vào lịch mà không qua thẻ/duyệt 1 chạm.

## Success Criteria
1. Chỉ 1 tài khoản duy nhất đăng nhập và truy cập dữ liệu được; truy vấn không có JWT bị RLS từ chối.
2. Đồng hồ tập trung (Focus) đồng bộ thời gian thực giữa 2 thiết bị thông qua mốc `started_at` và cộng đúng phút thực tế vào nhiệm vụ.
3. Nhập/sửa/xóa giao dịch chi tiêu cập nhật chính xác số dư ví qua Trigger PostgreSQL.
4. Gửi lệnh tới Gemini Pro với công tắc tra cứu web (ví dụ lịch tập Calisthenics Upper/Lower PPL) trả về nguồn đối chiếu và thẻ lịch đẩy vào `tasks` trong 1 chạm.
5. Bảng cuối ngày hiện đủ 2 nhóm Hoàn thành / Chưa hoàn thành + nút dời sang mai; Bảng cuối tháng hiển thị đúng số liệu và % tăng/giảm so với tháng trước.
6. Build thành công bản Web App, Android APK và Windows EXE dùng chung 1 codebase.

## Out of Scope (Deferred)
- Đa tài khoản, phân quyền nhóm, chia sẻ mạng xã hội (phi thương mại, 1 người dùng duy nhất).
- Game hóa màu mè (nhân vật, vật phẩm ảo, bảng xếp hạng).
- Tự động đồng bộ giao dịch ngân hàng qua Open Banking / SMS (để V2 nếu cần).
- Hỗ trợ chuyển đổi nhiều nhà cung cấp LLM ngoài Gemini (để V2; V1 thiết kế bảng cấu hình mở sẵn cột `model_id`).

## Open Questions
- Model ID Gemini Pro cụ thể đang bật trên tài khoản Google AI Studio của người dùng (mặc định cấu hình qua biến môi trường `GEMINI_DEFAULT_MODEL`, có thể đổi không cần sửa code).
