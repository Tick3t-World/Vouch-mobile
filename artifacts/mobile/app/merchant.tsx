import {CameraView,useCameraPermissions} from 'expo-camera';
import React,{useState} from 'react';
import {View,Text,TextInput,Pressable,ScrollView} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {useRouter} from 'expo-router';
import {useColors} from '@/hooks/useColors';
type Outlet={id:string;name:string;merchant:{id:string;displayName:string}};
const base='https://api.tick3t.club';
export default function Merchant(){
 const C=useColors(),router=useRouter();
 const [email,E]=useState(''),[password,P]=useState(''),[outlets,O]=useState<Outlet[]|null>(null),[selected,S]=useState(''),[busy,B]=useState(false),[error,F]=useState('');
 const [permission,requestPermission]=useCameraPermissions();
 const [scanning,setScanning]=useState(false),[preview,setPreview]=useState(false);
 async function openScanner(){const p=permission?.granted?permission:await requestPermission();if(p.granted){setPreview(false);setScanning(true);}else F('Camera permission required.');}
 async function login(){if(busy)return;B(true);F('');try{
 const res=await fetch(base+'/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:email.trim(),password})});
 if(!res.ok)throw Error();const session=await res.json();
 if(typeof session.accessToken!=='string')throw Error();
 try{const r=await fetch(base+'/merchants/retail-outlets',{headers:{Authorization:'Bearer '+session.accessToken}});if(!r.ok)throw Error();const data=await r.json();if(!Array.isArray(data.outlets))throw Error();O(data.outlets);}
 finally{if(session.refreshToken)await fetch(base+'/auth/logout',{method:'POST',headers:{Authorization:'Bearer '+session.accessToken,'Content-Type':'application/json'},body:JSON.stringify({refreshToken:session.refreshToken})}).catch(()=>{});}
 }catch{F('Unable to verify merchant access. Check credentials and connectivity.');}finally{P('');B(false);}}
 const button=(label:string,action:()=>void,disabled=false)=><Pressable accessibilityRole="button" disabled={disabled} onPress={action} style={{padding:14,borderWidth:1,borderColor:C.primary,borderRadius:12,opacity:disabled?0.5:1}}><Text style={{color:C.primary,fontWeight:'700'}}>{label}</Text></Pressable>;
 return <SafeAreaView style={{flex:1,backgroundColor:C.background}}><ScrollView contentContainerStyle={{padding:20,gap:16}}>{button('Back',()=>router.back())}<Text style={{color:C.primary,fontSize:28,fontWeight:'700'}}>Merchant mode</Text><Text style={{color:C.primary}}>Online access verification only. Retail payments are not enabled.</Text>{outlets===null?<><TextInput accessibilityLabel="Tick3t email" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={E} placeholder="Tick3t email" style={{color:C.primary,borderWidth:1,borderColor:C.primary,padding:12}}/><TextInput accessibilityLabel="Password" secureTextEntry value={password} onChangeText={P} placeholder="Password" style={{color:C.primary,borderWidth:1,borderColor:C.primary,padding:12}}/>{button(busy?'Verifying…':'Verify merchant access',()=>void login(),busy||!email||!password)}</>:<><Text style={{color:C.primary}}>Authorized outlets at time of verification</Text>{outlets.map(o=><View key={o.id}>{button((selected===o.id?'Selected: ':'')+o.merchant.displayName+' · '+o.name,()=>S(o.id))}</View>)}{!outlets.length&&<Text style={{color:C.primary}}>No eligible outlets.</Text>}{button('Preview gift scanner',()=>void openScanner(),!selected||scanning)}{scanning&&<View style={{height:280,overflow:'hidden',borderRadius:12}}><CameraView style={{flex:1}} barcodeScannerSettings={{barcodeTypes:['qr']}} onBarcodeScanned={({data})=>{if(data.length<=2048&&data.split('.').length===3){setScanning(false);setPreview(true);}}}/></View>}{scanning&&button('Close scanner',()=>setScanning(false))}{preview&&<Text style={{color:C.primary}}>QR format detected. Not verified. No payment request was created.</Text>}{button('Clear verified outlets',()=>{O(null);S('');setScanning(false);setPreview(false);})}</>}{!!error&&<Text accessibilityLiveRegion="polite" style={{color:C.primary}}>{error}</Text>}</ScrollView></SafeAreaView>;
}
