/* PokéAPI name/data adapter.
 * Translation tables are sourced from PokéAPI's own CSV data files.
 * The selected resource's details are then retrieved from the REST API.
 */
(() => {
  const API = "https://pokeapi.co/api/v2";
  const RAW = "https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv";
  const CACHE_KEY = "poke-dmg-name-index-v1";
  let indexesPromise;

  function parseCsvLine(line) {
    const cells = [];
    let value = "";
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (quoted && line[i + 1] === '"') { value += '"'; i++; }
        else quoted = !quoted;
      } else if (ch === "," && !quoted) {
        cells.push(value); value = "";
      } else value += ch;
    }
    cells.push(value);
    return cells;
  }

  async function getNameIndexes() {
    if (indexesPromise) return indexesPromise;
    indexesPromise = (async () => {
      const saved = localStorage.getItem(CACHE_KEY);
      if (saved) {
        try { return JSON.parse(saved); } catch { localStorage.removeItem(CACHE_KEY); }
      }
      const [speciesResponse, moveResponse] = await Promise.all([
        fetch(`${RAW}/pokemon_species_names.csv`),
        fetch(`${RAW}/move_names.csv`)
      ]);
      if (!speciesResponse.ok || !moveResponse.ok) throw new Error("日本語名データを取得できませんでした。");
      const [speciesCsv, moveCsv] = await Promise.all([speciesResponse.text(), moveResponse.text()]);
      const species = {};
      const moves = {};
      for (const line of speciesCsv.split(/\r?\n/).slice(1)) {
        if (!line) continue;
        const [id, languageId, name] = parseCsvLine(line);
        if (languageId === "1") species[name] = Number(id);
      }
      for (const line of moveCsv.split(/\r?\n/).slice(1)) {
        if (!line) continue;
        const [id, languageId, name] = parseCsvLine(line);
        if (languageId === "1") moves[name] = Number(id);
      }
      const indexes = { species, moves };
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(indexes)); } catch {}
      return indexes;
    })();
    try { return await indexesPromise; }
    catch (error) { indexesPromise = null; throw error; }
  }

  async function fetchJson(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`APIエラー: ${response.status}`);
    return response.json();
  }

  async function findSpecies(japaneseName) {
    const indexes = await getNameIndexes();
    const id = indexes.species[japaneseName.trim()];
    if (!id) throw new Error(`「${japaneseName}」が見つかりません。正式な日本語名で入力してください。`);
    const species = await fetchJson(`${API}/pokemon-species/${id}/`);
    const variety = species.varieties.find(entry => entry.is_default) || species.varieties[0];
    const pokemon = await fetchJson(variety.pokemon.url);
    return {
      id: species.id,
      ja: species.names.find(entry => entry.language.name === "ja")?.name || japaneseName,
      en: pokemon.name,
      stats: Object.fromEntries(pokemon.stats.map(entry => [entry.stat.name, entry.base_stat])),
      types: pokemon.types.map(entry => entry.type.name)
    };
  }

  async function findMove(japaneseName) {
    const indexes = await getNameIndexes();
    const id = indexes.moves[japaneseName.trim()];
    if (!id) throw new Error(`技「${japaneseName}」が見つかりません。正式な日本語名で入力してください。`);
    const move = await fetchJson(`${API}/move/${id}/`);
    return {
      id: move.id,
      ja: move.names.find(entry => entry.language.name === "ja")?.name || japaneseName,
      en: move.name,
      power: move.power,
      accuracy: move.accuracy,
      type: move.type.name,
      damageClass: move.damage_class.name
    };
  }

  window.PokeData = { findSpecies, findMove };
})();
