import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,verify,randomUUID} from 'node:crypto';
import {verifyRestartGrant} from '../lib/offline-restart-grant.ts';
test('restart signature, scope and expiry interoperability',async()=>{
 const {privateKey,publicKey}=generateKeyPairSync('ed25519');
 const now=Date.now(),scope={userId:'u',eventId:'e',staffId:'s',deviceId:'d',manifestId:randomUUID(),keyFingerprint:'a'.repeat(64)};
 const grant={version:1,...scope,issuedAt:now,expiresAt:now+1800000};
 const payload=Buffer.from(JSON.stringify(grant)).toString('base64url');
 const envelope=domain=>({version:1,keyId:'test',payload,signature:sign(null,Buffer.from(JSON.stringify([domain,1,'test',payload])),privateKey).toString('base64url')});
 const crypto={verifyTrustedManifest:async(id,msg,sig)=>id==='test'&&verify(null,Buffer.from(msg),publicKey,Buffer.from(sig,'base64url')),decodeBase64UrlUtf8:s=>Buffer.from(s,'base64url').toString('utf8')};
 const valid=envelope('tick3t:vouch:restart-grant');
 assert.deepEqual(await verifyRestartGrant(valid,scope,crypto,now),grant);
 for(const field of Object.keys(scope))await assert.rejects(()=>verifyRestartGrant(valid,{...scope,[field]:'wrong'},crypto,now));
 await assert.rejects(()=>verifyRestartGrant(valid,scope,crypto,grant.expiresAt));
 await assert.rejects(()=>verifyRestartGrant(envelope('tick3t:vouch:offline-manifest'),scope,crypto,now));
});
