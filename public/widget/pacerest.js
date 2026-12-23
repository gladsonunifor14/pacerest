// PaceRest — widget para iPhone (Scriptable)
// 1. Cole este script no Scriptable e toque em ▶ uma vez para informar o código de acesso
//    (PaceRest → Perfil → Widget do iPhone).
// 2. Tela de início: adicione um widget do Scriptable e escolha este script.
//    Pequeno = prontidão · médio = prontidão + métricas · grande = painel do dia.
// 3. Tela bloqueada: widget do Scriptable circular, retangular ou de linha.
// 4. Outras telas: num widget pequeno, médio, retangular ou de linha, escreva no campo Parameter
//    provas (tempos previstos) ou carga (carga dos últimos 7 dias).
// O código fica nas Chaves (Keychain) do iPhone, nunca neste arquivo.

const API = 'https://pwasafhkurqlenbyrcmd.supabase.co/functions/v1/widget';
const APP = 'https://pacerest.netlify.app/';
const KEY = 'pacerest-widget-code';

const INK = new Color('#eef0ff');
const SOFT = new Color('#b9bde0');
const LEVEL = { good: new Color('#3ccf7e'), caution: new Color('#f2b84b'), bad: new Color('#ff6b61'), unknown: SOFT };
const TRACK = new Color('#34396b');
const BAR = new Color('#5059a8');
const TODAY = new Color('#ff7a45');

const fm = FileManager.local();
const CACHE = fm.joinPath(fm.documentsDirectory(), 'pacerest-widget.json');

// ── Dados ──────────────────────────────────────────────────────────────
async function load() {
  const code = Keychain.contains(KEY) ? Keychain.get(KEY) : null;
  if (!code) return { error: 'setup' };
  try {
    const req = new Request(API);
    req.headers = { Authorization: `Bearer ${code}` };
    req.timeoutInterval = 15;
    const data = await req.loadJSON();
    if (req.response.statusCode === 401) {
      if (fm.fileExists(CACHE)) fm.remove(CACHE);
      return { error: 'code' };
    }
    if (req.response.statusCode !== 200 || data.v !== 1) throw new Error('resposta inesperada');
    fm.writeString(CACHE, JSON.stringify({ at: Date.now(), data }));
    return { data, at: Date.now() };
  } catch (e) {
    if (fm.fileExists(CACHE)) return JSON.parse(fm.readString(CACHE));
    return { error: 'network' };
  }
}

const dash = (v, unit = '') => (v == null ? '—' : `${Math.round(v)}${unit}`);
const sleep = (min) => (min == null ? '—' : `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}`);
const km = (v) => String(v).replace('.', ',');
const longRun = (d) => (d.longRunKm == null ? null : `Longão até ${km(d.longRunKm)} km`);
const dayLetter = (iso) => 'DSTQQSS'[new Date(`${iso}T12:00:00`).getDay()];

// ── Desenho ────────────────────────────────────────────────────────────
function stroke(ctx, cx, cy, r, from, to, width, color) {
  const at = (deg) => new Point(cx + r * Math.cos((deg * Math.PI) / 180), cy + r * Math.sin((deg * Math.PI) / 180));
  const path = new Path();
  const steps = Math.max(2, Math.ceil(Math.abs(to - from) / 3));
  for (let i = 0; i <= steps; i++) {
    const p = at(from + ((to - from) * i) / steps);
    if (i === 0) path.move(p); else path.addLine(p);
  }
  ctx.addPath(path);
  ctx.setStrokeColor(color);
  ctx.setLineWidth(width);
  ctx.strokePath();
  ctx.setFillColor(color);
  for (const p of [at(from), at(to)]) ctx.fillEllipse(new Rect(p.x - width / 2, p.y - width / 2, width, width));
}

function canvas(w, h) {
  const ctx = new DrawContext();
  ctx.size = new Size(w, h);
  ctx.opaque = false;
  ctx.respectScreenScale = true;
  return ctx;
}

function label(ctx, text, font, color, rect) {
  ctx.setFont(font);
  ctx.setTextColor(color);
  ctx.setTextAlignedCenter();
  ctx.drawTextInRect(text, rect);
}

/** Semicírculo 0–100 com o índice no centro. */
function gauge(d) {
  const ctx = canvas(120, 68);
  stroke(ctx, 60, 60, 52, 180, 360, 11, TRACK);
  if (d.index != null) stroke(ctx, 60, 60, 52, 180, 180 + 1.8 * Math.max(2, d.index), 11, LEVEL[d.indexLevel]);
  label(ctx, dash(d.index), Font.boldSystemFont(34), INK, new Rect(0, 26, 120, 42));
  return ctx.getImage();
}

function ring(d) {
  const ctx = canvas(60, 60);
  stroke(ctx, 30, 30, 26, 0, 360, 6, new Color('#ffffff', 0.3));
  if (d.index != null) stroke(ctx, 30, 30, 26, -90, -90 + 3.6 * Math.max(2, d.index), 6, Color.white());
  label(ctx, dash(d.index), Font.boldSystemFont(20), Color.white(), new Rect(0, 18, 60, 26));
  return ctx.getImage();
}

function bars(d, w, h) {
  const ctx = canvas(w, h);
  const step = w / d.load7.length;
  const max = Math.max(1, ...d.load7.map((x) => x.load));
  d.load7.forEach((x, i) => {
    const bh = Math.max(3, (x.load / max) * (h - 20));
    const path = new Path();
    path.addRoundedRect(new Rect(i * step + 3, h - 18 - bh, step - 6, bh), 3, 3);
    ctx.addPath(path);
    ctx.setFillColor(x.day === d.asOf ? TODAY : BAR);
    ctx.fillPath();
    label(ctx, dayLetter(x.day), Font.systemFont(11), SOFT, new Rect(i * step, h - 15, step, 15));
  });
  return ctx.getImage();
}

function text(stack, value, font, color = INK) {
  const t = stack.addText(value);
  t.font = font;
  t.textColor = color;
  t.lineLimit = 1;
  t.minimumScaleFactor = 0.7;
  return t;
}

function centered(w, add) {
  const row = w.addStack();
  row.addSpacer();
  add(row);
  row.addSpacer();
}

function metric(row, name, value) {
  const col = row.addStack();
  col.layoutVertically();
  text(col, name, Font.systemFont(12), SOFT);
  col.addSpacer(2);
  text(col, value, Font.boldSystemFont(19));
}

function metrics(w, d) {
  const row = w.addStack();
  metric(row, 'VFC', dash(d.hrv, ' ms'));
  row.addSpacer();
  metric(row, 'FC repouso', dash(d.rhr, ' bpm'));
  row.addSpacer();
  metric(row, 'Sono', sleep(d.sleepMin));
}

/** Aviso só quando o dado é antigo: última noite não é a de hoje, ou sem conexão há mais de 12 h. */
function staleNote(d, at) {
  if (Date.now() - at > 12 * 3600e3) return 'Sem conexão';
  if (d.indexDay && d.indexDay !== d.asOf) return `Noite de ${d.indexDay.slice(8)}/${d.indexDay.slice(5, 7)}`;
  return null;
}

// ── Telas ──────────────────────────────────────────────────────────────
function small(w, d, at) {
  text(w, staleNote(d, at) ?? 'Recuperação', Font.semiboldSystemFont(13));
  w.addSpacer(6);
  centered(w, (r) => { const i = r.addImage(gauge(d)); i.imageSize = new Size(120, 68); });
  w.addSpacer(6);
  centered(w, (r) => text(r, d.verdict.text, Font.boldSystemFont(15), LEVEL[d.verdict.level]));
  w.addSpacer(1);
  centered(w, (r) => text(r, d.indexText, Font.systemFont(11), SOFT));
}

function medium(w, d, at) {
  const row = w.addStack();
  row.centerAlignContent();
  const left = row.addStack();
  left.layoutVertically();
  const i = left.addImage(gauge(d));
  i.imageSize = new Size(120, 68);
  row.addSpacer(18);
  const right = row.addStack();
  right.layoutVertically();
  text(right, d.verdict.text, Font.boldSystemFont(19), LEVEL[d.verdict.level]);
  right.addSpacer(3);
  text(right, staleNote(d, at) ?? d.indexText, Font.systemFont(12), SOFT);
  right.addSpacer(3);
  if (longRun(d)) text(right, longRun(d), Font.semiboldSystemFont(13));
  w.addSpacer(12);
  metrics(w, d);
}

function large(w, d, at) {
  const head = w.addStack();
  head.centerAlignContent();
  const left = head.addStack();
  left.layoutVertically();
  text(left, 'Hoje', Font.semiboldSystemFont(13), SOFT);
  left.addSpacer(2);
  text(left, d.verdict.text, Font.boldSystemFont(21), LEVEL[d.verdict.level]);
  left.addSpacer(2);
  text(left, staleNote(d, at) ?? d.indexText, Font.systemFont(12), SOFT);
  head.addSpacer();
  const g = head.addImage(gauge(d));
  g.imageSize = new Size(106, 60);
  w.addSpacer();
  metrics(w, d);
  w.addSpacer();
  text(w, 'Carga dos últimos 7 dias', Font.systemFont(12), SOFT);
  w.addSpacer(6);
  const width = Math.min(300, Device.screenSize().width - 90); // iPhones menores têm widget mais estreito
  const b = w.addImage(bars(d, width, 100));
  b.imageSize = new Size(width, 100);
  b.centerAlignImage();
  w.addSpacer();
  text(w, d.longRunKm == null ? d.loadText : `Próximo longão: até ${km(d.longRunKm)} km`, Font.semiboldSystemFont(15));
  if (d.longRunKm != null) { w.addSpacer(2); text(w, d.loadText, Font.systemFont(12), SOFT); }
}

const clock = (s) => {
  const h = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(mm).padStart(2, '0')}:${ss}` : `${mm}:${ss}`;
};
const pace = (r) => `${clock(Math.round(r.seconds / (r.meters / 1000)))} /km`;
const RACE = { '5k': '5 km', '10k': '10 km', '15k': '15 km', half: 'Meia', full: 'Maratona' };

/** Evolução em 30 dias; null quando não há com o que comparar. */
function trend(r) {
  if (r.deltaS == null) return null;
  if (r.deltaS === 0) return { text: 'Igual há 30 dias', short: 'Igual há 30 dias', color: SOFT };
  const s = Math.abs(r.deltaS);
  const diff = s < 60 ? `${s} s` : `${clock(s)} min`;
  const faster = r.deltaS < 0;
  return { text: `${diff} mais ${faster ? 'rápido' : 'lento'} em 30 dias`, short: `${faster ? '−' : '+'}${diff} em 30 dias`, color: faster ? LEVEL.good : LEVEL.caution };
}

function main10k(col, r, at, size, short) {
  text(col, Date.now() - at > 12 * 3600e3 ? '10 km · sem conexão' : '10 km hoje', Font.semiboldSystemFont(13));
  col.addSpacer(4);
  text(col, clock(r.seconds), Font.boldSystemFont(size), TODAY);
  col.addSpacer(2);
  text(col, pace(r), Font.systemFont(12), SOFT);
  const t = trend(r);
  if (t) { col.addSpacer(8); text(col, short ? t.short : t.text, Font.semiboldSystemFont(12), t.color); }
}

function racesSmall(w, d, at) {
  const r = d.races.find((x) => x.key === '10k');
  main10k(w, r, at, r.seconds < 3600 ? 36 : 29, true);
}

function racesMedium(w, d, at) {
  const row = w.addStack();
  row.centerAlignContent();
  const left = row.addStack();
  left.layoutVertically();
  main10k(left, d.races.find((r) => r.key === '10k'), at, 38, false);
  row.addSpacer();
  const right = row.addStack();
  right.layoutVertically();
  d.races.filter((r) => r.key !== '10k').forEach((r, i) => {
    if (i) right.addSpacer(9);
    const line = right.addStack();
    line.size = new Size(118, 18);
    line.centerAlignContent();
    text(line, RACE[r.key], Font.systemFont(12), SOFT);
    line.addSpacer();
    text(line, clock(r.seconds), Font.boldSystemFont(14));
  });
}

function racesRectangular(w, d) {
  const white = Color.white();
  const by = (k) => d.races.find((r) => r.key === k);
  text(w, `10 km · ${clock(by('10k').seconds)}`, Font.boldSystemFont(15), white);
  text(w, `5 km ${clock(by('5k').seconds)}`, Font.systemFont(13), white);
  text(w, `Meia ${clock(by('half').seconds)}`, Font.systemFont(13), white);
}

function racesInline(w, d) {
  w.addText(`10 km · ${clock(d.races.find((r) => r.key === '10k').seconds)}`);
}

const total7 = (d) => String(d.load7.reduce((s, x) => s + x.load, 0)).replace(/\B(?=(\d{3})+$)/g, '.');

/** Situação da carga a partir do texto do servidor ("Carga subindo rápido" → "Subindo rápido"). */
function loadStatus(d) {
  const short = d.loadText.replace(/^Carga:? /, '');
  const level = /subindo muito/.test(short) ? 'bad' : /subindo/.test(short) ? 'caution' : /estável/.test(short) ? 'good' : 'unknown';
  return { text: short[0].toUpperCase() + short.slice(1), color: LEVEL[level] };
}

function loadInfo(col, d, at) {
  text(col, Date.now() - at > 12 * 3600e3 ? 'Carga · sem conexão' : 'Carga em 7 dias', Font.semiboldSystemFont(13));
  col.addSpacer(4);
  text(col, total7(d), Font.boldSystemFont(34));
  col.addSpacer(2);
  const s = loadStatus(d);
  text(col, s.text, Font.semiboldSystemFont(12), s.color);
  if (d.longRunKm != null) {
    col.addSpacer(10);
    text(col, 'Próximo longão', Font.systemFont(12), SOFT);
    col.addSpacer(1);
    text(col, `até ${km(d.longRunKm)} km`, Font.boldSystemFont(14));
  }
}

function loadMedium(w, d, at) {
  const row = w.addStack();
  row.centerAlignContent();
  const left = row.addStack();
  left.layoutVertically();
  loadInfo(left, d, at);
  row.addSpacer();
  const width = Math.min(150, Device.screenSize().width - 235); // iPhones menores têm widget mais estreito
  const b = row.addImage(bars(d, width, 118));
  b.imageSize = new Size(width, 118);
}

function loadRectangular(w, d) {
  const white = Color.white();
  text(w, `Carga 7 dias · ${total7(d)}`, Font.boldSystemFont(15), white);
  text(w, loadStatus(d).text, Font.systemFont(13), white);
  if (longRun(d)) text(w, longRun(d), Font.systemFont(13), white);
}

function loadInline(w, d) {
  w.addText(d.loadText); // sem o total: a linha da tela bloqueada é curta
}

function lockCircular(w, d) {
  w.addAccessoryWidgetBackground = true;
  const i = w.addImage(ring(d));
  i.centerAlignImage();
}

function lockRectangular(w, d, at) {
  const white = Color.white();
  text(w, d.verdict.text, Font.boldSystemFont(15), white);
  text(w, staleNote(d, at) ?? `VFC ${dash(d.hrv)} · FC ${dash(d.rhr)}`, Font.systemFont(13), white);
  text(w, longRun(d) ?? d.indexText, Font.systemFont(13), white);
}

function lockInline(w, d) {
  w.addText(`${d.verdict.text}${d.index == null ? '' : ` · ${d.index}`}`);
}

const MESSAGE = {
  setup: ['Falta o código', 'Abra o script no Scriptable.'],
  code: ['Código inválido', 'Gere outro no PaceRest e abra o script.'],
  network: ['Sem conexão', 'Tentamos de novo em breve.'],
  races: ['Sem previsão', 'Falta VO2máx ou um treino forte recente.'],
};

// Telas escolhidas pelo campo Parameter. Nos tamanhos que faltam, vale a tela padrão: o círculo da
// tela bloqueada mostra a recuperação, e o painel grande já inclui a carga.
const VIEWS = [
  { match: /prova/i, page: 'provas', screens: { small: racesSmall, medium: racesMedium, large: racesMedium, extraLarge: racesMedium, accessoryRectangular: racesRectangular, accessoryInline: racesInline } },
  { match: /carga/i, page: 'treino', screens: { small: loadInfo, medium: loadMedium, accessoryRectangular: loadRectangular, accessoryInline: loadInline } },
];

function build(family, r, param) {
  const view = VIEWS.find((v) => v.match.test(param ?? '') && family in v.screens);
  if (view?.page === 'provas' && r.data && !r.data.races?.length) r = { error: 'races' };
  const w = new ListWidget();
  const lock = family.startsWith('accessory');
  w.url = APP + (view ? view.page : family === 'large' || family === 'extraLarge' ? 'inicio' : 'recovery');
  // O iOS decide o momento exato; pedimos nova leitura em 1 h (15 min se falhou).
  w.refreshAfterDate = new Date(Date.now() + (r.error || Date.now() - r.at > 60e3 ? 15 : 60) * 60e3);
  if (!lock) { w.backgroundColor = new Color('#151838'); w.setPadding(16, 18, 16, 18); }
  if (r.error) {
    const [title, body] = MESSAGE[r.error];
    if (family === 'accessoryInline') w.addText(title);
    else if (family === 'accessoryCircular') w.addText('—').centerAlignText();
    else {
      text(w, title, Font.boldSystemFont(15), lock ? Color.white() : INK);
      w.addSpacer(3);
      const t = text(w, body, Font.systemFont(12), lock ? Color.white() : SOFT);
      t.lineLimit = 3;
    }
    return w;
  }
  const screens = { small, medium, large, extraLarge: large, accessoryCircular: lockCircular, accessoryRectangular: lockRectangular, accessoryInline: lockInline };
  ((view?.screens ?? screens)[family] ?? small)(w, r.data, r.at);
  return w;
}

// ── Configuração (ao tocar em ▶ no app) ────────────────────────────────
async function askCode() {
  const a = new Alert();
  a.title = 'Código do PaceRest';
  a.message = 'Gere em PaceRest → Perfil → Widget do iPhone e cole aqui.';
  a.addSecureTextField('prw_…');
  a.addAction('Salvar');
  a.addCancelAction('Cancelar');
  if ((await a.presentAlert()) === -1) return false;
  const code = a.textFieldValue(0).trim();
  if (!code) return false;
  Keychain.set(KEY, code);
  if (fm.fileExists(CACHE)) fm.remove(CACHE);
  return true;
}

async function main() {
  if (config.runsInWidget || config.runsInAccessoryWidget) {
    Script.setWidget(build(config.widgetFamily ?? 'small', await load(), args.widgetParameter));
    return;
  }
  if (!Keychain.contains(KEY) && !(await askCode())) return;
  let r = await load();
  while (r.error === 'code') {
    Keychain.remove(KEY);
    if (!(await askCode())) return;
    r = await load();
  }
  const menu = new Alert();
  menu.title = r.error ? 'Sem conexão' : 'PaceRest conectado';
  menu.message = r.error ? 'O código foi salvo. Confira a internet e tente de novo.' : 'Agora adicione o widget do Scriptable à tela de início ou à tela bloqueada e escolha este script.';
  menu.addAction('Ver pequeno');
  menu.addAction('Ver médio');
  menu.addAction('Ver grande');
  menu.addAction('Ver provas');
  menu.addAction('Ver carga');
  menu.addAction('Trocar o código');
  menu.addCancelAction('Fechar');
  const pick = await menu.presentSheet();
  if (pick === 0) await build('small', r).presentSmall();
  if (pick === 1) await build('medium', r).presentMedium();
  if (pick === 2) await build('large', r).presentLarge();
  if (pick === 3) await build('medium', r, 'provas').presentMedium();
  if (pick === 4) await build('medium', r, 'carga').presentMedium();
  if (pick === 5) await askCode();
}

await main();
Script.complete();
