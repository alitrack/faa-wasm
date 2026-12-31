// i18n for the FAA outage lab. Default is English; a header button toggles Chinese.
const STR = {
  brand_duck:"duckdb",
  title:"US domestic air traffic · 2026-11-13",
  title_zh:"美国本土航迹 · 2026/11/13",
  tag:"FAA · outage replay",
  run:"Compute the day’s tracks",
  run_zh:"计算全天航迹",
  engine:"Engine",
  engine_ch:"chDB-Wasm",
  engine_duck:"DuckDB-Wasm",
  intro:"Pick an engine, then compute the whole day in your browser. Each frame covers 5 minutes; blue marks high speed, yellow-orange clusters around airports. The DuckDB side encodes with duckdb_png, the chDB side with png.js.",
  intro_zh:"选择引擎后在浏觇器内计算。每帧覆盖 5 分钟，蓝色表示高速，黄橙色常见于机场周围。DuckDB 侧用 duckdb_png 编码，chDB 侧用 png.js。",
  playing:"Play",
  pause:"Pause",
  still:"Download before/after",
  still_zh:"下载前后对照图",
  apng:"Export APNG",
  apng_zh:"导出 APNG",
  click:"Click to compute the day’s tracks",
  click_zh:"点击计算全天航迹",
  loading:"Loading WASM…",
  loading_zh:"加载 WASM…",
  loadch:"Loading chDB ",
  loadch_zh:"chdb 加载 ",
  loadduck:"Loading DuckDB ",
  loadduck_zh:"duckdb 加载 ",
  loaded:"Loaded ",
  loaded_zh:"已读取 ",
  positions:"Positions ",
  positions_zh:"位置 ",
  ghost:"Ghost ",
  ghost_zh:"灌印 ",
  panels:"Panels ",
  panels_zh:"面板 ",
  aircraft:"Aircraft ",
  aircraft_zh:"航班 ",
  overlay:"Overlay ",
  overlay_zh:"覆盖层 ",
  done:"full day · 288 frames · drag the timeline",
  done_zh:"全天 288 帧 · 时间轴可拖动",
  duckdb_png:" via duckdb_png",
  duckdb_png_zh:"（duckdb_png）",
  enc:"Encoding ",
  enc_zh:"编码 ",
  made:"Wrote ",
  made_zh:"已生成 ",
  foot:"US Eastern time · position reports counted over the canvas extent · © adsb.lol (ODbL v1.0), airplanes.live, adsbexchange.com via adsb.exposed · ClickHouse / Alexey Milovidov",
  foot_zh:"美国东部时间 · 位置报告数按画布范围统计 · © adsb.lol (ODbL v1.0), airplanes.live, adsbexchange.com via adsb.exposed · ClickHouse / Alexey Milovidov",
  refs:"References",
  refs_zh:"参考",
};
const pref=(k,f)=>{try{return localStorage.getItem("faa."+k)??f}catch{return f}};
const store=(k,v)=>{try{localStorage.setItem("faa."+k,v)}catch{}};
let zh=pref("lang","en")==="zh";
const t=(en,cn)=>zh?cn:en;
function applyI18n(){
  document.documentElement.lang=zh?"zh-CN":"en";
  const set=(id,v)=>{const e=document.getElementById(id);if(e)e.textContent=v};
  set("title",t(STR.title,STR.title_zh));
  set("run",t(STR.run,STR.run_zh));
  set("intro",t(STR.intro,STR.intro_zh));
  set("still",t(STR.still,STR.still_zh));
  set("apng",t(STR.apng,STR.apng_zh));
  // log/label text is re-applied on the next state change; also reset the idle msg
  window.__i18n=STR;
}
export function flipLang(){
  zh=!zh;store("lang",zh?"zh":"en");
  document.getElementById("lang").textContent=zh?"English":"中文";
  applyI18n();
}
export function setLog(s){
  const e=document.getElementById("msg");if(e)e.textContent=s;
}
export function tr(en,cn){return zh?cn:en}
export const STRS=STR;
