(() => {
  const $ = id => document.getElementById(id);
  const selected = { attacker: null, defender: null, move: null };
  const statBindings = [
    ["attacker","hp","hp","hp"],["attacker","atk","attack","atk"],["attacker","def","defense","def"],["attacker","spa","special-attack","spa"],["attacker","spd","special-defense","spd"],["attacker","spe","speed","spe"],
    ["defender","hp","hp","hp"],["defender","atk","attack","atk"],["defender","def","defense","def"],["defender","spa","special-attack","spa"],["defender","spd","special-defense","spd"],["defender","spe","speed","spe"]
  ];

  async function resolve(kind, value, hintId) {
    const hint = $(hintId);
    hint.textContent = "PokeAPIのデータを確認しています…";
    hint.classList.remove("error");
    try {
      const data = kind === "move" ? await PokeData.findMove(value) : await PokeData.findSpecies(value);
      selected[kind] = data;
      hint.textContent = kind === "move"
        ? `${data.ja} / ${data.en}・威力 ${data.power ?? "—"}・${data.damageClass}`
        : `${data.ja} / ${data.en}・タイプ: ${data.types.join(" / ")}`;
      return data;
    } catch (error) {
      selected[kind] = null;
      hint.textContent = error.message;
      hint.classList.add("error");
      throw error;
    }
  }

  function number(id, fallback = 0) {
    const value = Number($(id).value);
    if (!Number.isFinite(value)) return fallback;
    return Math.round(Math.max(0, Math.min(32, value)) * 252 / 32);
  }

  function actualStat(base, level, sp, stat, multiplier = 1) {
    if (!base || !level) return "—";
    const ev = Math.round(sp * 252 / 32);
    const core = Math.floor(((2 * base + 31 + Math.floor(ev / 4)) * level) / 100);
    return stat === "hp" ? core + level + 10 : Math.floor((core + 5) * multiplier);
  }
  function getMultiplier(side, key) {
    const el = $(side + "-" + key + "-nature");
    return el ? Number(el.value) : 1;
  }
  function updateStatPreviews() {
    for (const [side,key,baseKey,stat] of statBindings) {
      const slider=$(side+"-"+key+"-ev");
      $(side+"-"+key+"-ev-value").textContent=slider.value;
      const pokemon=selected[side], multiplier=stat==="hp"?1:getMultiplier(side,key);
      $(side+"-"+key+"-actual").textContent=pokemon ? actualStat(pokemon.stats[baseKey],Number($(side+"-level").value)||50,Number(slider.value),stat,multiplier) : "—";
    }
  }
  function bindStatControls() {
    for (const [side,key] of statBindings) {
      $(side+"-"+key+"-ev").addEventListener("input",updateStatPreviews);
      const nature=$(side+"-"+key+"-nature");
      if(nature) nature.addEventListener("change",updateStatPreviews);
    }
    for(const id of ["attacker-level","defender-level"]) {
      $(id).addEventListener("input",updateStatPreviews);
      $(id).addEventListener("change",updateStatPreviews);
    }
    for(const [side,nameId,hintId] of [["attacker","attacker-name","attacker-hint"],["defender","defender-name","defender-hint"]]) {
      $(nameId).addEventListener("change",async()=>{
        const name=$(nameId).value.trim();
        if(!name){selected[side]=null;updateStatPreviews();return;}
        try{await resolve(side,name,hintId);updateStatPreviews();}catch{updateStatPreviews();}
      });
    }
    updateStatPreviews();
  }

  function showError(message) {
    $("result-card").innerHTML = `<p class="error">${message}</p>`;
  }

  async function calculate() {
    const button = $("calculate-button");
    button.disabled = true;
    button.textContent = "計算中…";
    try {
      const attackerName = $("attacker-name").value.trim();
      const defenderName = $("defender-name").value.trim();
      const moveName = $("move-name").value.trim();
      if (!attackerName || !defenderName || !moveName) throw new Error("攻撃側・防御側のポケモンと技を入力してください。");
      const [attacker, defender, move] = await Promise.all([
        selected.attacker?.ja === attackerName ? selected.attacker : resolve("attacker", attackerName, "attacker-hint"),
        selected.defender?.ja === defenderName ? selected.defender : resolve("defender", defenderName, "defender-hint"),
        selected.move?.ja === moveName ? selected.move : resolve("move", moveName, "move-hint")
      ]);
      const result = DamageCalculator.calculateDamage({
        attacker: {
          en: attacker.en,
          level: Number($("attacker-level").value) || 50,
          nature: "Serious",
          evs: { hp:number("attacker-hp-ev"),atk:number("attacker-atk-ev"),def:number("attacker-def-ev"),spa:number("attacker-spa-ev"),spd:number("attacker-spd-ev"),spe:number("attacker-spe-ev") },
          multipliers:{atk:getMultiplier("attacker","atk"),def:getMultiplier("attacker","def"),spa:getMultiplier("attacker","spa"),spd:getMultiplier("attacker","spd"),spe:getMultiplier("attacker","spe")}
        },
        defender: {
          en: defender.en,
          level: Number($("defender-level").value) || 50,
          nature: "Serious",
          evs: { hp:number("defender-hp-ev"),atk:number("defender-atk-ev"),def:number("defender-def-ev"),spa:number("defender-spa-ev"),spd:number("defender-spd-ev"),spe:number("defender-spe-ev") },
          multipliers:{atk:getMultiplier("defender","atk"),def:getMultiplier("defender","def"),spa:getMultiplier("defender","spa"),spd:getMultiplier("defender","spd"),spe:getMultiplier("defender","spe")}
        },
        move
      });
      $("result-card").innerHTML = `
        <p class="result-title">${attacker.ja} の ${move.ja} → ${defender.ja}</p>
        <p class="damage-number">${result.min}～${result.max}</p>
        <p class="damage-percent">${Number(result.minPercent).toFixed(1)}% ～ ${Number(result.maxPercent).toFixed(1)}%</p>
        <p class="result-detail">${result.description}</p>
      `;
    } catch (error) {
      showError(error.message || "計算に失敗しました。");
    } finally {
      button.disabled = false;
      button.textContent = "ダメージを計算";
    }
  }

  bindStatControls();
  $("calculate-button").addEventListener("click", calculate);
})();
