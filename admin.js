import {supabase,participantAvatarUrl} from './services/supabase.js';
import {pairingApi} from './services/pairing-api.js';
import {validateName,csvCandidates,pasteCandidates,buildPreview,ruleConflict,historyCsv,counts,normalizeAvatarCrop} from './admin-utils.js';

// Owner-requested unlock. This enables Start/Complete but does not certify end-to-end Realtime acceptance.
const STAGE_LIVE_READY=true;
const $=id=>document.getElementById(id);
const all=s=>[...document.querySelectorAll(s)];
let state=null,pendingImport=null,busy=false,online=false,channel=null,epoch=0,sessionId=null,refreshing=false,queued=false,ruleDraftId=null;
function notice(message,error=false){const e=$('notice');e.textContent=message;e.dataset.error=String(error);e.hidden=!message;}
function connection(text,ok=false){$('connection').textContent=text;$('connection').dataset.ok=String(ok);}
function cell(row,text){const td=document.createElement('td');td.textContent=String(text??'');row.append(td);return td;}
function button(td,label,handler,variant='secondary'){const b=document.createElement('button');b.type='button';b.className=variant;b.textContent=label;b.onclick=handler;b.disabled=busy||!online;td.append(b);}
function empty(body,cols,message){const r=document.createElement('tr'),td=cell(r,message);td.colSpan=cols;td.className='empty';body.replaceChildren(r);}
const genderName=g=>g==='male'?'Nam':'Nữ';
const statusName=s=>({draft:'CHUẨN BỊ',active:'ĐANG DIỄN RA',completed:'HOÀN TẤT',available:'Chờ ghép',withdrawn:'Đã rút lui',matched:'Đã ghép'})[s]||s;
const draft=()=>state?.snapshot.eventStatus==='draft';
const canWrite=()=>Boolean(state&&online&&!busy&&!refreshing);
const shortId=id=>id.slice(0,8);
const AVATAR_BUCKET='participant-avatars';
function createAvatarEditor(prefix,allowRemove=false){
 const el=name=>$(prefix+'-avatar-'+name);
 const fileInput=el('file'),tools=el('tools'),image=el('preview');
 const dropzone=el('dropzone'),dropStatus=el('dropzone-status');
 const scaleInput=el('scale'),xInput=el('x'),yInput=el('y');
 const scaleValue=el('scale-value'),xValue=el('x-value'),yValue=el('y-value');
 const resetButton=el('reset'),removeButton=allowRemove?el('remove'):null;
 let selectedFile=null,objectUrl=null,existingPath=null,removed=false,baseline={scale:1,offsetX:0,offsetY:0};
 const crop=()=>normalizeAvatarCrop({scale:scaleInput.value,offsetX:xInput.value,offsetY:yInput.value});
 function update(){
  const c=crop();
  image.style.setProperty('--avatar-scale',String(c.scale));
  image.style.setProperty('--avatar-x',c.offsetX+'%');
  image.style.setProperty('--avatar-y',c.offsetY+'%');
  scaleValue.textContent=c.scale.toFixed(2)+'×';
  xValue.textContent=(c.offsetX>0?'+':'')+c.offsetX+'%';
  yValue.textContent=(c.offsetY>0?'+':'')+c.offsetY+'%';
 }
 function setValues(value={}){
  const c=normalizeAvatarCrop(value);
  scaleInput.value=String(c.scale);xInput.value=String(c.offsetX);yInput.value=String(c.offsetY);update();
 }
 function releaseUrl(){if(objectUrl){URL.revokeObjectURL(objectUrl);objectUrl=null;}}
 function showPreview(url){
  if(url){image.src=url;tools.hidden=false;}
  else{image.removeAttribute('src');tools.hidden=true;}
  update();
 }
 function setDropStatus(message){if(dropStatus)dropStatus.textContent=message;}
 function reset(){
  releaseUrl();selectedFile=null;existingPath=null;removed=false;fileInput.value='';
  if(dropzone)dropzone.classList.remove('is-dragover');
  setDropStatus('Chưa chọn ảnh');
  baseline={scale:1,offsetX:0,offsetY:0};setValues(baseline);showPreview(null);
  if(removeButton)removeButton.hidden=true;
 }
 function setExisting(path,value={}){
  releaseUrl();selectedFile=null;removed=false;existingPath=path||null;fileInput.value='';
  if(dropzone)dropzone.classList.remove('is-dragover');
  setDropStatus(existingPath?'Đã có avatar. Thả ảnh mới hoặc chọn file để thay thế.':'Chưa chọn ảnh');
  baseline=normalizeAvatarCrop(value);setValues(baseline);
  showPreview(existingPath?participantAvatarUrl(existingPath):null);
  if(removeButton)removeButton.hidden=!existingPath;
 }
 function chooseFile(chosen){
  if(!chosen)return false;
  if(!['image/jpeg','image/png','image/webp'].includes(chosen.type)){
   notice('Chỉ chấp nhận ảnh JPG, PNG hoặc WebP.',true);fileInput.value='';return false;
  }
  if(chosen.size>10*1024*1024){
   notice('Ảnh đầu vào không được vượt quá 10 MB.',true);fileInput.value='';return false;
  }
  releaseUrl();selectedFile=chosen;removed=false;objectUrl=URL.createObjectURL(chosen);showPreview(objectUrl);
  setDropStatus('Đã chọn: '+chosen.name);
  if(removeButton)removeButton.hidden=!existingPath;
  controls();return true;
 }
 fileInput.addEventListener('change',()=>chooseFile(fileInput.files?.[0]));
 if(dropzone){
  for(const type of ['dragenter','dragover'])dropzone.addEventListener(type,event=>{
   event.preventDefault();event.stopPropagation();
   if(event.dataTransfer)event.dataTransfer.dropEffect='copy';
   dropzone.classList.add('is-dragover');
  });
  dropzone.addEventListener('dragleave',event=>{
   event.preventDefault();event.stopPropagation();
   if(!dropzone.contains(event.relatedTarget))dropzone.classList.remove('is-dragover');
  });
  dropzone.addEventListener('drop',event=>{
   event.preventDefault();event.stopPropagation();dropzone.classList.remove('is-dragover');
   const files=[...(event.dataTransfer?.files||[])];
   if(files.length!==1){notice(files.length?'Mỗi lần chỉ kéo thả một ảnh avatar.':'Không tìm thấy file ảnh được thả.',true);return;}
   const file=files[0];
   try{const transfer=new DataTransfer();transfer.items.add(file);fileInput.files=transfer.files;}catch{}
   chooseFile(file);
  });
 }
 for(const input of [scaleInput,xInput,yInput])input.addEventListener('input',()=>{update();controls();});
 resetButton.addEventListener('click',()=>{setValues({scale:1,offsetX:0,offsetY:0});controls();});
 if(removeButton)removeButton.addEventListener('click',()=>{
  if(!existingPath)return;
  selectedFile=null;fileInput.value='';removed=true;showPreview(null);removeButton.hidden=true;controls();
 });
 return {
  reset,setExisting,
  get file(){return selectedFile;},
  get path(){return removed?null:existingPath;},
  get removed(){return removed;},
  get crop(){return crop();},
  get changed(){const c=crop();return !!selectedFile||removed||c.scale!==baseline.scale||c.offsetX!==baseline.offsetX||c.offsetY!==baseline.offsetY;}
 };
}
const pasteAvatarEditor=createAvatarEditor('paste');
const editAvatarEditor=createAvatarEditor('edit',true);
function clearPendingImport(){pendingImport=null;}
function clearRule(){ruleDraftId=null;$('rule-id').value='';$('rule-enabled').checked=true;$('rule-male').value='';$('rule-female').value='';renderRuleConflict();}
function clearPrivate(){
 state=null;clearPendingImport();clearRule();pasteAvatarEditor.reset();editAvatarEditor.reset();for(const id of ['paste-names','csv-file','search','edit-name','edit-id'])$(id).value='';
 if($('edit-dialog').open)$('edit-dialog').close();
 if($('reset-dialog').open)$('reset-dialog').close();$('reset-phrase').value='';$('reset-ack').checked=false;
 if($('players-reset-dialog').open)$('players-reset-dialog').close();$('players-reset-phrase').value='';$('players-reset-ack').checked=false;
 for(const id of ['roster-rows','rule-rows','result-rows','rule-male','rule-female'])$(id).replaceChildren();
 for(const id of ['consent','rules-disclosed'])$(id).checked=false;
 $('admin').hidden=true;
}
function download(filename,content){const url=URL.createObjectURL(new Blob([content],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function apply(data){
 if(!data||!data.snapshot||!Number.isSafeInteger(data.version)||data.version!==data.snapshot.version)throw Error('Snapshot không hợp lệ.');
 if(state&&data.version<state.version)return;
 if(data.snapshot.eventStatus==='draft'&&(!Array.isArray(data.participants)||!Array.isArray(data.rules)))throw Error('Thiếu dữ liệu quản trị.');
 const previousStatus=state?.snapshot.eventStatus;
 const changed=!state||data.version!==state.version;
 state={snapshot:data.snapshot,version:data.version,participants:data.participants||[],rules:data.rules||[]};
 if(draft()&&previousStatus&&previousStatus!=='draft'){clearRule();clearPendingImport();$('search').value='';$('gender-filter').value='all';$('status-filter').value='all';}
 if(!draft()){clearPendingImport();clearRule();pasteAvatarEditor.reset();$('paste-names').value='';$('csv-file').value='';if($('edit-dialog').open)$('edit-dialog').close();}
 if(changed)render();else controls();
}
function validRules(){
 return state.rules.every(r=>!r.enabled||(state.participants.some(p=>p.id===r.male_id&&p.gender==='male'&&p.status==='available')&&state.participants.some(p=>p.id===r.female_id&&p.gender==='female'&&p.status==='available')&&!ruleConflict(state.rules,r.id,r.male_id,r.female_id)));
}
function render(){
 const s=state.snapshot,c=counts(state);
 $('event-status').textContent=statusName(s.eventStatus);$('version').textContent='Snapshot version '+state.version;
 $('count-m').textContent=c.m;$('count-f').textContent=c.f;$('count-pairs').textContent=s.history.length;$('count-extra').textContent=c.remaining;
 $('roster-lock').textContent=draft()?'Có thể sửa hoặc xóa từng người trước khi bắt đầu; xóa người sẽ xóa chỉ định liên quan. Tên trùng vẫn có ID riêng.':'Danh sách đã khóa. Hiển thị người chưa ghép từ snapshot công khai.';
 $('import-area').hidden=!draft();$('status-filter').disabled=!draft();$('rules-lock').textContent=draft()?'':'Quy tắc đã khóa; API không trả mapping sau start.';$('rule-form').hidden=!draft();
 $('event-summary').textContent=c.m+' nam / '+c.f+' nữ còn lại · '+c.possible+' cặp tối đa · '+c.remaining+' người dư dự kiến.';
 $('rule-validation').textContent=draft()?(validRules()?state.rules.filter(r=>r.enabled).length+' chỉ định active; không phát hiện rule lỗi.':'Có rule không hợp lệ.'):'Chỉ định đã khóa.';
 const r=s.round;$('pending-status').textContent=r&&r.status==='pending'?'Lượt '+r.number+' đang chờ xác nhận · Nam: '+(r.male.player?'đã có lệnh mở':'úp')+' · Nữ: '+(r.female.player?'đã có lệnh mở':'úp'):'Không có lượt pending.';
 $('start-area').hidden=!draft();$('complete-area').hidden=s.eventStatus!=='active';$('players-reset-area').hidden=s.eventStatus!=='completed';$('reset-area').hidden=!['draft','completed'].includes(s.eventStatus);
 renderRoster();renderRules();renderResults();controls();
}
function controls(){
 if(!state)return;
 const w=canWrite(),d=draft(),s=state.snapshot,c=counts(state);
 for(const el of all('#import-area button,#import-area input,#import-area select,#import-area textarea,#rule-form button,#rule-form input,#rule-form select'))el.disabled=!w||!d;
 $('paste-save').disabled=!w||!d||!$('paste-names').value.trim();
  $('csv-save').disabled=!w||!d||!$('csv-file').files.length;
 $('start').disabled=!STAGE_LIVE_READY||!w||!d||!c.m||!c.f||!validRules()||!$('consent').checked||!$('rules-disclosed').checked;
 $('start-lock').hidden=STAGE_LIVE_READY;
 $('complete').disabled=!STAGE_LIVE_READY||!w||s.eventStatus!=='active';
 const resetAllowed=['draft','completed'].includes(s.eventStatus);
 $('reset-open').disabled=!w||!resetAllowed;
 $('reset-confirm').disabled=!w||!resetAllowed||$('reset-phrase').value!=='RESET'||!$('reset-ack').checked;
 const playersResetAllowed=s.eventStatus==='completed';
 $('players-reset-open').disabled=!w||!playersResetAllowed;
 $('players-reset-confirm').disabled=!w||!playersResetAllowed||$('players-reset-phrase').value!=='RESET'||!$('players-reset-ack').checked;
 $('export').disabled=!s.history.length;$('refresh').disabled=busy||refreshing;$('logout').disabled=busy;
 for(const el of all('#edit-form input,#edit-form select,#edit-form button:not(#edit-cancel)'))el.disabled=!w||!d;
 $('edit-form').querySelector('button[type=submit]').disabled=!w||!d;$('edit-cancel').disabled=busy;
 renderRuleConflict();for(const b of all('#roster-rows button,#rule-rows button'))b.disabled=!w||!d;
}
function renderRoster(){
 const body=$('roster-rows'),s=state.snapshot,list=draft()?state.participants:[...s.roster.male.map(p=>({id:p.id,display_name:p.name,gender:'male',status:'available'})),...s.roster.female.map(p=>({id:p.id,display_name:p.name,gender:'female',status:'available'}))];
 const q=$('search').value.trim().toLocaleLowerCase('vi'),g=$('gender-filter').value,st=draft()?$('status-filter').value:'all';
 const rows=list.filter(p=>(g==='all'||p.gender===g)&&(st==='all'||p.status===st)&&(!q||p.display_name.toLocaleLowerCase('vi').includes(q)||p.id.includes(q)));
 body.replaceChildren();if(!rows.length){empty(body,5,'Không có người phù hợp.');return;}
 for(const p of rows){const r=document.createElement('tr'),t=cell(r,p.display_name),sub=document.createElement('span');sub.className='sub';sub.textContent=shortId(p.id);t.append(sub);cell(r,genderName(p.gender));cell(r,statusName(p.status));const avatarCell=cell(r,'');const avatarKnown=p.avatar_path===null||typeof p.avatar_path==='string';const hasAvatar=typeof p.avatar_path==='string'&&p.avatar_path.length>0;const avatarFlag=document.createElement('span');avatarFlag.className='avatar-flag';avatarFlag.dataset.present=String(hasAvatar);avatarFlag.textContent=avatarKnown?String(hasAvatar).toUpperCase():'—';avatarFlag.setAttribute('aria-label',avatarKnown?(hasAvatar?'Đã có avatar':'Chưa có avatar'):'Không có dữ liệu avatar ở trạng thái này');avatarCell.append(avatarFlag);const a=cell(r,'');if(draft()){button(a,'Sửa',()=>openEdit(p));button(a,'Xóa',()=>deleteParticipant(p),'danger');}else a.textContent='Đã khóa';body.append(r);}
}
function fillSelect(el,list,selected){
 const first=document.createElement('option');first.value='';first.textContent='Chọn người';el.replaceChildren(first);
 for(const p of list){const o=document.createElement('option');o.value=p.id;o.textContent=p.display_name+' ['+shortId(p.id)+']'+(p.status==='withdrawn'?' — rút lui':'');el.append(o);}
 if(list.some(p=>p.id===selected))el.value=selected;
}
function selectPool(g,id){return state.participants.filter(p=>p.gender===g&&(p.status==='available'||p.id===id));}
function renderRules(){
 const body=$('rule-rows');body.replaceChildren();const male=$('rule-male').value,female=$('rule-female').value;
 const names=new Map(state.participants.map(p=>[p.id,p.display_name+' ['+shortId(p.id)+']']));
 if(draft()){fillSelect($('rule-male'),selectPool('male',male),male);fillSelect($('rule-female'),selectPool('female',female),female);}
 if(!state.rules.length){empty(body,4,draft()?'Chưa có chỉ định.':'Không công bố mapping sau start.');return;}
 for(const rule of state.rules){const r=document.createElement('tr');cell(r,names.get(rule.male_id)||'Không tồn tại');cell(r,names.get(rule.female_id)||'Không tồn tại');cell(r,rule.enabled?'Đang bật':'Đã tắt');const a=cell(r,'');
 button(a,'Sửa',()=>{ruleDraftId=rule.id;$('rule-id').value=rule.id;$('rule-enabled').checked=rule.enabled;fillSelect($('rule-male'),selectPool('male',rule.male_id),rule.male_id);fillSelect($('rule-female'),selectPool('female',rule.female_id),rule.female_id);renderRuleConflict();});
 if(rule.enabled)button(a,'Tắt',()=>{if(confirm('Tắt chỉ định này?'))void mutate('/admin/rules/'+rule.id,'PATCH',{male_id:rule.male_id,female_id:rule.female_id,enabled:false},'Đã tắt chỉ định.');});body.append(r);}
}
function renderRuleConflict(){
 if(!state||!draft())return;const m=$('rule-male').value,f=$('rule-female').value,enabled=$('rule-enabled').checked;
 const conflict=ruleConflict(state.rules,ruleDraftId,m,f,enabled),invalid=enabled&&(!state.participants.some(p=>p.id===m&&p.status==='available'&&p.gender==='male')||!state.participants.some(p=>p.id===f&&p.status==='available'&&p.gender==='female'));
 $('rule-conflict').textContent=conflict?'Một trong hai người đã có chỉ định active.':m&&f&&invalid?'Người tham gia không còn khả dụng.':'';
 $('rule-save').disabled=!canWrite()||!m||!f||conflict||invalid;
}
function renderResults(){
 const body=$('result-rows'),history=state.snapshot.history;body.replaceChildren();if(!history.length){empty(body,4,'Chưa có cặp được xác nhận.');return;}
 for(const p of history){const r=document.createElement('tr');cell(r,p.number);cell(r,p.male.name);cell(r,p.female.name);cell(r,new Date(p.confirmedAt).toLocaleString('vi-VN'));body.append(r);}
}
async function saveImport(candidates,sourceKey,clearForm,avatar=null){
 if(!draft()||!canWrite())return;
 try{
  if(!pendingImport||pendingImport.sourceKey!==sourceKey){
   const next=buildPreview(candidates,state.participants);
   if(next.errors.length)throw Error(next.errors.join(' '));
   if(!next.rows.length)throw Error('Không có tên hợp lệ để lưu.');
   pendingImport={sourceKey,rows:next.rows,warnings:next.warnings};
  }
  const batch=pendingImport,duplicates=batch.warnings.length,avatarFile=avatar?.file||null;
  if(avatarFile&&batch.rows.length!==1)throw Error('Một ảnh chỉ áp dụng cho đúng một người. Hãy nhập một tên hoặc lưu danh sách trước rồi dùng nút Sửa cho từng người.');
  const message='Đã lưu '+batch.rows.length+' người vào database.'+(duplicates?' Có '+duplicates+' tên trùng; mỗi người vẫn được lưu với ID riêng.':'');
  if(await mutate('/admin/participants/import','POST',{rows:batch.rows},message)){
   if(avatarFile){
    const saved=await persistAvatar(batch.rows[0].id,{file:avatarFile,path:null,crop:avatar.crop,oldPath:null});
    if(!saved)return;
   }
   pendingImport=null;clearForm();controls();
  }
 }catch(err){notice(err.message,true);}
}
function openEdit(p){
 if(!canWrite()||!draft())return;
 $('edit-id').value=p.id;$('edit-name').value=p.display_name;$('edit-gender').value=p.gender;$('edit-status').value=p.status;$('edit-error').textContent='';
 editAvatarEditor.setExisting(p.avatar_path,{scale:p.avatar_scale??1,offsetX:p.avatar_offset_x??0,offsetY:p.avatar_offset_y??0});
 $('edit-dialog').showModal();
}
async function compressAvatar(file){
 if(!file||!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('Chỉ chấp nhận ảnh JPG, PNG hoặc WebP.');
 if(file.size>10*1024*1024)throw Error('Ảnh đầu vào không được vượt quá 10 MB.');
 let bitmap;
 try{bitmap=await createImageBitmap(file);}catch{throw Error('Không đọc được ảnh. Hãy chọn file JPG, PNG hoặc WebP hợp lệ.');}
 try{
  for(const maxSide of [1024,768,512]){
   const ratio=Math.min(1,maxSide/Math.max(bitmap.width,bitmap.height));
   const canvas=document.createElement('canvas');
   canvas.width=Math.max(1,Math.round(bitmap.width*ratio));canvas.height=Math.max(1,Math.round(bitmap.height*ratio));
   const context=canvas.getContext('2d');if(!context)throw Error('Trình duyệt không hỗ trợ xử lý ảnh.');
   context.drawImage(bitmap,0,0,canvas.width,canvas.height);
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',0.82));
   if(blob?.type==='image/webp'&&blob.size<=2*1024*1024)return blob;
  }
 }finally{bitmap.close?.();}
 throw Error('Không thể nén ảnh về WebP dưới 2 MB.');
}
async function persistAvatar(id,{file=null,path=null,crop={scale:1,offsetX:0,offsetY:0},oldPath=null}={}){
 if(!canWrite()||!draft())return false;
 const e=epoch;busy=true;controls();notice('');
 try{
  let avatarPath=path;
  if(file){
   const blob=await compressAvatar(file);
   avatarPath='participants/'+id+'/avatar.webp';
   const {error}=await supabase.storage.from(AVATAR_BUCKET).upload(avatarPath,blob,{cacheControl:'60',contentType:'image/webp',upsert:true});
   if(error)throw Error(error.message||'Không tải được avatar lên Supabase Storage.');
  }
  const c=avatarPath?normalizeAvatarCrop(crop):{scale:1,offsetX:0,offsetY:0};
  const data=await pairingApi('/admin/participants/'+id+'/avatar',{method:'PATCH',body:{
   avatar_path:avatarPath,avatar_scale:c.scale,avatar_offset_x:c.offsetX,avatar_offset_y:c.offsetY
  }});
  if(e!==epoch)return false;
  apply(data);
  let cleanupWarning='';
  if(oldPath&&oldPath!==avatarPath){
   const {error}=await supabase.storage.from(AVATAR_BUCKET).remove([oldPath]);
   if(error)cleanupWarning=' Ảnh cũ chưa được xóa khỏi Storage.';
  }
  notice('Đã lưu avatar và căn chỉnh.'+cleanupWarning,Boolean(cleanupWarning));
  return true;
 }catch(err){
  if(e!==epoch)return false;
  notice(err.message||'Không thể lưu avatar.',true);
  if(err.status===401||err.status===403){leaveSession(err.message);await supabase.auth.signOut({scope:'local'}).catch(()=>{});}
  else if(err.status===409||err.status===503){online=false;queued=true;connection('Cần đồng bộ lại');}
  return false;
 }finally{
  if(e===epoch){busy=false;controls();if(queued){queued=false;queueMicrotask(refresh);}}
 }
}
async function removeAvatarFiles(paths){
 const unique=[...new Set(paths.filter(path=>typeof path==='string'&&path.startsWith('participants/')))];
 for(let i=0;i<unique.length;i+=100){
  const {error}=await supabase.storage.from(AVATAR_BUCKET).remove(unique.slice(i,i+100));
  if(error)throw error;
 }
}
async function deleteParticipant(p){
 if(!canWrite()||!draft())return;
 const linkedRules=state.rules.filter(rule=>rule.male_id===p.id||rule.female_id===p.id).length;
 const extra=linkedRules?'\n'+linkedRules+' chỉ định liên quan cũng sẽ bị xóa.':'';
 if(!confirm('Xóa '+p.display_name+' khỏi danh sách?'+extra+'\nKhông thể hoàn tác.'))return;
 const ok=await mutate('/admin/participants/'+p.id,'DELETE',{expected_version:state.version},'Đã xóa '+p.display_name+(linkedRules?' và '+linkedRules+' chỉ định liên quan':'')+'.');
 if(ok){
  if(p.avatar_path){const {error}=await supabase.storage.from(AVATAR_BUCKET).remove([p.avatar_path]);if(error)notice('Đã xóa người tham gia nhưng ảnh avatar cũ chưa được xóa khỏi Storage.',true);}
  clearRule();renderRules();controls();
 }
}
function leaveSession(message=''){
 epoch++;sessionId=null;online=false;busy=false;refreshing=false;queued=false;
 if(channel){supabase?.removeChannel(channel).catch(()=>{});channel=null;}clearPrivate();$('logout').hidden=true;$('login-panel').hidden=false;connection('Chưa đăng nhập');if(message)notice(message,true);
}
async function refresh(){
 if(!sessionId)return;if(busy||refreshing){queued=true;return;}
 const e=epoch;refreshing=true;controls();
 try{const data=await pairingApi('/admin/state');if(e!==epoch)return;online=true;apply(data);$('login-panel').hidden=true;$('admin').hidden=false;$('logout').hidden=false;connection(channel?.state==='joined'?'Realtime đã kết nối':'API đã kết nối',true);}
 catch(err){if(e!==epoch)return;online=false;connection('Mất đồng bộ');if(err.status===401||err.status===403){leaveSession(err.message);await supabase.auth.signOut({scope:'local'}).catch(()=>{});}else{notice(err.message,true);$('logout').hidden=false;}}
 finally{if(e===epoch){refreshing=false;controls();if(queued){queued=false;queueMicrotask(refresh);}}}
}
async function mutate(path,method,body,message){
 if(!canWrite())return false;const e=epoch;busy=true;controls();notice('');
 try{const data=await pairingApi(path,{method,body});if(e!==epoch)return false;apply(data);notice(message);return true;}
 catch(err){if(e!==epoch)return false;notice(err.message,true);if($('edit-dialog').open)$('edit-error').textContent=err.message;
 if(err.status===401||err.status===403){leaveSession(err.message);await supabase.auth.signOut({scope:'local'}).catch(()=>{});}else if(err.status===409||err.status===503){online=false;queued=true;connection('Cần đồng bộ lại');}return false;}
 finally{if(e===epoch){busy=false;controls();if(queued){queued=false;setTimeout(refresh,0);}}}
}
function connectSession(session){
 if(!session){leaveSession();return;}if(sessionId===session.user.id)return;
 leaveSession();sessionId=session.user.id;const e=epoch;$('logout').hidden=false;connection('Đang xác minh Host');void refresh();
 channel=supabase.channel('admin-live-state').on('postgres_changes',{event:'UPDATE',schema:'public',table:'live_state',filter:'id=eq.1'},payload=>{if(e!==epoch)return;const v=payload.new?.version;if(!state||!Number.isSafeInteger(v)||v>state.version)void refresh();}).subscribe(status=>{
 if(e!==epoch)return;if(status==='SUBSCRIBED'){connection('Đang đồng bộ');void refresh();}
 else if(['CHANNEL_ERROR','TIMED_OUT','CLOSED'].includes(status)){online=false;connection('Realtime gián đoạn');controls();if(document.visibilityState==='visible')void refresh();}
 });
}
all('[data-tab]').forEach(b=>b.addEventListener('click',()=>{all('[data-tab]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));all('.tab-page').forEach(p=>p.hidden=p.id!=='tab-'+b.dataset.tab);}));
$('login-form').addEventListener('submit',async e=>{e.preventDefault();if(!supabase)return;const btn=e.target.querySelector('button');btn.disabled=true;notice('');
 try{const {data,error}=await supabase.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});if(error||!data.session)throw Error('Đăng nhập thất bại. Kiểm tra email và mật khẩu.');connectSession(data.session);}
 catch(err){notice(err.message||'Đăng nhập thất bại.',true);}finally{$('password').value='';btn.disabled=false;}
});
$('logout').addEventListener('click',async()=>{if(!supabase||busy)return;leaveSession();try{const {error}=await supabase.auth.signOut();if(error)throw error;notice('Đã đăng xuất.');}catch{await supabase.auth.signOut({scope:'local'}).catch(()=>{});notice('Đã đóng phiên trên giao diện; chưa xác nhận logout từ server.',true);}});
$('refresh').addEventListener('click',refresh);
for(const id of ['search','gender-filter','status-filter'])$(id).addEventListener('input',()=>{if(state)renderRoster();});
$('paste-form').addEventListener('submit',async e=>{
 e.preventDefault();const gender=$('paste-gender').value,raw=$('paste-names').value;
 await saveImport(pasteCandidates(raw,gender),'paste:'+gender+':'+raw,()=>{$('paste-names').value='';pasteAvatarEditor.reset();},{file:pasteAvatarEditor.file,crop:pasteAvatarEditor.crop});
});
$('csv-form').addEventListener('submit',async e=>{
 e.preventDefault();const f=$('csv-file').files[0],token=epoch;if(!f)return;
 try{
  if(f.size>256*1024)throw Error('File vượt 256 KiB.');
  const input=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer());
  if(token!==epoch)return;
  await saveImport(csvCandidates(input),'csv:'+input,()=>{$('csv-file').value='';});
 }catch(err){if(token===epoch)notice(err.message,true);}
});
$('paste-names').addEventListener('input',controls);
$('paste-gender').addEventListener('change',controls);
$('csv-file').addEventListener('change',controls);
$('csv-template').addEventListener('click',()=>download('mau-nguoi-tham-gia.csv','\uFEFFdisplay_name,gender\r\nNam demo,male\r\nNữ demo,female\r\n'));
$('edit-cancel').addEventListener('click',()=>$('edit-dialog').close());
$('edit-form').addEventListener('submit',async e=>{
 e.preventDefault();
 try{
  $('edit-error').textContent='';
  const id=$('edit-id').value,current=state.participants.find(p=>p.id===id),oldPath=current?.avatar_path||null;
  const body={display_name:validateName($('edit-name').value),gender:$('edit-gender').value,status:$('edit-status').value};
  if(await mutate('/admin/participants/'+id,'PATCH',body,'Đã cập nhật người tham gia.')){
   if(editAvatarEditor.changed){
    const saved=await persistAvatar(id,{file:editAvatarEditor.file,path:editAvatarEditor.removed?null:oldPath,crop:editAvatarEditor.crop,oldPath});
    if(!saved)return;
   }
   $('edit-dialog').close();
  }
 }catch(err){$('edit-error').textContent=err.message;}
});
$('edit-dialog').addEventListener('close',()=>editAvatarEditor.reset());
for(const id of ['rule-male','rule-female','rule-enabled'])$(id).addEventListener('change',renderRuleConflict);
$('rule-reset').addEventListener('click',()=>{clearRule();renderRules();});
$('rule-form').addEventListener('submit',async e=>{e.preventDefault();if($('rule-save').disabled)return;const existing=Boolean($('rule-id').value),id=$('rule-id').value||ruleDraftId||crypto.randomUUID();ruleDraftId=id;const body={male_id:$('rule-male').value,female_id:$('rule-female').value,enabled:$('rule-enabled').checked};if(await mutate(existing?'/admin/rules/'+id:'/admin/rules',existing?'PATCH':'POST',existing?body:{id,...body},'Đã lưu chỉ định.')){clearRule();renderRules();controls();}});
for(const id of ['consent','rules-disclosed'])$(id).addEventListener('change',controls);
$('start').addEventListener('click',()=>{if(!STAGE_LIVE_READY||$('start').disabled||!confirm('Bắt đầu sự kiện thật? Danh sách và chỉ định sẽ bị khóa.'))return;void mutate('/start','POST',{expected_version:state.version},'Đã bắt đầu sự kiện.');});
$('complete').addEventListener('click',()=>{if(!STAGE_LIVE_READY||$('complete').disabled)return;const pending=state.snapshot.round?.status==='pending';const message=pending?'Kết thúc sự kiện ngay? Lượt đang chờ sẽ bị hủy; hai người đang được giữ chỗ sẽ trở về danh sách chưa ghép. Các cặp đã xác nhận được giữ nguyên. Sau khi kết thúc, Host có thể reset trạng thái người chơi để chuẩn bị lượt mới.':'Kết thúc sự kiện ngay? Người chưa ghép sẽ được giữ trong danh sách. Các cặp đã xác nhận được giữ nguyên. Sau khi kết thúc, Host có thể reset trạng thái người chơi để chuẩn bị lượt mới.';if(!confirm(message))return;void mutate('/complete','POST',{expected_version:state.version},'Đã kết thúc sự kiện. Lượt chờ đã được hủy (nếu có); người được giữ chỗ đã trở về danh sách chưa ghép.');});
$('reset-open').addEventListener('click',()=>{if($('reset-open').disabled||!state||!['draft','completed'].includes(state.snapshot.eventStatus))return;$('reset-phrase').value='';$('reset-ack').checked=false;controls();$('reset-dialog').showModal();});
$('reset-cancel').addEventListener('click',()=>$('reset-dialog').close());
$('reset-phrase').addEventListener('input',controls);$('reset-ack').addEventListener('change',controls);
$('reset-form').addEventListener('submit',async e=>{
 e.preventDefault();if($('reset-confirm').disabled||!state||!['draft','completed'].includes(state.snapshot.eventStatus))return;
 const avatarPaths=state.participants.map(p=>p.avatar_path).filter(Boolean);
 const ok=await mutate('/admin/reset','POST',{expected_version:state.version,confirmation:'RESET'},'Đã xóa trắng danh sách nam/nữ, chỉ định và lịch sử test.');
 if(ok){
  try{await removeAvatarFiles(avatarPaths);}catch{notice('Đã xóa dữ liệu sự kiện nhưng một số file avatar chưa được xóa khỏi Storage.',true);}
  $('reset-dialog').close();$('reset-phrase').value='';$('reset-ack').checked=false;clearRule();clearPendingImport();pasteAvatarEditor.reset();editAvatarEditor.reset();$('paste-names').value='';$('csv-file').value='';$('search').value='';$('gender-filter').value='all';$('status-filter').value='all';renderRoster();renderRules();controls();
 }
});
$('players-reset-open').addEventListener('click',()=>{
 if($('players-reset-open').disabled||!state||state.snapshot.eventStatus!=='completed')return;
 $('players-reset-phrase').value='';$('players-reset-ack').checked=false;controls();$('players-reset-dialog').showModal();
});
$('players-reset-cancel').addEventListener('click',()=>$('players-reset-dialog').close());
$('players-reset-phrase').addEventListener('input',controls);$('players-reset-ack').addEventListener('change',controls);
$('players-reset-form').addEventListener('submit',async e=>{
 e.preventDefault();
 if($('players-reset-confirm').disabled||!state||state.snapshot.eventStatus!=='completed')return;
 const ok=await mutate('/admin/reset-players','POST',{expected_version:state.version,confirmation:'RESET'},
  'Đã reset trạng thái người chơi. Toàn bộ người chơi trở về Chờ ghép; danh sách, avatar và chỉ định được giữ nguyên; lịch sử ghép đôi đã được xóa.');
 if(ok){$('players-reset-dialog').close();$('players-reset-phrase').value='';$('players-reset-ack').checked=false;controls();}
});
$('export').addEventListener('click',()=>{if(state?.snapshot.history.length)download('ket-qua-xom-ngheo.csv',historyCsv(state.snapshot.history));});
window.addEventListener('online',()=>{if(sessionId)void refresh();});
window.addEventListener('offline',()=>{online=false;connection('Ngoại tuyến');controls();});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&sessionId)void refresh();});
setInterval(()=>{if(sessionId&&document.visibilityState==='visible'&&(!online||channel?.state!=='joined'))void refresh();},10000);
if(!supabase){$('config-help').hidden=false;$('login-form').querySelector('button').disabled=true;connection('Thiếu cấu hình');}
else{
 supabase.auth.onAuthStateChange((_event,session)=>{setTimeout(()=>connectSession(session),0);});
}
