import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import type { NativeTimeSample } from './offline-restart-time';
type Clock={sample:()=>NativeTimeSample};
// iOS sampling is available for diagnostics only until physical-device validation.
export function sampleNativeClockForDiagnostics():NativeTimeSample{
 if(Platform.OS!=='android'&&Platform.OS!=='ios')throw new Error('Trusted restart time unavailable on this platform');
 const clock=requireOptionalNativeModule<Clock>('VouchBootClock');
 if(!clock)throw new Error('Native restart clock unavailable');
 const s=clock.sample();
 if(!s||typeof s.bootId!=='string'||!s.bootId.startsWith(Platform.OS+':')||!Number.isSafeInteger(s.elapsedMs)||s.elapsedMs<0)throw new Error('Invalid native restart clock');
 return s;
}

export function sampleNativeRestartTime():NativeTimeSample{
 if(Platform.OS!=='android')throw new Error('Restart authorization unavailable on this platform');
 return sampleNativeClockForDiagnostics();
}
