import { z } from 'zod';
import { openOfflineStorage } from './offline-storage';
type Request=(path:string,body:object)=>Promise<unknown>;
const responseSchema=z.object({results:z.array(z.object({clientScanId:z.string().uuid(),receiptId:z.string().min(1).optional(),outcome:z.enum(['confirmed','conflict','review','unconfirmed']),reason:z.string().nullish()})).max(100)});
const active=new Map<string,Promise<{processed:number;remainingUnconfirmed:number}>>();
export function syncOfflineScans(scopeHash:string,request:Request){
 const existing=active.get(scopeHash);if(existing)return existing;
 const operation=run(scopeHash,request).finally(()=>active.delete(scopeHash));
 active.set(scopeHash,operation);return operation;
}
async function run(scopeHash:string,request:Request){
 const storage=await openOfflineStorage(scopeHash);
 let processed=0;
 let cursor=0;
 for(let batch=0;batch<10;batch++){
 const pending=await storage.pending(100,cursor);
 if(!pending.length)break;
 cursor=pending[pending.length-1].position;
 for(const manifestId of new Set(pending.map(s=>s.manifestId))){
  const scans=pending.filter(s=>s.manifestId===manifestId).map(({position,...scan})=>scan);
  const envelope=await storage.getManifest(manifestId);
  if(!envelope)continue;
  try{
   const response=responseSchema.parse(await request('/vouch/offline/reconcile',{envelope,scans}));
   const expected=new Set(scans.map(s=>s.clientScanId));
   const seen=new Set<string>();
   for(const result of response.results){
    if(!expected.has(result.clientScanId)||seen.has(result.clientScanId))throw new Error('Unexpected reconciliation response');
    seen.add(result.clientScanId);
   }
   for(const result of response.results){
    if(result.outcome==='unconfirmed'||!result.receiptId)continue;
    await storage.recordReceipt(result.clientScanId,{receiptId:result.receiptId,outcome:result.outcome,reason:result.reason??undefined});
    processed++;
   }
  }catch{/* Retain pending records for authenticated retry. */}
 }
 }
 return {processed,remainingUnconfirmed:await storage.pendingCount()};
}
