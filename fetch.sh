#!/bin/bash
set -eu
cd "$(dirname "$0")"
mkdir -p data
url='https://kvzqttvc2n.eu-west-1.aws.clickhouse-staging.com/?user=website'
fetch_hour(){
 f=data/$1.parquet
 if [ -s "$f" ]; then return; fi
 curl -fsS --retry 3 --max-time 480 --data-binary @pixels.sql "$url&param_h=$1&default_format=Parquet" -o "$f.part" -w "$1 %{size_download} %{speed_download}\n"
 duckdb -list -c "select count(*),sum(c),min(frame),max(frame) from read_parquet('$f.part')"
 mv "$f.part" "$f"
}
export -f fetch_hour
export url
seq 0 23 | xargs -P 5 -n 1 bash -ec 'fetch_hour "$1"' _
if [ ! -s still.parquet ]; then
 curl -fsS --retry 3 --data-binary @still.sql "$url&default_format=Parquet" -o still.parquet.part
 duckdb -list -c "select sum(c) from read_parquet('still.parquet.part')"
 mv still.parquet.part still.parquet
fi
if [ ! -s reference.png ]; then
 curl -fsS --retry 3 --data-binary @before-after.sql "$url" -o reference.png.part
 mv reference.png.part reference.png
fi
