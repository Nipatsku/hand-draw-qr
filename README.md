# hand-draw-qr

A web page for hand-drawing a working QR code by tracing it from a phone screen through paper.

1. Paste a link. The page builds the code and checks that a separate decoder reads it back exactly.
2. **Grid** stage: trace the grid lightly, using the numbers and red lines to keep your place.
3. **Squares** stage: fill in the black squares.
4. Lock the screen while drawing. Hold both circles for 1.5 s to unlock.

No build step and no external requests. To host with GitHub Pages: Settings → Pages →
Deploy from a branch → `master`, `/ (root)`.

Third-party code in `vendor/`: [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator)
(MIT, Kazuhiko Arase) and [jsQR](https://github.com/cozmo/jsQR) (Apache 2.0, see `vendor/jsQR.LICENSE`).
