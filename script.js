/**
 * Peti Harta Princess — Demo Spin Diamond
 * Simulasi 3 kotak ajaib dengan saldo diamond virtual (bukan uang asli).
 */
(() => {
  'use strict';

  const STORAGE_KEY = 'peti_princess_demo_v2';
  const INITIAL_DIAMONDS = 1000;
  const TOPUP_AMOUNT = 500;
  const MIN_BET = 5;
  const MAX_HISTORY = 60;
  const PAIR_WEIGHT = 200; // 200 / 1000 = 20.00%
  const PAIR_MULT = 0.5;
  const TOTAL_WEIGHT = 1000;

  // Exact 8 symbols from original Peti Harta Princess
  // 3-match weights sum = 155 (15.5%), pair = 200 (20.0%), zonk = 645 (64.5%) -> RTP = 95.20%
  const SYMBOLS = [
    { icon: '💎', label: 'Intan Bersinar',  mult: 25, weight: 2,  message: 'Intan ajaib dari gua kerajaan menjadi koleksimu!' },
    { icon: '🦄', label: 'Unicorn Ajaib',   mult: 15, weight: 4,  message: 'Unicorn pelangi ingin jadi teman bermainmu!' },
    { icon: '👑', label: 'Mahkota Putri',   mult: 10, weight: 9,  message: 'Sang putri memberimu mahkota yang berkilau!' },
    { icon: '💍', label: 'Cincin Permata',  mult: 8,  weight: 15, message: 'Cincin permata cantik hadiah dari sang putri!' },
    { icon: '🌹', label: 'Mawar Abadi',     mult: 6,  weight: 22, message: 'Mawar yang tak pernah layu dari taman istana!' },
    { icon: '🪄', label: 'Tongkat Sihir',   mult: 5,  weight: 28, message: 'Tongkat sihir kecil untuk mewujudkan mimpi baik!' },
    { icon: '⭐', label: 'Bintang Harapan', mult: 4,  weight: 35, message: 'Bintang harapan bersinar terang untukmu!' },
    { icon: '🧁', label: 'Cupcake Manis',   mult: 3,  weight: 40, message: 'Cupcake manis dari dapur istana, enaknya bikin lupa!' }
  ];

  // --- State ---
  function defaultState() {
    return {
      diamonds: INITIAL_DIAMONDS,
      bet: 25,
      soundOn: true,
      stats: {
        spins: 0,
        jackpots: 0,
        wagered: 0,
        payout: 0,
        bestWin: 0,
        peak: INITIAL_DIAMONDS
      },
      history: []
    };
  }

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
        history: Array.isArray(parsed.history) ? parsed.history.slice(0, MAX_HISTORY) : []
      };
    } catch {
      return defaultState();
    }
  }

  let state = loadState();
  let isSpinning = false;
  let autoRemaining = 0;
  let autoTimer = null;
  let reelTimers = [];
  let audioCtx = null;
  let toastTimer = null;

  // --- DOM ---
  const symbolEls = [
    document.getElementById('symbol0'),
    document.getElementById('symbol1'),
    document.getElementById('symbol2')
  ];
  const reelEls = Array.from(document.querySelectorAll('.reel'));
  const spinBtn = document.getElementById('spinBtn');
  const autoCountSelect = document.getElementById('autoCountSelect');
  const autoBtn = document.getElementById('autoBtn');
  const betInput = document.getElementById('betInput');
  const halfBtn = document.getElementById('halfBtn');
  const doubleBtn = document.getElementById('doubleBtn');
  const maxBtn = document.getElementById('maxBtn');
  const presetBtns = Array.from(document.querySelectorAll('.preset-btn'));
  const topupBtn = document.getElementById('topupBtn');
  const soundBtn = document.getElementById('soundBtn');
  const rtpBadge = document.getElementById('rtpBadge');
  const matchStatus = document.getElementById('matchStatus');
  const hint = document.getElementById('hint');
  const diamondCountEl = document.getElementById('diamondCount');
  const resultCard = document.getElementById('resultCard');
  const resultEmoji = document.getElementById('resultEmoji');
  const resultName = document.getElementById('resultName');
  const resultMessage = document.getElementById('resultMessage');
  const historyList = document.getElementById('historyList');
  const clearHistoryBtn = document.getElementById('clearHistory');
  const payBetRef = document.getElementById('payBetRef');
  const payTableBody = document.getElementById('payTableBody');
  const statSpins = document.getElementById('statSpins');
  const statJackpots = document.getElementById('statJackpots');
  const statWagered = document.getElementById('statWagered');
  const statPayout = document.getElementById('statPayout');
  const statProfit = document.getElementById('statProfit');
  const statActualRtp = document.getElementById('statActualRtp');
  const statBestWin = document.getElementById('statBestWin');
  const statPeak = document.getElementById('statPeak');
  const sim100Btn = document.getElementById('sim100Btn');
  const sim1000Btn = document.getElementById('sim1000Btn');
  const resetBtn = document.getElementById('resetBtn');
  const tabBtns = Array.from(document.querySelectorAll('.tab-btn'));
  const tabPanes = Array.from(document.querySelectorAll('.tab-pane'));
  const confettiContainer = document.getElementById('confetti');
  const toastEl = document.getElementById('toast');

  // --- Helpers ---
  const fmtInt = (n) => new Intl.NumberFormat('id-ID').format(Math.round(n));
  const fmtPct = (n) => `${n.toFixed(2).replace('.', ',')}%`;

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors
    }
  }

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2600);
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

  function randomSymbol() {
    return SYMBOLS[randomInt(SYMBOLS.length)];
  }

  function getTheoreticalRtp() {
    let ev = (PAIR_WEIGHT / TOTAL_WEIGHT) * PAIR_MULT;
    for (const s of SYMBOLS) {
      ev += (s.weight / TOTAL_WEIGHT) * s.mult;
    }
    return ev * 100;
  }

  function shuffle(arr) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  // Honest weighted outcome generator matched 1:1 with reel symbols
  function rollOutcome() {
    const r = randomInt(TOTAL_WEIGHT);
    let cursor = 0;

    for (const sym of SYMBOLS) {
      cursor += sym.weight;
      if (r < cursor) {
        return {
          type: 'jackpot',
          prize: sym,
          mult: sym.mult,
          symbols: [sym, sym, sym],
          pairIndices: [0, 1, 2]
        };
      }
    }

    cursor += PAIR_WEIGHT;
    if (r < cursor) {
      const pairSym = randomSymbol();
      let otherSym = randomSymbol();
      while (otherSym.icon === pairSym.icon) {
        otherSym = randomSymbol();
      }
      const order = shuffle([
        { sym: pairSym, isPair: true },
        { sym: pairSym, isPair: true },
        { sym: otherSym, isPair: false }
      ]);
      const pairIndices = [];
      order.forEach((entry, idx) => {
        if (entry.isPair) pairIndices.push(idx);
      });
      return {
        type: 'pair',
        prize: pairSym,
        mult: PAIR_MULT,
        symbols: order.map((o) => o.sym),
        pairIndices
      };
    }

    // Zonk: 3 distinct symbols
    const picked = [];
    while (picked.length < 3) {
      const candidate = randomSymbol();
      if (!picked.some((s) => s.icon === candidate.icon)) {
        picked.push(candidate);
      }
    }
    return {
      type: 'lose',
      prize: null,
      mult: 0,
      symbols: picked,
      pairIndices: []
    };
  }

  // --- Audio (Web Audio API) ---
  function ensureAudio() {
    if (!state.soundOn) return null;
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTone(freq, duration, type = 'triangle', gainVal = 0.05, slideTo = null) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  function playStopSound(index) {
    playTone(380 + index * 95, 0.08, 'triangle', 0.045, 220);
  }

  function playOutcomeSound(type, mult) {
    if (type === 'jackpot') {
      const notes = mult >= 10
        ? [523.25, 659.25, 783.99, 1046.5, 1318.5]
        : [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, idx) => setTimeout(() => playTone(f, 0.22, 'triangle', 0.065), idx * 70));
    } else if (type === 'pair') {
      playTone(493.88, 0.14, 'sine', 0.05);
      setTimeout(() => playTone(587.33, 0.16, 'sine', 0.05), 80);
    } else {
      playTone(260, 0.16, 'sawtooth', 0.025, 160);
    }
  }

  // --- Reels UI ---
  function setReel(index, symbol, visualState) {
    const el = symbolEls[index];
    el.textContent = symbol.icon;
    el.classList.remove('spinning', 'landed');
    if (visualState === 'spinning') el.classList.add('spinning');
    if (visualState === 'landed') {
      void el.offsetWidth;
      el.classList.add('landed');
    }
  }

  function clearWinHighlights() {
    reelEls.forEach((r) => r.classList.remove('win', 'pair'));
  }

  function updateControlsDisabled() {
    const lock = isSpinning || autoRemaining > 0;
    betInput.disabled = lock;
    halfBtn.disabled = lock;
    doubleBtn.disabled = lock;
    maxBtn.disabled = lock;
    presetBtns.forEach((b) => (b.disabled = lock));
    clearHistoryBtn.disabled = isSpinning;
    sim100Btn.disabled = lock;
    sim1000Btn.disabled = lock;
    resetBtn.disabled = lock;
    autoCountSelect.disabled = autoRemaining > 0;

    spinBtn.disabled = isSpinning;
    if (autoRemaining > 0) {
      autoBtn.textContent = `Stop (${autoRemaining})`;
      autoBtn.classList.add('running');
    } else {
      autoBtn.textContent = 'Mulai Auto';
      autoBtn.classList.remove('running');
    }
  }

  function syncPresetHighlight() {
    presetBtns.forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.bet) === Number(state.bet));
    });
  }

  function setBet(value) {
    const clean = Math.max(MIN_BET, Math.floor(Number(value) || 0));
    state.bet = state.diamonds >= MIN_BET ? Math.min(clean, state.diamonds) : clean;
    betInput.value = state.bet;
    syncPresetHighlight();
    renderPaytable();
    saveState();
  }

  function stopAutoSpin(reason = null) {
    autoRemaining = 0;
    clearTimeout(autoTimer);
    autoTimer = null;
    if (reason) showToast(reason);
    updateControlsDisabled();
  }

  function nowTime() {
    return new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  }

  function recordResult(bet, outcome, payout) {
    const delta = payout - bet;
    state.diamonds += payout;
    state.stats.spins += 1;
    if (outcome.type === 'jackpot') state.stats.jackpots += 1;
    state.stats.wagered += bet;
    state.stats.payout += payout;
    if (payout > state.stats.bestWin) state.stats.bestWin = payout;
    if (state.diamonds > state.stats.peak) state.stats.peak = state.diamonds;

    state.history.unshift({
      type: outcome.type,
      emoji: outcome.type === 'lose'
        ? outcome.symbols.map((s) => s.icon).join('')
        : outcome.prize.icon,
      label: outcome.type === 'jackpot'
        ? `${outcome.prize.label} (${outcome.mult}×)`
        : outcome.type === 'pair'
          ? `2× ${outcome.prize.label} (0,5×)`
          : 'Belum beruntung',
      bet,
      payout,
      delta,
      time: nowTime()
    });
    if (state.history.length > MAX_HISTORY) state.history.length = MAX_HISTORY;
    return delta;
  }

  // --- Spin logic ---
  function spin() {
    if (isSpinning) return;

    const bet = Math.floor(Number(betInput.value) || 0);
    if (bet < MIN_BET) {
      showToast(`Taruhan minimum adalah ${MIN_BET} diamond virtual.`);
      stopAutoSpin();
      return;
    }
    if (bet > state.diamonds) {
      showToast('Diamond virtual tidak cukup! Klik tombol +500 💎.');
      stopAutoSpin();
      return;
    }

    ensureAudio();
    state.bet = bet;
    state.diamonds -= bet;
    diamondCountEl.textContent = fmtInt(state.diamonds);

    isSpinning = true;
    updateControlsDisabled();
    clearWinHighlights();

    hint.textContent = 'Kotak sedang berputar...';
    matchStatus.className = 'match-status';
    matchStatus.textContent = 'Memutar 3 kotak ajaib...';
    resultCard.className = 'result-card';

    const outcome = rollOutcome();
    const isFast = autoRemaining > 0;
    const stopDelays = isFast ? [650, 950, 1250] : [1150, 1650, 2200];

    reelEls.forEach((_, i) => {
      setReel(i, randomSymbol(), 'spinning');

      const flicker = setInterval(() => {
        if (!isSpinning) return;
        setReel(i, randomSymbol(), 'spinning');
      }, 85 + i * 14);
      reelTimers.push(flicker);

      const stopTimer = setTimeout(() => {
        clearInterval(flicker);
        setReel(i, outcome.symbols[i], 'landed');
        playStopSound(i);
      }, stopDelays[i]);
      reelTimers.push(stopTimer);
    });

    const evalTimer = setTimeout(() => {
      reelTimers = [];
      const payout = Math.round(bet * outcome.mult);
      const delta = recordResult(bet, outcome, payout);

      diamondCountEl.textContent = fmtInt(state.diamonds);
      renderHistory();
      renderStats();
      saveState();
      playOutcomeSound(outcome.type, outcome.mult);

      if (outcome.type === 'jackpot') {
        reelEls.forEach((r) => r.classList.add('win'));
        matchStatus.className = 'match-status win';
        matchStatus.textContent = `🎉 3 SAMA: ${outcome.prize.icon} ${outcome.prize.label} (${outcome.mult}×) · +${fmtInt(payout)} 💎`;
        hint.textContent = 'Jackpot! Hadiah ditambahkan ke koleksi.';

        resultCard.className = 'result-card win';
        showResult(
          outcome.prize.icon,
          `${outcome.prize.label}!`,
          `${outcome.prize.message} Dapat ${fmtInt(payout)} 💎 (profit +${fmtInt(delta)} 💎).`
        );
        launchConfetti(outcome.mult >= 10 ? 110 : 75);
      } else if (outcome.type === 'pair') {
        outcome.pairIndices.forEach((idx) => reelEls[idx].classList.add('pair'));
        matchStatus.className = 'match-status pair';
        matchStatus.textContent = `✨ 2 SAMA: ${outcome.prize.icon} Kembali 0,5× (+${fmtInt(payout)} 💎)`;
        hint.textContent = 'Lumayan! 2 gambar sama mengembalikan setengah diamond.';

        resultCard.className = 'result-card pair';
        showResult(
          outcome.prize.icon,
          '2 Gambar Sama',
          `Dapat bonus kembali ${fmtInt(payout)} 💎 (hasil bersih ${fmtInt(delta)} 💎).`
        );
      } else {
        matchStatus.className = 'match-status lose';
        matchStatus.textContent = 'Belum beruntung — belum ada gambar sama. Coba lagi!';
        hint.textContent = 'Tekan Spasi/Enter untuk memutar · 3 sama = jackpot, 2 sama = 0,5×';

        resultCard.className = 'result-card lose';
        resultEmoji.textContent = '💔';
        resultEmoji.classList.remove('pop');
        resultName.textContent = 'Belum dapat';
        resultMessage.textContent = `Kotaknya keluar ${outcome.symbols.map((s) => s.icon).join(' ')} (${fmtInt(delta)} 💎).`;
      }

      isSpinning = false;
      if (autoRemaining > 0) {
        autoRemaining -= 1;
        if (autoRemaining === 0) {
          stopAutoSpin('Auto spin selesai.');
        } else if (state.diamonds < state.bet) {
          stopAutoSpin('Auto spin berhenti: diamond virtual tidak cukup.');
        } else {
          updateControlsDisabled();
          autoTimer = setTimeout(spin, 460);
        }
      } else {
        updateControlsDisabled();
      }
    }, stopDelays[2] + 320);

    reelTimers.push(evalTimer);
  }

  function showResult(emoji, title, message) {
    resultEmoji.textContent = emoji;
    resultEmoji.classList.remove('pop');
    void resultEmoji.offsetWidth;
    resultEmoji.classList.add('pop');
    resultName.textContent = title;
    resultMessage.textContent = message;
  }

  // --- Fast simulation ---
  function runBatchSim(requested) {
    if (isSpinning || autoRemaining > 0) return;
    const bet = Math.floor(Number(betInput.value) || 0);
    if (bet < MIN_BET) {
      showToast(`Taruhan minimum adalah ${MIN_BET} diamond virtual.`);
      return;
    }
    if (state.diamonds < bet) {
      showToast('Diamond virtual tidak cukup! Klik +500 💎 dulu.');
      return;
    }

    state.bet = bet;
    let ran = 0;
    let batchWager = 0;
    let batchPayout = 0;
    let batchJackpots = 0;

    for (let i = 0; i < requested; i++) {
      if (state.diamonds < bet) break;
      state.diamonds -= bet;
      const outcome = rollOutcome();
      const payout = Math.round(bet * outcome.mult);
      state.diamonds += payout;

      state.stats.spins += 1;
      if (outcome.type === 'jackpot') {
        state.stats.jackpots += 1;
        batchJackpots += 1;
      }
      state.stats.wagered += bet;
      state.stats.payout += payout;
      if (payout > state.stats.bestWin) state.stats.bestWin = payout;
      if (state.diamonds > state.stats.peak) state.stats.peak = state.diamonds;

      batchWager += bet;
      batchPayout += payout;
      ran += 1;
    }

    const delta = batchPayout - batchWager;
    const batchRtp = batchWager > 0 ? (batchPayout / batchWager) * 100 : 0;

    state.history.unshift({
      type: delta >= 0 ? 'win' : 'lose',
      emoji: '⚡',
      label: `Simulasi ${fmtInt(ran)}× (${fmtInt(batchJackpots)} jackpot)`,
      bet,
      payout: batchPayout,
      delta,
      isBatch: true,
      time: nowTime()
    });
    if (state.history.length > MAX_HISTORY) state.history.length = MAX_HISTORY;

    saveState();
    diamondCountEl.textContent = fmtInt(state.diamonds);
    renderHistory();
    renderStats();

    const sign = delta > 0 ? '+' : '';
    matchStatus.className = `match-status ${delta >= 0 ? 'win' : 'lose'}`;
    matchStatus.textContent = `⚡ Simulasi ${fmtInt(ran)}× selesai: ${sign}${fmtInt(delta)} 💎 · RTP ${fmtPct(batchRtp)}`;
    showResult(
      delta >= 0 ? '💎' : '📊',
      `Uji ${fmtInt(ran)}× Spin`,
      `Jackpot: ${fmtInt(batchJackpots)}× · Hasil bersih: ${sign}${fmtInt(delta)} 💎 · RTP aktual: ${fmtPct(batchRtp)}.`
    );
    resultCard.className = `result-card ${delta >= 0 ? 'win' : 'lose'}`;
    showToast(ran < requested ? `Berhenti di ${fmtInt(ran)} spin karena diamond habis.` : `Simulasi ${fmtInt(ran)} spin selesai!`);
  }

  // --- Renderers ---
  function renderPaytable() {
    const refBet = Math.max(MIN_BET, Number(state.bet) || 25);
    payBetRef.textContent = fmtInt(refBet);
    payTableBody.innerHTML = SYMBOLS.map((s) => {
      const pct = (s.weight / TOTAL_WEIGHT) * 100;
      const prize = Math.round(refBet * s.mult);
      return `
        <tr>
          <td>${s.icon} ${escapeHtml(s.label)}</td>
          <td><span class="mult-tag">${s.mult}×</span></td>
          <td>${fmtPct(pct)}</td>
          <td>${fmtInt(prize)} 💎</td>
        </tr>
      `;
    }).join('');
  }

  function renderHistory() {
    if (state.history.length === 0) {
      historyList.innerHTML = '<li class="history-empty">Belum ada putaran. Putar petinya!</li>';
      return;
    }
    historyList.innerHTML = state.history.map((item) => {
      const sign = item.delta > 0 ? '+' : '';
      const deltaCls = item.delta > 0 ? 'pos' : item.delta < 0 ? 'neg' : '';
      const rowCls = item.type === 'jackpot' ? 'win' : item.type === 'pair' ? 'pair' : '';
      const sub = item.isBatch
        ? `${fmtInt(item.bet)} 💎/spin · ${item.time}`
        : `Taruhan ${fmtInt(item.bet)} → ${fmtInt(item.payout)} 💎 · ${item.time}`;
      return `
        <li class="history-item ${rowCls}">
          <span class="h-emoji">${item.emoji}</span>
          <div class="h-info">
            <span class="h-name">${escapeHtml(item.label)}</span>
            <span class="h-sub">${sub}</span>
          </div>
          <span class="h-delta ${deltaCls}">${sign}${fmtInt(item.delta)} 💎</span>
        </li>
      `;
    }).join('');
  }

  function renderStats() {
    const { spins, jackpots, wagered, payout, bestWin, peak } = state.stats;
    const net = payout - wagered;
    statSpins.textContent = fmtInt(spins);
    statJackpots.textContent = fmtInt(jackpots);
    statWagered.textContent = `${fmtInt(wagered)} 💎`;
    statPayout.textContent = `${fmtInt(payout)} 💎`;
    statProfit.textContent = `${net > 0 ? '+' : ''}${fmtInt(net)} 💎`;
    statProfit.className = net > 0 ? 'pos' : net < 0 ? 'neg' : '';
    statActualRtp.textContent = wagered > 0 ? fmtPct((payout / wagered) * 100) : '-';
    statBestWin.textContent = `${fmtInt(bestWin)} 💎`;
    statPeak.textContent = `${fmtInt(peak)} 💎`;
  }

  function renderAll() {
    diamondCountEl.textContent = fmtInt(state.diamonds);
    betInput.value = state.bet;
    soundBtn.textContent = state.soundOn ? '🔊' : '🔇';
    rtpBadge.textContent = `RTP ${fmtPct(getTheoreticalRtp())}`;
    syncPresetHighlight();
    renderPaytable();
    renderHistory();
    renderStats();
    updateControlsDisabled();
  }

  // --- Confetti ---
  function launchConfetti(count = 80) {
    const colors = ['#ff6fb1', '#f7c948', '#c9a7ff', '#8be3a4', '#7fd7ff', '#ffb3d9', '#ffd98a'];
    for (let i = 0; i < count; i++) {
      const piece = document.createElement('span');
      piece.className = 'confetti-piece';
      piece.style.width = (6 + Math.random() * 8) + 'px';
      piece.style.height = (10 + Math.random() * 12) + 'px';
      piece.style.left = Math.random() * 100 + '%';
      piece.style.background = colors[randomInt(colors.length)];
      piece.style.animationDuration = (2.1 + Math.random() * 1.7) + 's';
      piece.style.animationDelay = (Math.random() * 0.35) + 's';
      piece.style.borderRadius = Math.random() > 0.5 ? '50%' : '2px';
      confettiContainer.appendChild(piece);
      piece.addEventListener('animationend', () => piece.remove());
    }
  }

  // --- Install prompt (PWA) ---
  let installPrompt = null;
  const installBtn = document.getElementById('installBtn');
  if (installBtn) {
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      installPrompt = e;
      installBtn.hidden = false;
    });
    installBtn.addEventListener('click', async () => {
      if (!installPrompt) return;
      installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === 'accepted') installBtn.hidden = true;
      installPrompt = null;
    });
    window.addEventListener('appinstalled', () => {
      installBtn.hidden = true;
    });
  }

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  // --- Init ---
  function init() {
    spinBtn.addEventListener('click', spin);

    betInput.addEventListener('input', () => {
      state.bet = Math.max(0, Math.floor(Number(betInput.value) || 0));
      syncPresetHighlight();
      renderPaytable();
    });
    betInput.addEventListener('blur', () => {
      if (state.bet < MIN_BET) setBet(MIN_BET);
      else saveState();
    });

    halfBtn.addEventListener('click', () => setBet(Math.max(MIN_BET, Math.floor(state.bet / 2))));
    doubleBtn.addEventListener('click', () => setBet(Math.max(MIN_BET, state.bet * 2)));
    maxBtn.addEventListener('click', () => setBet(Math.max(MIN_BET, state.diamonds)));
    presetBtns.forEach((btn) => btn.addEventListener('click', () => setBet(Number(btn.dataset.bet))));

    topupBtn.addEventListener('click', () => {
      state.diamonds += TOPUP_AMOUNT;
      if (state.diamonds > state.stats.peak) state.stats.peak = state.diamonds;
      saveState();
      diamondCountEl.textContent = fmtInt(state.diamonds);
      renderStats();
      showToast(`+${fmtInt(TOPUP_AMOUNT)} 💎 virtual ditambahkan!`);
    });

    soundBtn.addEventListener('click', () => {
      state.soundOn = !state.soundOn;
      soundBtn.textContent = state.soundOn ? '🔊' : '🔇';
      saveState();
    });

    autoBtn.addEventListener('click', () => {
      if (autoRemaining > 0) {
        stopAutoSpin('Auto spin dihentikan.');
        return;
      }
      if (isSpinning) return;
      const bet = Math.floor(Number(betInput.value) || 0);
      if (bet < MIN_BET || bet > state.diamonds) {
        showToast('Periksa nominal atau tambah diamond virtual dulu.');
        return;
      }
      autoRemaining = Number(autoCountSelect.value) || 10;
      updateControlsDisabled();
      spin();
    });

    clearHistoryBtn.addEventListener('click', () => {
      if (isSpinning) return;
      state.history = [];
      saveState();
      renderHistory();
    });

    sim100Btn.addEventListener('click', () => runBatchSim(100));
    sim1000Btn.addEventListener('click', () => runBatchSim(1000));

    resetBtn.addEventListener('click', () => {
      if (isSpinning) return;
      stopAutoSpin();
      state = defaultState();
      saveState();
      clearWinHighlights();
      symbolEls.forEach((el) => {
        el.textContent = '❔';
        el.classList.remove('spinning', 'landed');
      });
      matchStatus.className = 'match-status';
      matchStatus.textContent = 'Siap diputar!';
      resultCard.className = 'result-card';
      resultEmoji.textContent = '🎁';
      resultName.textContent = '???';
      resultMessage.textContent = 'Saldo diamond direset ke 1.000 virtual.';
      renderAll();
      showToast('Data demo berhasil direset.');
    });

    tabBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.tab;
        tabBtns.forEach((b) => {
          const active = b === btn;
          b.classList.toggle('active', active);
          b.setAttribute('aria-selected', String(active));
        });
        tabPanes.forEach((pane) => {
          pane.classList.toggle('active', pane.id === `tab-${target}`);
        });
      });
    });

    document.addEventListener('keydown', (e) => {
      if (e.code !== 'Space' && e.code !== 'Enter') return;
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'select' || tag === 'button' || tag === 'textarea') return;
      e.preventDefault();
      spin();
    });

    renderAll();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
