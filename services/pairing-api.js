import { supabase,url,publishableKey } from './supabase.js';
export class PairingError extends Error{constructor(status,code,message,snapshot){super(message);this.status=status;this.code=code;this.snapshot=snapshot;}}
export async function pairingApi(path,{method='GET',body,signal}={}){
 if(!supabase)throw new PairingError(503,'NOT_CONFIGURED','Chưa cấu hình Supabase.');
 const {data,error}=await supabase.auth.getSession();
 if(error||!data.session)throw new PairingError(401,'UNAUTHENTICATED','Cần đăng nhập lại.');
 const send=async token=>{let res;
 try{res=await fetch(url+'/functions/v1/pairing'+path,{method,headers:{apikey:publishableKey,Authorization:'Bearer '+token,...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',signal:signal||AbortSignal.timeout(20000)});}
 catch{throw new PairingError(503,'NETWORK_ERROR','Không kết nối được API. Kiểm tra mạng/CORS, sau đó đồng bộ lại.');}
 let payload;try{payload=await res.json();}catch{throw new PairingError(503,'INVALID_RESPONSE','API trả về dữ liệu không hợp lệ.');}
 if(!res.ok)throw new PairingError(res.status,payload.code||'API_ERROR',payload.message||'Yêu cầu thất bại.',payload.snapshot);
 if(!payload.snapshot||!Number.isSafeInteger(payload.version))throw new PairingError(503,'INVALID_RESPONSE','Snapshot không hợp lệ.');return payload;};
 try{return await send(data.session.access_token);}catch(e){if(e.status!==401)throw e;const refreshed=await supabase.auth.refreshSession();if(refreshed.error||!refreshed.data.session)throw e;return send(refreshed.data.session.access_token);}
}
