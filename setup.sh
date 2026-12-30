#!/bin/bash
set -eu
cd "$(dirname "$0")"
npm ci --ignore-scripts --no-fund --no-audit
node_modules/.bin/esbuild node_modules/@duckdb/duckdb-wasm/dist/duckdb-browser.mjs --bundle --format=esm --outfile=duck.js
ext=v1.5.4/wasm_eh/parquet.duckdb_extension.wasm
mkdir -p v1.5.4/wasm_eh
if [ ! -s "$ext" ]; then curl -fsSL --retry 3 "https://extensions.duckdb.org/$ext" -o "$ext.part"; mv "$ext.part" "$ext"; fi
bash fetch.sh
