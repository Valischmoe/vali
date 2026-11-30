"use strict";

const STORAGE_KEY = "kalorien-tracker-v1";
const OFF_URL = "https://world.openfoodfacts.org";
const OFF_FIELDS = "code,product_name,product_name_de,brands,nutriments,serving_quantity";
const ZXING_URL = "https://cdn.jsdelivr.net/npm/@zxing/browser@0.1.5/+esm";
const GLASS_ML = 250;
const MEALS = [
  { id: "breakfast", label: "Frühstück", icon: "🌅" },
  { id: "lunch", label: "Mittagessen", icon: "🍽️" },
  { id: "dinner", label: "Abendessen", icon: "🌙" },
  { id: "snack", label: "Snacks", icon: "🍎" },
];
const MACROS = [
  { key: "protein", label: "Eiweiß", color: "var(--protein)" },
  { key: "carbs", label: "Kohlenh.", color: "var(--carbs)" },
  { key: "fat", label: "Fett", color: "var(--fat)" },
];

// ---------- Zustand ----------
function defaultState() {
  return {
    goals: { kcal: 2000, protein: 120, carbs: 230, fat: 65, water: 2500 },
    entries: {},      // { "YYYY-MM-DD": [ {id, meal, name, kcal, protein, carbs, fat, amount?, unit?, per100?} ] }
    customFoods: [],  // eigene Lebensmittel, Werte pro 100 g
    favorites: [],    // gemerkte Lebensmittel (Kopie der Nährwerte)
    recipes: [],      // [{id, name, portions, items: [{food, amount}]}]
    water: {},        // { "YYYY-MM-DD": ml }
    weights: [],      // [{date, kg}]
    profile: null,
  };
}

function loadState() {
  const def = defaultState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return def;
    const data = JSON.parse(raw);
    return { ...def, ...data, goals: { ...def.goals, ...(data.goals || {}) } };
  } catch {
    return def;
  }
}

let state = loadState();
function save() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
  catch { alert("Speichern fehlgeschlagen – ist der Speicher voll oder privat?"); }
}

// ---------- Hilfsfunktionen ----------
const $ = (sel) => document.querySelector(sel);
const round = (n, d = 0) => { const f = 10 ** d; return Math.round((Number(n) || 0) * f) / f; };
const num = (v) => { const n = parseFloat(String(v ?? "").replace(",", ".")); return Number.isFinite(n) ? n : 0; };
const fmt = (n, d = 0) => round(n, d).toLocaleString("de-AT");
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function dateKey(d) {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, "0"), day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
function fromKey(k) { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); }
function addDays(k, n) { const d = fromKey(k); d.setDate(d.getDate() + n); return dateKey(d); }
const todayKey = () => dateKey(new Date());

function formatDay(k) {
  const t = todayKey();
  if (k === t) return "Heute";
  if (k === addDays(t, -1)) return "Gestern";
  if (k === addDays(t, 1)) return "Morgen";
  return fromKey(k).toLocaleDateString("de-AT", { weekday: "short", day: "numeric", month: "short" });
}

function totals(list) {
  return (list || []).reduce((a, e) => ({
    kcal: a.kcal + num(e.kcal), protein: a.protein + num(e.protein),
    carbs: a.carbs + num(e.carbs), fat: a.fat + num(e.fat),
  }), { kcal: 0, protein: 0, carbs: 0, fat: 0 });
}

// ---------- Lebensmittel ----------
// Ein Lebensmittel hat Nährwerte pro `per` Einheiten: 100 (g/ml) oder 1 (Portion, bei Gerichten).
const perOf = (f) => f.per || 100;
const sourceOf = (f) => f.source || (f.builtin ? "builtin" : "custom");
function foodKey(f) {
  if (f.recipeId) return "r:" + f.recipeId;
  if (f.code) return "c:" + f.code;
  return "n:" + f.name.toLowerCase();
}
function snapshot(f) {
  const s = { name: f.name, kcal: num(f.kcal), protein: num(f.protein), carbs: num(f.carbs), fat: num(f.fat) };
  for (const k of ["per", "source", "builtin", "brand", "code", "serving", "recipeId", "units"]) if (f[k]) s[k] = f[k];
  return s;
}
function nutrientsFor(f, amount) {
  const x = amount / perOf(f);
  return { kcal: num(f.kcal) * x, protein: num(f.protein) * x, carbs: num(f.carbs) * x, fat: num(f.fat) * x };
}
function uniqFoods(list) {
  const seen = new Set();
  return list.filter((f) => { const k = foodKey(f); if (seen.has(k)) return false; seen.add(k); return true; });
}
// Einheiten wie „Scheibe“ oder „EL“: [{one, many, g}]
function unitsOf(f) {
  if (perOf(f) === 1) return [];
  const list = f.units || (f.builtin ? BUILTIN_UNITS[f.name] : null) || [];
  const out = list.map(([one, many, g]) => ({ one, many, g }));
  if (f.serving && !out.some((u) => Math.abs(u.g - f.serving) < 0.5)) out.unshift({ one: "Portion", many: "Portionen", g: f.serving });
  return out;
}

const isFavorite = (f) => state.favorites.some((x) => foodKey(x) === foodKey(f));

function recipeTotals(r) {
  return r.items.reduce((a, it) => {
    const n = nutrientsFor(it.food, num(it.amount));
    return { kcal: a.kcal + n.kcal, protein: a.protein + n.protein, carbs: a.carbs + n.carbs, fat: a.fat + n.fat };
  }, { kcal: 0, protein: 0, carbs: 0, fat: 0 });
}
function recipeFoods() {
  return state.recipes.map((r) => {
    const t = recipeTotals(r), p = Math.max(1, num(r.portions));
    return { name: r.name, recipeId: r.id, per: 1, source: "recipe",
      kcal: t.kcal / p, protein: t.protein / p, carbs: t.carbs / p, fat: t.fat / p };
  });
}

function recentFoods() {
  const seen = new Map();
  for (const k of Object.keys(state.entries).sort().reverse()) {
    for (const e of state.entries[k].slice().reverse()) {
      if (e.per100 && !seen.has(foodKey(e.per100))) seen.set(foodKey(e.per100), e.per100);
      if (seen.size >= 10) return [...seen.values()];
    }
  }
  return [...seen.values()];
}

function localFoods(q, withRecipes) {
  const recipes = withRecipes ? recipeFoods() : [];
  // Gerichte immer aktuell berechnen, nicht aus alten Einträgen übernehmen
  const notRecipe = (f) => !f.recipeId;
  const favs = state.favorites.filter((f) => withRecipes || notRecipe(f));
  const recent = recentFoods().filter(notRecipe);
  const custom = state.customFoods;
  if (!q) return uniqFoods([...favs.map(refreshRecipe), ...recipes, ...recent, ...custom, ...BUILTIN_FOODS]).slice(0, 30);
  const ql = q.toLowerCase();
  return uniqFoods([...recipes, ...favs.map(refreshRecipe), ...recent, ...custom, ...BUILTIN_FOODS])
    .filter((f) => `${f.name} ${f.brand || ""}`.toLowerCase().includes(ql))
    .slice(0, 30);
}
function refreshRecipe(f) {
  if (!f.recipeId) return f;
  return recipeFoods().find((r) => r.recipeId === f.recipeId) || f;
}

// ---------- Open Food Facts ----------
function offToFood(p) {
  if (!p) return null;
  const n = p.nutriments || {};
  let kcal = n["energy-kcal_100g"];
  if (kcal == null && n.energy_100g != null) kcal = num(n.energy_100g) / 4.184;
  const name = String(p.product_name_de || p.product_name || "").trim();
  if (!name || kcal == null) return null;
  const food = {
    name, source: "online", code: String(p.code || ""),
    brand: String(p.brands || "").split(",")[0].trim(),
    kcal: round(num(kcal), 1), protein: round(num(n.proteins_100g), 1),
    carbs: round(num(n.carbohydrates_100g), 1), fat: round(num(n.fat_100g), 1),
  };
  const serving = num(p.serving_quantity);
  if (serving > 0 && serving < 2000) food.serving = round(serving, 1);
  return food;
}
async function searchOnline(q, signal) {
  const url = `${OFF_URL}/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1`
    + `&page_size=20&sort_by=unique_scans_n&fields=${OFF_FIELDS}`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(res.status);
  const data = await res.json();
  return uniqFoods((data.products || []).map(offToFood).filter(Boolean));
}
async function lookupBarcode(code) {
  const res = await fetch(`${OFF_URL}/api/v2/product/${encodeURIComponent(code)}.json?fields=${OFF_FIELDS}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(res.status);
  const data = await res.json();
  return data.product ? offToFood({ ...data.product, code }) : null;
}

// ---------- Such-Komponente (für Eintrag und Gericht) ----------
function foodItemHTML(f, i) {
  const src = sourceOf(f);
  const tag = { custom: "eigenes", online: "online", recipe: "Gericht" }[src];
  const unit = perOf(f) === 1 ? "Portion" : "100 g";
  return `<li><button type="button" data-i="${i}">
    <span class="fname">${isFavorite(f) ? "★ " : ""}${esc(f.name)}${tag ? ` <span class="tag">${tag}</span>` : ""}
      ${f.brand ? `<span class="muted small brand">${esc(f.brand)}</span>` : ""}</span>
    <span class="muted nowrap">${fmt(f.kcal)} kcal/${unit}</span></button></li>`;
}

function attachFoodSearch(input, list, onPick, { withRecipes = true } = {}) {
  let local = [], online = [], status = "", timer = null, ctrl = null, query = "";

  function render() {
    const items = [...local, ...online];
    let html = local.map(foodItemHTML).join("");
    if (query && !local.length && !online.length && !status) html = `<li class="muted empty">Nichts gefunden – nutze „Manuell“.</li>`;
    if (online.length || status) {
      html += `<li class="group">Online · Open Food Facts</li>`;
      if (status) html += `<li class="muted empty">${status}</li>`;
      html += online.map((f, j) => foodItemHTML(f, local.length + j)).join("");
    }
    list.innerHTML = html;
    list.onclick = (ev) => {
      const b = ev.target.closest("button[data-i]");
      if (b) onPick(items[+b.dataset.i]);
    };
    list._first = items[0];
  }

  function update() {
    query = input.value.trim();
    local = localFoods(query, withRecipes);
    online = []; status = "";
    clearTimeout(timer); ctrl?.abort();
    if (query.length >= 3) {
      status = "Suche läuft …";
      const c = (ctrl = new AbortController());
      timer = setTimeout(async () => {
        try {
          const found = await searchOnline(query, c.signal);
          const have = new Set(local.map(foodKey));
          online = found.filter((f) => !have.has(foodKey(f)));
          status = online.length ? "" : "Keine weiteren Treffer.";
        } catch (e) {
          if (c.signal.aborted) return;
          status = navigator.onLine === false ? "Offline – Online-Suche nicht verfügbar." : "Online-Suche gerade nicht erreichbar.";
        }
        render();
      }, 450);
    }
    render();
  }

  input.addEventListener("input", update);
  // Enter wählt den ersten Treffer, statt das Formular abzuschicken
  input.addEventListener("keydown", (ev) => {
    if (ev.key !== "Enter") return;
    ev.preventDefault();
    if (list._first) onPick(list._first);
  });

  return {
    update,
    clear() { input.value = ""; query = ""; clearTimeout(timer); ctrl?.abort(); list.innerHTML = ""; list._first = null; },
  };
}

// ---------- Navigation ----------
let currentDay = todayKey();

document.querySelectorAll(".tabbar button").forEach((btn) => {
  btn.addEventListener("click", () => showView(btn.dataset.view));
});
function showView(name) {
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${name}`));
  document.querySelectorAll(".tabbar button").forEach((b) => b.classList.toggle("active", b.dataset.view === name));
  if (name === "history") renderHistory();
  if (name === "settings") renderSettings();
  window.scrollTo(0, 0);
}

$("#prev-day").addEventListener("click", () => { currentDay = addDays(currentDay, -1); renderDiary(); });
$("#next-day").addEventListener("click", () => { currentDay = addDays(currentDay, 1); renderDiary(); });
$("#date-label").addEventListener("click", () => { currentDay = todayKey(); renderDiary(); });

// ---------- Tagebuch ----------
function amountText(e) {
  if (!e.amount) return "";
  if (e.qty && e.unitOne) return `${fmt(e.qty, 2)} ${num(e.qty) === 1 ? e.unitOne : e.unitMany} (${fmt(e.amount)} g)`;
  return e.unit === "Portion" ? `${fmt(e.amount, 1)} ${num(e.amount) === 1 ? "Portion" : "Portionen"}` : `${fmt(e.amount)} g`;
}

function renderDiary() {
  $("#date-label").textContent = formatDay(currentDay);
  const list = state.entries[currentDay] || [];
  const t = totals(list);
  const goal = state.goals.kcal || 1;
  const left = round(goal - t.kcal);

  $("#remaining").textContent = fmt(Math.abs(left));
  $("#remaining-label").textContent = left >= 0 ? "kcal übrig" : "kcal zu viel";
  $("#stat-goal").textContent = fmt(goal);
  $("#stat-eaten").textContent = fmt(t.kcal);

  const ring = $("#ring-fg");
  const circ = 2 * Math.PI * 52;
  ring.style.strokeDasharray = circ;
  ring.style.strokeDashoffset = circ * (1 - Math.min(t.kcal / goal, 1));
  ring.classList.toggle("over", left < 0);

  $("#macros").innerHTML = MACROS.map((m) => {
    const val = t[m.key], g = state.goals[m.key] || 0;
    const p = g ? Math.min(val / g, 1) * 100 : 0;
    return `<div class="macro">
      <div class="macro-head"><span>${m.label}</span><span>${fmt(val)}${g ? ` / ${fmt(g)}` : ""} g</span></div>
      <div class="bar"><div style="width:${p}%;background:${m.color}"></div></div>
    </div>`;
  }).join("");

  renderWater();

  const yesterday = state.entries[addDays(currentDay, -1)] || [];
  $("#meals").innerHTML = MEALS.map((meal) => {
    const items = list.filter((e) => e.meal === meal.id);
    const prev = yesterday.filter((e) => e.meal === meal.id);
    const mt = totals(items);
    const copyBtn = !items.length && prev.length
      ? `<button class="link-btn" data-copy="${meal.id}">↻ Wie am Vortag übernehmen (${prev.length} ${prev.length === 1 ? "Eintrag" : "Einträge"}, ${fmt(totals(prev).kcal)} kcal)</button>`
      : "";
    return `<div class="card meal">
      <div class="meal-head">
        <h3>${meal.icon} ${meal.label}</h3>
        <span class="muted">${fmt(mt.kcal)} kcal</span>
      </div>
      <ul class="entries">
        ${items.map((e) => `<li data-id="${e.id}">
          <button class="entry-main" data-action="edit">
            <span class="entry-name">${esc(e.name)}${e.amount ? ` <span class="muted">· ${amountText(e)}</span>` : ""}</span>
            <span class="entry-kcal">${fmt(e.kcal)} kcal</span>
          </button>
          <button class="icon-btn small" data-action="delete" aria-label="Löschen">✕</button>
        </li>`).join("")}
      </ul>
      ${copyBtn}
      <button class="add-btn" data-meal="${meal.id}">+ Hinzufügen</button>
    </div>`;
  }).join("");
}

$("#meals").addEventListener("click", (ev) => {
  const add = ev.target.closest(".add-btn");
  if (add) return openEntryDialog(add.dataset.meal);
  const copy = ev.target.closest("[data-copy]");
  if (copy) {
    const prev = (state.entries[addDays(currentDay, -1)] || []).filter((e) => e.meal === copy.dataset.copy);
    const list = state.entries[currentDay] || (state.entries[currentDay] = []);
    prev.forEach((e) => list.push({ ...e, id: uid() }));
    save(); renderDiary(); toast("Vom Vortag übernommen");
    return;
  }
  const li = ev.target.closest("li[data-id]");
  if (!li) return;
  const action = ev.target.closest("[data-action]")?.dataset.action;
  const list = state.entries[currentDay] || [];
  const entry = list.find((e) => e.id === li.dataset.id);
  if (!entry) return;
  if (action === "delete") {
    state.entries[currentDay] = list.filter((e) => e.id !== entry.id);
    if (!state.entries[currentDay].length) delete state.entries[currentDay];
    save(); renderDiary();
  } else if (action === "edit") {
    openEntryDialog(entry.meal, entry);
  }
});

// ---------- Wasser ----------
function renderWater() {
  const ml = num(state.water[currentDay]);
  const goal = num(state.goals.water) || 2500;
  const glasses = Math.max(Math.ceil(goal / GLASS_ML), Math.ceil(ml / GLASS_ML));
  const full = Math.floor(ml / GLASS_ML);
  $("#water-text").textContent = `${fmt(ml / 1000, 2)} / ${fmt(goal / 1000, 2)} l`;
  $("#glasses").innerHTML = Array.from({ length: glasses }, (_, i) =>
    `<button class="glass${i < full ? " full" : ""}${i >= Math.ceil(goal / GLASS_ML) ? " extra" : ""}" data-g="${i + 1}" aria-label="${i + 1} Gläser"></button>`
  ).join("");
  $("#water-minus").disabled = ml <= 0;
  document.querySelector(".card.water").classList.toggle("done", ml >= goal);
}
function setWater(ml) {
  ml = Math.max(0, ml);
  if (ml) state.water[currentDay] = ml; else delete state.water[currentDay];
  save(); renderWater();
}
$("#water-plus").addEventListener("click", () => setWater(num(state.water[currentDay]) + GLASS_ML));
$("#water-minus").addEventListener("click", () => setWater(num(state.water[currentDay]) - GLASS_ML));
$("#glasses").addEventListener("click", (ev) => {
  const g = ev.target.closest("[data-g]");
  if (!g) return;
  const n = +g.dataset.g, cur = Math.floor(num(state.water[currentDay]) / GLASS_ML);
  setWater((cur === n ? n - 1 : n) * GLASS_ML); // Tippen auf das letzte volle Glas leert es wieder
});

// ---------- Dialog: Eintrag ----------
const dialog = $("#entry-dialog");
const form = $("#entry-form");
let dlg = { meal: "breakfast", editing: null, mode: "food", picked: null, units: [], unit: null };

const entrySearch = attachFoodSearch($("#food-search"), $("#food-results"), (f) => pickFood(f));

function setMode(mode) {
  dlg.mode = mode;
  document.querySelectorAll("#mode-switch button").forEach((b) => b.classList.toggle("active", b.dataset.mode === mode));
  $("#mode-food").hidden = mode !== "food";
  $("#mode-scan").hidden = mode !== "scan";
  $("#mode-manual").hidden = mode !== "manual";
  $("#entry-submit").hidden = mode === "scan";
  $("#entry-error").textContent = "";
  if (mode === "scan") startScan(); else stopScan();
}
document.querySelectorAll("#mode-switch button").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));

function openEntryDialog(meal, entry = null) {
  dlg = { meal, editing: entry, mode: "food", picked: null, units: [], unit: null };
  $("#serving-wrap").hidden = true;
  form.reset();
  entrySearch.clear();
  $("#food-picked").hidden = true;
  $("#barcode-input").value = "";
  const mealLabel = MEALS.find((m) => m.id === meal).label;
  $("#entry-title").textContent = entry ? "Eintrag bearbeiten" : `${mealLabel}: hinzufügen`;
  $("#entry-submit").textContent = entry ? "Speichern" : "Hinzufügen";

  if (entry && entry.per100) {
    setMode("food");
    pickFood(entry.per100, entry.unitOne ? entry.qty : entry.amount, entry.unitOne ? { one: entry.unitOne, g: entry.unitG } : "g");
  } else if (entry) {
    setMode("manual");
    form.elements.name.value = entry.name;
    form.elements.kcal.value = round(entry.kcal);
    form.elements.protein.value = round(entry.protein, 1) || "";
    form.elements.carbs.value = round(entry.carbs, 1) || "";
    form.elements.fat.value = round(entry.fat, 1) || "";
  } else {
    setMode("food");
    entrySearch.update();
  }
  dialog.showModal();
  if (!entry) $("#food-search").focus();
}
dialog.addEventListener("close", stopScan);

// unitHint: undefined = automatisch, "g" = Gramm, {one, g} = bestimmte Einheit
function pickFood(food, qty, unitHint) {
  if (food.recipeId) food = refreshRecipe(food);
  const portion = perOf(food) === 1;
  dlg.picked = food;
  dlg.units = unitsOf(food);
  entrySearch.clear();
  $("#food-picked").hidden = false;
  $("#picked-name").textContent = food.name;
  $("#picked-sub").textContent = [food.brand, `${fmt(food.kcal)} kcal pro ${portion ? "Portion" : "100 g"}`].filter(Boolean).join(" · ");

  let unit = null;
  if (unitHint && unitHint !== "g") {
    unit = dlg.units.find((u) => u.one === unitHint.one && Math.abs(u.g - unitHint.g) < 0.5) || null;
    if (!unit) { unit = { one: unitHint.one, many: unitHint.one, g: unitHint.g }; dlg.units.push(unit); }
  } else if (unitHint === undefined && dlg.units.length) {
    unit = dlg.units[0];
  }
  $("#unit-wrap").hidden = portion || !dlg.units.length;
  $("#food-unit").innerHTML = `<option value="g">g / ml</option>`
    + dlg.units.map((u, i) => `<option value="${i}">${esc(u.one)} (${fmt(u.g, 1)} g)</option>`).join("");
  setUnit(unit, qty ?? (portion || unit ? 1 : 100));
  updateFavBtn();
}

function setUnit(unit, qty) {
  const portion = perOf(dlg.picked) === 1;
  dlg.unit = unit;
  $("#food-unit").value = unit ? String(dlg.units.indexOf(unit)) : "g";
  $("#amount-label").textContent = portion ? "Portionen" : unit ? "Anzahl" : "Menge (g / ml)";
  $("#food-amount").value = round(qty, 2);
  const chips = portion || unit ? [[0.5, "½"], [1, "1"], [2, "2"], [3, "3"]] : [[50, "50 g"], [100, "100 g"], [150, "150 g"], [200, "200 g"]];
  $("#amount-chips").innerHTML = chips.map(([v, l]) => `<button type="button" data-v="${v}">${l}</button>`).join("");
  updatePreview();
}
$("#food-unit").addEventListener("change", () => {
  const grams = baseAmount();
  const v = $("#food-unit").value;
  const unit = v === "g" ? null : dlg.units[+v];
  // Menge sinnvoll umrechnen: Einheit → 1 Stück, Gramm → bisherige Grammzahl
  setUnit(unit, unit ? 1 : round(grams) || 100);
});

// Menge in der Basiseinheit des Lebensmittels (Gramm, bei Gerichten Portionen)
function baseAmount() {
  const qty = num($("#food-amount").value);
  return dlg.unit ? qty * dlg.unit.g : qty;
}

$("#amount-chips").addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-v]");
  if (!b) return;
  $("#food-amount").value = b.dataset.v;
  updatePreview();
});
function updatePreview() {
  if (!dlg.picked) return;
  const amount = baseAmount();
  const n = nutrientsFor(dlg.picked, amount);
  const parts = [`<strong>${fmt(n.kcal)} kcal</strong>`, ...(dlg.unit ? [`${fmt(amount)} g`] : []),
    `E ${fmt(n.protein, 1)} g`, `KH ${fmt(n.carbs, 1)} g`, `F ${fmt(n.fat, 1)} g`];
  $("#picked-preview").innerHTML = parts.map((x) => `<span class="nowrap">${x}</span>`).join(" · ");
}
$("#food-amount").addEventListener("input", updatePreview);

function updateFavBtn() {
  const fav = dlg.picked && isFavorite(dlg.picked);
  $("#fav-btn").textContent = fav ? "★" : "☆";
  $("#fav-btn").setAttribute("aria-pressed", String(!!fav));
  $("#fav-btn").title = fav ? "Aus Favoriten entfernen" : "Als Favorit merken";
}
form.elements.save.addEventListener("change", (ev) => { $("#serving-wrap").hidden = !ev.target.checked; });

$("#fav-btn").addEventListener("click", () => {
  if (!dlg.picked) return;
  const k = foodKey(dlg.picked);
  if (isFavorite(dlg.picked)) state.favorites = state.favorites.filter((f) => foodKey(f) !== k);
  else state.favorites.unshift(snapshot(dlg.picked));
  save(); updateFavBtn();
  toast(isFavorite(dlg.picked) ? "Zu Favoriten hinzugefügt" : "Aus Favoriten entfernt");
});

form.addEventListener("submit", (ev) => {
  if (ev.submitter?.value === "cancel") return;
  const fail = (msg) => { ev.preventDefault(); $("#entry-error").textContent = msg; };
  let entry;
  if (dlg.mode === "scan") return fail("Bitte zuerst einen Barcode scannen.");
  if (dlg.mode === "food") {
    if (!dlg.picked) return fail("Bitte ein Lebensmittel auswählen.");
    const amount = baseAmount();
    if (amount <= 0) return fail("Bitte eine Menge eingeben.");
    const p = dlg.picked;
    entry = { name: p.name, amount, unit: perOf(p) === 1 ? "Portion" : "g", ...nutrientsFor(p, amount), per100: snapshot(p) };
    if (dlg.unit) Object.assign(entry, { qty: num($("#food-amount").value), unitOne: dlg.unit.one, unitMany: dlg.unit.many, unitG: dlg.unit.g });
  } else {
    const el = form.elements;
    const name = el.name.value.trim();
    if (!name || el.kcal.value === "") return fail("Name und Kalorien sind Pflicht.");
    entry = { name, kcal: num(el.kcal.value), protein: num(el.protein.value), carbs: num(el.carbs.value), fat: num(el.fat.value) };
    if (el.save.checked && !state.customFoods.some((f) => f.name.toLowerCase() === name.toLowerCase())) {
      const serving = num(el.serving.value);
      state.customFoods.unshift({ ...entry, ...(serving > 0 ? { serving } : {}) });
    }
  }
  const list = state.entries[currentDay] || (state.entries[currentDay] = []);
  if (dlg.editing) {
    const i = list.findIndex((e) => e.id === dlg.editing.id);
    if (i >= 0) list[i] = { ...entry, id: dlg.editing.id, meal: dlg.editing.meal };
  } else {
    list.push({ ...entry, id: uid(), meal: dlg.meal });
  }
  save();
  renderDiary();
});

// ---------- Barcode-Scanner ----------
let scan = null;
const setScanStatus = (t) => { $("#scan-status").textContent = t; };

async function startScan() {
  stopScan();
  const session = (scan = { stopped: false, stream: null, controls: null, raf: 0 });
  const video = $("#scan-video");
  if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext) {
    setScanStatus("Kamera ist hier nicht verfügbar. Tippe den Barcode unten ein.");
    return;
  }
  setScanStatus("Kamera wird gestartet …");
  const constraints = { video: { facingMode: "environment" }, audio: false };
  try {
    let detector = null;
    if ("BarcodeDetector" in window) {
      try { detector = new BarcodeDetector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e"] }); } catch { detector = null; }
    }
    if (detector) {
      session.stream = await navigator.mediaDevices.getUserMedia(constraints);
      if (session.stopped) return stopTracks(session);
      video.srcObject = session.stream;
      await video.play();
      setScanStatus("Halte den Barcode vor die Kamera.");
      const loop = async () => {
        if (session.stopped) return;
        try {
          const codes = await detector.detect(video);
          if (codes.length) return onBarcode(codes[0].rawValue);
        } catch { /* nächstes Bild versuchen */ }
        session.raf = requestAnimationFrame(loop);
      };
      loop();
    } else {
      // Fallback (z. B. iPhone): ZXing wird nur bei Bedarf nachgeladen
      const { BrowserMultiFormatReader } = await import(ZXING_URL);
      if (session.stopped) return;
      const reader = new BrowserMultiFormatReader();
      session.controls = await reader.decodeFromConstraints(constraints, video, (result) => {
        if (result && !session.stopped) onBarcode(result.getText());
      });
      if (session.stopped) return session.controls.stop();
      setScanStatus("Halte den Barcode vor die Kamera.");
    }
  } catch (e) {
    if (session.stopped) return;
    stopScan();
    setScanStatus(e?.name === "NotAllowedError"
      ? "Kamerazugriff wurde verweigert. Erlaube ihn in den Browser-Einstellungen oder tippe den Barcode unten ein."
      : "Kamera konnte nicht gestartet werden. Tippe den Barcode unten ein.");
  }
}
function stopTracks(s) { s.stream?.getTracks().forEach((t) => t.stop()); }
function stopScan() {
  if (!scan) return;
  scan.stopped = true;
  cancelAnimationFrame(scan.raf);
  try { scan.controls?.stop(); } catch { /* bereits gestoppt */ }
  stopTracks(scan);
  const video = $("#scan-video");
  video.pause(); video.srcObject = null;
  scan = null;
}

async function onBarcode(raw) {
  const code = String(raw).replace(/\D/g, "");
  stopScan();
  if (code.length < 6) { setScanStatus("Das sieht nicht nach einem gültigen Barcode aus."); return; }
  setScanStatus(`Barcode ${code} – suche Produkt …`);
  try {
    const food = await lookupBarcode(code);
    if (dlg.mode !== "scan") return;
    if (!food) {
      setScanStatus(`Zum Barcode ${code} gibt es keine Nährwerte in der Datenbank. Trag das Produkt unter „Manuell“ ein.`);
      return;
    }
    setMode("food");
    pickFood(food);
  } catch {
    setScanStatus("Die Produktdatenbank ist gerade nicht erreichbar. Bist du online?");
  }
}
$("#barcode-btn").addEventListener("click", () => onBarcode($("#barcode-input").value));
$("#barcode-input").addEventListener("keydown", (ev) => {
  if (ev.key === "Enter") { ev.preventDefault(); onBarcode(ev.target.value); }
});

// ---------- Gerichte ----------
const recipeDialog = $("#recipe-dialog");
const recipeForm = $("#recipe-form");
let draft = null; // { id, name, portions, items }

const recipeSearch = attachFoodSearch($("#recipe-search"), $("#recipe-results"), (f) => {
  draft.items.push({ food: snapshot(f), amount: f.serving || 100 });
  recipeSearch.clear();
  renderRecipeItems();
  const inputs = recipeDialog.querySelectorAll(".recipe-items input");
  inputs[inputs.length - 1]?.select();
}, { withRecipes: false });

function openRecipeDialog(recipe = null) {
  draft = recipe ? structuredClone(recipe) : { id: uid(), name: "", portions: 1, items: [] };
  recipeForm.reset();
  recipeSearch.clear();
  $("#recipe-error").textContent = "";
  $("#recipe-title").textContent = recipe ? "Gericht bearbeiten" : "Neues Gericht";
  recipeForm.elements.rname.value = draft.name;
  recipeForm.elements.portions.value = draft.portions;
  renderRecipeItems();
  recipeDialog.showModal();
  if (!recipe) recipeForm.elements.rname.focus();
}

function renderRecipeItems() {
  $("#recipe-items").innerHTML = draft.items.map((it, i) => `<li>
      <span class="fname">${esc(it.food.name)}</span>
      <input type="number" min="1" step="any" value="${round(it.amount, 1)}" data-i="${i}" aria-label="Menge in Gramm"><span class="muted">g</span>
      <button type="button" class="icon-btn small" data-remove="${i}" aria-label="Entfernen">✕</button>
    </li>`).join("") || `<li class="muted empty">Noch keine Zutaten.</li>`;
  updateRecipeTotal();
}
function updateRecipeTotal() {
  const t = recipeTotals(draft), p = Math.max(1, num(recipeForm.elements.portions.value));
  $("#recipe-total").innerHTML = draft.items.length
    ? `Gesamt <strong>${fmt(t.kcal)} kcal</strong> · pro Portion <strong>${fmt(t.kcal / p)} kcal</strong> (E ${fmt(t.protein / p, 1)} · KH ${fmt(t.carbs / p, 1)} · F ${fmt(t.fat / p, 1)} g)`
    : "";
}
$("#recipe-items").addEventListener("input", (ev) => {
  const i = ev.target.dataset.i;
  if (i == null) return;
  draft.items[+i].amount = num(ev.target.value);
  updateRecipeTotal();
});
$("#recipe-items").addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-remove]");
  if (!b) return;
  draft.items.splice(+b.dataset.remove, 1);
  renderRecipeItems();
});
recipeForm.elements.portions.addEventListener("input", updateRecipeTotal);

recipeForm.addEventListener("submit", (ev) => {
  if (ev.submitter?.value === "cancel") return;
  const fail = (msg) => { ev.preventDefault(); $("#recipe-error").textContent = msg; };
  draft.name = recipeForm.elements.rname.value.trim();
  draft.portions = Math.max(1, round(num(recipeForm.elements.portions.value)));
  draft.items = draft.items.filter((it) => num(it.amount) > 0);
  if (!draft.name) return fail("Bitte einen Namen eingeben.");
  if (!draft.items.length) return fail("Bitte mindestens eine Zutat hinzufügen.");
  const i = state.recipes.findIndex((r) => r.id === draft.id);
  if (i >= 0) state.recipes[i] = draft; else state.recipes.push(draft);
  save(); renderRecipes(); toast("Gericht gespeichert");
});

function renderRecipes() {
  $("#recipe-list").innerHTML = state.recipes.length
    ? state.recipes.map((r) => {
        const t = recipeTotals(r);
        return `<li data-id="${r.id}">
          <button class="entry-main" data-action="edit"><span class="entry-name">${esc(r.name)}</span>
            <span class="muted nowrap">${fmt(t.kcal / Math.max(1, r.portions))} kcal/Portion</span></button>
          <button class="icon-btn small" data-action="delete" aria-label="Löschen">✕</button></li>`;
      }).join("")
    : `<li class="muted">Noch keine Gerichte angelegt.</li>`;
}
$("#new-recipe").addEventListener("click", () => openRecipeDialog());
$("#recipe-list").addEventListener("click", (ev) => {
  const li = ev.target.closest("li[data-id]");
  if (!li) return;
  const r = state.recipes.find((x) => x.id === li.dataset.id);
  const action = ev.target.closest("[data-action]")?.dataset.action;
  if (!r) return;
  if (action === "edit") openRecipeDialog(r);
  if (action === "delete" && confirm(`„${r.name}“ löschen? Bereits eingetragene Mahlzeiten bleiben erhalten.`)) {
    state.recipes = state.recipes.filter((x) => x.id !== r.id);
    state.favorites = state.favorites.filter((f) => f.recipeId !== r.id);
    save(); renderRecipes();
  }
});

// ---------- Statistik ----------
let histDays = 7;
const SVG_NS = "http://www.w3.org/2000/svg";

document.querySelectorAll("#range-switch button").forEach((b) => b.addEventListener("click", () => {
  histDays = +b.dataset.days;
  document.querySelectorAll("#range-switch button").forEach((x) => x.classList.toggle("active", x === b));
  renderHistory();
}));

const hasEntries = (k) => (state.entries[k] || []).length > 0;
const shortDate = (k) => fromKey(k).toLocaleDateString("de-AT", { day: "numeric", month: "numeric" });
const longDate = (k) => fromKey(k).toLocaleDateString("de-AT", { weekday: "short", day: "numeric", month: "long" });

function streaks() {
  // Aktuelle Serie: zählt ab heute, oder ab gestern, wenn heute noch nichts eingetragen ist
  let day = hasEntries(todayKey()) ? todayKey() : addDays(todayKey(), -1);
  let current = 0;
  while (hasEntries(day)) { current++; day = addDays(day, -1); }
  let best = 0, run = 0, prev = null;
  for (const k of Object.keys(state.entries).filter(hasEntries).sort()) {
    run = prev && addDays(prev, 1) === k ? run + 1 : 1;
    best = Math.max(best, run);
    prev = k;
  }
  return { current, best };
}

// Rechteck mit abgerundeten oberen Ecken, unten bündig an der Grundlinie
function barPath(x, y, w, h) {
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}
function niceStep(max, count = 3) {
  const raw = max / count, mag = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
}

// ---- Tooltip (Werte per textContent, nie als HTML) ----
const tip = $("#tooltip");
function showTip(target, title, rows, ev) {
  tip.replaceChildren();
  const h = document.createElement("div"); h.className = "tip-title"; h.textContent = title; tip.append(h);
  for (const [value, label, color] of rows) {
    const r = document.createElement("div"); r.className = "tip-row";
    if (color) { const k = document.createElement("i"); k.className = "tip-key"; k.style.background = color; r.append(k); }
    const v = document.createElement("strong"); v.textContent = value; r.append(v);
    if (label) { const l = document.createElement("span"); l.textContent = label; r.append(l); }
    tip.append(r);
  }
  tip.hidden = false;
  const box = target.getBoundingClientRect();
  const x = ev?.clientX ?? box.left + box.width / 2;
  const tw = tip.offsetWidth, th = tip.offsetHeight;
  tip.style.left = Math.min(Math.max(8, x - tw / 2), innerWidth - tw - 8) + "px";
  tip.style.top = Math.max(8, box.top - th - 8) + "px";
}
const hideTip = () => { tip.hidden = true; };
window.addEventListener("scroll", hideTip, { passive: true });

function renderHistory() {
  hideTip();
  const days = [];
  for (let i = histDays - 1; i >= 0; i--) {
    const k = addDays(todayKey(), -i);
    const t = totals(state.entries[k]);
    days.push({ k, ...t, tracked: hasEntries(k), water: num(state.water[k]) });
  }
  const tracked = days.filter((d) => d.tracked);
  const goal = state.goals.kcal || 2000;
  renderTiles(days, tracked, goal);
  renderKcalChart(days, goal);
  renderMacroSplit(tracked);
  renderWeightChart();
  renderWeights();
}

function renderTiles(days, tracked, goal) {
  const avg = tracked.length ? tracked.reduce((a, d) => a + d.kcal, 0) / tracked.length : 0;
  const inGoal = tracked.filter((d) => d.kcal <= goal).length;
  const wDays = days.filter((d) => d.water > 0);
  const avgWater = wDays.length ? wDays.reduce((a, d) => a + d.water, 0) / wDays.length : 0;
  const s = streaks();
  const tiles = [
    { label: "Ø Kalorien", value: tracked.length ? fmt(avg) : "–", unit: "kcal", sub: `an ${tracked.length} von ${days.length} Tagen erfasst` },
    { label: "Im Ziel", value: tracked.length ? `${inGoal}/${tracked.length}` : "–", unit: "Tage", sub: tracked.length ? `${Math.round((inGoal / tracked.length) * 100)} % der erfassten Tage` : "noch keine Daten" },
    { label: "Serie", value: s.current, unit: s.current === 1 ? "Tag 🔥" : "Tage 🔥", sub: `Rekord: ${s.best} ${s.best === 1 ? "Tag" : "Tage"}` },
    { label: "Ø Wasser", value: wDays.length ? fmt(avgWater / 1000, 1) : "–", unit: "l", sub: `Ziel ${fmt((state.goals.water || 2500) / 1000, 1)} l` },
  ];
  $("#stat-tiles").innerHTML = tiles.map((t) => `<div class="tile">
    <span class="tile-label">${t.label}</span>
    <span class="tile-value">${t.value}${t.value === "–" ? "" : `<small> ${t.unit}</small>`}</span>
    <span class="tile-sub">${t.sub}</span></div>`).join("");
}

function renderKcalChart(days, goal) {
  const W = 340, H = 190, L = 34, R = 4, T = 10, B = 22;
  const max = Math.max(goal * 1.15, ...days.map((d) => d.kcal));
  const step = niceStep(max);
  const top = Math.ceil(max / step) * step;
  const y = (v) => T + (H - T - B) * (1 - v / top);
  const slot = (W - L - R) / days.length;
  const bw = days.length <= 7 ? Math.min(28, slot * 0.6) : Math.max(1, slot - 2);

  let grid = "";
  for (let v = 0; v <= top; v += step) {
    grid += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="grid"/>
      <text x="${L - 6}" y="${y(v) + 3}" text-anchor="end" class="axis">${fmt(v)}</text>`;
  }
  const every = days.length <= 7 ? 1 : days.length <= 30 ? 7 : 15;
  let labels = "", bars = "", hits = "";
  days.forEach((d, i) => {
    const cx = L + slot * i + slot / 2;
    const fromEnd = days.length - 1 - i;
    if (fromEnd % every === 0) {
      const txt = days.length <= 7 ? fromKey(d.k).toLocaleDateString("de-AT", { weekday: "short" }) : shortDate(d.k);
      labels += `<text x="${cx}" y="${H - 6}" text-anchor="middle" class="axis">${txt}</text>`;
    }
    if (d.kcal > 0) {
      const yy = y(d.kcal);
      bars += `<path d="${barPath(cx - bw / 2, yy, bw, y(0) - yy)}" class="${d.kcal > goal ? "bar-over" : "bar-ok"}" data-i="${i}"/>`;
    }
    hits += `<rect x="${L + slot * i}" y="${T}" width="${slot}" height="${H - T - B}" class="hit" data-i="${i}" tabindex="0"/>`;
  });
  const avgTracked = days.filter((d) => d.tracked);
  $("#kcal-chart").innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Kalorien pro Tag, letzte ${days.length} Tage">
    ${grid}${bars}
    <line x1="${L}" x2="${W - R}" y1="${y(goal)}" y2="${y(goal)}" class="goal-line"/>
    <text x="${W - R}" y="${y(goal) - 4}" text-anchor="end" class="axis strong">Ziel ${fmt(goal)}</text>
    ${labels}<g class="hits">${hits}</g></svg>
    ${avgTracked.length ? "" : `<p class="chart-empty">Noch keine Einträge in diesem Zeitraum.</p>`}`;

  const svg = $("#kcal-chart svg");
  const show = (ev) => {
    const el = ev.target.closest(".hit");
    if (!el) return;
    const d = days[+el.dataset.i];
    svg.querySelectorAll("path.active").forEach((p) => p.classList.remove("active"));
    svg.querySelector(`path[data-i="${el.dataset.i}"]`)?.classList.add("active");
    const diff = d.kcal - goal;
    showTip(el, longDate(d.k), d.tracked
      ? [[`${fmt(d.kcal)} kcal`, ""], [`${diff > 0 ? "+" : "−"}${fmt(Math.abs(diff))}`, diff > 0 ? "über Ziel" : "unter Ziel"]]
      : [["–", "nichts eingetragen"]], ev.type === "focusin" ? null : ev);
  };
  const clear = () => { hideTip(); svg.querySelectorAll("path.active").forEach((p) => p.classList.remove("active")); };
  svg.addEventListener("pointermove", show);
  svg.addEventListener("pointerdown", show); // Antippen am Handy
  svg.addEventListener("focusin", show);
  svg.addEventListener("pointerleave", clear);
  svg.addEventListener("focusout", clear);

  $("#kcal-table").innerHTML = `<thead><tr><th>Tag</th><th>kcal</th><th>E</th><th>KH</th><th>F</th></tr></thead><tbody>`
    + days.slice().reverse().filter((d) => d.tracked).map((d) => `<tr><td>${longDate(d.k)}</td><td>${fmt(d.kcal)}</td>
      <td>${fmt(d.protein)}</td><td>${fmt(d.carbs)}</td><td>${fmt(d.fat)}</td></tr>`).join("")
    + `</tbody>`;
}

function renderMacroSplit(tracked) {
  if (!tracked.length) {
    $("#macro-note").textContent = "Noch keine Einträge in diesem Zeitraum.";
    $("#macro-split").innerHTML = ""; $("#macro-avg").innerHTML = "";
    return;
  }
  const n = tracked.length;
  const avg = { protein: 0, carbs: 0, fat: 0 };
  tracked.forEach((d) => MACROS.forEach((m) => { avg[m.key] += d[m.key] / n; }));
  const kcalOf = { protein: avg.protein * 4, carbs: avg.carbs * 4, fat: avg.fat * 9 };
  const sum = kcalOf.protein + kcalOf.carbs + kcalOf.fat || 1;
  const pct = Object.fromEntries(MACROS.map((m) => [m.key, (kcalOf[m.key] / sum) * 100]));
  $("#macro-note").textContent = `Anteil an den Kalorien, Durchschnitt über ${n} erfasste${n === 1 ? "n Tag" : " Tage"}.`;
  $("#macro-split").innerHTML = MACROS.filter((m) => pct[m.key] > 0)
    .map((m) => `<div style="flex:${pct[m.key]};background:${m.color}" title="${m.label} ${Math.round(pct[m.key])} %"></div>`).join("");
  $("#macro-avg").innerHTML = MACROS.map((m) => {
    const g = state.goals[m.key];
    return `<li><i class="key" style="background:${m.color}"></i>
      <span class="macro-name">${m.label}</span>
      <strong>${Math.round(pct[m.key])} %</strong>
      <span class="muted">Ø ${fmt(avg[m.key])} g${g ? ` / ${fmt(g)} g` : ""}</span></li>`;
  }).join("");
}

function renderWeightChart() {
  const all = state.weights.slice().sort((a, b) => a.date.localeCompare(b.date));
  const from = addDays(todayKey(), -(histDays - 1));
  let pts = all.filter((w) => w.date >= from);
  const box = $("#weight-chart");
  if (!all.length) {
    $("#weight-summary").innerHTML = "";
    box.innerHTML = `<p class="chart-empty">Trag dein Gewicht ein, dann erscheint hier deine Kurve.</p>`;
    return;
  }
  const last = all[all.length - 1];
  const first = pts[0] || last;
  const diff = round(last.kg - first.kg, 1);
  $("#weight-summary").innerHTML = `<span class="tile-value">${fmt(last.kg, 1)}<small> kg</small></span>
    ${pts.length > 1 ? `<span class="${diff < 0 ? "down" : diff > 0 ? "up" : "muted"}">${diff > 0 ? "+" : diff < 0 ? "−" : "±"}${fmt(Math.abs(diff), 1)} kg</span>
    <span class="muted small">seit ${shortDate(first.date)}</span>` : `<span class="muted small">zuletzt am ${shortDate(last.date)}</span>`}`;
  if (pts.length < 2) {
    box.innerHTML = `<p class="chart-empty">Für eine Kurve braucht es mindestens zwei Einträge in diesem Zeitraum.</p>`;
    return;
  }

  const W = 340, H = 170, L = 34, R = 10, T = 12, B = 22;
  const vals = pts.map((p) => p.kg);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const padv = Math.max(0.5, (hi - lo) * 0.15); lo -= padv; hi += padv;
  const step = niceStep(hi - lo);
  lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
  const t0 = fromKey(from).getTime(), t1 = fromKey(todayKey()).getTime();
  const x = (k) => L + (W - L - R) * ((fromKey(k).getTime() - t0) / Math.max(1, t1 - t0));
  const y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));

  let grid = "";
  for (let v = lo; v <= hi + 1e-9; v += step) {
    grid += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="grid"/>
      <text x="${L - 6}" y="${y(v) + 3}" text-anchor="end" class="axis">${fmt(v, 1)}</text>`;
  }
  const xl = [from, todayKey()].map((k, i) => `<text x="${x(k)}" y="${H - 6}" text-anchor="${i ? "end" : "start"}" class="axis">${shortDate(k)}</text>`).join("");
  const line = pts.map((p, i) => `${i ? "L" : "M"}${x(p.date).toFixed(1)},${y(p.kg).toFixed(1)}`).join("");
  const dots = pts.length <= 31 ? pts.map((p) => `<circle cx="${x(p.date)}" cy="${y(p.kg)}" r="4" class="wdot"/>`).join("") : "";
  box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Gewichtsverlauf">
    ${grid}${xl}<path d="${line}" class="wline"/>${dots}
    <line class="crosshair" y1="${T}" y2="${H - B}" visibility="hidden"/>
    <circle class="wfocus" r="5" visibility="hidden"/>
    <rect x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" class="hit" tabindex="0"/></svg>`;

  const svg = box.querySelector("svg"), hit = svg.querySelector(".hit");
  const cross = svg.querySelector(".crosshair"), focus = svg.querySelector(".wfocus");
  let fi = pts.length - 1;
  const showAt = (i, ev) => {
    fi = i; const p = pts[i], px = x(p.date);
    cross.setAttribute("x1", px); cross.setAttribute("x2", px); cross.setAttribute("visibility", "visible");
    focus.setAttribute("cx", px); focus.setAttribute("cy", y(p.kg)); focus.setAttribute("visibility", "visible");
    const prev = pts[i - 1];
    const rows = [[`${fmt(p.kg, 1)} kg`, ""]];
    if (prev) { const d = round(p.kg - prev.kg, 1); rows.push([`${d > 0 ? "+" : d < 0 ? "−" : "±"}${fmt(Math.abs(d), 1)} kg`, `seit ${shortDate(prev.date)}`]); }
    showTip(focus, longDate(p.date), rows, ev);
  };
  const nearest = (ev) => {
    const r = svg.getBoundingClientRect();
    const sx = ((ev.clientX - r.left) / r.width) * W;
    let best = 0;
    pts.forEach((p, i) => { if (Math.abs(x(p.date) - sx) < Math.abs(x(pts[best].date) - sx)) best = i; });
    showAt(best, ev);
  };
  hit.addEventListener("pointermove", nearest);
  hit.addEventListener("pointerdown", nearest); // Antippen am Handy
  hit.addEventListener("focus", () => showAt(fi));
  hit.addEventListener("keydown", (ev) => {
    if (ev.key === "ArrowLeft" || ev.key === "ArrowRight") {
      ev.preventDefault();
      showAt(Math.min(pts.length - 1, Math.max(0, fi + (ev.key === "ArrowRight" ? 1 : -1))));
    }
  });
  const clear = () => { hideTip(); cross.setAttribute("visibility", "hidden"); focus.setAttribute("visibility", "hidden"); };
  hit.addEventListener("pointerleave", clear);
  hit.addEventListener("blur", clear);
}

function renderWeights() {
  $("#weight-date").max = todayKey();
  if (!$("#weight-date").value) $("#weight-date").value = todayKey();
  const list = state.weights.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
  $("#weight-list").innerHTML = list.length
    ? list.map((w) => `<li><span>${formatDay(w.date)}</span><span><strong>${fmt(w.kg, 1)} kg</strong>
          <button class="icon-btn small" data-date="${w.date}" aria-label="Löschen">✕</button></span></li>`).join("")
    : "";
}
$("#weight-form").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const kg = round(num($("#weight-input").value), 1);
  const date = $("#weight-date").value || todayKey();
  if (!kg || date > todayKey()) return;
  state.weights = state.weights.filter((w) => w.date !== date);
  state.weights.push({ date, kg });
  save(); $("#weight-input").value = ""; $("#weight-date").value = todayKey();
  renderHistory();
});
$("#weight-list").addEventListener("click", (ev) => {
  const b = ev.target.closest("button[data-date]");
  if (!b) return;
  state.weights = state.weights.filter((w) => w.date !== b.dataset.date);
  save(); renderHistory();
});

// ---------- Einstellungen ----------
function renderSettings() {
  const g = $("#goals-form").elements;
  for (const k of ["kcal", "water", "protein", "carbs", "fat"]) g[k].value = state.goals[k];
  if (state.profile) {
    const c = $("#calc-form").elements;
    Object.entries(state.profile).forEach(([k, v]) => { if (c[k]) c[k].value = v; });
  }
  renderRecipes();
}
$("#goals-form").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const g = ev.target.elements;
  state.goals = {
    kcal: round(num(g.kcal.value)), water: round(num(g.water.value)) || 2500,
    protein: round(num(g.protein.value)), carbs: round(num(g.carbs.value)), fat: round(num(g.fat.value)),
  };
  save(); renderDiary(); toast("Ziele gespeichert");
});

let calculated = null;
$("#calc-form").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const c = ev.target.elements;
  const p = { sex: c.sex.value, age: num(c.age.value), height: num(c.height.value), weight: num(c.weight.value), activity: c.activity.value, target: c.target.value };
  const bmr = 10 * p.weight + 6.25 * p.height - 5 * p.age + (p.sex === "m" ? 5 : -161);
  const tdee = bmr * num(p.activity);
  const kcal = Math.max(1200, round((tdee + num(p.target)) / 10) * 10);
  // Makros: 2 g Eiweiß/kg (max. 30 %), 28 % Fett, Rest Kohlenhydrate
  const protein = round(Math.min(p.weight * 2, (kcal * 0.3) / 4));
  const fat = round((kcal * 0.28) / 9);
  const carbs = round(Math.max(0, kcal - protein * 4 - fat * 9) / 4);
  calculated = { kcal, protein, carbs, fat };
  state.profile = p; save();
  $("#calc-result").innerHTML = `Grundumsatz: <strong>${fmt(bmr)} kcal</strong> · Gesamtumsatz: <strong>${fmt(tdee)} kcal</strong><br>
    Empfohlenes Ziel: <strong>${fmt(kcal)} kcal</strong> (E ${protein} g · KH ${carbs} g · F ${fat} g)`;
  $("#calc-apply").disabled = false;
});
$("#calc-apply").addEventListener("click", () => {
  if (!calculated) return;
  state.goals = { ...state.goals, ...calculated };
  save(); renderSettings(); renderDiary(); toast("Neues Ziel übernommen");
});

$("#export-btn").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `kalorien-tracker-${todayKey()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
$("#import-file").addEventListener("change", async (ev) => {
  const file = ev.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (typeof data !== "object" || !data.goals || typeof data.entries !== "object") throw new Error();
    if (!confirm("Aktuelle Daten durch die importierten ersetzen?")) return;
    const def = defaultState();
    state = { ...def, ...data, goals: { ...def.goals, ...data.goals } };
    save(); renderSettings(); renderDiary(); toast("Daten importiert");
  } catch {
    alert("Die Datei konnte nicht gelesen werden.");
  } finally { ev.target.value = ""; }
});
$("#reset-btn").addEventListener("click", () => {
  if (!confirm("Wirklich alle Daten löschen? Das kann nicht rückgängig gemacht werden.")) return;
  state = defaultState(); save(); renderSettings(); renderDiary(); toast("Alle Daten gelöscht");
});

function toast(msg) {
  document.querySelectorAll(".toast").forEach((t) => t.remove());
  const t = document.createElement("div");
  t.className = "toast"; t.textContent = msg;
  (document.querySelector("dialog[open]") || document.body).appendChild(t);
  setTimeout(() => t.remove(), 2200);
}

// ---------- Start ----------
renderDiary();
if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
