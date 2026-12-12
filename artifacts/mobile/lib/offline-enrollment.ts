import { z } from 'zod';
import { challengeMessage, envelopeSchema, verifyManifest } from './offline-contract';
import { createOfflineCrypto, loadDeviceKey, devicePublicKeyPem, deviceKeyFingerprint, signDeviceMessage } from './offline-crypto';

type Request = (path:string,body:object)=>Promise<unknown>;
const registrationSchema=z.object({id:z.string().min(1),keyFingerprint:z.string().regex(/^[a-f0-9]{64}$/)});
const challengeSchema=z.object({id:z.string().min(1),deviceId:z.string().min(1),nonce:z.string().min(1),expiresAt:z.string().datetime()});

// Caller must supply authenticated server identity and independently pinned keys.
// No scanner calls this service until offline admission is explicitly enabled.
export async function enrollOfflineDevice(input:{eventId:string;staffId:string;userId:string},request:Request,trustedKeys:ReadonlyMap<string,Uint8Array>){
 if(!input.eventId||!input.staffId||!input.userId||trustedKeys.size===0)throw new Error('Trusted event assignment and signing keys required');
 const crypto=createOfflineCrypto(trustedKeys);
 const scopeHash=await crypto.sha256Hex(JSON.stringify(['vouch-device',input.userId,input.eventId,input.staffId]));
 const seed=await loadDeviceKey(scopeHash);
 try{
  const device=registrationSchema.parse(await request('/vouch/offline/devices',{eventId:input.eventId,publicKeyPem:devicePublicKeyPem(seed)}));
  if(device.keyFingerprint!==deviceKeyFingerprint(seed))throw new Error('Registered device key mismatch');
  const scope={eventId:input.eventId,staffId:input.staffId,deviceId:device.id};
  const challenge=challengeSchema.parse(await request('/vouch/offline/challenges',{eventId:scope.eventId,deviceId:scope.deviceId}));
  if(challenge.deviceId!==device.id||Date.parse(challenge.expiresAt)<=Date.now())throw new Error('Invalid device challenge');
  const signature=signDeviceMessage(seed,challengeMessage(scope,challenge.id,challenge.nonce));
  const envelope=envelopeSchema.parse(await request('/vouch/offline/manifests',{eventId:scope.eventId,deviceId:scope.deviceId,challengeId:challenge.id,signature}));
  const manifest=await verifyManifest(envelope,scope,crypto,Date.now());
  return {scope,scopeHash,envelope,manifest};
 }finally{seed.fill(0);}
}
