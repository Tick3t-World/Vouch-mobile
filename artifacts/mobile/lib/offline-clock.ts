// In-process guard only. A disconnected cold restart requires a separate
// trusted authorization policy; this is not a tamper-proof hardware clock.
export function createOfflineClock(wall=()=>Date.now(),monotonic=()=>performance.now()){
 const startWall=wall(),startMono=monotonic();
 let lastWall=startWall,lastMono=startMono,invalid=false;
 return ()=>{
  const w=wall(),m=monotonic();
  if(!Number.isSafeInteger(w)||!Number.isFinite(m)||m<lastMono||w<lastWall||Math.abs((w-startWall)-(m-startMono))>5000)invalid=true;
  if(invalid)throw new Error('Device clock changed; reconnect to prepare offline validation');
  lastWall=w;lastMono=m;
  return Math.max(w,Math.floor(startWall+m-startMono));
 };
}
