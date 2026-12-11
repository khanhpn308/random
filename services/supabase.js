import { createClient } from '@supabase/supabase-js';
export const url=(import.meta.env.VITE_SUPABASE_URL||'').trim().replace(/\/$/,'');
export const publishableKey=(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY||'').trim();
let valid=false;
try { const u=new URL(url);valid=u.protocol==='https:'&&u.origin===url&&publishableKey.startsWith('sb_publishable_'); } catch {}
export const supabase=valid?createClient(url,publishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}}):null;
