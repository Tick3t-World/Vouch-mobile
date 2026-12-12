import { AppState } from 'react-native';
import { syncOfflineScans } from './offline-sync';

type Request=(path:string,body:object)=>Promise<unknown>;
type Status={processed:number;remainingUnconfirmed:number;retryInMs:number};
export function startOfflineSyncScheduler(scopeHash:string,request:Request,isAuthorized:()=>boolean,onStatus:(status:Status)=>void){
 let stopped=false,busy=false,failures=0;
 let timer:ReturnType<typeof setTimeout>|undefined;
 const clear=()=>{if(timer!==undefined){clearTimeout(timer);timer=undefined;}};
 const schedule=(delay:number)=>{clear();if(!stopped&&AppState.currentState==='active')timer=setTimeout(()=>void tick(),delay);};
 async function tick(){
  if(stopped||busy||!isAuthorized()||AppState.currentState!=='active')return;
  busy=true;
  let delay=15000;
  try{
   const result=await syncOfflineScans(scopeHash,async(path,body)=>{
    if(stopped||!isAuthorized())throw new Error('Session changed');
    return request(path,body);
   });
   failures=result.remainingUnconfirmed>0&&result.processed===0?failures+1:0;
   delay=failures?Math.min(300000,15000*2**Math.min(failures,5)):result.remainingUnconfirmed>0?1000:15000;
   if(!stopped&&isAuthorized())onStatus({...result,retryInMs:delay});
  }catch{failures++;delay=Math.min(300000,15000*2**Math.min(failures,5));}
  finally{busy=false;if(!stopped&&isAuthorized())schedule(delay);}
 }
 const subscription=AppState.addEventListener('change',state=>{if(state==='active')schedule(0);else clear();});
 schedule(0);
 return {retryNow:()=>schedule(0),stop:()=>{stopped=true;clear();subscription.remove();}};
}
