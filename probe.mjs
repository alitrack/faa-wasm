import {chromium} from 'playwright';
import chrome from '@sparticuz/chromium';
import http from 'node:http';import fs from 'node:fs';import path from 'node:path';
const server=http.createServer((req,res)=>{
 const file=path.resolve('.'+new URL(req.url,'http://localhost').pathname);
 if(!file.startsWith(process.cwd()+'/')||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return}
 res.setHeader('Content-Type',({'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.wasm':'application/wasm'})[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res)
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const browser=await chromium.launch({executablePath:await chrome.executablePath(),args:['--disable-gpu','--no-sandbox']});
console.log(browser.version());
try{
const page=await browser.newPage();page.on('console',m=>console.log(m.text().slice(0,700)));page.on('pageerror',e=>console.error(e));page.on('requestfailed',r=>console.log(r.url()));
await page.goto(`http://127.0.0.1:${server.address().port}/index.html`);
await page.evaluate(async()=>{const {AsyncChdb}=await import('./node_modules/chdb-wasm/dist/index.js');const db=await AsyncChdb.create({moduleUrl:location.origin+'/node_modules/chdb-wasm/dist/st/chdb.mjs'});console.log((await db.query('SELECT version()')).text());try{console.log((await db.query('SELECT 1 x,2 y,3 r,4 g,5 b','PNG')).data.slice(0,10).join(','))}catch(e){console.log(String(e))}
const d=await import('./duck.js'),base=location.origin+'/node_modules/@duckdb/duckdb-wasm/dist/duckdb-';const dd=new d.AsyncDuckDB(new d.VoidLogger(),new Worker(base+'browser-eh.worker.js'));await dd.instantiate(base+'eh.wasm');const c=await dd.connect();console.log(String(await c.query(`select version(),loaded from duckdb_extensions() where extension_name='parquet'`)))
await db.putFile('/p.parquet',new Uint8Array(await (await fetch('data/0.parquet')).arrayBuffer()));console.log((await db.query("select count(),sum(c),round(2.5) from file('/p.parquet',Parquet)")).text());await c.query(`SET custom_extension_repository='${location.origin}'; LOAD parquet`);console.log(String(await c.query(`select loaded from duckdb_extensions() where extension_name='parquet'`)))})
}finally{await browser.close();server.close()}