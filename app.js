(() => {
  "use strict";

  const STORAGE_KEY = "luckyspin_demo_state_v1";
  const INITIAL_BALANCE = 10000;
  const TOPUP_AMOUNT = 5000;
  const MAX_HISTORY = 80;
  const TWO_PI = Math.PI * 2;
  const POINTER_ANGLE = -Math.PI / 2;

  const MODES = {
    low: {
      label: "Santai",
      hint: "Volatilitas rendah — sering dapat kembali sebagian atau profit kecil, maks 2×.",
      slices: [2, 0.5, 1.5, 0.5, 1.2, 0.5, 1.5, 0.5, 1.2, 0.5, 1.5, 0],
    },
    medium: {
      label: "Standar",
      hint: "Peluang seimbang — ada zona 0×, pengali 1×–2×, dan puncak 4×.",
      slices: [4, 0, 1.5, 0, 2, 0, 1.2, 0.5, 1, 0, 1.2, 0],
    },
    high: {
      label: "Ekstrem",
      hint: "Volatilitas tinggi — banyak zona 0×, namun punya jackpot 8×.",
      slices: [8, 0, 0, 1.5, 0, 0, 1.5, 0, 0, 0.5, 0, 0],
    },
  };

  const defaultState = () => ({
    balance: INITIAL_BALANCE,
    bet: 100,
    mode: "medium",
    soundOn: true,
    stats: {
      spins: 0,
      wins: 0,
      wagered: 0,
      payout: 0,
      bestWin: 0,
      peakBalance: INITIAL_BALANCE,
    },
    history: [],
  });

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      const base = defaultState();
      return {
        ...base,
        ...parsed,
        stats: { ...base.stats, ...(parsed.stats || {}) },
        history: Array.isArray(parsed.history) ? parsed.history.slice(0, MAX_HISTORY) : [],
        mode: MODES[parsed.mode] ? parsed.mode : "medium",
      };
    } catch {
      return defaultState();
    }
  }

  let state = loadState();
  let wheelRotation = 0;
  let isSpinning = false;
  let autoRemaining = 0;
  let autoTimer = null;
  let lastTickSlice = -1;
  let audioCtx = null;

  // DOM References
  const el = {
    balanceDisplay: document.getElementById("balanceDisplay"),
    topupBtn: document.getElementById("topupBtn"),
    soundBtn: document.getElementById("soundBtn"),
    betInput: document.getElementById("betInput"),
    halfBtn: document.getElementById("halfBtn"),
    doubleBtn: document.getElementById("doubleBtn"),
    maxBtn: document.getElementById("maxBtn"),
    presetBtns: Array.from(document.querySelectorAll(".preset-btn")),
    segBtns: Array.from(document.querySelectorAll(".seg-btn")),
    modeHint: document.getElementById("modeHint"),
    rtpChip: document.getElementById("rtpChip"),
    spinBtn: document.getElementById("spinBtn"),
    hubSpinBtn: document.getElementById("hubSpinBtn"),
    autoCountSelect: document.getElementById("autoCountSelect"),
    autoBtn: document.getElementById("autoBtn"),
    sim100Btn: document.getElementById("sim100Btn"),
    sim1000Btn: document.getElementById("sim1000Btn"),
    resetBtn: document.getElementById("resetBtn"),
    resultBanner: document.getElementById("resultBanner"),
    wheelCanvas: document.getElementById("wheelCanvas"),
    confettiCanvas: document.getElementById("confettiCanvas"),
    wheelPointer: document.querySelector(".wheel-pointer"),
    multiplierStrip: document.getElementById("multiplierStrip"),
    tabBtns: Array.from(document.querySelectorAll(".tab-btn")),
    tabPanes: Array.from(document.querySelectorAll(".tab-pane")),
    miniSpins: document.getElementById("miniSpins"),
    miniProfit: document.getElementById("miniProfit"),
    historyList: document.getElementById("historyList"),
    statSpins: document.getElementById("statSpins"),
    statWinRate: document.getElementById("statWinRate"),
    statWagered: document.getElementById("statWagered"),
    statPayout: document.getElementById("statPayout"),
    statActualRtp: document.getElementById("statActualRtp"),
    statHouseEdge: document.getElementById("statHouseEdge"),
    statBestWin: document.getElementById("statBestWin"),
    statPeakBalance: document.getElementById("statPeakBalance"),
    oddsBetRef: document.getElementById("oddsBetRef"),
    oddsTableBody: document.getElementById("oddsTableBody"),
    oddsSummary: document.getElementById("oddsSummary"),
    toast: document.getElementById("toast"),
  };

  const wctx = el.wheelCanvas.getContext("2d");
  const cctx = el.confettiCanvas.getContext("2d");
  let confettiParticles = [];
  let confettiFrame = null;

  // Formatters
  const fmtInt = (n) => new Intl.NumberFormat("id-ID").format(Math.round(n));
  const fmtPct = (n) => `${n.toFixed(2).replace(".", ",")}%`;
  const fmtMult = (m) => `${Number.isInteger(m) ? m : m.toString().replace(".", ",")}×`;

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }

  let toastTimer = null;
  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove("show"), 2600);
  }

  // Unbiased uniform integer in [0, max)
  function randomInt(max) {
    if (window.crypto && window.crypto.getRandomValues) {
      const limit = Math.floor(0x100000000 / max) * max;
      const buf = new Uint32Array(1);
      let v;
      do {
        window.crypto.getRandomValues(buf);
        v = buf[0];
      } while (v >= limit);
      return v % max;
    }
    return Math.floor(Math.random() * max);
  }

  function randomFloat() {
    if (window.crypto && window.crypto.getRandomValues) {
      const buf = new Uint32Array(1);
      window.crypto.getRandomValues(buf);
      return buf[0] / 0x100000000;
    }
    return Math.random();
  }

  // Sound Effects (Web Audio API)
  function ensureAudio() {
    if (!state.soundOn) return null;
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTone(freq, duration, type = "triangle", gainVal = 0.06, slideTo = null) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    }
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function playTick() {
    playTone(760, 0.04, "triangle", 0.035, 320);
  }

  function playResultSound(mult) {
    if (mult >= 4) {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
        setTimeout(() => playTone(f, 0.22, "triangle", 0.07), idx * 75);
      });
    } else if (mult > 1) {
      playTone(523.25, 0.14, "triangle", 0.06);
      setTimeout(() => playTone(659.25, 0.18, "triangle", 0.06), 70);
    } else if (mult === 1) {
      playTone(440, 0.12, "sine", 0.045);
    } else {
      playTone(220, 0.18, "sawtooth", 0.035, 130);
    }
  }

  // Color helpers for slices
  function getSliceStyle(mult, index) {
    if (mult >= 4) {
      return { bg: "#d99b16", bgAlt: "#f5c451", text: "#1c1300", tag: "jackpot" };
    }
    if (mult >= 2) {
      return { bg: "#059669", bgAlt: "#10b981", text: "#ecfdf5", tag: "win" };
    }
    if (mult > 1) {
      return { bg: "#0e7490", bgAlt: "#0284c7", text: "#f0f9ff", tag: "win" };
    }
    if (mult === 1) {
      return { bg: "#92400e", bgAlt: "#b45309", text: "#fef3c7", tag: "even" };
    }
    if (mult > 0) {
      return { bg: "#7f1d1d", bgAlt: "#991b1b", text: "#fee2e2", tag: "sub" };
    }
    return {
      bg: index % 2 === 0 ? "#182132" : "#1e293b",
      bgAlt: index % 2 === 0 ? "#202c42" : "#273549",
      text: "#94a3b8",
      tag: "zero",
    };
  }

  function getTheoreticalRtp(modeKey = state.mode) {
    const slices = MODES[modeKey].slices;
    const sum = slices.reduce((acc, v) => acc + v, 0);
    return (sum / slices.length) * 100;
  }

  function getSliceAtPointer(rotation, count) {
    const sliceAngle = TWO_PI / count;
    const rel = (((POINTER_ANGLE - rotation) % TWO_PI) + TWO_PI) % TWO_PI;
    return Math.floor(rel / sliceAngle) % count;
  }

  // Canvas Setup (HiDPI)
  function setupCanvasSize(canvas, ctx, logicalSize) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = logicalSize * dpr;
    canvas.height = logicalSize * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  const WHEEL_SIZE = 460;
  const CONFETTI_SIZE = 520;
  setupCanvasSize(el.wheelCanvas, wctx, WHEEL_SIZE);
  setupCanvasSize(el.confettiCanvas, cctx, CONFETTI_SIZE);

  // Draw Wheel
  function drawWheel(highlightIndex = -1) {
    const slices = MODES[state.mode].slices;
    const count = slices.length;
    const sliceAngle = TWO_PI / count;
    const cx = WHEEL_SIZE / 2;
    const cy = WHEEL_SIZE / 2;
    const outerR = WHEEL_SIZE / 2 - 8;
    const wheelR = outerR - 14;

    wctx.clearRect(0, 0, WHEEL_SIZE, WHEEL_SIZE);

    // Outer metallic rim
    const rimGrad = wctx.createLinearGradient(0, 0, WHEEL_SIZE, WHEEL_SIZE);
    rimGrad.addColorStop(0, "#475569");
    rimGrad.addColorStop(0.5, "#1e293b");
    rimGrad.addColorStop(1, "#334155");
    wctx.beginPath();
    wctx.arc(cx, cy, outerR, 0, TWO_PI);
    wctx.fillStyle = rimGrad;
    wctx.fill();

    // Inner gold ring
    wctx.beginPath();
    wctx.arc(cx, cy, wheelR + 3, 0, TWO_PI);
    wctx.strokeStyle = "rgba(245, 196, 81, 0.55)";
    wctx.lineWidth = 2.5;
    wctx.stroke();

    // Slices
    for (let i = 0; i < count; i++) {
      const start = wheelRotation + i * sliceAngle;
      const end = start + sliceAngle;
      const mult = slices[i];
      const st = getSliceStyle(mult, i);

      const grad = wctx.createRadialGradient(cx, cy, 24, cx, cy, wheelR);
      grad.addColorStop(0, st.bg);
      grad.addColorStop(1, st.bgAlt);

      wctx.beginPath();
      wctx.moveTo(cx, cy);
      wctx.arc(cx, cy, wheelR, start, end);
      wctx.closePath();
      wctx.fillStyle = grad;
      wctx.fill();

      // Highlight landed slice
      if (i === highlightIndex) {
        wctx.fillStyle = "rgba(255, 255, 255, 0.18)";
        wctx.fill();
      }

      // Divider
      wctx.strokeStyle = "rgba(15, 23, 42, 0.65)";
      wctx.lineWidth = 2;
      wctx.stroke();

      // Label
      const mid = start + sliceAngle / 2;
      wctx.save();
      wctx.translate(cx, cy);
      wctx.rotate(mid);
      wctx.textAlign = "right";
      wctx.textBaseline = "middle";
      wctx.fillStyle = st.text;
      wctx.font = mult >= 4
        ? "900 22px ui-sans-serif, system-ui, sans-serif"
        : "800 18px ui-sans-serif, system-ui, sans-serif";
      wctx.fillText(fmtMult(mult), wheelR - 22, 0);
      wctx.restore();
    }

    // Rim pegs
    for (let i = 0; i < count; i++) {
      const ang = wheelRotation + i * sliceAngle;
      const px = cx + Math.cos(ang) * (outerR - 6);
      const py = cy + Math.sin(ang) * (outerR - 6);
      wctx.beginPath();
      wctx.arc(px, py, 3.6, 0, TWO_PI);
      wctx.fillStyle = i % 2 === 0 ? "#fde68a" : "#94a3b8";
      wctx.fill();
    }

    // Inner hub shadow
    wctx.beginPath();
    wctx.arc(cx, cy, 48, 0, TWO_PI);
    wctx.fillStyle = "rgba(15, 23, 42, 0.55)";
    wctx.fill();
  }

  // Confetti
  function spawnConfetti(intensity = 1) {
    const colors = ["#f5c451", "#22c55e", "#38bdf8", "#f43f5e", "#ffffff", "#fb923c"];
    const total = Math.round(36 * intensity);
    const cx = CONFETTI_SIZE / 2;
    const cy = CONFETTI_SIZE / 2;
    for (let i = 0; i < total; i++) {
      const ang = randomFloat() * TWO_PI;
      const speed = 2.2 + randomFloat() * (4.8 * intensity);
      confettiParticles.push({
        x: cx,
        y: cy,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed - 2.4,
        size: 4 + randomFloat() * 5,
        color: colors[randomInt(colors.length)],
        life: 1,
        decay: 0.012 + randomFloat() * 0.012,
        rot: randomFloat() * TWO_PI,
        vrot: (randomFloat() - 0.5) * 0.25,
      });
    }
    if (!confettiFrame) {
      confettiFrame = requestAnimationFrame(updateConfetti);
    }
  }

  function updateConfetti() {
    cctx.clearRect(0, 0, CONFETTI_SIZE, CONFETTI_SIZE);
    confettiParticles = confettiParticles.filter((p) => p.life > 0);
    for (const p of confettiParticles) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.14;
      p.rot += p.vrot;
      p.life -= p.decay;
      cctx.save();
      cctx.globalAlpha = Math.max(p.life, 0);
      cctx.translate(p.x, p.y);
      cctx.rotate(p.rot);
      cctx.fillStyle = p.color;
      cctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
      cctx.restore();
    }
    if (confettiParticles.length > 0) {
      confettiFrame = requestAnimationFrame(updateConfetti);
    } else {
      confettiFrame = null;
      cctx.clearRect(0, 0, CONFETTI_SIZE, CONFETTI_SIZE);
    }
  }

  // UI Renderers
  function setBanner(type, label, value) {
    el.resultBanner.className = "result-banner" + (type ? ` ${type}` : "");
    el.resultBanner.innerHTML = `
      <span class="result-label">${label}</span>
      <strong class="result-value">${value}</strong>
    `;
  }

  function renderMultiplierStrip() {
    const slices = MODES[state.mode].slices;
    const unique = [...new Set(slices)].sort((a, b) => b - a);
    el.multiplierStrip.innerHTML = unique
      .map((m) => {
        const st = getSliceStyle(m, 0);
        return `<span class="mult-pill ${st.tag}">${fmtMult(m)}</span>`;
      })
      .join("");
  }

  function renderOddsTable() {
    const slices = MODES[state.mode].slices;
    const counts = new Map();
    for (const m of slices) {
      counts.set(m, (counts.get(m) || 0) + 1);
    }
    const sorted = [...counts.entries()].sort((a, b) => b[0] - a[0]);
    const refBet = Math.max(10, Number(state.bet) || 100);
    el.oddsBetRef.textContent = fmtInt(refBet);

    el.oddsTableBody.innerHTML = sorted
      .map(([mult, count]) => {
        const pct = (count / slices.length) * 100;
        const payout = Math.round(refBet * mult);
        const st = getSliceStyle(mult, 0);
        return `
          <tr>
            <td><span class="mult-pill ${st.tag}">${fmtMult(mult)}</span></td>
            <td>${count}/${slices.length}</td>
            <td>${fmtPct(pct)}</td>
            <td>${fmtInt(payout)}</td>
          </tr>
        `;
      })
      .join("");

    const rtp = getTheoreticalRtp();
    el.oddsSummary.innerHTML = `
      Total <strong>${slices.length} irisan</strong> dengan peluang sama (${fmtPct(100 / slices.length)} per irisan).
      RTP teoritis mode <strong>${MODES[state.mode].label}</strong>: <strong>${fmtPct(rtp)}</strong>
      (house edge ${fmtPct(100 - rtp)}). Dipilih menggunakan <code>crypto.getRandomValues</code>.
    `;
  }

  function renderHistory() {
    if (!state.history.length) {
      el.historyList.innerHTML = `<li class="empty-state">Belum ada riwayat putaran.</li>`;
      return;
    }
    el.historyList.innerHTML = state.history
      .map((item) => {
        if (item.isBatch) {
          const cls = item.delta > 0 ? "positive" : item.delta < 0 ? "negative" : "neutral";
          const sign = item.delta > 0 ? "+" : "";
          return `
            <li class="history-item">
              <span class="hist-badge ${item.delta >= 0 ? "push" : "loss"}">${fmtInt(item.count)}×</span>
              <div class="hist-meta">
                <strong>Simulasi Cepat (${MODES[item.mode]?.label || item.mode})</strong>
                <small>Taruhan ${fmtInt(item.bet)}/spin · ${item.time}</small>
              </div>
              <span class="hist-delta ${cls}">${sign}${fmtInt(item.delta)}</span>
            </li>
          `;
        }
        const badgeCls = item.mult >= 4
          ? "jackpot"
          : item.delta > 0
            ? "win"
            : item.delta === 0
              ? "push"
              : "loss";
        const deltaCls = item.delta > 0 ? "positive" : item.delta < 0 ? "negative" : "neutral";
        const sign = item.delta > 0 ? "+" : "";
        return `
          <li class="history-item">
            <span class="hist-badge ${badgeCls}">${fmtMult(item.mult)}</span>
            <div class="hist-meta">
              <strong>Taruhan ${fmtInt(item.bet)} → ${fmtInt(item.payout)}</strong>
              <small>${MODES[item.mode]?.label || item.mode} · ${item.time}</small>
            </div>
            <span class="hist-delta ${deltaCls}">${sign}${fmtInt(item.delta)}</span>
          </li>
        `;
      })
      .join("");
  }

  function renderStats() {
    const { spins, wins, wagered, payout, bestWin, peakBalance } = state.stats;
    const netProfit = payout - wagered;
    const rtpTheo = getTheoreticalRtp();

    el.miniSpins.textContent = fmtInt(spins);
    el.miniProfit.textContent = `${netProfit > 0 ? "+" : ""}${fmtInt(netProfit)}`;
    el.miniProfit.className = netProfit > 0 ? "positive" : netProfit < 0 ? "negative" : "";

    el.statSpins.textContent = fmtInt(spins);
    el.statWinRate.textContent = spins > 0 ? fmtPct((wins / spins) * 100) : "0%";
    el.statWagered.textContent = fmtInt(wagered);
    el.statPayout.textContent = fmtInt(payout);
    el.statActualRtp.textContent = wagered > 0 ? fmtPct((payout / wagered) * 100) : "-";
    el.statHouseEdge.textContent = fmtPct(100 - rtpTheo);
    el.statBestWin.textContent = fmtInt(bestWin);
    el.statPeakBalance.textContent = fmtInt(peakBalance);
  }

  function syncPresetHighlight() {
    el.presetBtns.forEach((btn) => {
      btn.classList.toggle("active", Number(btn.dataset.bet) === Number(state.bet));
    });
  }

  function syncModeButtons() {
    el.segBtns.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.mode === state.mode);
    });
    const mode = MODES[state.mode];
    const rtp = getTheoreticalRtp();
    el.modeHint.textContent = mode.hint;
    el.rtpChip.textContent = `RTP ${fmtPct(rtp)}`;
  }

  function updateControlsDisabled() {
    const lock = isSpinning || autoRemaining > 0;
    el.betInput.disabled = lock;
    el.halfBtn.disabled = lock;
    el.doubleBtn.disabled = lock;
    el.maxBtn.disabled = lock;
    el.presetBtns.forEach((b) => (b.disabled = lock));
    el.segBtns.forEach((b) => (b.disabled = lock));
    el.sim100Btn.disabled = lock;
    el.sim1000Btn.disabled = lock;
    el.autoCountSelect.disabled = autoRemaining > 0;

    el.spinBtn.disabled = isSpinning;
    el.hubSpinBtn.disabled = isSpinning;

    if (autoRemaining > 0) {
      el.autoBtn.textContent = `Stop (${autoRemaining})`;
      el.autoBtn.classList.add("running");
    } else {
      el.autoBtn.textContent = "Mulai Auto";
      el.autoBtn.classList.remove("running");
    }
  }

  function renderAll() {
    el.balanceDisplay.textContent = fmtInt(state.balance);
    el.betInput.value = state.bet;
    el.soundBtn.textContent = state.soundOn ? "🔊" : "🔇";
    syncModeButtons();
    syncPresetHighlight();
    renderMultiplierStrip();
    renderOddsTable();
    renderHistory();
    renderStats();
    updateControlsDisabled();
    drawWheel();
  }

  function nowTime() {
    return new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  }

  function setBet(value) {
    const clean = Math.max(10, Math.floor(Number(value) || 0));
    state.bet = Math.min(clean, Math.max(10, state.balance || clean));
    el.betInput.value = state.bet;
    syncPresetHighlight();
    renderOddsTable();
    saveState();
  }

  function stopAutoSpin(reason = null) {
    autoRemaining = 0;
    clearTimeout(autoTimer);
    autoTimer = null;
    if (reason) showToast(reason);
    updateControlsDisabled();
  }

  function recordOutcome(bet, mult, payout) {
    const delta = payout - bet;
    state.balance += payout;
    state.stats.spins += 1;
    if (mult > 1) state.stats.wins += 1;
    state.stats.wagered += bet;
    state.stats.payout += payout;
    if (payout > state.stats.bestWin) state.stats.bestWin = payout;
    if (state.balance > state.stats.peakBalance) state.stats.peakBalance = state.balance;

    state.history.unshift({
      mult,
      bet,
      payout,
      delta,
      mode: state.mode,
      time: nowTime(),
    });
    if (state.history.length > MAX_HISTORY) {
      state.history.length = MAX_HISTORY;
    }
    return delta;
  }

  // Main Spin Animation
  function startSpin() {
    if (isSpinning) return;

    const bet = Math.floor(Number(el.betInput.value) || 0);
    if (bet < 10) {
      showToast("Nominal minimum adalah 10 koin virtual.");
      stopAutoSpin();
      return;
    }
    if (bet > state.balance) {
      showToast("Saldo demo tidak cukup. Klik + Top Up untuk tambah koin virtual.");
      stopAutoSpin();
      return;
    }

    ensureAudio();
    state.bet = bet;
    state.balance -= bet;
    el.balanceDisplay.textContent = fmtInt(state.balance);

    isSpinning = true;
    updateControlsDisabled();
    setBanner("", "Berputar...", `Taruhan ${fmtInt(bet)} koin virtual`);

    const slices = MODES[state.mode].slices;
    const count = slices.length;
    const sliceAngle = TWO_PI / count;
    const winningIndex = randomInt(count);

    // Slight safe jitter inside the winning slice (±30% of slice width)
    const jitter = (randomFloat() - 0.5) * 0.6;
    const targetMod = (((POINTER_ANGLE - (winningIndex + 0.5 + jitter) * sliceAngle) % TWO_PI) + TWO_PI) % TWO_PI;
    const currentMod = ((wheelRotation % TWO_PI) + TWO_PI) % TWO_PI;
    const deltaAngle = ((targetMod - currentMod) + TWO_PI) % TWO_PI;

    const fullSpins = autoRemaining > 0 ? 4 : 5 + randomInt(3);
    const startRotation = wheelRotation;
    const targetRotation = startRotation + fullSpins * TWO_PI + deltaAngle;
    const duration = autoRemaining > 0 ? 2300 : 4000;
    const startTime = performance.now();
    lastTickSlice = getSliceAtPointer(wheelRotation, count);

    function frame(now) {
      const elapsed = now - startTime;
      const t = Math.min(elapsed / duration, 1);
      // Quintic ease-out for crisp deceleration
      const eased = 1 - Math.pow(1 - t, 5);
      wheelRotation = startRotation + (targetRotation - startRotation) * eased;

      const currentSlice = getSliceAtPointer(wheelRotation, count);
      if (currentSlice !== lastTickSlice) {
        lastTickSlice = currentSlice;
        playTick();
        el.wheelPointer.classList.remove("tick");
        void el.wheelPointer.offsetWidth;
        el.wheelPointer.classList.add("tick");
      }

      drawWheel();

      if (t < 1) {
        requestAnimationFrame(frame);
      } else {
        wheelRotation = targetRotation % TWO_PI;
        const verifiedIndex = getSliceAtPointer(wheelRotation, count);
        const mult = slices[verifiedIndex];
        const payout = Math.round(bet * mult);
        const delta = recordOutcome(bet, mult, payout);

        isSpinning = false;
        drawWheel(verifiedIndex);
        el.balanceDisplay.textContent = fmtInt(state.balance);
        renderHistory();
        renderStats();
        saveState();
        playResultSound(mult);

        if (mult >= 4) {
          setBanner("win", `JACKPOT ${fmtMult(mult)}!`, `Hadiah ${fmtInt(payout)} (+${fmtInt(delta)})`);
          spawnConfetti(1.6);
        } else if (delta > 0) {
          setBanner("win", `MENANG ${fmtMult(mult)}`, `Hadiah ${fmtInt(payout)} (+${fmtInt(delta)})`);
          spawnConfetti(0.9);
        } else if (delta === 0) {
          setBanner("push", `IMPAS ${fmtMult(mult)}`, `Kembali ${fmtInt(payout)} koin`);
        } else {
          setBanner("loss", `ZONK / ${fmtMult(mult)}`, `Hasil ${fmtInt(delta)} koin`);
        }

        if (autoRemaining > 0) {
          autoRemaining -= 1;
          if (autoRemaining === 0) {
            stopAutoSpin("Auto spin selesai.");
          } else if (state.balance < state.bet) {
            stopAutoSpin("Auto spin berhenti: saldo demo tidak cukup.");
          } else {
            updateControlsDisabled();
            autoTimer = setTimeout(startSpin, 520);
          }
        } else {
          updateControlsDisabled();
        }
      }
    }

    requestAnimationFrame(frame);
  }

  // Fast Educational Simulation
  function runBatchSim(requested) {
    if (isSpinning || autoRemaining > 0) return;
    const bet = Math.floor(Number(el.betInput.value) || 0);
    if (bet < 10) {
      showToast("Nominal minimum adalah 10 koin virtual.");
      return;
    }
    if (state.balance < bet) {
      showToast("Saldo demo tidak cukup. Klik + Top Up dulu.");
      return;
    }

    state.bet = bet;
    const slices = MODES[state.mode].slices;
    const count = slices.length;
    let ran = 0;
    let batchWager = 0;
    let batchPayout = 0;
    let batchWins = 0;

    for (let i = 0; i < requested; i++) {
      if (state.balance < bet) break;
      state.balance -= bet;
      const idx = randomInt(count);
      const mult = slices[idx];
      const payout = Math.round(bet * mult);
      state.balance += payout;

      state.stats.spins += 1;
      if (mult > 1) {
        state.stats.wins += 1;
        batchWins += 1;
      }
      state.stats.wagered += bet;
      state.stats.payout += payout;
      if (payout > state.stats.bestWin) state.stats.bestWin = payout;
      if (state.balance > state.stats.peakBalance) state.stats.peakBalance = state.balance;

      batchWager += bet;
      batchPayout += payout;
      ran += 1;
    }

    const delta = batchPayout - batchWager;
    const batchRtp = batchWager > 0 ? (batchPayout / batchWager) * 100 : 0;

    state.history.unshift({
      isBatch: true,
      count: ran,
      bet,
      delta,
      mode: state.mode,
      time: nowTime(),
    });
    if (state.history.length > MAX_HISTORY) state.history.length = MAX_HISTORY;

    saveState();
    el.balanceDisplay.textContent = fmtInt(state.balance);
    renderHistory();
    renderStats();

    const sign = delta > 0 ? "+" : "";
    const status = delta > 0 ? "win" : delta < 0 ? "loss" : "push";
    setBanner(
      status,
      `SIMULASI ${fmtInt(ran)}× SPIN (${MODES[state.mode].label.toUpperCase()})`,
      `Profit ${sign}${fmtInt(delta)} · RTP Aktual ${fmtPct(batchRtp)} · Win ${fmtInt(batchWins)}`
    );
    showToast(
      ran < requested
        ? `Berhenti di ${fmtInt(ran)} spin karena saldo demo habis.`
        : `Selesai mensimulasikan ${fmtInt(ran)} spin!`
    );
  }

  // Event Listeners
  el.spinBtn.addEventListener("click", startSpin);
  el.hubSpinBtn.addEventListener("click", startSpin);

  el.betInput.addEventListener("input", () => {
    const val = Math.floor(Number(el.betInput.value) || 0);
    state.bet = Math.max(0, val);
    syncPresetHighlight();
    renderOddsTable();
  });

  el.betInput.addEventListener("blur", () => {
    if (state.bet < 10) setBet(10);
    else saveState();
  });

  el.halfBtn.addEventListener("click", () => setBet(Math.max(10, Math.floor(state.bet / 2))));
  el.doubleBtn.addEventListener("click", () => setBet(Math.min(state.balance || 10, state.bet * 2)));
  el.maxBtn.addEventListener("click", () => setBet(Math.max(10, state.balance)));

  el.presetBtns.forEach((btn) => {
    btn.addEventListener("click", () => setBet(Number(btn.dataset.bet)));
  });

  el.segBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      if (isSpinning || autoRemaining > 0) return;
      state.mode = btn.dataset.mode;
      saveState();
      syncModeButtons();
      renderMultiplierStrip();
      renderOddsTable();
      renderStats();
      drawWheel();
    });
  });

  el.topupBtn.addEventListener("click", () => {
    state.balance += TOPUP_AMOUNT;
    if (state.balance > state.stats.peakBalance) state.stats.peakBalance = state.balance;
    saveState();
    el.balanceDisplay.textContent = fmtInt(state.balance);
    renderStats();
    showToast(`+${fmtInt(TOPUP_AMOUNT)} koin virtual ditambahkan (saldo demo).`);
  });

  el.soundBtn.addEventListener("click", () => {
    state.soundOn = !state.soundOn;
    el.soundBtn.textContent = state.soundOn ? "🔊" : "🔇";
    saveState();
  });

  el.autoBtn.addEventListener("click", () => {
    if (autoRemaining > 0) {
      stopAutoSpin("Auto spin dihentikan.");
      return;
    }
    if (isSpinning) return;
    const bet = Math.floor(Number(el.betInput.value) || 0);
    if (bet < 10 || bet > state.balance) {
      showToast("Periksa nominal atau Top Up saldo demo terlebih dahulu.");
      return;
    }
    autoRemaining = Number(el.autoCountSelect.value) || 10;
    updateControlsDisabled();
    startSpin();
  });

  el.sim100Btn.addEventListener("click", () => runBatchSim(100));
  el.sim1000Btn.addEventListener("click", () => runBatchSim(1000));

  el.resetBtn.addEventListener("click", () => {
    if (isSpinning) return;
    stopAutoSpin();
    state = defaultState();
    saveState();
    setBanner("", "Data Demo Direset", `Saldo kembali ke ${fmtInt(INITIAL_BALANCE)} koin virtual`);
    renderAll();
    showToast("Semua data simulasi telah direset.");
  });

  el.tabBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.tab;
      el.tabBtns.forEach((b) => {
        const active = b === btn;
        b.classList.toggle("active", active);
        b.setAttribute("aria-selected", String(active));
      });
      el.tabPanes.forEach((pane) => {
        pane.classList.toggle("active", pane.id === `tab-${target}`);
      });
    });
  });

  // Keyboard shortcut: Space / Enter
  document.addEventListener("keydown", (e) => {
    if (e.code !== "Space" && e.code !== "Enter") return;
    const tag = (document.activeElement?.tagName || "").toLowerCase();
    if (tag === "input" || tag === "select" || tag === "button" || tag === "textarea") return;
    e.preventDefault();
    startSpin();
  });

  renderAll();
})();
