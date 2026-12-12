import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { z } from 'zod';
const id=z.string().min(1).max(128);
const schema=z.object({userId:id,eventId:id,staffId:id}).strict();
export type StartupAssignment=z.infer<typeof schema>;
const key='vouch.restart.assignment.v1';
const options:SecureStore.SecureStoreOptions={keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY};
async function available(){return Platform.OS==='android'&&await SecureStore.isAvailableAsync();}
// Discovery hint only. Never use this record as authentication or as a grant.
export async function saveStartupAssignment(a:StartupAssignment){
 if(!await available())throw new Error('Offline restart unavailable');
 await SecureStore.setItemAsync(key,JSON.stringify(schema.parse(a)),options);
}
export async function readStartupAssignment(){
 if(!await available())return null;
 const raw=await SecureStore.getItemAsync(key,options);
 return raw?schema.parse(JSON.parse(raw)):null;
}
export async function clearStartupAssignment(){
 if(await available())await SecureStore.deleteItemAsync(key,options);
}
