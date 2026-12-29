# Seat Draw

Offline random classroom and event seating chart generator powered by Web Crypto (`crypto.getRandomValues`), featuring 1-tap pinned seats and aisles, 180° podium perspective flip (audience vs. speaker view), orthogonal keep-apart optimization, clean A4 print stylesheet, and UTF-8 BOM CSV export.

## Features
- **Configurable Grid (`1..10 × 1..10`)**: Optional front-row-first filling or uniform scatter across open desks, plus automatic unseated waitlist conservation when participants exceed active seats.
- **Interactive Desk Controls**: Tap any desk to pin (`📌`) a participant in place or mark an aisle/unavailable space.
- **180° Podium Perspective Flip**: Switch instantly between **Podium at Top (Audience View)** and **Podium at Bottom (Speaker View)** with true 180° coordinate rotation across display, text copy, CSV, and print.
- **Clean A4 Print & Offline Single-File HTML**: Dedicated `@media print` layout hides controls for crisp paper posting; works 100% offline in 18 languages with zero roster persistence.

## Verification
```bash
node tools/prepare-preview.mjs
node --test tools/verify.mjs tools/seat.test.mjs
node tools/state-test.mjs
```

## License
MIT © 2026 TaiOne
