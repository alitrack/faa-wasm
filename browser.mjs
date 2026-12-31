import {chromium} from 'playwright';
import chrome from '@sparticuz/chromium';
import http from 'node:http';import fs from 'node:fs';import path from 'node:path';
const server=http.createServer((req,res)=>{
 let pathname=req.url;
 if(pathname.startsWith('//'))pathname='/'+pathname.slice(2); // normalize protocol-relative (Node new URL rejects //); browsers/servers resolve to same-origin
 if(!pathname.startsWith('/'))pathname='/'+pathname;
 const file=path.resolve('.'+pathname);
 if(!file.startsWith(process.cwd()+'/')||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return}
 res.setHeader('Content-Type',({'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.wasm':'application/wasm'})[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res)
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const browser=await chromium.launch({executablePath:await chrome.executablePath(),args:['--disable-gpu','--no-sandbox']});
console.log(browser.version());
try{
const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e));page.on('console',m=>{if(m.type()==='error') errors.push(m.text())});page.on('console',m=>console.log(m.text().slice(0,700)));page.on('pageerror',e=>console.error(e));page.on('requestfailed',r=>console.log(r.url()));
await page.goto(`http://127.0.0.1:${server.address().port}/index.html`);
const kind=process.argv[2];if(!['ch','duck','ice'].includes(kind))throw Error('choose ch, duck or ice');
await page.selectOption('#engine',kind);await page.click('#run');
await page.waitForFunction(()=>!document.querySelector('#run').disabled,null,{timeout:180000});
console.log(await page.innerText('#msg'));if(!await page.isEnabled('#play'))throw Error('compute failed');
await page.screenshot({path:kind+'-screen.png',fullPage:true});await page.click('#play');await page.waitForFunction(()=>document.querySelector('#slider').value!=='168');await page.click('#play');
await page.fill('#slider','240');console.log(await page.innerText('output'));if(!(await page.innerText('output')).includes('20:00'))throw Error('clock');
fs.writeFileSync(kind+'.json',JSON.stringify(await page.evaluate(()=>Array.from(window.frameCounts))));
for(const id of ['still','day']){
 const download=page.waitForEvent('download',{timeout:180000});await page.click('#'+id);
 const file=await download;if(file.suggestedFilename()!==kind+'-'+id+'.png')throw Error('name');await file.saveAs(file.suggestedFilename());
}
if(errors.length)throw Error(errors.join(' / '));console.log('PASS',kind);
}finally{await browser.close();server.close()}