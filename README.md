# KeyQuest — Hành trình 100 level luyện gõ phím

Mở `index.html` bằng Chrome/Edge là chơi (không cần cài gì). Tiến độ tự lưu trong trình duyệt.

## Cấu trúc
- **10 thế giới × 10 level = 100 level**, level 10 của mỗi thế giới là **BOSS checkpoint** — phải hạ boss mới mở thế giới tiếp theo.
  1. Hàng phím cơ sở → 2. Hàng trên → 3. Hàng dưới → 4. Chữ hoa & Shift → 5. Số → 6. Ký hiệu
  → 7. Từ vựng → 8. Câu → 9. Tốc độ → 10. Bậc thầy
- **8 mini-game**: Đồi Phiêu Lưu 🦊, Lễ Hội Bóng Bay 🎈, Mưa Thiên Thạch ☄️, Võ Đường Ninja 🥷,
  Đại Dương Sâu 🐠, Phi Đội Ngân Hà 🚀, Đường Đua Tốc Độ 🏎️, Trận Đánh Boss 👹.
- Bàn phím ảo + bàn tay chỉ ngón cần dùng, HUD: thời gian, WPM, số phím, lỗi, độ chính xác, mạng.
- Chấm sao: qua màn khi còn mạng và đạt độ chính xác tối thiểu; 2★/3★ theo WPM mục tiêu & độ chính xác.

## Luyện tập tính giờ
Trang chủ → **Luyện tập tính giờ**. 12 mốc từ 10 → 80 WPM: phải gõ hết đoạn văn **trước khi hết giờ** và chính xác ≥ 90% mới qua.
Gõ **tiếng Việt có dấu** (bật Unikey/EVKey Telex như bình thường, có gợi ý cách gõ Telex từng từ).

## Lưu ý
Toàn bộ nội dung gõ là **tiếng Việt**:
- Các mini-game thường: tiếng Việt **không dấu** (luyện vị trí từng phím) → tắt bộ gõ (Unikey/EVKey → chế độ E).
- **Trận Boss** và **Luyện tập tính giờ**: tiếng Việt **có dấu** → bật Unikey/EVKey (Telex). Gõ sai thì `Backspace` để sửa.

Tiến độ được lưu trong `localStorage` của trình duyệt: mỗi máy / mỗi trình duyệt có tiến độ riêng, không đồng bộ giữa các máy.
Tất cả level đã mở sẵn (tắt trong Cài đặt nếu muốn chơi theo thứ tự). `Esc` = tạm dừng.

## Dev
- `index.html?unlock=1` — mở khoá mọi level
- `index.html?play=37&bot=150` — vào thẳng level 37, bot tự gõ
- Thêm game mới: xem `GAME_API.md`, tạo `js/games/<id>.js`, thêm thẻ `<script>` và dùng `id` trong `js/levels.js`.

## Đồ hoạ
Toàn bộ đồ hoạ mini-game & Boss là pixel-art CC0 (Dungeon Crawl Stone Soup, Kenney.nl, Luis Zuno/ansimuz, OpenGameArt...) — chi tiết trong `assets/<game>/CREDITS.md`.
Bóng bay (`assets/balloon/balloons.png`): "Balloons" by AntumDeluge, CC-BY 3.0 — https://opengameart.org/content/balloons-0
