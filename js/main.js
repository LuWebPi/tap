/* ============================================================
 *  Z-SENSOR-SUITE — Main Shell (Standalone, ES Modules)
 *  ------------------------------------------------------------
 *  Steuert Modul-Auswahl (Sidebar + Mobile), Header-Uhr,
 *  Footer-Status und lädt das aktive Modul per Template.
 * ============================================================ */
import { el } from "./utils.js";
import { initBleRadar } from "./ble-radar.js";
import { initWebSonar } from "./web-sonar.js";
import { initMagneto } from "./magneto.js";
import { initLiFi } from "./lifi.js";

const MODULES = [
  { id: "ble", index: "MOD-01", title: "BLE-RADAR", subtitle: "Funk-Ortung", tone: "green", api: "Web Bluetooth API", tpl: "tpl-ble", init: initBleRadar,
    desc: "Scannt die Umgebung nach Bluetooth-Low-Energy-Geräten, liest die Signalstärke (RSSI) und berechnet die Distanz — visualisiert als pulsierende Kontakte auf einem animierten Radarschirm." },
  { id: "sonar", index: "MOD-02", title: "WEB-SONAR", subtitle: "Akustische Ortung", tone: "cyan", api: "Web Audio API", tpl: "tpl-sonar", init: initWebSonar,
    desc: "Sendet hochfrequente Ping-Töne über den Lautsprecher und nimmt das Echo über das Mikrofon auf. Aus der Latenz wird die Distanz zum Hindernis berechnet und als Oszilloskop-Welle dargestellt." },
  { id: "magneto", index: "MOD-03", title: "MAGNETO-DETEKTOR", subtitle: "Metalldetektor", tone: "amber", api: "Generic Sensor API", tpl: "tpl-magneto", init: initMagneto,
    desc: "Misst das Magnetfeld über das Magnetometer (µT), berechnet den Betrag √(X²+Y²+Z²) und zeigt analoge Tacho-Nadel + Live-Graph. Bei Anomalien ertönt ein Klick-Sound und das Gerät vibriert." },
  { id: "lifi", index: "MOD-04", title: "LiFi-SYSTEM", subtitle: "Optisches Hacking", tone: "red", api: "Screen + Camera API", tpl: "tpl-lifi", init: initLiFi,
    desc: "Optische Datenübertragung: Der Sender wandelt Text in Binärcode und lässt den Bildschirm schwarz/weiß blinken. Der Empfänger analysiert die Kamera-Helligkeit und dekodiert den Bit-Strom live zurück zu Text." },
];

const ICONS = {
  ble: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><path d="M12 12 L20 6"/></svg>',
  sonar: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12 Q5 4 8 12 T14 12 T20 12 T26 12"/><path d="M2 16 Q5 12 8 16 T14 16 T20 16" opacity="0.5"/></svg>',
  magneto: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 18 A9 9 0 0 1 21 18"/><path d="M12 18 L17 9"/><circle cx="12" cy="18" r="1.5" fill="currentColor"/></svg>',
  lifi: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M13 2 L4 14 H11 L9 22 L20 9 H13 Z"/></svg>',
};

let active = "ble";
let cleanupActive = null;

function renderSidebar() {
  const list = document.getElementById("module-list");
  list.innerHTML = "";
  for (const m of MODULES) {
    const tile = el("button", { class: `mod-tile clip-corner ${active === m.id ? "active " + m.tone : ""}` });
    tile.innerHTML = `<div class="flex items-center gap-3 w-full">
      <div class="flex h-9 w-9 items-center justify-center border shrink-0 ${active === m.id ? "border-current" : "border-[#0c1620]"}">${ICONS[m.id]}</div>
      <div class="min-w-0 flex-1">
        <div class="flex items-center gap-2"><span class="text-[9px] tracking-[0.25em] text-[#4f8a73]">${m.index}</span>${active === m.id ? '<span class="h-1.5 w-1.5 rounded-full bg-current pulse-dot"></span>' : ""}</div>
        <div class="text-xs font-bold uppercase tracking-[0.12em] truncate ${active === m.id ? "text-glow-" + m.tone : ""}">${m.title}</div>
        <div class="text-[10px] text-[#4f8a73] truncate">${m.subtitle}</div>
      </div></div>`;
    tile.addEventListener("click", () => selectModule(m.id));
    list.appendChild(tile);
  }
  // Mobile
  const mobile = document.getElementById("mobile-modules");
  mobile.innerHTML = "";
  for (const m of MODULES) {
    const btn = el("button", { class: `shrink-0 px-3 py-2 border clip-corner text-[10px] font-bold uppercase tracking-[0.15em] ${active === m.id ? (m.tone === "green" ? "border-cyber-green/60 text-cyber-green bg-cyber-green/10" : m.tone === "cyan" ? "border-cyber-cyan/60 text-cyber-cyan bg-cyber-cyan/10" : m.tone === "amber" ? "border-cyber-amber/60 text-cyber-amber bg-cyber-amber/10" : "border-cyber-red/60 text-cyber-red bg-cyber-red/10") : "border-[#0c1620] text-[#4f8a73]"}` });
    btn.innerHTML = `<span class="opacity-60 mr-1">${m.index}</span>${m.title}`;
    btn.addEventListener("click", () => selectModule(m.id));
    mobile.appendChild(btn);
  }
}

function renderHeader() {
  const m = MODULES.find((x) => x.id === active);
  const hdr = document.getElementById("module-header");
  hdr.innerHTML = "";
  hdr.appendChild(el("div", { class: "flex items-center gap-2 flex-wrap" },
    el("span", { class: `text-[10px] tracking-[0.3em] font-bold text-cyber-${m.tone}` }, m.index),
    el("span", { class: "h-3 w-px bg-[#0c1620]" }),
    el("span", { class: "badge muted" }, m.api)));
  hdr.appendChild(el("h1", { class: `mt-1 text-2xl sm:text-3xl font-black tracking-[0.15em] uppercase text-cyber-${m.tone} text-glow-${m.tone}` }, m.title));
  hdr.appendChild(el("p", { class: "mt-1.5 text-[11px] sm:text-xs text-[#4f8a73] max-w-3xl leading-relaxed" }, m.desc));
  document.getElementById("foot-mod").textContent = m.title;
}

function selectModule(id) {
  if (id === active) return;
  if (cleanupActive) { try { cleanupActive(); } catch { /* noop */ } cleanupActive = null; }
  active = id;
  renderSidebar();
  renderHeader();
  const content = document.getElementById("module-content");
  content.innerHTML = "";
  content.classList.remove("animate-in"); void content.offsetWidth; content.classList.add("animate-in");
  const m = MODULES.find((x) => x.id === id);
  const tpl = document.getElementById(m.tpl);
  content.appendChild(tpl.content.cloneNode(true));
  cleanupActive = m.init(content);
}

// Live-Uhr
function tick() {
  const now = new Date();
  const t = now.toLocaleTimeString("de-DE", { hour12: false });
  document.getElementById("clock").textContent = t;
  document.getElementById("foot-time").textContent = t;
  document.getElementById("date").textContent = now.toLocaleDateString("de-DE");
}

// Boot
renderSidebar();
renderHeader();
// Initialen Modul-Inhalt laden (selectModule würde wegen active===id früh returnen)
{
  const m = MODULES.find((x) => x.id === active);
  const content = document.getElementById("module-content");
  content.appendChild(document.getElementById(m.tpl).content.cloneNode(true));
  cleanupActive = m.init(content);
}
tick();
setInterval(tick, 1000);
