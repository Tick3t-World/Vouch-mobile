import React,{useEffect,useRef,useState} from 'react';
import {AppState,Pressable,Text,View} from 'react-native';
import {SharedScanner} from '../app/validator/index';
import {openRestrictedOfflineSession} from '../lib/offline-restricted-session';
import {readStartupAssignment,type StartupAssignment} from '../lib/offline-startup-assignment';
import {getTrustedOfflineKeys} from '../lib/offline-trust';
type Session=Awaited<ReturnType<typeof openRestrictedOfflineSession>>;
export function RestrictedOfflineScanner({onExit}:{onExit:()=>void}){
 const session=useRef<Session|null>(null),active=useRef(false),busy=useRef(false),mounted=useRef(true);
 const [assignment,setAssignment]=useState<StartupAssignment|null>(null),[pending,setPending]=useState(0),[message,setMessage]=useState('Unlock your prepared offline authorization.');
 const stop=()=>{active.current=false;session.current?.stop();session.current=null;setAssignment(null);};
 useEffect(()=>{mounted.current=true;const sub=AppState.addEventListener('change',s=>{if(s==='background'){stop();setMessage('Session locked. Unlock again to continue.');}});return()=>{mounted.current=false;active.current=false;session.current?.stop();sub.remove();};},[]);
 async function unlock(){
  if(busy.current)return;busy.current=true;active.current=true;
  try{const a=await readStartupAssignment();if(!a)throw new Error('No prepared authorization');
   const next=await openRestrictedOfflineSession(a,getTrustedOfflineKeys(),()=>mounted.current&&active.current);
   const count=await next.pendingCount();
   if(!mounted.current||!active.current){next.stop();return;}
   session.current=next;setPending(count);setAssignment(a);
  }catch{if(mounted.current){stop();setMessage('Unable to unlock. Reconnect and sign in to prepare authorization.');}}finally{busy.current=false;}
 }
 const unavailable=async()=>{throw new Error('Reconnect to use this operation');};
 if(assignment&&session.current){
  const current=session.current;
  return <SharedScanner restricted onExit={onExit} auth={{
   user:{id:assignment.userId,staffId:assignment.staffId,role:'validator',name:'Validator',email:''},
   events:[{id:assignment.eventId,name:'Assigned event',date:'',venue:'',ticketsSold:0,ticketsValidated:0,status:'active'}],
   offlineStatus:{eventId:assignment.eventId,expiresAt:current.expiresAt,pending},
   admitOffline:async(payload,eventId)=>{if(eventId!==current.eventId||session.current!==current)throw new Error('Session changed');const result=await current.admit(payload);const count=await current.pendingCount();if(session.current!==current)throw new Error('Session changed');setPending(count);return result;},
   probeValidationConnection:async()=>false,validate:unavailable,prepareOffline:unavailable,prepareRestartAuthorization:unavailable,recoverPendingScans:unavailable,
   addScan:()=>{},retryOfflineSync:()=>{},stopOffline:stop
  }}/>;
 }
 return <View style={{flex:1,padding:24,gap:16}}><Text accessibilityLiveRegion="polite">{message}</Text><Pressable onPress={unlock}><Text>Unlock offline authorization</Text></Pressable><Pressable onPress={()=>{stop();onExit();}}><Text>Return to sign in</Text></Pressable></View>;
}
