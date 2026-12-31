const size=1456*930;
async function get(path){const r=await fetch(path);if(!r.ok)throw Error(path);return r}
export async function compute(kind,log){
 if(kind==='ice')return computeIce(log);
 const ch=kind==='ch';let db,q,put,stop;
 if(ch){
  const {AsyncChdb}=await import('./node_modules/chdb-wasm/dist/index.js'); // same-origin (unpkg would be cross-origin worker SecurityError)
  const chLoader=await import('./node_modules/chdb-wasm/dist/st/loader.mjs');
  db=await chLoader.withWasm(wasmUrl=>AsyncChdb.create({moduleUrl:new URL('node_modules/chdb-wasm/dist/st/chdb.mjs',import.meta.url).href,wasmUrl}),p=>log('chdb 加载 '+Math.round(100*p.ready/p.total)+'%'));
  const conn=await db.connect();q=async sql=>(await conn.query(sql,'RowBinary')).data;
  log((await db.query('select version()')).text());put=(name,bytes)=>db.putFile('/'+name,bytes);stop=()=>db.terminate();
 }else{
  const d=await import('./duck.js'),base='node_modules/@duckdb/duckdb-wasm/dist/duckdb-';
  const duckLoader=await import('./node_modules/@duckdb/duckdb-wasm/dist/loader.mjs'); // wasm-delivery loader (no duckdb- prefix)
  db=new d.AsyncDuckDB(new d.VoidLogger(),new Worker(base+'browser-eh.worker.js'));await duckLoader.withWasm(wasmUrl=>db.instantiate(wasmUrl),p=>log('duckdb 加载 '+Math.round(100*p.ready/p.total)+'%'));
  // duckdb_png is an unsigned local build -> allow it at open() time (startup-only setting;
  // a SQL SET after connect is rejected). Same pattern as duckdb_png/browser.mjs.
  await db.open({allowUnsignedExtensions:true});
  const c=await db.connect();
  q=sql=>c.query(sql);log(String(await q('select version()')));await q(`SET custom_extension_repository='${location.origin+location.pathname.substring(0, location.pathname.lastIndexOf('/')+1)}'; LOAD parquet`); // absolute url (relative hangs LOAD)
  await q(`LOAD png`); // duckdb_png (Rust png 0.18) = DuckDB-wasm encoder
  put=(name,bytes)=>db.registerFileBuffer(name,bytes);stop=()=>db.terminate();
 }
 try{
 const src=name=>ch?`file('/${name}',Parquet)`:`read_parquet('${name}')`;
 for(let h=0;h<=24;h++){
  const name=h===24?'still.parquet':h+'.parquet';await put(name,new Uint8Array(await (await get(h===24?name:'data/'+name)).arrayBuffer()));
  const table=h===24?'panels':'points';await q((h===0||h===24?`CREATE TEMPORARY TABLE ${table} ${ch?'ENGINE=Memory':''} AS `:`INSERT INTO ${table} `)+`SELECT * FROM ${src(name)}`+(h===24?'':' WHERE px<1456 AND py<840'));
  if(h%6===5)log(`Loaded ${h+1}/24`);
 }
 const u=x=>ch?`toUInt32(${x})`:`(${x})::UINTEGER`;
 async function pairs(sql){const res=await q(sql);if(ch)return new Uint32Array(res.buffer,res.byteOffset,res.length/4);
 const a=res.getChildAt(0).toArray(),b=res.getChildAt(1).toArray(),out=new Uint32Array(a.length*2);
 for(let i=0;i<a.length;i++){out[2*i]=a[i];out[2*i+1]=b[i]}return out}
 const counts=await pairs(`select ${u('frame')},${u('sum(c)')} from points group by frame order by frame`);
 if(counts.length!==576||counts.some((n,i)=>i%2===0&&n!==i/2))throw Error('Incomplete day');
 log('Positions '+counts.filter((_,i)=>i%2).reduce((x,y)=>x+y,0));
 const ghost=await pairs(`WITH totals AS (SELECT px,py,sum(c) AS n FROM points GROUP BY px,py), shades AS (SELECT px,py,trunc(pow(ln(1+n)/ln(1+max(n) over()),1.5)*55) AS v FROM totals) SELECT ${u('py*1456.0+px')},${u('v*65793')} FROM shades WHERE v>=4`);
 log('Ghost '+ghost.length/2);
 function colors(still){
  // Rounding/wrap semantics are pinned to the reference SQL and kept in lock-step across engines:
  //   CH  toUInt8(x)         == DuckDB  trunc(x)::INT & 255       (truncate, then mod-256 wrap: 256->0, 300->44)
  //   CH  toUInt8(round(x))  == DuckDB  round_even(x,0)::INT & 255 (round-half-to-even, then mod-256 wrap)
  // CH round() and DuckDB round_even() both round half to even (0.5->0, 254.5->254, 255.5->256); DuckDB plain
  // round() is half-UP (254.5->255) so it is deliberately NOT used here.
  // Do NOT 'simplify' round_even->round or the still-path trunc->round: that desyncs the two engines at .5
  // ties and for values >=256, and also diverges from the reference render.sql / before-after.sql.
  const chan=x=>ch?`toUInt8(${still?x:`round(${x})`})`:`((${still?`trunc(${x})`:`round_even(${x},0)`}::INT & 255)::BIGINT)`;
  const r=chan('(1+a)/2*(1-least(alt,50000)/50000)*255'),g=chan('a*greatest(0,least(alt,5000))/5000*255'),b=chan('greatest(0,least(speed,700))/700*255');
  return `SELECT ${u(still?'py*1024.0+px':'frame*1354080.0+py*1456.0+px')},${u(`${r}+256*${g}+65536*${b}`)} FROM (SELECT *,pow(least(c/${still?20:30},1),0.2) AS a FROM ${still?'panels':ch?'points':'(SELECT * REPLACE (alt::DOUBLE AS alt, speed::DOUBLE AS speed) FROM points)'} )`;
 }
 const panels=await pairs(colors(true));log('Panels '+panels.length/2);
 const aircraft=await pairs(colors(false));log('Aircraft '+aircraft.length/2);
 const overlay=await pairs(await (await get('overlay.'+kind+'.sql')).text());log('Overlay '+overlay.length/2);
 const base=new Uint32Array(size).fill(0xff000000),still=new Uint32Array(1024**2).fill(0xff000000);
 function paint(buf,rows){for(let i=0;i<rows.length;i+=2){if(rows[i]>=buf.length||rows[i+1]>16777215)throw Error('pixel');buf[rows[i]]=rows[i+1]|0xff000000}}
 paint(base,ghost);paint(still,panels);
 const layers=[aircraft,overlay].map(rows=>{const lens=new Uint32Array(288);for(let i=0;i<rows.length;i+=2)lens[Math.floor(rows[i]/size)]+=2;
 const frames=Array.from(lens,n=>new Uint32Array(n));lens.fill(0);for(let i=0;i<rows.length;i+=2){let t=Math.floor(rows[i]/size);frames[t][lens[t]++]=rows[i]%size;frames[t][lens[t]++]=rows[i+1]}return frames});
 
 // ===== DuckDB-wasm: encode via duckdb_png (Rust png 0.18), NOT png.js =====
 // still: one COPY over the in-memory `panels` temp table (1024x1024).
 // day:   one COPY over a (t,x,y,r,g,b) frame CTE -> 288-frame APNG (FRAMES 288).
 // Both read the same `panels`/`points` tables the shared compute() built, and use the
 // same trunc/round_even + alt::DOUBLE math, so the pixel VALUES are identical to the ch
 // path; only the encoder differs (that's the point of the swap).
 var ov_body="WITH activity AS (SELECT frame AS bar,sum(c)/max(sum(c)) over() AS share FROM points GROUP BY frame),\ntimeline AS (SELECT t,30+1396*bar::INT//288 xa,30+1396*(bar::INT+1)//288 xb,trunc(share*48)::INT h,\n CASE WHEN bar=t THEN 255+200*256+80*65536 WHEN bar<t THEN 110*65793 ELSE 55*65793 END rgb FROM activity CROSS JOIN range(288) f(t)),\nfont AS (SELECT * FROM (VALUES ('0', '111101101101111'),\n('1', '010110010010111'),\n('2', '111001111100111'),\n('3', '111001111001111'),\n('4', '101101111001001'),\n('5', '111100111001111'),\n('6', '111100111101111'),\n('7', '111001001001001'),\n('8', '111101111101111'),\n('9', '111101111001111'),\n(':', '000010000010000'),\n('.', '000000000000010'),\n('-', '000000111000000'),\n(' ', '000000000000000'),\n('A', '010101111101101'),\n('B', '110101110101110'),\n('C', '111100100100111'),\n('D', '110101101101110'),\n('E', '111100110100111'),\n('F', '111100110100100'),\n('G', '111100101101111'),\n('I', '111010010010111'),\n('N', '110101101101101'),\n('O', '010101101101010'),\n('P', '111101111100100'),\n('R', '110101110101101'),\n('S', '111100111001111'),\n('T', '111010010010010'),\n('U', '101101101101111'),\n('V', '101101101101010'),\n('X', '101101010101101'),\n('Y', '101101010010010')) g(letter,bits)),\nframes AS (SELECT t, timestamp '2026-11-13' + t*interval '5 minutes' AS et FROM range(288) f(t)),\nlabels AS (\n SELECT t,20 x0,16 y0,4 s,'FAA OUTAGE - FRIDAY NOV 13 2026' AS txt,16777215 rgb FROM frames\n UNION ALL SELECT t,20,44,4,strftime(et,'%H:%M ET   ')||strftime(et+interval '5 hours','%H:%M UTC'),255+210*256+110*65536 FROM frames\n UNION ALL SELECT t,1340,818,2,'ADSB.EXPOSED',150*65793 FROM frames\n UNION ALL SELECT t,10+1396*hr//24,912,2,printf('%02d:00',hr),150*65793 FROM frames CROSS JOIN range(0,25,3) q(hr)),\nglyphs AS (SELECT t,x0+((i-1)*4+k%3)*s AS x,y0+k//3*s AS y,s,rgb FROM labels CROSS JOIN LATERAL range(1,length(txt)+1) a(i)\n JOIN font ON substr(txt,i,1)=letter CROSS JOIN range(15) b(k) WHERE substr(bits,k+1,1)='1')\nSELECT (t*1354080+(906-dy)*1456+x)::UINTEGER AS pos,rgb::UINTEGER AS rgb FROM timeline CROSS JOIN LATERAL range(xa,xb) u(x) CROSS JOIN LATERAL range(h+1) v(dy)\nUNION ALL SELECT (t*1354080+(y+dy)*1456+x+dx)::UINTEGER,rgb::UINTEGER FROM glyphs CROSS JOIN LATERAL range(s) u(dx) CROSS JOIN LATERAL range(s) v(dy)";
  var still_blob=null, dayBlob=null;
 if(!ch){
  await db.registerFileBuffer('duck-still.png', new Uint8Array(0));
  await q(`COPY (
   SELECT px,py,
    trunc((1+a)/2*(1-least(alt,50000)/50000)*255)::INT & 255,
    trunc(a*greatest(0,least(alt,5000))/5000*255)::INT & 255,
    trunc(greatest(0,least(speed,700))/700*255)::INT & 255
   FROM (SELECT *,pow(least(c/20,1),0.2) AS a FROM panels))
   TO 'duck-still.png' (FORMAT PNG, USE_TMP_FILE false, WIDTH 1024, HEIGHT 1024)`);
  still_blob=new Blob([await db.copyFileToBuffer('duck-still.png')],{type:'image/png'});
  log('still via duckdb_png');
  await q(`CREATE TEMP VIEW decoration AS ${ov_body}`);
  await db.registerFileBuffer('duck-day.png', new Uint8Array(0));
  await q(`COPY (
   WITH totals AS (SELECT px,py,sum(c) n FROM points GROUP BY px,py),
   shades AS (SELECT px,py,trunc(pow(ln(1+n)/ln(1+max(n) over()),1.5)*55)::INT v FROM totals),
   layers AS (
    SELECT -1 t,0 layer,px::INT x,py::INT y,v r,v g,v b FROM shades WHERE v>=4
    UNION ALL SELECT frame,1,px,py,
     round_even((1+a)/2*(1-least(alt,50000)/50000)*255,0)::INT & 255,
     round_even(a*greatest(0,least(alt,5000))/5000*255,0)::INT & 255,
     round_even(greatest(0,least(speed,700))/700*255,0)::INT & 255
     FROM (SELECT *,pow(least(c/30,1),0.2) AS a FROM (SELECT * REPLACE(alt::DOUBLE AS alt,speed::DOUBLE AS speed) FROM points))
    UNION ALL SELECT (pos//1354080)::INT,2,(pos%1456)::INT,(pos%1354080//1456)::INT,
     (rgb&255)::INT,((rgb>>8)&255)::INT,((rgb>>16)&255)::INT FROM decoration)
   SELECT t,x,y,r,g,b FROM layers ORDER BY t,layer)
   TO 'duck-day.png' (FORMAT PNG, USE_TMP_FILE false, WIDTH 1456, HEIGHT 930, FRAMES 288, FRAME_MS 80, LOOP 0)`);
  dayBlob=new Blob([await db.copyFileToBuffer('duck-day.png')],{type:'image/png'});
  log('day (288f) via duckdb_png');
 }
  return {db,still_blob,dayBlob,counts,still,frame(t){const out=base.slice();for(const layer of layers)paint(out,layer[t]);return out}};
 }finally{await stop()}
}

// iceblood: a DuckDB-2.0.1 SQL engine running as WebAssembly in a worker.
// Its wasm host reads addFile'd parquet via range requests, but WRITE paths
// (CREATE TEMP TABLE / INSERT ... AS read_parquet<url>) dead-lock, so this is
// read-only: every query is a SELECT over a UNION-ALL CTE of the addFile URLs.
// Per-point pixels are byte-identical to the duck branch (same SQL). PNG is
// encoded by png.js, exactly like the chDB branch (ice has no PNG extension).
export async function computeIce(log){
 const {connect:iceConnect}=await import('./node_modules/iceblood-wasm/src/index.js');
 const wasmUrl=new URL('node_modules/iceblood-wasm/src/iceblood.wasm',import.meta.url).href;
 const db=await iceConnect({module:wasmUrl,memory:2000,cacheMemory:500});
 try{
  const _v=await (await db.query('select version()')).values();
  log(String(_v[0][0]||_v[0]).trim());
  const urls={};
  for(let h=0;h<=24;h++){
   const name=h===24?'still.parquet':h+'.parquet';
   urls[name]=await db.addFile(name,new Uint8Array(await (await get(h===24?name:'data/'+name)).arrayBuffer()));
   if(h%6===5)log('Loaded '+(h+1)+'/24');
  }
  const Q=String.fromCharCode(39);
  // union over all 24 hour-files; the parquet carries its own 288-frame frame column
  const union=Object.keys(urls).filter(n=>n!=='still.parquet').map(n=>
   'SELECT frame, px, py, c, alt, speed FROM '+Q+urls[n]+Q+' WHERE px<1456 AND py<840'
  ).join(' UNION ALL ');
  const P='WITH points AS ('+union+') ';
  const stillURL=Q+urls['still.parquet']+Q;
  const u=x=>'('+x+')::UINTEGER';
  const pairs=v=>{const out=new Uint32Array(v.length*2);for(let i=0;i<v.length;i++){out[2*i]=Number(v[i][0]);out[2*i+1]=Number(v[i][1])}return out};
  const q=sql=>db.query(sql);
  const cv=await (await q(P+'SELECT '+u('frame')+','+u('sum(c)')+' FROM points GROUP BY frame ORDER BY frame')).values();
  const counts=[];for(const r of cv){counts.push(Number(r[0]));counts.push(Number(r[1]))}
  if(counts.length!==576||counts.some((n,i)=>i%2===0&&n!==i/2))throw Error('Incomplete day');
  log('Positions '+counts.filter((_,i)=>i%2).reduce((x,y)=>x+y,0));
  // ghost: fold the union into the totals CTE (ice rejects two stacked WITH)
  const gv=await (await q('WITH totals AS (SELECT px,py,sum(c) AS n FROM ('+union+') pts GROUP BY px,py), shades AS (SELECT px,py,trunc(pow(ln(1+n)/ln(1+max(n) over()),1.5)*55) AS v FROM totals) SELECT '+u('py*1456.0+px')+','+u('v*65793')+' FROM shades WHERE v>=4')).values();
  const ghost=pairs(gv);log('Ghost '+ghost.length/2);
  const colors=(still)=>{
   const chan=x=>'(('+(still?'trunc('+x+')':'round_even('+x+',0)')+'::INT & 255)::BIGINT)';
   const r=chan('(1+a)/2*(1-least(alt,50000)/50000)*255'),g=chan('a*greatest(0,least(alt,5000))/5000*255'),b=chan('greatest(0,least(speed,700))/700*255');
   const src=still?('panels'):'(SELECT * REPLACE(alt::DOUBLE AS alt, speed::DOUBLE AS speed) FROM points)';
   return 'SELECT '+u(still?'py*1024.0+px':'frame*1354080.0+py*1456.0+px')+' ,'+u(r+'+256*'+g+'+65536*'+b)+' FROM (SELECT *,pow(least(c/'+(still?20:30)+',1),0.2) AS a FROM '+src+')';
  };
  const panelsV=await (await q('WITH panels AS (SELECT px,py,c,alt,speed FROM '+stillURL+') '+colors(true))).values();
  const panels=pairs(panelsV);log('Panels '+panels.length/2);
  const aircraftV=await (await q(P+colors(false))).values();
  const aircraft=pairs(aircraftV);log('Aircraft '+aircraft.length/2);
  // overlay: precompute the 24-row activity aggregate (avoids OOM in the CTE chain)
  const actRows=await (await q(P+'SELECT frame AS bar, sum(c)/max(sum(c)) over() AS share FROM points GROUP BY frame ORDER BY frame')).values();
  const actVals=actRows.map(r=>'('+(typeof r[0]==='bigint'?r[0].toString():r[0])+', '+(typeof r[1]==='bigint'?r[1].toString():r[1])+')').join(',');
  const ovText=await (await get('overlay.ice.sql')).text();
  const ov=ovText.replace(/WITH activity AS \(SELECT frame AS bar,sum\(c\)\/max\(sum\(c\)\) over\(\) AS share FROM points GROUP BY frame\),/,'WITH activity AS (SELECT bar, share FROM (VALUES '+actVals+') t(bar, share)),');
  const overlay=pairs(await (await q(ov)).values());log('Overlay '+overlay.length/2);
  // final assembly (same as the shared block)
  const base=new Uint32Array(size).fill(0xff000000),still=new Uint32Array(1024**2).fill(0xff000000);
  function paint(buf,rows){for(let i=0;i<rows.length;i+=2){if(rows[i]>=buf.length||rows[i+1]>16777215)throw Error('pixel');buf[rows[i]]=rows[i+1]|0xff000000}}
  paint(base,ghost);paint(still,panels);
  const layers=[aircraft,overlay].map(rows=>{const lens=new Uint32Array(288);for(let i=0;i<rows.length;i+=2)lens[Math.floor(rows[i]/size)]+=2;
   const frames=Array.from(lens,n=>new Uint32Array(n));lens.fill(0);for(let i=0;i<rows.length;i+=2){let t=Math.floor(rows[i]/size);frames[t][lens[t]++]=rows[i]%size;frames[t][lens[t]++]=rows[i+1]}return frames});
  return {db,still_blob:null,dayBlob:null,counts,still,frame(t){const out=base.slice();for(const layer of layers)paint(out,layer[t]);return out}};
 }finally{try{db.close()}catch(_){}}
}
