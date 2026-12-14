export function validateName(value){
 const name=String(value??"").trim();
 if(!name||Array.from(name).length>80||/[\x00-\x1f\x7f]/.test(name))throw Error("Tên phải có 1–80 ký tự, không chứa ký tự điều khiển.");
 return name;
}
export function parseCsv(input){
 const s=String(input).replace(/^\uFEFF/,""),rows=[];let row=[],field="",mode="start";
 const cell=()=>{row.push(field);field="";mode="start";};const line=()=>{cell();rows.push(row);row=[];};
 for(let i=0;i<s.length;i++){
  const c=s[i];if(mode==="quoted"){if(c==='"'){if(s[i+1]==='"'){field+='"';i++;}else mode="closed";}else field+=c;continue;}
  if(c===","){cell();continue;}
  if(c==="\r"||c==="\n"){if(c==="\r"&&s[i+1]==="\n")i++;line();continue;}
  if(mode==="closed")throw Error("CSV: ký tự sau ngoặc kép đóng, dòng "+(rows.length+1));
  if(c==='"'){if(mode!=="start")throw Error("CSV: ngoặc kép sai, dòng "+(rows.length+1));mode="quoted";}
  else{field+=c;mode="plain";}
 }
 if(mode==="quoted")throw Error("CSV: thiếu ngoặc kép đóng.");
 if(row.length||field||mode!=="start")line();return rows;
}
export function csvCandidates(input){
 const rows=parseCsv(input),h=rows.shift();
 if(!h||h.length!==2||!h.includes("display_name")||!h.includes("gender"))throw Error("CSV cần đúng hai cột display_name,gender.");
 return rows.map((r,i)=>({name:r[h.indexOf("display_name")],gender:r[h.indexOf("gender")],line:i+2,shape:r.length===2}));
}
export function pasteCandidates(input,gender){return String(input).split(/\r\n|\n|\r/).map((name,i)=>({name,gender,line:i+1,shape:true})).filter((r,i,a)=>!(i===a.length-1&&!r.name.trim()));}
export function buildPreview(candidates,existing=[],newId=()=>crypto.randomUUID()){
 if(candidates.length<1||candidates.length>500)throw Error("Mỗi lần nhập cần 1–500 dòng.");
 const norm=s=>s.trim().toLocaleLowerCase("vi"),seen=new Set(existing.map(p=>p.gender+"|"+norm(p.display_name))),rows=[],errors=[],warnings=[];
 for(const r of candidates){try{if(!r.shape)throw Error("Sai số cột.");const display_name=validateName(r.name);
 if(!["male","female"].includes(r.gender))throw Error("Giới tính phải là male hoặc female.");
 const k=r.gender+"|"+norm(display_name);if(seen.has(k))warnings.push("Dòng "+r.line+": trùng tên "+display_name+" — vẫn tạo ID riêng.");
 seen.add(k);rows.push({id:newId(),display_name,gender:r.gender});}catch(e){errors.push("Dòng "+r.line+": "+e.message);}}
 return {rows,errors,warnings};
}
export function ruleConflict(rules,id,male,female,enabled=true){return enabled&&rules.some(r=>r.enabled&&r.id!==id&&(r.male_id===male||r.female_id===female));}
export function csvCell(value){let s=String(value??"");if(/^[\s\uFEFF]*[=+\-@]/u.test(s)||/^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}
export function historyCsv(history){return "\uFEFF"+[["round","male","female","confirmed_at"],...history.map(p=>[p.number,p.male.name,p.female.name,p.confirmedAt])].map(row=>row.map(csvCell).join(",")).join("\r\n");}
export function counts(state){const s=state.snapshot,draft=s.eventStatus==="draft",m=draft?state.participants.filter(p=>p.gender==="male"&&p.status==="available").length:s.roster.male.length,f=draft?state.participants.filter(p=>p.gender==="female"&&p.status==="available").length:s.roster.female.length;return {m,f,remaining:Math.abs(m-f),possible:Math.min(m,f)};}

export function normalizeAvatarCrop({scale=1,offsetX=0,offsetY=0}={}) {
 const finite=(value,fallback)=>Number.isFinite(Number(value))?Number(value):fallback;
 return {
  scale:Math.min(3,Math.max(1,finite(scale,1))),
  offsetX:Math.min(50,Math.max(-50,finite(offsetX,0))),
  offsetY:Math.min(50,Math.max(-50,finite(offsetY,0)))
 };
}
