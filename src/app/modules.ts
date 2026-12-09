import type { ModuleDefinition } from '../lib/types';

export const APP_MODULES: ModuleDefinition[] = [
  {
    key: 'today',
    path: '/',
    label: 'Hôm nay',
    shortLabel: 'Hôm nay',
    phase: 'Giai đoạn 1 - 4',
    summary: 'Bảng lịch trực tiếp (mục tiêu/nhiệm vụ chính-phụ), Thói quen & Streak, Ghi chú nhanh và trích dẫn ngày.',
    guide: {
      purpose: 'Trung tâm điều hành chính gom gọn Bảng lịch ngày/tháng, Mục tiêu & Nhiệm vụ, Thói quen/Streak và Ghi chú nhanh.',
      steps: [
        'Bấm vào ngày trên bảng lịch để xem ngay Mục tiêu Chính/Phụ và Nhiệm vụ Ưu tiên/Chính/Phụ.',
        'Tích hoàn thành Thói quen hằng ngày, theo dõi lưới Streak và tiến độ Mục tiêu ngay bên dưới.',
        'Dùng khung Ghi chú & Nhật ký nhanh để lưu ý tưởng hoặc bấm "Tách việc" đẩy sang Lịch.',
      ],
      tip: 'Mỗi sáng chỉ cần xử lý xong việc Ưu tiên (P1) đầu tiên và giữ xanh chuỗi Thói quen.',
    },
    primaryMobile: true,
  },
  {
    key: 'schedule',
    path: '/schedule',
    label: 'Lịch & Nhiệm vụ',
    shortLabel: 'Lịch',
    phase: 'Giai đoạn 1',
    summary: 'Chia 3 phân hệ Lịch ngày, Lịch tuần, Lịch tháng cùng tiện ích Xếp lịch chung và lưu ý trực tiếp.',
    guide: {
      purpose: 'Quản lý mục tiêu Chính/Phụ, nhiệm vụ Ưu tiên/Chính/Phụ theo ngày, tuần, tháng và xếp đồng loạt.',
      steps: [
        'Lịch ngày: Đặt mục tiêu Chính/Phụ và thêm nhiệm vụ (tự xếp P1 Ưu tiên lên trước, P3-P4 làm sau).',
        'Lịch tuần & Lịch tháng: Theo dõi việc từng ngày/tuần, giám sát % hoàn thành và bấm bút để ghi lưu ý thẳng lên bảng lịch.',
        'Xếp lịch chung: Chọn nhiều ngày (T2-T6, cả tuần...) để tạo nhiệm vụ/mục tiêu đồng loạt hoặc gắn lưu ý nhanh.',
      ],
      tip: 'Gắn nhiệm vụ vào mục tiêu ngày để bảng Lịch tháng tự tính chính xác % tiến độ mục tiêu.',
    },
    primaryMobile: true,
  },
  {
    key: 'focus',
    path: '/focus',
    label: 'Tập trung (Focus)',
    shortLabel: 'Tập trung',
    phase: 'Giai đoạn 1',
    summary: 'Bộ đếm Pomodoro / tùy chỉnh gắn vào nhiệm vụ, đồng bộ thời gian thực giữa điện thoại và desktop.',
    guide: {
      purpose: 'Đo thời gian làm việc thực chất và đồng bộ đồng hồ từng giây giữa mọi thiết bị.',
      steps: [
        'Chọn đúng 1 nhiệm vụ đang làm và chọn mốc 25, 45, 60 phút hoặc tự nhập phút.',
        'Bấm "Bắt đầu tập trung" — thanh đếm ngược sẽ tự đồng bộ trên điện thoại và máy tính.',
        'Xong phiên bấm "Hoàn tất" để cộng phút thực tế; nếu hủy giữa chừng hãy chọn rõ lý do.',
      ],
      tip: 'Tích chọn "Đánh dấu hoàn thành luôn nhiệm vụ" khi bạn chắc chắn làm dứt điểm trong phiên này.',
    },
  },
  {
    key: 'finance',
    path: '/finance',
    label: 'Chi tiêu cá nhân',
    shortLabel: 'Chi tiêu',
    phase: 'Giai đoạn 2',
    summary: 'Ví tiền, ghi nhận thu/chi nhanh 2 chạm, ngân sách tháng và tự động cập nhật số dư an toàn.',
    guide: {
      purpose: 'Kiểm soát dòng tiền thu/chi, số dư từng ví và cảnh báo ngay khi vượt hạn mức tháng.',
      steps: [
        'Tạo ít nhất 1 ví tiền (Tiền mặt/Ngân hàng) và bấm "Tạo bộ hạng mục mẫu" nếu chưa có.',
        'Ở ô Ghi nhận nhanh: chọn Chi tiêu hoặc Thu nhập, chọn nhanh mốc tiền rồi bấm Lưu.',
        'Đặt hạn mức tháng cho từng hạng mục chi (Ăn uống, Di chuyển...) để theo dõi thanh cảnh báo.',
      ],
      tip: 'Bấm trực tiếp vào một dòng hạn mức đã tạo để sửa lại số tiền ngân sách nhanh chóng.',
    },
    primaryMobile: true,
  },
  {
    key: 'ai',
    path: '/ai',
    label: 'Trợ lý Gemini Pro',
    shortLabel: 'AI',
    phase: 'Giai đoạn 4',
    summary: 'Trợ lý AI có công tắc tra cứu web trực tiếp (Google Search Grounding) và thẻ lịch đẩy 1 chạm.',
    guide: {
      purpose: 'Nhờ Gemini Pro thiết kế lịch tập luyện, kế hoạch học tập, tài chính có dẫn nguồn web thực tế.',
      steps: [
        'Chọn model AI và bật "Tra cứu Web trực tiếp" khi cần thông tin cập nhật có link nguồn.',
        'Chọn câu lệnh mẫu có sẵn hoặc nhập rõ mục tiêu, thời gian rảnh và trình độ hiện tại.',
        'Khi AI trả về thẻ đề xuất đầu việc, bấm đẩy thẳng vào Lịch hôm nay hoặc Backlog.',
      ],
      tip: 'Nêu rõ số phút bạn có trong ngày để AI chia khối thời gian sát thực tế nhất.',
    },
    primaryMobile: true,
  },
  {
    key: 'review',
    path: '/review',
    label: 'Tổng kết & Tăng trưởng',
    shortLabel: 'Tổng kết',
    phase: 'Giai đoạn 5',
    summary: 'Bảng Hoàn thành / Chưa hoàn thành cuối ngày và bảng số liệu tăng trưởng (tăng/giảm) cuối tháng.',
    guide: {
      purpose: 'Đối soát trung thực việc đã làm/chưa làm cuối ngày và đo tăng trưởng tháng này so với tháng trước.',
      steps: [
        'Mở tab Tổng kết cuối ngày để xử lý việc còn tồn (bấm Xong hoặc Dời mai).',
        'Viết 2-3 dòng nguyên nhân trì hoãn rồi bấm "Chốt & Lưu bảng cuối ngày" để ghi nhận Streak ngày.',
        'Chuyển sang tab Tăng trưởng tháng để so sánh tỷ lệ hoàn thành, giờ tập trung và tiết kiệm ròng.',
      ],
      tip: 'Duy trì thói quen chốt bảng 3 phút lúc 21h30 mỗi tối để bảng tăng trưởng tháng chính xác.',
    },
  },
  {
    key: 'settings',
    path: '/settings',
    label: 'Cài đặt hệ thống',
    shortLabel: 'Cài đặt',
    phase: 'Giai đoạn 0 (Sẵn sàng)',
    summary: 'Múi giờ, giờ làm việc, phiên tập trung mặc định, ngưỡng giữ Streak và model Gemini Pro.',
    guide: {
      purpose: 'Cá nhân hóa các thông số lõi cho tự động xếp lịch, tính điểm kỷ luật và trợ lý AI.',
      steps: [
        'Chỉnh giờ bắt đầu và kết thúc ngày làm việc để tính năng Tự động xếp lịch bám đúng nhịp sinh học.',
        'Đặt Ngưỡng giữ Streak ngày (%) (mặc định 70%) và thời lượng Focus chuẩn.',
        'Chọn model AI mặc định và bấm "Lưu cài đặt" để đồng bộ tài khoản.',
      ],
      tip: 'Giữ múi giờ Asia/Ho_Chi_Minh để mốc qua ngày mới và trích dẫn khớp chính xác giờ Việt Nam.',
    },
  },
];
