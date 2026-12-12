import { z } from 'zod';

export const envelopeSchema=z.object({version:z.literal(1),keyId:z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),payload:z.string().max(10000000),signature:z.string().regex(/^[A-Za-z0-9_-]{86}$/)}).strict();
const identifier=z.string().min(1).max(128);
export const manifestSchema=z.object({
 version:z.literal(1),manifestId:z.string().uuid(),eventId:identifier,staffId:identifier,deviceId:identifier,
 issuedAt:z.number().int().nonnegative(),expiresAt:z.number().int().positive(),
 credentialHashes:z.array(z.string().regex(/^[a-f0-9]{64}$/)).max(100000)
}).strict().refine(m=>m.expiresAt>m.issuedAt && m.expiresAt-m.issuedAt<=14400000 && new Set(m.credentialHashes).size===m.credentialHashes.length);
export type Envelope=z.infer<typeof envelopeSchema>;
export type Manifest=z.infer<typeof manifestSchema>;
export type Scope={eventId:string;staffId:string;deviceId:string};
export interface OfflineCrypto {
 verifyTrustedManifest(keyId:string,message:string,signature:string):Promise<boolean>;
 decodeBase64UrlUtf8(payload:string):string;
 sha256Hex(payload:string):Promise<string>;
}
export async function verifyHistoricalManifest(input:unknown,scope:Scope,crypto:OfflineCrypto):Promise<Manifest>{
 const envelope=envelopeSchema.parse(input);
 if(!await crypto.verifyTrustedManifest(envelope.keyId,JSON.stringify(['tick3t:vouch:offline-manifest',1,envelope.keyId,envelope.payload]),envelope.signature))throw new Error('Untrusted manifest');
 const m=manifestSchema.parse(JSON.parse(crypto.decodeBase64UrlUtf8(envelope.payload)));
 if(m.eventId!==scope.eventId||m.staffId!==scope.staffId||m.deviceId!==scope.deviceId)throw new Error('Manifest scope mismatch');
 return m;
}
export async function verifyManifest(input:unknown,scope:Scope,crypto:OfflineCrypto,now:number):Promise<Manifest>{
 const m=await verifyHistoricalManifest(input,scope,crypto);
 if(!Number.isSafeInteger(now)||now<m.issuedAt||now>=m.expiresAt)throw new Error('Manifest expired or not yet valid');
 return m;
}
export function challengeMessage(scope:Scope,challengeId:string,nonce:string){
 return JSON.stringify(['tick3t:vouch:manifest-request',1,scope.eventId,scope.staffId,scope.deviceId,challengeId,nonce]);
}
export function scanMessage(scan:{manifestId:string;clientScanId:string;credentialHash:string;capturedAt:number}){
 return JSON.stringify(['tick3t:vouch:offline-scan',1,scan.manifestId,scan.clientScanId,scan.credentialHash,scan.capturedAt]);
}
// No admission decision is exposed until trusted key provisioning, native
// cryptography and transactional encrypted scan storage are implemented.
