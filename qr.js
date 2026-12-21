// QR generation + independent verification. No DOM access, so it can be tested in Node.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./vendor/qrcode-generator.js'), require('./vendor/jsQR.js'));
  } else {
    root.QR = factory(root.qrcode, root.jsQR);
  }
})(this, function (qrcode, jsQR) {
  qrcode.stringToBytes = (s) => Array.from(new TextEncoder().encode(s));

  // Smallest QR version that fits `text` at error correction level `ecc` (L, M, Q, H).
  function encode(text, ecc) {
    const code = qrcode(0, ecc);
    code.addData(text, 'Byte');
    code.make(); // throws if the text is too long
    const size = code.getModuleCount();
    const modules = [];
    for (let r = 0; r < size; r++) {
      const row = [];
      for (let c = 0; c < size; c++) row.push(code.isDark(r, c));
      modules.push(row);
    }
    return { size, version: (size - 17) / 4, modules };
  }

  // Renders the module matrix to pixels, decodes it with jsQR (a separate
  // implementation from the encoder) and compares the bytes with the input.
  function verify(text, modules) {
    const quiet = 4;
    const expected = new TextEncoder().encode(text);
    // A few pixel scales, because the detector can miss a perfect image at one scale.
    for (const scale of [4, 3, 5, 8]) {
      const side = (modules.length + quiet * 2) * scale;
      const px = new Uint8ClampedArray(side * side * 4).fill(255);
      for (let y = 0; y < side; y++) {
        for (let x = 0; x < side; x++) {
          const row = modules[Math.floor(y / scale) - quiet];
          if (row && row[Math.floor(x / scale) - quiet]) {
            px.fill(0, (y * side + x) * 4, (y * side + x) * 4 + 3);
          }
        }
      }
      const result = jsQR(px, side, side, { inversionAttempts: 'dontInvert' });
      if (result) {
        const got = result.binaryData;
        return got.length === expected.length && expected.every((b, i) => got[i] === b);
      }
    }
    return false;
  }

  // The most damage-tolerant code that fits the text and reads back exactly.
  // Longer texts drop to a lower error correction level instead of failing.
  function make(text) {
    const bytes = new TextEncoder().encode(text).length;
    const max = 2953; // largest QR code, level L
    if (bytes > max) throw new Error(`Too long: ${bytes} bytes. A QR code holds at most ${max}.`);
    let problem = 'the code did not read back as your text';
    for (const ecc of ['Q', 'M', 'L']) {
      try {
        const code = encode(text, ecc);
        if (verify(text, code.modules)) return { ...code, ecc };
      } catch (e) {
        problem = e.message || String(e);
      }
    }
    throw new Error(`Could not make a code from ${bytes} bytes: ${problem}`);
  }

  return { encode, verify, make };
});
