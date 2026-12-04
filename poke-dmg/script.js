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
    return Math.max(0, Math.min(252, value));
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
  $("calculate-button").addEventListener("click", calculate);
})();
