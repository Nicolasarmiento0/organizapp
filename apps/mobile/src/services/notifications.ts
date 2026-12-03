import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

export const REMINDER_CHANNEL_ID = 'organiza-reminders';

/**
 * Configura el manejador de notificaciones en primer plano (100% Gratuito via expo-notifications)
 */
export function configureLocalNotifications(): void {
  if (Platform.OS === 'web') {
    return;
  }

  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });

  if (Platform.OS === 'android') {
    void Notifications.setNotificationChannelAsync(REMINDER_CHANNEL_ID, {
      name: 'Recordatorios & Cockpit Hoy',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 200, 120, 200],
      lightColor: '#3E6AE1',
    });
  }
}

export async function ensureNotificationPermissions(): Promise<boolean> {
  if (Platform.OS === 'web') {
    return false;
  }

  const existing = await Notifications.getPermissionsAsync();
  if (existing.granted || existing.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL) {
    return true;
  }

  const requested = await Notifications.requestPermissionsAsync();
  return Boolean(
    requested.granted ||
      requested.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL
  );
}

export interface ScheduleReminderOptions {
  taskId: string;
  title: string;
  notes?: string | null;
  reminderAtMs: number;
}

/**
 * Programa un recordatorio local nativo sin requerir servidores push de pago ($0 USD).
 */
export async function scheduleTaskReminderNotification(
  options: ScheduleReminderOptions
): Promise<string | null> {
  if (Platform.OS === 'web') {
    return null;
  }

  const now = Date.now();
  if (options.reminderAtMs <= now + 5000) {
    return null;
  }

  const hasPermission = await ensureNotificationPermissions();
  if (!hasPermission) {
    return null;
  }

  try {
    const notificationId = await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Recordatorio • Organiza',
        body: options.title,
        subtitle: options.notes || undefined,
        data: { taskId: options.taskId },
        sound: 'default',
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(options.reminderAtMs),
      },
    });
    return notificationId;
  } catch {
    return null;
  }
}

export async function cancelTaskReminderNotification(
  notificationId?: string | null
): Promise<void> {
  if (!notificationId || Platform.OS === 'web') {
    return;
  }

  try {
    await Notifications.cancelScheduledNotificationAsync(notificationId);
  } catch {
    // Ignorar si la notificación ya fue disparada o eliminada por el sistema
  }
}

export interface ScheduleWorkBlockNotificationOptions {
  blockId: string;
  title: string;
  dateKey: string;
  startTime: string;
  alertMinutesBefore: 0 | 15 | 60;
  locationOrLink?: string | null;
}

/**
 * Programa una notificación local escalonada ($0 USD via expo-notifications)
 * para eventos o turnos de trabajo: "A la hora", "15 min antes" o "1 hora antes".
 */
export async function scheduleWorkBlockNotification(
  options: ScheduleWorkBlockNotificationOptions
): Promise<string | null> {
  if (Platform.OS === 'web') {
    return null;
  }

  const [yStr, mStr, dStr] = options.dateKey.split('-');
  const [hStr, minStr] = options.startTime.split(':');
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  const hours = Number(hStr);
  const minutes = Number(minStr);

  if (
    !Number.isFinite(year) ||
    !Number.isFinite(month) ||
    !Number.isFinite(day) ||
    !Number.isFinite(hours) ||
    !Number.isFinite(minutes)
  ) {
    return null;
  }

  const eventDate = new Date(year, month - 1, day, hours, minutes, 0, 0);
  const triggerAtMs = eventDate.getTime() - options.alertMinutesBefore * 60_000;

  if (triggerAtMs <= Date.now() + 5000) {
    return null;
  }

  const hasPermission = await ensureNotificationPermissions();
  if (!hasPermission) {
    return null;
  }

  const prefix =
    options.alertMinutesBefore === 0
      ? 'Ahora'
      : options.alertMinutesBefore === 15
        ? 'En 15 min'
        : 'En 1 hora';

  try {
    const notificationId = await Notifications.scheduleNotificationAsync({
      content: {
        title: `${prefix} • Organiza`,
        body: options.title,
        subtitle: options.locationOrLink || `Inicio ${options.startTime}`,
        data: { blockId: options.blockId },
        sound: 'default',
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(triggerAtMs),
      },
    });
    return notificationId;
  } catch {
    return null;
  }
}

export const cancelWorkBlockNotification = cancelTaskReminderNotification;

export interface ScheduleUniversityEvaluationNotificationOptions {
  evaluationId: string;
  courseName: string;
  title: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  reminderEnabled: boolean;
  reminderTime: string; // HH:mm
  notifyLastDayEvening: boolean;
  isCompleted: boolean;
}

function parseDateKeyLocal(dateKey: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const d = new Date(year, month - 1, day, 0, 0, 0, 0);
  if (
    d.getFullYear() !== year ||
    d.getMonth() !== month - 1 ||
    d.getDate() !== day
  ) {
    return null;
  }
  return d;
}

/**
 * Cancela todas las notificaciones locales nativas asociadas a una evaluación universitaria.
 */
export async function cancelUniversityEvaluationNotifications(
  evaluationId: string
): Promise<void> {
  if (!evaluationId || Platform.OS === 'web') {
    return;
  }

  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    const matching = scheduled.filter(
      (item) => item.content?.data?.evaluationId === evaluationId
    );
    for (const item of matching) {
      await Notifications.cancelScheduledNotificationAsync(item.identifier);
    }
  } catch {
    // Ignorar errores del sistema de notificaciones
  }
}

/**
 * Programa recordatorios diarios locales nativos (iOS/Android) a la hora configurada (09:00 AM por defecto)
 * durante cada día del rango [startDate, endDate] (hasta 14 días hacia adelante para respetar cuota iOS).
 * Si la evaluación está completada o sin aviso, cancela todas las notificaciones pendientes.
 */
export async function scheduleUniversityEvaluationNotifications(
  options: ScheduleUniversityEvaluationNotificationOptions
): Promise<void> {
  if (Platform.OS === 'web') {
    return;
  }

  await cancelUniversityEvaluationNotifications(options.evaluationId);

  if (options.isCompleted || !options.reminderEnabled) {
    return;
  }

  const startObj = parseDateKeyLocal(options.startDate);
  const endObj = parseDateKeyLocal(options.endDate);
  if (!startObj || !endObj) {
    return;
  }

  const effectiveEnd = endObj.getTime() >= startObj.getTime() ? endObj : startObj;
  const timeMatch = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(
    options.reminderTime.trim()
  );
  const hours = timeMatch ? Number(timeMatch[1]) : 9;
  const minutes = timeMatch ? Number(timeMatch[2]) : 0;

  const hasPermission = await ensureNotificationPermissions();
  if (!hasPermission) {
    return;
  }

  const nowMs = Date.now();
  const MAX_DAYS_SCHEDULED = 14;
  const cursor = new Date(startObj.getTime());
  let scheduledDays = 0;

  while (
    cursor.getTime() <= effectiveEnd.getTime() &&
    scheduledDays < MAX_DAYS_SCHEDULED
  ) {
    const triggerDate = new Date(
      cursor.getFullYear(),
      cursor.getMonth(),
      cursor.getDate(),
      hours,
      minutes,
      0,
      0
    );
    const isLastDay = cursor.getTime() === effectiveEnd.getTime();

    if (triggerDate.getTime() > nowMs + 5000) {
      try {
        await Notifications.scheduleNotificationAsync({
          content: {
            title: isLastDay
              ? `🚨 Último día • ${options.courseName}`
              : `🎓 ${options.courseName} • Evaluación activa`,
            body: isLastDay
              ? `${options.title} — Cierra hoy.`
              : `${options.title} — Recuerda realizar esta evaluación.`,
            data: { evaluationId: options.evaluationId, kind: 'morning' },
            sound: 'default',
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: triggerDate,
          },
        });
        scheduledDays += 1;
      } catch {
        // Continuar con días restantes
      }
    }

    if (isLastDay && options.notifyLastDayEvening && hours < 18) {
      const eveningDate = new Date(
        cursor.getFullYear(),
        cursor.getMonth(),
        cursor.getDate(),
        18,
        0,
        0,
        0
      );
      if (eveningDate.getTime() > nowMs + 5000) {
        try {
          await Notifications.scheduleNotificationAsync({
            content: {
              title: `⏰ Cierra hoy • ${options.courseName}`,
              body: `Recuerda realizar "${options.title}" antes de terminar el día.`,
              data: { evaluationId: options.evaluationId, kind: 'last_day_evening' },
              sound: 'default',
            },
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.DATE,
              date: eveningDate,
            },
          });
        } catch {
          // Ignorar fallo individual
        }
      }
    }

    cursor.setDate(cursor.getDate() + 1);
  }
}
