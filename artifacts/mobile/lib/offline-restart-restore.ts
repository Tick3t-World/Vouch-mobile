import { readRestartGrant } from './offline-restart-storage';
import { readRestartAnchor } from './offline-restart-anchor';
import { readOfflineDescriptor } from './offline-session-descriptor';
import { sampleNativeRestartTime } from './offline-native-time';
import { restartTime } from './offline-restart-time';
import { verifyRestartGrant } from './offline-restart-grant';
import { verifyManifest } from './offline-contract';
import { createOfflineCrypto, readExistingDeviceKey, deviceKeyFingerprint } from './offline-crypto';
import { openOfflineStorage } from './offline-storage';
type Assignment={userId:string;eventId:string;staffId:string};
// Internal only. Caller must independently establish local user identity.
// Never use this result to create bearer tokens or authorize online operations.
export async function restoreRestartAuthorization(a:Assignment,keys:ReadonlyMap<string,Uint8Array>,isLocallyAuthorized:()=>boolean){
 if(!isLocallyAuthorized()||!keys.size)throw new Error('Local authorization required');
 const descriptor=await readOfflineDescriptor(a);
 const envelope=await readRestartGrant(a);
 if(!descriptor||!envelope)throw new Error('Restart authorization unavailable');
 const anchor=await readRestartAnchor(a,envelope);
 const now=()=>restartTime(anchor,sampleNativeRestartTime());
 const crypto=createOfflineCrypto(keys);
 const scopeHash=await crypto.sha256Hex(JSON.stringify(['vouch-device',a.userId,a.eventId,a.staffId]));
 const seed=await readExistingDeviceKey(scopeHash);
 try{
  const grant=await verifyRestartGrant(envelope,{...descriptor.scope,userId:a.userId,manifestId:descriptor.manifestId,keyFingerprint:deviceKeyFingerprint(seed)},crypto,now());
  const storage=await openOfflineStorage(scopeHash);
  const manifestEnvelope=await storage.getManifest(descriptor.manifestId);
  if(!manifestEnvelope)throw new Error('Saved manifest unavailable');
  const manifest=await verifyManifest(manifestEnvelope,descriptor.scope,crypto,now());
  if(manifest.manifestId!==grant.manifestId||grant.expiresAt>manifest.expiresAt||grant.issuedAt<manifest.issuedAt)throw new Error('Restart manifest mismatch');
  const authorized=()=>{try{return isLocallyAuthorized()&&now()<grant.expiresAt;}catch{return false;}};
  if(!authorized())throw new Error('Restart authorization ended');
  return {scope:descriptor.scope,scopeHash,manifest,expiresAt:grant.expiresAt,now,authorized};
 }finally{seed.fill(0);}
}
