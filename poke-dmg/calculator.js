/* Adapter for @smogon/calc.
 * This currently targets Generation 9 mechanics only, not Pokémon Champions.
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
    const library = getCalc();
    const gen = library.Generations?.get ? library.Generations.get(9) : 9;
    const attacker = new library.Pokemon(gen, input.attacker.en, {
      level: input.attacker.level,
      nature: input.attacker.nature,
      evs: input.attacker.evs
    });
    const defender = new library.Pokemon(gen, input.defender.en, {
      level: input.defender.level,
      nature: input.defender.nature,
      evs: input.defender.evs
    });
    const move = new library.Move(gen, input.move.en);
    const result = library.calculate(gen, attacker, defender, move);
    const [min, max] = result.range();
    const defenderHp = defender.stats?.hp;
    if (!defenderHp) {
      throw new Error("防御側のHPを取得できませんでした。");
    }
    return {
      min,
      max,
      minPercent: min / defenderHp * 100,
      maxPercent: max / defenderHp * 100,
      description: result.fullDesc()
    };
  }

  window.DamageCalculator = { calculateDamage };
})();
