import { TICK3T_API_URL } from '@/constants/api';
import {CameraView,useCameraPermissions} from 'expo-camera';
import React,{useState} from 'react';
import {View,Text,TextInput,Pressable,ScrollView} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useRouter} from 'expo-router';
import {useColors} from '@/hooks/useColors';
type Outlet={id:string;name:string;merchant:{id:string;displayName:string}};
const base=TICK3T_API_URL;
export default function Merchant(){
 const C=useColors(),router=useRouter();
 const [email,E]=useState(''),[password,P]=useState(''),[outlets,O]=useState<Outlet[]|null>(null),[selected,S]=useState(''),[busy,B]=useState(false),[error,F]=useState('');
 const [permission,requestPermission]=useCameraPermissions();
 const [scanning,setScanning]=useState(false),[preview,setPreview]=useState(false),[qr,setQr]=useState(''),[amount,setAmount]=useState(''),[verified,setVerified]=useState(false);
 async function openScanner(){const p=permission?.granted?permission:await requestPermission();if(p.granted){setPreview(false);setQr('');setVerified(false);setScanning(true);}else F('Camera permission required.');}
 const [mode,setMode]=useState<'gift'|'voucher'>('gift');
 const [available,setAvailable]=useState(false),[receipt,setReceipt]=useState<{id:string;status:string;amountMinor?:number;currency?:string;kind:'gift'|'voucher'}|null>(null);
 async function refreshReceipt(){
 if(busy||!receipt||!password)return;
 B(true);F('');
 try{
 const res=await fetch(base+'/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:email.trim(),password})});
 if(!res.ok)throw Error();const session=await res.json();
 if(typeof session.accessToken!=='string')throw Error();
 try{const response=await fetch(base+(receipt.kind==='voucher'?'/gifts/retail-vouchers/requests/':'/gifts/retail/')+encodeURIComponent(receipt.id)+'/status',{headers:{Authorization:'Bearer '+session.accessToken},cache:'no-store'});if(!response.ok)throw Error();const result=await response.json();if(result.id!==receipt.id||(receipt.kind==='gift'&&(result.amountMinor!==receipt.amountMinor||result.currency!==receipt.currency))||!['pending','completed','cancelled','expired'].includes(result.status))throw Error();setReceipt({...result,kind:receipt.kind});}
 finally{if(session.refreshToken)await fetch(base+'/auth/logout',{method:'POST',headers:{Authorization:'Bearer '+session.accessToken,'Content-Type':'application/json'},body:JSON.stringify({refreshToken:session.refreshToken})}).catch(()=>{});}
 }catch{F('Payment status could not be confirmed. Do not treat this request as paid.');}finally{P('');B(false);}
 }
 async function verify(submit=false){
 const outlet=outlets?.find(o=>o.id===selected);
 if(busy||(submit&&!available)||!outlet||!qr||!password||(mode==='voucher'&&!submit)||(mode==='gift'&&(!/^\d+(\.\d{1,2})?$/.test(amount)||Number(amount)<0.01||Number(amount)>1000)))return;
 B(true);F('');setVerified(false);
 try{
 const res=await fetch(base+'/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:email.trim(),password})});
 if(!res.ok)throw Error();const session=await res.json();
 if(typeof session.accessToken!=='string')throw Error();
 try{const response=await fetch(base+(mode==='voucher'?'/gifts/retail-vouchers/request':'/gifts/retail/'+(submit?'request':'preview')),{method:'POST',headers:{Authorization:'Bearer '+session.accessToken,'Content-Type':'application/json'},body:JSON.stringify({token:qr,merchantId:outlet.merchant.id,branchId:outlet.id,...(mode==='gift'?{amountMinor:Math.round(Number(amount)*100)}:{})})});if(!response.ok)throw Error();const result=await response.json();if(submit){if(typeof result.id!=='string'||result.status!=='pending')throw Error();setReceipt({...result,kind:mode});setPreview(false);}else{if(result.eligible!==true)throw Error();setVerified(true);}}
 finally{if(session.refreshToken)await fetch(base+'/auth/logout',{method:'POST',headers:{Authorization:'Bearer '+session.accessToken,'Content-Type':'application/json'},body:JSON.stringify({refreshToken:session.refreshToken})}).catch(()=>{});}
 }catch{F('Verification failed. Check connectivity, credentials and request a fresh QR.');}finally{P('');setQr('');B(false);}
 }
 async function login(){if(busy)return;B(true);F('');try{
 const res=await fetch(base+'/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:email.trim(),password})});
 if(!res.ok)throw Error();const session=await res.json();
 if(typeof session.accessToken!=='string')throw Error();
 try{const r=await fetch(base+'/merchants/retail-outlets',{headers:{Authorization:'Bearer '+session.accessToken}});if(!r.ok)throw Error();const data=await r.json();if(!Array.isArray(data.outlets))throw Error();O(data.outlets);setAvailable(data.redemptionAvailable===true);}
 finally{if(session.refreshToken)await fetch(base+'/auth/logout',{method:'POST',headers:{Authorization:'Bearer '+session.accessToken,'Content-Type':'application/json'},body:JSON.stringify({refreshToken:session.refreshToken})}).catch(()=>{});}
 }catch{F('Unable to verify merchant access. Check credentials and connectivity.');}finally{P('');B(false);}}
 const button=(label:string,action:()=>void,disabled=false)=><Pressable accessibilityRole="button" disabled={disabled} onPress={action} style={{padding:14,borderWidth:1,borderColor:C.primary,borderRadius:12,opacity:disabled?0.5:1}}><Text style={{color:C.primary,fontWeight:'700'}}>{label}</Text></Pressable>;
 return <SafeAreaView style={{flex:1,backgroundColor:C.background}}><ScrollView contentContainerStyle={{padding:20,gap:16}}>{button('Back',()=>router.back())}<Text style={{color:C.primary,fontSize:28,fontWeight:'700'}}>Merchant mode</Text><Text style={{color:C.primary}}>Online only. Payment submission requires server test activation.</Text>{outlets===null?<><TextInput accessibilityLabel="Tick3t email" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={E} placeholder="Tick3t email" style={{color:C.primary,borderWidth:1,borderColor:C.primary,padding:12}}/><TextInput accessibilityLabel="Password" secureTextEntry value={password} onChangeText={P} placeholder="Password" style={{color:C.primary,borderWidth:1,borderColor:C.primary,padding:12}}/>{button(busy?'Verifying…':'Verify merchant access',()=>void login(),busy||!email||!password)}</>:<><Text style={{color:C.primary}}>Authorized outlets at time of verification</Text>{outlets.map(o=><View key={o.id}>{button((selected===o.id?'Selected: ':'')+o.merchant.displayName+' · '+o.name,()=>{S(o.id);setQr('');setPreview(false);setVerified(false);setScanning(false);},busy)}</View>)}{!outlets.length&&<Text style={{color:C.primary}}>No eligible outlets.</Text>}{button('Gift card mode',()=>{setMode('gift');setQr('');setPreview(false);setScanning(false);setVerified(false);},busy)}{button('Voucher mode',()=>{setMode('voucher');setQr('');setPreview(false);setScanning(false);setVerified(false);},busy)}{button(mode==='voucher'?'Scan voucher':'Preview gift scanner',()=>void openScanner(),!selected||scanning||busy)}{scanning&&<View style={{height:280,overflow:'hidden',borderRadius:12}}><CameraView style={{flex:1}} barcodeScannerSettings={{barcodeTypes:['qr']}} onBarcodeScanned={({data})=>{if(data.length<=2048&&data.split('.').length===3){setScanning(false);setQr(data);setPreview(true);setVerified(false);}}}/></View>}{scanning&&button('Close scanner',()=>setScanning(false))}{preview&&<><Text style={{color:C.primary}}>QR detected. {mode==='voucher'?'Confirm voucher redemption request.':'Enter amount and reauthenticate for server verification.'}</Text>{mode==='gift'&&<TextInput accessibilityLabel="Purchase amount USD" keyboardType="decimal-pad" editable={!busy} value={amount} onChangeText={v=>{setAmount(v);setVerified(false);}} style={{color:C.primary,borderWidth:1,borderColor:C.primary,padding:12}}/>}<TextInput accessibilityLabel="Confirm password" secureTextEntry editable={!busy} value={password} onChangeText={P} style={{color:C.primary,borderWidth:1,borderColor:C.primary,padding:12}}/>{mode==='gift'&&button('Verify gift and amount',()=>void verify(),busy||!qr||!password)}{available&&button('Request customer approval (test)',()=>void verify(true),busy||!qr||!password)}{verified&&<Text style={{color:C.primary}}>Eligible at time of verification. No funds reserved or deducted.</Text>}</>}{receipt&&<View><Text style={{color:C.primary}}>Request {receipt.id}</Text><Text style={{color:C.primary}}>{receipt.kind==='voucher'?'Voucher redemption':receipt.currency+' '+((receipt.amountMinor??0)/100).toFixed(2)} · {receipt.status==='completed'?'Redemption confirmed by server':receipt.status==='pending'?'Awaiting customer approval. Not paid.':receipt.status==='expired'?'Expired. Not paid.':'Cancelled. Not paid.'}</Text><TextInput accessibilityLabel="Password for status refresh" secureTextEntry editable={!busy} value={password} onChangeText={P} style={{color:C.primary,borderWidth:1,borderColor:C.primary,padding:12}}/>{button('Refresh payment status',()=>void refreshReceipt(),busy||!password)}</View>}{button('Clear verified outlets',()=>{O(null);S('');setAvailable(false);setReceipt(null);setScanning(false);setPreview(false);setQr('');setVerified(false);P('');},busy)}</>}{!!error&&<Text accessibilityLiveRegion="polite" style={{color:C.primary}}>{error}</Text>}</ScrollView></SafeAreaView>;
}
