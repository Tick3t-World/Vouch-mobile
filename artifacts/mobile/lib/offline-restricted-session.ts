import { restoreRestartAuthorization } from './offline-restart-restore';
import { recordProvisionalAdmission } from './offline-admission';
import { openOfflineStorage } from './offline-storage';
type Assignment={userId:string;eventId:string;staffId:string};
// Only a caller with independently established local account context may open
// this controller. The authenticated SecureStore read is performed on restore.
export async function openRestrictedOfflineSession(a:Assignment,keys:ReadonlyMap<string,Uint8Array>,isLocallyAuthorized:()=>boolean){
 let stopped=false;
 const active=()=>!stopped&&isLocallyAuthorized();
 const restored=await restoreRestartAuthorization(a,keys,active);
 const storage=await openOfflineStorage(restored.scopeHash);
 if(!restored.authorized())throw new Error('Offline authorization ended');
 let busy=false;
 return {
  eventId:a.eventId,
  expiresAt:restored.expiresAt,
  async pendingCount(){if(!restored.authorized())throw new Error('Offline authorization ended');return storage.pendingCount();},
  async admit(payload:string){
   if(busy||!restored.authorized())throw new Error('Offline admission unavailable');
   busy=true;
   try{
    const result=await recordProvisionalAdmission({scope:restored.scope,scopeHash:restored.scopeHash,manifestId:restored.manifest.manifestId,payload,trustedKeys:keys,now:restored.now,isAuthorized:restored.authorized});
    if(!restored.authorized())throw new Error('Authorization ended; admission record may require review');
    return result;
   }finally{busy=false;}
  },
  stop(){stopped=true;}
 };
}
