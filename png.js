const bytes=(...args)=>new Uint8Array(args);
function word(n){return bytes(n>>>24,n>>>16,n>>>8,n)}
const table=Uint32Array.from({length:256},(_,v)=>{for(let i=0;i<8;i++)v=v&1?0xedb88320^(v>>>1):v>>>1;return v});
function chunk(name,...data){let crc=-1;const tag=new TextEncoder().encode(name);
 for(const part of [tag,...data])for(let i=0;i<part.length;i++)crc=table[(crc^part[i])&255]^(crc>>>8);
 return new Blob([word(data.reduce((s,x)=>s+x.length,0)),tag,...data,word(~crc)])}
export async function png(result,animated,progress){
 const [w,h,n]=animated?[1456,930,288]:[1024,1024,1];
 const parts=[bytes(137,80,78,71,13,10,26,10),chunk('IHDR',word(w),word(h),bytes(8,6,0,0,0))];
 if(animated)parts.push(chunk('acTL',word(n),word(0)));
 let seq=0,prev;
 for(let t=0;t<n;t++){
  const pixels=animated?result.frame(t):result.still;
  if(animated)parts.push(chunk('fcTL',word(seq++),word(w),word(h),word(0),word(0),bytes(0,2,0,25,0,t?1:0)));
  const delta=pixels.slice();if(t)for(let j=0;j<delta.length;j++)if(delta[j]===prev[j])delta[j]=0;
  prev=pixels;const rgba=new Uint8Array(delta.buffer),scan=new Uint8Array((w*4+1)*h);
  for(let i=0;i<h;i++)scan.set(rgba.subarray(i*w*4,(i+1)*w*4),i*(w*4+1)+1);
  const stream=new Blob([scan]).stream().pipeThrough(new CompressionStream('deflate'));
  const data=new Uint8Array(await new Response(stream).arrayBuffer());
  parts.push(t?chunk('fdAT',word(seq++),data):chunk('IDAT',data));if(progress)progress(t+1);
 }
 return new Blob([...parts,chunk('IEND')],{type:'image/png'})
}
