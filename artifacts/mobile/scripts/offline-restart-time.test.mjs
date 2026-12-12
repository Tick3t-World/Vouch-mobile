import {test} from 'node:test';
import assert from 'node:assert/strict';
import {anchorRestartTime,restartTime} from '../lib/offline-restart-time.ts';
test('same boot elapsed time advances conservative server bound',()=>{
 const anchor=anchorRestartTime({bootId:'a',elapsedMs:100},{bootId:'a',elapsedMs:300},10000);
 assert.equal(restartTime(anchor,{bootId:'a',elapsedMs:800}),10700);
 for(const sample of [{bootId:'b',elapsedMs:800},{bootId:'a',elapsedMs:299},{bootId:'a',elapsedMs:NaN}])assert.throws(()=>restartTime(anchor,sample));
});
test('reject slow response and reboot during enrollment',()=>{
 assert.throws(()=>anchorRestartTime({bootId:'a',elapsedMs:0},{bootId:'a',elapsedMs:30001},10000));
 assert.throws(()=>anchorRestartTime({bootId:'a',elapsedMs:0},{bootId:'b',elapsedMs:100},10000));
});
