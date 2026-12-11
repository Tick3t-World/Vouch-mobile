import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { envelopeSchema, type Envelope } from './offline-contract';
import { createOfflineCrypto } from './offline-crypto';
type Assignment={userId:string;eventId:string;staffId:string};
async function key(a:Assignment){
 if(Platform.OS==='web'||!await SecureStore.isAvailableAsync())throw new Error('Native secure storage required');
 if([a.userId,a.eventId,a.staffId].some(x=>typeof x!=='string'||!x.length||x.length>128))throw new Error('Invalid assignment');
 return 'vouch.restart.v2.'+await createOfflineCrypto(new Map()).sha256Hex(JSON.stringify([a.userId,a.eventId,a.staffId]));
}
const identityOptions:SecureStore.SecureStoreOptions={
 requireAuthentication:true,
 authenticationPrompt:'Verify your identity to access Vouch offline authorization',
 keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY
};
const schema=envelopeSchema.extend({payload:envelopeSchema.shape.payload.max(4096)});
// Storage is not authorization. Verify signature, scope, local identity and
// trusted time on every use. Never store bearer tokens here.
export async function saveRestartGrant(a:Assignment,input:Envelope){
 await SecureStore.setItemAsync(await key(a),JSON.stringify(schema.parse(input)),identityOptions);
}
export async function readRestartGrant(a:Assignment){
 const raw=await SecureStore.getItemAsync(await key(a),identityOptions);
 return raw===null?null:schema.parse(JSON.parse(raw));
}
export async function clearRestartGrant(a:Assignment){
 await SecureStore.deleteItemAsync(await key(a),identityOptions);
}
