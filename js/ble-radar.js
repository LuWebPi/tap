/* ============================================================
 *  MODUL 1 — BLE-RADAR (Funk-Ortung) [Standalone, vanilla JS]
 *  ------------------------------------------------------------
 *  Web Bluetooth API Scan + RSSI→Distanz + Canvas-Radar.
 *  SIM-Modus bei fehlender Hardware.
 * ============================================================ */
import { el, badge, led, meterBar, ts, setContent, setupCanvas, rssiToDistance } from "./utils.js";

const DEFAULT_TX_POWER = -59;
const PATH_LOSS_N = 2.7;
const MAX_RANGE_M = 15;
const SIM_NAMES = ["NEON-BEACON", "GHST-A4F2", "ORBIT-7C", "WRAITH-X", "PULSE-9B", "DRIFT-00", "RELAY-1E", "VOID-3D"];

export function initBleRadar(root) {
  let supported = null;
  let scanning = false;
  let mode = "sim";
  let blips = [];
  let sweep = 0;
  let sweepDeg = 0;
  let logs = [];
  let scanRef = null;
  let simTimer = null;
  let rafId = null;

  const $ = (id) => root.querySelector("#" + id);
  const canvas = $("ble-canvas");
  const blipsRef = { current: [] };

  const pushLog = (msg) => {
    logs = [`[${ts()}] ${msg}`, ...logs].slice(0, 12);
    setContent($("ble-events"), ...logs.map((l, i) => el("div", { class: i === 0 ? "text-cyber-green" : "text-[#4f8a73]" }, l)));
  };

  const renderStatus = () => {
    const tone = scanning ? (mode === "live" ? "green" : "amber") : "muted";
    setContent($("ble-status"),
      badge(scanning ? (mode === "live" ? "LIVE-SCAN" : "SIMULATION") : "STANDBY", tone, scanning),
      badge(`BLE-API: ${supported === null ? "..." : supported ? "BEREIT" : "NICHT VERFÜGBAR"}`, supported ? "green" : "red"),
      supported === false ? el("span", { class: "text-[10px] text-cyber-amber/80" }, "HTTPS + Chrome/Edge Android erforderlich — Demo-Modus aktiv.") : null
    );
    $("ble-led").className = `led ${scanning ? (mode === "live" ? "on green" : "on amber") : "muted"}`;
    $("ble-led").textContent = scanning ? "ACTIVE" : "IDLE";
  };

  const addBlip = (id, name, rssi, txPower) => {
    const tx = txPower ?? DEFAULT_TX_POWER;
    const distance = rssiToDistance(rssi, tx, PATH_LOSS_N);
    const existing = blips.find((b) => b.id === id);
    if (existing) {
      const sm = existing.rssi * 0.6 + rssi * 0.4;
      existing.rssi = sm;
      existing.distance = rssiToDistance(sm, tx, PATH_LOSS_N);
      existing.radius = Math.min(1, existing.distance / MAX_RANGE_M);
      existing.lastSeen = Date.now();
      existing.hits++;
    } else {
      blips.push({ id, name, rssi, txPower: tx, distance, radius: Math.min(1, distance / MAX_RANGE_M), angle: Math.random() * Math.PI * 2, lastSeen: Date.now(), hits: 1 });
      pushLog(`Kontakt: ${name} @ ${rssi.toFixed(0)} dBm (${distance.toFixed(2)}m)`);
    }
    blipsRef.current = blips;
    updateReadouts();
  };

  const updateReadouts = () => {
    $("ble-count").textContent = blips.length;
    $("ble-contacts").textContent = String(blips.length).padStart(2, "0");
    const avg = blips.length ? blips.reduce((s, b) => s + b.rssi, 0) / blips.length : 0;
    $("ble-rssi").innerHTML = `${blips.length ? avg.toFixed(0) : "--"} <span class="text-sm text-[#4f8a73]">dBm</span>`;
    const nearest = blips.length ? [...blips].sort((a, b) => a.distance - b.distance)[0] : null;
    const wrap = $("ble-nearest");
    if (nearest) {
      setContent(wrap, meterBar({ label: "NÄCHSTER KONTAKT", rightLabel: `${nearest.distance.toFixed(2)}m`, value: nearest.distance, max: MAX_RANGE_M, tone: "amber" }),
        el("div", { class: "text-[10px] text-[#4f8a73]" }, `${nearest.name} · RSSI ${nearest.rssi.toFixed(0)} dBm · ${nearest.hits} Pakete`));
    } else {
      setContent(wrap, el("div", { class: "text-[10px] text-[#4f8a73]" }, "Keine Kontakte — Scan starten."));
    }
    const logWrap = $("ble-log");
    logWrap.innerHTML = "";
    if (blips.length === 0) logWrap.appendChild(el("div", { class: "p-3 text-[10px] text-[#4f8a73]" }, "— leer —"));
    for (const b of blips) {
      logWrap.appendChild(el("div", { class: "flex items-center justify-between px-3 py-1.5 text-[10px]" },
        el("span", { class: "text-cyber-green truncate" }, b.name),
        el("span", { class: "text-[#4f8a73] tabular-nums" }, `${b.rssi.toFixed(0)}dBm`),
        el("span", { class: "text-cyber-cyan tabular-nums" }, `${b.distance.toFixed(2)}m`)));
    }
  };

  // Canvas-Animation
  const draw = () => {
    const ctx = setupCanvas(canvas);
    const size = canvas.clientWidth;
    const cx = size / 2, cy = size / 2, R = size / 2 - 6;
    ctx.fillStyle = "rgba(3,6,10,0.55)";
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = "rgba(0,255,156,0.18)";
    ctx.lineWidth = 1;
    for (let i = 1; i <= 4; i++) { ctx.beginPath(); ctx.arc(cx, cy, (R * i) / 4, 0, Math.PI * 2); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(cx - R, cy); ctx.lineTo(cx + R, cy); ctx.moveTo(cx, cy - R); ctx.lineTo(cx, cy + R); ctx.stroke();
    ctx.fillStyle = "rgba(0,255,156,0.45)"; ctx.font = "9px monospace";
    for (let i = 1; i <= 4; i++) ctx.fillText(`${((MAX_RANGE_M * i) / 4).toFixed(1)}m`, cx + 3, cy - (R * i) / 4 + 10);
    sweep = (sweep + 0.025) % (Math.PI * 2);
    sweepDeg = ((sweep * 180) / Math.PI) % 360 | 0;
    $("ble-sweep").textContent = String(sweepDeg).padStart(3, "0");
    if (ctx.createConicGradient) {
      const grad = ctx.createConicGradient(sweep, cx, cy);
      grad.addColorStop(0, "rgba(0,255,156,0.45)");
      grad.addColorStop(0.08, "rgba(0,255,156,0.05)");
      grad.addColorStop(1, "rgba(0,255,156,0)");
      ctx.fillStyle = grad; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
    }
    const now = Date.now();
    for (const b of blipsRef.current) {
      const age = now - b.lastSeen;
      if (age > 12000) continue;
      const r = b.radius * R;
      const x = cx + Math.cos(b.angle) * r, y = cy + Math.sin(b.angle) * r;
      const pulse = 0.5 + 0.5 * Math.sin(now / 220 + b.angle * 6);
      const fresh = age < 1500;
      ctx.strokeStyle = fresh ? "rgba(0,255,156,0.9)" : "rgba(0,229,255,0.5)";
      ctx.beginPath(); ctx.arc(x, y, 4 + pulse * 6, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = fresh ? "#00ff9c" : "#00e5ff";
      ctx.beginPath(); ctx.arc(x, y, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "rgba(214,255,233,0.85)"; ctx.font = "9px monospace";
      ctx.fillText(`${b.name} ${b.distance.toFixed(1)}m`, x + 8, y + 3);
    }
    ctx.fillStyle = "#00e5ff"; ctx.beginPath(); ctx.arc(cx, cy, 3, 0, Math.PI * 2); ctx.fill();
    rafId = requestAnimationFrame(draw);
  };

  const startSim = () => {
    mode = "sim";
    const seed = SIM_NAMES.slice(0, 4).map((name) => ({ id: Math.random().toString(36).slice(2, 8), name, rssi: -40 - Math.random() * 45, drift: (Math.random() - 0.5) * 4 }));
    seed.forEach((s, i) => setTimeout(() => addBlip(s.id, s.name, s.rssi), i * 350));
    simTimer = setInterval(() => {
      const pick = seed[Math.floor(Math.random() * seed.length)];
      pick.rssi = Math.max(-95, Math.min(-35, pick.rssi + pick.drift));
      addBlip(pick.id, pick.name, pick.rssi);
      if (Math.random() < 0.12) addBlip(Math.random().toString(36).slice(2, 8), SIM_NAMES[Math.floor(Math.random() * SIM_NAMES.length)], -55 - Math.random() * 35);
    }, 1100);
  };

  const startLive = async () => {
    const bt = navigator.bluetooth;
    if (!bt) throw new Error("Bluetooth nicht verfügbar");
    try {
      if (bt.requestLEScan) {
        navigator.addEventListener("advertisementreceived", (e) => {
          const r = e.result;
          if (!r || r.rssi == null) return;
          addBlip(r.device.id, r.device.name || `DEV-${r.device.id.slice(0, 4)}`, r.rssi, r.txPower);
        });
        scanRef = await bt.requestLEScan({ acceptAllAdvertisements: true });
        mode = "live"; pushLog("LIVE-Scan aktiv (requestLEScan). Suche BLE-Geräte...");
        return;
      }
      pushLog("requestLEScan fehlt -> Geräteauswahl-Dialog (Fallback).");
      const device = await bt.requestDevice({ acceptAllDevices: true, optionalServices: [] });
      pushLog(`Gerät ausgewählt: ${device.name || device.id}`);
      if (device.watchAdvertisements) {
        device.addEventListener("advertisementreceived", (e) => addBlip(device.id, device.name || `DEV-${device.id.slice(0, 4)}`, e.rssi ?? -60 - Math.random() * 25));
        await device.watchAdvertisements();
      } else {
        simTimer = setInterval(() => addBlip(device.id, device.name || "DEV", -50 - Math.random() * 35), 1200);
      }
      mode = "live";
    } catch (err) { pushLog(`Fehler: ${err.message}`); throw err; }
  };

  const handleStart = async () => {
    scanning = true; blips = []; blipsRef.current = [];
    $("ble-btn").textContent = "■ Stop";
    $("ble-btn").className = "w-full px-3 py-2 text-xs font-bold uppercase tracking-[0.18em] border border-cyber-red/50 text-cyber-red bg-cyber-red/10 hover:bg-cyber-red/20 clip-corner";
    renderStatus(); updateReadouts();
    if (supported) { try { await startLive(); return; } catch { pushLog("LIVE fehlgeschlagen -> SIMULATION"); } }
    startSim();
  };

  const handleStop = () => {
    scanning = false;
    try { scanRef?.stop(); } catch { /* noop */ }
    scanRef = null;
    if (simTimer) clearInterval(simTimer);
    simTimer = null;
    $("ble-btn").textContent = "▶ Scan starten";
    $("ble-btn").className = "w-full px-3 py-2 text-xs font-bold uppercase tracking-[0.18em] border border-cyber-green/50 text-cyber-green bg-cyber-green/10 hover:bg-cyber-green/20 box-glow-green clip-corner";
    renderStatus();
    pushLog("Scan gestoppt.");
  };

  // Init
  supported = !!(navigator.bluetooth);
  if (!supported) { mode = "sim"; pushLog("Web Bluetooth API nicht verfügbar -> SIMULATION aktiv"); }
  else pushLog("Web Bluetooth API erkannt. Bereit zum Scan.");
  renderStatus(); updateReadouts();
  $("ble-btn").addEventListener("click", () => scanning ? handleStop() : handleStart());
  rafId = requestAnimationFrame(draw);

  // Cleanup-Funktion zurückgeben
  return () => {
    if (rafId) cancelAnimationFrame(rafId);
    if (simTimer) clearInterval(simTimer);
    try { scanRef?.stop(); } catch { /* noop */ }
  };
}
