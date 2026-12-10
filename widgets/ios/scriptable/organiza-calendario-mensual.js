// ============================================================================
// OrganizApp — Widget 1: Vista Mensual Calendario (Scriptable iOS)
// Tamaños recomendados: Grande (grilla mensual + agenda de hoy) o Mediano.
// ============================================================================

const API_BASE_URL = "https://organizapp.nsarmiento.workers.dev";
const WIDGET_TOKEN = "PEGA_AQUI_TU_WIDGET_TOKEN";
const DEFAULT_TZ = "America/Santiago";
const CACHE_FILE = "organiza_calendar_month_cache_v1.json";

const WEEKDAYS = ["L", "M", "X", "J", "V", "S", "D"];

// Paleta Titanium Dark / Light + Rojo Coral (#FA6B6B)
const C_BG = Color.dynamic(new Color("#F5F5F7"), new Color("#0E1015"));
const C_SURFACE = Color.dynamic(new Color("#FFFFFF"), new Color("#161921"));
const C_TEXT = Color.dynamic(new Color("#111318"), new Color("#F5F7FA"));
const C_SUB = Color.dynamic(new Color("#5F6673"), new Color("#9BA3B0"));
const C_MUTED = Color.dynamic(new Color("#B2B8C2"), new Color("#4B5260"));
const C_DIVIDER = Color.dynamic(new Color("#E5E7EB"), new Color("#252A35"));
const C_CORAL = new Color("#FA6B6B");
const C_HOLIDAY = Color.dynamic(new Color("#DC2626"), new Color("#FB7185"));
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

async function loadMonthData() {
  const tz = resolveTimezone();
  const url = API_BASE_URL + "/api/widgets/calendar-month?tz=" + encodeURIComponent(tz);
  try {
    const req = new Request(url);
    req.method = "GET";
    req.timeoutInterval = 10;
    req.headers = {
      Authorization: "Bearer " + WIDGET_TOKEN,
      Accept: "application/json",
    };
    const json = await req.loadJSON();
    if (json && json.ok && Array.isArray(json.days)) {
      writeCache(json);
      return { data: json, fromCache: false, error: null };
    }
    const cached = readCache();
    return {
      data: cached,
      fromCache: Boolean(cached),
      error: (json && json.error) || "Respuesta inválida del servidor",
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

function safeHexColor(hex, alpha) {
  try {
    const clean = String(hex || "#FA6B6B").replace("#", "");
    if (/^[0-9a-fA-F]{6}$/.test(clean)) {
      return typeof alpha === "number"
        ? new Color("#" + clean, alpha)
        : new Color("#" + clean);
    }
  } catch (_) {}
  return typeof alpha === "number" ? new Color("#FA6B6B", alpha) : C_CORAL;
}

function buildErrorWidget(message) {
  const w = new ListWidget();
  w.backgroundColor = C_BG;
  w.setPadding(16, 16, 16, 16);
  const title = w.addText("OrganizApp · Calendario");
  title.font = Font.boldSystemFont(14);
  title.textColor = C_CORAL;
  w.addSpacer(6);
  const body = w.addText(
    WIDGET_TOKEN.includes("PEGA_AQUI")
      ? "Configura tu WIDGET_TOKEN en OrganizApp → Cuenta → Widgets iPhone."
      : "No se pudo cargar el calendario: " + message
  );
  body.font = Font.systemFont(12);
  body.textColor = C_SUB;
  return w;
}

function addDotsRow(parent, dotColors, dotSize) {
  const row = parent.addStack();
  row.layoutHorizontally();
  row.centerAlignContent();
  row.spacing = 2;
  const list = (dotColors || []).slice(0, 3);
  if (list.length === 0) {
    const empty = row.addText(" ");
    empty.font = Font.systemFont(dotSize);
    return;
  }
  for (const hex of list) {
    const dot = row.addText("●");
    dot.font = Font.systemFont(dotSize);
    dot.textColor = safeHexColor(hex);
  }
}

function resolveShiftInitial(shift) {
  if (!shift) return "";
  if (shift.initial && String(shift.initial).trim()) {
    return String(shift.initial).trim().slice(0, 1).toUpperCase();
  }
  if (shift.kind === "rest") return "L";
  const cleaned = String(shift.label || "")
    .replace(/^Turno\s+/i, "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
  if (cleaned.startsWith("manana") || cleaned === "am") return "M";
  if (cleaned.startsWith("tarde") || cleaned === "pm") return "T";
  if (cleaned.startsWith("noche") || cleaned.startsWith("nocturno")) return "N";
  if (cleaned.startsWith("libre") || cleaned.startsWith("descanso")) return "L";
  const m = cleaned.match(/[a-z0-9]/i);
  return m && m[0] ? m[0].toUpperCase() : "T";
}

function addDayCell(rowStack, cell, cellW, cellH, compact) {
  const box = rowStack.addStack();
  box.layoutVertically();
  box.centerAlignContent();
  box.size = new Size(cellW, cellH);
  box.cornerRadius = compact ? 6 : 8;

  const isHoliday = Boolean(cell.holiday);
  const shiftInitial = resolveShiftInitial(cell.shift);
  const isSmallCell = cellW < 21;

  if (cell.isToday) {
    box.backgroundColor = C_CORAL;
  } else if (cell.shift && cell.shift.color) {
    box.backgroundColor = safeHexColor(cell.shift.color, 0.22);
  } else if (isHoliday) {
    box.backgroundColor = new Color("#EF4444", 0.14);
  }

  if (cell.counts && cell.counts.hasDeadline && !cell.isToday) {
    box.borderColor = C_CORAL;
    box.borderWidth = 1.25;
  }

  box.addSpacer(compact ? 1 : 2);

  const numRow = box.addStack();
  numRow.layoutHorizontally();
  numRow.centerAlignContent();
  numRow.spacing = compact ? 1.5 : 2.5;
  numRow.addSpacer();

  const numText = numRow.addText(String(cell.dayNumber));
  numText.font = cell.isToday
    ? Font.boldSystemFont(compact ? (isSmallCell ? 8.5 : 9) : 11)
    : Font.semiboldSystemFont(compact ? (isSmallCell ? 8.5 : 9) : 10.5);
  numText.textColor = cell.isToday
    ? C_WHITE
    : isHoliday && cell.inCurrentMonth
      ? C_HOLIDAY
      : cell.inCurrentMonth
        ? C_TEXT
        : C_MUTED;
  numText.lineLimit = 1;

  if (shiftInitial && !isSmallCell) {
    if (!compact) {
      const shBadge = numRow.addStack();
      shBadge.setPadding(0, 3, 0, 3);
      shBadge.cornerRadius = 3.5;
      shBadge.backgroundColor = cell.isToday
        ? new Color("#FFFFFF", 0.28)
        : safeHexColor(cell.shift.color, 0.9);
      const shTxt = shBadge.addText(shiftInitial);
      shTxt.font = Font.heavySystemFont(8);
      shTxt.textColor = C_WHITE;
      shTxt.lineLimit = 1;
    } else {
      const shTxt = numRow.addText(shiftInitial);
      shTxt.font = Font.heavySystemFont(7.5);
      shTxt.textColor = cell.isToday
        ? new Color("#FFFFFF", 0.92)
        : safeHexColor(cell.shift.color);
      shTxt.lineLimit = 1;
    }
  }

  numRow.addSpacer();

  if (!compact) {
    box.addSpacer(1);
    const dotsWrap = box.addStack();
    dotsWrap.layoutHorizontally();
    dotsWrap.addSpacer();
    const colors = cell.isToday
      ? (cell.dotColors || []).map(() => "#FFFFFF")
      : cell.dotColors || [];
    addDotsRow(dotsWrap, colors, 4.5);
    dotsWrap.addSpacer();
  } else if (isSmallCell && shiftInitial) {
    const subWrap = box.addStack();
    subWrap.layoutHorizontally();
    subWrap.centerAlignContent();
    subWrap.spacing = 1;
    subWrap.addSpacer();
    const shTxt = subWrap.addText(shiftInitial);
    shTxt.font = Font.heavySystemFont(7);
    shTxt.textColor = cell.isToday
      ? C_WHITE
      : safeHexColor(cell.shift.color);
    shTxt.lineLimit = 1;
    if (cell.dotColors && cell.dotColors.length > 0) {
      const dot = subWrap.addText("●");
      dot.font = Font.systemFont(3.5);
      dot.textColor = cell.isToday ? C_WHITE : safeHexColor(cell.dotColors[0]);
    }
    subWrap.addSpacer();
  } else {
    const dotsWrap = box.addStack();
    dotsWrap.layoutHorizontally();
    dotsWrap.addSpacer();
    const colors = cell.isToday
      ? (cell.dotColors || []).slice(0, 2).map(() => "#FFFFFF")
      : (cell.dotColors || []).slice(0, 2);
    addDotsRow(dotsWrap, colors, 3.5);
    dotsWrap.addSpacer();
  }

  box.addSpacer();
}

function addAgendaRow(parent, item, compact) {
  const row = parent.addStack();
  row.layoutHorizontally();
  row.centerAlignContent();
  row.spacing = 5;

  const badgeText =
    item.kind === "university"
      ? item.isDeadline
        ? "◆"
        : "●"
      : item.kind === "reminder"
        ? "○"
        : "▪";
  const dot = row.addText(badgeText);
  dot.font = Font.boldSystemFont(compact ? 8.5 : 9.5);
  dot.textColor = item.isDeadline ? C_CORAL : safeHexColor(item.color);

  const titleLabel =
    item.kind === "university" && item.courseName && !compact
      ? item.courseName + ": " + item.title
      : item.title;
  const title = row.addText(titleLabel);
  title.font = item.isDeadline
    ? Font.boldSystemFont(compact ? 10 : 11)
    : Font.mediumSystemFont(compact ? 10 : 11);
  title.textColor = C_TEXT;
  title.lineLimit = 1;

  row.addSpacer();

  const meta = item.isDeadline
    ? "Cierre"
    : item.time
      ? item.time
      : item.kind === "university"
        ? "U"
        : "Día";
  const pill = row.addStack();
  pill.setPadding(1, 5, 1, 5);
  pill.cornerRadius = 5;
  pill.backgroundColor = item.isDeadline
    ? C_CORAL
    : safeHexColor(item.color, 0.18);

  const metaText = pill.addText(meta);
  metaText.font = Font.boldSystemFont(compact ? 8 : 9);
  metaText.textColor = item.isDeadline ? C_WHITE : safeHexColor(item.color);
  metaText.lineLimit = 1;
}

function buildLargeWidget(data, fromCache) {
  const w = new ListWidget();
  w.backgroundColor = C_BG;
  w.setPadding(12, 12, 10, 12);
  w.url = (data.appUrl || API_BASE_URL) + "/calendar";
  w.refreshAfterDate = new Date(Date.now() + 30 * 60 * 1000);

  const header = w.addStack();
  header.layoutHorizontally();
  header.centerAlignContent();

  const title = header.addText(data.monthLabel || "Calendario");
  title.font = Font.boldSystemFont(15);
  title.textColor = C_TEXT;

  header.addSpacer();

  const s = data.summary || {};
  const parts = [];
  if (s.universityEvaluations > 0) parts.push(s.universityEvaluations + " U");
  if (s.reminders > 0) parts.push(s.reminders + " avisos");
  if (s.shifts > 0) parts.push(s.shifts + " turnos");
  if (fromCache) parts.push("caché");

  const summaryPill = header.addStack();
  summaryPill.setPadding(3, 8, 3, 8);
  summaryPill.cornerRadius = 9;
  summaryPill.backgroundColor = C_SURFACE;
  const sumTxt = summaryPill.addText(parts.join(" · ") || "Al día");
  sumTxt.font = Font.semiboldSystemFont(9.5);
  sumTxt.textColor = C_SUB;

  w.addSpacer(6);

  const cellW = 41;
  const weekHead = w.addStack();
  weekHead.layoutHorizontally();
  weekHead.spacing = 3;
  for (let i = 0; i < 7; i++) {
    const col = weekHead.addStack();
    col.size = new Size(cellW, 13);
    col.addSpacer();
    const lbl = col.addText(WEEKDAYS[i]);
    lbl.font = Font.boldSystemFont(9.5);
    lbl.textColor = i >= 5 ? C_MUTED : C_SUB;
    col.addSpacer();
  }

  w.addSpacer(3);

  const days = data.days || [];
  for (let r = 0; r < 6; r++) {
    const row = w.addStack();
    row.layoutHorizontally();
    row.spacing = 3;
    for (let c = 0; c < 7; c++) {
      const cell = days[r * 7 + c];
      if (cell) {
        addDayCell(row, cell, cellW, 30, false);
      }
    }
    if (r < 5) w.addSpacer(2);
  }

  w.addSpacer(6);

  const div = w.addStack();
  div.backgroundColor = C_DIVIDER;
  div.size = new Size(305, 1);

  w.addSpacer(6);

  const todayAgenda = data.todayAgenda || { shift: null, holiday: null, items: [] };
  const todayHead = w.addStack();
  todayHead.layoutHorizontally();
  todayHead.centerAlignContent();
  const hoyLbl = todayHead.addText("HOY");
  hoyLbl.font = Font.heavySystemFont(9.5);
  hoyLbl.textColor = C_CORAL;
  todayHead.addSpacer(6);

  if (todayAgenda.shift) {
    const shInit = resolveShiftInitial(todayAgenda.shift);
    const shPill = todayHead.addStack();
    shPill.setPadding(1, 6, 1, 6);
    shPill.cornerRadius = 6;
    shPill.backgroundColor = safeHexColor(todayAgenda.shift.color, 0.22);
    const shTxt = shPill.addText(
      todayAgenda.shift.kind === "rest"
        ? shInit + " · Día Libre"
        : shInit +
            " · " +
            todayAgenda.shift.label +
            " " +
            todayAgenda.shift.startTime +
            "–" +
            todayAgenda.shift.endTime
    );
    shTxt.font = Font.boldSystemFont(9);
    shTxt.textColor = safeHexColor(todayAgenda.shift.color);
    shTxt.lineLimit = 1;
  }

  if (todayAgenda.holiday) {
    todayHead.addSpacer(4);
    const holPill = todayHead.addStack();
    holPill.setPadding(1, 6, 1, 6);
    holPill.cornerRadius = 6;
    holPill.backgroundColor = new Color("#EF4444", 0.18);
    const holTxt = holPill.addText(todayAgenda.holiday.shortName || "Feriado CL");
    holTxt.font = Font.boldSystemFont(8.5);
    holTxt.textColor = C_HOLIDAY;
    holTxt.lineLimit = 1;
  }
  todayHead.addSpacer();

  w.addSpacer(4);

  const items = (todayAgenda.items || []).slice(0, 3);
  if (items.length === 0) {
    const empty = w.addText("Sin eventos ni recordatorios pendientes hoy");
    empty.font = Font.mediumSystemFont(10.5);
    empty.textColor = C_SUB;
  } else {
    for (let i = 0; i < items.length; i++) {
      addAgendaRow(w, items[i], false);
      if (i < items.length - 1) w.addSpacer(3);
    }
  }

  return w;
}

function buildMediumWidget(data, fromCache) {
  const w = new ListWidget();
  w.backgroundColor = C_BG;
  w.setPadding(10, 12, 10, 12);
  w.url = (data.appUrl || API_BASE_URL) + "/calendar";
  w.refreshAfterDate = new Date(Date.now() + 30 * 60 * 1000);

  const main = w.addStack();
  main.layoutHorizontally();
  main.spacing = 10;

  const left = main.addStack();
  left.layoutVertically();
  left.size = new Size(176, 134);

  const mTitle = left.addText(data.monthLabel || "Calendario");
  mTitle.font = Font.boldSystemFont(11.5);
  mTitle.textColor = C_TEXT;
  mTitle.lineLimit = 1;
  left.addSpacer(3);

  const cellW = 23;
  const wk = left.addStack();
  wk.layoutHorizontally();
  wk.spacing = 2;
  for (let i = 0; i < 7; i++) {
    const col = wk.addStack();
    col.size = new Size(cellW, 10);
    col.addSpacer();
    const l = col.addText(WEEKDAYS[i]);
    l.font = Font.boldSystemFont(8);
    l.textColor = i >= 5 ? C_MUTED : C_SUB;
    col.addSpacer();
  }
  left.addSpacer(2);

  const days = data.days || [];
  for (let r = 0; r < 6; r++) {
    const row = left.addStack();
    row.layoutHorizontally();
    row.spacing = 2;
    for (let c = 0; c < 7; c++) {
      const cell = days[r * 7 + c];
      if (cell) {
        addDayCell(row, cell, cellW, 16.5, true);
      }
    }
    if (r < 5) left.addSpacer(1);
  }

  const vDiv = main.addStack();
  vDiv.backgroundColor = C_DIVIDER;
  vDiv.size = new Size(1, 130);

  const right = main.addStack();
  right.layoutVertically();

  const rHead = right.addStack();
  rHead.layoutHorizontally();
  const hoyLbl = rHead.addText(fromCache ? "HOY · CACHÉ" : "HOY");
  hoyLbl.font = Font.heavySystemFont(9.5);
  hoyLbl.textColor = C_CORAL;
  rHead.addSpacer();

  const todayAgenda = data.todayAgenda || { shift: null, holiday: null, items: [] };
  if (todayAgenda.shift) {
    const shInit = resolveShiftInitial(todayAgenda.shift);
    right.addSpacer(3);
    const shPill = right.addStack();
    shPill.setPadding(2, 6, 2, 6);
    shPill.cornerRadius = 6;
    shPill.backgroundColor = safeHexColor(todayAgenda.shift.color, 0.22);
    const shTxt = shPill.addText(
      todayAgenda.shift.kind === "rest"
        ? shInit + " · Día Libre"
        : shInit + " · " + todayAgenda.shift.label
    );
    shTxt.font = Font.boldSystemFont(9);
    shTxt.textColor = safeHexColor(todayAgenda.shift.color);
    shTxt.lineLimit = 1;
  }

  if (todayAgenda.holiday) {
    right.addSpacer(3);
    const holPill = right.addStack();
    holPill.setPadding(2, 6, 2, 6);
    holPill.cornerRadius = 6;
    holPill.backgroundColor = new Color("#EF4444", 0.18);
    const holTxt = holPill.addText(
      "Feriado · " + (todayAgenda.holiday.shortName || "CL")
    );
    holTxt.font = Font.boldSystemFont(8.5);
    holTxt.textColor = C_HOLIDAY;
    holTxt.lineLimit = 1;
  }

  right.addSpacer(5);
  const items = (todayAgenda.items || []).slice(0, 4);
  if (items.length === 0) {
    const empty = right.addText("Sin eventos hoy");
    empty.font = Font.mediumSystemFont(10.5);
    empty.textColor = C_SUB;
  } else {
    for (let i = 0; i < items.length; i++) {
      addAgendaRow(right, items[i], true);
      if (i < items.length - 1) right.addSpacer(4);
    }
  }
  right.addSpacer();

  return w;
}

function buildSmallWidget(data) {
  const w = new ListWidget();
  w.backgroundColor = C_BG;
  w.setPadding(10, 10, 10, 10);
  w.url = (data.appUrl || API_BASE_URL) + "/calendar";
  w.refreshAfterDate = new Date(Date.now() + 30 * 60 * 1000);

  const mTitle = w.addText(data.monthLabel || "Calendario");
  mTitle.font = Font.boldSystemFont(11);
  mTitle.textColor = C_CORAL;
  mTitle.lineLimit = 1;
  w.addSpacer(4);

  const cellW = 18;
  const wk = w.addStack();
  wk.layoutHorizontally();
  wk.spacing = 1.5;
  for (let i = 0; i < 7; i++) {
    const col = wk.addStack();
    col.size = new Size(cellW, 10);
    col.addSpacer();
    const l = col.addText(WEEKDAYS[i]);
    l.font = Font.boldSystemFont(7.5);
    l.textColor = C_MUTED;
    col.addSpacer();
  }
  w.addSpacer(2);

  const days = data.days || [];
  for (let r = 0; r < 6; r++) {
    const row = w.addStack();
    row.layoutHorizontally();
    row.spacing = 1.5;
    for (let c = 0; c < 7; c++) {
      const cell = days[r * 7 + c];
      if (cell) {
        addDayCell(row, cell, cellW, 17, true);
      }
    }
    if (r < 5) w.addSpacer(1);
  }
  return w;
}

async function main() {
  const { data, fromCache, error } = await loadMonthData();
  let widget;
  if (!data) {
    widget = buildErrorWidget(error || "Sin conexión");
  } else if (config.widgetFamily === "small") {
    widget = buildSmallWidget(data);
  } else if (config.widgetFamily === "medium") {
    widget = buildMediumWidget(data, fromCache);
  } else {
    widget = buildLargeWidget(data, fromCache);
  }

  if (config.runsInWidget) {
    Script.setWidget(widget);
  } else {
    await widget.presentLarge();
  }
  Script.complete();
}

await main();
