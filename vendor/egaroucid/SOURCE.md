# Egaroucid for Web (Single-Threaded WASM) — Source & Provenance

- **Upstream Repository**: `https://github.com/Nyanyan/Egaroucid`
- **Author**: Takuto Yamana (Nyanyan)
- **Pinned Commit**: `f83e5a4c564d8d730d23f8fa846dbdd197cf962d` (`#671 Reduce Web engine initial memory to 64 MiB`, `2026-12-01`)
- **Source Paths**:
  - `docs/en/web/ai.js` -> `vendor/egaroucid/ai.js` (72,931 bytes)
  - `docs/en/web/ai.wasm` -> `vendor/egaroucid/ai.wasm` (1,448,847 bytes)
  - Reference C++ entry point: `src/Egaroucid_for_Web.cpp`
- **Build Notes**:
  - Single-threaded Emscripten WebAssembly build (64 MiB initial memory) with embedded evaluation network and opening book.
  - Requires no `SharedArrayBuffer`, COOP, or COEP HTTP headers — runs directly on GitHub Pages and in self-contained `file://` `offline.html` via a Blob Web Worker.
  - Exported C entry points: `_init_ai`, `_ai_js`, `_calc_value`, `_malloc`, `_free`.
- **License**: **GNU General Public License v3.0 or later (GPL-3.0-or-later)** — full license text is included in the repository root [`LICENSE`](../../LICENSE).
