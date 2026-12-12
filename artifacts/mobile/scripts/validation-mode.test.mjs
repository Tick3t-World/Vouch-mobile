import {test} from 'node:test';
import assert from 'node:assert/strict';
import {selectValidationMode} from '../lib/validation-mode.ts';
test('online preferred and offline requires preparation',async()=>{
 assert.equal(await selectValidationMode({restricted:false,prepared:true,probe:async()=>true}),'online');
 assert.equal(await selectValidationMode({restricted:false,prepared:true,probe:async()=>false}),'offline');
 await assert.rejects(()=>selectValidationMode({restricted:false,prepared:false,probe:async()=>false}));
 await assert.rejects(()=>selectValidationMode({restricted:false,prepared:true,probe:async()=>{throw Error('403');}}),/403/);
});
test('restricted mode never probes online',async()=>{
 assert.equal(await selectValidationMode({restricted:true,prepared:true,probe:async()=>{throw Error('unexpected network');}}),'offline');
 await assert.rejects(()=>selectValidationMode({restricted:true,prepared:false,probe:async()=>true}));
});
