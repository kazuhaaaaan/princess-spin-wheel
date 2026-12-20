/**
 * Princess Prize Wheel
 * A fun, no-money prize wheel. Spin to win a random imaginary prize.
 */
(() => {
  'use strict';

  // --- Prize configuration ---
  const PRIZES = [
    { label: 'Mahkota Kristal',  emoji: '👑', color: '#F9D976', message: 'Sang putri memberimu mahkota kristal yang berkilau!' },
    { label: 'Permen Ajaib',     emoji: '🍬', color: '#FFB3D9', message: 'Permen ajaib yang manisnya tak pernah habis!' },
    { label: 'Bintang Keberanian', emoji: '⭐', color: '#B8E6FF', message: 'Bintang keberanian bersinar terang untukmu!' },
    { label: 'Kelinci Lucu',     emoji: '🐰', color: '#D7C4FF', message: 'Seekor kelinci lucu ingin jadi teman bermainmu!' },
    { label: 'Bunga Pelangi',    emoji: '🌸', color: '#FFD1A9', message: 'Bunga pelangi yang harum dari taman kerajaan!' },
    { label: 'Tongkat Sihir',    emoji: '🪄', color: '#C9F2C7', message: 'Tongkat sihir kecil untuk mewujudkan mimpi baik!' },
    { label: 'Kucing Putri',     emoji: '🐱', color: '#FFC9C9', message: 'Kucing putri yang menggemaskan ikut bersamamu!' },
    { label: 'Permata Hati',     emoji: '💎', color: '#AEEBF2', message: 'Permata hati yang bersinar dengan kebaikan!' }
  ];

  // --- DOM ---
  const canvas = document.getElementById('wheel');
  const ctx = canvas.getContext('2d');
  const spinBtn = document.getElementById('spinBtn');
  const resultPrize = document.getElementById('resultPrize');
  const resultMessage = document.getElementById('resultMessage');
  const historyList = document.getElementById('historyList');
  const clearHistoryBtn = document.getElementById('clearHistory');
  const hint = document.getElementById('hint');
  const confettiContainer = document.getElementById('confetti');

  // --- State ---
  const size = canvas.width;
  const cx = size / 2;
  const cy = size / 2;
  const radius = size / 2 - 8;
  const sliceAngle = (Math.PI * 2) / PRIZES.length;

  let currentRotation = 0; // radians, cumulative
  let isSpinning = false;
  let history = [];

  // --- Drawing ---
  function drawWheel(rotation) {
    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rotation);

    for (let i = 0; i < PRIZES.length; i++) {
      const start = i * sliceAngle - Math.PI / 2; // start at top
      const end = start + sliceAngle;
      const prize = PRIZES[i];

      // Slice
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, radius, start, end);
      ctx.closePath();
      ctx.fillStyle = prize.color;
      ctx.fill();

      // Slice border
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 4;
      ctx.stroke();

      // Inner subtle highlight
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, radius - 6, start + 0.01, end - 0.01);
      ctx.closePath();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();

      // Text + emoji
      ctx.save();
      ctx.rotate(start + sliceAngle / 2);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#6a3058';
      ctx.font = 'bold 20px Fredoka, sans-serif';

      // Emoji near outer edge
      ctx.font = '30px "Segoe UI Emoji", "Apple Color Emoji", sans-serif';
      ctx.fillText(prize.emoji, radius - 28, 10);

      // Label
      ctx.font = '600 17px Fredoka, sans-serif';
      ctx.fillStyle = '#6a3058';
      const label = prize.label;
      // shrink if too long
      let fontSize = 17;
      ctx.font = `600 ${fontSize}px Fredoka, sans-serif`;
      while (ctx.measureText(label).width > radius - 120 && fontSize > 12) {
        fontSize -= 1;
        ctx.font = `600 ${fontSize}px Fredoka, sans-serif`;
      }
      ctx.fillText(label, radius - 68, 6);
      ctx.restore();
    }

    // Outer ring inside canvas
    ctx.beginPath();
    ctx.arc(0, 0, radius - 2, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.restore();
  }

  // --- Spin logic ---
  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
  }

  function getWinnerIndex(finalRotation) {
    // Pointer is at the top (angle = -PI/2 in canvas space, which corresponds to 0 offset in our drawing).
    // A slice i covers [i*sliceAngle - PI/2, (i+1)*sliceAngle - PI/2] in the wheel's local frame.
    // After rotating the wheel by R, a point at local angle 'a' is at 'a + R' on screen.
    // We want which slice is under the pointer (screen angle -PI/2).
    // local angle = -PI/2 - R  => equivalent slice index:
    const twoPi = Math.PI * 2;
    let normalized = ((-Math.PI / 2 - finalRotation) % twoPi + twoPi) % twoPi;
    // convert to index relative to our slice start (-PI/2 offset)
    let index = Math.floor(((normalized + Math.PI / 2) % twoPi) / sliceAngle);
    // because of floating point, clamp
    index = ((index % PRIZES.length) + PRIZES.length) % PRIZES.length;
    return index;
  }

  function spin() {
    if (isSpinning) return;
    isSpinning = true;
    spinBtn.disabled = true;
    hint.textContent = 'Roda sedang berputar...';
    resultMessage.textContent = 'Semoga beruntung, putri! ✨';

    // Pick a random winner and compute a target rotation that lands on it.
    const winnerIndex = Math.floor(Math.random() * PRIZES.length);
    // We want the middle of winnerIndex slice to land under the pointer.
    // Middle of slice i in local coords (relative to -PI/2 start) is: -PI/2 + i*sliceAngle + sliceAngle/2
    // We need (midLocal + finalRotation) ≡ -PI/2 (mod 2PI)
    // => finalRotation ≡ -(i*sliceAngle + sliceAngle/2) (mod 2PI)
    const twoPi = Math.PI * 2;
    const targetBase = - (winnerIndex * sliceAngle + sliceAngle / 2);
    // Add a small random offset within the slice so it doesn't always land dead center
    const jitter = (Math.random() - 0.5) * (sliceAngle * 0.5);
    // Compute delta from current rotation to target, plus several full spins
    const fullSpins = 5 + Math.floor(Math.random() * 3); // 5-7 full turns
    const currentNorm = ((currentRotation % twoPi) + twoPi) % twoPi;
    let targetNorm = ((targetBase + jitter) % twoPi + twoPi) % twoPi;
    let delta = targetNorm - currentNorm;
    if (delta < 0) delta += twoPi;
    const totalDelta = delta + fullSpins * twoPi;

    const startRotation = currentRotation;
    const endRotation = currentRotation + totalDelta;
    const duration = 4200 + Math.random() * 800; // ms
    const startTime = performance.now();

    function animate(now) {
      const elapsed = now - startTime;
      const t = Math.min(elapsed / duration, 1);
      const eased = easeOutCubic(t);
      currentRotation = startRotation + totalDelta * eased;
      drawWheel(currentRotation);

      if (t < 1) {
        requestAnimationFrame(animate);
      } else {
        currentRotation = endRotation;
        drawWheel(currentRotation);
        onSpinEnd(winnerIndex);
      }
    }

    requestAnimationFrame(animate);
  }

  function onSpinEnd(winnerIndex) {
    // Verify with geometry (in case of floating point drift)
    const computed = getWinnerIndex(currentRotation);
    const prize = PRIZES[computed];

    isSpinning = false;
    spinBtn.disabled = false;
    hint.textContent = 'Putar lagi untuk hadiah lainnya!';

    showResult(prize);
    addToHistory(prize);
    launchConfetti();
  }

  // --- Result display ---
  function showResult(prize) {
    resultPrize.innerHTML = `
      <span class="result-emoji pop">${prize.emoji}</span>
      <span class="result-name">${escapeHtml(prize.label)}</span>
    `;
    resultMessage.textContent = prize.message;
  }

  function escapeHtml(str) {
    return str.replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  // --- History ---
  function addToHistory(prize) {
    const entry = {
      label: prize.label,
      emoji: prize.emoji,
      time: new Date()
    };
    history.unshift(entry);
    if (history.length > 20) history.pop();
    renderHistory();
  }

  function renderHistory() {
    if (history.length === 0) {
      historyList.innerHTML = '<li class="history-empty">Belum ada hadiah. Putar rodanya!</li>';
      return;
    }
    historyList.innerHTML = history.map((item) => {
      const time = formatTime(item.time);
      return `
        <li class="history-item">
          <span class="h-emoji">${item.emoji}</span>
          <span class="h-name">${escapeHtml(item.label)}</span>
          <span class="h-time">${time}</span>
        </li>
      `;
    }).join('');
  }

  function formatTime(date) {
    return date.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  }

  function clearHistory() {
    if (isSpinning) return;
    history = [];
    renderHistory();
  }

  // --- Confetti ---
  function launchConfetti() {
    const colors = ['#ff6fb1', '#f7c948', '#c9a7ff', '#8be3a4', '#7fd7ff', '#ffb3d9', '#ffd98a'];
    const pieceCount = 70;
    for (let i = 0; i < pieceCount; i++) {
      const piece = document.createElement('span');
      piece.className = 'confetti-piece';
      const sizeW = 6 + Math.random() * 8;
      const sizeH = 10 + Math.random() * 12;
      piece.style.width = sizeW + 'px';
      piece.style.height = sizeH + 'px';
      piece.style.left = Math.random() * 100 + '%';
      piece.style.background = colors[Math.floor(Math.random() * colors.length)];
      piece.style.animationDuration = (2.2 + Math.random() * 1.8) + 's';
      piece.style.animationDelay = (Math.random() * 0.4) + 's';
      piece.style.borderRadius = Math.random() > 0.5 ? '50%' : '2px';
      confettiContainer.appendChild(piece);
      piece.addEventListener('animationend', () => piece.remove());
    }
  }

  // --- Audio-free tick feel via button pulse (no external assets) ---

  // --- Init ---
  function init() {
    drawWheel(currentRotation);
    spinBtn.addEventListener('click', spin);
    clearHistoryBtn.addEventListener('click', clearHistory);

    // Keyboard support
    spinBtn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        spin();
      }
    });

    // Redraw on resize for crispness (canvas is fixed-res but displayed responsively; redraw keeps it clean)
    window.addEventListener('resize', () => drawWheel(currentRotation));
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
