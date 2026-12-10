/**
 * Feriados oficiales nacionales de Chile (cálculo determinístico offline-first).
 *
 * Cubre la normativa vigente para cualquier año:
 * - Ley 2.977 y feriados fijos (1 ene, 1 may, 21 may, 16 jul, 15 ago, 18-19 sep, 1 nov, 8 dic, 25 dic)
 * - Semana Santa (Viernes Santo y Sábado Santo vía algoritmo gregoriano de Meeus/Jones/Butcher)
 * - Ley 19.668 (traslado a lunes de San Pedro y San Pablo 29 jun y Encuentro de Dos Mundos 12 oct)
 * - Ley 20.299 (Día de las Iglesias Evangélicas y Protestantes, 31 oct trasladable a viernes)
 * - Ley 21.357 (Día Nacional de los Pueblos Indígenas, solsticio de invierno austral en hora de Chile)
 * - Leyes 20.215 y 20.983 (feriados adicionales 2 ene, 17 sep y 20 sep)
 */

export type ChileHolidayKind = 'civil' | 'religious';

export interface ChileHoliday {
  dateKey: string; // YYYY-MM-DD
  name: string;
  shortName: string;
  irrenunciable: boolean;
  kind: ChileHolidayKind;
}

const yearCache = new Map<number, ChileHoliday[]>();
const yearMapCache = new Map<number, Map<string, ChileHoliday>>();

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toUtcDateKey(date: Date): string {
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

function makeUtcDate(year: number, month1Based: number, day: number): Date {
  return new Date(Date.UTC(year, month1Based - 1, day, 12, 0, 0));
}

function addUtcDays(date: Date, deltaDays: number): Date {
  const next = new Date(date.getTime());
  next.setUTCDate(next.getUTCDate() + deltaDays);
  return next;
}

/**
 * Algoritmo anónimo gregoriano (Meeus/Jones/Butcher) para Domingo de Pascua.
 */
function computeEasterSundayUtc(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31); // 3 = marzo, 4 = abril
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return makeUtcDate(year, month, day);
}

/**
 * Ley 19.668: si cae mar/mié/jue se traslada al lunes anterior;
 * si cae viernes se traslada al lunes siguiente.
 */
function applyChileMondayRule(year: number, month1Based: number, day: number): Date {
  const base = makeUtcDate(year, month1Based, day);
  const dow = base.getUTCDay(); // 0=dom, 1=lun, 2=mar, 3=mié, 4=jue, 5=vie, 6=sáb
  if (dow === 2) return addUtcDays(base, -1);
  if (dow === 3) return addUtcDays(base, -2);
  if (dow === 4) return addUtcDays(base, -3);
  if (dow === 5) return addUtcDays(base, 3);
  return base;
}

/**
 * Ley 20.299 (31 de octubre):
 * - Si cae martes → viernes anterior (27 de octubre)
 * - Si cae miércoles → viernes siguiente (2 de noviembre)
 */
function computeEvangelicalChurchesDay(year: number): Date {
  const base = makeUtcDate(year, 10, 31);
  const dow = base.getUTCDay();
  if (dow === 2) return addUtcDays(base, -4); // 27 oct
  if (dow === 3) return addUtcDays(base, 2); // 2 nov
  return base;
}

/**
 * Ley 21.357 (vigente desde 2021): Día Nacional de los Pueblos Indígenas.
 * Se celebra el día del solsticio de invierno austral en hora oficial de Chile
 * continental (UTC-4 en junio). En 2021 (año de promulgación) fue el 21 de junio.
 *
 * Usa la serie astronómica de Jean Meeus (Astronomical Algorithms, Cap. 27)
 * para el solsticio de junio, con precisión mejor a ~1 minuto para 2000-2100.
 */
function computeIndigenousPeoplesDay(year: number): Date | null {
  if (year < 2021) return null;
  if (year === 2021) return makeUtcDate(2021, 6, 21);

  const y = (year - 2000) / 1000;
  const jde0 =
    2451716.56767 +
    365241.62603 * y +
    0.00325 * y * y +
    0.00888 * y * y * y -
    0.0003 * y * y * y * y;

  const t = (jde0 - 2451545.0) / 36525.0;
  const w = 35999.373 * t - 2.47;
  const degToRad = Math.PI / 180;
  const dLambda =
    1 + 0.0334 * Math.cos(w * degToRad) + 0.0007 * Math.cos(2 * w * degToRad);

  const periodicTerms: ReadonlyArray<[number, number, number]> = [
    [485, 324.96, 1934.136],
    [203, 337.23, 32964.467],
    [199, 342.08, 20.186],
    [182, 27.85, 445267.112],
    [156, 73.14, 45036.886],
    [136, 171.52, 22518.443],
    [77, 222.54, 65928.934],
    [74, 296.72, 3034.906],
    [70, 243.58, 9037.513],
    [58, 119.81, 33718.147],
    [52, 297.17, 150.678],
    [50, 21.02, 2281.226],
    [45, 247.54, 29929.562],
    [44, 325.15, 31555.956],
    [29, 60.93, 4443.417],
    [18, 155.12, 67555.328],
    [17, 288.79, 4562.452],
    [16, 198.04, 62894.029],
    [14, 199.76, 31436.921],
    [12, 95.39, 14577.848],
    [12, 287.11, 31931.756],
    [12, 320.81, 34777.259],
    [9, 227.73, 1222.114],
    [8, 15.45, 16859.074],
  ];

  let s = 0;
  for (const [a, b, c] of periodicTerms) {
    s += a * Math.cos((b + c * t) * degToRad);
  }

  const jde = jde0 + (0.00001 * s) / dLambda;
  // Convertir JDE a tiempo Unix (ms) y restar 4 horas (hora de invierno Chile UTC-4)
  const utcMs = (jde - 2440587.5) * 86_400_000;
  const chileStdDate = new Date(utcMs - 4 * 3_600_000);
  return makeUtcDate(
    chileStdDate.getUTCFullYear(),
    chileStdDate.getUTCMonth() + 1,
    chileStdDate.getUTCDate()
  );
}

/**
 * Devuelve la lista ordenada de feriados nacionales oficiales de Chile para un año dado.
 */
export function getChileHolidaysForYear(year: number): ChileHoliday[] {
  const safeYear = Math.trunc(year);
  if (!Number.isFinite(safeYear) || safeYear < 1900 || safeYear > 2200) {
    return [];
  }

  const cached = yearCache.get(safeYear);
  if (cached) return cached;

  const list: ChileHoliday[] = [];
  const pushHoliday = (
    date: Date,
    name: string,
    shortName: string,
    irrenunciable: boolean,
    kind: ChileHolidayKind
  ) => {
    list.push({
      dateKey: toUtcDateKey(date),
      name,
      shortName,
      irrenunciable,
      kind,
    });
  };

  // 1 de enero — Año Nuevo (+ Ley 20.983 si cae domingo → lunes 2 de enero)
  const jan1 = makeUtcDate(safeYear, 1, 1);
  pushHoliday(jan1, 'Año Nuevo', 'Año Nuevo', true, 'civil');
  if (safeYear >= 2017 && jan1.getUTCDay() === 0) {
    pushHoliday(
      makeUtcDate(safeYear, 1, 2),
      'Feriado Adicional de Año Nuevo',
      'Feriado Año Nuevo',
      false,
      'civil'
    );
  }

  // Semana Santa (Viernes Santo y Sábado Santo)
  const easterSunday = computeEasterSundayUtc(safeYear);
  pushHoliday(
    addUtcDays(easterSunday, -2),
    'Viernes Santo',
    'Viernes Santo',
    false,
    'religious'
  );
  pushHoliday(
    addUtcDays(easterSunday, -1),
    'Sábado Santo',
    'Sábado Santo',
    false,
    'religious'
  );

  // 1 de mayo — Día Nacional del Trabajo
  pushHoliday(
    makeUtcDate(safeYear, 5, 1),
    'Día Nacional del Trabajo',
    'Día del Trabajo',
    true,
    'civil'
  );

  // 21 de mayo — Día de las Glorias Navales
  pushHoliday(
    makeUtcDate(safeYear, 5, 21),
    'Día de las Glorias Navales',
    'Glorias Navales',
    false,
    'civil'
  );

  // Ley 21.357 — Día Nacional de los Pueblos Indígenas (solsticio de invierno)
  const indigenousDay = computeIndigenousPeoplesDay(safeYear);
  if (indigenousDay) {
    pushHoliday(
      indigenousDay,
      'Día Nacional de los Pueblos Indígenas',
      'Pueblos Indígenas',
      false,
      'civil'
    );
  }

  // Ley 19.668 — San Pedro y San Pablo (29 jun trasladable a lunes)
  pushHoliday(
    applyChileMondayRule(safeYear, 6, 29),
    'San Pedro y San Pablo',
    'San Pedro y S. Pablo',
    false,
    'religious'
  );

  // 16 de julio — Día de la Virgen del Carmen
  pushHoliday(
    makeUtcDate(safeYear, 7, 16),
    'Día de la Virgen del Carmen',
    'Virgen del Carmen',
    false,
    'religious'
  );

  // 15 de agosto — Asunción de la Virgen
  pushHoliday(
    makeUtcDate(safeYear, 8, 15),
    'Asunción de la Virgen',
    'Asunción Virgen',
    false,
    'religious'
  );

  // Fiestas Patrias (18 y 19 sep + Leyes 20.215 y 20.983)
  const sep18 = makeUtcDate(safeYear, 9, 18);
  const sep18Dow = sep18.getUTCDay();
  if (safeYear >= 2007 && sep18Dow === 2) {
    // 18 martes y 19 miércoles → lunes 17 feriado (Ley 20.215)
    pushHoliday(
      makeUtcDate(safeYear, 9, 17),
      'Feriado Adicional Fiestas Patrias',
      'Fiestas Patrias',
      false,
      'civil'
    );
  } else if (safeYear >= 2017 && sep18Dow === 6) {
    // 18 sábado y 19 domingo → viernes 17 feriado (Ley 20.983)
    pushHoliday(
      makeUtcDate(safeYear, 9, 17),
      'Feriado Adicional Fiestas Patrias',
      'Fiestas Patrias',
      false,
      'civil'
    );
  }

  pushHoliday(
    sep18,
    'Independencia Nacional',
    'Independencia',
    true,
    'civil'
  );
  pushHoliday(
    makeUtcDate(safeYear, 9, 19),
    'Día de las Glorias del Ejército',
    'Glorias Ejército',
    true,
    'civil'
  );

  if (safeYear >= 2007 && sep18Dow === 3) {
    // 18 miércoles y 19 jueves → viernes 20 feriado (Ley 20.215)
    pushHoliday(
      makeUtcDate(safeYear, 9, 20),
      'Feriado Adicional Fiestas Patrias',
      'Fiestas Patrias',
      false,
      'civil'
    );
  }

  // Ley 19.668 — Encuentro de Dos Mundos (12 oct trasladable a lunes)
  pushHoliday(
    applyChileMondayRule(safeYear, 10, 12),
    'Encuentro de Dos Mundos',
    'Encuentro Dos Mundos',
    false,
    'civil'
  );

  // Ley 20.299 — Día de las Iglesias Evangélicas y Protestantes (desde 2008)
  if (safeYear >= 2008) {
    pushHoliday(
      computeEvangelicalChurchesDay(safeYear),
      'Día de las Iglesias Evangélicas y Protestantes',
      'Iglesias Evangélicas',
      false,
      'religious'
    );
  }

  // 1 de noviembre — Día de Todos los Santos
  pushHoliday(
    makeUtcDate(safeYear, 11, 1),
    'Día de Todos los Santos',
    'Todos los Santos',
    false,
    'religious'
  );

  // 8 de diciembre — Inmaculada Concepción
  pushHoliday(
    makeUtcDate(safeYear, 12, 8),
    'Inmaculada Concepción',
    'Inmaculada Conc.',
    false,
    'religious'
  );

  // 25 de diciembre — Navidad
  pushHoliday(
    makeUtcDate(safeYear, 12, 25),
    'Navidad',
    'Navidad',
    true,
    'religious'
  );

  list.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  yearCache.set(safeYear, list);

  const byDate = new Map<string, ChileHoliday>();
  for (const holiday of list) {
    // Si dos feriados coincidieran en el mismo día (raro), priorizar el irrenunciable o concatenar
    const existing = byDate.get(holiday.dateKey);
    if (!existing) {
      byDate.set(holiday.dateKey, holiday);
    } else {
      byDate.set(holiday.dateKey, {
        ...existing,
        name: `${existing.name} / ${holiday.name}`,
        irrenunciable: existing.irrenunciable || holiday.irrenunciable,
      });
    }
  }
  yearMapCache.set(safeYear, byDate);

  return list;
}

/**
 * Devuelve el feriado oficial de Chile para una fecha `YYYY-MM-DD`, o `null` si no lo es.
 */
export function getChileHolidayForDate(dateKey: string): ChileHoliday | null {
  if (!dateKey || dateKey.length < 10) return null;
  const year = Number(dateKey.slice(0, 4));
  if (!Number.isFinite(year)) return null;
  if (!yearMapCache.has(year)) {
    getChileHolidaysForYear(year);
  }
  return yearMapCache.get(year)?.get(dateKey) ?? null;
}

/**
 * Devuelve un mapa `dateKey -> ChileHoliday` cubriendo todos los feriados dentro
 * del rango inclusivo `[startDateKey, endDateKey]` (soporta cruces de año).
 */
export function getChileHolidaysMapForRange(
  startDateKey: string,
  endDateKey: string
): Map<string, ChileHoliday> {
  const result = new Map<string, ChileHoliday>();
  if (!startDateKey || !endDateKey || startDateKey > endDateKey) {
    return result;
  }
  const startYear = Number(startDateKey.slice(0, 4));
  const endYear = Number(endDateKey.slice(0, 4));
  if (!Number.isFinite(startYear) || !Number.isFinite(endYear)) {
    return result;
  }

  for (let year = startYear; year <= endYear; year += 1) {
    getChileHolidaysForYear(year);
    const yearMap = yearMapCache.get(year);
    if (!yearMap) continue;
    for (const [key, holiday] of yearMap.entries()) {
      if (key >= startDateKey && key <= endDateKey) {
        result.set(key, holiday);
      }
    }
  }
  return result;
}
