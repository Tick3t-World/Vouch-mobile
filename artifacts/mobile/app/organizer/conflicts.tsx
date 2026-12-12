import React,{useState,useRef,useEffect} from 'react';
import {ScrollView,View,Text,TextInput,Pressable,Alert} from 'react-native';
import {useAuth,type OfflineConflict} from '@/context/AuthContext';
import {useColors} from '@/hooks/useColors';
import {useSafeAreaInsets} from 'react-native-safe-area-context';

export default function ConflictsScreen(){
 const {user,events,listOfflineConflicts,reviewOfflineConflict}=useAuth();
 const colors=useColors(),insets=useSafeAreaInsets();
 const [eventId,setEventId]=useState('');
 const [rows,setRows]=useState<OfflineConflict[]>([]);
 const [cursor,setCursor]=useState<string|null>(null);
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);
 const [selected,setSelected]=useState<string|null>(null);
 const [notes,setNotes]=useState('');
 const revision=useRef(0);
 useEffect(()=>()=>{revision.current++;},[user?.id]);
 async function load(id:string,next?:string){
  const version=++revision.current;
  setBusy(true);setError('');
  if(!next){setEventId(id);setRows([]);setCursor(null);setSelected(null);setNotes('');}
  try{
   const page=await listOfflineConflicts(id,next);
   if(version!==revision.current)return;
   setRows(old=>next?[...old,...page.items.filter(x=>!old.some(y=>y.id===x.id))]:page.items);
   setCursor(page.nextCursor);
  }catch(e){if(version===revision.current)setError(e instanceof Error?e.message:'Unable to retrieve conflicts');}
  finally{if(version===revision.current)setBusy(false);}
 }
 async function review(id:string,decision:'acknowledged'|'escalated'|'denied'){
  if(busy||notes.trim().length<5)return;
  const version=revision.current;
  setBusy(true);setError('');
  try{
   await reviewOfflineConflict(eventId,id,decision,notes.trim());
   if(version===revision.current)await load(eventId);
  }catch(e){if(version===revision.current)setError(e instanceof Error?e.message:'Review unsuccessful');}
  finally{if(version===revision.current)setBusy(false);}
 }
 return <ScrollView style={{backgroundColor:colors.background}} contentContainerStyle={{padding:20,paddingTop:insets.top+16,paddingBottom:insets.bottom+120,gap:12}}>
  <Text style={{color:colors.foreground,fontSize:24,fontWeight:'700'}}>Offline conflicts</Text>
  <Text style={{color:colors.mutedForeground}}>Review reconciliation discrepancies. Decisions do not reverse confirmed admissions.</Text>
  {events.map(e=><Pressable key={e.id} disabled={busy} onPress={()=>void load(e.id)}><Text style={{color:colors.primary,padding:8}}>{eventId===e.id?'Selected: ':''}{e.name}</Text></Pressable>)}
  {!!error&&<Text accessibilityRole="alert" style={{color:colors.foreground}}>{error}</Text>}
  {busy&&<Text style={{color:colors.mutedForeground}}>Loading or saving…</Text>}
  {!!eventId&&!busy&&!error&&!rows.length&&<Text style={{color:colors.mutedForeground}}>No conflicts returned.</Text>}
  {!!eventId&&<Pressable disabled={busy} onPress={()=>void load(eventId)}><Text style={{color:colors.primary}}>Refresh</Text></Pressable>}
  {rows.map(row=><View key={row.id} style={{backgroundColor:colors.card,borderColor:colors.border,borderWidth:1,borderRadius:12,padding:14,gap:8}}>
   <Text style={{color:colors.foreground,fontWeight:'600'}}>{row.outcome} · {row.ticketId??'Unknown ticket'}</Text>
   <Text style={{color:colors.foreground}}>{row.reason??'No reason supplied'}</Text>
   <Text style={{color:colors.mutedForeground}}>Captured: {row.capturedAt} | Received: {row.receivedAt}</Text>
   {row.review?<Text style={{color:colors.foreground}}>Reviewed: {row.review.decision} — {row.review.notes}</Text>:<Pressable disabled={busy} onPress={()=>{setSelected(row.id);setNotes('');}}><Text style={{color:colors.primary}}>Review conflict</Text></Pressable>}
   {!row.review&&selected===row.id&&<View style={{gap:10}}>
    <TextInput value={notes} onChangeText={setNotes} maxLength={1000} multiline placeholder="Investigation notes (required)" placeholderTextColor={colors.mutedForeground} style={{color:colors.foreground,borderColor:colors.border,borderWidth:1,padding:10}}/>
    {(['acknowledged','escalated','denied'] as const).map(decision=><Pressable key={decision} disabled={busy||notes.trim().length<5} onPress={()=>Alert.alert('Record review?',decision,[{text:'Cancel',style:'cancel'},{text:'Confirm',onPress:()=>void review(row.id,decision)}])}><Text style={{color:colors.primary,padding:8}}>{decision}</Text></Pressable>)}
   </View>}
  </View>)}
  {cursor&&<Pressable disabled={busy} onPress={()=>void load(eventId,cursor)}><Text style={{color:colors.primary}}>Load more</Text></Pressable>}
 </ScrollView>;
}
