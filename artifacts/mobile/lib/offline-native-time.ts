import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import type { NativeTimeSample } from './offline-restart-time';
type Clock={sample:()=>NativeTimeSample};
export function sampleNativeRestartTime():NativeTimeSample{
 if(Platform.OS!=='android')throw new Error('Trusted restart time unavailable on this platform');
 const clock=requireOptionalNativeModule<Clock>('VouchBootClock');
 if(!clock)throw new Error('Native restart clock unavailable');
 const s=clock.sample();
 if(!s||typeof s.bootId!=='string'||!s.bootId.startsWith('android:')||!Number.isSafeInteger(s.elapsedMs)||s.elapsedMs<0)throw new Error('Invalid native restart clock');
 return s;
}
