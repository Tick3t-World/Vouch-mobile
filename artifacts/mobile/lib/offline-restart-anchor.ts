import * as SecureStore from 'expo-secure-store';
import { z } from 'zod';
import { createOfflineCrypto } from './offline-crypto';
import type { Envelope } from './offline-contract';
import type { RestartTimeAnchor } from './offline-restart-time';
type Assignment={userId:string;eventId:string;staffId:string};
const schema=z.object({bootId:z.string().min(1).max(128),elapsedMs:z.number().int().nonnegative(),serverUpperBoundMs:z.number().int().nonnegative(),grantHash:z.string().regex(/^[a-f0-9]{64}$/)}).strict();
const crypto=createOfflineCrypto(new Map());
async function key(a:Assignment){return 'vouch.restart.anchor.v1.'+await crypto.sha256Hex(JSON.stringify([a.userId,a.eventId,a.staffId]));}
function digest(e:Envelope){return crypto.sha256Hex(JSON.stringify([e.version,e.keyId,e.payload,e.signature]));}
export async function saveRestartAnchor(a:Assignment,e:Envelope,anchor:RestartTimeAnchor){
 const record=schema.parse({...anchor,grantHash:await digest(e)});
 await SecureStore.setItemAsync(await key(a),JSON.stringify(record),{keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY});
}
export async function readRestartAnchor(a:Assignment,e:Envelope):Promise<RestartTimeAnchor>{
 const raw=await SecureStore.getItemAsync(await key(a));
 if(!raw)throw new Error('Restart time anchor unavailable');
 const record=schema.parse(JSON.parse(raw));
 if(record.grantHash!==await digest(e))throw new Error('Restart grant and time anchor mismatch');
 return {bootId:record.bootId,elapsedMs:record.elapsedMs,serverUpperBoundMs:record.serverUpperBoundMs};
}
export async function clearRestartAnchor(a:Assignment){await SecureStore.deleteItemAsync(await key(a));}
