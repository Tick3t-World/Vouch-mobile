import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createOfflineClock} from '../lib/offline-clock.ts';
test('normal elapsed time and small drift',()=>{
 let w=100000,m=100;
 const now=createOfflineClock(()=>w,()=>m);
 w+=1000;m+=1000;assert.equal(now(),101000);
 w+=900;m+=1000;assert.equal(now(),102000);
});
test('rollback and excessive drift invalidate session permanently',()=>{
 for(const [dw,dm] of [[-1,1],[10000,1],[100,-1]]){
  let w=100000,m=100;
  const now=createOfflineClock(()=>w,()=>m);
  w+=dw;m+=dm;assert.throws(now);
  w=101000;m=1100;assert.throws(now);
 }
});

test('invalid initial clock cannot recover silently',()=>{
 let w=NaN,m=100;
 const now=createOfflineClock(()=>w,()=>m);
 w=100000;assert.throws(now);
});
