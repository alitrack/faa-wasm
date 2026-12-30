import fs from 'node:fs';import {PNG} from 'pngjs';import {execFileSync} from 'node:child_process';import assert from 'node:assert/strict';
const load=f=>PNG.sync.read(fs.readFileSync(f)).data;
const ref=load('reference.png');
for(const kind of ['ch','duck']){
 const a=load(kind+'-still.png');let dif=0;assert.equal(a.length,ref.length);
 for(let i=0;i<a.length;i+=4)if(a.readUInt32LE(i)!==ref.readUInt32LE(i)){if(dif<3)console.log(i/4,a.slice(i,i+4),ref.slice(i,i+4));dif++}
 console.log(kind,'still pixel differences',dif);if(dif)process.exitCode=1;
}
const counts=JSON.parse(fs.readFileSync('ch.json'));assert.deepEqual(counts,JSON.parse(fs.readFileSync('duck.json')));
const expected=execFileSync('duckdb',['-csv','-noheader','-c',`select frame,sum(c) from 'data/*.parquet' where px<1456 and py<840 group by frame order by frame`]).toString().trim().split(/[,\s]+/).map(Number);assert.equal(counts.length,576);assert.deepEqual(counts,expected);
function frames(f){const result=execFileSync('ffmpeg',['-v','error','-xerror','-i',f,'-pix_fmt','rgba','-f','framehash','-']).toString().split('\n');assert(result.some(x=>x.includes('1456x930')));const rows=result.filter(x=>x&&!x.startsWith('#'));assert.equal(rows.length,288);return rows}
const a=frames('ch-day.png'),b=frames('duck-day.png');console.log('matching decoded frames',a.filter((x,i)=>x===b[i]).length);if(a.some((x,i)=>x!==b[i]))process.exitCode=1;
