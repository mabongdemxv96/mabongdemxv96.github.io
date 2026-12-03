// Chụp ảnh bài làm: kéo 4 góc → nắn thẳng như máy quét → làm rõ chữ → JPEG nhẹ (≈150–300 KB).
// Dùng chung cho trang phong-thi/chup/ (điện thoại quét mã QR) và nút "Chụp bài này" trong phòng thi.
// Không cần thư viện ngoài. window.ChupAnh = { sua(file, tieuDe) → Promise<Blob|null>, taiLen(sb, ma, blob) → Promise<đường dẫn> }
(() => {
"use strict";
if (window.ChupAnh) return;
const CSS = `
.ca-man{position:fixed;inset:0;z-index:200;background:#0c1426;color:#fff;display:flex;flex-direction:column;font-family:"Be Vietnam Pro",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;touch-action:none}
.ca-dau{padding:10px 14px;display:flex;align-items:center;gap:10px;font-size:15px}
.ca-dau b{flex:1;font-weight:700}
.ca-dau small{display:block;color:#aeb9d0;font-weight:400;font-size:13px}
.ca-khung{position:relative;flex:1;min-height:0;display:flex;align-items:center;justify-content:center;overflow:hidden}
.ca-khung canvas{max-width:100%;max-height:100%;display:block}
.ca-phu{position:absolute;inset:0;pointer-events:none}
.ca-goc{position:absolute;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;background:rgba(242,183,5,.25);border:3px solid #f2b705;pointer-events:auto;touch-action:none;cursor:grab;box-shadow:0 0 0 2px rgba(0,0,0,.35)}
.ca-goc::after{content:"";position:absolute;left:50%;top:50%;width:6px;height:6px;margin:-3px 0 0 -3px;border-radius:50%;background:#f2b705}
.ca-goi{padding:6px 14px;color:#cbd5e8;font-size:13.5px;text-align:center}
.ca-nut{display:flex;gap:8px;padding:10px 12px calc(12px + env(safe-area-inset-bottom));flex-wrap:wrap;justify-content:center;background:#0a1120}
.ca-nut button{font:inherit;font-size:15px;font-weight:700;border-radius:12px;padding:12px 16px;border:1.5px solid #3a4a6b;background:#14213d;color:#fff;cursor:pointer}
.ca-nut button.chinh{background:#f2b705;border-color:#f2b705;color:#14284b;flex:1 1 160px}
.ca-nut button:disabled{opacity:.6}
.ca-nut label{display:flex;align-items:center;gap:6px;font-size:14px;color:#cbd5e8;padding:0 6px}
.ca-nut input{width:18px;height:18px}
`;
function napCSS() { if (document.getElementById("ca-css")) return; const s = document.createElement("style"); s.id = "ca-css"; s.textContent = CSS; document.head.appendChild(s); }

async function docAnh(file) {
  try { return await createImageBitmap(file, { imageOrientation: "from-image" }); } catch (e) {}
  return await new Promise((ok, loi) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => loi(new Error("Không đọc được ảnh")); i.src = URL.createObjectURL(file); });
}
function veVao(img, maxCanh, xoay) {
  const w0 = img.width, h0 = img.height, k = Math.min(1, maxCanh / Math.max(w0, h0));
  const w = Math.round(w0 * k), h = Math.round(h0 * k), c = document.createElement("canvas");
  const doc = xoay % 2 === 1;
  c.width = doc ? h : w; c.height = doc ? w : h;
  const g = c.getContext("2d");
  g.translate(c.width / 2, c.height / 2); g.rotate(xoay * Math.PI / 2); g.drawImage(img, -w / 2, -h / 2, w, h);
  return c;
}
// Đoán 4 góc tờ giấy: giấy sáng hơn nền. Ngưỡng Otsu trên ảnh nhỏ, rồi lấy 4 điểm sáng xa nhất theo 4 hướng chéo.
function doanGoc(c) {
  const N = 160, k = N / Math.max(c.width, c.height), w = Math.max(8, Math.round(c.width * k)), h = Math.max(8, Math.round(c.height * k));
  const t = document.createElement("canvas"); t.width = w; t.height = h; const g = t.getContext("2d"); g.drawImage(c, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data, xam = new Uint8Array(w * h), hist = new Array(256).fill(0);
  for (let i = 0; i < w * h; i++) { const v = (d[4 * i] * 3 + d[4 * i + 1] * 6 + d[4 * i + 2]) / 10 | 0; xam[i] = v; hist[v]++; }
  let tong = 0; for (let i = 0; i < 256; i++) tong += i * hist[i];
  let sB = 0, wB = 0, best = 0, nguong = 128;
  for (let i = 0; i < 256; i++) { wB += hist[i]; if (!wB) continue; const wF = w * h - wB; if (!wF) break; sB += i * hist[i];
    const mB = sB / wB, mF = (tong - sB) / wF, v = wB * wF * (mB - mF) ** 2; if (v > best) { best = v; nguong = i; } }
  // Điểm sáng "chắc chắn là giấy": sáng và cả 8 điểm quanh cũng sáng (bỏ đốm sáng lẻ trên nền).
  const sang = (x, y) => xam[y * w + x] > nguong;
  let tl = null, tr = null, br = null, bl = null, dem = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    if (!sang(x, y)) continue;
    let du = true; for (let dy = -1; dy <= 1 && du; dy++) for (let dx = -1; dx <= 1; dx++) if (!sang(x + dx, y + dy)) { du = false; break; }
    if (!du) continue;
    dem++;
    if (!tl || x + y < tl[0] + tl[1]) tl = [x, y];
    if (!br || x + y > br[0] + br[1]) br = [x, y];
    if (!tr || x - y > tr[0] - tr[1]) tr = [x, y];
    if (!bl || x - y < bl[0] - bl[1]) bl = [x, y];
  }
  const macDinh = [[.05, .05], [.95, .05], [.95, .95], [.05, .95]];
  if (!tl || dem < w * h * .15) return macDinh;
  const q = [tl, tr, br, bl];
  let dt = 0; for (let i = 0; i < 4; i++) { const [a, b] = q[i], [c, d] = q[(i + 1) % 4]; dt += a * d - b * c; }
  dt = Math.abs(dt) / 2 / (w * h);
  if (dt < .2 || dt > .985) return macDinh;
  return q.map(([x, y]) => [Math.min(.995, Math.max(.005, (x + .5) / w)), Math.min(.995, Math.max(.005, (y + .5) / h))]);
}
// Ma trận chiếu biến hình chữ nhật [0,W]×[0,H] thành tứ giác q (thứ tự: trên trái, trên phải, dưới phải, dưới trái).
function maTranChieu(W, H, q) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  const den = dx1 * dy2 - dx2 * dy1;
  const g = den ? (dx3 * dy2 - dx2 * dy3) / den : 0, h = den ? (dx1 * dy3 - dx3 * dy1) / den : 0;
  const a = x1 - x0 + g * x1, b = x3 - x0 + h * x3, c = x0, d = y1 - y0 + g * y1, e = y3 - y0 + h * y3, f = y0;
  return { a: a / W, b: b / H, c, d: d / W, e: e / H, f, g: g / W, h: h / H };
}
function nanThang(src, q, maxCanh) {
  const kc = (p, r) => Math.hypot(p[0] - r[0], p[1] - r[1]);
  let W = Math.max(kc(q[0], q[1]), kc(q[3], q[2])), H = Math.max(kc(q[0], q[3]), kc(q[1], q[2]));
  const k = Math.min(1, maxCanh / Math.max(W, H)); W = Math.max(50, Math.round(W * k)); H = Math.max(50, Math.round(H * k));
  const M = maTranChieu(W, H, q), sw = src.width, sh = src.height;
  const sd = src.getContext("2d").getImageData(0, 0, sw, sh).data;
  const out = document.createElement("canvas"); out.width = W; out.height = H;
  const og = out.getContext("2d"), od = og.createImageData(W, H), o = od.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const z = M.g * x + M.h * y + 1, u = (M.a * x + M.b * y + M.c) / z, v = (M.d * x + M.e * y + M.f) / z;
    const i = (y * W + x) * 4;
    if (u < 0 || v < 0 || u > sw - 1 || v > sh - 1) { o[i] = o[i + 1] = o[i + 2] = 255; o[i + 3] = 255; continue; }
    const x0 = u | 0, y0 = v | 0, x1 = Math.min(sw - 1, x0 + 1), y1 = Math.min(sh - 1, y0 + 1), fx = u - x0, fy = v - y0;
    for (let ch = 0; ch < 3; ch++) {
      const p00 = sd[(y0 * sw + x0) * 4 + ch], p10 = sd[(y0 * sw + x1) * 4 + ch], p01 = sd[(y1 * sw + x0) * 4 + ch], p11 = sd[(y1 * sw + x1) * 4 + ch];
      o[i + ch] = (p00 * (1 - fx) + p10 * fx) * (1 - fy) + (p01 * (1 - fx) + p11 * fx) * fy;
    }
    o[i + 3] = 255;
  }
  og.putImageData(od, 0, 0);
  return out;
}
// Làm rõ chữ: chia cho nền (ảnh làm mờ) để xoá bóng, rồi kéo giãn tương phản. Ra ảnh xám như bản quét.
function lamRo(c) {
  const W = c.width, H = c.height, g = c.getContext("2d"), im = g.getImageData(0, 0, W, H), d = im.data;
  const xam = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) xam[i] = (d[4 * i] * 3 + d[4 * i + 1] * 6 + d[4 * i + 2]) / 10;
  // nền: ảnh nhỏ 1/8 làm mờ hộp, phóng lại
  const s = 8, w = Math.ceil(W / s), h = Math.ceil(H / s), nho = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let m = 0;                                          // lấy điểm sáng nhất trong ô → nền giấy, không bị nét chữ kéo tối
    for (let yy = y * s; yy < Math.min(H, y * s + s); yy++) for (let xx = x * s; xx < Math.min(W, x * s + s); xx++) { const v = xam[yy * W + xx]; if (v > m) m = v; }
    nho[y * w + x] = m;
  }
  const r = 3, mo = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let t = 0, n = 0;
    for (let yy = Math.max(0, y - r); yy <= Math.min(h - 1, y + r); yy++) for (let xx = Math.max(0, x - r); xx <= Math.min(w - 1, x + r); xx++) { t += nho[yy * w + xx]; n++; }
    mo[y * w + x] = t / n;
  }
  const ra = new Uint8ClampedArray(W * H), hist = new Array(256).fill(0);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const nen = Math.max(40, mo[Math.min(h - 1, y / s | 0) * w + Math.min(w - 1, x / s | 0)]);
    const v = Math.min(255, xam[y * W + x] / nen * 255); ra[y * W + x] = v; hist[v | 0]++;
  }
  let dem = 0, lo = 0; const N = W * H;
  for (let i = 0; i < 256; i++) { dem += hist[i]; if (dem > N * .01) { lo = i; break; } }
  const hi = 245, k = 255 / Math.max(30, hi - lo);
  for (let i = 0; i < N; i++) { let v = (ra[i] - lo) * k; v = v < 0 ? 0 : v > 255 ? 255 : v; v = 255 * Math.pow(v / 255, 1.4); d[4 * i] = d[4 * i + 1] = d[4 * i + 2] = v; d[4 * i + 3] = 255; }
  g.putImageData(im, 0, 0);
  return c;
}
const raBlob = c => new Promise(ok => c.toBlob(ok, "image/jpeg", .78));

// Màn hình sửa ảnh. Trả về Blob JPEG, null nếu huỷ, "lai" nếu muốn chụp lại.
async function sua(file, tieuDe) {
  napCSS();
  const img = await docAnh(file);
  let xoay = 0, nguon = veVao(img, 2000, xoay), goc = doanGoc(nguon);
  const man = document.createElement("div"); man.className = "ca-man"; man.setAttribute("role", "dialog"); man.setAttribute("aria-label", "Căn khung ảnh bài làm");
  man.innerHTML = `<div class="ca-dau"><b>${tieuDe ? String(tieuDe).replace(/[<>&]/g, "") : "Ảnh bài làm"}<small>Kéo 4 chấm vàng tới 4 góc tờ giấy</small></b></div>
    <div class="ca-khung"><canvas></canvas><svg class="ca-phu"><polygon fill="rgba(242,183,5,.12)" stroke="#f2b705" stroke-width="2"/></svg></div>
    <div class="ca-goi">Máy sẽ nắn thẳng phần trong khung và làm rõ chữ.</div>
    <div class="ca-nut"><button type="button" data-a="huy">Huỷ</button><button type="button" data-a="lai">Chụp lại</button><button type="button" data-a="xoay" aria-label="Xoay ảnh">↻ Xoay</button>
      <label><input type="checkbox" data-a="ro" checked> Làm rõ chữ</label><button type="button" class="chinh" data-a="gui">Dùng ảnh này</button></div>`;
  document.body.appendChild(man);
  const cv = man.querySelector("canvas"), khung = man.querySelector(".ca-khung"), poly = man.querySelector("polygon"), svg = man.querySelector("svg");
  const ve = () => {
    const kw = khung.clientWidth, kh = khung.clientHeight, k = Math.min(kw / nguon.width, kh / nguon.height);
    cv.width = Math.round(nguon.width * k); cv.height = Math.round(nguon.height * k);
    cv.getContext("2d").drawImage(nguon, 0, 0, cv.width, cv.height);
    datGoc();
  };
  const viTri = () => { const r = cv.getBoundingClientRect(), g = khung.getBoundingClientRect(); return { x: r.left - g.left, y: r.top - g.top, w: r.width, h: r.height }; };
  const cham = [0, 1, 2, 3].map(i => { const e = document.createElement("div"); e.className = "ca-goc"; e.dataset.i = i; e.setAttribute("aria-label", "Góc " + (i + 1)); khung.appendChild(e); return e; });
  function datGoc() {
    const p = viTri();
    cham.forEach((e, i) => { e.style.left = (p.x + goc[i][0] * p.w) + "px"; e.style.top = (p.y + goc[i][1] * p.h) + "px"; });
    poly.setAttribute("points", goc.map(([x, y]) => `${p.x + x * p.w},${p.y + y * p.h}`).join(" "));
    svg.setAttribute("width", khung.clientWidth); svg.setAttribute("height", khung.clientHeight);
  }
  cham.forEach(e => {
    e.addEventListener("pointerdown", ev => {
      ev.preventDefault(); e.setPointerCapture(ev.pointerId);
      const di = mv => { const p = viTri(), g = khung.getBoundingClientRect();
        goc[+e.dataset.i] = [Math.min(1, Math.max(0, (mv.clientX - g.left - p.x) / p.w)), Math.min(1, Math.max(0, (mv.clientY - g.top - p.y) / p.h))]; datGoc(); };
      const tha = () => { e.removeEventListener("pointermove", di); e.removeEventListener("pointerup", tha); e.removeEventListener("pointercancel", tha); };
      e.addEventListener("pointermove", di); e.addEventListener("pointerup", tha); e.addEventListener("pointercancel", tha);
    });
  });
  const rs = () => ve(); window.addEventListener("resize", rs);
  requestAnimationFrame(ve);
  return await new Promise(xong => {
    const dong = v => { window.removeEventListener("resize", rs); man.remove(); try { img.close && img.close(); } catch (e) {} xong(v); };
    man.querySelector('[data-a="huy"]').onclick = () => dong(null);
    man.querySelector('[data-a="lai"]').onclick = () => dong("lai");
    man.querySelector('[data-a="xoay"]').onclick = () => { xoay = (xoay + 1) % 4; nguon = veVao(img, 2000, xoay); goc = goc.map(([x, y]) => [1 - y, x]); goc = [goc[3], goc[0], goc[1], goc[2]]; ve(); };
    man.querySelector('[data-a="gui"]').onclick = async ev => {
      const b = ev.currentTarget; b.disabled = true; b.textContent = "Đang xử lý…";
      await new Promise(r => setTimeout(r, 30));
      try {
        const q = goc.map(([x, y]) => [x * (nguon.width - 1), y * (nguon.height - 1)]);
        let c = nanThang(nguon, q, 1600);
        if (man.querySelector('[data-a="ro"]').checked) c = lamRo(c);
        dong(await raBlob(c));
      } catch (e) { b.disabled = false; b.textContent = "Dùng ảnh này"; alert("Không xử lý được ảnh: " + e.message); }
    };
  });
}
async function taiLen(sb, ma, blob) {
  const p = `qr/${ma}/${Date.now()}-${Math.random().toString(36).slice(2, 6)}.jpg`;
  const { error } = await sb.storage.from("bai-lam").upload(p, blob, { contentType: "image/jpeg", upsert: false });
  if (error) throw error;
  return p;
}
window.ChupAnh = { sua, taiLen, _nanThang: nanThang, _maTranChieu: maTranChieu };
})();
