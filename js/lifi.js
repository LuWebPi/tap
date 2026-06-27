/* ============================================================
 *  MODUL 4 — LiFi-ÜBERTRAGUNGSSYSTEM [Standalone]
 *  Sender: Text->Bits->Schwarz/Weiß-Blinken
 *  Empfänger: Kamera-Helligkeit->Bits->Text (CRC8-validiert)
 * ============================================================ */
import { el, badge, led, meterBar, ts, setContent, setupCanvas, textToBits, crc8 } from "./utils.js";

const PREAMBLE = "1010101010101010", START_FLAG = "01111110", END_FLAG = "01111110";
const DEFAULT_BIT_MS = 140;

function buildFrame(text) {
  const dataBytes = new TextEncoder().encode(text);
  const lenBits = dataBytes.length.toString(2).padStart(16, "0");
  const crcBits = crc8(dataBytes).toString(2).padStart(8, "0");
  const dataBits = Array.from(dataBytes).map((b) => b.toString(2).padStart(8, "0")).join("");
  return { bits: PREAMBLE + START_FLAG + lenBits + dataBits + crcBits + END_FLAG, dataBytes };
}

export function initLiFi(root) {
  let lifiMode = "sender";
  const $ = (id) => root.querySelector("#" + id);

  const setMode = (m) => {
    lifiMode = m;
    $("lifi-mode-badge").textContent = `MODUS: ${m === "sender" ? "SENDER" : "EMPFÄNGER"}`;
    $("lifi-sender-btn").className = m === "sender"
      ? "px-3 py-2.5 text-xs font-bold uppercase tracking-[0.18em] border border-cyber-green/60 text-cyber-green bg-cyber-green/10 box-glow-green clip-corner"
      : "px-3 py-2.5 text-xs font-bold uppercase tracking-[0.18em] border border-[#0c1620] text-[#4f8a73] hover:text-cyber-cyan clip-corner";
    $("lifi-receiver-btn").className = m === "receiver"
      ? "px-3 py-2.5 text-xs font-bold uppercase tracking-[0.18em] border border-cyber-cyan/60 text-cyber-cyan bg-cyber-cyan/10 box-glow-cyan clip-corner"
      : "px-3 py-2.5 text-xs font-bold uppercase tracking-[0.18em] border border-[#0c1620] text-[#4f8a73] hover:text-cyber-green clip-corner";
    renderContent();
  };

  let cleanupContent = null;
  const renderContent = () => {
    if (cleanupContent) cleanupContent();
    cleanupContent = null;
    const content = $("lifi-content"); content.innerHTML = "";
    const tpl = document.getElementById(lifiMode === "sender" ? "tpl-lifi-sender" : "tpl-lifi-receiver");
    content.appendChild(tpl.content.cloneNode(true));
    cleanupContent = lifiMode === "sender" ? initSender(content) : initReceiver(content);
  };

  const initSender = (c) => {
    let sending = false, bitMs = 140, bitIdx = 0;
    let frameBits = "", timer = null;
    const textEl = c.querySelector("#lifi-text"), flash = c.querySelector("#lifi-flash");
    const overlay = c.querySelector("#lifi-bit-overlay"), idle = c.querySelector("#lifi-idle");
    const btn = c.querySelector("#lifi-send-btn"), slider = c.querySelector("#lifi-bitms");

    const updatePreview = () => {
      c.querySelector("#lifi-char-count").textContent = `${textEl.value.length} Zeichen`;
      try { c.querySelector("#lifi-preview").textContent = buildFrame(textEl.value).bits.slice(0, 64) || "—"; } catch { /* noop */ }
    };
    updatePreview();
    textEl.addEventListener("input", updatePreview);

    slider.addEventListener("input", () => {
      bitMs = Number(slider.value);
      c.querySelector("#lifi-bitrate").textContent = `${bitMs}ms · ${(1000 / bitMs).toFixed(1)} bit/s`;
    });

    const send = () => {
      if (!textEl.value || sending) return;
      const { bits, dataBytes } = buildFrame(textEl.value);
      frameBits = bits; bitIdx = 0; sending = true;
      c.querySelector("#lifi-frame-info").innerHTML = `<div><div class="text-[9px] uppercase tracking-[0.25em] text-[#4f8a73]">GESAMT BITS</div><div class="text-2xl font-bold tabular-nums text-cyber-green">${bits.length}</div></div><div><div class="text-[9px] uppercase tracking-[0.25em] text-[#4f8a73]">DATA BYTES</div><div class="text-2xl font-bold tabular-nums text-cyber-cyan">${dataBytes.length}</div></div>`;
      btn.textContent = "■ Abbrechen"; btn.className = "flex-1 px-3 py-2 text-xs font-bold uppercase tracking-[0.18em] border border-cyber-red/50 text-cyber-red bg-cyber-red/10 hover:bg-cyber-red/20 clip-corner";
      idle.style.display = "none"; overlay.style.display = "flex";
      c.querySelector("#lifi-tx-led").className = "led on green"; c.querySelector("#lifi-tx-led").textContent = "TX";
      timer = setInterval(() => {
        if (bitIdx >= frameBits.length) {
          clearInterval(timer); timer = null; sending = false;
          flash.style.background = "#03060a"; overlay.style.display = "none"; idle.style.display = "flex";
          btn.textContent = "▶ Senden"; btn.className = "flex-1 px-3 py-2 text-xs font-bold uppercase tracking-[0.18em] border border-cyber-green/50 text-cyber-green bg-cyber-green/10 hover:bg-cyber-green/20 box-glow-green clip-corner";
          c.querySelector("#lifi-tx-led").className = "led muted"; c.querySelector("#lifi-tx-led").textContent = "IDLE";
          updateProgress(100); return;
        }
        const bit = frameBits[bitIdx];
        flash.style.background = bit === "1" ? "#ffffff" : "#000000";
        const valEl = c.querySelector("#lifi-bit-val");
        valEl.textContent = bit; valEl.style.color = bit === "1" ? "#000000" : "#00ff9c";
        c.querySelector("#lifi-bit-idx").textContent = `BIT ${bitIdx + 1}/${frameBits.length}`;
        bitIdx++; updateProgress((bitIdx / frameBits.length) * 100);
      }, bitMs);
    };

    const updateProgress = (p) => {
      setContent(c.querySelector("#lifi-progress"), meterBar({ label: "ÜBERTRAGUNG", rightLabel: `${p.toFixed(0)}%`, value: p, max: 100, tone: "green" }));
    };
    updateProgress(0);

    const stop = () => { if (timer) clearInterval(timer); timer = null; sending = false; flash.style.background = "#03060a"; overlay.style.display = "none"; idle.style.display = "flex"; btn.textContent = "▶ Senden"; btn.className = "flex-1 px-3 py-2 text-xs font-bold uppercase tracking-[0.18em] border border-cyber-green/50 text-cyber-green bg-cyber-green/10 hover:bg-cyber-green/20 box-glow-green clip-corner"; c.querySelector("#lifi-tx-led").className = "led muted"; c.querySelector("#lifi-tx-led").textContent = "IDLE"; };
    btn.addEventListener("click", () => sending ? stop() : send());
    return () => { if (timer) clearInterval(timer); };
  };

  const initReceiver = (c) => {
    let camOk = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
    let running = false, mode = "sim", brightness = 0, threshold = 130;
    let bits = "", decoded = "", status = "IDLE", logs = [];
    let stream = null, rafId = null, simTimer = null, rafGraph = null;
    let runningFlag = false;
    const video = c.querySelector("#lifi-video"), sampleCanvas = document.createElement("canvas");
    const graphCanvas = c.querySelector("#lifi-graph");
    const brightHist = { current: Array(120).fill(0) };
    const rxState = { phase: "WAIT", bits: "", minBright: 40, maxBright: 220 };

    const pushLog = (msg) => {
      logs = [`[${ts()}] ${msg}`, ...logs].slice(0, 12);
      setContent(c.querySelector("#lifi-rx-events"), ...logs.map((l, i) => el("div", { class: i === 0 ? "text-cyber-cyan" : "text-[#4f8a73]" }, l)));
    };

    const tryDecode = (allBits) => {
      const idx = allBits.indexOf(PREAMBLE + START_FLAG);
      if (idx < 0) return;
      const ps = idx + PREAMBLE.length + START_FLAG.length;
      if (allBits.length < ps + 16) return;
      const len = parseInt(allBits.slice(ps, ps + 16), 2);
      if (len > 1024) return;
      const de = ps + 16 + len * 8;
      if (allBits.length < de + 16) return;
      const dataBits = allBits.slice(ps + 16, de), crcBits = allBits.slice(de, de + 8), endBits = allBits.slice(de + 8, de + 16);
      const crcRecv = parseInt(crcBits, 2);
      const dataBytes = Uint8Array.from(dataBits.match(/.{1,8}/g)?.map((g) => parseInt(g, 2)) ?? []);
      if (endBits !== END_FLAG) return;
      if (crcRecv !== crc8(dataBytes)) { pushLog(`CRC-Fehler: recv=${crcRecv} calc=${crc8(dataBytes)}`); return; }
      decoded = new TextDecoder("utf-8", { fatal: false }).decode(dataBytes);
      status = "DECODED ✓"; pushLog(`Nachricht dekodiert: "${decoded}" (${len} Bytes, CRC ok)`);
      rxState.phase = "DONE";
      updateReadouts();
    };

    const processSample = (b) => {
      brightness = b;
      rxState.minBright = Math.min(rxState.minBright * 0.99 + 1, b);
      rxState.maxBright = Math.max(rxState.maxBright * 0.99, b);
      threshold = (rxState.minBright + rxState.maxBright) / 2;
      const bit = b > threshold ? "1" : "0";
      brightHist.current = [...brightHist.current.slice(-119), b];
      rxState.bits += bit;
      if (rxState.bits.length > 4096) rxState.bits = rxState.bits.slice(-2048);
      bits = rxState.bits.slice(-64);
      if (rxState.phase === "WAIT") {
        if (rxState.bits.includes(PREAMBLE + START_FLAG)) { rxState.phase = "DATA"; status = "EMPFANGE…"; pushLog("Synchronisation erkannt (Preambel + Start-Flag)."); }
      } else tryDecode(rxState.bits);
      updateReadouts();
    };

    const updateReadouts = () => {
      c.querySelector("#lifi-bright").textContent = Math.round(brightness);
      setContent(c.querySelector("#lifi-bright-bar"), meterBar({ label: "HELLIGKEIT", rightLabel: `${Math.round((brightness / 255) * 100)}%`, value: brightness, max: 255, tone: "cyan" }));
      const thrEl = c.querySelector("#lifi-bright-bar").parentElement.querySelector(".mb-label");
      // Schwelle-Anzeige anhängen
      c.querySelector("#lifi-bright-bar").appendChild(el("div", { class: "mt-1 text-[10px] text-[#4f8a73]" }, `Schwelle (adaptiv): ${Math.round(threshold)}`));
      c.querySelector("#lifi-bits").textContent = bits || "—";
      const dec = c.querySelector("#lifi-decoded");
      dec.innerHTML = decoded ? decoded : `<span class="text-[#4f8a73]/50">warte auf Signal…</span>`;
      const sbadge = c.querySelector("#lifi-status");
      sbadge.className = `badge ${status.startsWith("DECODED") ? "green" : status === "IDLE" ? "muted" : "amber"}`;
      sbadge.textContent = status;
      const rxb = c.querySelector("#lifi-rx-badge");
      rxb.className = `badge ${running ? (mode === "live" ? "cyan" : "amber") : "muted"}${running ? " pulse" : ""}`;
      rxb.textContent = running ? (mode === "live" ? "RX LIVE" : "RX SIM") : "STANDBY";
      c.querySelector("#lifi-sim-feed").style.display = mode === "sim" && running ? "flex" : "none";
    };

    const sampleLoop = () => {
      if (video.videoWidth > 0) {
        const w = 32, h = 24; sampleCanvas.width = w; sampleCanvas.height = h;
        const sctx = sampleCanvas.getContext("2d", { willReadFrequently: true });
        sctx.drawImage(video, 0, 0, w, h);
        const data = sctx.getImageData(0, 0, w, h).data;
        let sum = 0, count = 0;
        for (let y = h / 3; y < (h * 2) / 3; y++) for (let x = w / 3; x < (w * 2) / 3; x++) { const i = (y * w + x) * 4; sum += (data[i] + data[i + 1] + data[i + 2]) / 3; count++; }
        processSample(sum / count);
      }
      rafId = requestAnimationFrame(sampleLoop);
    };

    const startLive = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        video.srcObject = stream; await video.play();
        mode = "live"; rxState.phase = "WAIT"; rxState.bits = ""; rxState.minBright = 40; rxState.maxBright = 220;
        status = "SUCHE PREAMBEL…"; pushLog("LIVE-Modus · Kamera aktiv. Auf Blinken des Senders richten.");
        rafId = requestAnimationFrame(sampleLoop);
      } catch (err) { pushLog(`Kamera-Fehler: ${err.message} -> SIMULATION`); throw err; }
    };

    const startSim = () => {
      mode = "sim"; const SIM_MSG = "LiFi LIVE";
      const runOnce = () => {
        const { bits: fbits } = buildFrame(SIM_MSG);
        rxState.phase = "WAIT"; rxState.bits = ""; rxState.minBright = 40; rxState.maxBright = 220;
        status = "SUCHE PREAMBEL…"; pushLog("SIM-Modus · simuliere Empfang einer Test-Nachricht.");
        let i = 0;
        simTimer = setInterval(() => {
          if (i >= fbits.length) { clearInterval(simTimer); simTimer = null; if (runningFlag) setTimeout(runOnce, 1800); return; }
          const bit = fbits[i]; processSample(bit === "1" ? 220 + Math.random() * 30 : 15 + Math.random() * 25); i++;
        }, 90);
      };
      runOnce();
    };

    const handleStart = async () => {
      running = true; runningFlag = true; decoded = ""; bits = "";
      const btn = c.querySelector("#lifi-rx-btn"); btn.textContent = "■ Stop"; btn.className = "flex-1 px-3 py-2 text-xs font-bold uppercase tracking-[0.18em] border border-cyber-red/50 text-cyber-red bg-cyber-red/10 hover:bg-cyber-red/20 clip-corner";
      updateReadouts();
      if (camOk) { try { await startLive(); return; } catch { /* fallback */ } }
      startSim();
    };

    const handleStop = () => {
      running = false; runningFlag = false;
      if (rafId) cancelAnimationFrame(rafId);
      if (simTimer) clearInterval(simTimer);
      stream?.getTracks().forEach((t) => t.stop()); stream = null; status = "IDLE";
      const btn = c.querySelector("#lifi-rx-btn"); btn.textContent = "▶ Empfang starten"; btn.className = "flex-1 px-3 py-2 text-xs font-bold uppercase tracking-[0.18em] border border-cyber-cyan/50 text-cyber-cyan bg-cyber-cyan/10 hover:bg-cyber-cyan/20 box-glow-cyan clip-corner";
      updateReadouts();
    };

    // Graph
    const drawGraph = () => {
      const ctx = setupCanvas(graphCanvas);
      const w = graphCanvas.clientWidth, h = graphCanvas.clientHeight;
      ctx.fillStyle = "rgba(3,6,10,0.5)"; ctx.fillRect(0, 0, w, h);
      const thY = h - (threshold / 255) * h;
      ctx.strokeStyle = "rgba(255,176,0,0.5)"; ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(0, thY); ctx.lineTo(w, thY); ctx.stroke(); ctx.setLineDash([]);
      const hist = brightHist.current;
      ctx.strokeStyle = "#00e5ff"; ctx.shadowColor = "#00e5ff"; ctx.shadowBlur = 6; ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i < hist.length; i++) { const x = (i / (hist.length - 1)) * w, y = h - (hist[i] / 255) * h; if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
      ctx.stroke(); ctx.shadowBlur = 0;
      rafGraph = requestAnimationFrame(drawGraph);
    };

    updateReadouts();
    c.querySelector("#lifi-rx-btn").addEventListener("click", () => running ? handleStop() : handleStart());
    rafGraph = requestAnimationFrame(drawGraph);
    return () => { if (rafId) cancelAnimationFrame(rafId); if (rafGraph) cancelAnimationFrame(rafGraph); if (simTimer) clearInterval(simTimer); stream?.getTracks().forEach((t) => t.stop()); };
  };

  $("lifi-sender-btn").addEventListener("click", () => setMode("sender"));
  $("lifi-receiver-btn").addEventListener("click", () => setMode("receiver"));
  renderContent();
  return () => { if (cleanupContent) cleanupContent(); };
}
