# FAA outage in three browser SQL engines

[Original article](https://clickhouse.com/blog/faa-outage-clickhouse-format-png) · [Source SQL and published animation](https://github.com/ClickHouse/adsb.exposed/tree/faa-outage-2026-11-13/faa-outage-2026-11-13)

`pixels.sql`, `before-after.sql` and `render.sql` come from ClickHouse/adsb.exposed. The two overlays and `still.sql` adapt those queries. Data © adsb.lol (ODbL v1.0), © airplanes.live, © adsbexchange.com via adsb.exposed. Raw inputs and generated assets stay local.

## Run

Tested on Linux x64 with Node 26, npm, curl, DuckDB CLI, FFmpeg and Chromium 158. The first setup needs network access. The existing workspace already contains the data and libraries. For a fresh checkout run `bash setup.sh`. Start a static server from this directory with `python3 -m http.server 8765 --bind 127.0.0.1` and open http://127.0.0.1:8765/ in a recent Chromium with Memory64 support. Select an engine, compute, play or seek, then download the two-panel PNG or animated PNG. The static server only serves files. The interactive page uses local assets after setup.

`setup.sh` bundles the DuckDB-wasm runtime (`duck.js`) and fetches the v1.5.6 `parquet` extension. It also drops in the `png` extension: it prefers a local Rust build at `../duckdb_png/target/png.duckdb_extension.wasm` (the same v1.5.6 ABI) and falls back to the community registry.

## Repeat the browser tests

```sh
node probe.mjs
node browser.mjs ch
node browser.mjs duck
node verify.mjs
ffmpeg -i duck-day.png -c:v libx264 -threads 5 -preset fast -crf 16 -pix_fmt yuv420p -movflags +faststart faa.mp4
```

Each browser test starts its own loopback server and clicks the actual UI. `verify.mjs` validates the APNG structure (acTL frame count, per-chunk fcTL/fdAT counts, and that every fcTL — 26 bytes per the W3C PNG 3rd edition (2025) Table 27, `sequence_number` at offset 0 — has positive width/height, a positive delay denominator and a legal blend op), compares the 576 per-frame activity counts against a separate native DuckDB query, the two stills against the direct ClickHouse render, and decoded RGBA frame hashes across all three engines. One gotcha: the per-hour Parquet files must sit directly in `data/` — leftover chunk-shard files (e.g. from a split re-download) make the `data/*.parquet` glob double-count a frame's activity, which is how a 2× discrepancy in hours 13–14 first showed up. `diff.mjs` diagnoses differing channels. `inputs.sha256` records this run including the separately downloaded upstream `original.png`. A refetch may reorder Parquet rows or change metadata. `outputs.sha256` records one copy of each final product.

## Rounding and wrapping

The channel math is pinned to the reference SQL and kept in lock-step across the three engines (see the note above `chan()` in `engine.js`):

- **still** uses the reference `before-after.sql` caliber: bare `toUInt8(x)` in ClickHouse, `trunc(x) & 255` in DuckDB — both truncate, then wrap modulo 256 (`256 → 0`, `300 → 44`).
- **day** uses the reference `render.sql` caliber: `toUInt8(round(x))` in ClickHouse, `round_even(x,0) & 255` in DuckDB. ClickHouse `round` and DuckDB `round_even` both round half to even (`0.5 → 0`, `254.5 → 254`, `255.5 → 256`); DuckDB's plain `round` is half-up (`254.5 → 255`) and is deliberately not used.

The published reference render (`render.sql`) and the two-panel reference (`before-after.sql`) themselves use these two different calibers, so the harness reproduces them rather than unifying them.

## Scope and results

The public server aggregates reports by pixel and 5-minute interval in 24 hourly queries. A separate query aggregates two 10-minute windows using the article's distinct 1024 × 1024 projection. Both clients read identical Parquet files. `engine.js` runs SQL for the daily background, flight colors, activity, timeline and 3 × 5 lettering. It keeps one reusable background and composites sparse layers. For this November day ET is UTC−5. DuckDB promotes float inputs to double before channel math. A float-only first pass differed in 110 channels by one level.

chdb-wasm 0.4.0 (26.5.1.1) reports `UNKNOWN_FORMAT` for PNG, so the **DuckDB-wasm engine encodes through the local `duckdb_png` extension** (Rust `png` 0.18 crate, a spec-conformant animated PNG writer) while **chDB-wasm keeps `png.js`** (browser `CompressionStream`). The two encoders emit different bytes for identical pixels (a 288-frame 1456×930 file is ~85 MB from `duckdb_png` and ~50 MB from `png.js`), so the day files are compared by **decoded frame hashes**, not by `cmp`. The published 256-color reference differs from our truecolor file. FFmpeg RGB PSNR against that reference averaged 38.037117 dB across 288 frames. The single-image reference comes directly from `before-after.sql` with FORMAT PNG.

The input covers 42,500,159 reports and 8,960,102 pixel groups. The article's crop removes 370 groups containing 475 reports. Each browser produced 405,376 background pixels, 8,959,732 aircraft pixels, 10,532,064 overlay rows and 82,559 still-image groups. The two 1456 × 930, 288-frame APNGs decode to **identical pixels frame for frame** (288/288 decoded frame hashes match) even though the encoders differ at the byte level. Each frame lasts 80 ms. Both 1024 × 1024 stills match the server pixel for pixel.


## Upstream & references

- [FAA outage · ClickHouse blog](https://clickhouse.com/blog/faa-outage-clickhouse-format-png) — the original FAA-outage analysis in ClickHouse format with PNG output; this page re-renders the same day in three browser SQL engines (chDB-wasm, DuckDB-wasm, iceblood).
- [duckdb-wasm](https://github.com/duckdb/duckdb-wasm) — the DuckDB-Wasm runtime this page runs. We bundle 1.33.1-dev65 (DuckDB core v1.5.6), the newest build whose core matches the ABI our duckdb_png was compiled against. npm latest (1.33.1-dev57, core v1.5.4) is older; next (1.33.1-dev136, core v2.0.1) is newer but a rolling build with a different worker layout (duckdb-base / duckdb-threads instead of duckdb-eh / duckdb-mvp). We verified locally that the v2.0.1 core loads and encodes with the v1.5.6-stamped duckdb_png and loads the official v2.0.1 parquet, so a bump is a drop-in of the renamed files plus a re-check, not a rewrite.
- [duckdb](https://github.com/duckdb/duckdb) — the SQL engine behind DuckDB-Wasm.
- [duckdb_png](https://github.com/alitrack/duckdb_png) — this project DuckDB extension: SQL COPY ... (FORMAT PNG) for still and animated PNG (APNG) output, Rust png 0.18 crate, C-API extension ABI stamped to the DuckDB core it was built against.
- [chdb-wasm](https://github.com/ClickHouse/chdb-wasm) — the ClickHouse-Wasm runtime for the chDB engine path.
- [iceblood](https://github.com/nicosuave/iceblood) — the read-only DuckDB-2.0.1-dialect engine path (iceblood-wasm 0.4.2, self-hosted with a nested apache-arrow 21 resolved by the page import map).
- [duckdb-ml-lab](https://alitrack.github.io/duckdb-ml-lab/) — the visual and i18n reference for this page (IBM Plex Mono, light by default with a dark toggle, English with a one-click Chinese switch); its header buttons are the model for this page Chinese / dark controls.

**Iceblood** — a third, read-only engine. [`iceblood`](https://github.com/nicosuave/iceblood)
(`iceblood-wasm` 0.4.2) is a DuckDB-2.0.1-dialect SQL engine compiled to WebAssembly that
runs in a worker. Its wasm host reads `addFile`'d Parquet through range requests, but its
write paths (`CREATE TEMP TABLE` / `INSERT … AS`) dead-lock, so this branch is read-only:
every query is a `SELECT` over a `UNION ALL` CTE of the loaded files, and the overlay's
`activity` aggregate is pre-computed as a `VALUES` list so its heavy CTE chain never has to
fold the union in. The per-point `(pos, rgb)` values are byte-identical to the DuckDB branch
(the SQL is the same); PNG encoding reuses `png.js`, exactly like the chDB branch, because
iceblood has no PNG extension. Verified: the ice still and day PNGs are byte-identical to the
chDB ones (same `png.js` encoder, deterministic), and all three stills match the native-DuckDB
reference with zero pixel difference.
