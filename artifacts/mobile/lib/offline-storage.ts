import * as SQLite from 'expo-sqlite';
import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';
import { gcm } from '@noble/ciphers/aes';
import { utf8ToBytes } from '@noble/hashes/utils';
import { base64urlnopad } from '@scure/base';
import type { Envelope } from './offline-contract';

export type PendingScan={manifestId:string;clientScanId:string;credentialHash:string;capturedAt:number;signature:string};
const opening=new Map<string,Promise<OfflineStorage>>();
export function openOfflineStorage(scopeHash:string):Promise<OfflineStorage>{
 if(!/^[a-f0-9]{64}$/.test(scopeHash))return Promise.reject(new Error('Invalid storage scope'));
 const existing=opening.get(scopeHash);if(existing)return existing;
 const promise=initialize(scopeHash);
 opening.set(scopeHash,promise);
 promise.catch(()=>opening.delete(scopeHash));
 return promise;
}
async function initialize(scopeHash:string){
 if(Platform.OS==='web'||!await SecureStore.isAvailableAsync())throw new Error('Native secure storage required');
 const name='vouch.offline.storage.'+scopeHash;
 const stored=await SecureStore.getItemAsync(name);
 const key=stored?base64urlnopad.decode(stored):await Crypto.getRandomBytesAsync(32);
 if(key.length!==32)throw new Error('Invalid encryption key');
 if(!stored)await SecureStore.setItemAsync(name,base64urlnopad.encode(key),{keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY});
 const db=await SQLite.openDatabaseAsync('vouch-'+scopeHash+'.db');
 await db.execAsync('PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS manifests (id TEXT PRIMARY KEY, sealed TEXT NOT NULL); CREATE TABLE IF NOT EXISTS scans (id TEXT PRIMARY KEY, manifestId TEXT NOT NULL REFERENCES manifests(id), duplicateTag TEXT NOT NULL UNIQUE, sealed TEXT NOT NULL, receipt TEXT);');
 return new OfflineStorage(db,key);
}
export class OfflineStorage{
 constructor(private db:SQLite.SQLiteDatabase,private key:Uint8Array){}
 private async seal(value:unknown,aad:string){
  const nonce=await Crypto.getRandomBytesAsync(12);
  return base64urlnopad.encode(nonce)+'.'+base64urlnopad.encode(gcm(this.key,nonce,utf8ToBytes(aad)).encrypt(utf8ToBytes(JSON.stringify(value))));
 }
 private unseal<T>(sealed:string,aad:string):T{
  const [nonce,data]=sealed.split('.');
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(gcm(this.key,base64urlnopad.decode(nonce),utf8ToBytes(aad)).decrypt(base64urlnopad.decode(data))));
 }
 async saveManifest(id:string,envelope:Envelope){
  const sealed=await this.seal(envelope,'manifest:'+id);
  await this.db.runAsync('INSERT INTO manifests(id,sealed) VALUES (?,?) ON CONFLICT(id) DO NOTHING',id,sealed);
 }
 async getManifest(id:string){
  const row=await this.db.getFirstAsync<{sealed:string}>('SELECT sealed FROM manifests WHERE id=?',id);
  return row?this.unseal<Envelope>(row.sealed,'manifest:'+id):null;
 }
 async enqueue(scan:PendingScan,isAuthorized:()=>boolean){
  const sealed=await this.seal(scan,'scan:'+scan.clientScanId);
  // Keyed tag prevents exposing raw credential hashes in the SQLite index.
  const {hmac}=await import('@noble/hashes/hmac');
  const {sha256}=await import('@noble/hashes/sha256');
  const tag=base64urlnopad.encode(hmac(sha256,this.key,utf8ToBytes('duplicate:'+scan.credentialHash)));
  if(!isAuthorized())throw new Error('Session changed');
  const result=await this.db.runAsync('INSERT INTO scans(id,manifestId,duplicateTag,sealed) VALUES (?,?,?,?) ON CONFLICT(duplicateTag) DO NOTHING',scan.clientScanId,scan.manifestId,tag,sealed);
  return result.changes===1;
 }
 async pendingCount(){
  const row=await this.db.getFirstAsync<{count:number}>('SELECT COUNT(*) AS count FROM scans WHERE receipt IS NULL');
  return row?.count ?? 0;
 }
 async pending(limit=100,after=0){
  const rows=await this.db.getAllAsync<{id:string;sealed:string;position:number}>('SELECT id,sealed,rowid AS position FROM scans WHERE receipt IS NULL AND rowid>? ORDER BY rowid LIMIT ?',after,Math.min(100,Math.max(1,limit)));
  return rows.map(row=>({...this.unseal<PendingScan>(row.sealed,'scan:'+row.id),position:row.position}));
 }
 async recordReceipt(id:string,receipt:{receiptId:string;outcome:'confirmed'|'conflict'|'review';reason?:string}){
  const sealed=await this.seal(receipt,'receipt:'+id);
  await this.db.runAsync('UPDATE scans SET receipt=? WHERE id=? AND receipt IS NULL',sealed,id);
 }
}
