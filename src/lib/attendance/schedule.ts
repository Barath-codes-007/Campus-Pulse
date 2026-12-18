import { query, type DbClient } from '../db';

export interface SchoolScheduleConfig {
  schoolName: string;
  schoolLogoUrl: string;
  timezone: string;
  academicYear: string;
  openTime: string;
  lateTime: string;
  closeTime: string;
  workingDays: number[]; // 1 = Monday .. 7 = Sunday
  autoMarkAbsentEnabled: boolean;
  requireGatewayAttestation: boolean;
}

export interface ZonedNow {
  dateStr: string; // YYYY-MM-DD in school timezone
  timeStr: string; // HH:MM in school timezone
  minutesSinceMidnight: number;
  isoWeekday: number; // 1 (Mon) .. 7 (Sun)
}

const WEEKDAY_MAP: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

export function getZonedNow(timezone: string, now = new Date()): ZonedNow {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hour12: false,
  });

  const parts = formatter.formatToParts(now);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }

  const year = map.year ?? '2026';
  const month = map.month ?? '01';
  const day = map.day ?? '01';
  const rawHour = Number(map.hour ?? '0') % 24;
  const hour = String(rawHour).padStart(2, '0');
  const minute = map.minute ?? '00';

  return {
    dateStr: `${year}-${month}-${day}`,
    timeStr: `${hour}:${minute}`,
    minutesSinceMidnight: rawHour * 60 + Number(minute),
    isoWeekday: WEEKDAY_MAP[map.weekday ?? 'Mon'] ?? 1,
  };
}

export function parseTimeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

export async function getEffectiveScheduleForClass(
  classId: string | null,
  client?: DbClient
): Promise<SchoolScheduleConfig> {
  const execQuery = client ? client.query.bind(client) : query;

  const settingsRes = await execQuery<{
    school_name: string;
    school_logo_url: string;
    timezone: string;
    academic_year: string;
    attendance_open_time: string;
    attendance_late_time: string;
    attendance_close_time: string;
    working_days: number[];
    auto_mark_absent_enabled: boolean;
    require_gateway_attestation: boolean;
  }>('SELECT * FROM school_settings WHERE id = 1');

  const s = settingsRes.rows[0];
  if (!s) {
    throw new Error('School settings missing');
  }

  let openTime = s.attendance_open_time;
  let lateTime = s.attendance_late_time;
  let closeTime = s.attendance_close_time;

  if (classId) {
    const classSchedRes = await execQuery<{
      open_time: string;
      late_time: string;
      close_time: string;
      is_active: boolean;
    }>('SELECT open_time, late_time, close_time, is_active FROM attendance_schedules WHERE class_id = $1', [
      classId,
    ]);
    const cs = classSchedRes.rows[0];
    if (cs && cs.is_active) {
      openTime = cs.open_time;
      lateTime = cs.late_time;
      closeTime = cs.close_time;
    }
  }

  return {
    schoolName: s.school_name,
    schoolLogoUrl: s.school_logo_url,
    timezone: s.timezone,
    academicYear: s.academic_year,
    openTime,
    lateTime,
    closeTime,
    workingDays: Array.isArray(s.working_days) ? s.working_days : [1, 2, 3, 4, 5],
    autoMarkAbsentEnabled: s.auto_mark_absent_enabled,
    requireGatewayAttestation: s.require_gateway_attestation,
  };
}

export type WindowState =
  | 'HOLIDAY'
  | 'NON_WORKING_DAY'
  | 'BEFORE_OPEN'
  | 'OPEN_ON_TIME'
  | 'OPEN_LATE'
  | 'CLOSED';

export function evaluateAttendanceWindow(params: {
  zonedNow: ZonedNow;
  schedule: SchoolScheduleConfig;
  isHoliday: boolean;
}): { state: WindowState; message: string } {
  const { zonedNow, schedule, isHoliday } = params;
  if (isHoliday) {
    return { state: 'HOLIDAY', message: 'Today is an official school holiday.' };
  }
  if (!schedule.workingDays.includes(zonedNow.isoWeekday)) {
    return { state: 'NON_WORKING_DAY', message: 'Today is a non-working school day.' };
  }

  const nowMin = zonedNow.minutesSinceMidnight;
  const openMin = parseTimeToMinutes(schedule.openTime);
  const lateMin = parseTimeToMinutes(schedule.lateTime);
  const closeMin = parseTimeToMinutes(schedule.closeTime);

  if (nowMin < openMin) {
    return {
      state: 'BEFORE_OPEN',
      message: `Attendance window opens at ${schedule.openTime} (${schedule.timezone}).`,
    };
  }
  if (nowMin > closeMin) {
    return {
      state: 'CLOSED',
      message: `Attendance window closed at ${schedule.closeTime} (${schedule.timezone}).`,
    };
  }
  if (nowMin > lateMin) {
    return {
      state: 'OPEN_LATE',
      message: `Late attendance window is open until ${schedule.closeTime}.`,
    };
  }
  return {
    state: 'OPEN_ON_TIME',
    message: `Attendance window is open (${schedule.openTime} - ${schedule.closeTime}).`,
  };
}
