/* =========================================================
 * TYPES
 * ======================================================= */

export type ActivityForFeatures = {
  activity_id?: string;

  start_time: string;

  duration_min: number;

  distance_km: number;

  pace_min_per_km: number;

  average_hr: number;
};

export type CurrentSessionInput = {
  startTime: string;

  durationMin: number;

  distanceKm: number;

  averageHr: number;
};

export type ModelFeatures = {
  runs_last_7d: number;

  distance_last_7d: number;

  duration_last_7d: number;

  avg_hr_last_7d: number;

  avg_pace_last_7d: number;

  average_hr: number;

  rest_hours: number;
};

/* =========================================================
 * CONSTANT
 * ======================================================= */

const DAY_MS = 24 * 60 * 60 * 1000;

const HOUR_MS = 60 * 60 * 1000;

/* =========================================================
 * BASIC CALCULATION
 * ======================================================= */

/**
 * Menghitung pace dalam satuan menit/km.
 *
 * Contoh:
 * duration = 30 menit
 * distance = 5 km
 *
 * pace = 30 / 5 = 6 menit/km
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

/* =========================================================
 * AVERAGE
 * ======================================================= */

function average(values: number[]): number {
  const validValues = values.filter((value) => Number.isFinite(value));

  if (validValues.length === 0) {
    return 0;
  }

  return (
    validValues.reduce((sum, value) => sum + value, 0) / validValues.length
  );
}

/* =========================================================
 * FILTER HISTORY 7 DAYS
 * ======================================================= */

/**
 * Mengambil aktivitas yang terjadi dalam
 * 7 hari sebelum current session.
 *
 * Current session tidak ikut dihitung
 * sebagai history.
 */
function getLast7DaysActivities(
  history: ActivityForFeatures[],
  currentStartTime: string,
): ActivityForFeatures[] {
  const currentTime = new Date(currentStartTime).getTime();

  if (!Number.isFinite(currentTime)) {
    return [];
  }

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

/* =========================================================
 * REST HOURS
 * ======================================================= */

/**
 * Menghitung waktu istirahat antara
 * akhir sesi sebelumnya dengan awal
 * current session.
 */
function calculateRestHours(
  current: CurrentSessionInput,
  previous: ActivityForFeatures | null,
): number {
  /*
   * Jika belum ada aktivitas sebelumnya,
   * gunakan 7 hari sebagai fallback.
   */
  if (!previous) {
    return 168;
  }

  const previousStart = new Date(previous.start_time).getTime();

  const currentStart = new Date(current.startTime).getTime();

  if (!Number.isFinite(previousStart) || !Number.isFinite(currentStart)) {
    return 168;
  }

  /*
   * previous.end =
   * previous.start + duration
   */

  const previousEnd = previousStart + Number(previous.duration_min) * 60 * 1000;

  /*
   * Rest time:
   *
   * previous session
   *
   * start ---------- end
   *                   |
   *                   | REST
   *                   |
   *                current
   */

  const restHours = (currentStart - previousEnd) / HOUR_MS;

  /*
   * Kalau ada data overlap,
   * jangan menghasilkan angka negatif.
   */

  return Math.max(restHours, 0);
}

/* =========================================================
 * FEATURE ENGINEERING
 * ======================================================= */

/**
 * Membentuk feature untuk clustering
 * dari aktivitas lari user.
 *
 * INPUT USER:
 *
 * - tanggal/waktu
 * - jarak
 * - durasi
 * - average HR
 *
 *
 * FEATURE YANG DIHASILKAN:
 *
 * 1. runs_last_7d
 * 2. distance_last_7d
 * 3. duration_last_7d
 * 4. avg_hr_last_7d
 * 5. avg_pace_last_7d
 * 6. average_hr
 * 7. rest_hours
 */
export function buildModelFeatures(
  history: ActivityForFeatures[],
  current: CurrentSessionInput,
  previous: ActivityForFeatures | null,
): {
  features: ModelFeatures;

  runsLast7d: number;
} {
  /* =======================================================
   * 1. FILTER HISTORY
   * ===================================================== */

  const last7Days = getLast7DaysActivities(history, current.startTime);

  /* =======================================================
   * 2. RUNS LAST 7 DAYS
   * ===================================================== */

  const runsLast7d = last7Days.length;

  /* =======================================================
   * 3. DISTANCE LAST 7 DAYS
   * ===================================================== */

  const distanceLast7d = last7Days.reduce(
    (total, activity) => total + Number(activity.distance_km),
    0,
  );

  /* =======================================================
   * 4. DURATION LAST 7 DAYS
   * ===================================================== */

  const durationLast7d = last7Days.reduce(
    (total, activity) => total + Number(activity.duration_min),
    0,
  );

  /* =======================================================
   * 5. AVERAGE HR LAST 7 DAYS
   * ===================================================== */

  const avgHrLast7d =
    last7Days.length > 0
      ? average(last7Days.map((activity) => Number(activity.average_hr)))
      : current.averageHr;

  /* =======================================================
   * 6. AVERAGE PACE LAST 7 DAYS
   * ===================================================== */

  const avgPaceLast7d =
    last7Days.length > 0
      ? average(
          last7Days.map((activity) => {
            /*
             * Kalau pace sudah tersedia
             * dari database, gunakan.
             */

            const storedPace = Number(activity.pace_min_per_km);

            if (Number.isFinite(storedPace) && storedPace > 0) {
              return storedPace;
            }

            /*
             * Fallback:
             * hitung dari durasi / jarak.
             */

            return calculatePace(
              Number(activity.duration_min),
              Number(activity.distance_km),
            );
          }),
        )
      : calculatePace(current.durationMin, current.distanceKm);

  /* =======================================================
   * 7. CURRENT AVERAGE HR
   * ===================================================== */

  const currentAverageHr = Number(current.averageHr);

  /* =======================================================
   * 8. REST HOURS
   * ===================================================== */

  const restHours = calculateRestHours(current, previous);

  /* =======================================================
   * FINAL FEATURES
   * ===================================================== */

  const features: ModelFeatures = {
    runs_last_7d: runsLast7d,

    distance_last_7d: distanceLast7d,

    duration_last_7d: durationLast7d,

    avg_hr_last_7d: avgHrLast7d,

    avg_pace_last_7d: avgPaceLast7d,

    average_hr: currentAverageHr,

    rest_hours: restHours,
  };

  return {
    features,

    runsLast7d,
  };
}
