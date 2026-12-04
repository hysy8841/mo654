window.DamageCalculator = window.DamageCalculator || {};
(() => {
function getCalc(){
  const lib=window.calc||window.Calc;
  if(!lib||typeof lib.calculate!=="function")throw Error("@smogon/calcの読み込みに失敗しました。ページを再読み込みしてください。");
  return lib;
}
function calculateDamage(input){
  const lib=getCalc(),gen=lib.Generations?.get?lib.Generations.get(9):9;
  const make=data=>new lib.Pokemon(gen,data.en,{level:50,nature:"Serious",evs:data.evs,item:data.item,ability:data.ability});
  const attacker=make(input.attacker),defender=make(input.defender);
  for(const [s,m] of Object.entries(input.attacker.multipliers||{}))attacker.stats[s]=Math.floor(attacker.stats[s]*m);
  for(const [s,m] of Object.entries(input.defender.multipliers||{}))defender.stats[s]=Math.floor(defender.stats[s]*m);
  const result=lib.calculate(gen,attacker,defender,new lib.Move(gen,input.move.en)),damage=result.damage;
  let min,max;
  const flatDamage=Array.isArray(damage)?damage.flat(Infinity):[damage];
  if(flatDamage.length&&flatDamage.every(x=>x===0)){min=0;max=0;}else [min,max]=result.range();
  const hp=defender.stats.hp;
  if(!hp)throw Error("防御側の最大HPを取得できませんでした。");
  return{min,max,hp,minPercent:min/hp*100,maxPercent:max/hp*100,description:min===0&&max===0?"ダメージは0です。":result.fullDesc()};
}
window.DamageCalculator.calculateDamage=calculateDamage;
})();