# FAA outage in two browser SQL engines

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

Each browser test starts its own loopback server and clicks the actual UI. `verify.mjs` validates the APNG structure (acTL frame count, per-chunk fcTL/fdAT counts, and that every fcTL — 26 bytes per the W3C PNG 3rd edition (2025) Table 27, `sequence_number` at offset 0 — has positive width/height, a positive delay denominator and a legal blend op), compares the 576 per-frame activity counts against a separate native DuckDB query, the two stills against the direct ClickHouse render, and decoded RGBA frame hashes between the two engines. One gotcha: the per-hour Parquet files must sit directly in `data/` — leftover chunk-shard files (e.g. from a split re-download) make the `data/*.parquet` glob double-count a frame's activity, which is how a 2× discrepancy in hours 13–14 first showed up. `diff.mjs` diagnoses differing channels. `inputs.sha256` records this run including the separately downloaded upstream `original.png`. A refetch may reorder Parquet rows or change metadata. `outputs.sha256` records one copy of each final product.

## Scope and results

The public server aggregates reports by pixel and 5-minute interval in 24 hourly queries. A separate query aggregates two 10-minute windows using the article's distinct 1024 × 1024 projection. Both clients read identical Parquet files. `engine.js` runs SQL for the daily background, flight colors, activity, timeline and 3 × 5 lettering. It keeps one reusable background and composites sparse layers. For this November day ET is UTC−5. DuckDB promotes float inputs to double before channel math and uses ties-to-even rounding. A float-only first pass differed in 110 channels by one level.

chdb-wasm 0.4.0 (26.5.1.1) reports `UNKNOWN_FORMAT` for PNG, so the **DuckDB-wasm engine encodes through the local `duckdb_png` extension** (Rust `png` 0.18 crate, a spec-conformant animated PNG writer) while **chDB-wasm keeps `png.js`** (browser `CompressionStream`). The two encoders emit different bytes for identical pixels (a 288-frame 1456×930 file is ~85 MB from `duckdb_png` and ~50 MB from `png.js`), so the day files are compared by **decoded frame hashes**, not by `cmp`. The published 256-color reference differs from our truecolor file. FFmpeg RGB PSNR against that reference averaged 38.037117 dB across 288 frames. The single-image reference comes directly from `before-after.sql` with FORMAT PNG.

The input covers 42,500,159 reports and 8,960,102 pixel groups. The article's crop removes 370 groups containing 475 reports. Each browser produced 405,376 background pixels, 8,959,732 aircraft pixels, 10,532,064 overlay rows and 82,559 still-image groups. The two 1456 × 930, 288-frame APNGs decode to **identical pixels frame for frame** (288/288 decoded frame hashes match) even though the encoders differ at the byte level. Each frame lasts 80 ms. Both 1024 × 1024 stills match the server pixel for pixel.
