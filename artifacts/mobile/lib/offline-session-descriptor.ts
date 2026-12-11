import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { z } from 'zod';
import { createOfflineCrypto } from './offline-crypto';

const identifier=z.string().min(1).max(128);
const descriptorSchema=z.object({scope:z.object({eventId:identifier,staffId:identifier,deviceId:identifier}).strict(),manifestId:z.string().uuid()}).strict();
type Descriptor=z.infer<typeof descriptorSchema>;
type Assignment={userId:string;eventId:string;staffId:string};

async function storageKey(assignment:Assignment){
 if(Platform.OS==='web'||!await SecureStore.isAvailableAsync())throw new Error('Native secure storage required');
 for(const value of [assignment.userId,assignment.eventId,assignment.staffId])identifier.parse(value);
 return 'vouch.offline.descriptor.'+await createOfflineCrypto(new Map()).sha256Hex(JSON.stringify([assignment.userId,assignment.eventId,assignment.staffId]));
}
function scoped(assignment:Assignment,input:unknown){
 const descriptor=descriptorSchema.parse(input);
 if(descriptor.scope.eventId!==assignment.eventId||descriptor.scope.staffId!==assignment.staffId)throw new Error('Offline descriptor scope mismatch');
 return descriptor;
}
// Descriptors are lookup hints only; callers must independently authorize the
// assignment and verify the signed manifest before permitting admission.
export async function saveOfflineDescriptor(assignment:Assignment,descriptor:Descriptor){
 await SecureStore.setItemAsync(await storageKey(assignment),JSON.stringify(scoped(assignment,descriptor)),{keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY});
}
export async function readOfflineDescriptor(assignment:Assignment):Promise<Descriptor|null>{
 const raw=await SecureStore.getItemAsync(await storageKey(assignment));
 return raw?scoped(assignment,JSON.parse(raw)):null;
}
export async function clearOfflineDescriptor(assignment:Assignment){
 await SecureStore.deleteItemAsync(await storageKey(assignment));
}
