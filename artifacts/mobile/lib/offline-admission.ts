import * as Crypto from 'expo-crypto';
import { verifyManifest, scanMessage, type Scope } from './offline-contract';
import { createOfflineCrypto, readExistingDeviceKey, signDeviceMessage } from './offline-crypto';
import { openOfflineStorage } from './offline-storage';

// Internal engine only: callers must establish authorized offline mode and
// trusted scope before invocation. Not wired to admission UI.
export async function recordProvisionalAdmission(input:{
 scope:Scope;scopeHash:string;manifestId:string;payload:string;
 trustedKeys:ReadonlyMap<string,Uint8Array>;now:()=>number;isAuthorized:()=>boolean;
}){
 if(!input.isAuthorized())throw new Error('Session changed');
 if(!input.payload || input.payload.length>4096)throw new Error('Invalid credential');
 const storage=await openOfflineStorage(input.scopeHash);
 const envelope=await storage.getManifest(input.manifestId);
 if(!envelope)throw new Error('Offline manifest unavailable');
 const crypto=createOfflineCrypto(input.trustedKeys);
 const manifest=await verifyManifest(envelope,input.scope,crypto,input.now());
 if(manifest.manifestId!==input.manifestId)throw new Error('Manifest identifier mismatch');
 const credentialHash=await crypto.sha256Hex(input.payload);
 if(!manifest.credentialHashes.includes(credentialHash))return {outcome:'not_eligible' as const};
 const seed=await readExistingDeviceKey(input.scopeHash);
 try{
  const capturedAt=input.now();
  if(capturedAt<manifest.issuedAt||capturedAt>=manifest.expiresAt)throw new Error('Manifest expired');
  const scan={manifestId:manifest.manifestId,clientScanId:Crypto.randomUUID(),credentialHash,capturedAt};
  const signature=signDeviceMessage(seed,scanMessage(scan));
  if(!input.isAuthorized())throw new Error('Session changed');
  const inserted=await storage.enqueue({...scan,signature},input.isAuthorized);
  return inserted?{outcome:'provisional' as const,clientScanId:scan.clientScanId}:{outcome:'local_duplicate' as const};
 }finally{seed.fill(0);}
}
