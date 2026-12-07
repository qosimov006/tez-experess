// TezExpress — Yorliq (waybill) + barcode + QR

// ===== Code128 B =====
const C128_PATTERNS = [
  "11011001100","11001101100","11001100110","10010011000","10010001100","10001001100",
  "10011001000","10011000100","10001100100","11001001000","11001000100","11000100100",
  "10110011100","10011011100","10011001110","10111001100","10011101100","10011100110",
  "11001110010","11001011100","11001001110","11011100100","11001110100","11101101110",
  "11101001100","11100101100","11100100110","11101100100","11100110100","11100110010",
  "11011011000","11011000110","11000110110","10100011000","10001011000","10001000110",
  "10110001000","10001101000","10001100010","11010001000","11000101000","11000100010",
  "10110111000","10110001110","10001101110","10111011000","10111000110","10001110110",
  "11101110110","11010001110","11000101110","11011101000","11011100010","11011101110",
  "11101011000","11101000110","11100010110","11101101000","11101100010","11100011010",
  "11101111010","11001000010","11110001010","10100110000","10100001100","10010110000",
  "10010000110","10000101100","10000100110","10110010000","10110000100","10011010000",
  "10011000010","10000110100","10000110010","11000010010","11001010000","11110111010",
  "11000010100","10001111010","10100111100","10010111100","10010011110","10111100100",
  "10011110100","10011110010","11110100100","11110010100","11110010010","11011011110",
  "11011110110","11110110110","10101111000","10100011110","10001011110","10111101000",
  "10111100010","11110101000","11110100010","10111011110","10111101110","11101011110",
  "11110101110","11010000100","11010010000","11010011100","1100011101011",
];

// Matnni Code128-B shtrix-kod belgilariga aylantiradi (nazorat raqami bilan).
function code128B(text) {
  const START_B = 104, STOP = 106;
  const codes = [START_B];
  let sum = START_B;
  for (let i = 0; i < text.length; i++) {
    const v = text.charCodeAt(i) - 32;
    codes.push(v);
    sum += v * (i + 1);
  }
  codes.push(sum % 103);
  codes.push(STOP);
  return codes;
}

// Shtrix-kodni SVG rasm sifatida chizadi (kerak bo'lsa vertikal).
function renderCode128SVG(text, width = 500, height = 90, vertical = false) {
  const codes = code128B(text);
  const bits = codes.map(c => C128_PATTERNS[c] || "").join("");
  if (!bits.length) return '';
  const w = width / bits.length;
  let x = 0, rects = '';
  for (let i = 0; i < bits.length; i++) {
    if (bits[i] === '1') rects += `<rect x="${x.toFixed(3)}" y="0" width="${w.toFixed(3)}" height="${height - (vertical ? 0 : 20)}" fill="#000"/>`;
    x += w;
  }
  const label = vertical ? '' : `<text x="${width/2}" y="${height - 4}" text-anchor="middle" font-family="monospace" font-size="16" font-weight="700" letter-spacing="2">${formatBarcode(text)}</text>`;
  return `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">${rects}${label}</svg>`;
}

// Shtrix-kod raqamini o'qish oson bo'lishi uchun 3 tadan ajratadi.
function formatBarcode(s) {
  // "018016023235" -> "018 016 023 235"
  return s.replace(/(\d{3})(?=\d)/g, '$1 ');
}

// ===== QR =====
function renderQR(text, size = 100) {
  return `<img src="https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&margin=0&data=${encodeURIComponent(text)}" width="${size}" height="${size}" alt="QR"/>`;
}

// ===== To'liq yorliq (TezExpress stil) =====
function renderWaybill(o, opts = {}) {
  const barcode = o.barcode || '000000000000';
  const bcSpaced = formatBarcode(barcode);
  const receiverBranch = (o.receiver_branch || '').trim();
  // "7503 - JARQO'RG'ON" dan shahar nomini olish
  const bcMatch = receiverBranch.match(/^(\d+)\s*-\s*(.+)$/);
  const branchCode = bcMatch ? bcMatch[1] : '';
  const branchCity = bcMatch ? bcMatch[2] : receiverBranch;
  const topCity = (o.receiver_district || branchCity || 'POCHTA').toUpperCase().replace(/ (TUMANI|SHAHRI)$/i, '');
  const topNum = branchCode ? branchCode.slice(-2) : '';

  const senderOffice = (o.sender_branch || '').trim();
  const now = o.created || new Date().toLocaleString('ru-RU');
  const createdBy = o.created_by || '';

  const style = `
    <style>
      @page { size: A5; margin: 10mm; }
      * { box-sizing: border-box; }
      body { font-family: 'Arial', sans-serif; margin: 0; padding: 0; color: #000; }
      .wb { width: 500px; border: 3px solid #000; background: #fff; margin: 0 auto; position: relative; }
      .wb-top { background: #fff; text-align: center; padding: 8px 0 4px; font-size: 44px; font-weight: 900; letter-spacing: 1px; border-bottom: 3px solid #000; }
      .wb-barcode { text-align: center; padding: 10px 50px; border-bottom: 3px solid #000; display: flex; align-items: center; gap: 10px; justify-content: center; }
      .wb-barcode .logo { font-size: 28px; font-weight: 900; background: #000; color: #fff; padding: 4px 10px; border-radius: 4px; letter-spacing: 1px; }
      .wb-vert-left, .wb-vert-right {
        position: absolute; top: 60px; bottom: 60px; width: 45px;
        writing-mode: vertical-rl; transform: rotate(180deg);
        text-align: center; font-size: 34px; font-weight: 900; letter-spacing: 6px;
        display: flex; align-items: center; justify-content: center;
        background: #fff; color: #000;
      }
      .wb-vert-left { left: -45px; border-right: 3px solid #000; }
      .wb-vert-right { right: -45px; border-left: 3px solid #000; display:none; }
      .wb-section { border-bottom: 2px solid #000; display: flex; }
      .wb-side-lbl {
        width: 22px; writing-mode: vertical-rl; transform: rotate(180deg);
        text-align: center; font-size: 10px; font-weight: 700; padding: 6px 0;
        background: #f0f0f0; border-right: 2px solid #000;
        display: flex; align-items: center; justify-content: center;
      }
      .wb-content { flex: 1; padding: 8px 12px; font-size: 13px; line-height: 1.4; }
      .wb-branch { text-align: center; font-size: 18px; font-weight: 700; padding: 4px 0; }
      .wb-row { display: flex; }
      .wb-main { flex: 1; }
      .wb-price-box { width: 130px; border-left: 2px solid #000; text-align: center; padding: 10px 6px; display:flex; flex-direction:column; justify-content:center; }
      .wb-price-box .lbl { font-size: 10px; color: #333; text-transform: uppercase; }
      .wb-price-box .val { font-size: 24px; font-weight: 900; letter-spacing: 1px; }
      .wb-label { font-weight: 700; display: inline-block; }
      .wb-warn { font-size: 22px; font-weight: 900; padding: 6px 12px; }
      .wb-qr { width: 80px; padding: 6px; display: flex; align-items: center; justify-content: center; }
      .wb-meta { font-size: 10px; color: #333; padding: 2px 0; }
      .wb-print { display: block; width: 100%; padding: 12px; margin-top: 0; background: #f97316; color: #fff; border: none; font-size: 16px; font-weight: 700; cursor: pointer; letter-spacing: 2px; }
      .wb-print:hover { background: #ea580c; }
      .wb-opt-icon { font-size: 22px; padding: 4px 12px; }
      @media print { .wb-print { display: none; } body { background: #fff; } .wb-vert-left { left: 0; } }
    </style>
  `;

  const html = `
    <!doctype html><html><head><meta charset="utf-8"><title>${barcode}</title>${style}</head><body>
      <div class="wb">
        <div class="wb-vert-left">${bcSpaced}</div>

        <div class="wb-top">${esc(topCity)} ${topNum}</div>

        <div class="wb-barcode">
          <div class="logo">TEZ</div>
          ${renderCode128SVG(barcode, 350, 70)}
        </div>

        <div class="wb-section">
          <div class="wb-side-lbl">ФИЛИАЛ</div>
          <div class="wb-content">
            <div class="wb-branch">${esc(o.receiver_district || '')}<br>${esc(receiverBranch)}</div>
          </div>
        </div>

        <div class="wb-section">
          <div class="wb-side-lbl">ПОЛУЧАТЕЛЬ</div>
          <div class="wb-content wb-main" style="padding-right:0">
            <div class="wb-row">
              <div style="flex:1;padding-right:8px">
                <div><span class="wb-label">Ф.И.О:</span> ${esc(o.receiver_name || '')}</div>
                <div><span class="wb-label">АДРЕС:</span> ${esc(o.address || '')}</div>
                <div style="margin-top:6px"><span class="wb-label">ТЕЛЕФОН:</span> ${esc(o.receiver_phone || '')}</div>
              </div>
              <div style="font-size:22px;padding:6px">👤</div>
            </div>
          </div>
          <div class="wb-price-box">
            <div class="lbl">УСЛУГА TEZ</div>
            <div class="val">${fmtNum(o.price || 0)}</div>
          </div>
        </div>

        <div class="wb-section">
          <div class="wb-side-lbl">ОПЦИЯ</div>
          <div class="wb-opt-icon">💱</div>
        </div>

        <div class="wb-section">
          <div class="wb-side-lbl">ВЕС</div>
          <div class="wb-content">
            <div><span class="wb-label">Внутри:</span> ${esc((o.product || '').toUpperCase())}&nbsp;&nbsp;<span class="wb-label">Кол-во:</span> ${o.quantity || 1}</div>
            <div><span class="wb-label">Вес:</span> ${o.weight || 0} кг&nbsp;<span class="wb-label">Объем:</span> ${o.volume_cm3 || 0}&nbsp;<span class="wb-label">Упаковка:</span> ${esc(o.package || 'TEZ кор-1')}</div>
          </div>
        </div>

        <div class="wb-section">
          <div class="wb-side-lbl">ВНИМАНИЕ</div>
          <div class="wb-content"><div class="wb-warn">ОСТОРОЖНО!</div></div>
        </div>

        <div class="wb-section" style="border-bottom:none">
          <div class="wb-side-lbl">ОТПРАВИТЕЛЬ</div>
          <div class="wb-content wb-main">
            <div class="wb-row">
              <div style="flex:1;padding-right:8px">
                <div><span class="wb-label">Ф.И.О:</span> ${esc(o.sender_name || '')}</div>
                <div><span class="wb-label">АДРЕС:</span> ${esc(o.sender_address || senderOffice || '')}</div>
                <div><span class="wb-label">ТЕЛЕФОН:</span> ${esc(o.sender_phone || '')}</div>
                <div class="wb-meta">${esc(createdBy)}&nbsp;&nbsp;${esc(now)}</div>
              </div>
              <div style="font-size:22px;padding:6px">👤</div>
              <div class="wb-qr">${renderQR(barcode, 70)}</div>
            </div>
          </div>
        </div>

        <button class="wb-print" onclick="window.print()">ПЕЧАТЬ</button>
      </div>
    </body></html>
  `;
  return html;
}

// HTML uchun matnni xavfsiz qiladi.
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Sonni '1 234 567' ko'rinishida yozadi.
function fmtNum(n) {
  return Number(n || 0).toLocaleString('ru-RU').replace(/,/g, ' ');
}

// Yorliqni yangi oynada ko'rsatish
function openWaybill(o) {
  const html = renderWaybill(o);
  const w = window.open('', '_blank', 'width=600,height=800');
  if (!w) {
    alert('Popup bloklandi — brauzer sozlamalarida popup ga ruxsat bering');
    return;
  }
  w.document.open();
  w.document.write(html);
  w.document.close();
}

window.renderCode128SVG = renderCode128SVG;
window.renderQR = renderQR;
window.renderWaybill = renderWaybill;
window.openWaybill = openWaybill;
