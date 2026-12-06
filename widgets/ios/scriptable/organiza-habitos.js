// ============================================================================
// OrganizApp — Widget 3: Marcar Hábito como Realizado (Scriptable iOS)
// Al tocar cualquier hábito se dispara el Atajo de iOS para marcarlo en 1 toque.
// ============================================================================

const API_BASE_URL = "https://organizapp.nsarmiento.workers.dev";
const WIDGET_TOKEN = "PEGA_AQUI_TU_WIDGET_TOKEN";
const HABIT_SHORTCUT_NAME = "Organiza Marcar Habito";
const DEFAULT_TZ = "America/Santiago";
const CACHE_FILE = "organiza_habits_today_cache_v1.json";

const C_BG = Color.dynamic(new Color("#F5F5F7"), new Color("#0E1015"));
const C_SURFACE = Color.dynamic(new Color("#FFFFFF"), new Color("#161921"));
const C_TRACK = Color.dynamic(new Color("#E5E7EB"), new Color("#252A35"));
const C_TEXT = Color.dynamic(new Color("#111318"), new Color("#F5F7FA"));
const C_SUB = Color.dynamic(new Color("#5F6673"), new Color("#9BA3B0"));
const C_CORAL = new Color("#FA6B6B");
const C_EMERALD = new Color("#059669");
const C_AMBER = new Color("#D99B26");
const C_WHITE = new Color("#FFFFFF");

function resolveTimezone() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && tz.includes("/")) return tz;
  } catch (_) {}
  return DEFAULT_TZ;
}

function getCachePath() {
  const fm = FileManager.local();
  return fm.joinPath(fm.documentsDirectory(), CACHE_FILE);
}

function readCache() {
  try {
    const fm = FileManager.local();
    const path = getCachePath();
    if (fm.fileExists(path)) {
      return JSON.parse(fm.readString(path));
    }
  } catch (_) {}
  return null;
}

function writeCache(data) {
  try {
    const fm = FileManager.local();
    fm.writeString(getCachePath(), JSON.stringify(data));
  } catch (_) {}
}

async function loadHabitsToday() {
  const tz = resolveTimezone();
  const url = API_BASE_URL + "/api/widgets/habits/today?tz=" + encodeURIComponent(tz);
  try {
    const req = new Request(url);
    req.method = "GET";
    req.timeoutInterval = 10;
    req.headers = {
      Authorization: "Bearer " + WIDGET_TOKEN,
      Accept: "application/json",
    };
    const json = await req.loadJSON();
    if (json && json.ok && Array.isArray(json.habits)) {
      writeCache(json);
      return { data: json, fromCache: false, error: null };
    }
    const cached = readCache();
    return {
      data: cached,
      fromCache: Boolean(cached),
      error: (json && json.error) || "Respuesta inválida",
    };
  } catch (err) {
    const cached = readCache();
    return {
      data: cached,
      fromCache: Boolean(cached),
      error: cached ? null : String(err && err.message ? err.message : err),
    };
  }
}

function buildShortcutUrl(habitId) {
  const base =
    "shortcuts://run-shortcut?name=" + encodeURIComponent(HABIT_SHORTCUT_NAME);
  if (!habitId) return base;
  return base + "&input=text&text=" + encodeURIComponent(habitId);
}

function renderProgressBarImage(percent, width, height) {
  const ctx = new DrawContext();
  ctx.size = new Size(width, height);
  ctx.opaque = false;
  ctx.respectScreenScale = true;

  const trackPath = new Path();
  trackPath.addRoundedRect(new Rect(0, 0, width, height), height / 2, height / 2);
  ctx.setFillColor(C_TRACK);
  ctx.addPath(trackPath);
  ctx.fillPath();

  const clamped = Math.max(0, Math.min(100, percent || 0));
  if (clamped > 0) {
    const fillW = Math.max(height, Math.round((width * clamped) / 100));
    const fillPath = new Path();
    fillPath.addRoundedRect(new Rect(0, 0, fillW, height), height / 2, height / 2);
    ctx.setFillColor(clamped >= 100 ? C_EMERALD : C_CORAL);
    ctx.addPath(fillPath);
    ctx.fillPath();
  }

  return ctx.getImage();
}

function buildErrorWidget(message) {
  const w = new ListWidget();
  w.backgroundColor = C_BG;
  w.setPadding(14, 14, 14, 14);
  const title = w.addText("OrganizApp · Hábitos");
  title.font = Font.boldSystemFont(14);
  title.textColor = C_EMERALD;
  w.addSpacer(6);
  const body = w.addText(
    WIDGET_TOKEN.includes("PEGA_AQUI")
      ? "Configura tu WIDGET_TOKEN en OrganizApp → Cuenta → Widgets iPhone."
      : "No se pudo cargar hábitos: " + message
  );
  body.font = Font.systemFont(12);
  body.textColor = C_SUB;
  return w;
}

function addHabitRow(parent, habit, compact) {
  const row = parent.addStack();
  row.layoutHorizontally();
  row.centerAlignContent();
  row.setPadding(compact ? 4 : 6, 8, compact ? 4 : 6, 8);
  row.cornerRadius = 10;
  row.backgroundColor = C_SURFACE;
  row.spacing = 7;
  row.url = buildShortcutUrl(habit.id);

  const badge = row.addStack();
  badge.size = new Size(18, 18);
  badge.cornerRadius = 9;
  badge.centerAlignContent();
  badge.backgroundColor = habit.completedToday
    ? C_EMERALD
    : new Color("#FA6B6B", 0.16);
  badge.addSpacer();
  const mark = badge.addText(habit.completedToday ? "✓" : "○");
  mark.font = Font.boldSystemFont(11);
  mark.textColor = habit.completedToday ? C_WHITE : C_CORAL;
  badge.addSpacer();

  const title = row.addText(habit.title);
  title.font = Font.semiboldSystemFont(compact ? 11.5 : 12.5);
  title.textColor = habit.completedToday ? C_SUB : C_TEXT;
  title.lineLimit = 1;

  if (habit.habitType === "quantitative") {
    const qty = row.addText(habit.activeCount + "/" + habit.targetPerDay);
    qty.font = Font.boldSystemFont(10);
    qty.textColor = habit.completedToday ? C_EMERALD : C_CORAL;
  }

  row.addSpacer();

  if (habit.streak > 0) {
    const st = row.addText("🔥 " + habit.streak + "d");
    st.font = Font.boldSystemFont(10);
    st.textColor = habit.completedToday ? C_EMERALD : C_AMBER;
  }
}

function buildWidget(data, fromCache) {
  const family = config.widgetFamily || "medium";
  const isSmall = family === "small";
  const isLarge = family === "large";

  const w = new ListWidget();
  w.backgroundColor = C_BG;
  w.setPadding(12, 13, 12, 13);
  w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);
  if (isSmall) {
    w.url = buildShortcutUrl(null);
  }

  const header = w.addStack();
  header.layoutHorizontally();
  header.centerAlignContent();

  const title = header.addText(isSmall ? "HÁBITOS" : "HÁBITOS HOY");
  title.font = Font.heavySystemFont(10.5);
  title.textColor = data.percent >= 100 ? C_EMERALD : C_CORAL;

  header.addSpacer();

  const pill = header.addStack();
  pill.setPadding(2, 7, 2, 7);
  pill.cornerRadius = 8;
  pill.backgroundColor =
    data.percent >= 100 ? new Color("#059669", 0.2) : C_SURFACE;
  const countTxt = pill.addText(
    data.completedCount +
      "/" +
      data.totalScheduled +
      (isSmall ? "" : " · " + data.percent + "%") +
      (fromCache && !isSmall ? " · caché" : "")
  );
  countTxt.font = Font.boldSystemFont(10);
  countTxt.textColor = data.percent >= 100 ? C_EMERALD : C_TEXT;

  w.addSpacer(6);

  const barW = isSmall ? 130 : 300;
  const barImg = w.addImage(renderProgressBarImage(data.percent, barW, 6));
  barImg.imageSize = new Size(barW, 6);

  w.addSpacer(8);

  const list = data.habits || [];
  if (list.length === 0) {
    const empty = w.addText("No tienes hábitos programados para hoy.");
    empty.font = Font.mediumSystemFont(11.5);
    empty.textColor = C_SUB;
    w.addSpacer();
    return w;
  }

  const maxRows = isSmall ? 2 : isLarge ? 8 : 3;
  const visible = list.slice(0, maxRows);
  for (let i = 0; i < visible.length; i++) {
    addHabitRow(w, visible[i], !isLarge);
    if (i < visible.length - 1) w.addSpacer(isLarge ? 5 : 4);
  }

  if (list.length > maxRows) {
    w.addSpacer(4);
    const more = w.addText("+" + (list.length - maxRows) + " más · toca para abrir");
    more.font = Font.mediumSystemFont(9.5);
    more.textColor = C_SUB;
    more.url = (data.appUrl || API_BASE_URL) + "/habits";
  }

  w.addSpacer();
  return w;
}

async function main() {
  const { data, fromCache, error } = await loadHabitsToday();
  const widget = data
    ? buildWidget(data, fromCache)
    : buildErrorWidget(error || "Sin conexión");

  if (config.runsInWidget) {
    Script.setWidget(widget);
  } else {
    await widget.presentMedium();
  }
  Script.complete();
}

await main();
