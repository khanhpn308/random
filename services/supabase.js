import { createClient } from '@supabase/supabase-js';
export const url=(import.meta.env.VITE_SUPABASE_URL||'').trim().replace(/\/$/,'');
export const publishableKey=(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY||'').trim();
let valid=false;
try { const u=new URL(url);valid=u.protocol==='https:'&&u.origin===url&&publishableKey.startsWith('sb_publishable_'); } catch {}
export const supabase=valid?createClient(url,publishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}}):null;

export function participantAvatarUrl(path){
 if(!supabase||typeof path!=='string'||!/^participants\/[0-9a-f-]{36}\/avatar\.webp$/i.test(path))return null;
 const {data}=supabase.storage.from('participant-avatars').getPublicUrl(path);
 // Participant avatars are immutable after the event starts; keep a stable URL
 // so the browser and Supabase CDN can reuse the decoded image across renders.
 return data?.publicUrl||null;
}
