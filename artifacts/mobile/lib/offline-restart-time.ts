export type NativeTimeSample={bootId:string;elapsedMs:number};
export type RestartTimeAnchor={bootId:string;elapsedMs:number;serverUpperBoundMs:number};
function valid(s:NativeTimeSample){return typeof s.bootId==='string'&&s.bootId.length>0&&Number.isSafeInteger(s.elapsedMs)&&s.elapsedMs>=0;}
// Samples must come from a native boot-scoped monotonic source, not JS wall time.
// The server timestamp plus full measured request duration is a conservative bound.
export function anchorRestartTime(before:NativeTimeSample,after:NativeTimeSample,serverIssuedAt:number):RestartTimeAnchor{
 if(!valid(before)||!valid(after)||before.bootId!==after.bootId||after.elapsedMs<before.elapsedMs||!Number.isSafeInteger(serverIssuedAt)||serverIssuedAt<0)throw new Error('Untrusted restart time');
 const duration=after.elapsedMs-before.elapsedMs;
 if(duration>30000||!Number.isSafeInteger(serverIssuedAt+duration))throw new Error('Restart authorization response too slow');
 return {bootId:after.bootId,elapsedMs:after.elapsedMs,serverUpperBoundMs:serverIssuedAt+duration};
}
export function restartTime(anchor:RestartTimeAnchor,current:NativeTimeSample){
 if(!valid(current)||!valid({bootId:anchor.bootId,elapsedMs:anchor.elapsedMs})||current.bootId!==anchor.bootId||current.elapsedMs<anchor.elapsedMs||!Number.isSafeInteger(anchor.serverUpperBoundMs)||anchor.serverUpperBoundMs<0)throw new Error('Reconnect to verify restart time');
 const now=anchor.serverUpperBoundMs+current.elapsedMs-anchor.elapsedMs;
 if(!Number.isSafeInteger(now))throw new Error('Invalid restart time');
 return now;
}
