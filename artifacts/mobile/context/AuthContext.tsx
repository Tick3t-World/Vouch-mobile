import { TICK3T_API_URL } from '@/constants/api';
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getTrustedOfflineKeys } from "../lib/offline-trust";
import { syncOfflineScans } from "../lib/offline-sync";
import { createOfflineCrypto } from "../lib/offline-crypto";
import { saveStartupAssignment, clearStartupAssignment } from "../lib/offline-startup-assignment";
import { clearRestartAnchor } from "../lib/offline-restart-anchor";
import { clearRestartGrant } from "../lib/offline-restart-storage";
import { prepareOfflineSession } from "../lib/offline-session";
import { saveOfflineDescriptor, readOfflineDescriptor, clearOfflineDescriptor } from "../lib/offline-session-descriptor";
import React, { createContext, useContext, useEffect, useState, useRef } from "react";

export type UserRole = "organizer" | "validator";

export interface User {
  id: string;
  staffId?: string;
  role: UserRole;
  email: string;
  name: string;
  validatorCode?: string;
}

export interface Event {
  id: string;
  name: string;
  date: string;
  venue: string;
  ticketsSold: number;
  ticketsValidated: number;
  status: "upcoming" | "active" | "completed";
}

export interface Validator {
  id: string;
  name: string;
  email: string;
  code: string;
  active: boolean;
  scansToday: number;
  lastSeen: string;
  eventId?: string;
}

export interface ScanRecord {
  id: string;
  ticketId: string;
  holderName: string;
  eventName: string;
  timestamp: string;
  status: "valid" | "invalid" | "already_used";
  gate: string;
}

type OfflineSession = Awaited<ReturnType<typeof prepareOfflineSession>>;
export type OfflineConflict={id:string;ticketId:string|null;outcome:string;reason:string|null;capturedAt:string;receivedAt:string;review?:{decision:string;notes:string}|null};
interface AuthContextValue {
  listOfflineConflicts:(eventId:string,cursor?:string)=>Promise<{items:OfflineConflict[];nextCursor:string|null}>;
  reviewOfflineConflict:(eventId:string,receiptId:string,decision:'acknowledged'|'escalated'|'denied',notes:string)=>Promise<void>;
  prepareOffline: (eventId:string,restoreCached?:boolean)=>Promise<void>;
  prepareRestartAuthorization: ()=>Promise<number>;
  retryOfflineSync: ()=>void;
  recoverPendingScans: (eventId:string)=>Promise<{processed:number;remainingUnconfirmed:number}>;
  admitOffline: (payload:string,eventId:string)=>ReturnType<OfflineSession['admit']>;
  stopOffline: ()=>void;
  offlineStatus: {eventId:string;expiresAt:number;pending:number}|null;
  probeValidationConnection: ()=>Promise<boolean>;
  validate: (payload:string,eventId:string) => Promise<{result:string;reason?:string;ticket?:{id:string;event?:string;owner?:string}|null}>;
  user: User | null;
  isLoading: boolean;
  events: Event[];
  validators: Validator[];
  scanHistory: ScanRecord[];
  login: (params: {
    email: string;
    password: string;
    role: UserRole;
    validatorCode?: string;
  }) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  addScan: (record: Omit<ScanRecord, "id" | "timestamp">) => void;
  toggleValidator: (id: string) => Promise<void>;
  inviteValidator: (eventId:string,email:string,gateAssignment?:string) => Promise<void>;
}

const MOCK_EVENTS: Event[] = [
  {
    id: "evt1",
    name: "TechConf 2026",
    date: "2026-05-15",
    venue: "Convention Center, Hall A",
    ticketsSold: 500,
    ticketsValidated: 342,
    status: "active",
  },
  {
    id: "evt2",
    name: "Music Festival",
    date: "2026-06-20",
    venue: "City Park Main Stage",
    ticketsSold: 2000,
    ticketsValidated: 0,
    status: "upcoming",
  },
  {
    id: "evt3",
    name: "Business Summit",
    date: "2026-04-28",
    venue: "Hotel Grand Ballroom",
    ticketsSold: 300,
    ticketsValidated: 298,
    status: "completed",
  },
  {
    id: "evt4",
    name: "Art Exhibition",
    date: "2026-07-10",
    venue: "City Gallery",
    ticketsSold: 150,
    ticketsValidated: 0,
    status: "upcoming",
  },
];

const MOCK_VALIDATORS: Validator[] = [
  {
    id: "val1",
    name: "Alex Chen",
    email: "alex@event.com",
    code: "VAL001",
    active: true,
    scansToday: 89,
    lastSeen: "2 min ago",
  },
  {
    id: "val2",
    name: "Maria Garcia",
    email: "maria@event.com",
    code: "VAL002",
    active: true,
    scansToday: 134,
    lastSeen: "5 min ago",
  },
  {
    id: "val3",
    name: "James Wilson",
    email: "james@event.com",
    code: "VAL003",
    active: false,
    scansToday: 0,
    lastSeen: "2 hours ago",
  },
  {
    id: "val4",
    name: "Sarah Kim",
    email: "sarah@event.com",
    code: "VAL004",
    active: true,
    scansToday: 67,
    lastSeen: "1 min ago",
  },
];

const MOCK_SCAN_HISTORY: ScanRecord[] = [
  {
    id: "s1",
    ticketId: "TKT-8821",
    holderName: "David Park",
    eventName: "TechConf 2026",
    timestamp: new Date(Date.now() - 2 * 60000).toISOString(),
    status: "valid",
    gate: "Gate A",
  },
  {
    id: "s2",
    ticketId: "TKT-4432",
    holderName: "Emma Johnson",
    eventName: "TechConf 2026",
    timestamp: new Date(Date.now() - 8 * 60000).toISOString(),
    status: "valid",
    gate: "Gate A",
  },
  {
    id: "s3",
    ticketId: "TKT-9901",
    holderName: "Unknown",
    eventName: "TechConf 2026",
    timestamp: new Date(Date.now() - 15 * 60000).toISOString(),
    status: "invalid",
    gate: "Gate A",
  },
  {
    id: "s4",
    ticketId: "TKT-3310",
    holderName: "Lily Zhang",
    eventName: "TechConf 2026",
    timestamp: new Date(Date.now() - 22 * 60000).toISOString(),
    status: "already_used",
    gate: "Gate B",
  },
  {
    id: "s5",
    ticketId: "TKT-7724",
    holderName: "Carlos Rivera",
    eventName: "TechConf 2026",
    timestamp: new Date(Date.now() - 35 * 60000).toISOString(),
    status: "valid",
    gate: "Gate A",
  },
  {
    id: "s6",
    ticketId: "TKT-5519",
    holderName: "Priya Sharma",
    eventName: "TechConf 2026",
    timestamp: new Date(Date.now() - 48 * 60000).toISOString(),
    status: "valid",
    gate: "Gate C",
  },
];

const AuthContext = createContext<AuthContextValue | null>(null);

const AUTH_KEY = "@vouch_user";
type Tokens = {accessToken:string;refreshToken:string};
const SESSION_KEY = 'vouch.session.v1';
type SessionHint = {role:UserRole;validatorCode?:string};
let hint:SessionHint|null=null;
async function persistSession(refreshToken:string) {
  if(Platform.OS!=='web' && hint) await SecureStore.setItemAsync(SESSION_KEY,JSON.stringify({...hint,refreshToken}));
}
async function clearSession(){if(Platform.OS!=='web') await SecureStore.deleteItemAsync(SESSION_KEY);}
let tokens: Tokens | null = null;
let renewAt = 0;
let renewal: Promise<void> | null = null;
class TransportUnavailable extends Error {}
class RequestRejected extends Error { constructor(readonly status:number){super('Request rejected ('+status+')');} }
async function request<T>(path:string, body?:object, method?:string, signal?:AbortSignal):Promise<T> {
  if (tokens && path !== '/auth/refresh' && path !== '/auth/login' && Date.now() >= renewAt) {
    const current = tokens;
    if (!renewal) renewal = request<Tokens>('/auth/refresh',{refreshToken:current.refreshToken},undefined,signal).then(async next => {
      if (tokens !== current) throw new Error('Session changed');
      await persistSession(next.refreshToken);
      tokens = next; renewAt = Date.now()+5*60*1000;
    }).finally(()=>{renewal=null;});
    await renewal;
  }
  const response = await fetch(TICK3T_API_URL+path,{signal,method:method ?? (body?'POST':'GET'),headers:{...(body?{'Content-Type':'application/json'}:{}),...(tokens?{Authorization:'Bearer '+tokens.accessToken}:{})},...(body?{body:JSON.stringify(body)}:{})}).catch(()=>{throw new TransportUnavailable('Network unavailable');});
  if (!response.ok) throw new RequestRejected(response.status);
  if(response.status===204) return undefined as T;
  return response.json();
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const offlineRef=useRef<OfflineSession|null>(null);
  const generation=useRef(0);
  const [offlineStatus,setOfflineStatus]=useState<AuthContextValue['offlineStatus']>(null);
  const stopOffline=()=>{generation.current++;offlineRef.current?.stop();offlineRef.current=null;setOfflineStatus(null);};
  useEffect(()=>()=>{generation.current++;offlineRef.current?.stop();},[]);
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [events,setEvents] = useState<Event[]>([]);
  const [validators, setValidators] = useState<Validator[]>([]);
  const [scanHistory, setScanHistory] = useState<ScanRecord[]>([]);

  useEffect(() => {
    let active=true;
    async function restore(){
      await AsyncStorage.removeItem(AUTH_KEY);
      if(Platform.OS==='web') return;
      const raw=await SecureStore.getItemAsync(SESSION_KEY);
      if(!raw)return;
      const saved=JSON.parse(raw) as SessionHint & {refreshToken:string};
      if(!['organizer','validator'].includes(saved.role)) throw new Error('Invalid session');
      hint={role:saved.role,validatorCode:saved.validatorCode};
      tokens=await request<Tokens>('/auth/refresh',{refreshToken:saved.refreshToken});
      renewAt=Date.now()+5*60*1000;
      await persistSession(tokens.refreshToken);
      const profile=await request<{id:string;email:string;role?:{role?:string};profile?:{displayName?:string}}>('/users/me');
      let assigned:Event[];
      let staffId:string|undefined;
      if(saved.role==='organizer'){
        if(!['organizer','admin'].includes(profile.role?.role ?? ''))throw new Error('Organizer access revoked');
        const data=await request<{events:Event[]}|Event[]>('/vouch/events');
        assigned=Array.isArray(data)?data:data.events;
      }else{
        if(!saved.validatorCode)throw new Error('Missing event code');
        const staff=await request<{id:string;userId:string;eventId:string;status:string}>('/vouch/events/join',{eventCode:saved.validatorCode});
        if(staff.userId!==profile.id||staff.status!=='active')throw new Error('Invalid staff assignment');
        staffId=staff.id;
        const e=await request<{id:string;title:string;startsAt:string;venueName?:string;locationCity?:string}>('/vouch/events/by-code/'+encodeURIComponent(saved.validatorCode));
        if(e.id!==staff.eventId)throw new Error('Event assignment mismatch');
        assigned=[{id:e.id,name:e.title,date:e.startsAt,venue:e.venueName ?? e.locationCity ?? '',ticketsSold:0,ticketsValidated:0,status:'upcoming'}];
      }
      if(active){setEvents(assigned);setUser({id:profile.id,staffId,role:saved.role,email:profile.email,name:profile.profile?.displayName ?? profile.email,validatorCode:saved.validatorCode});}
    }
    restore().catch(async()=>{tokens=null;hint=null;await clearSession().catch(()=>{});}).finally(()=>{if(active)setIsLoading(false);});
    return()=>{active=false;};
  }, []);

  const [staffRevision,setStaffRevision] = useState(0);
  const eventKey = events.map(e=>e.id).join(',');
  useEffect(() => {
    if (!user || !eventKey) return;
    let active = true;
    let busy = false;
    const ids = eventKey.split(',');
    async function refreshStats() {
      if (busy || !active) return;
      busy = true;
      try {
        const results = await Promise.allSettled(ids.map(async id => ({id,stats:await request<{ticketsSold:number;validTickets:number;recentScans:Array<{id:string;ticketId?:string;createdAt:string;result:string;reason?:string;gateLocation?:string}>}>('/vouch/events/'+encodeURIComponent(id)+'/stats')})));
        if (!active) return;
        const successful = results.flatMap(r=>r.status==='fulfilled'?[r.value]:[]);
        setEvents(previous=>previous.map(e=>{const s=successful.find(x=>x.id===e.id)?.stats;return s?{...e,ticketsSold:s.ticketsSold,ticketsValidated:s.validTickets}:e;}));
        const records: ScanRecord[] = successful.flatMap(({id,stats})=>stats.recentScans.map(s=>({id:s.id,ticketId:s.ticketId ?? 'Unknown',holderName:'Not provided',eventName:events.find(e=>e.id===id)?.name ?? '',timestamp:s.createdAt,status:s.result==='valid'?'valid':/already used/i.test(s.reason ?? '')?'already_used':'invalid',gate:s.gateLocation ?? 'Unspecified'})));
        if(successful.length===ids.length) setScanHistory(records.sort((a,b)=>b.timestamp.localeCompare(a.timestamp)));
      } finally {busy=false;}
    }
    void refreshStats();
    const timer = setInterval(()=>void refreshStats(),15000);
    return ()=>{active=false;clearInterval(timer);};
  }, [user,eventKey]);

  const prepareOffline=async(eventId:string,restoreCached=false)=>{
    // Release gate: independently pinned keys must be provisioned in a future build.
    const trustedKeys=getTrustedOfflineKeys();
    if(!trustedKeys.size)throw new Error('Offline admission is not enabled in this build');
    if(!user?.staffId||user.role!=='validator'||!tokens||!events.some(e=>e.id===eventId))throw new Error('Active validator assignment required');
    stopOffline();
    const current=generation.current;
    const assignment={userId:user.id,staffId:user.staffId,eventId};
    const authorized=()=>generation.current===current&&!!tokens;
    const restore=restoreCached?await readOfflineDescriptor(assignment):undefined;
    if(restoreCached&&!restore)throw new Error('No cached offline session');
    if(!authorized())throw new Error('Session changed');
    const session=await prepareOfflineSession({restore:restore??undefined,assignment,request:(path,body)=>request(path,body),trustedKeys,enabled:true,isAuthorized:authorized,onStatus:s=>{if(authorized())setOfflineStatus(prev=>prev?{...prev,pending:s.remainingUnconfirmed}:prev);}});
    try{
      if(!authorized())throw new Error('Session changed');
      await saveOfflineDescriptor(assignment,session.restoreDescriptor);
      const pending=await session.pendingCount();
      if(!authorized())throw new Error('Session changed');
      offlineRef.current=session;
      setOfflineStatus({eventId,expiresAt:session.expiresAt,pending});
    }catch(error){session.stop();throw error;}
  };

  const login = async (params: {
    email: string;
    password: string;
    role: UserRole;
    validatorCode?: string;
  }): Promise<{ success: boolean; error?: string }> => {
    stopOffline();
    const { email, password, role, validatorCode } = params;

    try {
      await clearStartupAssignment();
      if (role === 'validator' && !validatorCode?.trim()) throw new Error('Event code required');
      const result = await request<Tokens & {user:{id:string;email:string;role?:{role?:string};profile?:{displayName?:string}};staffContext?:{id:string;userId:string;status:string;event:{id:string;title:string;startsAt:string;venueName?:string;locationCity?:string;status:string}}}>('/auth/login',{email,password,role,...(role==='validator'?{validatorCode:validatorCode?.trim().toUpperCase()}:{})});
      if (role==='organizer' && !['organizer','admin'].includes(result.user.role?.role ?? '')) throw new Error('Organizer access required');
      if (role==='validator' && (!result.staffContext?.event || result.staffContext.userId!==result.user.id || result.staffContext.status!=='active')) throw new Error('Active event staff assignment required');
      tokens = {accessToken:result.accessToken,refreshToken:result.refreshToken};
      renewAt = Date.now()+5*60*1000;
      if (role==='organizer') {
        const data = await request<{events:Event[]} | Event[]>('/vouch/events');
        setEvents(Array.isArray(data)?data:data.events);
      } else {
        const e = result.staffContext!.event;
        setEvents([{id:e.id,name:e.title,date:e.startsAt,venue:e.venueName ?? e.locationCity ?? '',ticketsSold:0,ticketsValidated:0,status:'upcoming'}]);
      }
      hint={role,validatorCode:validatorCode?.trim().toUpperCase()};
      await persistSession(tokens.refreshToken);
      setUser({id:result.user.id,staffId:role==='validator'?result.staffContext?.id:undefined,role,email:result.user.email,name:result.user.profile?.displayName ?? result.user.email,validatorCode});
      return {success:true};
    } catch(error) {
      tokens=null;hint=null;await clearSession().catch(()=>{});setUser(null);setEvents([]);setValidators([]);setScanHistory([]);
      return {success:false,error:error instanceof Error?error.message:'Login failed'};
    }
  };

  const logout = async () => {
    stopOffline();
    await clearStartupAssignment().catch(()=>{});
    if(user?.staffId){for(const event of events){const assignment={userId:user.id,staffId:user.staffId,eventId:event.id};await clearRestartGrant(assignment).catch(()=>{});await clearRestartAnchor(assignment).catch(()=>{});await clearOfflineDescriptor(assignment).catch(()=>{});}}
    try {if(renewal)await renewal.catch(()=>{});if(tokens){if(Date.now()>=renewAt)await request('/users/me');await request('/auth/logout',{refreshToken:tokens.refreshToken});}}
    finally {tokens=null;hint=null;await clearSession().catch(()=>{});setUser(null);setEvents([]);setValidators([]);setScanHistory([]);await AsyncStorage.removeItem(AUTH_KEY);}
  };

  const addScan = (record: Omit<ScanRecord, "id" | "timestamp">) => {
    const newRecord: ScanRecord = {
      ...record,
      id: Date.now().toString() + Math.random().toString(36).substr(2, 6),
      timestamp: new Date().toISOString(),
    };
    setScanHistory((prev) => [newRecord, ...prev]);
  };

  useEffect(() => {
    if(user?.role !== 'organizer' || !eventKey) return;
    let active = true;
    const ids = eventKey.split(',');
    Promise.all(ids.map(async eventId => {
      const rows = await request<Array<{id:string;status:string;scanCount?:number;lastActivityAt?:string;gateAssignment?:string;user:{email:string;profile?:{displayName?:string}}}>>('/vouch/events/'+encodeURIComponent(eventId)+'/staff');
      return rows.map(row=>({id:row.id,eventId,name:row.user.profile?.displayName ?? row.user.email,email:row.user.email,code:row.gateAssignment ?? 'Unassigned',active:row.status==='active',scansToday:row.scanCount ?? 0,lastSeen:row.lastActivityAt ?? 'Unknown'}));
    })).then(rows=>{if(active)setValidators(rows.flat());}).catch(()=>{if(active)setValidators([]);});
    return ()=>{active=false;};
  },[user,eventKey,staffRevision]);

  const inviteValidator = async (eventId:string,email:string,gateAssignment?:string) => {
    if(user?.role !== 'organizer' || !events.some(e=>e.id===eventId)) throw new Error('Organizer event required');
    await request('/vouch/events/'+encodeURIComponent(eventId)+'/staff',{email:email.trim(),role:'validator',gateAssignment:gateAssignment?.trim() || undefined});
    setStaffRevision(n=>n+1);
  };
  const toggleValidator = async (id:string) => {
    const staff = validators.find(v=>v.id===id);
    if(user?.role !== 'organizer' || !staff?.eventId || !staff.active) throw new Error('Only active staff can be removed here');
    await request('/vouch/events/'+encodeURIComponent(staff.eventId)+'/staff/'+encodeURIComponent(id),undefined,'DELETE');
    setValidators(previous=>previous.map(v=>v.id===id?{...v,active:false}:v));
    setStaffRevision(n=>n+1);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        prepareOffline,
        listOfflineConflicts:async(eventId,cursor)=>{
          if(!tokens||user?.role!=='organizer'||!events.some(e=>e.id===eventId))throw new Error('Organizer event required');
          return request('/vouch/offline/events/'+encodeURIComponent(eventId)+'/conflicts'+(cursor?'?cursor='+encodeURIComponent(cursor):''));
        },
        reviewOfflineConflict:async(eventId,receiptId,decision,notes)=>{
          if(!tokens||user?.role!=='organizer'||!events.some(e=>e.id===eventId))throw new Error('Organizer event required');
          await request('/vouch/offline/events/'+encodeURIComponent(eventId)+'/conflicts/'+encodeURIComponent(receiptId)+'/review',{decision,notes});
        },
        prepareRestartAuthorization:async()=>{
          const session=offlineRef.current;
          if(!tokens||user?.role!=='validator'||!user.staffId||!session)throw new Error('Active offline session required');
          const assignment={userId:user.id,staffId:user.staffId,eventId:session.eventId};
          const current=generation.current;
          await clearStartupAssignment();
          const grant=await session.prepareRestartGrant();
          if(offlineRef.current!==session||generation.current!==current)throw new Error('Session changed');
          await saveStartupAssignment(assignment);
          if(offlineRef.current!==session||generation.current!==current){await clearStartupAssignment();throw new Error('Session changed');}
          return grant.expiresAt;
        },
        retryOfflineSync:()=>offlineRef.current?.retryNow(),
        recoverPendingScans:async(eventId)=>{
          if(!tokens||!user?.staffId||user.role!=='validator'||!events.some(e=>e.id===eventId))throw new Error('Active validator assignment required');
          const current=generation.current;
          const scopeHash=await createOfflineCrypto(new Map()).sha256Hex(JSON.stringify(['vouch-device',user.id,eventId,user.staffId]));
          return syncOfflineScans(scopeHash,async(path,body)=>{
            if(generation.current!==current||!tokens)throw new Error('Session changed');
            const result=await request(path,body);
            if(generation.current!==current||!tokens)throw new Error('Session changed');
            return result;
          });
        },
        admitOffline:async(payload,eventId)=>{
          const session=offlineRef.current;
          if(!user?.staffId||user.role!=='validator'||!tokens||!session||session.eventId!==eventId||Date.now()>=session.expiresAt)throw new Error('Offline admission unavailable');
          const result=await session.admit(payload);
          if(offlineRef.current!==session)throw new Error('Session changed');
          const pending=await session.pendingCount();
          if(offlineRef.current===session)setOfflineStatus(prev=>prev?{...prev,pending}:prev);
          return result;
        },
        stopOffline,
        offlineStatus,
        isLoading,
        events,
        validators,
        scanHistory,
        login,
        logout,
        probeValidationConnection:async()=>{
          if(!user||!tokens)throw new Error('No authenticated session');
          const controller=new AbortController();
          const timer=setTimeout(()=>controller.abort(),2500);
          const current=generation.current;
          try{await request('/users/me',undefined,undefined,controller.signal);if(current!==generation.current||!tokens)throw new Error('Session changed');return true;}catch(error){if(current!==generation.current||!tokens)throw new Error('Session changed');if(error instanceof TransportUnavailable)return false;if(error instanceof RequestRejected&&(error.status===401||error.status===403)){stopOffline();await clearStartupAssignment().catch(()=>{});}throw error;}finally{clearTimeout(timer);}
        },
        validate: async (payload,eventId) => { if (!user || !tokens || !events.some(e=>e.id===eventId)) throw new Error('No authorized event session'); const current=generation.current;
          try{return await request('/vouch/validate',{payload,eventId});}catch(error){if(current===generation.current&&error instanceof RequestRejected&&(error.status===401||error.status===403)){stopOffline();await clearStartupAssignment().catch(()=>{});if(user.staffId){const assignment={userId:user.id,staffId:user.staffId,eventId};await Promise.allSettled([clearRestartGrant(assignment),clearRestartAnchor(assignment),clearOfflineDescriptor(assignment)]);}}throw error;} },
        addScan,
        toggleValidator,
        inviteValidator,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
