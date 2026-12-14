"use strict";

const DATA_FILES = { pokemon:"./poke.csv", moves:"./move.csv", abilities:"./abil.csv", items:"./item.csv" };
const $ = id => document.getElementById(id);
const state = { pokemon:[], moves:[], abilities:[], items:[], attackNature:1, defenseNature:1, conditions:{weather:"none",field:"none",wall:"none"}, box:[] };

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
  const res=await fetch(path);
  if(!res.ok) throw new Error("CSV読み込み失敗: "+path+" ("+res.status+")");
  return parseCSV(await res.text());
}
function fillSuggestions(id, rows){const list=$(id+"List");if(!list)return;list.replaceChildren();rows.forEach(row=>{const o=document.createElement("option");o.value=row.name;list.append(o);});}
function findByName(rows,name){return rows.find(r=>r.name===name)||null;}
function boxEntry(name){return state.box.find(p=>p.nickname===name)||null;}
function findPokemon(name){const p=boxEntry(name);return findByName(state.pokemon,p?p.species:name);}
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
function pokemonSuggestions(){return [...state.box.map(p=>({label:p.nickname,value:p.nickname,note:p.species})),...state.pokemon.map(p=>({label:p.name,value:p.name}))];}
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
function itemSuggestions(){return state.items.map(p=>({label:p.name,value:p.name}));}
function updateEffortLabels(){["attackEffort","hpEffort","defenseEffort"].forEach(id=>{const o=$(id+"Value");if(o)o.textContent=$(id).value;});}
function updateStatDisplays(){
 const a=selectedPokemon("attacker"),d=selectedPokemon("defender"),m=selectedMove();
 const as=m?.attackStat==="C"?"C":"A",ds=m?.defenseStat==="D"?"D":"B";
 $("attackStatLabel").textContent=as;
 $("defenseStatLabel").textContent=ds;
 $("attackStatValue").textContent=a?calcStat(a[as.toLowerCase()],Number($("attackEffort").value),natureValue("attackNature"))+" ("+$("attackEffort").value+")":"--- ("+$("attackEffort").value+")";
 $("defenseStatValue").textContent=d?calcStat(d[ds.toLowerCase()],Number($("defenseEffort").value),natureValue("defenseNature"))+" ("+$("defenseEffort").value+")":"--- ("+$("defenseEffort").value+")";
 $("hpStatValue").textContent=d?calcStat(d.h,Number($("hpEffort").value),1,true)+" ("+$("hpEffort").value+")":"--- ("+$("hpEffort").value+")";
}
function applyBoxEntry(side,p){
 const effort=k=>Number(p.stats?.[k]||0),stat=side==="attacker"?(selectedMove()?.attackStat||"A"):(selectedMove()?.defenseStat||"B");
 if(side==="attacker"){$("attackEffort").value=effort(stat);setNature("attackNature",p.nature?.[1]===stat?1.1:p.nature?.[2]===stat?0.9:1);$("attackerItem").value=p.item||"";}
 else{$("hpEffort").value=effort("H");$("defenseEffort").value=effort(stat);setNature("defenseNature",p.nature?.[1]===stat?1.1:p.nature?.[2]===stat?0.9:1);$("defenderItem").value=p.item||"";}
 updateEffortLabels();updateStatDisplays();
 const aid=side==="attacker"?"attackerAbility":"defenderAbility";
 if(p.ability&&[...$(aid).options].some(o=>o.value===p.ability))$(aid).value=p.ability;
}
function handlePokemonChange(id){updateAbilities();const p=boxEntry($(id).value.trim());if(p)applyBoxEntry(id==="attacker"?"attacker":"defender",p);autoCalculate();}
function setCondition(name,value){state.conditions[name]=value;document.querySelectorAll('[data-condition="'+name+'"] button').forEach(b=>b.classList.toggle("active",b.dataset.value===value));}

function natureValue(id){return Number(state[id]||1);}
function setNature(id,value){state[id]=Number(value);document.querySelectorAll('[data-nature="'+id+'"]').forEach(b=>b.classList.toggle("active",Number(b.dataset.value)===Number(value)));}
function selectedPokemon(id){return findPokemon($(id).value.trim());}
function selectedMove(){return findByName(state.moves,$("move").value.trim());}
function numberInput(id,min,max){
  const el=$(id), n=Number(el.value);
  if(!Number.isInteger(n)||n<min||n>max) throw new Error(el.previousElementSibling?.textContent+"は"+min+"〜"+max+"で入力してください。");
  return n;
}
function calcStat(base, effort, nature, isHP=false){
  // Champions: Lv.50・個体値31固定。能力ポイントは1ptごとに実数値へ加算。
  return isHP ? Number(base)+75+effort : Math.floor((Number(base)+20+effort)*nature);
}
function getAbilityNames(row){
  return ["abil1","abil2","abil3"].map(k=>row?.[k]).filter(Boolean);
}
function fillAbilitySelect(id,row){
  const el=$(id), names=getAbilityNames(row); el.replaceChildren();
  const none=document.createElement("option");none.value="";none.textContent="特性なし";el.append(none);
  names.forEach(name=>{const o=document.createElement("option");o.value=name;o.textContent=name;el.append(o);});
  if(names.length) el.value=names[0];
}
function updateAbilities(){fillAbilitySelect("attackerAbility",selectedPokemon("attacker"));fillAbilitySelect("defenderAbility",selectedPokemon("defender"));updateStatDisplays();}
function makePokemon(row,side){
  const atkEff=side==="attacker"?numberInput("attackEffort",0,32):0;
  const hpEff=side==="defender"?numberInput("hpEffort",0,32):0;
  const defEff=side==="defender"?numberInput("defenseEffort",0,32):0;
  const atkNature=side==="attacker"?natureValue("attackNature"):1;
  const defNature=side==="defender"?natureValue("defenseNature"):1;
  const move=selectedMove(); const attackKind=move?.attackStat==="C"?"special":"physical", defenseKind=move?.defenseStat==="D"?"special":"physical";
  return {
    pokemon:row.name,type1:row.type1,type2:row.type2||"",
    hp:calcStat(row.h,hpEff,1,true),maxHp:calcStat(row.h,hpEff,1,true),hpRate:1,
    attack:side==="attacker"&&attackKind==="physical"?calcStat(row.a,atkEff,atkNature):calcStat(row.a,0,1),
    specialAttack:side==="attacker"&&attackKind==="special"?calcStat(row.c,atkEff,atkNature):calcStat(row.c,0,1),
    defense:side==="defender"&&defenseKind==="physical"?calcStat(row.b,defEff,defNature):calcStat(row.b,0,1),
    specialDefense:side==="defender"&&defenseKind==="special"?calcStat(row.d,defEff,defNature):calcStat(row.d,0,1),
    speed:calcStat(row.s,0,1),damageImmunity:[]
  };
}
function createContext(attacker,defender,move){
 return {
  attacker:{...attacker,attackMultiplier:1,defenseMultiplier:1,specialAttackMultiplier:1,specialDefenseMultiplier:1},
  defender:{...defender,attackMultiplier:1,defenseMultiplier:1,specialAttackMultiplier:1,specialDefenseMultiplier:1},
  move:{...move,power:Number(move.power),powerMultiplier:1,damageMultiplier:1},
  damage:{typeMultiplier:1,weatherMultiplier:1,fieldMultiplier:1,abilityMultiplier:1,itemMultiplier:1,otherMultiplier:1},
  weather:state.conditions.weather,field:state.conditions.field,wall:state.conditions.wall,logs:[],effectTarget:null
 };
}
function runEffect(source,ctx){if(source&&source.trim()) new Function("ctx",source)(ctx);}
function effectLog(ctx,text){ctx.logs.push(text);}
function applyBuiltinAbility(ctx,name,side){
 const self=ctx[side],opponent=ctx[side==="attacker"?"defender":"attacker"],move=ctx.move;
 const type=move.type,power=Number(move.power)||0;
 const physical=move.attackStat==="A",special=move.attackStat==="C";
 const boost=(n,label)=>{if(physical)self.attackMultiplier*=n;else if(special)self.specialAttackMultiplier*=n;effectLog(ctx,"特性「"+name+"」："+label);};
 const immune=t=>{if(type===t){ctx.defender.damageImmunity.push(type);effectLog(ctx,"特性「"+name+"」で技を無効化");}};
 if(side==="attacker"){
  if(name==="てきおうりょく"){self.stabMultiplier=2;effectLog(ctx,"特性「てきおうりょく」：タイプ一致補正を2倍");}
  else if(name==="ちからもち"||name==="ヨガパワー"){if(physical)boost(2,"物理攻撃2倍");}
  else if(name==="はりきり"){if(physical)boost(1.5,"物理攻撃1.5倍");}
  else if(name==="テクニシャン"&&power<=60){move.powerMultiplier*=1.5;effectLog(ctx,"特性「テクニシャン」：威力1.5倍");}
  else if(name==="てつのこぶし"&&["アームハンマー","かみなりパンチ","きあいパンチ","グロウパンチ","コメットパンチ","シャドーパンチ","スカイアッパー","ドレインパンチ","ばくれつパンチ","パンチグローブ対象技","ほのおのパンチ","マッハパンチ","メガトンパンチ","れいとうパンチ"].includes(move.name)){move.powerMultiplier*=1.2;effectLog(ctx,"特性「てつのこぶし」：パンチ技の威力1.2倍");}
  else if(name==="もうか"&&type==="ほのお"&&self.hp<=Math.floor(self.maxHp/3)){move.powerMultiplier*=1.5;effectLog(ctx,"特性「もうか」：ほのお技の威力1.5倍");}
  else if(name==="しんりょく"&&type==="くさ"&&self.hp<=Math.floor(self.maxHp/3)){move.powerMultiplier*=1.5;effectLog(ctx,"特性「しんりょく」：くさ技の威力1.5倍");}
  else if(name==="げきりゅう"&&type==="みず"&&self.hp<=Math.floor(self.maxHp/3)){move.powerMultiplier*=1.5;effectLog(ctx,"特性「げきりゅう」：みず技の威力1.5倍");}
  else if(name==="むしのしらせ"&&type==="むし"&&self.hp<=Math.floor(self.maxHp/3)){move.powerMultiplier*=1.5;effectLog(ctx,"特性「むしのしらせ」：むし技の威力1.5倍");}
  else if(name==="サンパワー"&&special&&ctx.weather==="sun"){self.specialAttackMultiplier*=1.5;effectLog(ctx,"特性「サンパワー」：晴時の特攻1.5倍");}
  else if(name==="すなのちから"&&["じめん","いわ","はがね"].includes(type)&&ctx.weather==="sand"){move.powerMultiplier*=1.3;effectLog(ctx,"特性「すなのちから」：砂嵐時の対象技1.3倍");}
  else if(name==="アナライズ"&&self.speed<opponent.speed){move.powerMultiplier*=1.3;effectLog(ctx,"特性「アナライズ」：後攻時の技威力1.3倍");}
  else if(name==="すいほう"&&type==="みず"){move.powerMultiplier*=2;effectLog(ctx,"特性「すいほう」：みず技の威力2倍");}
  else if(name==="スカイスキン"&&type==="ノーマル"){move.type="ひこう";move.powerMultiplier*=1.2;effectLog(ctx,"特性「スカイスキン」：ノーマル技をひこうタイプに変化・威力1.2倍");}
  else if(name==="フェアリースキン"&&type==="ノーマル"){move.type="フェアリー";move.powerMultiplier*=1.2;effectLog(ctx,"特性「フェアリースキン」：ノーマル技をフェアリータイプに変化・威力1.2倍");}
  else if(name==="フリーズスキン"&&type==="ノーマル"){move.type="こおり";move.powerMultiplier*=1.2;effectLog(ctx,"特性「フリーズスキン」：ノーマル技をこおりタイプに変化・威力1.2倍");}
  else if(name==="ドラゴンスキン"&&type==="ノーマル"){move.type="ドラゴン";move.powerMultiplier*=1.2;effectLog(ctx,"特性「ドラゴンスキン」：ノーマル技をドラゴンタイプに変化・威力1.2倍");}
 }else{
  if(name==="あついしぼう"&&["ほのお","こおり"].includes(type)){ctx.damage.abilityMultiplier*=.5;effectLog(ctx,"特性「あついしぼう」：ほのお・こおり技のダメージ半減");}
  else if(name==="たいねつ"&&type==="ほのお"){ctx.damage.abilityMultiplier*=.5;effectLog(ctx,"特性「たいねつ」：ほのお技のダメージ半減");}
  else if(name==="ファーコート"&&physical){self.defenseMultiplier*=2;effectLog(ctx,"特性「ファーコート」：物理防御2倍");}
  else if(name==="マルチスケイル"&&self.hp===self.maxHp){ctx.damage.abilityMultiplier*=.5;effectLog(ctx,"特性「マルチスケイル」：満タン時のダメージ半減");}
  else if(name==="フィルター"&&typeEffectiveness(type,self)>1){ctx.damage.abilityMultiplier*=.75;effectLog(ctx,"特性「フィルター」：弱点ダメージ0.75倍");}
  else if(name==="ハードロック"&&typeEffectiveness(type,self)>1){ctx.damage.abilityMultiplier*=.75;effectLog(ctx,"特性「ハードロック」：弱点ダメージ0.75倍");}
  else if(name==="ふゆう")immune("じめん");
  else if(name==="ちくでん")immune("でんき");
  else if(name==="ちょすい")immune("みず");
  else if(name==="そうしょく")immune("くさ");
  else if(name==="どしょく")immune("じめん");
  else if(name==="もらいび"&&type==="ほのお"){ctx.defender.damageImmunity.push(type);effectLog(ctx,"特性「もらいび」でほのお技を無効化");}
  else if(name==="すいほう"&&type==="ほのお"){ctx.damage.abilityMultiplier*=.5;effectLog(ctx,"特性「すいほう」：ほのお技のダメージ半減");}
 }
}
const RESIST_BERRIES={"オッカのみ":"ほのお","イトケのみ":"みず","ソクノのみ":"でんき","リンドのみ":"くさ","ヨプのみ":"かくとう","ビアーのみ":"どく","シュカのみ":"じめん","バコウのみ":"ひこう","ヨロギのみ":"いわ","リリバのみ":"はがね","ハバンのみ":"ドラゴン","ナモのみ":"あく","カシブのみ":"ゴースト","ロゼルのみ":"フェアリー","ヤチェのみ":"こおり"};
const TYPE_ITEMS={"りゅうのキバ":"ドラゴン","きせきのタネ":"くさ","しんぴのしずく":"みず","ようせいのハネ":"フェアリー","じしゃく":"でんき","くろいメガネ":"あく","もくたん":"ほのお","メタルコート":"はがね","とけないこおり":"こおり","するどいくちばし":"ひこう","くろおび":"かくとう","かたいいし":"いわ","のろいのおふだ":"ゴースト","シルクのスカーフ":"ノーマル","ぎんのこな":"むし","やわらかいすな":"じめん"};
function applyBuiltinItem(ctx,name,side){
 const self=ctx[side],move=ctx.move,physical=move.attackStat==="A",special=move.attackStat==="C";
 if(side==="attacker"){
  if(name==="こだわりハチマキ"&&physical){self.attackMultiplier*=1.5;effectLog(ctx,"こだわりハチマキ：攻撃1.5倍");}
  else if(name==="こだわりメガネ"&&special){self.specialAttackMultiplier*=1.5;effectLog(ctx,"こだわりメガネ：特攻1.5倍");}
  else if(name==="いのちのたま"){ctx.damage.itemMultiplier*=1.3;effectLog(ctx,"いのちのたま：与ダメージ1.3倍");}
  else if(name==="たつじんのおび"&&typeEffectiveness(move.type,ctx.defender)>1){ctx.damage.itemMultiplier*=1.2;effectLog(ctx,"たつじんのおび：弱点ダメージ1.2倍");}
  else if(name==="ちからのハチマキ"&&physical){self.attackMultiplier*=1.1;effectLog(ctx,"ちからのハチマキ：物理技のダメージ1.1倍");}
  else if(name==="ものしりメガネ"&&special){self.specialAttackMultiplier*=1.1;effectLog(ctx,"ものしりメガネ：特殊技のダメージ1.1倍");}
  else if(TYPE_ITEMS[name]===move.type){ctx.damage.itemMultiplier*=1.2;effectLog(ctx,"持ち物「"+name+"」：タイプ一致技のダメージ1.2倍");}
  else if(name==="でんきだま"&&self.pokemon==="ピカチュウ"&&physical){self.attackMultiplier*=2;effectLog(ctx,"でんきだま：ピカチュウの攻撃2倍");}
 }else{
  if(name==="とつげきチョッキ"&&special){self.specialDefenseMultiplier*=1.5;effectLog(ctx,"とつげきチョッキ：特防1.5倍");}
  else if(RESIST_BERRIES[name]===move.type&&typeEffectiveness(move.type,ctx.defender)>1){ctx.damage.itemMultiplier*=.5;effectLog(ctx,"持ち物「"+name+"」：弱点技のダメージ半減");}
  else if(name==="ふうせん"&&move.type==="じめん"){ctx.defender.damageImmunity.push("じめん");effectLog(ctx,"ふうせん：じめん技を無効化");}
 }
}
function applyAbility(ctx,abilityName,side,enabled){
 if(!enabled||!abilityName)return;
 const entry=findByName(state.abilities,abilityName);if(!entry)return;
 ctx.effectTarget=ctx[side];
 const before=ctx.logs.length;
 if(entry.effect&&entry.effect.trim())runEffect(entry.effect,ctx);
 else applyBuiltinAbility(ctx,abilityName,side);
 if(ctx.logs.length===before)effectLog(ctx,"特性「"+abilityName+"」：この効果はまだ計算に未対応です");
}
function applyItem(ctx,itemName,side,enabled){
 if(!enabled||!itemName)return;
 const entry=findByName(state.items,itemName);if(!entry)return;
 ctx.effectTarget=ctx[side];
 const before=ctx.logs.length;
 if(entry.effect&&entry.effect.trim())runEffect(entry.effect,ctx);
 else applyBuiltinItem(ctx,itemName,side);
 if(ctx.logs.length===before)effectLog(ctx,"持ち物「"+itemName+"」：この効果はまだ計算に未対応です");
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
  if(ctx.field==="psychic"&&type==="エスパー")ctx.damage.fieldMultiplier*=1.3;
  if(ctx.field==="misty"&&type==="ドラゴン")ctx.damage.fieldMultiplier*=.5;
  if((ctx.wall==="physical"||ctx.wall==="both")&&category==="physical")ctx.damage.otherMultiplier*=.5;
  if((ctx.wall==="special"||ctx.wall==="both")&&category==="special")ctx.damage.otherMultiplier*=.5;
}
function calculateDamage(ctx){
  const move=ctx.move,atk=ctx.attacker,def=ctx.defender;
  if(move.category==="status"||move.power<=0)return {min:0,max:0,effectiveness:1};
  if(def.damageImmunity.includes(move.type))return {min:0,max:0,effectiveness:0};
  const physical=move.attackStat==="A";
  const attack=(physical?atk.attack:atk.specialAttack)*(physical?atk.attackMultiplier:atk.specialAttackMultiplier);
  const defense=(physical?def.defense:def.specialDefense)*(physical?def.defenseMultiplier:def.specialDefenseMultiplier);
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
    move.category=move.attackStat==="A"?"physical":move.attackStat==="C"?"special":"status";
    if(move.calcStatus==="個別計算未対応")throw new Error("この技は個別計算に未対応です。");
    const ctx=createContext(attacker,defender,move);
    
    applyAbility(ctx,$("attackerAbility").value,"attacker",$("attackerAbilityOn").checked);
    applyAbility(ctx,$("defenderAbility").value,"defender",$("defenderAbilityOn").checked);
    applyItem(ctx,$("attackerItem").value.trim(),"attacker",$("attackerItemOn").checked);
    applyItem(ctx,$("defenderItem").value.trim(),"defender",$("defenderItemOn").checked);
    applyBattleConditions(ctx);
    const result=calculateDamage(ctx);
    $("damage").textContent=result.min+"〜"+result.max+" ダメージ";
    const pct=defender.maxHp?(result.min/defender.maxHp*100).toFixed(1)+"〜"+(result.max/defender.maxHp*100).toFixed(1)+"%":"-";
    $("detail").textContent="防御側HP "+defender.maxHp+" / ダメージ割合 "+pct+" / タイプ相性 "+result.effectiveness+"倍";
    const logs=ctx.logs.slice();
    if(result.effectiveness===0)logs.push("技は無効です。");else logs.push("タイプ相性："+result.effectiveness+"倍");
    logs.push("実数値：攻撃側 "+(move.attackStat==="A"?attacker.attack:attacker.specialAttack)+" / 防御側 "+(move.defenseStat==="B"?defender.defense:defender.specialDefense));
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
function handlePokemonChange(id){
 updateAbilities();
 const p=boxEntry($(id).value.trim());
 if(p)applyBoxEntry(id==="attacker"?"attacker":"defender",p);
 autoCalculate();
}
async function init(){
 try{
  [state.pokemon,state.moves,state.abilities,state.items]=await Promise.all([loadCSV(DATA_FILES.pokemon),loadCSV(DATA_FILES.moves),loadCSV(DATA_FILES.abilities),loadCSV(DATA_FILES.items)]);
  try{state.box=JSON.parse(localStorage.getItem("poke-calc.box.v1")||"[]");if(!Array.isArray(state.box))state.box=[];}catch{state.box=[];}
  setupSuggestions("attacker","attackerSuggestions",pokemonSuggestions,()=>handlePokemonChange("attacker"));
  setupSuggestions("defender","defenderSuggestions",pokemonSuggestions,()=>handlePokemonChange("defender"));
  setupSuggestions("move","moveSuggestions",moveSuggestions,()=>{updateStatDisplays();autoCalculate();});
  setupSuggestions("attackerItem","attackerItemSuggestions",itemSuggestions,autoCalculate);
  setupSuggestions("defenderItem","defenderItemSuggestions",itemSuggestions,autoCalculate);
  ["attacker","defender"].forEach(id=>{$(id).addEventListener("change",()=>handlePokemonChange(id));$(id).addEventListener("input",()=>{updateAbilities();autoCalculate();});});
  $("move").addEventListener("input",()=>{const ap=boxEntry($("attacker").value.trim()),dp=boxEntry($("defender").value.trim());if(ap)applyBoxEntry("attacker",ap);if(dp)applyBoxEntry("defender",dp);updateStatDisplays();autoCalculate();});
  ["attackerItem","defenderItem"].forEach(id=>$(id).addEventListener("input",autoCalculate));
  ["attackEffort","hpEffort","defenseEffort"].forEach(id=>$(id).addEventListener("input",()=>{updateEffortLabels();autoCalculate();}));
  document.querySelectorAll("[data-nature]").forEach(b=>b.addEventListener("click",()=>{setNature(b.dataset.nature,b.dataset.value);autoCalculate();}));
  document.querySelectorAll("[data-condition] button").forEach(b=>b.addEventListener("click",()=>{setCondition(b.closest("[data-condition]").dataset.condition,b.dataset.value);autoCalculate();}));
  ["attackerAbility","defenderAbility","attackerAbilityOn","defenderAbilityOn","attackerItemOn","defenderItemOn"].forEach(id=>$(id).addEventListener("change",autoCalculate));
  setNature("attackNature",1);setNature("defenseNature",1);
  setCondition("weather","none");setCondition("field","none");setCondition("wall","none");
  updateEffortLabels();updateAbilities();updateStatDisplays();
 }catch(err){$("error").textContent=err.message||String(err);}
}
document.addEventListener("DOMContentLoaded",init);
