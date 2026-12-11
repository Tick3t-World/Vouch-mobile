import React,{useEffect,useRef,useState} from 'react';
import {AppState,Pressable,Text,TextInput,View} from 'react-native';
import {CameraView,useCameraPermissions} from 'expo-camera';
import {openRestrictedOfflineSession} from '../lib/offline-restricted-session';
import {readStartupAssignment} from '../lib/offline-startup-assignment';
import {getTrustedOfflineKeys} from '../lib/offline-trust';
type Session=Awaited<ReturnType<typeof openRestrictedOfflineSession>>;
export function RestrictedOfflineScanner({onExit}:{onExit:()=>void}){
 const session=useRef<Session|null>(null),active=useRef(false),busy=useRef(false),mounted=useRef(true);
 const [ready,setReady]=useState(false),[message,setMessage]=useState('Unlock your prepared offline authorization.'),[code,setCode]=useState(''),[scanning,setScanning]=useState(false);
 const [permission,requestPermission]=useCameraPermissions();
 const stop=()=>{active.current=false;session.current?.stop();session.current=null;setReady(false);setScanning(false);};
 useEffect(()=>{mounted.current=true;const sub=AppState.addEventListener('change',s=>{if(s==='background'){stop();setMessage('Session locked. Unlock again to continue.');}});return()=>{mounted.current=false;active.current=false;session.current?.stop();sub.remove();};},[]);
 async function unlock(){
  if(busy.current)return;busy.current=true;active.current=true;
  try{const a=await readStartupAssignment();if(!a)throw new Error('No prepared authorization');
   const next=await openRestrictedOfflineSession(a,getTrustedOfflineKeys(),()=>mounted.current&&active.current);
   if(!mounted.current||!active.current){next.stop();return;}
   session.current=next;setReady(true);setMessage('Provisional admission only. Central confirmation is pending.');
  }catch{if(mounted.current){stop();setMessage('Unable to unlock. Reconnect and sign in to prepare authorization.');}}finally{busy.current=false;}
 }
 async function admit(value:string){
  if(busy.current||!session.current||!active.current)return;
  busy.current=true;setScanning(false);
  try{const result=await session.current.admit(value);if(mounted.current&&active.current)setMessage(result.outcome==='provisional'?'Provisional admission recorded. Central confirmation pending.':'Do not admit: duplicate or ineligible credential.');}
  catch{if(mounted.current){stop();setMessage('Admission unconfirmed. Consult supervisor and reconnect.');}}finally{busy.current=false;}
 }
 return <View style={{flex:1,padding:24,gap:16,backgroundColor:'#fff'}}>
  <Text style={{fontSize:22,fontWeight:'bold'}}>Restricted offline scanner</Text>
  <Text accessibilityLiveRegion="polite">{message}</Text>
  {!ready?<Pressable onPress={unlock}><Text>Unlock offline authorization</Text></Pressable>:<>
   {scanning&&permission?.granted&&<CameraView style={{height:240}} barcodeScannerSettings={{barcodeTypes:['qr']}} onBarcodeScanned={({data})=>void admit(data)}/>}
   <Pressable onPress={async()=>{const p=permission?.granted?permission:await requestPermission();if(p.granted&&active.current)setScanning(true);}}><Text>Scan ticket</Text></Pressable>
   <TextInput value={code} onChangeText={setCode} placeholder="Ticket credential" autoCapitalize="none" style={{borderWidth:1,padding:12}}/>
   <Pressable onPress={()=>{void admit(code.trim());setCode('');}}><Text>Validate credential</Text></Pressable>
  </>}
  <Pressable onPress={()=>{stop();onExit();}}><Text>Exit and sign in online</Text></Pressable>
 </View>;
}
