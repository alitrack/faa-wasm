#!/bin/bash
set -eu
cd "$(dirname "$0")"
npm ci --ignore-scripts --no-fund --no-audit
node_modules/.bin/esbuild node_modules/@duckdb/duckdb-wasm/dist/duckdb-browser.mjs --bundle --format=esm --outfile=duck.js
ext=v1.5.6/wasm_eh/parquet.duckdb_extension.wasm
mkdir -p v1.5.6/wasm_eh
if [ ! -s "$ext" ]; then curl -fsSL --retry 3 "https://extensions.duckdb.org/$ext" -o "$ext.part"; mv "$ext.part" "$ext"; fi
# duckdb_png (local Rust build targeting the same v1.5.6 ABI) — the DuckDB-wasm encoder.
pngext=v1.5.6/wasm_eh/png.duckdb_extension.wasm
if [ ! -s "$pngext" ]; then
  if [ -s ../duckdb_png/target/png.duckdb_extension.wasm ]; then cp ../duckdb_png/target/png.duckdb_extension.wasm "$pngext";
  else curl -fsSL --retry 3 "https://extensions.duckdb.org/v1.5.6/wasm_eh/png.duckdb_extension.wasm" -o "$pngext.part" 2>/dev/null && mv "$pngext.part" "$pngext" || echo "WARN: no png ext (DuckDB-wasm encoder needs it)"; fi
fi
bash fetch.sh
