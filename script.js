/**
 * Princess Prize Boxes
 * 3 spinning boxes; prize is granted only when all three symbols match.
 * Diamond counter is decorative only - not currency, not a bet.
 */
(() => {
  'use strict';

  // --- Symbols & prizes (all imaginary, no money value) ---
  const SYMBOLS = [
    { icon: '💎', label: 'Intan Bersinar',   message: 'Intan ajaib dari gua kerajaan menjadi koleksimu!',   diamonds: 5 },
    { icon: '👑', label: 'Mahkota Putri',    message: 'Sang putri memberimu mahkota yang berkilau!',          diamonds: 4 },
    { icon: '🌹', label: 'Mawar Abadi',      message: 'Mawar yang tak pernah layu dari taman istana!',       diamonds: 3 },
    { icon: '🪄', label: 'Tongkat Sihir',    message: 'Tongkat sihir kecil untuk mewujudkan mimpi baik!',    diamonds: 3 },
    { icon: '🦄', label: 'Unicorn Ajaib',    message: 'Unicorn pelangi ingin jadi teman bermainmu!',        diamonds: 5 },
    { icon: '🧁', label: 'Cupcake Manis',    message: 'Cupcake manis dari dapur istana, enaknya bikin lupa!', diamonds: 2 },
    { icon: '⭐', label: 'Bintang Harapan',  message: 'Bintang harapan bersinar terang untukmu!',           diamonds: 2 },
    { icon: '💍', label: 'Cincin Permata',   message: 'Cincin permata cantik hadiah dari sang putri!',      diamonds: 4 }
  ];

  // --- DOM ---
  const symbolEls = [
    document.getElementById('symbol0'),
    document.getElementById('symbol1'),
    document.getElementById('symbol2')
  ];
  const reelEls = Array.from(document.querySelectorAll('.reel'));
  const spinBtn = document.getElementById('spinBtn');
  const matchStatus = document.getElementById('matchStatus');
  const hint = document.getElementById('hint');
  const diamondCountEl = document.getElementById('diamondCount');
  const resultCard = document.getElementById('resultCard');
  const resultEmoji = document.getElementById('resultEmoji');
  const resultName = document.getElementById('resultName');
  const resultMessage = document.getElementById('resultMessage');
  const historyList = document.getElementById('historyList');
  const clearHistoryBtn = document.getElementById('clearHistory');
  const confettiContainer = document.getElementById('confetti');

  // --- State ---
  let isSpinning = false;
  let diamonds = 0;
  let history = [];
  let reelTimers = [];

  // --- Helpers ---
  function randomSymbol() {
    return SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)];
  }

  function escapeHtml(str) {
    return str.replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function setReel(index, symbol, state) {
    const el = symbolEls[index];
    el.textContent = symbol.icon;
    el.classList.remove('spinning', 'landed');
    if (state === 'spinning') el.classList.add('spinning');
    if (state === 'landed') {
      void el.offsetWidth;
      el.classList.add('landed');
    }
  }

  function clearWinHighlights() {
    reelEls.forEach((r) => r.classList.remove('win'));
  }

  // --- Spin logic ---
  function spin() {
    if (isSpinning) return;
    isSpinning = true;
    spinBtn.disabled = true;
    clearHistoryBtn.disabled = true;
    clearWinHighlights();

    hint.textContent = 'Kotak sedang berputar...';
    matchStatus.className = 'match-status';
    matchStatus.textContent = 'Memutar 3 kotak ajaib...';
    resultCard.className = 'result-card';

    // Decide outcome: ~30% chance all three match so wins feel special but reachable.
    const shouldWin = Math.random() < 0.30;
    const winningSymbol = shouldWin ? randomSymbol() : null;

    // Each reel stops at a different time for a natural feel.
    const stopDelays = [1300, 1800, 2350];
    const finalSymbols = [null, null, null];

    reelEls.forEach((reel, i) => {
      setReel(i, randomSymbol(), 'spinning');

      const flicker = setInterval(() => {
        if (!isSpinning) return;
        setReel(i, randomSymbol(), 'spinning');
      }, 90 + i * 15);
      reelTimers.push(flicker);

      const stopTimer = setTimeout(() => {
        clearInterval(flicker);
        const chosen = shouldWin
          ? winningSymbol
          : pickNonMatchingSymbol(finalSymbols, i);
        finalSymbols[i] = chosen;
        setReel(i, chosen, 'landed');
      }, stopDelays[i]);
      reelTimers.push(stopTimer);
    });

    // Evaluate after all reels stop.
    const evalTimer = setTimeout(() => {
      reelTimers = [];
      const allMatch = finalSymbols[0] &&
        finalSymbols[0].icon === finalSymbols[1].icon &&
        finalSymbols[1].icon === finalSymbols[2].icon;

      if (allMatch) {
        onWin(finalSymbols[0]);
      } else {
        onLose(finalSymbols);
      }

      isSpinning = false;
      spinBtn.disabled = false;
      clearHistoryBtn.disabled = false;
    }, stopDelays[2] + 450);
    reelTimers.push(evalTimer);
  }

  function pickNonMatchingSymbol(finalSymbols, currentIndex) {
    // For a losing spin, avoid all three being equal.
    let candidate = randomSymbol();
    let guard = 0;
    while (guard < 20) {
      const otherIndices = [0, 1, 2].filter((i) => i !== currentIndex && finalSymbols[i]);
      const wouldMatchAll = otherIndices.length === 2 &&
        finalSymbols[otherIndices[0]].icon === finalSymbols[otherIndices[1]].icon &&
        candidate.icon === finalSymbols[otherIndices[0]].icon;
      if (!wouldMatchAll) break;
      candidate = randomSymbol();
      guard++;
    }
    return candidate;
  }

  function onWin(prize) {
    reelEls.forEach((r) => r.classList.add('win'));
    matchStatus.className = 'match-status win';
    matchStatus.textContent = `🎉 KETIGANYA SAMA: ${prize.icon} ${prize.label}!`;
    hint.textContent = 'Selamat! Hadiah ditambahkan ke koleksi.';

    resultCard.className = 'result-card win';
    showResult(prize);
    addDiamonds(prize.diamonds);
    addToHistory(prize);
    launchConfetti();
  }

  function onLose(finalSymbols) {
    matchStatus.className = 'match-status lose';
    matchStatus.textContent = 'Belum beruntung — belum ada 3 gambar yang sama. Coba lagi!';
    hint.textContent = 'Ingat: menang kalau ketiga kotak menampilkan gambar yang sama.';

    resultCard.className = 'result-card lose';
    resultEmoji.textContent = '💔';
    resultEmoji.classList.remove('pop');
    resultName.textContent = 'Belum dapat';
    resultMessage.textContent = `Kotaknya keluar ${finalSymbols.map((s) => s.icon).join(' ')}. Putar lagi untuk kesempatan berikutnya!`;
  }

  // --- Result / diamonds / history ---
  function showResult(prize) {
    resultEmoji.textContent = prize.icon;
    resultEmoji.classList.remove('pop');
    void resultEmoji.offsetWidth;
    resultEmoji.classList.add('pop');
    resultName.textContent = prize.label;
    resultMessage.textContent = `${prize.message} (+${prize.diamonds} diamond dekorasi)`;
  }

  function addDiamonds(amount) {
    diamonds += amount;
    diamondCountEl.textContent = String(diamonds);
  }

  function addToHistory(prize) {
    history.unshift({
      label: prize.label,
      emoji: prize.icon,
      diamonds: prize.diamonds,
      time: new Date()
    });
    if (history.length > 20) history.pop();
    renderHistory();
  }

  function renderHistory() {
    if (history.length === 0) {
      historyList.innerHTML = '<li class="history-empty">Belum ada hadiah. Putar petinya!</li>';
      return;
    }
    historyList.innerHTML = history.map((item) => {
      const time = item.time.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
      return `
        <li class="history-item">
          <span class="h-emoji">${item.emoji}</span>
          <span class="h-name">${escapeHtml(item.label)}</span>
          <span class="h-time">+${item.diamonds} 💎 · ${time}</span>
        </li>
      `;
    }).join('');
  }

  function clearHistory() {
    if (isSpinning) return;
    history = [];
    renderHistory();
  }

  // --- Confetti ---
  function launchConfetti() {
    const colors = ['#ff6fb1', '#f7c948', '#c9a7ff', '#8be3a4', '#7fd7ff', '#ffb3d9', '#ffd98a'];
    for (let i = 0; i < 80; i++) {
      const piece = document.createElement('span');
      piece.className = 'confetti-piece';
      piece.style.width = (6 + Math.random() * 8) + 'px';
      piece.style.height = (10 + Math.random() * 12) + 'px';
      piece.style.left = Math.random() * 100 + '%';
      piece.style.background = colors[Math.floor(Math.random() * colors.length)];
      piece.style.animationDuration = (2.2 + Math.random() * 1.8) + 's';
      piece.style.animationDelay = (Math.random() * 0.4) + 's';
      piece.style.borderRadius = Math.random() > 0.5 ? '50%' : '2px';
      confettiContainer.appendChild(piece);
      piece.addEventListener('animationend', () => piece.remove());
    }
  }

  // --- Install prompt (PWA, optional) ---
  let installPrompt = null;
  const installBtn = document.getElementById('installBtn');

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installPrompt = e;
    installBtn.hidden = false;
  });

  installBtn.addEventListener('click', async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      installBtn.hidden = true;
    }
    installPrompt = null;
  });

  window.addEventListener('appinstalled', () => {
    installBtn.hidden = true;
  });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  // --- Init ---
  function init() {
    spinBtn.addEventListener('click', spin);
    clearHistoryBtn.addEventListener('click', clearHistory);

    spinBtn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        spin();
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
