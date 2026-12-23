// Chép thẻ bóng đá thật từ web cũ sang (chỉ đọc web cũ, bỏ qua thẻ mẫu). Chạy lại không tạo thẻ trùng.
// Tắt web mới trước khi chạy. Cách dùng, từ thư mục "Football card": node the-don-gian/nhap-tu-web-cu.js
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env'), quiet: true });
const db = require('../src/db');
const DATA = path.join(__dirname, 'data');
const FILE = path.join(DATA, 'cards.json');

(async () => {
  await db.init();
  const rows = await db.all("SELECT * FROM cards WHERE category = 'card' AND sport = 'football' ORDER BY created_at DESC, id DESC");
  const cards = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : [];
  fs.mkdirSync(path.join(DATA, 'images'), { recursive: true });
  let added = 0;
  for (const r of rows) {
    if (r.notes === 'Thẻ mẫu để kiểm tra' || cards.some((c) => c.oldId === r.id)) continue;
    for (const f of [r.front_image, r.back_image].filter(Boolean)) {
      if (!f.endsWith('.jpg')) throw new Error(`Ảnh ${f} không phải JPG`);
      fs.copyFileSync(path.resolve(__dirname, '..', process.env.UPLOAD_DIR || 'uploads', f), path.join(DATA, 'images', f));
    }
    cards.push({
      id: `cu-${r.id}`, name: r.player_name, team: r.team, season: r.season,
      set: [r.manufacturer, r.set_name].filter(Boolean).join(' '), number: r.card_number, notes: r.notes || '',
      signed: !!r.signed || r.rarity === 'autograph', front: r.front_image, back: r.back_image,
      createdAt: r.created_at, oldId: r.id, old: r
    });
    added++;
  }
  fs.writeFileSync(FILE, JSON.stringify(cards, null, 2));
  console.log(`Đã chép ${added} thẻ.`);
  process.exit();
})().catch((e) => { console.error(e.message); process.exit(1); });
