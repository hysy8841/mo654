"use strict";

const DATA_FILES = {
  pokemon: "./poke.csv",
  moves: "./move.csv",
  abilities: "./abil.csv",
  items: "./item.csv"
};

const $ = (id) => document.getElementById(id);
const state = { pokemon: [], moves: [], abilities: [], items: [] };

function parseCSV(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i], next = text[i + 1];
    if (quoted) {
      if (ch === '"' && next === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n") {
      row.push(cell); rows.push(row); row = []; cell = "";
    } else if (ch !== "\r") cell += ch;
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  const headers = rows.shift() || [];
  return rows.filter(r => r.some(v => v.trim() !== "")).map(r =>
    Object.fromEntries(headers.map((h, i) => [h.trim(), (r[i] ?? "").trim()]))
  );
}

async function loadCSV(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`CSV読み込み失敗: ${path} (${response.status})`);
  return parseCSV(await response.text());
}

function fillSelect(id, rows, labelKey = "name", emptyLabel = "未設定") {
  const select = $(id);
  select.replaceChildren();
  const empty = document.createElement("option");
  empty.value = "";
  empty.textContent = emptyLabel;
  select.append(empty);
  rows.forEach(row => {
    const option = document.createElement("option");
    option.value = row[labelKey];
    option.textContent = row[labelKey];
    select.append(option);
  });
}

function findByName(rows, name) {
  return rows.find(row => row.name === name) || null;
}

function makePokemon(row) {
  if (!row) return null;
  return {
    pokemon: row.name, type1: row.type1, type2: row.type2 || "",
    hp: Number(row.h), maxHp: Number(row.h), hpRate: 1,
    attack: Number(row.a), defense: Number(row.b),
    specialAttack: Number(row.c), specialDefense: Number(row.d),
    speed: Number(row.s), ability: row.abil1 || ""
  };
}

function createContext(attacker, defender, move) {
  return {
    attacker: { ...attacker, attackMultiplier: 1, defenseMultiplier: 1,
      specialAttackMultiplier: 1, specialDefenseMultiplier: 1,
      damageImmunity: [] },
    defender: { ...defender, attackMultiplier: 1, defenseMultiplier: 1,
      specialAttackMultiplier: 1, specialDefenseMultiplier: 1,
      damageImmunity: [] },
    move: { ...move, power: Number(move.power), powerMultiplier: 1,
      damageMultiplier: 1 },
    damage: { typeMultiplier: 1, weatherMultiplier: 1, fieldMultiplier: 1,
      abilityMultiplier: 1, itemMultiplier: 1, otherMultiplier: 1 },
    weather: null, field: null, logs: [], effectTarget: null
  };
}

// CSV内のeffectは、このアプリに同梱する信頼済みデータとして実行します。
function runEffect(source, ctx) {
  if (!source || !source.trim()) return;
  new Function("ctx", source)(ctx);
}

function applyAbility(ctx, pokemon, side, enabled) {
  if (!enabled || !pokemon.ability) return;
  const entry = findByName(state.abilities, pokemon.ability);
  if (!entry) return;
  ctx.effectTarget = ctx[side];
  runEffect(entry.effect, ctx);
}

function applyItem(ctx, itemName, side, enabled) {
  if (!enabled || !itemName) return;
  const entry = findByName(state.items, itemName);
  if (!entry) return;
  ctx.effectTarget = ctx[side];
  runEffect(entry.effect, ctx);
}

function typeEffectiveness(moveType, defender) {
  const chart = {
    "ノーマル": { "いわ":.5, "はがね":.5, "ゴースト":0 },
    "ほのお": { "くさ":2, "こおり":2, "むし":2, "はがね":2, "ほのお":.5, "みず":.5, "いわ":.5, "ドラゴン":.5 },
    "みず": { "ほのお":2, "じめん":2, "いわ":2, "みず":.5, "くさ":.5, "ドラゴン":.5 },
    "でんき": { "みず":2, "ひこう":2, "でんき":.5, "くさ":.5, "ドラゴン":.5, "じめん":0 },
    "くさ": { "みず":2, "じめん":2, "いわ":2, "ほのお":.5, "くさ":.5, "どく":.5, "ひこう":.5, "むし":.5, "ドラゴン":.5, "はがね":.5 },
    "こおり": { "くさ":2, "じめん":2, "ひこう":2, "ドラゴン":2, "ほのお":.5, "みず":.5, "こおり":.5, "はがね":.5 },
    "かくとう": { "ノーマル":2, "こおり":2, "いわ":2, "あく":2, "はがね":2, "どく":.5, "ひこう":.5, "エスパー":.5, "むし":.5, "フェアリー":.5, "ゴースト":0 },
    "どく": { "くさ":2, "フェアリー":2, "どく":.5, "じめん":.5, "いわ":.5, "ゴースト":.5, "はがね":0 },
    "じめん": { "ほのお":2, "でんき":2, "どく":2, "いわ":2, "はがね":2, "くさ":.5, "むし":.5, "ひこう":0 },
    "ひこう": { "くさ":2, "かくとう":2, "むし":2, "でんき":.5, "いわ":.5, "はがね":.5 },
    "エスパー": { "かくとう":2, "どく":2, "エスパー":.5, "はがね":.5, "あく":0 },
    "むし": { "くさ":2, "エスパー":2, "あく":2, "ほのお":.5, "かくとう":.5, "どく":.5, "ひこう":.5, "ゴースト":.5, "はがね":.5, "フェアリー":.5 },
    "いわ": { "ほのお":2, "こおり":2, "ひこう":2, "むし":2, "かくとう":.5, "じめん":.5, "はがね":.5 },
    "ゴースト": { "エスパー":2, "ゴースト":2, "あく":.5, "ノーマル":0 },
    "ドラゴン": { "ドラゴン":2, "はがね":.5, "フェアリー":0 },
    "あく": { "エスパー":2, "ゴースト":2, "かくとう":.5, "あく":.5, "フェアリー":.5 },
    "はがね": { "こおり":2, "いわ":2, "フェアリー":2, "ほのお":.5, "みず":.5, "でんき":.5, "はがね":.5 },
    "フェアリー": { "かくとう":2, "ドラゴン":2, "あく":2, "ほのお":.5, "どく":.5, "はがね":.5 }
  };
  return [defender.type1, defender.type2].filter(Boolean)
    .reduce((m, type) => m * (chart[moveType]?.[type] ?? 1), 1);
}

function calculateDamage(ctx) {
  const move = ctx.move, atk = ctx.attacker, def = ctx.defender;
  if (move.category === "status" || move.power <= 0) return { min: 0, max: 0, effectiveness: 1 };
  if (def.damageImmunity.includes(move.type)) return { min: 0, max: 0, effectiveness: 0 };

  const physical = move.category === "physical";
  const attack = (physical ? atk.attack : atk.specialAttack) *
    (physical ? atk.attackMultiplier : atk.specialAttackMultiplier);
  const defense = (physical ? def.defense : def.specialDefense) *
    (physical ? def.defenseMultiplier : def.specialDefenseMultiplier);
  const effectiveness = typeEffectiveness(move.type, def);
  const stab = [atk.type1, atk.type2].includes(move.type) ? 1.5 : 1;
  const fixed = Math.floor((Math.floor(2 * 50 / 5 + 2) * move.power *
    move.powerMultiplier * attack / Math.max(1, defense)) / 50 + 2);
  const modifier = stab * effectiveness * move.damageMultiplier *
    ctx.damage.typeMultiplier * ctx.damage.weatherMultiplier *
    ctx.damage.fieldMultiplier * ctx.damage.abilityMultiplier *
    ctx.damage.itemMultiplier * ctx.damage.otherMultiplier;
  return {
    min: Math.max(0, Math.floor(fixed * modifier * 0.85)),
    max: Math.max(0, Math.floor(fixed * modifier)),
    effectiveness
  };
}

function calculate() {
  $("error").textContent = "";
  try {
    const attacker = makePokemon(findByName(state.pokemon, $("attacker").value));
    const defender = makePokemon(findByName(state.pokemon, $("defender").value));
    const move = findByName(state.moves, $("move").value);
    if (!attacker || !defender || !move) throw new Error("攻撃側・防御側・技を選択してください。");

    const ctx = createContext(attacker, defender, move);
    if ($("moveEffectOn").checked) runEffect(move.effect, ctx);
    applyAbility(ctx, attacker, "attacker", $("attackerAbilityOn").checked);
    applyAbility(ctx, defender, "defender", $("defenderAbilityOn").checked);
    applyItem(ctx, $("attackerItem").value, "attacker", $("attackerItemOn").checked);
    applyItem(ctx, $("defenderItem").value, "defender", $("defenderItemOn").checked);

    const result = calculateDamage(ctx);
    $("damage").textContent = `${result.min}～${result.max} ダメージ`;
    const percent = defender.maxHp ? `${(result.min / defender.maxHp * 100).toFixed(1)}～${(result.max / defender.maxHp * 100).toFixed(1)}%` : "-";
    $("detail").textContent = `防御側HP ${defender.maxHp} / ダメージ割合 ${percent} / タイプ相性 ${result.effectiveness}倍`;
    const logs = [...ctx.logs];
    if (result.effectiveness === 0) logs.push("技は無効です。");
    else logs.push(`タイプ相性：${result.effectiveness}倍`);
    $("logs").replaceChildren();
    logs.forEach(message => {
      const li = document.createElement("li");
      li.textContent = message;
      $("logs").append(li);
    });
    if (!logs.length) $("logs").innerHTML = "<li>発動した効果はありません。</li>";
  } catch (error) {
    $("error").textContent = error.message || String(error);
  }
}

async function init() {
  try {
    [state.pokemon, state.moves, state.abilities, state.items] = await Promise.all([
      loadCSV(DATA_FILES.pokemon), loadCSV(DATA_FILES.moves),
      loadCSV(DATA_FILES.abilities), loadCSV(DATA_FILES.items)
    ]);
    fillSelect("attacker", state.pokemon, "name", "攻撃側を選択");
    fillSelect("defender", state.pokemon, "name", "防御側を選択");
    fillSelect("move", state.moves, "name", "技を選択");
    fillSelect("attackerItem", state.items);
    fillSelect("defenderItem", state.items);
    if (state.pokemon.length > 0) $("attacker").selectedIndex = 1;
    if (state.pokemon.length > 1) $("defender").selectedIndex = 2;
    if (state.moves.length > 0) $("move").selectedIndex = 1;
    $("calculate").addEventListener("click", calculate);
  } catch (error) {
    $("error").textContent = error.message || String(error);
  }
}
document.addEventListener("DOMContentLoaded", init);
