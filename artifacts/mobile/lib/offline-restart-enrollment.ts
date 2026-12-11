import { z } from 'zod';
import { challengeMessage, envelopeSchema, type Scope, type Manifest } from './offline-contract';
import { createOfflineCrypto, readExistingDeviceKey, deviceKeyFingerprint, signDeviceMessage } from './offline-crypto';
import { verifyRestartGrant } from './offline-restart-grant';
import { sampleNativeRestartTime } from './offline-native-time';
import { anchorRestartTime, restartTime } from './offline-restart-time';
import { saveRestartAnchor } from './offline-restart-anchor';
import { saveRestartGrant } from './offline-restart-storage';
type Assignment={userId:string;eventId:string;staffId:string};
type Request=(path:string,body:object)=>Promise<unknown>;
const challengeSchema=z.object({id:z.string().min(1).max(128),deviceId:z.string().min(1).max(128),nonce:z.string().min(1).max(128),expiresAt:z.string().datetime()});
// Internal integration only; do not enable disconnected admission without trusted time.
export async function obtainRestartGrant(a:Assignment,scope:Scope,manifest:Manifest,request:Request,keys:ReadonlyMap<string,Uint8Array>,isAuthorized:()=>boolean){
 if(!isAuthorized()||!keys.size||a.eventId!==scope.eventId||a.staffId!==scope.staffId||manifest.eventId!==scope.eventId||manifest.staffId!==scope.staffId||manifest.deviceId!==scope.deviceId)throw new Error('Invalid restart assignment');
 const crypto=createOfflineCrypto(keys);
 const scopeHash=await crypto.sha256Hex(JSON.stringify(['vouch-device',a.userId,a.eventId,a.staffId]));
 const seed=await readExistingDeviceKey(scopeHash);
 try{
  if(!isAuthorized())throw new Error('Session changed');
  const challenge=challengeSchema.parse(await request('/vouch/offline/challenges',{eventId:scope.eventId,deviceId:scope.deviceId}));
  if(!isAuthorized()||challenge.deviceId!==scope.deviceId||Date.parse(challenge.expiresAt)<=Date.now())throw new Error('Invalid restart challenge');
  const signature=signDeviceMessage(seed,challengeMessage(scope,challenge.id,challenge.nonce));
  const before=sampleNativeRestartTime();
  const envelope=envelopeSchema.parse(await request('/vouch/offline/restart-grants',{eventId:scope.eventId,deviceId:scope.deviceId,manifestId:manifest.manifestId,challengeId:challenge.id,signature}));
  const after=sampleNativeRestartTime();
  const grant=await verifyRestartGrant(envelope,{...scope,userId:a.userId,manifestId:manifest.manifestId,keyFingerprint:deviceKeyFingerprint(seed)},crypto,Date.now());
  if(grant.expiresAt>manifest.expiresAt||grant.issuedAt<manifest.issuedAt||!isAuthorized())throw new Error('Invalid restart grant lifetime or session');
  const anchor=anchorRestartTime(before,after,grant.issuedAt);
  if(restartTime(anchor,sampleNativeRestartTime())>=grant.expiresAt||!isAuthorized())throw new Error('Restart authorization expired');
  await saveRestartAnchor(a,envelope,anchor);
  if(!isAuthorized())throw new Error('Session changed');
  await saveRestartGrant(a,envelope);
  if(!isAuthorized())throw new Error('Session changed');
  return grant;
 }finally{seed.fill(0);}
}
