import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,createPublicKey,sign,verify,randomBytes,createHash} from 'node:crypto';
import {ed25519} from '@noble/curves/ed25519';
import {sha256} from '@noble/hashes/sha256';
import {base64urlnopad} from '@scure/base';

test('backend manifest signatures verify with mobile cryptography',()=>{
 const {privateKey,publicKey}=generateKeyPairSync('ed25519');
 const raw=publicKey.export({format:'der',type:'spki'}).subarray(-32);
 const payload=Buffer.from(JSON.stringify({eventId:'test'})).toString('base64url');
 const message=Buffer.from(JSON.stringify(['tick3t:vouch:offline-manifest',1,'test',payload]));
 const signature=sign(null,message,privateKey);
 assert.ok(ed25519.verify(base64urlnopad.decode(signature.toString('base64url')),message,raw,{zip215:false}));
 assert.equal(ed25519.verify(signature,Buffer.from('tampered'),raw,{zip215:false}),false);
});
test('mobile challenge and scan signatures verify on backend',()=>{
 const seed=randomBytes(32);
 const raw=ed25519.getPublicKey(seed);
 const key=createPublicKey({key:Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),raw]),format:'der',type:'spki'});
 for(const fields of [['tick3t:vouch:manifest-request',1,'event','staff','device','challenge','nonce'],['tick3t:vouch:offline-scan',1,'manifest','scan','a'.repeat(64),123456]]){
  const message=Buffer.from(JSON.stringify(fields));
  const signature=ed25519.sign(message,seed);
  assert.ok(verify(null,message,key,signature));
  assert.equal(verify(null,Buffer.from('tampered'),key,signature),false);
 }
 const credential=Buffer.from('test-credential');
 assert.equal(Buffer.from(sha256(credential)).toString('hex'),createHash('sha256').update(credential).digest('hex'));
 seed.fill(0);
});

test('canonical device fingerprint matches Node SPKI export',()=>{
 const seed=randomBytes(32);
 try{
  const der=Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),ed25519.getPublicKey(seed)]);
  const pem='-----BEGIN PUBLIC KEY-----\n'+der.toString('base64')+'\n-----END PUBLIC KEY-----\n';
  const canonical=createPublicKey(pem).export({type:'spki',format:'der'});
  assert.deepEqual(canonical,der);
  assert.equal(Buffer.from(sha256(der)).toString('hex'),createHash('sha256').update(canonical).digest('hex'));
 }finally{seed.fill(0);}
});
