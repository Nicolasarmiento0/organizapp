import assert from 'node:assert/strict';
import test from 'node:test';
import type { WorkBlockRecord } from '../src/schema';
import {
  STANDARD_SHIFTS_6X4,
  computeExtendedShiftTimes,
  computeShiftDurationMinutes,
  countLegacyFutureShifts,
  detectLastRotation6x4State,
  formatClpAmount,
  formatExtraMinutesLabel,
} from '../src/shiftTime';
import {
  DEFAULT_ORDINARY_HOURLY_RATE_CLP,
  DEFAULT_OVERTIME_MULTIPLIER_PERCENT,
  computeOvertimePayClp,
  resolveActivePayrollPeriodForDate,
  resolveEffectivePayrollConfig,
  resolvePayrollPeriodForMonth,
} from '../src/payrollPeriod';
import { computeMonthlyReportSnapshot } from '../src/monthlyReports';

function makeWorkBlock(overrides: Partial<WorkBlockRecord>): WorkBlockRecord {
  const now = 1_770_000_000_000;
  return {
    id: overrides.id ?? `blk-${Math.random().toString(36).slice(2, 8)}`,
    userId: 'user-1',
    title: 'Turno Mañana',
    blockType: 'work_shift',
    dateKey: '2026-04-01',
    endDateKey: null,
    startTime: '08:00',
    endTime: '16:00',
    isAllDay: false,
    alertMinutesBefore: 60,
    notificationId: null,
    color: '#F59E0B',
    linkedTaskId: null,
    locationOrLink: 'Rotación 6×4',
    isRecurring: false,
    recurrenceDays: null,
    shiftKind: 'regular',
    extraMinutes: 0,
    plannedStartTime: null,
    plannedEndTime: null,
    plannedTitle: null,
    overtimeNotes: null,
    isDirty: false,
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

test('standard 6x4 shift durations and overnight crossing math', () => {
  assert.equal(
    computeShiftDurationMinutes(
      STANDARD_SHIFTS_6X4.morning.startTime,
      STANDARD_SHIFTS_6X4.morning.endTime
    ),
    480
  );
  assert.equal(
    computeShiftDurationMinutes(
      STANDARD_SHIFTS_6X4.afternoon.startTime,
      STANDARD_SHIFTS_6X4.afternoon.endTime
    ),
    480
  );
  assert.equal(
    computeShiftDurationMinutes(
      STANDARD_SHIFTS_6X4.night.startTime,
      STANDARD_SHIFTS_6X4.night.endTime
    ),
    480
  );

  // Tarde extendida +4h cruza medianoche -> 16:00 a 04:00 (12h = 720 min)
  const extTarde = computeExtendedShiftTimes('16:00', '00:00', 240, 'after');
  assert.deepEqual(extTarde, { startTime: '16:00', endTime: '04:00' });
  assert.equal(computeShiftDurationMinutes(extTarde.startTime, extTarde.endTime), 720);

  // Mañana extendida +4h después -> 08:00 a 20:00
  const extManana = computeExtendedShiftTimes('08:00', '16:00', 240, 'after');
  assert.deepEqual(extManana, { startTime: '08:00', endTime: '20:00' });

  // Noche entrando 2h antes -> 22:00 a 08:00 (10h = 600 min)
  const extNocheAntes = computeExtendedShiftTimes('00:00', '08:00', 120, 'before');
  assert.deepEqual(extNocheAntes, { startTime: '22:00', endTime: '08:00' });
  assert.equal(
    computeShiftDurationMinutes(extNocheAntes.startTime, extNocheAntes.endTime),
    600
  );

  assert.equal(formatExtraMinutesLabel(240), '+4h');
  assert.equal(formatExtraMinutesLabel(90), '+1h 30m');
  assert.equal(formatClpAmount(4608), '$4.608');
  assert.equal(formatClpAmount(110592), '$110.592');
});

test('payroll default tariff (42h/week: $3.072 ordinary -> $4.608 overtime 50%)', () => {
  const cfg = resolveEffectivePayrollConfig(null);
  assert.equal(cfg.defaultCutoffDay, 28);
  assert.equal(cfg.ordinaryHourlyRate, DEFAULT_ORDINARY_HOURLY_RATE_CLP);
  assert.equal(cfg.overtimeMultiplierPercent, DEFAULT_OVERTIME_MULTIPLIER_PERCENT);
  assert.equal(cfg.effectiveOvertimeHourlyRate, 4608);
  assert.equal(computeOvertimePayClp(60, cfg.effectiveOvertimeHourlyRate), 4608);
  assert.equal(computeOvertimePayClp(240, cfg.effectiveOvertimeHourlyRate), 18432);
  assert.equal(computeOvertimePayClp(480, cfg.effectiveOvertimeHourlyRate), 36864);
});

test('continuous payroll period cutoff day 28 with rollover of days 29-31 and per-month overrides', () => {
  const cfg = resolveEffectivePayrollConfig(null);

  // Febrero 2026 termina 2026-02-28 -> Marzo arranca 2026-03-01 .. 2026-03-28
  const mar = resolvePayrollPeriodForMonth('2026-03', cfg);
  assert.equal(mar.startDateKey, '2026-03-01');
  assert.equal(mar.endDateKey, '2026-03-28');

  // Abril arranca 2026-03-29 (absorbe 29, 30 y 31 de marzo!) .. 2026-04-28
  const apr = resolvePayrollPeriodForMonth('2026-04', cfg);
  assert.equal(apr.startDateKey, '2026-03-29');
  assert.equal(apr.endDateKey, '2026-04-28');

  // Mayo arranca 2026-04-29 (absorbe 29 y 30 de abril) .. 2026-05-28
  const may = resolvePayrollPeriodForMonth('2026-05', cfg);
  assert.equal(may.startDateKey, '2026-04-29');
  assert.equal(may.endDateKey, '2026-05-28');

  // Fecha 2026-03-29 ya pertenece al período activo de Abril 2026
  const activeOnMar29 = resolveActivePayrollPeriodForDate('2026-03-29', cfg);
  assert.equal(activeOnMar29.monthKey, '2026-04');
  assert.equal(activeOnMar29.startDateKey, '2026-03-29');
  assert.equal(activeOnMar29.endDateKey, '2026-04-28');

  // Override puntual: si Marzo cerró el 27, Abril automáticamente parte el 28 de Marzo
  const cfgOverride = resolveEffectivePayrollConfig({
    defaultCutoffDay: 28,
    cutoffOverridesJson: JSON.stringify({
      '2026-03': { endDateKey: '2026-03-27' },
    }),
  });
  const aprAfterOverride = resolvePayrollPeriodForMonth('2026-04', cfgOverride);
  assert.equal(aprAfterOverride.startDateKey, '2026-03-28');
  assert.equal(aprAfterOverride.endDateKey, '2026-04-28');
});

test('detectLastRotation6x4State accurately infers next cycle step for all 10 positions and ignores extra shifts', () => {
  // Caso 1: termina en Día Libre (4/4) -> siguiente es M1 (index 0)
  const blocksEndL4: WorkBlockRecord[] = [
    makeWorkBlock({
      dateKey: '2026-12-31',
      blockType: 'break',
      title: 'Día Libre (4/4)',
      locationOrLink: 'Descanso 6×4',
      startTime: '00:00',
      endTime: '23:59',
      isAllDay: true,
    }),
    // Turno extra en una fecha futura no debe confundir el fin del ciclo base 6x4
    makeWorkBlock({
      dateKey: '2027-01-05',
      title: 'Turno Extra · Mañana',
      shiftKind: 'extra_shift',
      extraMinutes: 480,
      locationOrLink: 'Turno extra',
    }),
  ];
  const stateL4 = detectLastRotation6x4State(blocksEndL4);
  assert.ok(stateL4);
  assert.equal(stateL4.lastDateKey, '2026-12-31');
  assert.equal(stateL4.lastCycleStepCode, 'L4');
  assert.equal(stateL4.nextStartDateKey, '2027-01-01');
  assert.equal(stateL4.nextEndDateKey, '2027-12-31');
  assert.equal(stateL4.nextCycleStartDayIndex, 0);
  assert.equal(stateL4.nextCycleStepCode, 'M1');

  // Caso 2: termina en Mañana 2 (dos mañanas seguidas) -> siguiente es T1 (index 2)
  const blocksEndM2: WorkBlockRecord[] = [
    makeWorkBlock({ dateKey: '2026-06-01', title: 'Turno Mañana' }),
    makeWorkBlock({ dateKey: '2026-06-02', title: 'Turno Mañana' }),
  ];
  const stateM2 = detectLastRotation6x4State(blocksEndM2);
  assert.ok(stateM2);
  assert.equal(stateM2.lastCycleStepCode, 'M2');
  assert.equal(stateM2.nextStartDateKey, '2026-06-03');
  assert.equal(stateM2.nextCycleStartDayIndex, 2);
  assert.equal(stateM2.nextCycleStepCode, 'T1');

  // Caso 3: termina en Tarde 1 -> siguiente es T2 (index 3)
  const blocksEndT1: WorkBlockRecord[] = [
    makeWorkBlock({ dateKey: '2026-06-02', title: 'Turno Mañana' }),
    makeWorkBlock({
      dateKey: '2026-06-03',
      title: 'Turno Tarde',
      startTime: '16:00',
      endTime: '00:00',
    }),
  ];
  const stateT1 = detectLastRotation6x4State(blocksEndT1);
  assert.ok(stateT1);
  assert.equal(stateT1.lastCycleStepCode, 'T1');
  assert.equal(stateT1.nextCycleStartDayIndex, 3);
  assert.equal(stateT1.nextCycleStepCode, 'T2');

  // Detección de turnos futuros con horario legado 06-14 sin tocar extras/pasados
  const legacyBlocks: WorkBlockRecord[] = [
    makeWorkBlock({ dateKey: '2026-04-01', startTime: '06:00', endTime: '14:00' }), // pasado
    makeWorkBlock({ dateKey: '2026-05-01', startTime: '06:00', endTime: '14:00' }), // legado futuro -> cuenta
    makeWorkBlock({
      dateKey: '2026-05-02',
      startTime: '06:00',
      endTime: '18:00',
      extraMinutes: 240,
    }), // modificado -> NO cuenta
    makeWorkBlock({
      dateKey: '2026-05-03',
      title: 'Turno Tarde',
      startTime: '14:00',
      endTime: '22:00',
    }), // legado futuro -> cuenta
  ];
  assert.equal(countLegacyFutureShifts(legacyBlocks, '2026-04-15'), 2);
});

test('computeMonthlyReportSnapshot calculates rollover, extensions, extra shifts, swaps, double shifts, holidays and CLP accurately', () => {
  const blocks: WorkBlockRecord[] = [
    // 29 de Marzo (post-cierre de marzo día 28) -> debe entrar en ABRIL (+4h)
    makeWorkBlock({
      id: 'ext-mar-29',
      dateKey: '2026-03-29',
      title: 'Turno Mañana',
      startTime: '08:00',
      endTime: '20:00',
      plannedStartTime: '08:00',
      plannedEndTime: '16:00',
      plannedTitle: 'Turno Mañana',
      shiftKind: 'regular',
      extraMinutes: 240,
      overtimeNotes: 'Extensión cierre',
    }),
    // 03 de Abril (Viernes Santo Chile) -> turno extra en día libre (+8h)
    makeWorkBlock({
      id: 'extra-apr-03',
      dateKey: '2026-04-03',
      title: 'Turno Extra · Tarde',
      startTime: '16:00',
      endTime: '00:00',
      shiftKind: 'extra_shift',
      extraMinutes: 480,
      overtimeNotes: 'Reemplazo feriado',
    }),
    // 06 de Abril -> permuta Mañana por Tarde sin extras (0h)
    makeWorkBlock({
      id: 'swap-apr-06',
      dateKey: '2026-04-06',
      title: 'Turno Tarde',
      startTime: '16:00',
      endTime: '00:00',
      plannedTitle: 'Turno Mañana',
      plannedStartTime: '08:00',
      plannedEndTime: '16:00',
      shiftKind: 'swapped',
      extraMinutes: 0,
    }),
    // 10 de Abril -> turno normal + doble turno (+8h)
    makeWorkBlock({
      id: 'base-apr-10',
      dateKey: '2026-04-10',
      title: 'Turno Mañana',
      startTime: '08:00',
      endTime: '16:00',
      shiftKind: 'regular',
      extraMinutes: 0,
    }),
    makeWorkBlock({
      id: 'double-apr-10',
      dateKey: '2026-04-10',
      title: 'Doble Turno · Tarde',
      startTime: '16:00',
      endTime: '00:00',
      shiftKind: 'double_shift',
      extraMinutes: 480,
    }),
    // 15 de Abril -> extensión Tarde +4h cruzando medianoche (16:00-04:00)
    makeWorkBlock({
      id: 'ext-apr-15',
      dateKey: '2026-04-15',
      title: 'Turno Tarde',
      startTime: '16:00',
      endTime: '04:00',
      plannedStartTime: '16:00',
      plannedEndTime: '00:00',
      shiftKind: 'regular',
      extraMinutes: 240,
    }),
    // 29 de Abril -> post-cierre de abril, NO debe entrar en Abril sino en Mayo!
    makeWorkBlock({
      id: 'extra-apr-29',
      dateKey: '2026-04-29',
      title: 'Turno Extra · Noche',
      startTime: '00:00',
      endTime: '08:00',
      shiftKind: 'extra_shift',
      extraMinutes: 480,
    }),
  ];

  const aprilReport = computeMonthlyReportSnapshot({
    userId: 'user-1',
    monthKey: '2026-04',
    asOfDateKey: '2026-04-28',
    payrollSettings: null, // defaults: corte 28, $3.072 / $4.608
    workBlocks: blocks,
    habits: [],
    habitLogs: [],
    tasks: [],
    universityCourses: [],
    universityEvaluations: [],
  });

  // Período de Abril = 2026-03-29 .. 2026-04-28
  assert.equal(aprilReport.periodStartDateKey, '2026-03-29');
  assert.equal(aprilReport.periodEndDateKey, '2026-04-28');

  // 4h (29 mar) + 8h (03 abr) + 8h (10 abr) + 4h (15 abr) = 24h = 1440 min
  assert.equal(aprilReport.extraMinutesTotal, 1440);
  assert.equal(aprilReport.extraShiftsDaysCount, 4);
  assert.equal(aprilReport.estimatedOvertimePayClp, 24 * 4608); // $110.592

  assert.equal(aprilReport.details.overtimeSummary.extraShiftDaysCount, 1);
  assert.equal(aprilReport.details.overtimeSummary.extendedShiftDaysCount, 2);
  assert.equal(aprilReport.details.overtimeSummary.doubleShiftDaysCount, 1);
  assert.equal(aprilReport.details.overtimeSummary.swappedShiftsCount, 1);
  assert.equal(aprilReport.details.overtimeEntries.length, 4);

  // Viernes Santo (2026-04-03) marcado como feriado trabajado con +8h extras
  assert.equal(aprilReport.workedHolidaysCount, 1);
  assert.equal(aprilReport.details.workedHolidays[0]?.dateKey, '2026-04-03');
  assert.equal(aprilReport.details.workedHolidays[0]?.extraMinutes, 480);

  // Verificar que el 29 de Abril sí aparece en Mayo!
  const mayReport = computeMonthlyReportSnapshot({
    userId: 'user-1',
    monthKey: '2026-05',
    asOfDateKey: '2026-05-28',
    payrollSettings: null,
    workBlocks: blocks,
    habits: [],
    habitLogs: [],
    tasks: [],
    universityCourses: [],
    universityEvaluations: [],
  });
  assert.equal(mayReport.periodStartDateKey, '2026-04-29');
  assert.equal(mayReport.periodEndDateKey, '2026-05-28');
  assert.equal(mayReport.extraMinutesTotal, 480);
  assert.equal(mayReport.extraShiftsDaysCount, 1);
  assert.equal(mayReport.estimatedOvertimePayClp, 8 * 4608); // $36.864
});
