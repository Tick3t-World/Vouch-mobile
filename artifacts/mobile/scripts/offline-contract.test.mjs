import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {verifyManifest,verifyHistoricalManifest,manifestSchema} from '../lib/offline-contract.ts';
const scope={eventId:'event',staffId:'staff',deviceId:'device'};
const now=Date.now();
const manifest={...scope,version:1,manifestId:randomUUID(),issuedAt:now-1000,expiresAt:now+1000,credentialHashes:['a'.repeat(64)]};
const envelope=m=>({version:1,keyId:'test',payload:Buffer.from(JSON.stringify(m)).toString('base64url'),signature:'a'.repeat(86)});
const crypto={verifyTrustedManifest:async()=>true,decodeBase64UrlUtf8:s=>Buffer.from(s,'base64url').toString('utf8'),sha256Hex:async s=>createHash('sha256').update(s).digest('hex')};
test('manifest schema rejects duplicates, unknown fields and invalid lifetime',()=>{
 assert.equal(manifestSchema.safeParse(manifest).success,true);
 for(const changed of [{credentialHashes:['a'.repeat(64),'a'.repeat(64)]},{extra:true},{expiresAt:now+15000000},{credentialHashes:['bad']}])assert.equal(manifestSchema.safeParse({...manifest,...changed}).success,false);
});
test('manifest verification rejects wrong scope, expiration and untrusted signature',async()=>{
 assert.deepEqual(await verifyManifest(envelope(manifest),scope,crypto,now),manifest);
 await assert.rejects(()=>verifyManifest(envelope(manifest),{...scope,deviceId:'other'},crypto,now));
 await assert.rejects(()=>verifyManifest(envelope(manifest),scope,crypto,manifest.expiresAt));
 await assert.rejects(()=>verifyManifest(envelope(manifest),scope,{...crypto,verifyTrustedManifest:async()=>false},now));
});

test('historical verification never grants current admission',async()=>{
 const expired={...manifest,issuedAt:now-2000,expiresAt:now-1000};
 assert.deepEqual(await verifyHistoricalManifest(envelope(expired),scope,crypto),expired);
 await assert.rejects(()=>verifyManifest(envelope(expired),scope,crypto,now));
 await assert.rejects(()=>verifyHistoricalManifest(envelope(expired),{...scope,staffId:'other'},crypto));
});
test('untrusted historical payload is never decoded',async()=>{
 let decoded=false;
 const untrusted={...crypto,verifyTrustedManifest:async()=>false,decodeBase64UrlUtf8:()=>{decoded=true;throw new Error('Unexpected decoding');}};
 await assert.rejects(()=>verifyHistoricalManifest(envelope(manifest),scope,untrusted),/Untrusted manifest/);
 assert.equal(decoded,false);
});
