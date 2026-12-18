"use strict";

const DATA_FILES = { pokemon:"./poke.csv", moves:"./move.csv", abilities:"./abil.csv", items:"./item.csv" };
const MOVE_ATTRIBUTE_LABELS = {contact:"接触",slicing:"切り",dance:"踊り",punch:"パンチ",sound:"音",bullet:"弾",pulse:"波動",heal:"回復",mental:"メンタル",wind:"風",powder:"粉",bite:"噛み",bomb:"爆発"};
const $ = id => document.getElementById(id);
function on(id,type,handler){const el=$(id);if(!el){console.error("イベント登録対象が見つかりません:",id);return;}el.addEventListener(type,handler);}
const state = { pokemon:[], moves:[], abilities:[], items:[], natures:{attacker:{A:1,B:1,C:1,D:1,S:1},defender:{A:1,B:1,C:1,D:1,S:1}}, stages:{attacker:{A:0,B:0,C:0,D:0,S:0},defender:{A:0,B:0,C:0,D:0,S:0}}, currentHpMax:null, hpDisplayMode:"hp", conditions:{weather:"none",field:"none",wall:"none"}, box:[], megaForm:{attacker:0,defender:0}, abilityMemory:{attacker:"",defender:""}, combatants:{attacker:null,defender:null}, profileCache:{}, lastMove:"" };

function parseCSV(text) {
  const rows=[]; let row=[], cell="", quoted=false;
  for(let i=0;i<text.length;i++){
    const ch=text[i], next=text[i+1];
    if(quoted){ if(ch==='"'&&next==='"'){cell+='"';i++;} else if(ch==='"') quoted=false; else cell+=ch; }
    else if(ch==='"') quoted=true;
    else if(ch===","){row.push(cell);cell="";}
    else if(ch==="\n"){row.push(cell);rows.push(row);row=[];cell="";}
    else if(ch!=="\r") cell+=ch;
  }
  if(cell.length||row.length){row.push(cell);rows.push(row);}
  const headers=rows.shift()||[];
  return rows.filter(r=>r.some(v=>v.trim()!=="")).map(r=>Object.fromEntries(headers.map((h,i)=>[h.trim(),(r[i]??"").trim()])));
}
async function loadCSV(path){
  const url=path+(path.includes("?")?"&":"?")+"v=20261218-pokemon-datafix";
  const res=await fetch(url,{cache:"no-store"});
  if(!res.ok) throw new Error("CSV読み込み失敗: "+path+" ("+res.status+")");
  const text=await res.text();
  const rows=parseCSV(text);
  if(!rows.length||!rows[0].name)throw new Error("CSVデータが空、または形式が不正です: "+path);
  return rows;
}
function fillSuggestions(id, rows){const list=$(id+"List");if(!list)return;list.replaceChildren();rows.forEach(row=>{const o=document.createElement("option");o.value=row.name;list.append(o);});}
function findByName(rows,name){return rows.find(r=>r.name===name)||null;}
function boxEntry(name){return state.box.find(p=>p.nickname===name)||null;}
function findPokemon(name){const p=boxEntry(name);return findByName(state.pokemon,p?p.species:name);}
function selectedMove(){return findByName(state.moves,$("move")?.value.trim()||"");}
function numberInput(id,min,max){const el=$(id);if(!el)return min;const value=Number(el.value);return Number.isFinite(value)?Math.max(min,Math.min(max,value)):min;}
function selectedPokemon(side){
 const input=$(side);
 if(!input)return null;
 const base=findPokemon(input.value.trim());
 if(!base)return null;
 const index=Number(state.megaForm[side]||0);
 if(index<=0)return base;
 const forms=megaFormsFor(base.name);
 return forms[index-1]||base;
}
function megaBaseName(row){if(!row?.name?.startsWith("メガ"))return null;let name=row.name.slice(2).replace(/[ＸＹＺ]$/,"");if(row.name==="メガフラエッテ")name="フラエッテ（えいえんのはな）";if(row.name==="メガニャオニクス")name="ニャオニクス（オスのすがた）";if(row.name==="メガカエンジシ")name="カエンジシ（オスのすがた）";return name;}
function isMegaRow(row){const base=megaBaseName(row);return !!base&&(state.pokemon.some(p=>p.name===base)||(row.name==="メガニャオニクス"&&state.pokemon.some(p=>p.name==="ニャオニクス（メスのすがた）")));}
function megaFormsFor(base){if(base.startsWith("ニャオニクス（"))return state.pokemon.filter(p=>p.name==="メガニャオニクス");return state.pokemon.filter(p=>isMegaRow(p)&&megaBaseName(p)===base);}
function updateMegaToggle(id){const button=$(id+"MegaToggle"),base=findPokemon($(id).value.trim()),forms=base?megaFormsFor(base.name):[];if(!button)return;button.hidden=forms.length===0;if(!forms.length){state.megaForm[id]=0;return;}const index=Math.max(0,Math.min(forms.length,state.megaForm[id]||0));state.megaForm[id]=index;if(index===0)button.textContent="通常";else{const name=forms[index-1].name;button.textContent=name.endsWith("Ｘ")?"メガX":name.endsWith("Ｙ")?"メガY":name.endsWith("Ｚ")?"メガZ":"メガ";}button.setAttribute("aria-label","現在の形態："+(index===0?"通常":forms[index-1].name)+"。押すと形態を切り替え");}
function cycleMegaForm(id){const base=findPokemon($(id).value.trim());if(!base)return;const forms=megaFormsFor(base.name);if(!forms.length)return;if((state.megaForm[id]||0)===0)state.abilityMemory[id]=$(id+"Ability").value;state.megaForm[id]=((state.megaForm[id]||0)+1)%(forms.length+1);updateMegaToggle(id);updateAbilities();autoCalculate();}
function normalizeKana(value){
 // IME変換中のひらがな・確定後のカタカナを同じ読みとして比較する。
 return String(value??"").normalize("NFKC").toLowerCase()
  .replace(/[\u30A1-\u30F6]/g,ch=>String.fromCharCode(ch.charCodeAt(0)-0x60))
  .replace(/[\s　・･ーｰ‐-]/g,"");
}
function matchesKana(label,query){
 const q=normalizeKana(query),candidate=normalizeKana(label);
 return !q||candidate.startsWith(q)||candidate.includes(q);
}
function setupSuggestions(inputId,listId,getItems,onChoose){
 const input=$(inputId),list=$(listId);
 if(!input||!list)return;
 let composing=false;
 const hide=()=>{list.hidden=true;list.replaceChildren();};
 const show=()=>{
  const q=normalizeKana(input.value);
  let items=[];
  try{
   const all=getItems();
   items=(q?all.filter(x=>matchesKana(x.label,q)):all).slice(0,30);
  }catch(error){console.error("サジェスト生成エラー:",error);hide();return;}
  list.replaceChildren();
  items.forEach(item=>{
   const b=document.createElement("button");
   b.type="button";
   b.textContent=item.label+(item.note?"　"+item.note:"");
   b.addEventListener("pointerdown",e=>e.preventDefault());
   b.addEventListener("click",()=>{
    input.value=item.value;
    hide();
    if(onChoose)onChoose(item);
    input.dispatchEvent(new Event("change",{bubbles:true}));
   });
   list.append(b);
  });
  list.hidden=items.length===0;
 };
 input.addEventListener("compositionstart",()=>{composing=true;show();});
 input.addEventListener("compositionupdate",()=>{requestAnimationFrame(show);});
 input.addEventListener("compositionend",()=>{composing=false;show();});
 // 変換確定前の入力イベントも候補更新に使う。IMEの候補選択中はEnterで確定候補を横取りしない。
 input.addEventListener("input",show);
 input.addEventListener("keyup",show);
 input.addEventListener("focus",show);
 input.addEventListener("keydown",e=>{
  if(e.key==="Escape")hide();
  if(e.key==="Enter"&&!composing&&!list.hidden){
   const first=list.querySelector("button");
   if(first){e.preventDefault();first.click();}
  }
 });
 document.addEventListener("click",e=>{
  if(!e.target.closest("#"+inputId)&&!e.target.closest("#"+listId))hide();
 });
}
function pokemonSuggestions(){return [...state.box.map(p=>({label:p.nickname,value:p.nickname,note:p.species})),...state.pokemon.filter(p=>!isMegaRow(p)).map(p=>({label:p.name,value:p.name}))];}
function moveSuggestions(){
 const registered=[];
 for(const id of ["attacker","defender"]){
  const p=boxEntry($(id).value.trim());
  if(p)for(const name of p.moves||[]){
   if(findByName(state.moves,name)&&!registered.some(x=>x.value===name))
    registered.push({label:name,value:name,note:"登録技"});
  }
 }
 const used=new Set(registered.map(x=>x.value));
 return [...registered,...state.moves.filter(p=>!used.has(p.name)).map(p=>({label:p.name,value:p.name}))];
}
function itemSuggestions(){return [{label:"なし",value:"なし",note:"持っていない"} ,...state.items.map(p=>({label:p.name,value:p.name}))];}
function hasHeldItem(value){return String(value??"")!=="なし";}
function canBeRemoved(itemName){if(!hasHeldItem(itemName))return false;const n=String(itemName??"");return !(/ナイト|オーブ|プレート|メモリ|ドライブ|Ｚ|Zクリスタル|くちたけん|くちたたて/.test(n));}
function updateEffortLabels(){for(const side of ["attacker","defender"])for(const stat of ["H","A","B","C","D","S"]){const input=$(side+"Effort"+stat),value=$(side+"Value"+stat);if(input&&value)value.textContent=value.textContent.split(" (")[0]+" ("+input.value+")";}}
function updateStatDisplays(){
 const move=selectedMove(),as=move?.attackStat||"A",ds=move?.defenseStat||"B";
 for(const side of ["attacker","defender"]){
  const row=selectedPokemon(side);
  for(const stat of ["H","A","B","C","D","S"]){
   const input=$(side+"Effort"+stat),value=$(side+"Value"+stat);
   if(!input||!value)continue;
   const effort=Number(input.value)||0;
   const nature=stat==="H"?1:natureValue(side+":"+stat);
   value.textContent=row?calcStat(row[stat.toLowerCase()],effort,nature,stat==="H")+" ("+effort+")":"--- ("+effort+")";
  }
 }
 const a=selectedPokemon("attacker"),d=selectedPokemon("defender");
 const aMax=a?calcStat(a.h,Number($("attackerEffortH").value),1,true):0;
 const dMax=d?calcStat(d.h,Number($("defenderEffortH").value),1,true):null;
 $("attackerCurrentHp").max=String(aMax);
 if(dMax!==null){
  $("defenderCurrentHp").max=state.hpDisplayMode==="percent"?"100":String(dMax);
  if($("defenderCurrentHp").value.trim()!==""&&Number.isFinite(Number($("defenderCurrentHp").value))){
   const limit=state.hpDisplayMode==="percent"?100:dMax;
   if(Number($("defenderCurrentHp").value)>limit)$("defenderCurrentHp").value=String(limit);
   if(Number($("defenderCurrentHp").value)<0)$("defenderCurrentHp").value="0";
  }
  state.currentHpMax=dMax;
 }else{$("defenderCurrentHp").value="";$("defenderCurrentHp").removeAttribute("max");state.currentHpMax=null;}
}
function getCurrentHp(maxHp,side="defender"){
 const input=$(side==="attacker"?"attackerCurrentHp":"defenderCurrentHp"),value=input.value.trim();
 if(value==="")return maxHp;
 const n=Number(value);
 if(!Number.isFinite(n))return maxHp;
 const mode=side==="defender"?state.hpDisplayMode:"hp";
 return Math.max(0,Math.min(maxHp,mode==="percent"?maxHp*n/100:n));
}
function toggleHpDisplay(){
 const maxHp=state.currentHpMax;
 const input=$("defenderCurrentHp");
 if(maxHp===null||!Number.isFinite(maxHp)||maxHp<=0){state.hpDisplayMode=state.hpDisplayMode==="hp"?"percent":"hp";$("hpDisplayToggle").textContent=state.hpDisplayMode==="hp"?"残HP":"残%";return;}
 if(input.value.trim()!==""){
  const current=getCurrentHp(maxHp);
  input.value=state.hpDisplayMode==="hp"?(current/maxHp*100).toFixed(1):String(Math.round(current));
 }
 state.hpDisplayMode=state.hpDisplayMode==="hp"?"percent":"hp";
 input.max=state.hpDisplayMode==="percent"?"100":String(maxHp);
 $("hpDisplayToggle").textContent=state.hpDisplayMode==="hp"?"残HP":"残%";
 autoCalculate();
}
function applyBoxEntry(side,p){
 const nature={A:1,B:1,C:1,D:1,S:1};
 if(p.nature?.[1]&&nature[p.nature[1]]!==undefined)nature[p.nature[1]]=1.1;
 if(p.nature?.[2]&&nature[p.nature[2]]!==undefined)nature[p.nature[2]]=0.9;
 for(const stat of ["A","B","C","D","S"])setNature(side+":"+stat,nature[stat]);
 if(side==="attacker")$("attackerItem").value=p.item||"";
 else $("defenderItem").value=p.item||"";
 const aid=side==="attacker"?"attackerAbility":"defenderAbility";
 if(p.ability&&[...$(aid).options].some(o=>o.value===p.ability))$(aid).value=p.ability;
}
function combatantKey(side){return $(side).value.trim();}
function makeCombatantProfile(side){
 const key=combatantKey(side);
 const saved=state.profileCache[key];
 if(saved)return JSON.parse(JSON.stringify(saved));
 const box=boxEntry(key);
 const stats={H:0,A:0,B:0,C:0,D:0,S:0};
 if(box)for(const k of Object.keys(stats))if(Number.isFinite(Number(box.stats?.[k])))stats[k]=Math.max(0,Math.min(32,Number(box.stats[k])));
 const nature={A:1,B:1,C:1,D:1,S:1};
 const natureCode=String(box?.nature||"");
 const match=natureCode.match(/^p([HABCDS])([HABCDS])$/);
 if(match){
  if(nature[match[1]]!==undefined)nature[match[1]]=1.1;
  if(nature[match[2]]!==undefined)nature[match[2]]=0.9;
 }
 return {key,move:$("move").value.trim(),stats,nature,stages:{A:0,B:0,C:0,D:0,S:0},item:"",ability:"",abilityOn:true,itemOn:true,currentHp:"",hpDisplayMode:"hp"};
}
function ensureCombatantProfiles(){
 for(const side of ["attacker","defender"]){
  if(!state.combatants[side]||state.combatants[side].key!==combatantKey(side))state.combatants[side]=makeCombatantProfile(side);
 }
 state.lastMove=state.combatants.attacker?.move||$("move").value.trim();
 if(state.lastMove)$("move").value=state.lastMove;
}
function captureCombatantProfile(side,moveName=state.lastMove){
 const p=state.combatants[side];if(!p)return;
 for(const stat of ["H","A","B","C","D","S"])p.stats[stat]=Number($(side+"Effort"+stat).value)||0;
 if(side==="attacker"){
  p.currentHp=$("attackerCurrentHp").value;p.nature={...state.natures.attacker};p.stages={...state.stages.attacker};
  p.item=$("attackerItem").value.trim();p.ability=$("attackerAbility").value;p.abilityOn=$("attackerAbilityOn").checked;p.itemOn=$("attackerItemOn").checked;
 }else{
  p.nature={...state.natures.defender};p.stages={...state.stages.defender};
  p.item=$("defenderItem").value.trim();p.ability=$("defenderAbility").value;p.abilityOn=$("defenderAbilityOn").checked;p.itemOn=$("defenderItemOn").checked;
  p.currentHp=$("defenderCurrentHp").value;p.hpDisplayMode=state.hpDisplayMode||"hp";
 }
 if(side==="attacker"){const move=findByName(state.moves,moveName);if(move)p.move=moveName;}
 state.profileCache[p.key]=JSON.parse(JSON.stringify(p));
}
function loadCombatantProfile(side){
 const p=state.combatants[side];if(!p)return;
 for(const stat of ["H","A","B","C","D","S"])$(side+"Effort"+stat).value=p.stats[stat]??0;
 if(side==="attacker"){
  $("attackerCurrentHp").value=p.currentHp??"";for(const stat of ["A","B","C","D","S"]){setNature("attacker:"+stat,p.nature?.[stat]??1);state.stages.attacker[stat]=Number(p.stages?.[stat]??0);}
  $("attackerItem").value=p.item||"";$("attackerAbilityOn").checked=p.abilityOn!==false;$("attackerItemOn").checked=p.itemOn!==false;
 }else{
  $("defenderCurrentHp").value=p.currentHp??"";for(const stat of ["A","B","C","D","S"]){setNature("defender:"+stat,p.nature?.[stat]??1);state.stages.defender[stat]=Number(p.stages?.[stat]??0);}
  $("defenderItem").value=p.item||"";state.hpDisplayMode=p.hpDisplayMode||"hp";
  $("hpDisplayToggle").textContent=state.hpDisplayMode==="hp"?"残HP":"残%";
  $("defenderAbilityOn").checked=p.abilityOn!==false;$("defenderItemOn").checked=p.itemOn!==false;
 }
 updateEffortLabels();updateStageControls();updateAbilities();updateStatDisplays();
}
function onMoveChanged(){
 const moveName=$("move").value.trim();
 if(!findByName(state.moves,moveName)){autoCalculate();return;}
 captureCombatantProfile("attacker",state.lastMove);
 state.lastMove=moveName;
 if(state.combatants.attacker)state.combatants.attacker.move=moveName;
 loadCombatantProfile("attacker");loadCombatantProfile("defender");autoCalculate();
}
function swapPokemonSides(){
 captureCombatantProfile("attacker");captureCombatantProfile("defender");
 const name=$("attacker").value;$("attacker").value=$("defender").value;$("defender").value=name;
 const profile=state.combatants.attacker;state.combatants.attacker=state.combatants.defender;state.combatants.defender=profile;
 const mega=state.megaForm.attacker;state.megaForm.attacker=state.megaForm.defender;state.megaForm.defender=mega;
 const remembered=state.abilityMemory.attacker;state.abilityMemory.attacker=state.abilityMemory.defender;state.abilityMemory.defender=remembered;
 // 入れ替え後に攻撃側となったポケモンが保存していた技を復元する。
 const nextMove=state.combatants.attacker?.move||$("move").value.trim();
 $("move").value=nextMove;
 state.lastMove=nextMove;
 updateAbilities();loadCombatantProfile("attacker");loadCombatantProfile("defender");autoCalculate();
}
function handlePokemonChange(id){
 const old=state.combatants[id];
 if(old)captureCombatantProfile(id);
 state.megaForm[id]=0;state.abilityMemory[id]="";
 state.combatants[id]=makeCombatantProfile(id);
 const p=boxEntry($(id).value.trim());
 if(p){
  const aid=id+"Ability";
  if(p.ability)state.combatants[id].ability=p.ability;
  state.combatants[id].item=p.item||"";
 }
 updateMegaToggle(id);updateAbilities();
 const profile=state.combatants[id];
 if(id==="attacker"){
  $("attackerItem").value=profile.item||"";
  if(profile.ability&&[...$("attackerAbility").options].some(o=>o.value===profile.ability))$("attackerAbility").value=profile.ability;
 }else{
  $("defenderItem").value=profile.item||"";
  if(profile.ability&&[...$("defenderAbility").options].some(o=>o.value===profile.ability))$("defenderAbility").value=profile.ability;
 }
 loadCombatantProfile(id);autoCalculate();
}
function saveVisibleProfile(side){
 captureCombatantProfile(side);
}
function setCondition(name,value){state.conditions[name]=value;document.querySelectorAll('[data-condition="'+name+'"] button').forEach(b=>b.classList.toggle("active",b.dataset.value===value));}

function natureValue(id){const [side,stat]=id.split(":");return Number(state.natures?.[side]?.[stat]??1);}
function setNature(id,value){const [side,stat]=id.split(":");if(!state.natures[side])return;state.natures[side][stat]=Number(value);document.querySelectorAll('[data-nature="'+id+'"]').forEach(b=>{b.textContent=Number(value).toFixed(1);b.classList.toggle("active",Number(value)!==1);});}
function cycleNature(id){const current=natureValue(id);const next=current===1.1?1:current===1?0.9:1.1;setNature(id,next);autoCalculate();}
function calcStat(base, effort, nature, isHP=false){
  // Champions: Lv.50・個体値31固定。能力ポイントは1ptごとに実数値へ加算。
  return isHP ? Number(base)+75+effort : Math.floor((Number(base)+20+effort)*nature);
}
function getAbilityNames(row){
  return ["abil1","abil2","abil3"].map(k=>row?.[k]).filter(Boolean);
}
function fillAbilitySelect(id,row,preferred=""){
  const el=$(id), names=getAbilityNames(row); el.replaceChildren();
  const none=document.createElement("option");none.value="";none.textContent="特性なし";el.append(none);
  names.forEach(name=>{const o=document.createElement("option");o.value=name;o.textContent=name;el.append(o);});
  el.value=names.includes(preferred)?preferred:(names[0]||"");
}
function updateAbilities(){
 updateMegaToggle("attacker");updateMegaToggle("defender");
 for(const side of ["attacker","defender"]){
  const isMega=(state.megaForm[side]||0)>0;
  const current=$(side+"Ability").value;
  const preferred=isMega?current:(state.combatants[side]?.ability||state.abilityMemory[side]||current);
  fillAbilitySelect(side+"Ability",selectedPokemon(side),preferred);
 }
 updateStatDisplays();
}
function makePokemon(row,side){
 const stats={};
 for(const key of ["H","A","B","C","D","S"]){
  const effort=numberInput(side+"Effort"+key,0,32);
  const nature=key==="H"?1:natureValue(side+":"+key);
  stats[key]=calcStat(row[key.toLowerCase()],effort,nature,key==="H");
 }
 const move=selectedMove(),atkStat=move?.attackStat||"A",defStat=move?.defenseStat||"B";
 if(side==="attacker"&&(atkStat==="A"||atkStat==="C"))stats[atkStat]=Math.floor((Number(row[atkStat.toLowerCase()])+20+numberInput(side+"Effort"+atkStat,0,32))*natureValue(side+":"+atkStat));
 if(side==="defender"&&(defStat==="B"||defStat==="D"))stats[defStat]=Math.floor((Number(row[defStat.toLowerCase()])+20+numberInput(side+"Effort"+defStat,0,32))*natureValue(side+":"+defStat));
 const hp= getCurrentHp(stats.H,side);
 return {pokemon:row.name,type1:row.type1,type2:row.type2||"",ability:side==="defender"?$("defenderAbility").value:"",hp,maxHp:stats.H,hpRate:stats.H?hp/stats.H:0,attack:stats.A,specialAttack:stats.C,defense:stats.B,specialDefense:stats.D,speed:stats.S,damageImmunity:[],damageImmunityAttributes:[],_statValues:stats};
}
function createContext(attacker,defender,move){
 const attackerStages={...state.stages.attacker},defenderStages={...state.stages.defender};
 return {
  attacker:{...attacker,stages:attackerStages,attackStage:attackerStages.A,defenseStage:attackerStages.B,attackMultiplier:1,defenseMultiplier:1,specialAttackMultiplier:1,specialDefenseMultiplier:1},
  defender:{...defender,stages:defenderStages,attackStage:defenderStages.A,defenseStage:defenderStages.B,attackMultiplier:1,defenseMultiplier:1,specialAttackMultiplier:1,specialDefenseMultiplier:1},
  move:{...move,power:Number(move.power),attributes:String(move.attributes||"").split(";").map(x=>x.trim()).filter(Boolean),priority:Number(move.priority)||0,powerMultiplier:1,damageMultiplier:1},
  damage:{typeMultiplier:1,weatherMultiplier:1,fieldMultiplier:1,abilityMultiplier:1,itemMultiplier:1,otherMultiplier:1},
  weather:state.conditions.weather,field:state.conditions.field,wall:state.conditions.wall,logs:[],effectTarget:null,typeEffectiveness
 };
}
function runEffect(source,ctx){if(source&&source.trim()) new Function("ctx",source)(ctx);}
function effectLog(ctx,text){ctx.logs.push(text);}
function stageMultiplier(stage){
 const n=Math.max(-6,Math.min(6,Number(stage)||0));
 return n>=0?(2+n)/2:2/(2-n);
}
function updateStageControls(){
 for(const side of ["attacker","defender"])for(const stat of ["A","B","C","D","S"]){
  const key=side+":"+stat,value=state.stages[side][stat],text=(value>0?"+":"")+value;
  document.querySelectorAll('[data-stage-value="'+key+'"]').forEach(el=>el.textContent=text);
  document.querySelectorAll('[data-stage-key="'+key+'"][data-stage-delta="-1"]').forEach(el=>el.disabled=value<=-6);
  document.querySelectorAll('[data-stage-key="'+key+'"][data-stage-delta="1"]').forEach(el=>el.disabled=value>=6);
 }
}
function changeStage(key,delta){
 const [side,stat]=key.split(":");
 if(!state.stages[side]||!Object.prototype.hasOwnProperty.call(state.stages[side],stat))return;
 state.stages[side][stat]=Math.max(-6,Math.min(6,state.stages[side][stat]+delta));
 updateStageControls();
 saveVisibleProfile(side);
 autoCalculate();
}
function applyAbility(ctx,abilityName,side,enabled){
 if(!enabled||!abilityName)return;
 const entry=findByName(state.abilities,abilityName);if(!entry)return;
 ctx.effectTarget=ctx[side];
 const before=ctx.logs.length;
 runEffect(entry.effect,ctx);

}
function applyItem(ctx,itemName,side,enabled){
 if(!enabled||!itemName||itemName==="なし")return;
 const entry=findByName(state.items,itemName);if(!entry)return;
 ctx.effectTarget=ctx[side];
 const before=ctx.logs.length;
 runEffect(entry.effect,ctx);

}
function typeEffectiveness(moveType,defender){
  const chart={
    "ノーマル":{"いわ":.5,"はがね":.5,"ゴースト":0},
    "ほのお":{"くさ":2,"こおり":2,"むし":2,"はがね":2,"ほのお":.5,"みず":.5,"いわ":.5,"ドラゴン":.5},
    "みず":{"ほのお":2,"じめん":2,"いわ":2,"みず":.5,"くさ":.5,"ドラゴン":.5},
    "でんき":{"みず":2,"ひこう":2,"でんき":.5,"くさ":.5,"ドラゴン":.5,"じめん":0},
    "くさ":{"みず":2,"じめん":2,"いわ":2,"ほのお":.5,"くさ":.5,"どく":.5,"ひこう":.5,"むし":.5,"ドラゴン":.5,"はがね":.5},
    "こおり":{"くさ":2,"じめん":2,"ひこう":2,"ドラゴン":2,"ほのお":.5,"みず":.5,"こおり":.5,"はがね":.5},
    "かくとう":{"ノーマル":2,"こおり":2,"いわ":2,"あく":2,"はがね":2,"どく":.5,"ひこう":.5,"エスパー":.5,"むし":.5,"フェアリー":.5,"ゴースト":0},
    "どく":{"くさ":2,"フェアリー":2,"どく":.5,"じめん":.5,"いわ":.5,"ゴースト":.5,"はがね":0},
    "じめん":{"ほのお":2,"でんき":2,"どく":2,"いわ":2,"はがね":2,"くさ":.5,"むし":.5,"ひこう":0},
    "ひこう":{"くさ":2,"かくとう":2,"むし":2,"でんき":.5,"いわ":.5,"はがね":.5},
    "エスパー":{"かくとう":2,"どく":2,"エスパー":.5,"はがね":.5,"あく":0},
    "むし":{"くさ":2,"エスパー":2,"あく":2,"ほのお":.5,"かくとう":.5,"どく":.5,"ひこう":.5,"ゴースト":.5,"はがね":.5,"フェアリー":.5},
    "いわ":{"ほのお":2,"こおり":2,"ひこう":2,"むし":2,"かくとう":.5,"じめん":.5,"はがね":.5},
    "ゴースト":{"エスパー":2,"ゴースト":2,"あく":.5,"ノーマル":0},
    "ドラゴン":{"ドラゴン":2,"はがね":.5,"フェアリー":0},
    "あく":{"エスパー":2,"ゴースト":2,"かくとう":.5,"あく":.5,"フェアリー":.5},
    "はがね":{"こおり":2,"いわ":2,"フェアリー":2,"ほのお":.5,"みず":.5,"でんき":.5,"はがね":.5},
    "フェアリー":{"かくとう":2,"ドラゴン":2,"あく":2,"ほのお":.5,"どく":.5,"はがね":.5}
  };
  return [defender.type1,defender.type2].filter(Boolean).reduce((m,t)=>m*(chart[moveType]?.[t]??1),1);
}
function applyBattleConditions(ctx){
  const type=ctx.move.type, category=ctx.move.category;
  if(ctx.weather==="sun"){if(type==="ほのお")ctx.damage.weatherMultiplier*=1.5;if(type==="みず")ctx.damage.weatherMultiplier*=.5;}
  if(ctx.weather==="rain"){if(type==="みず")ctx.damage.weatherMultiplier*=1.5;if(type==="ほのお")ctx.damage.weatherMultiplier*=.5;}
  if(ctx.weather==="snow"&&[ctx.defender.type1,ctx.defender.type2].includes("こおり")&&category==="physical")ctx.damage.weatherMultiplier*=1.5;
  if(ctx.weather==="sand"&&[ctx.defender.type1,ctx.defender.type2].includes("いわ")&&category==="special")ctx.damage.weatherMultiplier*=1.5;
  if(ctx.field==="electric"&&type==="でんき")ctx.damage.fieldMultiplier*=1.3;
  if(ctx.field==="grassy"&&type==="くさ")ctx.damage.fieldMultiplier*=1.3;
  // Grassy Terrain halves Earthquake, Bulldoze and Magnitude against grounded targets.
  const groundedTarget=![ctx.defender.type1,ctx.defender.type2].includes("ひこう")&&ctx.defender.ability!=="ふゆう";
  if(ctx.field==="grassy"&&groundedTarget&&["じしん","じならし","マグニチュード"].includes(ctx.move.name))ctx.damage.fieldMultiplier*=.5;
  if(ctx.field==="psychic"&&type==="エスパー")ctx.damage.fieldMultiplier*=1.3;
  if(ctx.field==="misty"&&type==="ドラゴン")ctx.damage.fieldMultiplier*=.5;
  if((ctx.wall==="physical"||ctx.wall==="both")&&category==="physical")ctx.damage.otherMultiplier*=.5;
  if((ctx.wall==="special"||ctx.wall==="both")&&category==="special")ctx.damage.otherMultiplier*=.5;
}
function calculateDamage(ctx){
 const move=ctx.move,atk=ctx.attacker,def=ctx.defender;
 if(move.category==="status"||move.power<=0&&move.fixedDamage===undefined)return {min:0,max:0,effectiveness:1};
 const fixedEffectiveness=typeEffectiveness(move.type,def);
 if((def.damageImmunityAttributes||[]).some(attribute=>move.attributes.includes(attribute))||def.damageImmunity.includes(move.type)||fixedEffectiveness===0)return {min:0,max:0,effectiveness:0};
 if(move.fixedDamage!==undefined){const n=Math.max(0,Math.floor(move.fixedDamage));return {min:n,max:n,effectiveness:fixedEffectiveness};}
 const attackKey=move.useDefenseAsAttack?"B":move.useTargetAttack?"A":move.attackStat||"A",defenseKey=move.defenseStat||"B";
 const attackSource=move.useTargetAttack?def:atk;
 const attackBase=move.useDefenseAsAttack?(atk._statValues?.B??atk.defense):attackSource._statValues?.[attackKey]??attackSource.attack;
 const attackMultiplier=attackKey==="C"?attackSource.specialAttackMultiplier:attackSource.attackMultiplier;
 const defenseMultiplier=defenseKey==="D"?def.specialDefenseMultiplier:def.defenseMultiplier;
 const defenseBase=def._statValues?.[defenseKey]??def.defense;
 const attackStage=move.useDefenseAsAttack?state.stages.attacker.B:move.useTargetAttack?state.stages.defender.A:state.stages.attacker[attackKey];
 const defenseStage=state.stages.defender[defenseKey];
 const attack=attackBase*attackMultiplier*stageMultiplier(attackStage);
 const defense=defenseBase*defenseMultiplier*stageMultiplier(defenseStage);
 const effectiveness=typeEffectiveness(move.type,def);
 const stab=[atk.type1,atk.type2].includes(move.type)?(atk.stabMultiplier||1.5):1;
 const fixed=Math.floor((Math.floor(2*50/5+2)*move.power*move.powerMultiplier*attack/Math.max(1,defense))/50+2);
 const modifier=stab*effectiveness*move.damageMultiplier*ctx.damage.typeMultiplier*ctx.damage.weatherMultiplier*ctx.damage.fieldMultiplier*ctx.damage.abilityMultiplier*ctx.damage.itemMultiplier*ctx.damage.otherMultiplier;
 return {min:Math.max(0,Math.floor(fixed*modifier*.85)),max:Math.max(0,Math.floor(fixed*modifier)),effectiveness};
}
function calculate(){
  $("error").textContent="";
  try{
    const attackerRow=selectedPokemon("attacker"),defenderRow=selectedPokemon("defender"),move=selectedMove();
    if(!attackerRow||!defenderRow||!move)throw new Error("攻撃側・防御側・技を選択してください。");
    const attacker=makePokemon(attackerRow,"attacker"),defender=makePokemon(defenderRow,"defender");
    if(move._basePower===undefined){move._basePower=Number(move.power);move._baseType=move.type;}
    move.power=move._basePower;move.type=move._baseType;
    delete move.fixedDamage;delete move.useDefenseAsAttack;delete move.useTargetAttack;
    move.category=move.category==="special"||move.attackStat==="C"?"special":move.attackStat?"physical":"status";
    const ratio=attacker.hpRate,targetRatio=defender.hpRate;
    switch(move.name){
      case "きしかいせい":case "じたばた":{const x=Math.floor(ratio*48);move.power=x<=1?200:x<=4?150:x<=9?100:x<=16?80:x<=32?40:20;break;}
      case "エレキボール":{const as=attacker._statValues.S,ds=defender._statValues.S,r=ds<=0?Infinity:Math.floor(as/ds);move.power=r>=4?150:r===3?120:r===2?80:r===1?60:40;break;}
      case "ジャイロボール":{const as=attacker._statValues.S,ds=defender._statValues.S;move.power=as<=0?1:Math.min(150,Math.floor(25*ds/as)+1);break;}
      case "ボディプレス":move.useDefenseAsAttack=true;break;
      case "アクロバット":if(!hasHeldItem($("attackerItem").value))move.power*=2;break;
      case "はたきおとす":if(canBeRemoved($("defenderItem").value))move.power=Math.floor(move.power*1.5);break;
      case "イカサマ":move.useTargetAttack=true;break;
      case "ハードプレス":case "にぎりつぶす":move.power=Math.max(1,Math.ceil((move.name==="ハードプレス"?100:120)*targetRatio-0.5));break;
      case "ウェザーボール":if(state.conditions.weather!=="none"){move.power=100;move.type=({sun:"ほのお",rain:"みず",snow:"こおり",sand:"いわ"})[state.conditions.weather]||move.type;}break;
      case "だいちのはどう":{const grounded=! [attacker.type1,attacker.type2].includes("ひこう")&&$("attackerAbility").value!=="ふゆう";if(grounded&&state.conditions.field!=="none"){move.power=100;move.type=({electric:"でんき",grassy:"くさ",misty:"フェアリー",psychic:"エスパー"})[state.conditions.field]||move.type;}break;}
      case "じわれ":case "ハサミギロチン":case "つのドリル":case "ぜったいれいど":{const immune=($("defenderAbilityOn").checked&&$("defenderAbility").value==="がんじょう")||(move.name==="ぜったいれいど"&&[defender.type1,defender.type2].includes("こおり"));move.fixedDamage=immune?0:defender.maxHp;break;}
      case "がむしゃら":move.fixedDamage=Math.max(0,Math.floor(defender.hp-attacker.hp));break;
      case "いのちがけ":move.fixedDamage=Math.floor(attacker.hp);break;
      case "ナイトヘッド":case "ちきゅうなげ":move.fixedDamage=50;break;
      case "いかりのまえば":move.fixedDamage=Math.max(1,Math.floor(defender.hp/2));break;
      default:if(move.calcStatus==="個別計算未対応")throw new Error("この技は個別計算に未対応です。");
    }
    const ctx=createContext(attacker,defender,move);
    ctx.attacker.hasHeldItem=hasHeldItem($("attackerItem").value);
    ctx.defender.hasHeldItem=hasHeldItem($("defenderItem").value);
    ctx.attacker.heldItem=$("attackerItem").value.trim();
    ctx.defender.heldItem=$("defenderItem").value.trim();
    ctx.effectTarget=ctx.attacker;
    runEffect(move.effect,ctx);
    
    applyAbility(ctx,$("attackerAbility").value,"attacker",$("attackerAbilityOn").checked);
    applyAbility(ctx,$("defenderAbility").value,"defender",$("defenderAbilityOn").checked);
    applyItem(ctx,$("attackerItem").value.trim(),"attacker",$("attackerItemOn").checked);
    applyItem(ctx,$("defenderItem").value.trim(),"defender",$("defenderItemOn").checked);
    applyBattleConditions(ctx);
    const result=calculateDamage(ctx);
    $("damage").textContent=result.min+"〜"+result.max+" ダメージ";
    const hpBar=$("hpBar"),hpLegend=$("hpLegend"),hpDock=$("hpDock");
    const maxHp=defender.maxHp,currentHp=Math.max(0,Math.min(maxHp,defender.hp));
    const minDamage=Math.min(currentHp,result.min),maxDamage=Math.min(currentHp,result.max);
    const hpParts=[
      ["hpGuaranteed",Math.max(0,currentHp-maxDamage)],
      ["hpRandom",Math.max(0,maxDamage-minDamage)],
      ["hpCertain",Math.max(0,minDamage)],
      ["hpBefore",Math.max(0,maxHp-currentHp)]
    ];
    hpParts.forEach(([id,value])=>{
      const segment=$(id),width=maxHp>0?value/maxHp*100:0;
      segment.style.width=width+"%";
      segment.style.flex="0 0 "+width+"%";
    });
    hpBar.hidden=!(maxHp>0);hpLegend.hidden=!(maxHp>0);hpDock.hidden=!(maxHp>0);
    hpBar.style.display=maxHp>0?"flex":"none";
    hpLegend.style.display=maxHp>0?"flex":"none";
    const minDamagePct=maxHp>0?result.min/maxHp*100:0;
    const maxDamagePct=maxHp>0?result.max/maxHp*100:0;
    $("hpRangeLabel").textContent=minDamagePct.toFixed(1)+"%〜"+maxDamagePct.toFixed(1)+"%";
    $("hpMatchup").textContent=$("attacker").value.trim()+" "+$("move").value.trim()+" → "+$("defender").value.trim();
    hpBar.setAttribute("aria-label","被ダメージ "+minDamagePct.toFixed(1)+"〜"+maxDamagePct.toFixed(1)+"%、確定残HP "+Math.max(0,currentHp-maxDamage)+"、乱数部分 "+Math.max(0,maxDamage-minDamage)+"、確定ダメージ "+minDamage+"、元々失われているHP "+Math.max(0,maxHp-currentHp));
    const pct=defender.maxHp?(result.min/defender.maxHp*100).toFixed(1)+"〜"+(result.max/defender.maxHp*100).toFixed(1)+"%":"-";
    $("detail").textContent="防御側HP "+defender.maxHp+" / ダメージ割合 "+pct+" / タイプ相性 "+result.effectiveness+"倍";
    const logs=ctx.logs.slice();
    if(["きしかいせい","じたばた","エレキボール","ジャイロボール","ハードプレス","にぎりつぶす","ウェザーボール","だいちのはどう","アクロバット","はたきおとす"].includes(move.name))logs.push("この技の威力："+move.power);
    if(result.effectiveness===0)logs.push("技は無効です。");else logs.push("タイプ相性："+result.effectiveness+"倍");
    logs.push("実数値：攻撃側 "+(attacker._statValues?.[move.attackStat]??attacker.attack)+" / 防御側 "+(defender._statValues?.[move.defenseStat]??defender.defense));
    if(ctx.weather!=="none")logs.push("天候："+({sun:"晴",rain:"雨",snow:"雪",sand:"砂"}[ctx.weather]||ctx.weather));
    if(ctx.field!=="none")logs.push("フィールド："+({electric:"エレキ",grassy:"グラス",psychic:"サイコ",misty:"ミスト"}[ctx.field]||ctx.field));
    if(ctx.wall!=="none")logs.push("壁："+({physical:"物理",special:"特殊",both:"両壁"}[ctx.wall]||ctx.wall));
    $("logs").replaceChildren();
    logs.forEach(msg=>{const li=document.createElement("li");li.textContent=msg;$("logs").append(li);});
    if(!logs.length){const li=document.createElement("li");li.textContent="発動した効果はありません。";$("logs").append(li);}
  }catch(err){$("error").textContent=err.message||String(err);}
}
let calcQueued=false;
function autoCalculate(){
 updateStatDisplays();
 if(calcQueued)return;calcQueued=true;
 requestAnimationFrame(()=>{calcQueued=false;const a=selectedPokemon("attacker"),d=selectedPokemon("defender"),m=selectedMove();if(a&&d&&m)calculate();});
}
async function init(){
 try{
  [state.pokemon,state.moves,state.abilities,state.items]=await Promise.all([loadCSV(DATA_FILES.pokemon),loadCSV(DATA_FILES.moves),loadCSV(DATA_FILES.abilities),loadCSV(DATA_FILES.items)]);
  try{state.box=JSON.parse(localStorage.getItem("poke-calc.box.v1")||"[]");if(!Array.isArray(state.box))state.box=[];}catch{state.box=[];}
  ensureCombatantProfiles();
  on("swapPokemon","click",swapPokemonSides);
  on("attackerMegaToggle","click",()=>cycleMegaForm("attacker"));
  on("defenderMegaToggle","click",()=>cycleMegaForm("defender"));
  setupSuggestions("attacker","attackerSuggestions",pokemonSuggestions,()=>handlePokemonChange("attacker"));
  setupSuggestions("defender","defenderSuggestions",pokemonSuggestions,()=>handlePokemonChange("defender"));
  setupSuggestions("move","moveSuggestions",moveSuggestions,()=>{updateStatDisplays();autoCalculate();});
  setupSuggestions("attackerItem","attackerItemSuggestions",itemSuggestions,autoCalculate);
  setupSuggestions("defenderItem","defenderItemSuggestions",itemSuggestions,autoCalculate);
  ["attacker","defender"].forEach(id=>{on(id,"change",()=>handlePokemonChange(id));on(id,"input",()=>{state.megaForm[id]=0;updateMegaToggle(id);updateAbilities();autoCalculate();});});
  on("move","input",onMoveChanged);
  on("move","change",onMoveChanged);
  ["attackerItem","defenderItem"].forEach(id=>on(id,"input",autoCalculate));
  on("hpDisplayToggle","click",toggleHpDisplay);
  ["defenderCurrentHp","attackerCurrentHp",...["attacker","defender"].flatMap(side=>["H","A","B","C","D","S"].map(stat=>side+"Effort"+stat))].forEach(id=>on(id,"input",()=>{updateEffortLabels();saveVisibleProfile(id.startsWith("attacker")?"attacker":"defender");updateStatDisplays();autoCalculate();}));
  ["attackerItem","defenderItem"].forEach(id=>on(id,"input",()=>{saveVisibleProfile(id.startsWith("attacker")?"attacker":"defender",);autoCalculate();}));
  ["attackerAbility","defenderAbility"].forEach(id=>on(id,"change",()=>{const side=id.startsWith("attacker")?"attacker":"defender";if((state.megaForm[side]||0)===0)state.abilityMemory[side]=$(id).value;saveVisibleProfile(side);autoCalculate();}));
  ["attackerAbilityOn","defenderAbilityOn","attackerItemOn","defenderItemOn"].forEach(id=>on(id,"change",()=>{saveVisibleProfile(id.startsWith("attacker")?"attacker":"defender");autoCalculate();}));
  document.querySelectorAll("[data-condition] button").forEach(b=>b.addEventListener("click",()=>{setCondition(b.closest("[data-condition]").dataset.condition,b.dataset.value);autoCalculate();}));
  ["attackerAbility","defenderAbility"].forEach(id=>on(id,"change",()=>{const side=id.startsWith("attacker")?"attacker":"defender";if((state.megaForm[side]||0)===0)state.abilityMemory[side]=$(id).value;saveVisibleProfile(side);autoCalculate();}));
  ["attackerAbilityOn","defenderAbilityOn","attackerItemOn","defenderItemOn"].forEach(id=>on(id,"change",autoCalculate));
  for(const side of ["attacker","defender"])for(const stat of ["A","B","C","D","S"])setNature(side+":"+stat,1);
  updateStageControls();
  setCondition("weather","none");setCondition("field","none");setCondition("wall","none");
  updateEffortLabels();updateAbilities();updateStatDisplays();
 }catch(err){$("error").textContent=err.message||String(err);}
}
document.addEventListener("DOMContentLoaded",()=>{
 // ランク操作はCSV読み込みに失敗しても反応するよう、初期化処理より先に登録する。
 document.querySelectorAll("[data-nature]").forEach(b=>b.addEventListener("click",()=>{cycleNature(b.dataset.nature);saveVisibleProfile(b.dataset.nature.split(":")[0]);}));
 document.querySelectorAll("[data-stage-key]").forEach(b=>b.addEventListener("click",()=>changeStage(b.dataset.stageKey,Number(b.dataset.stageDelta))));
 updateStageControls();
 init();
});
