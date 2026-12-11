import { ed25519 } from '@noble/curves/ed25519';
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils';
import { base64, base64urlnopad } from '@scure/base';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { OfflineCrypto } from './offline-contract';

export function createOfflineCrypto(trustedKeys: ReadonlyMap<string, Uint8Array>): OfflineCrypto {
  return {
    async verifyTrustedManifest(keyId,message,signature) {
      const key=trustedKeys.get(keyId);
      if(!key || key.length!==32)return false;
      try{return ed25519.verify(base64urlnopad.decode(signature),utf8ToBytes(message),key,{zip215:false});}catch{return false;}
    },
    decodeBase64UrlUtf8(payload){return new TextDecoder('utf-8',{fatal:true}).decode(base64urlnopad.decode(payload));},
    async sha256Hex(payload){return bytesToHex(sha256(utf8ToBytes(payload)));}
  };
}
export async function readExistingDeviceKey(scopeHash:string):Promise<Uint8Array>{
 if(Platform.OS==='web'||!await SecureStore.isAvailableAsync())throw new Error('Native secure storage required');
 if(!/^[a-f0-9]{64}$/.test(scopeHash))throw new Error('Invalid device key scope');
 const stored=await SecureStore.getItemAsync('vouch.offline.key.'+scopeHash);
 if(!stored)throw new Error('Registered device key unavailable');
 const key=base64urlnopad.decode(stored);
 if(key.length!==32){key.fill(0);throw new Error('Invalid stored key');}
 return key;
}
const pending=new Map<string,Promise<Uint8Array>>();
export async function loadDeviceKey(scopeHash:string):Promise<Uint8Array>{
  if(Platform.OS==='web'||!await SecureStore.isAvailableAsync())throw new Error('Native secure storage required');
  if(!/^[a-f0-9]{64}$/.test(scopeHash))throw new Error('Invalid device key scope');
  const existing=pending.get(scopeHash);if(existing)return (await existing).slice();
  const operation=(async()=>{
    const name='vouch.offline.key.'+scopeHash;
    const stored=await SecureStore.getItemAsync(name);
    if(stored){const key=base64urlnopad.decode(stored);if(key.length!==32)throw new Error('Invalid stored key');return key;}
    const key=await Crypto.getRandomBytesAsync(32);
    await SecureStore.setItemAsync(name,base64urlnopad.encode(key),{keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY});
    return key;
  })();
  pending.set(scopeHash,operation);
  try{return (await operation).slice();}finally{pending.delete(scopeHash);}
}
function devicePublicKeyDer(seed:Uint8Array):Uint8Array{
  const prefix=Uint8Array.from([48,42,48,5,6,3,43,101,112,3,33,0]);
  const der=new Uint8Array(44);der.set(prefix);der.set(ed25519.getPublicKey(seed),12);
  return der;
}
export function deviceKeyFingerprint(seed:Uint8Array):string{return bytesToHex(sha256(devicePublicKeyDer(seed)));}
export function devicePublicKeyPem(seed:Uint8Array):string{
  const der=devicePublicKeyDer(seed);
  return '-----BEGIN PUBLIC KEY-----\n'+base64.encode(der)+'\n-----END PUBLIC KEY-----\n';
}
export function signDeviceMessage(seed:Uint8Array,message:string):string{
  return base64urlnopad.encode(ed25519.sign(utf8ToBytes(message),seed));
}
