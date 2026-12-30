// WHOOP-Schlaf-Widget für Scriptable (iPhone), Größen: klein und mittel.
// Einrichtung: siehe README.md. Zugangsdaten gehören NICHT in diese Datei:
// Das Skript fragt sie beim ersten Start ab und legt sie im iOS-Schlüsselbund ab.

const REDIRECT_URI = "http://localhost:8000/callback"; // genauso im WHOOP-Dashboard eintragen
const SCOPE = "offline read:sleep";
const AUTH_URL = "https://api.prod.whoop.com/oauth/oauth2/auth";
const TOKEN_URL = "https://api.prod.whoop.com/oauth/oauth2/token";
const SLEEP_URL = "https://api.prod.whoop.com/developer/v2/activity/sleep?limit=10";

const AUTH_KEY = "whoop-schlaf.auth";
const CACHE_KEY = "whoop-schlaf.cache";
const REFRESH_MINUTES = 30;

const C = {
  bg: new Color("#10141C"),
  ink: new Color("#FFFFFF"),
  dim: new Color("#9AA5B8"),
  track: new Color("#2A3140"),
  deep: new Color("#7C8CFF"),
  rem: new Color("#C58BFF"),
  light: new Color("#6CC7F5"),
  awake: new Color("#F2B8A0"),
  good: new Color("#4ADE9A"),
  mid: new Color("#FFD45C"),
  low: new Color("#FF7A7A"),
};

// ---------- Speicher ----------

function readJSON(key) {
  if (!Keychain.contains(key)) return null;
  try { return JSON.parse(Keychain.get(key)); } catch { return null; }
}
const writeJSON = (key, value) => Keychain.set(key, JSON.stringify(value));
function removeKey(key) { if (Keychain.contains(key)) Keychain.remove(key); }

// ---------- WHOOP ----------

// Fehler, die nur eine neue Anmeldung behebt
class LoginError extends Error {}

const formEncode = params => Object.entries(params)
  .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&");

async function send(url, { method = "GET", headers = {}, body } = {}) {
  const req = new Request(url);
  req.method = method;
  req.headers = headers;
  req.timeoutInterval = 15;
  if (body) req.body = body;
  const text = await req.loadString();
  return { status: req.response.statusCode, text };
}

async function requestTokens(auth, params) {
  const res = await send(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: formEncode({ ...params, client_id: auth.clientId, client_secret: auth.clientSecret }),
  });
  if (res.status === 400 || res.status === 401) throw new LoginError(`WHOOP hat die Anmeldung abgelehnt (${res.status}).`);
  if (res.status !== 200) throw new Error(`WHOOP antwortet mit Fehler ${res.status}.`);
  const t = JSON.parse(res.text);
  const next = {
    clientId: auth.clientId,
    clientSecret: auth.clientSecret,
    accessToken: t.access_token,
    refreshToken: t.refresh_token || auth.refreshToken,
    expiresAt: Date.now() + (t.expires_in || 3600) * 1000,
  };
  // Sofort sichern: Nach dem Erneuern kann der alte Refresh-Token ungültig sein.
  writeJSON(AUTH_KEY, next);
  return next;
}

async function refresh(auth) {
  try {
    return await requestTokens(auth, { grant_type: "refresh_token", refresh_token: auth.refreshToken, scope: "offline" });
  } catch (e) {
    if (!(e instanceof LoginError)) throw e;
    // Ein zweites Widget kann den Token gerade eben erneuert haben.
    await new Promise(done => Timer.schedule(2000, false, done));
    const latest = readJSON(AUTH_KEY);
    if (latest && latest.refreshToken && latest.refreshToken !== auth.refreshToken) return latest;
    throw e;
  }
}

async function fetchSleeps() {
  let auth = readJSON(AUTH_KEY);
  if (!auth || !auth.refreshToken) throw new LoginError("Noch nicht angemeldet.");
  const get = () => send(SLEEP_URL, { headers: { Authorization: `Bearer ${auth.accessToken}` } });

  const isFresh = auth.expiresAt > Date.now() + 60000;
  if (!isFresh) auth = await refresh(auth);
  let res = await get();
  if (res.status === 401 && isFresh) {
    auth = await refresh(auth);
    res = await get();
  }
  if (res.status === 401 || res.status === 403) throw new LoginError(`Kein Zugriff auf die Schlafdaten (${res.status}).`);
  if (res.status !== 200) throw new Error(`WHOOP antwortet mit Fehler ${res.status}.`);
  const { records } = JSON.parse(res.text);
  if (!Array.isArray(records)) throw new Error("Unerwartete Antwort von WHOOP.");
  return records;
}

// Neueste ausgewertete Nacht, ohne Nickerchen
function pickNight(records) {
  const nights = records.filter(r => !r.nap).sort((a, b) => new Date(b.end) - new Date(a.end));
  const night = nights.find(r => r.score_state === "SCORED" && r.score);
  if (!night) return null;
  const s = night.score.stage_summary;
  const deep = s.total_slow_wave_sleep_time_milli;
  const rem = s.total_rem_sleep_time_milli;
  const light = s.total_light_sleep_time_milli;
  return {
    end: night.end,
    asleep: deep + rem + light,
    performance: night.score.sleep_performance_percentage ?? null,
    deep, rem, light,
    awake: s.total_awake_time_milli,
    newerPending: nights[0] !== night && nights[0].score_state === "PENDING_SCORE",
  };
}

// Liefert { night, savedAt, problem }: problem ist null, "login" oder "offline"
async function loadNight() {
  try {
    const cache = { night: pickNight(await fetchSleeps()), savedAt: Date.now() };
    writeJSON(CACHE_KEY, cache);
    return { ...cache, problem: null };
  } catch (e) {
    console.error(e.message);
    const cache = readJSON(CACHE_KEY) || { night: null, savedAt: null };
    return { ...cache, problem: e instanceof LoginError ? "login" : "offline" };
  }
}

// ---------- Darstellung ----------

function duration(ms) {
  const min = Math.round(ms / 60000);
  return min < 60 ? `${min}m` : `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, "0")}m`;
}

function dayLabel(iso) {
  const midnight = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const end = new Date(iso);
  const days = Math.round((midnight(new Date()) - midnight(end)) / 86400000);
  if (days <= 0) return "Heute";
  if (days === 1) return "Gestern";
  return `${end.getDate()}.${end.getMonth() + 1}.`;
}

function statusLine({ night, savedAt, problem }) {
  if (problem === "login") return "Neu anmelden";
  if (problem === "offline") {
    const d = new Date(savedAt);
    return `Stand ${d.getDate()}.${d.getMonth() + 1}. ${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
  }
  return night.newerPending ? "Neue Nacht folgt" : null;
}

const scoreColor = p => (p >= 85 ? C.good : p >= 70 ? C.mid : C.low);

function addText(parent, text, font, color) {
  const t = parent.addText(text);
  t.font = font;
  t.textColor = color;
  t.lineLimit = 1;
  t.minimumScaleFactor = 0.6;
  return t;
}

function addBar(parent, share, color, width, height) {
  const ctx = new DrawContext();
  ctx.size = new Size(width, height);
  ctx.opaque = false;
  ctx.respectScreenScale = true;
  const pill = (w, fill) => {
    const path = new Path();
    path.addRoundedRect(new Rect(0, 0, w, height), height / 2, height / 2);
    ctx.addPath(path);
    ctx.setFillColor(fill);
    ctx.fillPath();
  };
  pill(width, C.track);
  if (share > 0) pill(Math.max(height, width * Math.min(share, 1)), color);
  parent.addImage(ctx.getImage()).imageSize = new Size(width, height);
}

function addSummary(parent, data, width) {
  const { night } = data;
  addText(parent, `Schlaf · ${dayLabel(night.end)}`, Font.semiboldSystemFont(13), C.dim);
  parent.addSpacer();
  addText(parent, duration(night.asleep), Font.boldRoundedSystemFont(32), C.ink);
  parent.addSpacer(6);
  if (night.performance !== null) {
    const p = Math.round(night.performance);
    addText(parent, `${p} % Performance`, Font.semiboldSystemFont(12), scoreColor(p));
    parent.addSpacer(5);
    addBar(parent, p / 100, scoreColor(p), width, 6);
  }
  const status = statusLine(data);
  if (status) {
    parent.addSpacer(5);
    addText(parent, status, Font.systemFont(11), data.problem === "login" ? C.low : C.dim);
  }
}

function addStages(parent, night, width) {
  const total = night.asleep + night.awake;
  const rows = [["Tief", night.deep, C.deep], ["REM", night.rem, C.rem], ["Leicht", night.light, C.light], ["Wach", night.awake, C.awake]];
  rows.forEach(([name, ms, color], i) => {
    if (i) parent.addSpacer(7);
    const row = parent.addStack();
    row.size = new Size(width, 15);
    row.centerAlignContent();
    addText(row, name, Font.systemFont(12), C.dim);
    row.addSpacer();
    addText(row, duration(ms), Font.semiboldSystemFont(12), C.ink);
    parent.addSpacer(3);
    addBar(parent, total ? ms / total : 0, color, width, 5);
  });
}

function buildWidget(data, family) {
  const w = new ListWidget();
  w.backgroundColor = C.bg;
  w.setPadding(14, 14, 14, 14);
  w.refreshAfterDate = new Date(Date.now() + REFRESH_MINUTES * 60000);

  if (!data.night) {
    const [title, hint] = {
      login: ["Nicht angemeldet", "Skript in Scriptable starten"],
      offline: ["Keine Verbindung", "Neuer Versuch folgt"],
    }[data.problem] || ["Noch keine Nacht", "WHOOP hat noch nichts ausgewertet"];
    addText(w, "Schlaf", Font.semiboldSystemFont(13), C.dim);
    w.addSpacer();
    addText(w, title, Font.boldRoundedSystemFont(18), C.ink);
    w.addSpacer(4);
    addText(w, hint, Font.systemFont(12), C.dim).lineLimit = 2;
    return w;
  }

  if (family === "small") {
    addSummary(w, data, 112);
    return w;
  }

  const row = w.addStack();
  row.centerAlignContent();
  const left = row.addStack();
  left.layoutVertically();
  addSummary(left, data, 114);
  row.addSpacer();
  const right = row.addStack();
  right.layoutVertically();
  addStages(right, data.night, 138);
  return w;
}

// ---------- Einrichtung in der App ----------

async function say(title, message) {
  const a = new Alert();
  a.title = title;
  a.message = message;
  a.addAction("OK");
  await a.presentAlert();
}

function queryOf(url) {
  const query = (url.split("?")[1] || "").split("#")[0];
  return Object.fromEntries(query.split("&").filter(Boolean).map(pair => {
    const [k, v = ""] = pair.split("=");
    return [decodeURIComponent(k), decodeURIComponent(v.replace(/\+/g, " "))];
  }));
}

async function askCredentials() {
  const a = new Alert();
  a.title = "WHOOP verbinden";
  a.message = "Client ID und Client Secret aus dem WHOOP Developer Dashboard. Sie bleiben im Schlüsselbund dieses iPhones.";
  a.addTextField("Client ID");
  a.addSecureTextField("Client Secret");
  a.addAction("Weiter");
  a.addCancelAction("Abbrechen");
  if (await a.presentAlert() === -1) return null;
  const clientId = a.textFieldValue(0).trim();
  const clientSecret = a.textFieldValue(1).trim();
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

async function login() {
  const saved = readJSON(AUTH_KEY);
  const creds = saved || await askCredentials();
  if (!creds) return false;

  const state = UUID.string().replace(/-/g, "");
  let callback = null;
  const web = new WebView();
  // Die Rückleitung wird hier abgefangen und nie wirklich geladen.
  web.shouldAllowRequest = req => {
    if (!req.url.startsWith(REDIRECT_URI)) return true;
    callback = req.url;
    Timer.schedule(300, false, () => web.loadHTML(
      "<meta name=viewport content='width=device-width'><body style='font:20px -apple-system;text-align:center;padding-top:40%'>Fertig!<br>Schließe jetzt dieses Fenster."));
    return false;
  };
  web.loadURL(`${AUTH_URL}?${formEncode({ response_type: "code", client_id: creds.clientId, redirect_uri: REDIRECT_URI, scope: SCOPE, state })}`)
    .catch(() => {}); // das Abfangen bricht den Ladevorgang ab
  await web.present(true);

  try {
    if (!callback) throw new Error("Die Anmeldung wurde nicht abgeschlossen.");
    const q = queryOf(callback);
    if (q.error) throw new Error(q.error_description || q.error);
    if (q.state !== state || !q.code) throw new Error("Ungültige Antwort von WHOOP.");
    await requestTokens(creds, { grant_type: "authorization_code", code: q.code, redirect_uri: REDIRECT_URI });
    return true;
  } catch (e) {
    await say("Anmeldung fehlgeschlagen", `${e.message}\n\nPrüfe Client ID, Client Secret und die Redirect URL im WHOOP-Dashboard.`);
    return false;
  }
}

async function runInApp() {
  if (!readJSON(AUTH_KEY)) {
    if (!await login()) return;
    await buildWidget(await loadNight(), "medium").presentMedium();
    return;
  }
  const menu = new Alert();
  menu.title = "WHOOP Schlaf";
  menu.addAction("Vorschau mittel");
  menu.addAction("Vorschau klein");
  menu.addAction("Neu anmelden");
  menu.addDestructiveAction("Zugangsdaten löschen");
  menu.addCancelAction("Abbrechen");
  const choice = await menu.presentSheet();
  if (choice === 0) await buildWidget(await loadNight(), "medium").presentMedium();
  if (choice === 1) await buildWidget(await loadNight(), "small").presentSmall();
  if (choice === 2 && await login()) await say("Verbunden", "Das Widget lädt deine Daten beim nächsten Aktualisieren.");
  if (choice === 3) {
    removeKey(AUTH_KEY);
    removeKey(CACHE_KEY);
    await say("Gelöscht", "Die Zugangsdaten und die gespeicherte Nacht sind von diesem iPhone entfernt.");
  }
}

if (config.runsInWidget) Script.setWidget(buildWidget(await loadNight(), config.widgetFamily));
else await runInApp();
Script.complete();
