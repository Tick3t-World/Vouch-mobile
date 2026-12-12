import { base64urlnopad } from '@scure/base';
import { z } from 'zod';

const registrySchema=z.record(z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),z.string().regex(/^[A-Za-z0-9_-]{43}$/));

// Public keys are provisioned through a reviewed application build, never
// accepted from a manifest response. Empty registry keeps admission disabled.
const BUILD_PINNED_KEYS:Readonly<Record<string,string>>=Object.freeze({});
export function parseTrustedKeys(input:unknown):ReadonlyMap<string,Uint8Array>{
 const registry=registrySchema.parse(input);
 const keys=new Map<string,Uint8Array>();
 for(const [id,encoded] of Object.entries(registry)){
  const key=base64urlnopad.decode(encoded);
  if(key.length!==32||base64urlnopad.encode(key)!==encoded)throw new Error('Invalid pinned Ed25519 key');
  keys.set(id,key);
 }
 return keys;
}
export function getTrustedOfflineKeys(){return parseTrustedKeys(BUILD_PINNED_KEYS);}
