/* Adapter for @smogon/calc.
 * Generation 9 rules are used as a temporary approximation, not Champions rules.
 */
(() => {
  function getCalc() {
    const library = window.calc || window.Calc;
    if (!library || typeof library.calculate !== "function") {
      throw new Error("@smogon/calcを読み込めませんでした。ページを再読み込みしてください。");
    }
    return library;
  }

  function calculateDamage(input) {
    const library=getCalc(), gen=library.Generations?.get?library.Generations.get(9):9;
    const attacker=new library.Pokemon(gen,input.attacker.en,{level:input.attacker.level,nature:"Serious",evs:input.attacker.evs});
    const defender=new library.Pokemon(gen,input.defender.en,{level:input.defender.level,nature:"Serious",evs:input.defender.evs});
    for(const [stat,multiplier] of Object.entries(input.attacker.multipliers||{})) attacker.stats[stat]=Math.floor(attacker.stats[stat]*multiplier);
    for(const [stat,multiplier] of Object.entries(input.defender.multipliers||{})) defender.stats[stat]=Math.floor(defender.stats[stat]*multiplier);
    const move=new library.Move(gen,input.move.en), result=library.calculate(gen,attacker,defender,move);
    const [min,max]=result.range(), hp=defender.stats?.hp;
    if(!hp) throw new Error("防御側の最大HPを取得できませんでした。");
    return {min,max,hp,minPercent:min/hp*100,maxPercent:max/hp*100,description:result.fullDesc()};
  }

  window.DamageCalculator = { calculateDamage };
})();
