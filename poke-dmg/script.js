(() => {
  const $ = id => document.getElementById(id);
  const natures = [
    ["Hardy","がんばりや"],["Lonely","さみしがり"],["Brave","ゆうかん"],["Adamant","いじっぱり"],["Naughty","やんちゃ"],
    ["Bold","ずぶとい"],["Docile","すなお"],["Relaxed","のんき"],["Impish","わんぱく"],["Lax","のうてんき"],
    ["Timid","おくびょう"],["Hasty","せっかち"],["Serious","まじめ"],["Jolly","ようき"],["Naive","むじゃき"],
    ["Modest","ひかえめ"],["Mild","おっとり"],["Quiet","れいせい"],["Bashful","てれや"],["Rash","うっかりや"],
    ["Calm","おだやか"],["Gentle","おとなしい"],["Sassy","なまいき"],["Careful","しんちょう"],["Quirky","きまぐれ"]
  ];
  const selected = { attacker: null, defender: null, move: null };
  const natureChanges = {
    Lonely:["atk","def"], Brave:["atk","spe"], Adamant:["atk","spa"], Naughty:["atk","spd"],
    Bold:["def","atk"], Relaxed:["def","spe"], Impish:["def","spa"], Lax:["def","spd"],
    Timid:["spe","atk"], Hasty:["spe","def"], Jolly:["spe","spa"], Naive:["spe","spd"],
    Modest:["spa","atk"], Mild:["spa","def"], Quiet:["spa","spe"], Rash:["spa","spd"],
    Calm:["spd","atk"], Gentle:["spd","def"], Sassy:["spd","spe"], Careful:["spd","spa"]
  };
  const statBindings = [
    ["attacker","attacker-hp-ev","hp","hp"],
    ["attacker","attacker-atk-ev","attack","atk"],
    ["attacker","attacker-spa-ev","special-attack","spa"],
    ["defender","defender-hp-ev","hp","hp"],
    ["defender","defender-def-ev","defense","def"],
    ["defender","defender-spd-ev","special-defense","spd"]
  ];

  function fillNatures() {
    for (const id of ["attacker-nature", "defender-nature"]) {
      $(id).innerHTML = natures.map(([en, ja]) => `<option value="${en}">${ja}</option>`).join("");
    }
  }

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

  function natureMultiplier(nature, stat) {
    const change = natureChanges[nature];
    if (!change) return 1;
    if (change[0] === stat) return 1.1;
    if (change[1] === stat) return 0.9;
    return 1;
  }

  function actualStat(base, level, sp, stat, nature) {
    if (!base || !level) return "—";
    const ev = Math.round(sp * 252 / 32);
    const core = Math.floor(((2 * base + 31 + Math.floor(ev / 4)) * level) / 100);
    if (stat === "hp") return core + level + 10;
    return Math.floor((core + 5) * natureMultiplier(nature, stat));
  }

  function updateStatPreviews() {
    for (const [side, id, baseKey, stat] of statBindings) {
      const pokemon = selected[side];
      const slider = $(id);
      const valueOutput = $(`${id}-value`);
      const spOutput = $(`${id}-sp`);
      if (spOutput) spOutput.textContent = slider.value;
      if (!valueOutput) continue;
      const level = Number($(`${side}-level`).value) || 50;
      const nature = $(`${side}-nature`).value;
      valueOutput.textContent = pokemon
        ? actualStat(pokemon.stats[baseKey], level, Number(slider.value), stat, nature)
        : "—";
    }
  }

  function bindStatControls() {
    for (const [, id] of statBindings) {
      $(id).addEventListener("input", updateStatPreviews);
    }
    for (const id of ["attacker-level","defender-level","attacker-nature","defender-nature"]) {
      $(id).addEventListener("input", updateStatPreviews);
      $(id).addEventListener("change", updateStatPreviews);
    }
    for (const [side, nameId, hintId] of [
      ["attacker","attacker-name","attacker-hint"],
      ["defender","defender-name","defender-hint"]
    ]) {
      $(nameId).addEventListener("change", async () => {
        const name = $(nameId).value.trim();
        if (!name) { selected[side] = null; updateStatPreviews(); return; }
        try { await resolve(side, name, hintId); updateStatPreviews(); }
        catch { updateStatPreviews(); }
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
          nature: $("attacker-nature").value,
          evs: { hp: number("attacker-hp-ev"), atk: number("attacker-atk-ev"), spa: number("attacker-spa-ev") }
        },
        defender: {
          en: defender.en,
          level: Number($("defender-level").value) || 50,
          nature: $("defender-nature").value,
          evs: { hp: number("defender-hp-ev"), def: number("defender-def-ev"), spd: number("defender-spd-ev") }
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

  fillNatures();
  bindStatControls();
  $("calculate-button").addEventListener("click", calculate);
})();
