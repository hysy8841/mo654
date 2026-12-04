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
    const range = result.range();
    const damage = result.damage;
    const rolls = Array.isArray(damage) ? damage : [damage];
    const min = Math.min(...rolls);
    const max = Math.max(...rolls);
    const percent = result.range();
    return {
      min,
      max,
      minPercent: percent[0],
      maxPercent: percent[1],
      description: result.fullDesc()
    };
  }

  window.DamageCalculator = { calculateDamage };
})();
