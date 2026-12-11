// Node 22+: run against the deployed API with the project's publishable key.
// No privileged secrets, no valid mutation, and no participant fixtures.
// PAIRING_API_URL=https://<project>.supabase.co/functions/v1/pairing
// PAIRING_PUBLISHABLE_KEY=sb_publishable_...
// Optional PAIRING_NON_HOST_JWT / PAIRING_HOST_JWT: read-only auth probes.
import assert from "node:assert/strict";
const base=process.env.PAIRING_API_URL?.replace(/\/$/,"");
const key=process.env.PAIRING_PUBLISHABLE_KEY;
assert.ok(base && key?.startsWith("sb_publishable_"),"Set the API URL and publishable key");
const id="11111111-1111-4111-8111-111111111111";
let count=0;
async function check(path,method,status,code,{body,origin,token,preflight}={}){
  const headers={apikey:key};
  if(origin) headers.Origin=origin;
  if(token) headers.Authorization="Bearer "+token;
  if(preflight) headers["Access-Control-Request-Method"]=preflight;
  if(body!==undefined) headers["Content-Type"]="application/json";
  const res=await fetch(base+path,{method,headers,
    body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
  assert.equal(res.status,status,method+" "+path);
  assert.match(res.headers.get("cache-control")||"",/no-store/);
  if(origin==="http://localhost:5173") assert.equal(res.headers.get("access-control-allow-origin"),origin);
  if(status!==204){
    const data=await res.json();
    if(code) assert.equal(data.code,code);
    if(path==="/time" && status===200) assert.ok(Number.isFinite(Date.parse(data.serverNow)));
    if(path==="/admin/state" && status===200) assert.ok(data.snapshot && Number.isSafeInteger(data.version));
    if(status>=400){
      assert.equal(data.details,undefined);
      assert.equal(data.hint,undefined);
      assert.equal(data.stack,undefined);
    }
  }
  count++;
}
await check("/time","GET",200);
for(const [path,method] of [
  ["/admin/state","GET"],["/admin/participants/import","POST"],["/admin/participants/"+id,"PATCH"],["/admin/participants/"+id,"DELETE"],
  ["/admin/rules","POST"],["/admin/rules/"+id,"PATCH"],["/admin/reset","POST"],["/start","POST"],["/draw","POST"],
  ["/reveal","POST"],["/confirm","POST"],["/complete","POST"]
]) await check(path,method,401,"UNAUTHENTICATED",method==="GET"?{}:{body:{}});
await check("/reveal","POST",401,"UNAUTHENTICATED",{token:"aaa.bbb.ccc",body:{pair_id:id,target:"both"}});
await check("/admin/state","GET",401,"UNAUTHENTICATED",{token:key});
await check("/time","GET",403,"FORBIDDEN",{origin:"https://untrusted.invalid"});
await check("/missing","GET",404,"NOT_FOUND");
await check("/draw","GET",405,"METHOD_NOT_ALLOWED");
await check("/draw","OPTIONS",204,undefined,{origin:"http://localhost:5173",preflight:"POST"});
await check("/admin/participants/"+id,"OPTIONS",204,undefined,{origin:"http://localhost:5173",preflight:"DELETE"});
await check("/time","GET",200,undefined,{origin:"http://localhost:5173"});
if(process.env.PAIRING_NON_HOST_JWT){
  await check("/admin/state","GET",403,"FORBIDDEN",{token:process.env.PAIRING_NON_HOST_JWT});
  await check("/admin/participants/"+id,"DELETE",403,"FORBIDDEN",{token:process.env.PAIRING_NON_HOST_JWT,body:{expected_version:0}});
  await check("/admin/reset","POST",403,"FORBIDDEN",{token:process.env.PAIRING_NON_HOST_JWT,body:{expected_version:0,confirmation:"RESET"}});
}
if(process.env.PAIRING_HOST_JWT){
  const token=process.env.PAIRING_HOST_JWT;
  await check("/admin/state","GET",200,undefined,{token});
  // Strict input validation prevents any mutation in these probes.
  await check("/draw","POST",400,"INVALID_INPUT",{token,body:{request_id:id,expected_version:0,actor_id:id}});
  await check("/reveal","POST",400,"INVALID_INPUT",{token,body:{pair_id:id,target:"bad"}});
  await check("/admin/participants/import","POST",400,"INVALID_INPUT",{token,body:{rows:[]}});
  await check("/admin/participants/"+id,"DELETE",400,"INVALID_INPUT",{token,body:{expected_version:-1}});
  await check("/admin/reset","POST",400,"INVALID_INPUT",{token,body:{expected_version:0,confirmation:"NO"}});
}
console.log("PASS:",count,"HTTP probes");
