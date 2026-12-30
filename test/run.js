// Führt whoop-schlaf.js mit nachgebautem Scriptable und nachgebauter WHOOP-API aus.
// Start: node test/run.js [Ordner für HTML-Vorschauen]
const fs = require("fs"), path = require("path"), assert = require("assert");
const code = fs.readFileSync(path.join(__dirname, "../whoop-schlaf.js"), "utf8");
const AsyncFunction = (async () => {}).constructor;
const H = 3600000, AUTH = "whoop-schlaf.auth";

const sleep = (daysAgo, o = {}) => {
  const end = new Date(); end.setHours(0, 1, 0, 0); end.setDate(end.getDate() - daysAgo);
  return { nap: false, score_state: "SCORED", end: end.toISOString(), ...o,
    score: o.score_state ? undefined : { sleep_performance_percentage: o.perf === undefined ? 86 : o.perf, stage_summary: {
      total_slow_wave_sleep_time_milli: 1.5 * H, total_rem_sleep_time_milli: 1.9 * H,
      total_light_sleep_time_milli: 4.3 * H, total_awake_time_milli: 0.6 * H } } };
};

async function run({ store = {}, api, family, choices = [], fields = [], onLogin }) {
  const calls = [], alerts = []; let widget;
  class Color { constructor(h) { this.h = h; } }
  class Size { constructor(w, h) { this.width = w; this.height = h; } }
  class Rect { constructor(x, y, w, h) { Object.assign(this, { x, y, w, h }); } }
  class Path { addRoundedRect(r) { this.r = r; } }
  class DrawContext { constructor() { this.s = []; } addPath(p) { this.p = p; } setFillColor(c) { this.c = c; }
    fillPath() { this.s.push([this.p.r.w, this.p.r.h, this.c.h]); } getImage() { return { size: this.size, s: this.s }; } }
  class Stack { constructor(v) { this.kids = []; this.v = v; } add(k) { this.kids.push(k); return k; }
    addText(text) { assert.equal(typeof text, "string"); assert(!/NaN|undefined|null/.test(text), text); return this.add({ text }); }
    addImage(img) { return this.add({ img }); } addSpacer(n) { return this.add({ spacer: n ?? true }); } addStack() { return this.add(new Stack(false)); }
    layoutVertically() { this.v = true; } centerAlignContent() { this.center = true; } setPadding(...p) { this.pad = p; } }
  class ListWidget extends Stack { constructor() { super(true); } async presentMedium() { widget = this; } async presentSmall() { widget = this; } }
  class Alert { addAction() {} addCancelAction() {} addDestructiveAction() {} addTextField() {} addSecureTextField() {}
    textFieldValue(i) { return fields[i]; } async presentAlert() { alerts.push(`${this.title}: ${this.message}`); return 0; }
    async presentSheet() { return choices.shift(); } }
  class Request { constructor(u) { this.url = u; } async loadString() {
    calls.push(this); const [s, b] = api(this, calls); this.response = { statusCode: s }; return typeof b === "string" ? b : JSON.stringify(b); } }
  class WebView { async loadURL(u) { this.u = u; throw new Error("abgebrochen"); } async loadHTML() {}
    async present() { const target = onLogin(new URL(this.u)); if (target) assert.equal(this.shouldAllowRequest({ url: target }), false); assert(this.shouldAllowRequest({ url: this.u })); } }
  const font = weight => size => ({ size, weight });
  const env = { Color, Size, Rect, Path, DrawContext, ListWidget, Alert, Request, WebView,
    Font: { systemFont: font(400), semiboldSystemFont: font(600), boldRoundedSystemFont: font(700) },
    Keychain: { contains: k => k in store, get: k => store[k], set: (k, v) => { store[k] = v; }, remove: k => { delete store[k]; } },
    Timer: { schedule: (ms, r, f) => setTimeout(f, 0) }, UUID: { string: () => "ABCD-1234-EFGH-5678" },
    Script: { setWidget: w => { widget = w; }, complete() {} }, config: { runsInWidget: !!family, widgetFamily: family }, console: { error() {} } };
  await new AsyncFunction(...Object.keys(env), code)(...Object.values(env));
  const texts = []; const walk = n => { if (n.text) texts.push(n.text); (n.kids || []).forEach(walk); };
  if (widget) walk(widget);
  return { calls, alerts, widget, store, all: texts.join(" | ") };
}

const html = n => {
  if (n.text) return `<div style="font:${n.font.weight} ${n.font.size}px/1.2 sans-serif;color:${n.textColor.h};white-space:nowrap">${n.text}</div>`;
  if (n.img) return `<div style="position:relative;flex:none;width:${n.img.size.width}px;height:${n.img.size.height}px">${n.img.s.map(([w, h, c]) => `<i style="position:absolute;left:0;width:${w}px;height:${h}px;border-radius:9px;background:${c}"></i>`).join("")}</div>`;
  if (n.spacer) return n.spacer === true ? `<div style="flex:1"></div>` : `<div style="flex:none;width:${n.spacer}px;height:${n.spacer}px"></div>`;
  return `<div style="display:flex;box-sizing:border-box;flex-direction:${n.v ? "column" : "row"};${n.center ? "align-items:center;" : ""}${n.size ? `width:${n.size.width}px;height:${n.size.height}px;` : n.v ? "align-self:stretch;" : "flex:1;"}">${n.kids.map(html).join("")}</div>`;
};
const frame = (w, a, b) => `<div style="display:flex;flex-direction:column;box-sizing:border-box;overflow:hidden;width:${a}px;height:${b}px;padding:14px;border-radius:24px;background:${w.backgroundColor.h}">${w.kids.map(html).join("")}</div>`;

const auth = (o = {}) => ({ [AUTH]: JSON.stringify({ clientId: "id", clientSecret: "geheim&=", accessToken: "a1", refreshToken: "r1", expiresAt: Date.now() + H, ...o }) });
const ok = records => () => [200, { records }];
const isToken = r => r.url.endsWith("/token");
const newTokens = [200, { access_token: "a2", refresh_token: "r2", expires_in: 3600 }];

(async () => {
  const shots = [];
  const show = (r, f) => shots.push(frame(r.widget, ...(f === "small" ? [158, 158] : [338, 158])), frame(r.widget, ...(f === "small" ? [141, 141] : [292, 141])));
  let r;
  for (const f of ["medium", "small"]) {
    r = await run({ store: auth(), family: f, api: ok([sleep(0, { nap: true, perf: 1 }), sleep(1, { perf: 40 }), sleep(0)]) });
    assert.match(r.all, /Schlaf · Heute \| 7h 42m \| 86 % Performance/); show(r, f);
  }
  // Neue Nacht noch ohne Auswertung, fehlende Performance
  r = await run({ store: auth(), family: "medium", api: ok([sleep(0, { score_state: "PENDING_SCORE" }), sleep(1)]) });
  assert.match(r.all, /Gestern.*Neue Nacht folgt/); show(r, "medium");
  r = await run({ store: auth(), family: "small", api: ok([sleep(0, { perf: null })]) });
  assert.doesNotMatch(r.all, /Performance/);
  r = await run({ store: auth(), family: "small", api: ok([]) });
  assert.match(r.all, /Noch keine Nacht/);

  // Abgelaufener Token wird erneuert und gespeichert
  r = await run({ store: auth({ expiresAt: 0 }), family: "medium", api: q => isToken(q) ? newTokens : q.headers.Authorization === "Bearer a2" ? ok([sleep(0)])() : [401, ""] });
  assert.match(r.calls[0].body, /grant_type=refresh_token&refresh_token=r1&scope=offline&client_id=id&client_secret=geheim%26%3D/);
  assert.equal(JSON.parse(r.store[AUTH]).refreshToken, "r2"); assert.match(r.all, /7h 42m/);
  // 401 trotz gültigem Ablaufdatum
  r = await run({ store: auth(), family: "medium", api: q => isToken(q) ? newTokens : q.headers.Authorization === "Bearer a2" ? ok([sleep(0)])() : [401, ""] });
  assert.equal(r.calls.length, 3); assert.match(r.all, /7h 42m/);
  // Zweites Widget war schneller
  const shared = auth({ expiresAt: 0 });
  r = await run({ store: shared, family: "medium", api: q => { if (!isToken(q)) return ok([sleep(0)])(); Object.assign(shared, auth({ accessToken: "a9", refreshToken: "r9" })); return [400, "{}"]; } });
  assert.equal(r.calls[1].headers.Authorization, "Bearer a9");

  // Fehler: gespeicherte Nacht bleibt sichtbar
  const cached = (await run({ store: auth(), family: "small", api: ok([sleep(0)]) })).store;
  r = await run({ store: cached, family: "medium", api: () => { throw new Error("offline"); } });
  assert.match(r.all, /7h 42m.*Stand /); show(r, "medium");
  r = await run({ store: { ...cached, ...auth({ expiresAt: 0 }) }, family: "small", api: () => [400, "{}"] });
  assert.match(r.all, /7h 42m.*Neu anmelden/); show(r, "small");
  r = await run({ store: auth(), family: "small", api: () => [500, "kaputt"] });
  assert.match(r.all, /Keine Verbindung/);
  r = await run({ family: "medium", api: () => assert.fail() });
  assert.match(r.all, /Nicht angemeldet/); show(r, "medium");

  // Anmeldung
  const api = q => isToken(q) ? newTokens : ok([sleep(0)])();
  const back = u => `${u.searchParams.get("redirect_uri")}?code=c%2F1&scope=offline&state=${u.searchParams.get("state")}`;
  r = await run({ api, fields: [" id ", "geheim"], onLogin: u => { assert.equal(u.searchParams.get("scope"), "offline read:sleep"); assert(u.searchParams.get("state").length >= 8); return back(u); } });
  assert.match(r.calls[0].body, /code=c%2F1/); assert.equal(JSON.parse(r.store[AUTH]).clientId, "id"); assert.match(r.all, /7h 42m/);
  r = await run({ api, fields: ["id", "geheim"], onLogin: u => back(u) + "falsch" });
  assert.equal(r.calls.length, 0); assert.match(r.alerts[1], /fehlgeschlagen/); assert(!(AUTH in r.store));
  r = await run({ api, fields: ["id", "geheim"], onLogin: () => null });
  assert.match(r.alerts[1], /nicht abgeschlossen/);
  r = await run({ store: cached, choices: [3], api });
  assert.deepEqual(Object.keys(r.store), []);

  if (process.argv[2]) fs.writeFileSync(path.join(process.argv[2], "vorschau.html"), `<meta charset=utf-8><body style="margin:16px;width:680px;display:flex;flex-wrap:wrap;gap:14px;background:#8a93a5">${shots.join("")}`);
  console.log("Alle Tests bestanden");
})().catch(e => { console.error(e); process.exit(1); });
