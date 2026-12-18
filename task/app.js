const modal=document.getElementById('modal');
let editorType='', editorMode='edit', editorFields=[];
const byId=id=>document.getElementById(id);
byId('noteSpaceSelect').addEventListener('change',()=>{byId('spaceId').value=byId('noteSpaceSelect').value;});
function setEditorMode(edit){
 editorMode=edit?'edit':'view';
 ['titleLabel','descriptionLabel','contentLabel','dateLabel','endDateLabel','locationLabel','statusLabel'].forEach(id=>byId(id).hidden=!edit||!editorFields.includes(id));
 byId('readContent').hidden=edit;
 byId('saveButton').hidden=!edit;
 byId('editButton').hidden=edit;
 byId('cancelButton').textContent=edit?'キャンセル':'閉じる';
 byId('deleteButton').hidden=!edit||!byId('id').value;
 byId('noteSpaceSelect').disabled=!edit||!!byId('id').value;
 byId('editButton').hidden=edit||modal.dataset.canEdit!=='1';
 ['title','description','content','date','endDate','location','status'].forEach(id=>{const el=byId(id);if(el)el.disabled=!edit;});
}
function openEditor(type,targetSpaceId=null){
 editorType=type;
 editorFields=type==='note'?['contentLabel']:type==='schedule'?['titleLabel','descriptionLabel','dateLabel','endDateLabel','locationLabel']:['titleLabel','descriptionLabel','dateLabel','statusLabel'];
 const form=document.querySelector('#modal .dialog');form.reset();
 const defaultSpace=targetSpaceId?String(targetSpaceId):byId('spaceId').dataset.currentSpace;
 byId('noteSpaceSelect').value=defaultSpace;
 byId('spaceId').value=defaultSpace;
 byId('action').value=type+'_save';byId('id').value='';
 byId('formTitle').textContent=type==='schedule'?'予定を追加':type==='task'?'課題を追加':'メモを追加';
 byId('titleLabel').hidden=type==='note';byId('descriptionLabel').hidden=type==='note';byId('contentLabel').hidden=type!=='note';byId('noteSpaceLabel').hidden=false;byId('spaceId').value=byId('noteSpaceSelect').value||byId('spaceId').dataset.currentSpace;
 byId('dateLabel').hidden=type==='note';byId('endDateLabel').hidden=type!=='schedule';byId('locationLabel').hidden=type!=='schedule';byId('statusLabel').hidden=type!=='task';
 byId('dateLabel').firstChild.textContent=type==='schedule'?'開始日時':'期限';
 byId('date').type=type==='schedule'?'datetime-local':'date';byId('date').name=type==='schedule'?'event_at':'deadline';
 byId('readContent').hidden=true;byId('deleteButton').hidden=true;
 byId('saveButton').hidden=false;byId('editButton').hidden=true;byId('cancelButton').textContent='キャンセル';
 ['title','description','content','date','endDate','location','status'].forEach(id=>{if(byId(id))byId(id).disabled=false;});
 setEditorMode(true);modal.hidden=false;
}
function editItem(type,item){
 openEditor(type);byId('id').value=item.id;byId('noteSpaceSelect').value=String(item.space_id);byId('spaceId').value=String(item.space_id);
 if(type==='note'){
  byId('action').value='note_save';byId('content').value=item.content||'';
  byId('formTitle').textContent='メモ';byId('readContent').innerHTML=renderMarkdown(item.content||'');
 }else{
  byId('title').value=item.title||'';byId('description').value=item.description||'';
  byId('date').value=String(type==='schedule'?item.event_at:item.deadline||'').replace(' ','T').slice(0,type==='schedule'?16:10);
  if(type==='schedule'){byId('endDate').value=String(item.end_at||'').replace(' ','T').slice(0,16);byId('location').value=item.location||'';}
  else byId('status').value=item.status||'未提出';
  byId('formTitle').textContent=type==='schedule'?'予定':'課題';
  const details=[];
  if(type==='schedule')details.push('開始：'+(item.event_at||''),item.end_at?'終了：'+item.end_at:'',item.location?'場所：'+item.location:'');
  else details.push('期限：'+(item.deadline||'期限なし'),'状態：'+(item.status||''));
  byId('readContent').innerHTML='<div class="read-meta">'+escapeHtml(details.filter(Boolean).join('\n'))+'</div><div class="description-render">'+renderMarkdown(item.description||'')+'</div>';
 }
 byId('editButton').hidden=modal.dataset.canEdit!=='1';byId('saveButton').hidden=true;byId('noteSpaceSelect').disabled=true;byId('cancelButton').textContent='閉じる';
 byId('deleteButton').hidden=true;
 setEditorMode(false);
 if(type==='note')byId('readContent').innerHTML=renderMarkdown(item.content||'');
}
function closeEditor(){modal.hidden=true}
modal?.addEventListener('click',e=>{if(e.target===modal)closeEditor()});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeEditor()});
function openSpaceEditor(){byId('spaceModal').hidden=false}
function closeSpaceEditor(){byId('spaceModal').hidden=true}
byId('spaceModal')?.addEventListener('click',e=>{if(e.target.id==='spaceModal')closeSpaceEditor()});
document.querySelectorAll('[data-load-more]').forEach(button=>{
 const items=Array.from(button.parentElement.querySelectorAll('[data-page-item]'));let shown=20;
 items.forEach((item,index)=>{item.hidden=index>=shown});
 button.addEventListener('click',()=>{const next=shown+20;items.forEach((item,index)=>{if(index<next)item.hidden=false});shown=next;if(shown>=items.length)button.hidden=true;});
});
document.querySelectorAll('[data-page-item]').forEach((item,index)=>{if(index>=20)item.hidden=true});
function deleteCurrentItem(){
 const id=byId('id').value;if(!id||!confirm('この項目を削除しますか？'))return;
 const f=document.createElement('form');f.method='post';
 const values={csrf:document.querySelector('#modal input[name="csrf"]').value,action:editorType==='note'?'note_delete':'delete',type:editorType,id,space_id:document.querySelector('#modal input[name="space_id"]').value};
 Object.entries(values).forEach(([k,v])=>{const i=document.createElement('input');i.type='hidden';i.name=k;i.value=v;f.appendChild(i)});
 document.body.appendChild(f);f.submit();
}
function escapeHtml(value){return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function inlineMarkdown(text){
 let s=escapeHtml(text);
 s=s.replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>').replace(/\*(.+?)\*/g,'<em>$1</em>').replace(/_(.+?)_/g,'<u>$1</u>');
 s=s.replace(/https?:\/\/[^\s<]+/g,url=>{const clean=url.replace(/[),.。！？!?]+$/,'');const tail=url.slice(clean.length);return '<a href="'+clean+'" target="_blank" rel="noopener noreferrer">'+clean+'</a>'+tail;});
 return s;
}
function renderMarkdown(source){
 const lines=String(source).replace(/\r/g,'').split('\n');let html='',list='';
 const closeList=()=>{if(list){html+=list==='ul'?'</ul>':'</ol>';list='';}};
 for(const line of lines){
  let m;
  if((m=line.match(/^(#{1,4})\s+(.+)$/))){closeList();const n=m[1].length;html+='<h'+n+'>'+inlineMarkdown(m[2])+'</h'+n+'>';continue;}
  if((m=line.match(/^\s*-\s+(.+)$/))){if(list!=='ul'){closeList();html+='<ul>';list='ul';}html+='<li>'+inlineMarkdown(m[1])+'</li>';continue;}
  if((m=line.match(/^\s*\d+\.\s+(.+)$/))){if(list!=='ol'){closeList();html+='<ol>';list='ol';}html+='<li>'+inlineMarkdown(m[1])+'</li>';continue;}
  closeList();if(line.trim())html+='<p>'+inlineMarkdown(line)+'</p>';
 }
 closeList();return html||'<p class="empty">内容はありません。</p>';
}
document.querySelectorAll('[data-markdown]').forEach(el=>{el.innerHTML=renderMarkdown(el.dataset.markdown||'');});

// Update Recent and Notes filters immediately without reloading the page.
let overviewFilterRequest=0;
document.addEventListener('change',async event=>{
 const checkbox=event.target.closest('#overviewContent .recent-filter input[type="checkbox"]');
 if(!checkbox)return;
 const root=document.getElementById('overviewContent');
 if(!root)return;
 const requestId=++overviewFilterRequest;
 const params=new URLSearchParams();
 params.set('space',new URL(location.href).searchParams.get('space')||'');
 params.set('overview_filter','1');params.set('note_filter','1');
 root.querySelectorAll('.recent-section .recent-filter input[name="overview_spaces[]"]:checked').forEach(input=>params.append('overview_spaces[]',input.value));
 root.querySelectorAll('.notes-section .recent-filter input[name="note_spaces[]"]:checked').forEach(input=>params.append('note_spaces[]',input.value));
 root.classList.add('filter-loading');
 try{
  const response=await fetch(location.pathname+'?'+params.toString(),{headers:{'X-Requested-With':'XMLHttpRequest'}});
  if(!response.ok)throw new Error('表示対象を更新できませんでした。');
  const html=await response.text(),doc=new DOMParser().parseFromString(html,'text/html'),next=doc.querySelector('#overviewContent');
  if(!next)throw new Error('更新内容を取得できませんでした。');
  if(requestId!==overviewFilterRequest)return;
  root.replaceWith(next);
  next.querySelectorAll('[data-markdown]').forEach(el=>{el.innerHTML=renderMarkdown(el.dataset.markdown||'');});
  history.replaceState({},'',location.pathname+'?'+params.toString());
 }catch(error){
  if(requestId===overviewFilterRequest){root.classList.remove('filter-loading');alert(error.message||'更新に失敗しました。');}
 }
});


// Space tabs: fetch the selected space without a full-page reload.
async function switchSpaceTab(link,updateHistory=true){
 const url=new URL(link.href,location.href),response=await fetch(url,{headers:{'X-Requested-With':'XMLHttpRequest'}});
 if(!response.ok)throw new Error('スペースを読み込めませんでした。');
 const doc=new DOMParser().parseFromString(await response.text(),'text/html');
 const next=doc.querySelector('#spaceContent'),current=document.querySelector('#spaceContent'),nextTabs=doc.querySelector('#spaceTabs'),tabs=document.querySelector('#spaceTabs');
 if(!next||!current||!nextTabs||!tabs)throw new Error('表示内容を取得できませんでした。');
 current.innerHTML=next.innerHTML;tabs.innerHTML=nextTabs.innerHTML;
 const currentSpace=url.searchParams.get('space')||'';
 byId('spaceId').dataset.currentSpace=currentSpace;byId('spaceId').value=currentSpace;
 byId('noteSpaceSelect').value=currentSpace;
 if(updateHistory)history.pushState({},'',url);bindSpaceContent();
}
function bindSpaceContent(){
 document.querySelectorAll('#spaceContent [data-load-more]').forEach(button=>{
  const items=Array.from(button.parentElement.querySelectorAll('[data-page-item]'));let shown=20;
  items.forEach((item,index)=>{item.hidden=index>=shown});
  button.addEventListener('click',()=>{const next=shown+20;items.forEach((item,index)=>{if(index<next)item.hidden=false});shown=next;if(shown>=items.length)button.hidden=true;});
 });
 document.querySelectorAll('#spaceContent [data-markdown]').forEach(el=>{el.innerHTML=renderMarkdown(el.dataset.markdown||'');});
 startCalendarAutoSync();
}
document.addEventListener('click',async e=>{
 const link=e.target.closest('#spaceTabs a[data-space-id]');if(!link)return;e.preventDefault();
 try{await switchSpaceTab(link);}catch(err){alert(err.message||'読み込みに失敗しました。');}
});
window.addEventListener('popstate',async()=>{
 const url=new URL(location.href),link=[...document.querySelectorAll('#spaceTabs a')].find(a=>new URL(a.href).searchParams.get('space')===url.searchParams.get('space'));
 if(link){try{await switchSpaceTab(link,false);}catch(_){}}
});
(function(){
 const nav=document.getElementById('spaceTabs');if(!nav)return;
 let timer=null,dragging=null,startX=0,startY=0,changed=false;
 const clear=()=>{if(timer){clearTimeout(timer);timer=null;}};
 nav.addEventListener('pointerdown',e=>{
  const tab=e.target.closest('a[data-space-id]');if(!tab)return;
  startX=e.clientX;startY=e.clientY;changed=false;clear();
  timer=setTimeout(()=>{dragging=tab;tab.classList.add('reordering');},500);
 });
 nav.addEventListener('pointermove',e=>{
  if(!dragging){if(Math.abs(e.clientX-startX)>10||Math.abs(e.clientY-startY)>10)clear();return;}
  e.preventDefault();const target=[...nav.querySelectorAll('a[data-space-id]')].find(a=>a!==dragging&&e.clientX<a.getBoundingClientRect().left+a.offsetWidth/2);
  if(target){nav.insertBefore(dragging,target);changed=true;}else{nav.insertBefore(dragging,nav.querySelector('button'));changed=true;}
 });
 async function finish(){
  clear();if(!dragging)return;const tab=dragging;dragging=null;tab.classList.remove('reordering');if(!changed)return;
  const data=new FormData(),csrf=document.querySelector('#modal input[name="csrf"]');
  data.append('csrf',csrf?.value||'');data.append('action','space_reorder');
  nav.querySelectorAll('a[data-space-id]').forEach(a=>data.append('order[]',a.dataset.spaceId));
  try{const res=await fetch(location.pathname,{method:'POST',body:data,headers:{'X-Requested-With':'XMLHttpRequest'}}),result=await res.json();if(!res.ok||!result.ok)throw new Error(result.error||'並び順を保存できませんでした。');}
  catch(err){alert(err.message||'並び順を保存できませんでした。');location.reload();}
 }
 nav.addEventListener('pointerup',finish);nav.addEventListener('pointercancel',finish);
 nav.addEventListener('click',e=>{if(changed){e.preventDefault();e.stopPropagation();changed=false;}},true);
})();

 
// Google Calendar: sync on app open, every five minutes while the app is active, and on demand.
let calendarSyncTimer=null,calendarSyncBusy=false;
async function runCalendarSync(button=null,automatic=false){
 const syncButton=button||document.querySelector('.calendar-sync-button[data-action="sync"]');
 if(calendarSyncBusy||!syncButton)return;
 const spaceId=syncButton.dataset.spaceId;
 const action=button?.dataset.action||'sync';
 const csrf=document.querySelector('#modal input[name="csrf"]')?.value;
 if(!csrf)return;
 calendarSyncBusy=true;
 const status=document.getElementById('calendarSyncStatus');
 if(status)status.textContent=automatic?'同期中…':'';
 if(button)button.disabled=true;
 try{
  const data=new FormData();data.append('csrf',csrf);data.append('space_id',spaceId);data.append('action',action);
  const response=await fetch('calendar/api.php',{method:'POST',body:data,credentials:'same-origin'});
  const result=await response.json();
  if(!response.ok||!result.ok)throw new Error(result.error||'同期に失敗しました。');
  if(status)status.textContent=result.message||'同期しました。';
  if(button&&action==='start'){button.dataset.action='sync';button.textContent='今すぐ同期';startCalendarAutoSync();}
 }catch(error){
  if(status)status.textContent=error.message||'同期に失敗しました。';
  else if(!automatic)alert(error.message||'同期に失敗しました。');
 }finally{calendarSyncBusy=false;if(button)button.disabled=false;}
}
document.addEventListener('click',event=>{
 const button=event.target.closest('.calendar-sync-button');if(!button)return;
 runCalendarSync(button,false);
});
function startCalendarAutoSync(){
 if(calendarSyncTimer)clearInterval(calendarSyncTimer);
 const button=document.querySelector('.calendar-sync-button[data-action="sync"]');
 if(!button)return;
 if(!document.hidden)runCalendarSync(button,true);
 calendarSyncTimer=setInterval(()=>{
  const current=document.querySelector('.calendar-sync-button[data-action="sync"]');
  if(current&&!document.hidden)runCalendarSync(current,true);
 },300000);
}
document.addEventListener('visibilitychange',()=>{
 if(!document.hidden){const button=document.querySelector('.calendar-sync-button[data-action="sync"]');if(button)runCalendarSync(button,true);}
});
startCalendarAutoSync();
