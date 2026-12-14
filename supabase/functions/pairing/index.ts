// GHÉP ĐÔI XÓM NGHÈO — Edge API. No third-party dependencies.
// Gateway verify_jwt=false is intentional: public /time and modern API keys.
// Every protected route verifies the user's JWT with Supabase Auth /user.
// Only the verified user.id is forwarded to server-only RPCs.
const MAX_BODY = 256 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const messages = {
  INVALID_INPUT: "Dữ liệu không hợp lệ.",
  UNAUTHENTICATED: "Cần đăng nhập lại.",
  FORBIDDEN: "Bạn không có quyền điều hành.",
  INVALID_STATE: "Trạng thái sự kiện không hợp lệ.",
  STALE_VERSION: "Trạng thái đã thay đổi. Hãy đồng bộ lại.",
  PENDING_ROUND: "Cần hoàn tất lượt hiện tại.",
  ROUND_NOT_READY: "Lượt chưa sẵn sàng.",
  RULE_CONFLICT: "Quy tắc ghép đôi không hợp lệ.",
  POOL_EXHAUSTED: "Không còn cặp hợp lệ.",
  IMPORT_ID_CONFLICT: "ID người tham gia đã tồn tại với dữ liệu khác.",
  ACKNOWLEDGE_REMAINING: "Cần xác nhận còn người chưa ghép.",
  RATE_LIMITED: "Quá nhiều yêu cầu. Hãy thử lại.",
  TEMPORARY_UNAVAILABLE: "Dịch vụ tạm thời không khả dụng.",
  NOT_FOUND: "Không tìm thấy endpoint.",
  METHOD_NOT_ALLOWED: "Phương thức không được hỗ trợ.",
  PAYLOAD_TOO_LARGE: "Dữ liệu gửi lên quá lớn.",
};
const conflictCodes = new Set(["INVALID_STATE","STALE_VERSION","PENDING_ROUND",
  "ROUND_NOT_READY","RULE_CONFLICT","POOL_EXHAUSTED","IMPORT_ID_CONFLICT","ACKNOWLEDGE_REMAINING"]);

class ApiError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}
const invalid = () => { throw new ApiError(400,"INVALID_INPUT"); };
const unavailable = () => { throw new ApiError(503,"TEMPORARY_UNAVAILABLE"); };
const own = (o,k) => Object.prototype.hasOwnProperty.call(o,k);
const record = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
function fields(o, allowed, required = allowed) {
  if (!record(o) || Object.keys(o).some(k => !allowed.includes(k)) ||
      required.some(k => !own(o,k))) invalid();
  return o;
}
function uuid(v) { if (typeof v !== "string" || !UUID.test(v)) invalid(); return v.toLowerCase(); }
function version(v) { if (!Number.isSafeInteger(v) || v < 0) invalid(); return v; }
function gender(v) { if (v !== "male" && v !== "female") invalid(); return v; }
function bool(v) { if (typeof v !== "boolean") invalid(); return v; }
function name(v) {
  if (typeof v !== "string") invalid();
  const s = v.trim();
  if (!s || Array.from(s).length > 80 || /[\x00-\x1f\x7f]/.test(s)) invalid();
  return s;
}
function envKey(env, modern, legacy) {
  const raw = env(modern);
  if (raw) {
    try {
      const key = JSON.parse(raw).default;
      if (typeof key === "string" && key) return key;
    } catch { /* never log secrets */ }
  }
  return env(legacy) || "";
}
function keyHeaders(key, token) {
  const headers = { apikey: key };
  if (token) headers.Authorization = "Bearer " + token;
  else if (!key.startsWith("sb_")) headers.Authorization = "Bearer " + key;
  return headers;
}
function errorBody(code) { return {code,message:messages[code] || messages.TEMPORARY_UNAVAILABLE}; }
function routePath(path) {
  for (const prefix of ["/functions/v1/pairing","/pairing"]) {
    if (path.startsWith(prefix + "/")) return path.slice(prefix.length);
  }
  return null;
}
function resolveRoute(path,method) {
  const routes = {
    "/time":["GET","time"],"/admin/state":["GET","admin_state"],
    "/admin/participants/import":["POST","import"],"/admin/rules":["POST","rule_create"],"/admin/reset":["POST","reset"],"/admin/reset-players":["POST","reset_players"],
    "/start":["POST","start"],"/draw":["POST","draw"],"/reveal":["POST","reveal"],
    "/confirm":["POST","confirm"],"/complete":["POST","complete"]
  };
  if (path && own(routes,path)) return {method:routes[path][0],action:routes[path][1]};
  const avatar = path?.match(/^\/admin\/participants\/([^/]+)\/avatar$/);
  if (avatar && method==="PATCH")
    return {method:"PATCH",action:"participant_avatar_patch",id:avatar[1]};
  const m = path?.match(/^\/admin\/(participants|rules)\/([^/]+)$/);
  if (m && m[1]==="participants" && method==="DELETE")
    return {method:"DELETE",action:"participant_delete",id:m[2]};
  if (m && method==="PATCH")
    return {method:"PATCH",action:m[1]==="participants"?"participant_patch":"rule_patch",id:m[2]};
  return null;
}
async function readBody(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers.get("content-type") || "")) invalid();
  const declared = req.headers.get("content-length");
  if (declared && Number(declared) > MAX_BODY) throw new ApiError(413,"PAYLOAD_TOO_LARGE");
  if (!req.body) invalid();
  const reader = req.body.getReader();
  let total = 0, chunks = [];
  try {
    while (true) {
      const {done,value} = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BODY) {
        await reader.cancel().catch(()=>{});
        throw new ApiError(413,"PAYLOAD_TOO_LARGE");
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(total);
  let offset=0; for (const c of chunks) { bytes.set(c,offset); offset+=c.byteLength; }
  let parsed;
  try { parsed=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes)); }
  catch { invalid(); }
  if (!record(parsed)) invalid();
  return parsed;
}
function rpcCommand(route, body, actor) {
  const a = {p_actor_id:actor};
  switch (route.action) {
    case "admin_state": return ["pairing_admin_state",a];
    case "import": {
      fields(body,["rows"]);
      if (!Array.isArray(body.rows) || body.rows.length<1 || body.rows.length>500) invalid();
      const seen=new Set();
      const rows=body.rows.map(row=>{
        fields(row,["id","display_name","gender"]);
        const id=uuid(row.id);
        if (seen.has(id)) invalid(); seen.add(id);
        return {id,display_name:name(row.display_name),gender:gender(row.gender)};
      });
      return ["pairing_import",{...a,p_rows:rows}];
    }
    case "participant_patch": {
      fields(body,["display_name","gender","status"],[]);
      if (!Object.keys(body).length) invalid();
      if (own(body,"status") && !["available","withdrawn"].includes(body.status)) invalid();
      return ["pairing_update_participant",{...a,p_id:uuid(route.id),
        p_display_name:own(body,"display_name")?name(body.display_name):null,
        p_gender:own(body,"gender")?gender(body.gender):null,
        p_status:own(body,"status")?body.status:null}];
    }
    case "participant_avatar_patch": {
      fields(body,["avatar_path","avatar_scale","avatar_offset_x","avatar_offset_y"]);
      const id=uuid(route.id), avatarPath=body.avatar_path;
      if (avatarPath!==null && avatarPath!=="participants/"+id+"/avatar.webp") invalid();
      const numeric=(v,min,max)=>{if(typeof v!=="number"||!Number.isFinite(v)||v<min||v>max)invalid();return v;};
      return ["pairing_update_participant_avatar",{...a,p_id:id,p_avatar_path:avatarPath,
        p_avatar_scale:numeric(body.avatar_scale,1,3),
        p_avatar_offset_x:numeric(body.avatar_offset_x,-50,50),
        p_avatar_offset_y:numeric(body.avatar_offset_y,-50,50)}];
    }
    case "participant_delete":
      fields(body,["expected_version"]);
      return ["pairing_delete_participant",{...a,p_id:uuid(route.id),p_expected_version:version(body.expected_version)}];
    case "rule_create":
    case "rule_patch": {
      // PATCH requires the full rule tuple. No non-atomic read/merge/write.
      const patch=route.action==="rule_patch";
      fields(body,patch?["male_id","female_id","enabled"]:["id","male_id","female_id","enabled"]);
      const male=uuid(body.male_id), female=uuid(body.female_id);
      if (male===female) invalid();
      return ["pairing_upsert_rule",{...a,p_id:uuid(patch?route.id:body.id),
        p_male_id:male,p_female_id:female,p_enabled:bool(body.enabled)}];
    }
    case "start":
      fields(body,["expected_version"]);
      return ["pairing_start",{...a,p_expected_version:version(body.expected_version)}];
    case "draw":
      fields(body,["request_id","expected_version"]);
      return ["draw_pair",{...a,p_request_id:uuid(body.request_id),p_expected_version:version(body.expected_version)}];
    case "reveal":
      fields(body,["pair_id","target"]);
      if (!["male","female","both"].includes(body.target)) invalid();
      return ["reveal_pair",{...a,p_pair_id:uuid(body.pair_id),p_target:body.target}];
    case "confirm":
      fields(body,["pair_id"]);
      return ["confirm_pair",{...a,p_pair_id:uuid(body.pair_id)}];
    case "complete":
      fields(body,["expected_version","acknowledge_remaining"],["expected_version"]);
      return ["pairing_complete",{...a,p_expected_version:version(body.expected_version),
        p_acknowledge_remaining:own(body,"acknowledge_remaining")?bool(body.acknowledge_remaining):false}];
    case "reset":
      fields(body,["expected_version","confirmation"]);
      if (body.confirmation!=="RESET") invalid();
      return ["pairing_reset",{...a,p_expected_version:version(body.expected_version),p_confirmation:body.confirmation}];
    case "reset_players":
      fields(body,["expected_version","confirmation"]);
      if (body.confirmation!=="RESET") invalid();
      return ["pairing_reset_players",{...a,p_expected_version:version(body.expected_version),p_confirmation:body.confirmation}];
    default: throw new ApiError(404,"NOT_FOUND");
  }
}
function makeHandler({env,fetcher=fetch,now=()=>Date.now()}) {
  const origins=new Set(["http://localhost:5173","http://127.0.0.1:5173",
    "http://localhost:4173","http://127.0.0.1:4173"]);
  for (const value of (env("PAIRING_ALLOWED_ORIGINS") || "").split(",")) {
    try {
      const s=value.trim(), u=new URL(s);
      if (u.protocol==="https:" && u.origin===s) origins.add(s);
    } catch { /* fail closed */ }
  }
  const base=(env("SUPABASE_URL") || "").replace(/\/$/,"");
  const publishable=envKey(env,"SUPABASE_PUBLISHABLE_KEYS","SUPABASE_ANON_KEY");
  const secret=envKey(env,"SUPABASE_SECRET_KEYS","SUPABASE_SERVICE_ROLE_KEY");
  // Best-effort bounded per-isolate throttling, not a distributed quota.
  const buckets=new Map();
  function limit(key,max,windowMs=60000) {
    const t=now();
    if (buckets.size>=512) {
      for (const [k,b] of buckets) if (b.until<=t) buckets.delete(k);
    }
    let b=buckets.get(key);
    if (!b || b.until<=t) {
      if (!b && buckets.size>=512) throw new ApiError(429,"RATE_LIMITED");
      b={count:0,until:t+windowMs}; buckets.set(key,b);
    }
    if (++b.count>max) throw new ApiError(429,"RATE_LIMITED");
  }
  async function request(path,init,timeout=12000) {
    try { return await fetcher(base+path,{...init,redirect:"error",signal:AbortSignal.timeout(timeout)}); }
    catch { unavailable(); }
  }
  async function auth(req) {
    const header=req.headers.get("authorization") || "";
    const m=header.match(/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i);
    if (header.length>8192 || !m) throw new ApiError(401,"UNAUTHENTICATED");
    if (!base || !publishable || !secret) unavailable();
    // GET /auth/v1/user is the Auth server verification underlying getUser(token).
    // Do not decode or trust unverified claims. Never reuse user headers for RPC.
    const res=await request("/auth/v1/user",{method:"GET",headers:keyHeaders(publishable,m[1])},8000);
    if (res.status===401 || res.status===403 || res.status===400) throw new ApiError(401,"UNAUTHENTICATED");
    if (res.status===429) throw new ApiError(429,"RATE_LIMITED");
    if (!res.ok) unavailable();
    let user; try { user=await res.json(); } catch { unavailable(); }
    if (!record(user) || typeof user.id!=="string" || !UUID.test(user.id) || user.is_anonymous===true)
      throw new ApiError(401,"UNAUTHENTICATED");
    return user.id.toLowerCase();
  }
  async function safeSnapshot() {
    try {
      const r=await request("/rest/v1/live_state?id=eq.1&select=version,payload",
        {method:"GET",headers:keyHeaders(publishable)},4000);
      if (!r.ok) return {};
      const rows=await r.json(), row=rows?.[0];
      if (!record(row) || !record(row.payload) || !Number.isSafeInteger(row.version)) return {};
      return {snapshot:row.payload,version:row.version,serverNow:new Date(now()).toISOString()};
    } catch { return {}; }
  }
  return async function handle(req) {
    const origin=req.headers.get("origin");
    const headers=new Headers({"Content-Type":"application/json; charset=utf-8",
      "Cache-Control":"no-store","Vary":"Origin","X-Content-Type-Options":"nosniff"});
    const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
    if (origin && !origins.has(origin)) return json(errorBody("FORBIDDEN"),403);
    if (origin) {
      headers.set("Access-Control-Allow-Origin",origin);
      headers.set("Access-Control-Allow-Headers","authorization, apikey, content-type, x-client-info");
      headers.set("Access-Control-Allow-Methods","GET, POST, PATCH, DELETE, OPTIONS");
      headers.set("Access-Control-Max-Age","600");
    }
    try {
      const requestedMethod=req.method==="OPTIONS"?(req.headers.get("access-control-request-method") || ""):req.method;
      const route=resolveRoute(routePath(new URL(req.url).pathname),requestedMethod);
      if (!route) throw new ApiError(404,"NOT_FOUND");
      if (req.method==="OPTIONS") {
        const intended=req.headers.get("access-control-request-method");
        if (intended && intended!==route.method) throw new ApiError(405,"METHOD_NOT_ALLOWED");
        return new Response(null,{status:204,headers});
      }
      if (req.method!==route.method) {
        headers.set("Allow",route.method+", OPTIONS");
        throw new ApiError(405,"METHOD_NOT_ALLOWED");
      }
      if (route.action==="time") {
        // Global per-isolate budget accommodates startup clock samples from 150 viewers.
        limit("clock",1800);
        return json({serverNow:new Date(now()).toISOString()});
      }
      // Bound verification work before calling Auth; no IP header is trusted as identity.
      limit("auth",900);
      const actor=await auth(req);
      limit("actor:"+actor,90);
      const body=req.method==="GET"?{}:await readBody(req);
      const [fn,args]=rpcCommand(route,body,actor);
      const res=await request("/rest/v1/rpc/"+fn,{
        method:"POST",headers:{...keyHeaders(secret),"Content-Type":"application/json"},body:JSON.stringify(args)
      });
      let data; try { data=await res.json(); } catch { unavailable(); }
      if (res.ok) {
        if (!record(data) || !record(data.snapshot)) unavailable();
        return json(data);
      }
      // Only whitelist known domain codes; never echo raw SQL, details, hints or stack.
      if (res.status===403 && data?.message==="FORBIDDEN") throw new ApiError(403,"FORBIDDEN");
      if (res.status===400 && data?.message==="INVALID_INPUT") throw new ApiError(400,"INVALID_INPUT");
      if (res.status===409 && conflictCodes.has(data?.message))
        return json({...errorBody(data.message),...await safeSnapshot()},409);
      if (res.status===429) throw new ApiError(429,"RATE_LIMITED");
      unavailable();
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.status===429) headers.set("Retry-After","60");
        return json(errorBody(e.code),e.status);
      }
      return json(errorBody("TEMPORARY_UNAVAILABLE"),503);
    }
  };
}
const handle=makeHandler({env:(key)=>Deno.env.get(key)});
Deno.serve(handle);
