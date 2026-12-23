// Album thẻ bóng đá bản đơn giản: không cần cài thêm thư viện, không cần SQL Server.
// Thông tin thẻ nằm trong data/cards.json, ảnh nằm trong data/images.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT || 3001);
const DATA = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const IMAGES = path.join(DATA, 'images');
const FILE = path.join(DATA, 'cards.json');
const PUBLIC = path.join(__dirname, 'public');
const MAX_BODY = 25 * 1024 * 1024;
const IMAGE_NAME = /^[0-9a-f-]{36}\.jpg$/;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.jpg': 'image/jpeg', '.txt': 'text/plain; charset=utf-8' };
const TEXT_FIELDS = { name: 160, national: 160, club: 160 };
const RARITIES = ['autograph', 'limited', 'common'];

fs.mkdirSync(IMAGES, { recursive: true });
let cards = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : [];

// Ghi ra file tạm rồi đổi tên, để mất điện giữa chừng không làm hỏng file cũ
function commit(next) {
  const tmp = `${FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2));
  fs.renameSync(tmp, FILE);
  cards = next;
}

function fail(status, message) { return Object.assign(new Error(message), { status }); }

function saveImage(dataUrl) {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  const buf = m && Buffer.from(m[1], 'base64');
  if (!buf || buf[0] !== 0xff || buf[1] !== 0xd8) throw fail(400, 'Ảnh không hợp lệ.');
  const file = `${crypto.randomUUID()}.jpg`;
  fs.writeFileSync(path.join(IMAGES, file), buf);
  return file;
}

// Ảnh gửi lên: chuỗi data: = ảnh mới, null = bỏ ảnh, không gửi = giữ ảnh cũ
function applyInput(card, input) {
  const next = { ...card };
  for (const [key, max] of Object.entries(TEXT_FIELDS)) {
    if (key in input) next[key] = String(input[key] ?? '').trim().slice(0, max);
  }
  if ('rarity' in input) {
    if (!RARITIES.includes(input.rarity)) throw fail(400, 'Độ hiếm không hợp lệ.');
    next.rarity = input.rarity;
  }
  if (!next.name) throw fail(400, 'Bạn chưa nhập tên cầu thủ.');
  for (const side of ['front', 'back']) {
    if (input[side] === null) next[side] = null;
    else if (typeof input[side] === 'string') next[side] = saveImage(input[side]);
  }
  if (!next.front) throw fail(400, 'Bạn chưa chọn ảnh mặt trước.');
  return next;
}

async function readJson(req) {
  // Bắt buộc JSON: trang web khác không thể gửi lệnh ngầm tới đây
  if (!/^application\/json/.test(req.headers['content-type'] || '')) throw fail(415, 'Yêu cầu không hợp lệ.');
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > MAX_BODY) throw fail(413, 'Ảnh quá lớn.');
    chunks.push(c);
  }
  let body;
  try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw fail(400, 'Yêu cầu không hợp lệ.'); }
  if (!body || typeof body !== 'object') throw fail(400, 'Yêu cầu không hợp lệ.');
  return body;
}

function json(res, status, value) {
  res.writeHead(status, { 'Content-Type': TYPES['.js'].replace('text/javascript', 'application/json'), 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}

function sendFile(res, file, cache) {
  fs.readFile(file, (err, buf) => {
    if (err) return json(res, 404, { error: 'Không tìm thấy.' });
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' });
    res.end(buf);
  });
}

async function handle(req, res) {
  if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || '')) throw fail(403, 'Chỉ dùng được trên máy này.');
  let url;
  try { url = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch { throw fail(400, 'Yêu cầu không hợp lệ.'); }
  const visible = () => cards.filter((c) => !c.deleted);

  if (url === '/api/cards' && req.method === 'GET') return json(res, 200, visible());
  if (url === '/api/cards' && req.method === 'POST') {
    const input = await readJson(req);
    const card = { id: crypto.randomUUID(), ...applyInput({ front: null, back: null, national: '', club: '', rarity: 'common' }, input), createdAt: Date.now() };
    commit([card, ...cards]);
    return json(res, 201, card);
  }
  const m = /^\/api\/cards\/([\w-]+)$/.exec(url);
  if (m && ['PUT', 'DELETE'].includes(req.method)) {
    // Đọc hết yêu cầu trước, rồi mới tìm thẻ và ghi, để hai lần lưu gần nhau không đè nhau
    const input = await readJson(req);
    const old = cards.find((c) => c.id === m[1]);
    if (!old) throw fail(404, 'Không tìm thấy thẻ này.');
    let next;
    // Xoá chỉ đánh dấu, thẻ và ảnh vẫn nằm trong data để hoàn tác được
    if (req.method === 'DELETE') next = { ...old, deleted: true };
    else if (input.restore === true) { next = { ...old }; delete next.deleted; }
    else next = applyInput(old, input);
    commit(cards.map((c) => (c === old ? next : c)));
    return json(res, 200, next);
  }
  if (req.method !== 'GET') throw fail(405, 'Yêu cầu không hợp lệ.');
  if (url.startsWith('/images/')) {
    const name = url.slice(8);
    if (!IMAGE_NAME.test(name)) throw fail(404, 'Không tìm thấy.');
    return sendFile(res, path.join(IMAGES, name), 'max-age=31536000, immutable');
  }
  const file = path.join(PUBLIC, url === '/' ? 'index.html' : url);
  if (!file.startsWith(PUBLIC + path.sep)) throw fail(404, 'Không tìm thấy.');
  sendFile(res, file, 'no-cache');
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((err) => {
    if (!err.status) console.error(err);
    json(res, err.status || 500, { error: err.status ? err.message : 'Có lỗi khi lưu, bạn thử lại nhé.' });
  });
});
server.on('error', (err) => {
  console.error(err.code === 'EADDRINUSE' ? `Cổng ${PORT} đang được dùng, có thể web đã mở sẵn: http://localhost:${PORT}` : err);
  process.exit(1);
});
server.listen(PORT, 'localhost', () => console.log(`Album thẻ bóng đá: http://localhost:${PORT}`));
