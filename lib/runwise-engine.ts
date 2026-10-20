
/**
 * RunWise - K-Means K=2
 * 8 Features + Manual RPE
 *
 * Preprocessing mengikuti model Colab:
 * - Volume latihan: riwayat 7 hari sebelumnya
 * - Pace dan HR: sesi saat ini
 * - RPE: input manual 1-10
 * - rest_hours: log1p sebelum StandardScaler
 */

import model from './runwise-model.json';

// ============================================================
// 1. FEATURE DEFINITIONS
// ============================================================

export const FEATURE_NAMES = [
  'runs_last_7d',
  'distance_last_7d',
  'duration_last_7d',
  'pace_min_per_km',
  'avg_pct_hrmax',
  'max_pct_hrmax',
  'rpe',
  'rest_hours',
] as const;

export type FeatureName = typeof FEATURE_NAMES[number];

export type Features = Record<FeatureName, number>;

export type Goal =
  | 'AEROBIC'
  | 'TEMPO'
  | 'INTERVAL'
  | 'RECOVERY';

export type SessionType =
  | 'EASY'
  | 'LONG_EASY'
  | 'TEMPO'
  | 'INTERVAL'
  | 'RECOVERY'
  | 'REST';

export type PlanDay = {
  dayIndex: number;
  type: SessionType;
  minutes: number | null;
};

export type ActivityRow = {
  activity_id?: string;
  start_time: string;
  duration_min: number;
  distance_km: number;
  pace_min_per_km: number;
  average_hr: number;
  peak_hr: number;
  rpe: number;
  age_years: number;
};

// ============================================================
// 2. MODEL ARTIFACT
// ============================================================

type ModelJSON = {
  version: string;
  algorithm: string;
  n_clusters: number;
  feature_order: string[];
  scaler_mean: number[];
  scaler_scale: number[];
  cluster_centers_scaled: number[][];
  rest_hours_transform?: string;
  history_window_days?: number;
  history_excludes_current_session?: boolean;
  rpe_source?: string;
};

const artifact = model as ModelJSON;

export function assertModelReady() {
  const featureCount = FEATURE_NAMES.length;

  const valid =
    artifact.n_clusters === 2 &&
    artifact.feature_order?.length === featureCount &&
    FEATURE_NAMES.every(
      (feature, index) =>
        artifact.feature_order[index] === feature
    ) &&
    artifact.scaler_mean?.length === featureCount &&
    artifact.scaler_scale?.length === featureCount &&
    artifact.cluster_centers_scaled?.length === 2 &&
    artifact.cluster_centers_scaled.every(
      (center) => center.length === featureCount
    ) &&
    [
      ...artifact.scaler_mean,
      ...artifact.scaler_scale,
      ...artifact.cluster_centers_scaled.flat(),
    ].every(Number.isFinite) &&
    artifact.scaler_scale.every(
      (value) => value > 0
    ) &&
    artifact.rest_hours_transform === 'log1p' &&
    artifact.history_window_days === 7 &&
    artifact.history_excludes_current_session === true;

  if (!valid) {
    throw new Error(
      'Model K-Means tidak sesuai dengan 8 fitur RunWise. ' +
      'Periksa runwise-model.json hasil Colab.'
    );
  }
}

// ============================================================
// 3. HELPER
// ============================================================

const hoursBetween = (
  later: string,
  earlier: string
) => {
  return (
    Date.parse(later) - Date.parse(earlier)
  ) / 3_600_000;
};

function getEndTime(activity: ActivityRow) {
  return new Date(
    Date.parse(activity.start_time) +
    activity.duration_min * 60_000
  ).toISOString();
}

// ============================================================
// 4. FEATURE ENGINEERING
// ============================================================

export function buildFeatures(
  history: ActivityRow[],
  current: ActivityRow,
  previous: ActivityRow | null
): Features {

  if (!previous) {
    throw new Error(
      'Minimal diperlukan satu sesi sebelumnya ' +
      'untuk menghitung rest_hours.'
    );
  }

  const currentTime = Date.parse(current.start_time);

  if (!Number.isFinite(currentTime)) {
    throw new Error('Tanggal aktivitas tidak valid.');
  }

  if (
    !Number.isFinite(current.age_years) ||
    current.age_years <= 0 ||
    current.age_years >= 100
  ) {
    throw new Error('Usia tidak valid.');
  }

  if (
    !Number.isFinite(current.duration_min) ||
    current.duration_min <= 0 ||
    !Number.isFinite(current.distance_km) ||
    current.distance_km <= 0
  ) {
    throw new Error('Jarak atau durasi tidak valid.');
  }

  if (
    !Number.isFinite(current.average_hr) ||
    !Number.isFinite(current.peak_hr) ||
    current.average_hr <= 0 ||
    current.peak_hr < current.average_hr
  ) {
    throw new Error('Data heart rate tidak valid.');
  }

  if (
    !Number.isInteger(current.rpe) ||
    current.rpe < 1 ||
    current.rpe > 10
  ) {
    throw new Error('RPE harus antara 1 sampai 10.');
  }

  // ----------------------------------------------------------
  // A. RIWAYAT 7 HARI
  // ----------------------------------------------------------

  const cutoff =
    currentTime - 7 * 24 * 60 * 60 * 1000;

  const prior = history.filter((activity) => {
    const time = Date.parse(activity.start_time);

    return (
      Number.isFinite(time) &&
      time >= cutoff &&
      time < currentTime
    );
  });

  const runsLast7d = prior.length;

  const distanceLast7d = prior.reduce(
    (sum, activity) =>
      sum + activity.distance_km,
    0
  );

  const durationLast7d = prior.reduce(
    (sum, activity) =>
      sum + activity.duration_min,
    0
  );

  // ----------------------------------------------------------
  // B. PACE SESI SAAT INI
  // ----------------------------------------------------------

  const paceMinPerKm =
    current.duration_min / current.distance_km;

  // ----------------------------------------------------------
  // C. HEART RATE SESI SAAT INI
  // ----------------------------------------------------------

  const hrMax = 220 - current.age_years;

  if (hrMax <= 0) {
    throw new Error('HRmax tidak valid.');
  }

  const avgPctHrmax =
    (current.average_hr / hrMax) * 100;

  const maxPctHrmax =
    (current.peak_hr / hrMax) * 100;

  // ----------------------------------------------------------
  // D. REST HOURS
  // ----------------------------------------------------------

  const previousEnd = getEndTime(previous);

  const restHours = hoursBetween(
    current.start_time,
    previousEnd
  );

  if (
    !Number.isFinite(restHours) ||
    restHours < 0
  ) {
    throw new Error(
      'Jeda antar sesi tidak valid. ' +
      'Periksa urutan waktu aktivitas.'
    );
  }

  // ----------------------------------------------------------
  // E. RETURN 8 FEATURES
  // ----------------------------------------------------------

  const features: Features = {
    runs_last_7d: runsLast7d,
    distance_last_7d: distanceLast7d,
    duration_last_7d: durationLast7d,
    pace_min_per_km: paceMinPerKm,
    avg_pct_hrmax: avgPctHrmax,
    max_pct_hrmax: maxPctHrmax,
    rpe: current.rpe,
    rest_hours: restHours,
  };

  for (const feature of FEATURE_NAMES) {
    if (!Number.isFinite(features[feature])) {
      throw new Error(
        `Fitur tidak valid: ${feature}`
      );
    }
  }

  return features;
}

// ============================================================
// 5. PREDICT CLUSTER
// ============================================================

export function predictCluster(features: Features) {

  assertModelReady();

  const scaled = FEATURE_NAMES.map(
    (feature, index) => {

      let value = features[feature];

      // Sama seperti notebook Colab:
      // log1p(rest_hours) sebelum StandardScaler.

      if (feature === 'rest_hours') {
        if (value < 0) {
          throw new Error(
            'rest_hours tidak boleh negatif.'
          );
        }

        value = Math.log1p(value);
      }

      if (!Number.isFinite(value)) {
        throw new Error(
          `Fitur tidak valid: ${feature}`
        );
      }

      return (
        value - artifact.scaler_mean[index]
      ) / artifact.scaler_scale[index];
    }
  );

  const distances =
    artifact.cluster_centers_scaled.map(
      (center) =>
        Math.sqrt(
          center.reduce(
            (sum, centroidValue, index) =>
              sum +
              (scaled[index] - centroidValue) ** 2,
            0
          )
        )
    );

  const clusterLabel =
    distances[0] <= distances[1] ? 0 : 1;

  return {
    clusterLabel: clusterLabel as 0 | 1,
    distances,
    modelVersion: artifact.version,
  };
}

// ============================================================
// 6. RECOMMENDATION RULES
// ============================================================

/**
 * Interpretasi berdasarkan centroid model terbaru:
 *
 * Cluster 0: volume latihan relatif rendah
 * Cluster 1: volume latihan relatif tinggi
 *
 * Nilai di bawah merupakan batas prototipe,
 * bukan rekomendasi medis individual.
 */

const TARGET_MAX: Record<
  Goal,
  Record<0 | 1, number>
> = {
  AEROBIC: {
    0: 3,
    1: 5,
  },

  TEMPO: {
    0: 3,
    1: 4,
  },

  INTERVAL: {
    0: 3,
    1: 4,
  },

  RECOVERY: {
    0: 2,
    1: 3,
  },
};

const PRESET: Record<number, number[]> = {
  0: [],
  1: [2],
  2: [1, 4],
  3: [0, 2, 5],
  4: [0, 2, 4, 6],
  5: [0, 1, 3, 4, 6],
};

// ============================================================
// 7. GENERATE TRAINING PLAN
// ============================================================

export function makePlan(input: {
  cluster: 0 | 1;
  goal: Goal;
  recentWeeklyFrequency: number;
  recoveryReady: boolean;
  hasWarningSymptoms: boolean;
  availableDays: number[];
}): {
  frequency: number;
  days: PlanDay[];
  reason: string;
  requiresReview: boolean;
} {

  const restDays = (): PlanDay[] =>
    Array.from(
      { length: 7 },
      (_, dayIndex) => ({
        dayIndex,
        type: 'REST' as SessionType,
        minutes: null,
      })
    );

  // ----------------------------------------------------------
  // A. SAFETY CHECK
  // ----------------------------------------------------------

  if (input.hasWarningSymptoms) {
    return {
      frequency: 0,
      days: restDays(),
      reason:
        'Ada gejala atau nyeri yang perlu ditinjau. ' +
        'Jadwal otomatis tidak diterbitkan.',
      requiresReview: true,
    };
  }

  // ----------------------------------------------------------
  // B. FREQUENCY LIMIT
  // ----------------------------------------------------------

  const candidate =
    TARGET_MAX[input.goal][input.cluster];

  const baseline = Math.max(
    0,
    Math.floor(input.recentWeeklyFrequency)
  );

  const validDays = [
    ...new Set(input.availableDays),
  ]
    .filter(
      (day) =>
        Number.isInteger(day) &&
        day >= 0 &&
        day <= 6
    )
    .sort((a, b) => a - b);

  const cap = input.recoveryReady
    ? candidate
    : Math.min(candidate, 2);

  // Tidak otomatis meningkatkan frekuensi
  // melebihi riwayat latihan terakhir.

  const frequency = Math.min(
    cap,
    baseline,
    validDays.length
  );

  if (frequency === 0) {
    return {
      frequency: 0,
      days: restDays(),
      reason:
        'Belum ada cukup riwayat atau hari tersedia. ' +
        'Diperlukan asesmen awal.',
      requiresReview: true,
    };
  }

  // ----------------------------------------------------------
  // C. PILIH HARI LATIHAN
  // ----------------------------------------------------------

  const combinations = (
    items: number[],
    count: number
  ): number[][] => {

    if (count === 0) return [[]];

    if (items.length === 0) return [];

    return [
      ...combinations(
        items.slice(1),
        count - 1
      ).map(
        (combination) => [
          items[0],
          ...combination,
        ]
      ),

      ...combinations(
        items.slice(1),
        count
      ),
    ];
  };

  const preferred = PRESET[frequency] || [];

  const choices = combinations(
    validDays,
    frequency
  );

  const score = (days: number[]) => {

    const gaps = days
      .slice(1)
      .map(
        (day, index) =>
          day - days[index]
      );

    const minGap = gaps.length
      ? Math.min(...gaps)
      : 7;

    return (
      minGap * 100 -
      days.reduce(
        (sum, day, index) =>
          sum +
          Math.abs(
            day - (preferred[index] ?? day)
          ),
        0
      )
    );
  };

  const chosen =
    choices.sort(
      (a, b) => score(b) - score(a)
    )[0] || [];

  // ----------------------------------------------------------
  // D. SESI INTENSITAS TINGGI
  // ----------------------------------------------------------

  const hardAllowed =
    input.recoveryReady &&
    baseline >= 3 &&
    frequency >= 3 &&
    (
      input.goal === 'TEMPO' ||
      input.goal === 'INTERVAL'
    );

  const hardIndex = hardAllowed
    ? Math.floor(chosen.length / 2)
    : -1;

  // ----------------------------------------------------------
  // E. GENERATE JADWAL 7 HARI
  // ----------------------------------------------------------

  const days: PlanDay[] = Array.from(
    { length: 7 },
    (_, dayIndex) => {

      const index = chosen.indexOf(dayIndex);

      if (index < 0) {
        return {
          dayIndex,
          type: 'REST',
          minutes: null,
        };
      }

      if (index === hardIndex) {
        return {
          dayIndex,
          type: input.goal as
            | 'TEMPO'
            | 'INTERVAL',
          minutes: 25,
        };
      }

      if (
        input.goal === 'RECOVERY' ||
        !input.recoveryReady
      ) {
        return {
          dayIndex,
          type: 'RECOVERY',
          minutes: 20,
        };
      }

      if (
        input.goal === 'AEROBIC' &&
        index === chosen.length - 1 &&
        frequency >= 3
      ) {
        return {
          dayIndex,
          type: 'LONG_EASY',
          minutes: 40,
        };
      }

      return {
        dayIndex,
        type: 'EASY',
        minutes: 30,
      };
    }
  );

  return {
    frequency,
    days,
    requiresReview: false,

    reason:
      `fokus ${input.goal}, ` +
      `riwayat ${baseline} sesi/minggu. ` +
      `Batas frekuensi ${candidate} sesi. `,
  };
}
