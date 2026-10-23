/**
 * =========================================================
 * RUNWISE - FEATURE ENGINEERING
 * =========================================================
 *
 * 8 FEATURES:
 *
 * 1. runs_last_7d
 * 2. distance_last_7d
 * 3. duration_last_7d
 * 4. pace_min_per_km
 * 5. avg_pct_hrmax
 * 6. max_pct_hrmax
 * 7. rpe
 * 8. rest_hours
 *
 * Catatan:
 * - Fitur mingguan dihitung dari 7 hari sebelum sesi.
 * - Fitur pace, HR, dan RPE berasal dari sesi saat ini.
 * - HRmax sementara menggunakan rumus 220 - umur.
 * - Rumus harus sama dengan preprocessing saat training.
 */

// =========================================================
// TYPES
// =========================================================

export type ActivityForFeatures = {
  activity_id?: string;
  start_time: string;
  duration_min: number;
  distance_km: number;
  pace_min_per_km: number;
  average_hr: number;
  peak_hr?: number | null;
  rpe?: number | null;
};

export type CurrentSessionInput = {
  startTime: string;
  durationMin: number;
  distanceKm: number;
  averageHr: number;

  // Dibutuhkan untuk 8 fitur final
  peakHr: number;
  rpe: number;
  ageYears: number;
};

export type ModelFeatures = {
  runs_last_7d: number;
  distance_last_7d: number;
  duration_last_7d: number;
  pace_min_per_km: number;
  avg_pct_hrmax: number;
  max_pct_hrmax: number;
  rpe: number;
  rest_hours: number;
};

// =========================================================
// CONSTANTS
// =========================================================

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

const DEFAULT_REST_HOURS = 168;

// =========================================================
// HELPERS
// =========================================================

function requirePositive(value: number, name: string): number {
  const parsed = Number(value);

  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`${name} harus berupa angka positif.`);
  }

  return parsed;
}

function requireDate(value: string, name: string): number {
  const timestamp = new Date(value).getTime();

  if (!Number.isFinite(timestamp)) {
    throw new Error(`${name} tidak valid.`);
  }

  return timestamp;
}

// =========================================================
// PACE
// =========================================================

/**
 * Pace = durasi (menit) / jarak (km)
 *
 * Contoh:
 * 30 menit / 5 km = 6 menit/km
 */
export function calculatePace(durationMin: number, distanceKm: number): number {
  if (
    !Number.isFinite(durationMin) ||
    !Number.isFinite(distanceKm) ||
    durationMin <= 0 ||
    distanceKm <= 0
  ) {
    return 0;
  }

  return durationMin / distanceKm;
}

// =========================================================
// HEART RATE
// =========================================================

/**
 * Estimasi HR maksimal:
 *
 * HRmax = 220 - umur
 *
 * Ini merupakan rumus estimasi, bukan HRmax
 * hasil pengukuran langsung.
 */
export function calculateEstimatedHrMax(ageYears: number): number {
  const age = Number(ageYears);

  if (!Number.isFinite(age) || age <= 0 || age > 120) {
    throw new Error("Umur pengguna tidak valid.");
  }

  const hrMax = 220 - age;

  if (hrMax <= 0) {
    throw new Error("Estimasi HR maksimal tidak valid.");
  }

  return hrMax;
}

/**
 * Persentase HR terhadap estimasi HRmax.
 *
 * Contoh:
 * HR = 150
 * HRmax = 200
 *
 * Hasil = 75 (%)
 */
export function calculateHrPercentage(
  heartRate: number,
  hrMax: number,
): number {
  const hr = requirePositive(heartRate, "Heart rate");

  const max = requirePositive(hrMax, "HR maksimal");

  return (hr / max) * 100;
}

// =========================================================
// HISTORY - LAST 7 DAYS
// =========================================================

/**
 * Mengambil aktivitas dalam 7 hari
 * sebelum sesi saat ini.
 *
 * Sesi saat ini tidak ikut dihitung.
 */
function getLast7DaysActivities(
  history: ActivityForFeatures[],
  currentStartTime: string,
): ActivityForFeatures[] {
  const currentTime = requireDate(currentStartTime, "Waktu sesi saat ini");

  const sevenDaysAgo = currentTime - 7 * DAY_MS;

  return history.filter((activity) => {
    const activityTime = new Date(activity.start_time).getTime();

    return (
      Number.isFinite(activityTime) &&
      activityTime >= sevenDaysAgo &&
      activityTime < currentTime
    );
  });
}

// =========================================================
// REST HOURS
// =========================================================

/**
 * Menghitung waktu istirahat antara
 * akhir sesi sebelumnya dan awal sesi saat ini.
 *
 * Jika tidak ada aktivitas sebelumnya,
 * gunakan fallback 168 jam (7 hari).
 *
 * Nilai fallback harus konsisten
 * dengan preprocessing data training.
 */
function calculateRestHours(
  current: CurrentSessionInput,
  previous: ActivityForFeatures | null,
): number {
  if (!previous) {
    return DEFAULT_REST_HOURS;
  }

  const previousStart = new Date(previous.start_time).getTime();

  const currentStart = new Date(current.startTime).getTime();

  if (!Number.isFinite(previousStart) || !Number.isFinite(currentStart)) {
    return DEFAULT_REST_HOURS;
  }

  const previousDuration = Number(previous.duration_min);

  if (!Number.isFinite(previousDuration) || previousDuration <= 0) {
    return DEFAULT_REST_HOURS;
  }

  // Abaikan aktivitas yang bukan sesi sebelumnya.
  if (previousStart >= currentStart) {
    return DEFAULT_REST_HOURS;
  }

  const previousEnd = previousStart + previousDuration * 60 * 1000;

  const restHours = (currentStart - previousEnd) / HOUR_MS;

  return Math.max(restHours, 0);
}

// =========================================================
// VALIDATE CURRENT SESSION
// =========================================================

function validateCurrentSession(current: CurrentSessionInput): void {
  requireDate(current.startTime, "Tanggal latihan");

  requirePositive(current.durationMin, "Durasi latihan");

  requirePositive(current.distanceKm, "Jarak latihan");

  requirePositive(current.averageHr, "Average HR");

  requirePositive(current.peakHr, "Peak HR");

  if (Number(current.peakHr) < Number(current.averageHr)) {
    throw new Error("Peak HR tidak boleh lebih rendah dari Average HR.");
  }

  const rpe = Number(current.rpe);

  if (!Number.isFinite(rpe) || rpe < 1 || rpe > 10) {
    throw new Error("RPE harus berada dalam rentang 1 sampai 10.");
  }

  calculateEstimatedHrMax(current.ageYears);
}

// =========================================================
// BUILD MODEL FEATURES
// =========================================================

/**
 * Menghasilkan 8 fitur clustering.
 *
 * HISTORY:
 * - runs_last_7d
 * - distance_last_7d
 * - duration_last_7d
 *
 * CURRENT SESSION:
 * - pace_min_per_km
 * - avg_pct_hrmax
 * - max_pct_hrmax
 * - rpe
 *
 * RECOVERY:
 * - rest_hours
 */
export function buildModelFeatures(
  history: ActivityForFeatures[],
  current: CurrentSessionInput,
  previous: ActivityForFeatures | null,
): {
  features: ModelFeatures;
  runsLast7d: number;
} {
  // -------------------------------------------------------
  // 1. VALIDATION
  // -------------------------------------------------------

  validateCurrentSession(current);

  // -------------------------------------------------------
  // 2. FILTER HISTORY
  // -------------------------------------------------------

  const last7Days = getLast7DaysActivities(history, current.startTime);

  // -------------------------------------------------------
  // 3. RUNNING FREQUENCY - LAST 7 DAYS
  // -------------------------------------------------------

  const runsLast7d = last7Days.length;

  // -------------------------------------------------------
  // 4. DISTANCE - LAST 7 DAYS
  // -------------------------------------------------------

  const distanceLast7d = last7Days.reduce(
    (total, activity) =>
      total +
      (Number.isFinite(Number(activity.distance_km)) &&
      Number(activity.distance_km) > 0
        ? Number(activity.distance_km)
        : 0),
    0,
  );

  // -------------------------------------------------------
  // 5. DURATION - LAST 7 DAYS
  // -------------------------------------------------------

  const durationLast7d = last7Days.reduce(
    (total, activity) =>
      total +
      (Number.isFinite(Number(activity.duration_min)) &&
      Number(activity.duration_min) > 0
        ? Number(activity.duration_min)
        : 0),
    0,
  );

  // -------------------------------------------------------
  // 6. CURRENT SESSION PACE
  // -------------------------------------------------------

  const paceMinPerKm = calculatePace(
    Number(current.durationMin),
    Number(current.distanceKm),
  );

  // -------------------------------------------------------
  // 7. ESTIMATED HR MAX
  // -------------------------------------------------------

  const estimatedHrMax = calculateEstimatedHrMax(Number(current.ageYears));

  // -------------------------------------------------------
  // 8. AVERAGE HR PERCENTAGE
  // -------------------------------------------------------

  const avgPctHrMax = calculateHrPercentage(
    Number(current.averageHr),
    estimatedHrMax,
  );

  // -------------------------------------------------------
  // 9. PEAK HR PERCENTAGE
  // -------------------------------------------------------

  const maxPctHrMax = calculateHrPercentage(
    Number(current.peakHr),
    estimatedHrMax,
  );

  // -------------------------------------------------------
  // 10. RPE
  // -------------------------------------------------------

  const rpe = Number(current.rpe);

  // -------------------------------------------------------
  // 11. REST HOURS
  // -------------------------------------------------------

  const restHours = calculateRestHours(current, previous);

  // -------------------------------------------------------
  // 12. FINAL MODEL FEATURES
  // -------------------------------------------------------

  const features: ModelFeatures = {
    runs_last_7d: runsLast7d,

    distance_last_7d: distanceLast7d,

    duration_last_7d: durationLast7d,

    pace_min_per_km: paceMinPerKm,

    avg_pct_hrmax: avgPctHrMax,

    max_pct_hrmax: maxPctHrMax,

    rpe,

    rest_hours: restHours,
  };

  return {
    features,
    runsLast7d,
  };
}
