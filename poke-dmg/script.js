(() => {
  const $ = id => document.getElementById(id);
  const STORAGE = "poke-dmg-rosters-v1";
  const stats = ["hp", "atk", "def", "spa", "spd", "spe"];
  const statNames = { hp: "H", atk: "A", def: "B", spa: "C", spd: "D", spe: "S" };
  let rosters = loadRosters();

  function loadRosters() {
    try {
      const value = JSON.parse(localStorage.getItem(STORAGE) || "{}");
      return { myPokemon: Array.isArray(value.myPokemon) ? value.myPokemon : [], guestPokemon: Array.isArray(value.guestPokemon) ? value.guestPokemon : [] };
    } catch {
      return { myPokemon: [], guestPokemon: [] };
    }
  }

  function saveRosters() {
    localStorage.setItem(STORAGE, JSON.stringify(rosters));
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  }

  function readForm(form) {
    const data = new FormData(form);
    const pokemon = String(data.get("pokemon") || "").trim();
    if (!pokemon) throw new Error("ポケモン名を入力してください。");
    const values = {};
    for (const stat of stats) {
      const raw = Number(data.get(stat) || 0);
      if (!Number.isInteger(raw) || raw < 0 || raw > 32) throw new Error(`${statNames[stat]}の努力値は0～32で入力してください。`);
      values[stat] = raw;
    }
    const nature = {};
    for (const stat of stats.slice(1)) nature[stat] = Number(data.get(`${stat}Nature`) || 0);
    const moves = [1, 2, 3, 4].map(index => String(data.get(`move${index}`) || "").trim());
    return { id: crypto.randomUUID(), pokemon, values, nature, moves };
  }

  function renderRoster(side) {
    const listId = side === "myPokemon" ? "my-register-list" : "guest-register-list";
    const selectId = side === "myPokemon" ? "my-select" : "guest-select";
    const list = $(listId);
    const select = $(selectId);
    const entries = rosters[side];
    list.innerHTML = entries.length
      ? entries.map(item => `<div class="registered-item"><span>${escapeHtml(item.pokemon)} <small>· ${item.moves.filter(Boolean).map(escapeHtml).join(" / ") || "技未登録"}</small></span><button type="button" data-delete="${item.id}" data-side="${side}">削除</button></div>`).join("")
      : '<p class="registered-empty">まだ登録されていません。</p>';
    const previous = select.value;
    select.innerHTML = '<option value="">登録ポケモンを選択</option>' + entries.map(item => `<option value="${item.id}">${escapeHtml(item.pokemon)}</option>`).join("");
    if (entries.some(item => item.id === previous)) select.value = previous;
    list.querySelectorAll("[data-delete]").forEach(button => {
      button.addEventListener("click", () => {
        rosters[side] = rosters[side].filter(item => item.id !== button.dataset.delete);
        saveRosters();
        renderAll();
        $("result-card").innerHTML = '<p class="result-placeholder">登録内容が変更されました。再計算してください。</p>';
      });
    });
  }

  function renderAll() {
    renderRoster("myPokemon");
    renderRoster("guestPokemon");
  }

  function resetForm(form) {
    form.reset();
    form.querySelectorAll('input[type="number"]').forEach(input => input.value = input.name === "hp" ? 0 : 0);
  }

  function setupForm(side, formId) {
    const form = $(formId);
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const submit = form.querySelector('button[type="submit"]');
      submit.disabled = true;
      submit.textContent = "登録中…";
      try {
        const entry = readForm(form);
        const species = await PokeData.findSpecies(entry.pokemon);
        entry.species = species;
        rosters[side].push(entry);
        saveRosters();
        renderAll();
        resetForm(form);
        form.closest("details").open = false;
      } catch (error) {
        alert(error.message || "登録に失敗しました。");
      } finally {
        submit.disabled = false;
        submit.textContent = "登録する";
      }
    });
  }

  function natureName(nature) {
    const up = Object.keys(nature).filter(stat => nature[stat] === 1);
    const down = Object.keys(nature).filter(stat => nature[stat] === -1);
    if (!up.length && !down.length) return "Hardy";
    if (up.length !== 1 || down.length !== 1) {
      throw new Error("性格補正は、↑を1つ・↓を1つにしてください（残りは「－」）。");
    }
    const pairs = {
      "atk-def":"Lonely", "atk-spe":"Brave", "atk-spa":"Adamant", "atk-spd":"Naughty",
      "def-atk":"Bold", "def-spe":"Relaxed", "def-spa":"Impish", "def-spd":"Lax",
      "spe-atk":"Timid", "spe-def":"Hasty", "spe-spa":"Jolly", "spe-spd":"Naive",
      "spa-atk":"Modest", "spa-def":"Mild", "spa-spe":"Quiet", "spa-spd":"Rash",
      "spd-atk":"Calm", "spd-def":"Gentle", "spd-spe":"Sassy", "spd-spa":"Careful"
    };
    const name = pairs[`${up[0]}-${down[0]}`];
    if (!name) throw new Error("この性格補正の組み合わせは指定できません。");
    return name;
  }

  function toSmogonEvs(values) {
    return Object.fromEntries(stats.map(stat => [stat, Math.min(252, Math.round(values[stat] * 252 / 32))]));
  }

  async function resolveEntry(entry) {
    const species = entry.species || await PokeData.findSpecies(entry.pokemon);
    const moves = await Promise.all(entry.moves.map(name => name ? PokeData.findMove(name) : null));
    return { ...entry, species, resolvedMoves: moves };
  }

  function resultRow(move, result) {
    if (!move) return '<div class="damage-row"><span class="damage-move">—</span><span class="hp-track"></span><span class="damage-value">未登録</span></div>';
    if (result.error) return `<div class="damage-row"><span class="damage-move">${escapeHtml(move.ja)}</span><span class="hp-track"></span><span class="damage-value">計算不可<small>${escapeHtml(result.error)}</small></span></div>`;
    const width = Math.max(0, Math.min(100, result.max / result.hp * 100));
    return `<div class="damage-row"><span class="damage-move">${escapeHtml(move.ja)}</span><span class="hp-track"><span class="hp-fill" style="display:block;width:${width}%"></span></span><span class="damage-value">${result.min}～${result.max}/${result.hp}<small>${result.minPercent.toFixed(1)}～${result.maxPercent.toFixed(1)}%</small></span></div>`;
  }

  function directionHtml(title, sideClass, rows) {
    return `<section class="result-direction"><h3 class="direction-title"><span class="${sideClass}">${title}</span></h3>${rows.join("")}</section>`;
  }

  async function calculateDirection(attacker, defender) {
    const rows = [];
    for (const move of attacker.resolvedMoves) {
      if (!move) {
        rows.push(resultRow(null, null));
        continue;
      }
      try {
        const nature = natureName(attacker.nature);
        const result = DamageCalculator.calculateDamage({
          attacker: { en: attacker.species.en, level: 50, nature, evs: toSmogonEvs(attacker.values) },
          defender: { en: defender.species.en, level: 50, nature: natureName(defender.nature), evs: toSmogonEvs(defender.values) },
          move
        });
        rows.push(resultRow(move, result));
      } catch (error) {
        rows.push(resultRow(move, { error: error.message }));
      }
    }
    return rows;
  }

  async function calculate() {
    const button = $("calculate-button");
    const my = rosters.myPokemon.find(item => item.id === $("my-select").value);
    const guest = rosters.guestPokemon.find(item => item.id === $("guest-select").value);
    if (!my || !guest) {
      $("result-card").innerHTML = '<p class="error">myPokemonとguestPokemonをそれぞれ1匹選択してください。</p>';
      return;
    }
    button.disabled = true;
    button.textContent = "計算中…";
    $("result-card").innerHTML = '<p class="result-placeholder">技データを取得して計算しています…</p>';
    try {
      const [myData, guestData] = await Promise.all([resolveEntry(my), resolveEntry(guest)]);
      const [myRows, guestRows] = await Promise.all([
        calculateDirection(myData, guestData),
        calculateDirection(guestData, myData)
      ]);
      $("result-card").innerHTML =
        directionHtml(`${my.pokemon} → ${guest.pokemon}`, "my", myRows) +
        directionHtml(`${guest.pokemon} → ${my.pokemon}`, "guest", guestRows);
    } catch (error) {
      $("result-card").innerHTML = `<p class="error">${escapeHtml(error.message || "計算に失敗しました。")}</p>`;
    } finally {
      button.disabled = false;
      button.textContent = "ダメージを計算";
    }
  }

  setupForm("myPokemon", "my-form");
  setupForm("guestPokemon", "guest-form");
  renderAll();
  $("calculate-button").addEventListener("click", calculate);
})();
