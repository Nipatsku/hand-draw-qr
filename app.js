(() => {
  const $ = (id) => document.getElementById(id);
  const KEY = 'qr-handdraw';
  const TILE_CELLS = 10;
  let code = null; // verified code, or null
  let layout = null; // tiles in section mode
  let tile = 0;
  let stage = 'grid'; // 'grid' (draw first) or 'cells'
  let wakeLock = null;

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({
        url: $('url').value, ecc: $('ecc').value, mode: $('mode').value, tile, stage, drawing: !$('draw').hidden,
      }));
    } catch (e) { /* storage blocked: only the restore-after-reload is lost */ }
  }

  function update() {
    const text = $('url').value.trim();
    const status = $('status');
    code = null;
    status.className = '';
    status.textContent = '';
    if (text) {
      try {
        const c = QR.encode(text, $('ecc').value);
        if (!QR.verify(text, c.modules)) throw new Error('verify');
        code = c;
        let msg = `✓ Verified: decodes to exactly your text.\n${c.size} × ${c.size} squares (version ${c.version}).`;
        if (/\s/.test(text)) msg += '\n⚠ The text contains spaces or line breaks. Is that intended?';
        else if (!/^[a-z][a-z0-9+.-]*:/i.test(text)) msg += '\n⚠ No "https://" at the start. Some cameras won\'t open it as a link.';
        status.textContent = msg;
      } catch (e) {
        status.className = 'bad';
        status.textContent = e.message === 'verify'
          ? 'This code failed verification, so it is not shown. Try another error correction level.'
          : 'Could not make a code. The text is probably too long.';
      }
    }
    $('show').disabled = !code;
  }

  function render() {
    const { size, modules } = code;
    const tiled = $('mode').value === 'tiles';
    layout = tiled ? QR.tiles(size, TILE_CELLS) : null;
    if (tiled) tile = Math.max(0, Math.min(tile, layout.list.length - 1));
    const t = tiled ? layout.list[tile] : { col: 0, row: 0, cols: size, rows: size };

    // Window in module coordinates. Its size is the same for every section,
    // so the squares on paper keep the same scale.
    const x0 = tiled ? t.col - 1 : -1;
    const y0 = tiled ? t.row - 1 : -1;
    const cells = tiled ? layout.span + 1 : size + 2;
    const labels = 1; // extra cell on top and left for coordinates

    const barSpace = 190;
    const availW = window.innerWidth - 4;
    const availH = window.innerHeight - barSpace;
    const dpr = window.devicePixelRatio || 1;
    // Whole device pixels per cell, so every square is exactly the same size.
    const cell = Math.floor((Math.min(availW, availH) * dpr) / (cells + labels));
    const side = cell * (cells + labels);

    const canvas = $('canvas');
    canvas.width = canvas.height = side;
    canvas.style.width = canvas.style.height = `${side / dpr}px`;
    canvas.style.left = `${Math.round(((window.innerWidth - side / dpr) / 2) * dpr) / dpr}px`;
    canvas.style.top = `${Math.max(0, Math.floor((availH - side / dpr) / 2))}px`;

    const g = canvas.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, side, side);
    const at = (i) => (i + labels) * cell; // window index -> pixel

    for (let j = 0; j < cells; j++) {
      for (let i = 0; i < cells; i++) {
        const c = x0 + i, r = y0 + j;
        const inCode = c >= 0 && r >= 0 && c < size && r < size;
        const current = c >= t.col && c < t.col + t.cols && r >= t.row && r < t.row + t.rows;
        // Overlap cells: the row/column already drawn in the previous section.
        const overlap = tiled && !current && c <= t.col + t.cols - 1 && r <= t.row + t.rows - 1;
        if (stage === 'grid') {
          if (inCode && overlap) { // screen-only tint: this strip is already on paper
            g.fillStyle = '#ffe3c4';
            g.fillRect(at(i), at(j), cell, cell);
          }
        } else if (inCode && (current || overlap) && modules[r][c]) {
          g.fillStyle = current ? '#000' : '#e8760c';
          g.fillRect(at(i), at(j), cell, cell);
        }
      }
    }

    // Grid over the cells of this section and its overlap only.
    const xa = Math.max(0, -x0), ya = Math.max(0, -y0);
    const xb = t.col + t.cols - x0, yb = t.row + t.rows - y0;
    const thin = Math.max(1, Math.round(dpr * 0.75));
    const line = (colour, width, x, y, w, h) => {
      g.fillStyle = colour;
      g.fillRect(x - Math.floor(width / 2), y - Math.floor(width / 2), w ? w + width : width, h ? h + width : width);
    };
    for (const major of [false, true]) {
      for (let i = xa; i <= xb; i++) {
        if (((x0 + i) % 5 === 0 || x0 + i === size) === major) line(major ? '#e00' : '#4a9bff', major ? thin * 2 : thin, at(i), at(ya), 0, (yb - ya) * cell);
      }
      for (let j = ya; j <= yb; j++) {
        if (((y0 + j) % 5 === 0 || y0 + j === size) === major) line(major ? '#e00' : '#4a9bff', major ? thin * 2 : thin, at(xa), at(j), (xb - xa) * cell, 0);
      }
    }

    // Grid stage: outline the corner squares and the dotted timing lines between
    // them as landmarks for lining the paper up again.
    if (stage === 'grid') {
      const inFinder = (c, r) => c >= 0 && r >= 0 && c < size && r < size
        && ((r < 7 && (c < 7 || c >= size - 7)) || (r >= size - 7 && c < 7)
        || (r === 6 && c > 7 && c < size - 8) || (c === 6 && r > 7 && r < size - 8));
      const dark = (c, r) => inFinder(c, r) && modules[r][c];
      for (let j = ya; j < yb; j++) {
        for (let i = xa; i < xb; i++) {
          const c = x0 + i, r = y0 + j;
          if (!dark(c, r)) continue;
          if (!dark(c, r - 1)) line('#000', thin * 2, at(i), at(j), cell, 0);
          if (!dark(c, r + 1)) line('#000', thin * 2, at(i), at(j + 1), cell, 0);
          if (!dark(c - 1, r)) line('#000', thin * 2, at(i), at(j), 0, cell);
          if (!dark(c + 1, r)) line('#000', thin * 2, at(i + 1), at(j), 0, cell);
        }
      }
    }

    g.fillStyle = '#000';
    g.font = `${Math.floor(cell * 0.55)}px system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let i = xa; i < xb; i++) g.fillText(x0 + i + 1, at(i) + cell / 2, cell / 2);
    for (let j = ya; j < yb; j++) g.fillText(y0 + j + 1, cell / 2, at(j) + cell / 2);

    $('nav').hidden = !tiled || layout.list.length === 1;
    $('prev').disabled = tile === 0;
    $('next').disabled = !tiled || tile === layout.list.length - 1;
    $('stage-grid').setAttribute('aria-pressed', stage === 'grid');
    $('stage-cells').setAttribute('aria-pressed', stage === 'cells');
    let where = `${size} × ${size}.`;
    if (tiled) {
      const n = layout.perSide;
      where = `Section ${tile + 1}/${layout.list.length} (row ${Math.floor(tile / n) + 1}, column ${(tile % n) + 1}).`;
    }
    let what;
    if (stage === 'grid') what = 'Draw the grid lightly in pencil, heavier at the red lines.';
    else if (tiled && tile) what = 'Line up your grid and the orange squares, then fill the black ones.';
    else what = 'Line up your grid, then fill the black squares.';
    $('info').textContent = `${where} ${what}`;
    save();
  }

  async function keepAwake() {
    try {
      wakeLock = await navigator.wakeLock.request('screen');
    } catch (e) {
      wakeLock = null;
    }
    if (!wakeLock && !$('draw').hidden) {
      $('info').textContent += ' Set screen auto-lock to "Never": this browser can\'t keep it on.';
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

  $('url').addEventListener('input', () => { tile = 0; stage = 'grid'; update(); save(); });
  $('ecc').addEventListener('change', () => { tile = 0; stage = 'grid'; update(); save(); });
  $('mode').addEventListener('change', () => { tile = 0; save(); });
  $('paste').addEventListener('click', async () => {
    try {
      $('url').value = await navigator.clipboard.readText();
      tile = 0;
      stage = 'grid';
      update();
      save();
    } catch (e) {
      $('url').focus();
      $('status').textContent = 'Clipboard access was blocked. Long-press the box and choose Paste.';
    }
  });
  $('show').addEventListener('click', () => {
    const el = document.documentElement;
    if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
    openDraw();
  });
  $('back').addEventListener('click', () => {
    $('draw').hidden = true;
    $('setup').hidden = false;
    if (document.fullscreenElement) document.exitFullscreen();
    if (wakeLock) wakeLock.release();
    save();
  });
  $('prev').addEventListener('click', () => { tile--; render(); });
  $('next').addEventListener('click', () => { tile++; render(); });
  // Switching stage keeps the section and geometry, so the paper stays aligned.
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

  // Never re-layout while locked: the picture must not move under the paper.
  window.addEventListener('resize', () => {
    if (!$('draw').hidden && $('shield').hidden) render();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !$('draw').hidden) keepAwake();
  });

  // Restore after an accidental reload.
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* ignore */ }
  if (saved) {
    $('url').value = saved.url || '';
    $('ecc').value = saved.ecc || 'Q';
    $('mode').value = saved.mode || 'tiles';
    tile = saved.tile || 0;
    stage = saved.stage || 'grid';
  }
  update();
  if (saved && saved.drawing) openDraw();
})();
