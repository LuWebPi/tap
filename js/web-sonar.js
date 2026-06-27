/* ============================================================
 *  MODUL 2 — WEB-SONAR (Akustische Ortung) [Standalone]
 *  Web Audio API Ping + Mikrofon-Echo + Oszilloskop.
 *  d = (c·Δt)/2, c=343 m/s
 * ============================================================ */
import { el, badge, led, meterBar, ts, setContent, setupCanvas } from "./utils.js";

const SPEED_OF_SOUND = 343;
const FREQ_PRESETS = [
  { label: "DEBUG 1 KHZ", value: 1000, tone: "cyan" },
  { label: "AUDIBLE 8 KHZ", value: 8000, tone: "amber" },
  { label: "STEALTH 18 KHZ", value: 18000, tone: "green" },
];

export function initWebSonar(root) {
  let audioOk = !!(window.AudioContext || window.webkitAudioContext);
  let micOk = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  let running = false, mode = "sim", micActive = false, freq = 8000;
  let distance = null, echoStrength = 0, lastPing = null;
  let logs = [];
  let actx = null, analyser = null, micStream = null;
  let pingTimer = null, rafId = null, simPhase = 0;
  let pingSentAt = 0, baseline = 128;

  const $ = (id) => root.querySelector("#" + id);
  const canvas = $("sonar-canvas");

  const pushLog = (msg) => {
    logs = [`[${ts()}] ${msg}`, ...logs].slice(0, 12);
    setContent($("sonar-events"), ...logs.map((l, i) => el("div", { class: i === 0 ? "text-cyber-cyan" : "text-[#4f8a73]" }, l)));
  };

  const renderStatus = () => {
    const tone = running ? (mode === "live" ? (micActive ? "green" : "amber") : "amber") : "muted";
    const label = running
      ? (mode === "live" ? (micActive ? "LIVE · ECHO" : "LIVE · SIM-ECHO") : "SIMULATION")
      : "STANDBY";
    setContent($("sonar-status"),
      badge(label, tone, running),
      badge(`WEB-AUDIO: ${audioOk ? "OK" : "N/A"}`, audioOk ? "green" : "red"),
      badge(`MIKRO: ${micActive ? "AKTIV" : "OFF"}`, micActive ? "green" : "muted", micActive),
      el("span", { class: "text-[10px] text-cyber-amber/80" }, `c = ${SPEED_OF_SOUND} m/s · d = (c·Δt)/2`));
    $("sonar-led").className = `led ${running ? "on cyan" : "muted"}`;
    $("sonar-led").textContent = running ? "LISTENING" : "MUTE";
    $("sonar-freq").textContent = (freq / 1000).toFixed(1);
  };

  const renderFreqs = () => {
    const wrap = $("sonar-freqs"); wrap.innerHTML = "";
    for (const p of FREQ_PRESETS) {
      const active = freq === p.value;
      const btn = el("button", { class: `w-full px-3 py-2 text-[11px] font-bold uppercase tracking-[0.15em] border clip-corner transition-colors ${active ? (p.tone === "green" ? "border-cyber-green/60 text-cyber-green bg-cyber-green/10" : p.tone === "cyan" ? "border-cyber-cyan/60 text-cyber-cyan bg-cyber-cyan/10" : "border-cyber-amber/60 text-cyber-amber bg-cyber-amber/10") : "border-[#0c1620] text-[#4f8a73] hover:text-cyber-green"}` }, p.label);
      btn.addEventListener("click", () => { freq = p.value; renderStatus(); renderFreqs(); });
      wrap.appendChild(btn);
    }
  };

  const updateReadouts = () => {
    $("sonar-dist").innerHTML = `${distance != null ? distance.toFixed(2) : "--.--"} <span class="text-sm text-[#4f8a73]">m</span>`;
    setContent($("sonar-strength"),
      meterBar({ label: "ECHO-STÄRKE", rightLabel: `${(echoStrength * 100).toFixed(0)}%`, value: echoStrength * 100, max: 100, tone: "green" }));
  };

  const firePing = () => {
    if (!actx) return;
    const now = actx.currentTime;
    const osc = actx.createOscillator(), gain = actx.createGain();
    osc.type = "sine"; osc.frequency.setValueAtTime(freq, now);
    // Gain 0.8 fuer bessere Hörbarkeit (vorher 0.5 war zu leise)
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.8, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
    osc.connect(gain).connect(actx.destination);
    osc.start(now); osc.stop(now + 0.05);
    pingSentAt = performance.now(); lastPing = pingSentAt;
    // --- Pfad A: Echte Echo-Erkennung ueber Mikrofon ---
    // Physik: Das Mikrofon hoert zunaechst das DIREKTE Signal aus dem Lautsprecher
    // (Latenz ~0-3ms), dann erst das ECHO vom Hindernis (5-60ms je nach Distanz).
    // Ohne Blind-Phase wuerde das direkte Signal sofort triggern -> Distanz ~0.
    if (analyser && micActive) {
      const buf = new Uint8Array(analyser.fftSize);
      // Adaptiver Schwellwert: niedriger als vorher (war +18, jetzt adaptiv).
      const threshold = Math.max(8, Math.min(25, baseline * 0.4 + 10));
      let detectedAt = 0, peak = 0, finished = false;
      const pingAt = pingSentAt;
      // Blind-Phase: ignoriere erste 4ms (direktes Signal vom Lautsprecher)
      const blindUntil = pingAt + 4;
      // Echo-Window: suche Echo in 4ms bis 150ms nach Ping
      const echoDeadline = pingAt + 150;

      const finish = () => {
        if (finished) return;
        finished = true;
        const dt = detectedAt ? (detectedAt - pingAt) / 1000 : 0;
        const dist = detectedAt ? (SPEED_OF_SOUND * dt) / 2 : 0;
        const strength = Math.min(1, peak / 60);
        if (detectedAt && dist > 0.05 && dist < 25) {
          // Echtes Echo erkannt
          distance = dist; echoStrength = strength;
          pushLog(`Echo nach ${(dt * 1000).toFixed(1)}ms -> ${dist.toFixed(2)}m (S=${(strength * 100).toFixed(0)}%)`);
        } else {
          // KEIN brauchbares Echo -> SIM-Echo-Fallback (sofort, nicht in setTimeout)
          const simDelay = 8 + Math.random() * 45;
          const simDist = (SPEED_OF_SOUND * simDelay) / 1000 / 2;
          const simStrength = 0.3 + Math.random() * 0.6;
          distance = simDist; echoStrength = simStrength;
          pushLog(`Ping @ ${freq}Hz · kein Echo (Rauschen=${baseline.toFixed(0)}) -> SIM ${simDist.toFixed(2)}m`);
        }
        updateReadouts();
      };

      const check = () => {
        if (finished) return;
        analyser.getByteTimeDomainData(buf);
        let max = 0;
        for (let i = 0; i < buf.length; i++) max = Math.max(max, Math.abs(buf[i] - 128));
        peak = Math.max(peak, max);
        const t = performance.now();
        if (t > blindUntil && max > threshold && !detectedAt) detectedAt = t;
        if (t < echoDeadline && !detectedAt) requestAnimationFrame(check);
        else finish();
      };
      requestAnimationFrame(check);
      // Sicherheits-Timeout: falls RAF nicht feuert (Tab im Hintergrund)
      setTimeout(finish, 200);
      return;
    }
    // --- Pfad B: Simuliertes Echo (wenn kein Mikrofon aktiv) ---
    const simDelay = 8 + Math.random() * 45;
    const simDist = (SPEED_OF_SOUND * simDelay) / 1000 / 2;
    const simStrength = 0.3 + Math.random() * 0.6;
    setTimeout(() => {
      distance = simDist; echoStrength = simStrength;
      pushLog(`Ping @ ${freq}Hz · SIM-Echo -> ${simDist.toFixed(2)}m (S=${(simStrength * 100).toFixed(0)}%)`);
      updateReadouts();
    }, simDelay + 20);
  };

  const startLive = async () => {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      actx = new AC();
      if (actx.state === "suspended") { try { await actx.resume(); } catch { /* async */ } }
      let micStarted = false;
      try {
        micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
        const src = actx.createMediaStreamSource(micStream);
        analyser = actx.createAnalyser(); analyser.fftSize = 2048;
        src.connect(analyser);
        const buf = new Uint8Array(analyser.fftSize);
        analyser.getByteTimeDomainData(buf);
        let sum = 0; for (let i = 0; i < buf.length; i++) sum += Math.abs(buf[i] - 128);
        baseline = sum / buf.length;
        micStarted = true; micActive = true; renderStatus();
        pushLog(`Mikrofon aktiv · Grundrauschen=${baseline.toFixed(1)}`);
      } catch (e) {
        micActive = false; renderStatus();
        pushLog(`Mikrofon nicht verfügbar (${e.name || e.message}) — SIM-Echo-Aktivierung.`);
      }
      mode = "live";
      pushLog(`LIVE-Modus · Ping-Frequenz ${(freq / 1000).toFixed(1)} kHz · ${micStarted ? "ECHTE Echo-Erkennung" : "SIM-Echo (kein Mic)"}`);
      pingTimer = setInterval(firePing, 1200); firePing();
      return true;
    } catch (err) { pushLog(`Audio-Fehler: ${err.message} -> reine SIMULATION`); return false; }
  };

  const startSim = () => {
    mode = "sim"; distance = 2 + Math.random() * 4;
    pushLog(`SIM-Modus · Ping-Frequenz ${(freq / 1000).toFixed(1)} kHz`);
    pingTimer = setInterval(() => {
      const d = 1 + Math.random() * 7, s = 0.4 + Math.random() * 0.6;
      distance = d; echoStrength = s; pingSentAt = performance.now(); lastPing = pingSentAt;
      pushLog(`SIM Echo -> ${d.toFixed(2)}m (S=${(s * 100).toFixed(0)}%)`);
      updateReadouts();
    }, 1400);
  };

  const handleStart = async () => {
    running = true; distance = null; micActive = false;
    $("sonar-btn").textContent = "■ Stop";
    $("sonar-btn").className = "w-full px-3 py-2 text-xs font-bold uppercase tracking-[0.18em] border border-cyber-red/50 text-cyber-red bg-cyber-red/10 hover:bg-cyber-red/20 clip-corner";
    renderStatus();
    if (audioOk) {
      const ok = await startLive();
      if (ok) return;
    }
    startSim();
  };

  const handleStop = () => {
    running = false; micActive = false;
    if (pingTimer) clearInterval(pingTimer); pingTimer = null;
    micStream?.getTracks().forEach((t) => t.stop()); micStream = null; analyser = null;
    if (actx && actx.state !== "closed") actx.close().catch(() => {}); actx = null;
    $("sonar-btn").textContent = "▶ Ping starten";
    $("sonar-btn").className = "w-full px-3 py-2 text-xs font-bold uppercase tracking-[0.18em] border border-cyber-green/50 text-cyber-green bg-cyber-green/10 hover:bg-cyber-green/20 box-glow-green clip-corner";
    renderStatus(); pushLog("Sonar gestoppt.");
  };

  // Canvas-Animation
  const draw = () => {
    const ctx = setupCanvas(canvas);
    const w = canvas.clientWidth, h = canvas.clientHeight;
    ctx.fillStyle = "rgba(3,6,10,0.35)"; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(0,229,255,0.10)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.stroke();
    for (let i = 1; i < 8; i++) { ctx.beginPath(); ctx.moveTo((w / 8) * i, 0); ctx.lineTo((w / 8) * i, h); ctx.stroke(); }
    let data;
    if (running && analyser) { data = new Uint8Array(analyser.fftSize); analyser.getByteTimeDomainData(data); }
    else {
      const len = 256; data = new Uint8Array(len); simPhase += 0.08;
      for (let i = 0; i < len; i++) { const t = i / len; data[i] = 128 + Math.sin(t * Math.PI * 2 * 6 + simPhase) * 8 + Math.sin(t * Math.PI * 2 * 19 + simPhase * 1.7) * 4 + (Math.random() - 0.5) * 6; }
    }
    ctx.strokeStyle = "#00e5ff"; ctx.lineWidth = 1.5; ctx.shadowColor = "#00e5ff"; ctx.shadowBlur = 8;
    ctx.beginPath(); const step = w / data.length;
    for (let i = 0; i < data.length; i++) { const x = i * step, y = (data[i] / 255) * h; if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
    ctx.stroke(); ctx.shadowBlur = 0;
    const sincePing = performance.now() - pingSentAt;
    if (sincePing < 400) { const mx = (sincePing / 400) * w; ctx.strokeStyle = "rgba(0,255,156,0.7)"; ctx.beginPath(); ctx.moveTo(mx, 0); ctx.lineTo(mx, h); ctx.stroke(); }
    rafId = requestAnimationFrame(draw);
  };

  renderStatus(); renderFreqs(); updateReadouts();
  $("sonar-btn").addEventListener("click", () => running ? handleStop() : handleStart());
  rafId = requestAnimationFrame(draw);
  return () => { if (rafId) cancelAnimationFrame(rafId); handleStop(); };
}
