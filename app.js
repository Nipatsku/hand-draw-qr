(() => {
  const $ = (id) => document.getElementById(id);
  const KEY = 'qr-handdraw';
  let code = null; // verified code, or null
  let stage = 'grid'; // 'grid' (draw first) or 'cells'
  let hidden = false; // opened from a hidden link: the text is never shown or stored
  let wakeLock = null;

  function save() {
    if (hidden) return;
    try {
      localStorage.setItem(KEY, JSON.stringify({
        url: $('url').value, stage, drawing: !$('draw').hidden,
      }));
    } catch (e) { /* storage blocked: only the restore-after-reload is lost */ }
  }

  // Builds the verified code for `text`. Returns '' or the reason it failed.
  function build(text) {
    code = null;
    if (!text) return '';
    try {
      code = QR.make(text);
      return '';
    } catch (e) {
      return e.message;
    }
  }

  function update() {
    const text = $('url').value.trim();
    $('status').textContent = build(text);
    $('show').disabled = $('hide').disabled = !code;
    share(code ? text : '');
  }

  // Keeps the address bar as a direct link to the current code, ready to copy.
  // A page opened with #url= stays in that form, which is never sent to the server.
  function share(text) {
    const mark = location.hash.startsWith('#url=') ? '#' : '?';
    try {
      history.replaceState(null, '', location.pathname + (text ? `${mark}url=${encodeURIComponent(text)}` : ''));
    } catch (e) { /* unencodable text or a browser limit: the app works without it */ }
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

  $('url').addEventListener('input', () => { stage = 'grid'; update(); save(); });
  // Browsers only allow fullscreen from a touch, so a direct link gets it on the first
  // tap. After that the button decides, so leaving fullscreen sticks.
  const canFullscreen = !!document.documentElement.requestFullscreen;
  let autoFullscreen = canFullscreen;
  function toggleFullscreen() {
    autoFullscreen = false;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen().catch(() => {});
  }
  $('hide').addEventListener('click', async () => {
    const link = `${location.href.split(/[?#]/)[0]}?h=${QR.seal($('url').value.trim())}`;
    try {
      await navigator.clipboard.writeText(link);
      $('hide').textContent = 'Copied';
      setTimeout(() => { $('hide').textContent = 'Copy hidden link'; }, 2000);
    } catch (e) {
      window.prompt('Copy this hidden link', link); // clipboard blocked
    }
  });
  $('full').hidden = !canFullscreen; // e.g. iPhone Safari has no page fullscreen
  $('show').addEventListener('click', () => {
    if (autoFullscreen) toggleFullscreen();
    openDraw();
  });
  $('full').addEventListener('click', toggleFullscreen);
  $('draw').addEventListener('pointerup', (e) => {
    if (autoFullscreen && !e.target.closest('#back, #full')) toggleFullscreen();
    if (!wakeLock || wakeLock.released) keepAwake(); // some browsers also want a touch for this
  });
  document.addEventListener('fullscreenchange', () => {
    $('full').textContent = document.fullscreenElement ? 'Exit fullscreen' : 'Fullscreen';
    if (!$('draw').hidden) render();
  });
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
  for (const type of ['touchstart', 'touchmove', 'contextmenu', 'dblclick']) {
    $('draw').addEventListener(type, (e) => {
      // Buttons need their touch events to produce clicks.
      if (!e.target.closest('button')) e.preventDefault();
    }, { passive: false });
  }

  function refit() {
    if (!$('draw').hidden) render();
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

  // Hidden link (?h=): straight to the drawing, with no way to see or store the text.
  const sealed = location.href.match(/^[^?#]*[?#]h=([A-Za-z0-9_-]*)$/);
  let saved = null;
  if (sealed) {
    hidden = true;
    $('back').hidden = true;
    let problem = '';
    try {
      problem = build(QR.unseal(sealed[1]));
    } catch (e) {
      problem = 'This link is damaged or incomplete.';
    }
    if (problem) {
      $('url').hidden = $('show').hidden = $('hide').hidden = true;
      $('status').textContent = problem;
    } else {
      stage = 'cells';
      openDraw();
    }
  } else {
    // Restore after an accidental reload.
    try { saved = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* ignore */ }
  }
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

  const link = hidden ? null : linked();
  if (link) {
    // A reload keeps the stage you were on; a new link starts on the code itself.
    if (!saved || saved.url !== link) stage = 'cells';
    $('url').value = link;
  }
  if (!hidden) {
    update();
    if (link || (saved && saved.drawing)) openDraw();
  }
})();
