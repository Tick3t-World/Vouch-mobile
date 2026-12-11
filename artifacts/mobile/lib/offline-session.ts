import { enrollOfflineDevice } from './offline-enrollment';
import { openOfflineStorage } from './offline-storage';
import { recordProvisionalAdmission } from './offline-admission';
import { startOfflineSyncScheduler } from './offline-sync-scheduler';

type Request=(path:string,body:object)=>Promise<unknown>;
type Assignment={userId:string;eventId:string;staffId:string};
type Status={processed:number;remainingUnconfirmed:number;retryInMs:number};

// Explicit opt-in, authenticated assignment and independently pinned keys are
// required. This controller is not yet mounted in the production application.
export async function prepareOfflineSession(options:{
 assignment:Assignment;request:Request;trustedKeys:ReadonlyMap<string,Uint8Array>;
 enabled:boolean;isAuthorized:()=>boolean;onStatus:(status:Status)=>void;
}){
 const {assignment,request,trustedKeys,isAuthorized}=options;
 if(!options.enabled||!isAuthorized())throw new Error('Offline mode not authorized');
 let stopped=false;
 const authorized=()=>!stopped&&isAuthorized();
 const guardedRequest:Request=async(path,body)=>{
  if(!authorized())throw new Error('Session changed');
  const result=await request(path,body);
  if(!authorized())throw new Error('Session changed');
  return result;
 };
 const enrolled=await enrollOfflineDevice(assignment,guardedRequest,trustedKeys);
 const storage=await openOfflineStorage(enrolled.scopeHash);
 if(!authorized())throw new Error('Session changed');
 await storage.saveManifest(enrolled.manifest.manifestId,enrolled.envelope);
 if(!authorized())throw new Error('Session changed');
 const scheduler=startOfflineSyncScheduler(enrolled.scopeHash,guardedRequest,authorized,options.onStatus);
 return {
  eventId:assignment.eventId,
  expiresAt:enrolled.manifest.expiresAt,
  pendingCount:()=>{if(!authorized())throw new Error('Session changed');return storage.pendingCount();},
  retryNow:()=>{if(authorized())scheduler.retryNow();},
  async admit(payload:string){
   if(!authorized())throw new Error('Session changed');
   const result=await recordProvisionalAdmission({scope:enrolled.scope,scopeHash:enrolled.scopeHash,manifestId:enrolled.manifest.manifestId,payload,trustedKeys});
   if(!authorized())throw new Error('Session changed; admission record may require review');
   return result;
  },
  stop(){stopped=true;scheduler.stop();}
 };
}
