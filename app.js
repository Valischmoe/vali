"use strict";

const STORAGE_KEY = "kalorien-tracker-v1";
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
    goals: { kcal: 2000, protein: 120, carbs: 230, fat: 65 },
    entries: {},      // { "YYYY-MM-DD": [ {id, meal, name, kcal, protein, carbs, fat, amount?} ] }
    customFoods: [],  // [{name, kcal, protein, carbs, fat}] pro 100 g
    weights: [],      // [{date, kg}]
    profile: null,
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    return { ...defaultState(), ...JSON.parse(raw) };
  } catch {
    return defaultState();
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
const num = (v) => { const n = parseFloat(String(v).replace(",", ".")); return Number.isFinite(n) ? n : 0; };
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
function renderDiary() {
  $("#date-label").textContent = formatDay(currentDay);
  const list = state.entries[currentDay] || [];
  const t = totals(list);
  const goal = state.goals.kcal || 1;
  const left = round(goal - t.kcal);

  $("#remaining").textContent = Math.abs(left);
  $("#remaining-label").textContent = left >= 0 ? "kcal übrig" : "kcal zu viel";
  $("#stat-goal").textContent = round(goal);
  $("#stat-eaten").textContent = round(t.kcal);

  const ring = $("#ring-fg");
  const circ = 2 * Math.PI * 52;
  const pct = Math.min(t.kcal / goal, 1);
  ring.style.strokeDasharray = circ;
  ring.style.strokeDashoffset = circ * (1 - pct);
  ring.classList.toggle("over", left < 0);

  $("#macros").innerHTML = MACROS.map((m) => {
    const val = t[m.key], g = state.goals[m.key] || 0;
    const p = g ? Math.min(val / g, 1) * 100 : 0;
    return `<div class="macro">
      <div class="macro-head"><span>${m.label}</span><span>${round(val)}${g ? ` / ${g}` : ""} g</span></div>
      <div class="bar"><div style="width:${p}%;background:${m.color}"></div></div>
    </div>`;
  }).join("");

  $("#meals").innerHTML = MEALS.map((meal) => {
    const items = list.filter((e) => e.meal === meal.id);
    const mt = totals(items);
    return `<div class="card meal">
      <div class="meal-head">
        <h3>${meal.icon} ${meal.label}</h3>
        <span class="muted">${round(mt.kcal)} kcal</span>
      </div>
      <ul class="entries">
        ${items.map((e) => `<li data-id="${e.id}">
          <button class="entry-main" data-action="edit">
            <span class="entry-name">${esc(e.name)}${e.amount ? ` <span class="muted">· ${round(e.amount)} g</span>` : ""}</span>
            <span class="entry-kcal">${round(e.kcal)} kcal</span>
          </button>
          <button class="icon-btn small" data-action="delete" aria-label="Löschen">✕</button>
        </li>`).join("")}
      </ul>
      <button class="add-btn" data-meal="${meal.id}">+ Hinzufügen</button>
    </div>`;
  }).join("");
}

$("#meals").addEventListener("click", (ev) => {
  const add = ev.target.closest(".add-btn");
  if (add) return openEntryDialog(add.dataset.meal);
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

// ---------- Dialog: Eintrag ----------
const dialog = $("#entry-dialog");
const form = $("#entry-form");
let dlg = { meal: "breakfast", editing: null, mode: "food", picked: null };

function allFoods() { return [...state.customFoods, ...BUILTIN_FOODS]; }

function setMode(mode) {
  dlg.mode = mode;
  document.querySelectorAll("#mode-switch button").forEach((b) => b.classList.toggle("active", b.dataset.mode === mode));
  $("#mode-food").hidden = mode !== "food";
  $("#mode-manual").hidden = mode !== "manual";
}
document.querySelectorAll("#mode-switch button").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));

function openEntryDialog(meal, entry = null) {
  dlg = { meal, editing: entry, mode: "food", picked: null };
  form.reset();
  $("#entry-error").textContent = "";
  $("#food-search").value = "";
  $("#food-picked").hidden = true;
  const mealLabel = MEALS.find((m) => m.id === meal).label;
  $("#entry-title").textContent = entry ? "Eintrag bearbeiten" : `${mealLabel}: hinzufügen`;
  $("#entry-submit").textContent = entry ? "Speichern" : "Hinzufügen";

  if (entry && entry.per100) {
    setMode("food");
    pickFood(entry.per100, entry.amount);
  } else if (entry) {
    setMode("manual");
    form.elements.name.value = entry.name;
    form.elements.kcal.value = round(entry.kcal);
    form.elements.protein.value = round(entry.protein, 1) || "";
    form.elements.carbs.value = round(entry.carbs, 1) || "";
    form.elements.fat.value = round(entry.fat, 1) || "";
  } else {
    setMode("food");
  }
  renderFoodResults();
  dialog.showModal();
  if (!entry) $("#food-search").focus();
}

function renderFoodResults() {
  const q = $("#food-search").value.trim().toLowerCase();
  if (dlg.picked && !q) { $("#food-results").innerHTML = ""; return; }
  // zuletzt verwendete Lebensmittel zuerst, wenn nichts gesucht wird
  let foods = allFoods();
  if (q) foods = foods.filter((f) => f.name.toLowerCase().includes(q));
  else {
    const recent = recentFoods();
    foods = [...recent, ...foods.filter((f) => !recent.some((r) => r.name === f.name))];
  }
  foods = foods.slice(0, 30);
  $("#food-results").innerHTML = foods.length
    ? foods.map((f, i) => `<li><button type="button" data-i="${i}">
        <span>${esc(f.name)}${f.builtin ? "" : ' <span class="tag">eigenes</span>'}</span>
        <span class="muted">${round(f.kcal)} kcal/100 g</span></button></li>`).join("")
    : `<li class="muted empty">Nichts gefunden – nutze „Manuell“.</li>`;
  $("#food-results").onclick = (ev) => {
    const b = ev.target.closest("button[data-i]");
    if (b) pickFood(foods[+b.dataset.i]);
  };
}
$("#food-search").addEventListener("input", renderFoodResults);

function recentFoods() {
  const seen = new Map();
  Object.keys(state.entries).sort().reverse().forEach((k) => {
    state.entries[k].slice().reverse().forEach((e) => {
      if (e.per100 && !seen.has(e.per100.name)) seen.set(e.per100.name, e.per100);
    });
  });
  return [...seen.values()].slice(0, 8);
}

function pickFood(food, amount = 100) {
  dlg.picked = food;
  $("#food-search").value = "";
  $("#food-results").innerHTML = "";
  $("#food-picked").hidden = false;
  $("#picked-name").textContent = food.name;
  $("#food-amount").value = round(amount);
  updatePreview();
  $("#food-amount").focus();
  $("#food-amount").select();
}
function updatePreview() {
  if (!dlg.picked) return;
  const f = num($("#food-amount").value) / 100, p = dlg.picked;
  $("#picked-preview").textContent =
    `${round(p.kcal * f)} kcal · E ${round(p.protein * f, 1)} g · KH ${round(p.carbs * f, 1)} g · F ${round(p.fat * f, 1)} g`;
}
$("#food-amount").addEventListener("input", updatePreview);

form.addEventListener("submit", (ev) => {
  if (ev.submitter?.value !== "ok") return;
  let entry;
  if (dlg.mode === "food") {
    const amount = num($("#food-amount").value);
    if (!dlg.picked) { ev.preventDefault(); $("#entry-error").textContent = "Bitte ein Lebensmittel auswählen."; return; }
    if (amount <= 0) { ev.preventDefault(); $("#entry-error").textContent = "Bitte eine Menge eingeben."; return; }
    const p = dlg.picked, f = amount / 100;
    entry = {
      name: p.name, amount, kcal: p.kcal * f, protein: p.protein * f, carbs: p.carbs * f, fat: p.fat * f,
      per100: { name: p.name, kcal: p.kcal, protein: p.protein, carbs: p.carbs, fat: p.fat, builtin: !!p.builtin },
    };
  } else {
    const el = form.elements;
    const name = el.name.value.trim();
    const kcal = num(el.kcal.value);
    if (!name || el.kcal.value === "") { ev.preventDefault(); $("#entry-error").textContent = "Name und Kalorien sind Pflicht."; return; }
    entry = { name, kcal, protein: num(el.protein.value), carbs: num(el.carbs.value), fat: num(el.fat.value) };
    if (el.save.checked && !state.customFoods.some((f) => f.name.toLowerCase() === name.toLowerCase())) {
      state.customFoods.unshift({ name, kcal, protein: entry.protein, carbs: entry.carbs, fat: entry.fat });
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

// ---------- Verlauf ----------
function renderHistory() {
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const k = addDays(todayKey(), -i);
    days.push({ k, kcal: totals(state.entries[k]).kcal });
  }
  const goal = state.goals.kcal;
  const max = Math.max(goal * 1.2, ...days.map((d) => d.kcal)) || 1;
  const W = 320, H = 180, pad = 24, bw = (W - pad) / 7;
  const y = (v) => H - pad - (v / max) * (H - pad * 2);
  const bars = days.map((d, i) => {
    const x = pad + i * bw + bw * 0.18, w = bw * 0.64, top = y(d.kcal);
    const cls = d.kcal > goal ? "bar-over" : "bar-ok";
    const label = fromKey(d.k).toLocaleDateString("de-AT", { weekday: "short" });
    return `<rect x="${x}" y="${top}" width="${w}" height="${H - pad - top}" rx="4" class="${cls}"><title>${round(d.kcal)} kcal</title></rect>
      <text x="${x + w / 2}" y="${H - 6}" text-anchor="middle" class="axis">${label}</text>
      ${d.kcal ? `<text x="${x + w / 2}" y="${top - 4}" text-anchor="middle" class="val">${round(d.kcal)}</text>` : ""}`;
  }).join("");
  $("#chart").innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Kalorien der letzten 7 Tage">
    <line x1="${pad}" x2="${W}" y1="${y(goal)}" y2="${y(goal)}" class="goal-line"/>
    <text x="${pad}" y="${y(goal) - 4}" class="axis">Ziel ${goal}</text>
    ${bars}</svg>`;
  const tracked = days.filter((d) => d.kcal > 0);
  $("#avg-text").textContent = tracked.length
    ? `Durchschnitt an ${tracked.length} erfassten Tag(en): ${round(tracked.reduce((a, d) => a + d.kcal, 0) / tracked.length)} kcal`
    : "Noch keine Einträge in den letzten 7 Tagen.";
  renderWeights();
}

function renderWeights() {
  const list = state.weights.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10);
  $("#weight-list").innerHTML = list.length
    ? list.map((w, i) => {
        const prev = list[i + 1];
        const diff = prev ? round(w.kg - prev.kg, 1) : null;
        const diffTxt = diff === null || diff === 0 ? "" : ` <span class="${diff < 0 ? "down" : "up"}">${diff > 0 ? "+" : ""}${diff.toLocaleString("de-AT")}</span>`;
        return `<li><span>${formatDay(w.date)}</span><span><strong>${w.kg.toLocaleString("de-AT")} kg</strong>${diffTxt}
          <button class="icon-btn small" data-date="${w.date}" aria-label="Löschen">✕</button></span></li>`;
      }).join("")
    : `<li class="muted">Noch kein Gewicht eingetragen.</li>`;
}
$("#weight-form").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const kg = round(num($("#weight-input").value), 1);
  if (!kg) return;
  const k = todayKey();
  state.weights = state.weights.filter((w) => w.date !== k);
  state.weights.push({ date: k, kg });
  save(); $("#weight-input").value = ""; renderWeights();
});
$("#weight-list").addEventListener("click", (ev) => {
  const b = ev.target.closest("button[data-date]");
  if (!b) return;
  state.weights = state.weights.filter((w) => w.date !== b.dataset.date);
  save(); renderWeights();
});

// ---------- Einstellungen ----------
function renderSettings() {
  const g = $("#goals-form").elements;
  g.kcal.value = state.goals.kcal; g.protein.value = state.goals.protein;
  g.carbs.value = state.goals.carbs; g.fat.value = state.goals.fat;
  if (state.profile) {
    const c = $("#calc-form").elements;
    Object.entries(state.profile).forEach(([k, v]) => { if (c[k]) c[k].value = v; });
  }
}
$("#goals-form").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const g = ev.target.elements;
  state.goals = { kcal: round(num(g.kcal.value)), protein: round(num(g.protein.value)), carbs: round(num(g.carbs.value)), fat: round(num(g.fat.value)) };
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
  $("#calc-result").innerHTML = `Grundumsatz: <strong>${round(bmr)} kcal</strong> · Gesamtumsatz: <strong>${round(tdee)} kcal</strong><br>
    Empfohlenes Ziel: <strong>${kcal} kcal</strong> (E ${protein} g · KH ${carbs} g · F ${fat} g)`;
  $("#calc-apply").disabled = false;
});
$("#calc-apply").addEventListener("click", () => {
  if (!calculated) return;
  state.goals = calculated; save(); renderSettings(); renderDiary(); toast("Neues Ziel übernommen");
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
    state = { ...defaultState(), ...data };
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
  const t = document.createElement("div");
  t.className = "toast"; t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2200);
}

// ---------- Start ----------
renderDiary();
if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
