(() => {
  const $ = (id) => document.getElementById(id);
  const KEY = 'qr-handdraw';
  let code = null; // verified code, or null
  let stage = 'grid'; // 'grid' (draw first) or 'cells'
  let wakeLock = null;

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({
        url: $('url').value, stage, drawing: !$('draw').hidden,
      }));
    } catch (e) { /* storage blocked: only the restore-after-reload is lost */ }
  }

  function update() {
    const text = $('url').value.trim();
    code = null;
    let problem = '';
    if (text) {
      try {
        code = QR.make(text);
      } catch (e) {
        problem = e.message;
      }
    }
    $('status').textContent = problem;
    $('show').disabled = !code;
  }

  // The whole code, always, inside the part of the screen that is really visible.
  function render() {
    const { size, modules } = code;
    // Follow the visual viewport, so a zoomed-in browser can't push it off screen.
    const view = window.visualViewport;
    if (view) {
      Object.assign($('draw').style, {
        left: `${view.offsetLeft}px`, top: `${view.offsetTop}px`, width: `${view.width}px`, height: `${view.height}px`,
      });
    }
    $('stage-grid').setAttribute('aria-pressed', stage === 'grid');
    $('stage-cells').setAttribute('aria-pressed', stage === 'cells');
    const area = $('area');
    const dpr = window.devicePixelRatio || 1;
    // One cell of margin on each side; the left and top ones hold the numbers.
    const cells = size + 2;
    // Whole device pixels per cell, so every square is exactly the same size.
    const cell = Math.floor((Math.min(area.clientWidth, area.clientHeight) * dpr) / cells);
    const side = cell * cells;

    const canvas = $('canvas');
    canvas.width = canvas.height = side;
    canvas.style.width = canvas.style.height = `${side / dpr}px`;
    canvas.style.left = `${Math.floor(((area.clientWidth - side / dpr) / 2) * dpr) / dpr}px`;
    canvas.style.top = `${Math.floor(((area.clientHeight - side / dpr) / 2) * dpr) / dpr}px`;

    const g = canvas.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, side, side);
    const at = (i) => (i + 1) * cell; // module index -> pixel

    if (stage === 'cells') {
      g.fillStyle = '#000';
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) if (modules[r][c]) g.fillRect(at(c), at(r), cell, cell);
      }
    }

    const thin = Math.max(1, Math.round(dpr * 0.5));
    const line = (colour, width, x, y, w, h) => {
      g.fillStyle = colour;
      g.fillRect(x - Math.floor(width / 2), y - Math.floor(width / 2), w ? w + width : width, h ? h + width : width);
    };
    for (const major of [false, true]) {
      for (let i = 0; i <= size; i++) {
        if ((i % 5 === 0 || i === size) !== major) continue;
        line(major ? '#e00' : '#4a9bff', major ? thin * 2 : thin, at(i), at(0), 0, size * cell);
        line(major ? '#e00' : '#4a9bff', major ? thin * 2 : thin, at(0), at(i), size * cell, 0);
      }
    }

    // Grid stage: outline the corner squares and the dotted timing lines between
    // them as landmarks for lining the paper up again.
    if (stage === 'grid') {
      const inLandmark = (c, r) => c >= 0 && r >= 0 && c < size && r < size
        && ((r < 7 && (c < 7 || c >= size - 7)) || (r >= size - 7 && c < 7)
        || (r === 6 && c > 7 && c < size - 8) || (c === 6 && r > 7 && r < size - 8));
      const dark = (c, r) => inLandmark(c, r) && modules[r][c];
      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          if (!dark(c, r)) continue;
          if (!dark(c, r - 1)) line('#000', thin * 2, at(c), at(r), cell, 0);
          if (!dark(c, r + 1)) line('#000', thin * 2, at(c), at(r + 1), cell, 0);
          if (!dark(c - 1, r)) line('#000', thin * 2, at(c), at(r), 0, cell);
          if (!dark(c + 1, r)) line('#000', thin * 2, at(c + 1), at(r), 0, cell);
        }
      }
    }

    // Numbers: all of them if they are readable, otherwise 1 and every fifth.
    g.fillStyle = '#000';
    g.font = `${Math.floor(cell * 0.6)}px system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let i = 0; i < size; i++) {
      if (cell / dpr < 11 && i && (i + 1) % 5) continue;
      g.fillText(i + 1, at(i) + cell / 2, cell / 2, cell);
      g.fillText(i + 1, cell / 2, at(i) + cell / 2, cell);
    }
    save();
  }

  async function keepAwake() {
    try {
      wakeLock = await navigator.wakeLock.request('screen');
    } catch (e) {
      wakeLock = null; // unsupported or refused
    }
  }

  function openDraw() {
    if (!code) return;
    $('setup').hidden = true;
    $('draw').hidden = false;
    render();
    keepAwake();
  }

  function setLocked(locked) {
    $('shield').hidden = !locked;
    $('bar').style.visibility = locked ? 'hidden' : 'visible';
  }

  $('url').addEventListener('input', () => { stage = 'grid'; update(); save(); });
  // Browsers only allow fullscreen from a touch, so a direct link gets it on the first tap.
  function goFullscreen() {
    const el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen) el.requestFullscreen().catch(() => {});
  }
  $('show').addEventListener('click', () => { goFullscreen(); openDraw(); });
  $('draw').addEventListener('pointerup', (e) => {
    if (!e.target.closest('#back, #shield')) goFullscreen();
    if (!wakeLock || wakeLock.released) keepAwake(); // some browsers also want a touch for this
  });
  // Also after Lock: the screen size has just changed and the paper isn't on it yet.
  document.addEventListener('fullscreenchange', () => { if (!$('draw').hidden) render(); });
  $('back').addEventListener('click', () => {
    $('draw').hidden = true;
    $('setup').hidden = false;
    if (document.fullscreenElement) document.exitFullscreen();
    if (wakeLock) wakeLock.release();
    save();
  });
  // Switching stage keeps the geometry, so the paper stays aligned.
  for (const name of ['grid', 'cells']) {
    $(`stage-${name}`).addEventListener('click', () => { stage = name; render(); });
  }
  $('lock').addEventListener('click', () => setLocked(true));

  // Unlock: both corner circles held together for 1.5 s. A resting palm or pen can't do that.
  const held = new Map();
  let unlockTimer = null;
  function checkCorners() {
    const on = new Set(held.values());
    $('c1').classList.toggle('on', on.has('c1'));
    $('c2').classList.toggle('on', on.has('c2'));
    if (on.has('c1') && on.has('c2')) {
      unlockTimer = unlockTimer || setTimeout(() => {
        held.clear();
        checkCorners();
        setLocked(false);
      }, 1500);
    } else {
      clearTimeout(unlockTimer);
      unlockTimer = null;
    }
  }
  $('shield').addEventListener('pointerdown', (e) => {
    if (e.target.classList.contains('corner')) held.set(e.pointerId, e.target.id);
    checkCorners();
  });
  for (const type of ['pointerup', 'pointercancel']) {
    window.addEventListener(type, (e) => { held.delete(e.pointerId); checkCorners(); });
  }
  for (const type of ['touchstart', 'touchmove', 'contextmenu', 'dblclick']) {
    $('draw').addEventListener(type, (e) => {
      // Buttons need their touch events to produce clicks.
      if (!e.target.closest('button')) e.preventDefault();
    }, { passive: false });
  }

  // While locked the picture stays put, unless it would no longer be fully visible.
  function refit() {
    if ($('draw').hidden) return;
    if (!$('shield').hidden) {
      const box = $('canvas').getBoundingClientRect();
      const view = window.visualViewport;
      const left = view ? view.offsetLeft : 0, top = view ? view.offsetTop : 0;
      const width = view ? view.width : window.innerWidth, height = view ? view.height : window.innerHeight;
      if (box.left >= left - 1 && box.top >= top - 1 && box.right <= left + width + 1 && box.bottom <= top + height + 1) return;
    }
    render();
  }
  window.addEventListener('resize', refit);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', refit);
    window.visualViewport.addEventListener('scroll', refit);
  }
  // iOS Safari ignores user-scalable=no.
  document.addEventListener('gesturestart', (e) => { if (!$('draw').hidden) e.preventDefault(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !$('draw').hidden) keepAwake();
  });

  // Restore after an accidental reload.
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* ignore */ }
  if (saved) {
    $('url').value = saved.url || '';
    stage = saved.stage || 'grid';
  }
  // Direct link: ?url=... (or #url=...) opens straight on the code. Everything
  // after "url=" belongs to the text, so an unencoded link keeps its own & and #.
  function linked() {
    const match = location.href.match(/[?#]url=(.*)$/);
    if (!match) return null;
    const raw = match[1];
    if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return raw; // not encoded: take as is
    try { return decodeURIComponent(raw); } catch (e) { return raw; }
  }

  const link = linked();
  if (link) {
    // A reload keeps the stage you were on; a new link starts on the code itself.
    if (!saved || saved.url !== link) stage = 'cells';
    $('url').value = link;
  }
  update();
  if (link || (saved && saved.drawing)) openDraw();
})();
