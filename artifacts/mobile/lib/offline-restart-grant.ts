import { z } from 'zod';
import type { OfflineCrypto } from './offline-contract';
const envelopeSchema=z.object({version:z.literal(1),keyId:z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),payload:z.string().max(4096),signature:z.string().regex(/^[A-Za-z0-9_-]{86}$/)}).strict();
const id=z.string().min(1).max(128);
const schema=z.object({version:z.literal(1),userId:id,eventId:id,staffId:id,deviceId:id,manifestId:z.string().uuid(),keyFingerprint:z.string().regex(/^[a-f0-9]{64}$/),issuedAt:z.number().int().nonnegative(),expiresAt:z.number().int().positive()}).strict().refine(g=>g.expiresAt>g.issuedAt&&g.expiresAt-g.issuedAt<=1800000);
export type RestartGrant=z.infer<typeof schema>;
type Scope=Pick<RestartGrant,'userId'|'eventId'|'staffId'|'deviceId'|'manifestId'|'keyFingerprint'>;
// Internal verifier only: caller must establish trustworthy time and local identity.
export async function verifyRestartGrant(input:unknown,scope:Scope,crypto:OfflineCrypto,now:number){
 const e=envelopeSchema.parse(input);
 if(!await crypto.verifyTrustedManifest(e.keyId,JSON.stringify(['tick3t:vouch:restart-grant',1,e.keyId,e.payload]),e.signature))throw new Error('Untrusted restart grant');
 const g=schema.parse(JSON.parse(crypto.decodeBase64UrlUtf8(e.payload)));
 for(const field of ['userId','eventId','staffId','deviceId','manifestId','keyFingerprint'] as const)if(g[field]!==scope[field])throw new Error('Restart grant scope mismatch');
 if(!Number.isSafeInteger(now)||now<g.issuedAt||now>=g.expiresAt)throw new Error('Restart grant expired or not yet valid');
 return g;
}
