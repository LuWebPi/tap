/* ============================================================
 *  Z-SENSOR-SUITE — Shared Utilities (vanilla JS, ES Modules)
 *  Wiederverwendbare Helfer für alle 4 Module: DOM-Erzeugung,
 *  Badges, MeterBars, Logs, Canvas-Setup.
 * ============================================================ */

/** Erzeugt ein DOM-Element mit Klassen + Attributen + Kindern. */
export function el(tag, opts = {}, ...children) {
  const node = document.createElement(tag);
  if (opts.class) node.className = opts.class;
  if (opts.id) node.id = opts.id;
  if (opts.text) node.textContent = opts.text;
  if (opts.html) node.innerHTML = opts.html;
  if (opts.style) node.setAttribute("style", opts.style);
  if (opts.attrs) for (const [k, v] of Object.entries(opts.attrs)) node.setAttribute(k, v);
  for (const c of children) {
    if (c == null || c === false) continue;
    node.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
  }
  return node;
}

/** Badge (z.B. "LIVE", "SIMULATION"). tone = green|cyan|amber|red|muted */
export function badge(text, tone = "green", pulse = false) {
  return el("span", { class: `badge ${tone}${pulse ? " pulse" : ""}` }, text);
}

/** LED-Statusleuchte. */
export function led(text, tone = "muted", on = false) {
  const cls = on ? `led on ${tone}` : `led ${tone}`;
  return el("span", { class: cls }, text);
}

/** Horizontale Messbalken-Anzeige. */
export function meterBar({ value, max = 100, tone = "green", label, rightLabel }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  const wrap = el("div", { class: `meter-bar ${tone}` });
  if (label || rightLabel) {
    wrap.appendChild(el("div", { class: "mb-label" }, label || "", el("span", {}, rightLabel || "")));
  }
  wrap.appendChild(el("div", { class: "mb-track" }, el("div", { class: "mb-fill", style: `width:${pct}%` })));
  return wrap;
}

/** Zeitstempel für Logs. */
export function ts() {
  return new Date().toLocaleTimeString("de-DE", { hour12: false });
}

/** Setzt den Inhalt eines Elements (ersetzt Kinder). */
export function setContent(node, ...children) {
  node.innerHTML = "";
  for (const c of children) {
    if (c == null || c === false) continue;
    node.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
  }
  return node;
}

/** Setzt Canvas-Auflösung auf Device-Pixel-Ratio und skaliert Context. */
export function setupCanvas(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const size = canvas.clientWidth;
  if (canvas.width !== size * dpr || canvas.height !== size * dpr) {
    canvas.width = size * dpr;
    canvas.height = size * dpr;
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

/** Berechnet Distanz aus RSSI (Log-Distance Path-Loss Modell). */
export function rssiToDistance(rssi, txPower = -59, n = 2.7) {
  if (rssi === 0) return -1;
  return Math.max(0.1, Math.pow(10, (txPower - rssi) / (10 * n)));
}

/** Text -> UTF-8 Bytes -> Bit-Strom. */
export function textToBits(text) {
  const bytes = new TextEncoder().encode(text);
  return Array.from(bytes).map((b) => b.toString(2).padStart(8, "0")).join("");
}

/** CRC8 (Polynom 0x07). */
export function crc8(bytes) {
  let crc = 0;
  for (const b of bytes) {
    crc ^= b;
    for (let i = 0; i < 8; i++) crc = crc & 0x80 ? ((crc << 1) ^ 0x07) & 0xff : (crc << 1) & 0xff;
  }
  return crc;
}
