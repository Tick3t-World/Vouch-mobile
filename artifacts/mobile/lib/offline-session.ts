import { obtainRestartGrant } from './offline-restart-enrollment';
import { createOfflineClock } from './offline-clock';
import { verifyHistoricalManifest, type Scope } from './offline-contract';
import { createOfflineCrypto } from './offline-crypto';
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
 restore?:{scope:Scope;manifestId:string};
}){
 const {assignment,request,trustedKeys,isAuthorized}=options;
 if(!options.enabled||!isAuthorized())throw new Error('Offline mode not authorized');
 const now=createOfflineClock();
 let stopped=false;
 const authorized=()=>!stopped&&isAuthorized();
 const guardedRequest:Request=async(path,body)=>{
  if(!authorized())throw new Error('Session changed');
  const result=await request(path,body);
  if(!authorized())throw new Error('Session changed');
  return result;
 };
 const enrolled=options.restore ? await (async()=>{
  const {scope,manifestId}=options.restore!;
  // A cached descriptor is not a fresh authorization grant. Re-enroll online
  // before restoring admission; pending scans have a separate recovery path.
  if(scope.eventId!==assignment.eventId||scope.staffId!==assignment.staffId)throw new Error('Restored assignment mismatch');
  const crypto=createOfflineCrypto(trustedKeys);
  const scopeHash=await crypto.sha256Hex(JSON.stringify(['vouch-device',assignment.userId,assignment.eventId,assignment.staffId]));
  const storage=await openOfflineStorage(scopeHash);
  const envelope=await storage.getManifest(manifestId);
  if(!envelope)throw new Error('Saved manifest unavailable');
  // Validate the cached signature and scope at its signed issuance time.
  // Expired cached manifests are never used for new admissions.
  const manifest=await verifyHistoricalManifest(envelope,scope,crypto);
  if(manifest.manifestId!==manifestId)throw new Error('Saved manifest mismatch');
  const fresh=await enrollOfflineDevice(assignment,guardedRequest,trustedKeys);
  if(fresh.scope.deviceId!==scope.deviceId)throw new Error('Cached device assignment changed');
  if(fresh.scopeHash!==scopeHash)throw new Error('Cached account scope mismatch');
  return fresh;
 })() : await enrollOfflineDevice(assignment,guardedRequest,trustedKeys);
 const storage=await openOfflineStorage(enrolled.scopeHash);
 if(!authorized())throw new Error('Session changed');
 await storage.saveManifest(enrolled.manifest.manifestId,enrolled.envelope);
 if(!authorized())throw new Error('Session changed');
 const admissionAuthorized=()=>{
  if(!authorized())return false;
  try{return now()<enrolled.manifest.expiresAt;}catch{return false;}
 };
 let admitting=false;
 const scheduler=startOfflineSyncScheduler(enrolled.scopeHash,guardedRequest,authorized,options.onStatus);
 return {
  eventId:assignment.eventId,
  restoreDescriptor:{scope:enrolled.scope,manifestId:enrolled.manifest.manifestId},
  expiresAt:enrolled.manifest.expiresAt,
  pendingCount:()=>{if(!authorized())throw new Error('Session changed');return storage.pendingCount();},
  async prepareRestartGrant(){
   if(!admissionAuthorized())throw new Error('Active offline manifest required');
   return obtainRestartGrant(assignment,enrolled.scope,enrolled.manifest,guardedRequest,trustedKeys,admissionAuthorized);
  },
  retryNow:()=>{if(authorized())scheduler.retryNow();},
  async admit(payload:string){
   if(admitting||!admissionAuthorized())throw new Error('Admission unavailable');
   admitting=true;
   try{
   const result=await recordProvisionalAdmission({scope:enrolled.scope,scopeHash:enrolled.scopeHash,manifestId:enrolled.manifest.manifestId,payload,trustedKeys,now,isAuthorized:admissionAuthorized});
   if(!admissionAuthorized())throw new Error('Authorization ended; admission record may require review');
   return result;
   }finally{admitting=false;}
  },
  stop(){stopped=true;scheduler.stop();}
 };
}
