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

/** Erkennt iOS / iPadOS / iPhone-Safari. Web Bluetooth wird dort
 *  offiziell NICHT unterstützt (Apple hat es nie implementiert). */
function detectIOS() {
  if (typeof navigator === "undefined") return { ios: false, reason: "" };
  const ua = navigator.userAgent || "";
  const isIPad = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const isIPhone = /iPhone/.test(ua);
  const isIPod = /iPod/.test(ua);
  if (isIPad || isIPhone || isIPod) {
    return { ios: true, reason: isIPad ? "iPadOS" : isIPhone ? "iPhone iOS" : "iPod iOS" };
  }
  return { ios: false, reason: "" };
}

function randId(len = 6) {
  const chars = "ABCDEF0123456789";
  let s = "";
  for (let i = 0; i < len; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

export function initBleRadar(root) {
  let supported = null;
  let iosInfo = detectIOS();
  let scanning = false;
  let mode = "sim";
  let blips = [];
  let sweep = 0;
  let sweepDeg = 0;
  let logs = [];
  let scanRef = null;
  let simTimer = null;
  let rafId = null;
  // Manual-Modus Eingabefelder
  let manualName = "";
  let manualRssi = -65;

  const $ = (id) => root.querySelector("#" + id);
  const canvas = $("ble-canvas");
  const blipsRef = { current: [] };

  const pushLog = (msg) => {
    logs = [`[${ts()}] ${msg}`, ...logs].slice(0, 12);
    setContent($("ble-events"), ...logs.map((l, i) => el("div", { class: i === 0 ? "text-cyber-green" : "text-[#4f8a73]" }, l)));
  };

  const renderStatus = () => {
    const tone = scanning ? (mode === "live" ? "green" : mode === "manual" ? "cyan" : "amber") : "muted";
    const label = scanning ? (mode === "live" ? "LIVE-SCAN" : mode === "manual" ? "MANUAL" : "SIMULATION") : "STANDBY";
    const badges = [
      badge(label, tone, scanning),
      badge(`BLE-API: ${supported === null ? "..." : supported ? "BEREIT" : "NICHT VERFÜGBAR"}`, supported ? "green" : "red"),
    ];
    if (iosInfo.ios) badges.push(badge(`⚠ ${iosInfo.reason.toUpperCase()}`, "amber", true));
    if (supported === false && !iosInfo.ios) badges.push(el("span", { class: "text-[10px] text-cyber-amber/80" }, "HTTPS + Chrome/Edge Android erforderlich — Demo-Modus aktiv."));
    if (iosInfo.ios) badges.push(el("span", { class: "text-[10px] text-cyber-amber/80" }, 'iOS/iPadOS unterstuetzt kein Web Bluetooth in Safari. MANUAL-Modus verwenden oder "Bluefy"/"WebBLE"-Browser-Apps.'));
    setContent($("ble-status"), ...badges);
    $("ble-led").className = `led ${scanning ? (mode === "live" ? "on green" : mode === "manual" ? "on cyan" : "on amber") : "muted"}`;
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

  // --- 6) MANUAL-Modus (iOS-Fallback): Nutzer trägt Geräte manuell ein ---
  const enableManual = () => {
    mode = "manual"; scanning = true;
    renderManualPanel();
    renderStatus();
    pushLog("MANUAL-Modus aktiv. Geräte unten eintragen -> auf Radar platzieren.");
  };

  const addManualDevice = () => {
    const name = (manualName || `DEV-${randId(4)}`).trim().slice(0, 24);
    const rssi = Math.max(-100, Math.min(-30, Number(manualRssi) || -65));
    addBlip(`MAN-${randId(6)}`, name, rssi);
    manualName = "";
    const nameInput = root.querySelector("#ble-manual-name");
    if (nameInput) nameInput.value = "";
    renderManualPanel();
  };

  const clearBlips = () => {
    blips = []; blipsRef.current = []; updateReadouts();
    pushLog("Kontakte gelöscht.");
  };

  // Manual-Eingabepanel dynamisch rendern (nur im Manual-Modus sichtbar)
  const renderManualPanel = () => {
    let panel = root.querySelector("#ble-manual-panel");
    if (mode !== "manual") {
      if (panel) panel.remove();
      return;
    }
    if (!panel) {
      // Panel in den rechten Steuerungsbereich einfügen (nach SCAN CONTROL)
      const controlPanel = root.querySelector("#ble-btn")?.closest(".hud-panel");
      if (!controlPanel) return;
      panel = el("div", { id: "ble-manual-panel", class: "hud-panel clip-corner" });
      panel.setAttribute("data-tone", "cyan");
      controlPanel.parentNode.insertBefore(panel, controlPanel.nextSibling);
    }
    panel.innerHTML = "";
    const header = el("div", { class: "flex items-center justify-between gap-2 px-3 py-2 border-b border-cyber-cyan/40 text-[11px] font-bold uppercase tracking-[0.22em] text-cyber-cyan" },
      el("span", { class: "flex items-center gap-2" }, el("span", { class: "h-2 w-2 bg-cyber-cyan" }), "MANUAL EINGABE"),
      badge("iOS-FRIENDLY", "cyan", true));
    panel.appendChild(header);
    const body = el("div", { class: "p-3 sm:p-4 space-y-2" });
    body.appendChild(el("p", { class: "text-[10px] text-[#4f8a73] leading-relaxed" },
      "Trage ein BLE-Geraet manuell ein (Name + RSSI in dBm). Werte typisch: ", el("span", { class: "text-cyber-cyan" }, "-40"), " (nah) bis ", el("span", { class: "text-cyber-cyan" }, "-90"), " (weit). Aus 'LightBlue', 'nRF Connect' oder 'Bluefy'."));
    // Name input
    const nameWrap = el("div");
    nameWrap.appendChild(el("label", { class: "text-[9px] uppercase tracking-[0.2em] text-[#4f8a73]" }, "GERÄTENAME"));
    const nameInput = el("input", { id: "ble-manual-name", type: "text", placeholder: "z.B. MY-BEACON-01", maxlength: "24", value: manualName });
    nameInput.className = "w-full mt-1 bg-black/60 border border-cyber-cyan/30 text-cyber-cyan px-2 py-1.5 text-sm font-mono focus:outline-none focus:border-cyber-cyan/60 clip-corner placeholder:text-[#4f8a73]/50";
    nameInput.addEventListener("input", (e) => { manualName = e.target.value; });
    nameInput.addEventListener("keydown", (e) => { if (e.key === "Enter") addManualDevice(); });
    nameWrap.appendChild(nameInput);
    body.appendChild(nameWrap);
    // RSSI slider
    const rssiWrap = el("div");
    const rssiLabel = el("div", { class: "flex items-center justify-between" },
      el("label", { class: "text-[9px] uppercase tracking-[0.2em] text-[#4f8a73]" }, "RSSI"),
      el("span", { class: "text-[10px] text-cyber-amber tabular-nums" }, `${manualRssi} dBm ≈ ${rssiToDistance(manualRssi, DEFAULT_TX_POWER, PATH_LOSS_N).toFixed(2)}m`));
    rssiWrap.appendChild(rssiLabel);
    const rssiInput = el("input", { id: "ble-manual-rssi", type: "range", min: "-100", max: "-30", step: "1", value: String(manualRssi) });
    rssiInput.className = "w-full mt-1 accent-cyan-400";
    rssiInput.addEventListener("input", (e) => {
      manualRssi = Number(e.target.value);
      rssiLabel.lastChild.textContent = `${manualRssi} dBm ≈ ${rssiToDistance(manualRssi, DEFAULT_TX_POWER, PATH_LOSS_N).toFixed(2)}m`;
    });
    rssiWrap.appendChild(rssiInput);
    body.appendChild(rssiWrap);
    // Add button
    const addBtn = el("button", { class: "w-full px-3 py-2 text-xs font-bold uppercase tracking-[0.18em] border border-cyber-cyan/50 text-cyber-cyan bg-cyber-cyan/10 hover:bg-cyber-cyan/20 box-glow-cyan clip-corner" }, "+ Gerät auf Radar setzen");
    addBtn.addEventListener("click", addManualDevice);
    body.appendChild(addBtn);
    panel.appendChild(body);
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
  iosInfo = detectIOS();
  if (!supported) {
    // Auf iOS automatisch den Manual-Modus vorschlagen (funktioniert überall)
    mode = iosInfo.ios ? "manual" : "sim";
    if (iosInfo.ios) {
      pushLog(`${iosInfo.reason} erkannt — Web Bluetooth nicht verfügbar. Manual-Modus aktiv.`);
    } else {
      pushLog("Web Bluetooth API nicht verfügbar -> SIMULATION aktiv");
    }
  } else {
    if (iosInfo.ios) pushLog(`${iosInfo.reason} erkannt. Web Bluetooth nur in speziellen Browsern (Bluefy/WebBLE) verfügbar.`);
    else pushLog("Web Bluetooth API erkannt. Bereit zum Scan.");
  }
  renderStatus(); updateReadouts();
  // Manuel-Panel initial rendern falls iOS
  if (mode === "manual") { scanning = true; renderManualPanel(); }

  $("ble-btn").addEventListener("click", () => scanning && mode !== "manual" ? handleStop() : (mode === "manual" ? null : handleStart()));
  // Modus-Wechsel-Buttons (dynamisch zum Scan-Control hinzufügen)
  const controlPanel = root.querySelector("#ble-btn")?.closest(".hud-panel");
  if (controlPanel) {
    const modeBar = el("div", { class: "grid grid-cols-3 gap-1.5 mb-2" });
    const mkModeBtn = (label, m, tone, disabled) => {
      const btn = el("button", { class: `px-2 py-1.5 text-[10px] font-bold uppercase tracking-[0.12em] border clip-corner transition-colors ${mode === m ? `border-cyber-${tone}/60 text-cyber-${tone} bg-cyber-${tone}/10` : disabled ? "border-[#0c1620] text-[#4f8a73]/40 opacity-50 cursor-not-allowed" : "border-[#0c1620] text-[#4f8a73] hover:text-cyber-" + tone}` }, label);
      if (!disabled) btn.addEventListener("click", () => {
        if (mode === m) return;
        if (scanning && mode !== "manual") handleStop();
        if (m === "live") handleStart();
        else if (m === "sim") { startSim(); scanning = true; renderStatus(); }
        else if (m === "manual") enableManual();
      });
      return btn;
    };
    modeBar.appendChild(mkModeBtn("▶ LIVE", "live", "green", !supported));
    modeBar.appendChild(mkModeBtn("◈ SIM", "sim", "amber", false));
    modeBar.appendChild(mkModeBtn("✎ MANUAL", "manual", "cyan", false));
    const btnParent = $("ble-btn").parentNode;
    btnParent.parentNode.insertBefore(modeBar, btnParent);
  }
  rafId = requestAnimationFrame(draw);

  // Cleanup-Funktion zurückgeben
  return () => {
    if (rafId) cancelAnimationFrame(rafId);
    if (simTimer) clearInterval(simTimer);
    try { scanRef?.stop(); } catch { /* noop */ }
  };
}
