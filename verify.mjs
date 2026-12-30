import fs from 'node:fs';import {PNG} from 'pngjs';import {execFileSync} from 'node:child_process';import assert from 'node:assert/strict';
const load=f=>PNG.sync.read(fs.readFileSync(f)).data;
// bare-name exec doesn't always see ~/.local/bin; pin the real binaries
import os from 'node:os';import path from 'node:path';
const home=os.homedir();
const DUCKDB=fs.existsSync(path.join(home,'.local','bin','duckdb'))?path.join(home,'.local','bin','duckdb'):'duckdb';
const FFMPEG=fs.existsSync('/usr/bin/ffmpeg')?'/usr/bin/ffmpeg':'ffmpeg';

// ---- APNG structure read-back (pngjs drops ancillary chunks, so parse them ourselves) ----
function apng(path){
 const d=fs.readFileSync(path);
 assert.equal(d.subarray(0,8).toString('hex'),'89504e470d0a1a0a',path+': not a PNG');
 let i=8,acTL=null,ihdr=null,n_fcTL=0,n_fdat=0,n_idat=0,bad=[];
 while(i+12<=d.length){
  const ln=d.readUInt32BE(i),t=d.subarray(i+4,i+8).toString('latin1'),body=d.subarray(i+8,i+8+ln);i+=12+ln;
  if(t==='IHDR')ihdr=body;
  else if(t==='acTL')acTL=body.readUInt32BE(0);
  else if(t==='fcTL'){
   n_fcTL++;
   // 26-byte fcTL per W3C PNG 3rd ed. (2025) Table 27: seq,w,h,x,y,delay_n,delay_d,disp,blend
   if(body.length!==26)bad.push('fcTL len '+body.length);
   else{
    // W3C PNG 3rd ed. (2025) Table 27: seq(4) w(4) h(4) x(4) y(4) delay_num(2) delay_den(2) disp(1) blend(1)
    const w=body.readUInt32BE(4),h=body.readUInt32BE(8),dn=body.readUInt16BE(20),dd=body.readUInt16BE(22),blend=body.readUInt8(25);
    if(w===0||h===0)bad.push('fcTL w/h=0');
    if(dd===0)bad.push('fcTL delay_den=0');
    if(dn===0)bad.push('fcTL delay_num=0');
    if(blend>1)bad.push('fcTL blend='+blend);
   }
  }
  else if(t==='fdAT')n_fdat++;
  else if(t==='IDAT')n_idat++;
  else if(t==='IEND')break;
 }
 assert.ok(ihdr,'missing IHDR');assert.ok(acTL!==null,'missing acTL (not animated)');
 assert.equal(n_fcTL,acTL,'fcTL count '+n_fcTL+' != acTL ' + acTL);
 assert.equal(n_fdat,Math.max(acTL-1,0),'fdAT count '+n_fdat+' != '+(acTL-1));
 assert.ok(n_idat>=1,'no IDAT (first frame data)');
 assert.ok(bad.length===0,'bad fcTL: '+bad.join('; '));
 return {w:ihdr.readUInt32BE(0),h:ihdr.readUInt32BE(4),ct:ihdr.readUInt8(9),frames:acTL};
}
for(const k of ['ch','duck']){
 const s=apng(k+'-day.png');
 console.log(k+'-day.png structure OK: '+s.w+'x'+s.h+' ct='+s.ct+' frames='+s.frames+' (fcTL/fdAT/IDAT counts consistent, fcTL fields legal)');
}
// ---- stills vs the direct ClickHouse render (reference.png) ----
const ref=load('reference.png');
for(const kind of ['ch','duck']){
 const a=load(kind+'-still.png');let dif=0;assert.equal(a.length,ref.length);
 for(let i=0;i<a.length;i+=4)if(a.readUInt32LE(i)!==ref.readUInt32LE(i)){if(dif<3)console.log(i/4,a.slice(i,i+4),ref.slice(i,i+4));dif++}
 console.log(kind,'still pixel differences vs reference.png:',dif);if(dif)process.exitCode=1;
}
// ---- 288 per-frame counts: browser JSON vs independent native DuckDB query ----
const counts=JSON.parse(fs.readFileSync('ch.json'));assert.deepEqual(counts,JSON.parse(fs.readFileSync('duck.json')));
const expected=execFileSync(DUCKDB,['-csv','-noheader','-c',`select frame,sum(c) from 'data/*.parquet' where px<1456 and py<840 group by frame order by frame`]).toString().trim().split(/[,\s]+/).map(Number);assert.equal(counts.length,576);assert.deepEqual(counts,expected);
console.log('288 frame counts match native DuckDB (576 values)');
// ---- decoded RGBA frame hashes between the two engines (the real pixel parity) ----
function frames(f){const result=execFileSync(FFMPEG,['-v','error','-xerror','-i',f,'-pix_fmt','rgba','-f','framehash','-']).toString().split('\n');assert(result.some(x=>x.includes('1456x930')));const rows=result.filter(x=>x&&!x.startsWith('#'));assert.equal(rows.length,288);return rows}
const a=frames('ch-day.png'),b=frames('duck-day.png');const same=a.filter((x,i)=>x===b[i]).length;console.log('matching decoded frames:',same,'/ 288');if(same!==288)process.exitCode=1;
console.log('verify.mjs: '+(process.exitCode?'FAIL':'PASS'));
