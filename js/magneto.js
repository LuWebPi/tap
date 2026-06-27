/* ============================================================
 *  MODUL 3 — MAGNETO-DETEKTOR [Standalone]
 *  Generic Sensor API (Magnetometer) · |B|=√(X²+Y²+Z²)
 *  Tacho-Nadel + Live-Graph + Klick-Sound + Vibration
 * ============================================================ */
import { el, badge, led, meterBar, ts, setContent, setupCanvas } from "./utils.js";

const EARTH_FIELD = 48, ALERT_THRESHOLD = 85, MAX_GAUGE = 150, HISTORY = 120;

export function initMagneto(root) {
  let supported = "Magnetometer" in window;
  let running = false, mode = "sim", field = EARTH_FIELD, alert = false, peak = EARTH_FIELD;
  let xyz = { x: 0, y: 0, z: 0 };
  let history = Array(HISTORY).fill(EARTH_FIELD);
  let logs = [];
  let sensor = null, simTimer = null, actx = null, rafId = null;
  let needle = EARTH_FIELD, alertCooldown = 0;

  const $ = (id) => root.querySelector("#" + id);
  const gauge = $("mag-gauge"), graph = $("mag-graph");
  const historyRef = { current: history };

  const pushLog = (msg) => {
    logs = [`[${ts()}] ${msg}`, ...logs].slice(0, 12);
    setContent($("mag-events"), ...logs.map((l, i) => el("div", { class: i === 0 ? "text-cyber-green" : "text-[#4f8a73]" + (l.includes("ANOMALIE") ? " text-cyber-red" : "") }, l)));
  };

  const playClick = () => {
    try {
      if (!actx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; actx = new AC(); }
      if (actx.state === "suspended") actx.resume();
      const osc = actx.createOscillator(), gain = actx.createGain();
      osc.type = "square"; osc.frequency.value = 1450;
      gain.gain.setValueAtTime(0.0001, actx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.25, actx.currentTime + 0.002);
      gain.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + 0.04);
      osc.connect(gain).connect(actx.destination); osc.start(); osc.stop(actx.currentTime + 0.05);
    } catch { /* noop */ }
  };

  const checkAlert = (value) => {
    const over = value > ALERT_THRESHOLD; const now = Date.now();
    if (over && now - alertCooldown > 600) {
      alertCooldown = now; alert = true; playClick();
      try { const intensity = Math.min(200, 40 + (value - ALERT_THRESHOLD) * 4); navigator.vibrate?.([intensity, 40, intensity]); } catch { /* noop */ }
      pushLog(`⚠ ANOMALIE ${value.toFixed(1)}µT > ${ALERT_THRESHOLD}µT — METALL?`);
    } else if (!over) alert = false;
  };

  const ingest = (x, y, z) => {
    const mag = Math.sqrt(x * x + y * y + z * z);
    xyz = { x, y, z }; field = mag; peak = Math.max(peak, mag); needle = mag;
    historyRef.current = [...historyRef.current.slice(-(HISTORY - 1)), mag];
    history = historyRef.current;
    checkAlert(mag); updateReadouts();
  };

  const renderStatus = () => {
    setContent($("mag-status"),
      badge(running ? (mode === "live" ? "LIVE-SCAN" : "SIMULATION") : "STANDBY", running ? (mode === "live" ? "green" : "amber") : "muted", running),
      badge(alert ? "⚠ METALL-ALARM" : "FELD NORMAL", alert ? "red" : "muted", alert),
      badge(`MAGNETOMETER: ${supported ? "BEREIT" : "N/A"}`, supported ? "green" : "red"),
      el("span", { class: "text-[10px] text-cyber-amber/80" }, `|B|=√(X²+Y²+Z²) · Erde≈${EARTH_FIELD}µT · Alarm>${ALERT_THRESHOLD}µT`));
    $("mag-led").className = `led ${alert ? "on red" : running ? "on green" : "muted"}`;
    $("mag-led").textContent = running ? "SENSING" : "OFF";
    $("mag-alarm-led").className = `led ${alert ? "red" : "muted"}`;
    $("mag-alarm-led").textContent = alert ? "ALARM" : "OK";
    $("mag-haptic").className = `led ${navigator.vibrate ? "on cyan" : "muted"}`;
    $("mag-haptic").textContent = navigator.vibrate ? "HAPTIC OK" : "NO HAPTIC";
  };

  const updateReadouts = () => {
    $("mag-x").innerHTML = `${xyz.x.toFixed(1)} <span class="text-sm text-[#4f8a73]">µT</span>`;
    $("mag-y").innerHTML = `${xyz.y.toFixed(1)} <span class="text-sm text-[#4f8a73]">µT</span>`;
    $("mag-z").innerHTML = `${xyz.z.toFixed(1)} <span class="text-sm text-[#4f8a73]">µT</span>`;
    const delta = field - EARTH_FIELD;
    setContent($("mag-delta"), meterBar({ label: "ANOMALIE Δ", rightLabel: `${delta >= 0 ? "+" : ""}${delta.toFixed(1)}µT`, value: Math.abs(delta), max: 80, tone: alert ? "red" : "amber" }));
    $("mag-peak").innerHTML = `${peak.toFixed(1)} <span class="text-sm text-[#4f8a73]">µT</span>`;
    $("mag-field").innerHTML = `${field.toFixed(1)} <span class="text-sm text-[#4f8a73]">µT</span>`;
  };

  const startLive = async () => {
    try {
      if (navigator.permissions) { try { const r = await navigator.permissions.query({ name: "magnetometer" }); if (r.state === "denied") throw new Error("verweigert"); } catch { /* noop */ } }
      sensor = new Magnetometer({ frequency: 25 });
      sensor.addEventListener("reading", () => { const r = sensor.reading; if (r) ingest(r.x ?? 0, r.y ?? 0, r.z ?? 0); });
      sensor.addEventListener("error", (e) => pushLog(`Sensor-Fehler: ${e.error?.message ?? "?"}`));
      sensor.start(); mode = "live"; pushLog("LIVE-Modus · Magnetometer aktiv @25Hz");
    } catch (err) { pushLog(`Fehler: ${err.message} -> SIMULATION`); throw err; }
  };

  const startSim = () => {
    mode = "sim"; peak = EARTH_FIELD; let t = 0, anomalyActive = false, anomalyStart = 0;
    pushLog("SIM-Modus · Magnetfeld-Simulation");
    simTimer = setInterval(() => {
      t += 0.04;
      let mag = EARTH_FIELD + Math.sin(t * 1.3) * 1.5 + (Math.random() - 0.5) * 2;
      if (!anomalyActive && Math.random() < 0.03) { anomalyActive = true; anomalyStart = t; }
      if (anomalyActive) { const dur = t - anomalyStart; mag += Math.max(0, 70 * Math.exp(-Math.pow((dur - 1.2) / 0.7, 2))); if (dur > 3) anomalyActive = false; }
      const ang = t * 0.7, x = mag * Math.cos(ang) * 0.6, y = mag * Math.sin(ang) * 0.6, z = Math.sqrt(Math.max(0, mag * mag - x * x - y * y));
      ingest(x, y, z);
    }, 80);
  };

  const handleStart = async () => {
    running = true; peak = EARTH_FIELD; historyRef.current = Array(HISTORY).fill(EARTH_FIELD); history = historyRef.current;
    $("mag-btn").textContent = "■ Stop";
    $("mag-btn").className = "mt-3 w-full px-3 py-2 text-xs font-bold uppercase tracking-[0.18em] border border-cyber-red/50 text-cyber-red bg-cyber-red/10 hover:bg-cyber-red/20 clip-corner";
    renderStatus();
    if (supported) { try { await startLive(); return; } catch { /* fallback */ } }
    startSim();
  };

  const handleStop = () => {
    running = false; alert = false;
    if (simTimer) clearInterval(simTimer); simTimer = null;
    try { sensor?.stop(); } catch { /* noop */ } sensor = null;
    $("mag-btn").textContent = "▶ Detektor starten";
    $("mag-btn").className = "mt-3 w-full px-3 py-2 text-xs font-bold uppercase tracking-[0.18em] border border-cyber-green/50 text-cyber-green bg-cyber-green/10 hover:bg-cyber-green/20 box-glow-green clip-corner";
    renderStatus(); pushLog("Detektor gestoppt.");
  };

  // Canvas
  const draw = () => {
    // Gauge
    const gctx = setupCanvas(gauge);
    const gw = gauge.clientWidth, gh = gauge.clientHeight;
    const cx = gw / 2, cy = gh * 0.82, R = Math.min(gw, gh) * 0.62;
    gctx.clearRect(0, 0, gw, gh);
    const startA = Math.PI * 0.75, endA = Math.PI * 2.25, totalA = endA - startA;
    const drawArc = (from, to, color) => { gctx.beginPath(); gctx.lineWidth = 10; gctx.strokeStyle = color; gctx.arc(cx, cy, R, startA + from * totalA, startA + to * totalA); gctx.stroke(); };
    drawArc(0, 0.55, "rgba(0,255,156,0.5)"); drawArc(0.55, 0.8, "rgba(255,176,0,0.6)"); drawArc(0.8, 1, "rgba(255,59,59,0.7)");
    gctx.fillStyle = "rgba(214,255,233,0.7)"; gctx.font = "9px monospace";
    for (let i = 0; i <= 10; i++) {
      const a = startA + (i / 10) * totalA;
      const x1 = cx + Math.cos(a) * (R - 16), y1 = cy + Math.sin(a) * (R - 16), x2 = cx + Math.cos(a) * (R - 6), y2 = cy + Math.sin(a) * (R - 6);
      gctx.strokeStyle = "rgba(214,255,233,0.4)"; gctx.lineWidth = i % 5 === 0 ? 2 : 1;
      gctx.beginPath(); gctx.moveTo(x1, y1); gctx.lineTo(x2, y2); gctx.stroke();
      if (i % 2 === 0) { const tx = cx + Math.cos(a) * (R - 28), ty = cy + Math.sin(a) * (R - 28); gctx.fillText(((MAX_GAUGE * i) / 10).toFixed(0), tx - 6, ty + 3); }
    }
    needle = needle * 0.8 + field * 0.2;
    const val = Math.max(0, Math.min(MAX_GAUGE, needle));
    const na = startA + (val / MAX_GAUGE) * totalA;
    const nx = cx + Math.cos(na) * (R - 22), ny = cy + Math.sin(na) * (R - 22);
    gctx.strokeStyle = alert ? "#ff3b3b" : "#00ff9c"; gctx.shadowColor = alert ? "#ff3b3b" : "#00ff9c"; gctx.shadowBlur = 12; gctx.lineWidth = 3;
    gctx.beginPath(); gctx.moveTo(cx, cy); gctx.lineTo(nx, ny); gctx.stroke(); gctx.shadowBlur = 0;
    gctx.fillStyle = "#00e5ff"; gctx.beginPath(); gctx.arc(cx, cy, 5, 0, Math.PI * 2); gctx.fill();
    gctx.fillStyle = alert ? "#ff3b3b" : "#00ff9c"; gctx.font = "bold 22px monospace"; gctx.textAlign = "center";
    gctx.fillText(val.toFixed(1), cx, cy - R * 0.45);
    gctx.font = "9px monospace"; gctx.fillStyle = "rgba(214,255,233,0.6)"; gctx.fillText("µT", cx, cy - R * 0.45 + 12); gctx.textAlign = "left";

    // Graph
    const grctx = setupCanvas(graph);
    const pw = graph.clientWidth, ph = graph.clientHeight;
    grctx.fillStyle = "rgba(3,6,10,0.5)"; grctx.fillRect(0, 0, pw, ph);
    grctx.strokeStyle = "rgba(0,255,156,0.08)";
    for (let i = 1; i < 5; i++) { grctx.beginPath(); grctx.moveTo(0, (ph / 5) * i); grctx.lineTo(pw, (ph / 5) * i); grctx.stroke(); }
    const thY = ph - (ALERT_THRESHOLD / MAX_GAUGE) * ph;
    grctx.strokeStyle = "rgba(255,59,59,0.5)"; grctx.setLineDash([4, 4]);
    grctx.beginPath(); grctx.moveTo(0, thY); grctx.lineTo(pw, thY); grctx.stroke(); grctx.setLineDash([]);
    const h = historyRef.current;
    grctx.strokeStyle = alert ? "#ff3b3b" : "#00ff9c"; grctx.shadowColor = alert ? "#ff3b3b" : "#00ff9c"; grctx.shadowBlur = 6; grctx.lineWidth = 1.5;
    grctx.beginPath();
    for (let i = 0; i < h.length; i++) { const x = (i / (h.length - 1)) * pw, y = ph - (Math.min(MAX_GAUGE, h[i]) / MAX_GAUGE) * ph; if (i === 0) grctx.moveTo(x, y); else grctx.lineTo(x, y); }
    grctx.stroke(); grctx.shadowBlur = 0;
    grctx.lineTo(pw, ph); grctx.lineTo(0, ph); grctx.closePath();
    grctx.fillStyle = alert ? "rgba(255,59,59,0.12)" : "rgba(0,255,156,0.08)"; grctx.fill();
    rafId = requestAnimationFrame(draw);
  };

  renderStatus(); updateReadouts();
  if (!supported) pushLog("Magnetometer API nicht verfügbar -> SIMULATION aktiv");
  else pushLog("Magnetometer API erkannt. Sensor bereit.");
  $("mag-btn").addEventListener("click", () => running ? handleStop() : handleStart());
  rafId = requestAnimationFrame(draw);
  return () => { if (rafId) cancelAnimationFrame(rafId); handleStop(); if (actx && actx.state !== "closed") actx.close().catch(() => {}); };
}
