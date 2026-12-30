const size=1456*930;
async function get(path){const r=await fetch(path);if(!r.ok)throw Error(path);return r}
export async function compute(kind,log){
 const ch=kind==='ch';let db,q,put,stop;
 if(ch){
  const {AsyncChdb}=await import('./node_modules/chdb-wasm/dist/index.js');
  db=await AsyncChdb.create({moduleUrl:location.origin+'/node_modules/chdb-wasm/dist/st/chdb.mjs'});
  const conn=await db.connect();q=async sql=>(await conn.query(sql,'RowBinary')).data;
  log((await db.query('select version()')).text());put=(name,bytes)=>db.putFile('/'+name,bytes);stop=()=>db.terminate();
 }else{
  const d=await import('./duck.js'),base=location.origin+'/node_modules/@duckdb/duckdb-wasm/dist/duckdb-';
  db=new d.AsyncDuckDB(new d.VoidLogger(),new Worker(base+'browser-eh.worker.js'));await db.instantiate(base+'eh.wasm');const c=await db.connect();
  q=sql=>c.query(sql);log(String(await q('select version()')));await q(`SET custom_extension_repository='${location.origin}'; LOAD parquet`);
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
 return {counts,still,frame(t){const out=base.slice();for(const layer of layers)paint(out,layer[t]);return out}};
 }finally{await stop()}
}
