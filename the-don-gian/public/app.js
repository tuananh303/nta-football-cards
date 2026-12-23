const $ = (id) => document.getElementById(id);
const MAX_EDGE = 1600;
let cards = [];
let current = null;   // thẻ đang xem hoặc đang sửa, null khi thêm mới
let photos = {};      // ảnh vừa đổi trong form: { front, back }
let loading = 0;      // số ảnh đang được xử lý
let formId = 0;       // tăng mỗi lần mở form, để bỏ qua ảnh xử lý xong muộn

// Bỏ dấu để gõ "quang hai" vẫn tìm ra "Quang Hải"
const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();

async function api(method, path, body) {
  let res;
  try {
    res = await fetch(`/api/cards${path}`, method === 'GET' ? {} : {
      method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {})
    });
  } catch { throw new Error('Không kết nối được với web. Bạn kiểm tra cửa sổ chạy web còn mở không.'); }
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}

function el(tag, text) { const e = document.createElement(tag); e.textContent = text; return e; }

function render() {
  const words = plain($('search').value).split(/\s+/).filter(Boolean);
  const list = cards.filter((c) => {
    const text = plain([c.name, c.team, c.season, c.set, c.number, c.notes, c.signed ? 'chữ ký' : ''].join(' '));
    return words.every((w) => text.includes(w));
  });
  $('count').textContent = cards.length || '';
  $('grid').replaceChildren(...list.map((c) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    const img = new Image();
    img.src = `/images/${c.front}`; img.alt = ''; img.loading = 'lazy';
    b.append(img, el('strong', c.name), el('small', [c.team, c.season].filter(Boolean).join(', ')));
    b.onclick = () => openView(c);
    li.append(b);
    return li;
  }));
  $('empty').hidden = list.length > 0;
  $('empty').textContent = cards.length ? 'Không có thẻ nào khớp với từ bạn tìm.' : 'Chưa có thẻ nào. Bấm "Thêm thẻ" để lưu thẻ đầu tiên.';
  for (const [id, key] of [['teams', 'team'], ['sets', 'set']]) {
    $(id).replaceChildren(...[...new Set(cards.map((c) => c[key]).filter(Boolean))].map((v) => Object.assign(document.createElement('option'), { value: v })));
  }
}

async function load() {
  try { cards = await api('GET', ''); render(); } catch (e) { $('empty').hidden = false; $('empty').textContent = e.message; }
}

function openView(c) {
  current = c;
  $('vPhotos').replaceChildren(...[[c.front, 'Mặt trước'], [c.back, 'Mặt sau']].filter(([f]) => f).map(([f, alt]) => Object.assign(new Image(), { src: `/images/${f}`, alt })));
  $('vName').textContent = c.name;
  const rows = [['Đội', c.team], ['Mùa giải', c.season], ['Hãng, bộ thẻ', c.set], ['Số thẻ', c.number], ['Chữ ký', c.signed ? 'Có' : '']];
  $('vInfo').replaceChildren(...rows.filter(([, v]) => v).flatMap(([k, v]) => [el('dt', k), el('dd', v)]));
  $('vNotes').textContent = c.notes || '';
  $('vNotes').hidden = !c.notes;
  $('view').showModal();
}

function showPhoto(side, src) {
  const box = document.querySelector(`[data-side=${side}]`);
  const img = box.querySelector('img');
  img.hidden = !src;
  if (src) img.src = src; else img.removeAttribute('src');
  const remove = box.querySelector('.remove');
  if (remove) remove.hidden = !src;
}

function openEdit(c) {
  current = c;
  photos = {};
  loading = 0;
  formId++;
  const f = $('form');
  f.reset();
  $('save').disabled = false;
  $('error').textContent = '';
  $('eTitle').textContent = c ? 'Sửa thẻ' : 'Thêm thẻ';
  for (const k of ['name', 'team', 'season', 'set', 'number', 'notes']) f.elements[k].value = c?.[k] || '';
  f.elements.signed.checked = !!c?.signed;
  for (const side of ['front', 'back']) showPhoto(side, c?.[side] && `/images/${c[side]}`);
  $('edit').showModal();
}

// Đọc ảnh (kể cả HEIC của iPhone), thu nhỏ và đổi sang JPEG ngay trên trình duyệt
async function toJpeg(file) {
  let bmp;
  try { bmp = await createImageBitmap(file); } catch {
    if (!/heic|heif/i.test(`${file.type} ${file.name}`)) throw new Error('Không đọc được ảnh này. Bạn thử ảnh JPG hoặc PNG nhé.');
    try {
      const { heicTo } = await import('/heic-to.js');
      bmp = await createImageBitmap(await heicTo({ blob: file, type: 'image/jpeg', quality: 0.92 }));
    } catch { throw new Error('Không đọc được ảnh HEIC này. Bạn thử lưu ảnh dạng JPG rồi chọn lại nhé.'); }
  }
  const scale = Math.min(1, MAX_EDGE / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.88);
}

async function pick(side, file) {
  if (!file) return;
  const id = formId;
  loading++;
  $('save').disabled = true;
  $('error').textContent = '';
  try {
    const data = await toJpeg(file);
    if (id !== formId) return;
    photos[side] = data;
    showPhoto(side, data);
  } catch (e) {
    if (id === formId) $('error').textContent = e.message;
  } finally {
    if (id === formId) $('save').disabled = --loading > 0;
  }
}

for (const box of document.querySelectorAll('.photo')) {
  const { side } = box.dataset;
  const input = box.querySelector('input');
  const label = box.querySelector('label');
  input.onchange = () => { pick(side, input.files[0]); input.value = ''; };
  label.ondragover = (e) => { e.preventDefault(); label.classList.add('over'); };
  label.ondragleave = () => label.classList.remove('over');
  label.ondrop = (e) => { e.preventDefault(); label.classList.remove('over'); pick(side, e.dataTransfer.files[0]); };
}
document.querySelector('.remove').onclick = () => { photos.back = null; showPhoto('back', null); };

$('form').onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target.elements;
  const body = { ...photos, signed: f.signed.checked };
  for (const k of ['name', 'team', 'season', 'set', 'number', 'notes']) body[k] = f[k].value;
  $('save').disabled = true;
  $('error').textContent = '';
  try {
    await (current ? api('PUT', `/${current.id}`, body) : api('POST', '', body));
    $('edit').close();
    await load();
  } catch (err) {
    $('error').textContent = err.message;
  } finally { $('save').disabled = false; }
};

let toastTimer;
function toast(text, undo) {
  const t = $('toast');
  t.querySelector('span').textContent = text;
  const b = t.querySelector('button');
  b.hidden = !undo;
  b.onclick = async () => { t.hidden = true; try { await undo(); } catch (e) { toast(e.message); } };
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 10000);
}

$('vDelete').onclick = async () => {
  const c = current;
  $('view').close();
  try {
    await api('DELETE', `/${c.id}`);
    await load();
    toast(`Đã xoá thẻ ${c.name}.`, async () => { await api('PUT', `/${c.id}`, { restore: true }); await load(); });
  } catch (e) { toast(e.message); }
};
$('vClose').onclick = () => $('view').close();
$('vEdit').onclick = () => { $('view').close(); openEdit(current); };
$('eCancel').onclick = () => $('edit').close();
$('view').onclick = (e) => { if (e.target === $('view')) $('view').close(); };
$('add').onclick = () => openEdit(null);
$('search').oninput = render;
load();
