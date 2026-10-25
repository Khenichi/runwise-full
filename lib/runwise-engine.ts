/**
 * RunWise — K-Means K=2, 8 features, manual RPE.
 *
 * Preprocessing:
 * - Volume latihan: riwayat 7 hari sebelumnya
 * - Pace dan HR: sesi saat ini
 * - HRmax: 220 - umur
 * - RPE: input manual 1–10
 * - rest_hours: log1p sebelum StandardScaler
 *
 * Artifact harus berasal dari training Colab
 * dengan urutan dan preprocessing fitur yang sama.
 */

import model from "./runwise-model.json";

// =========================================================
// 1. FEATURE DEFINITIONS
// =========================================================

export const FEATURE_NAMES = [
  "runs_last_7d",
  "distance_last_7d",
  "duration_last_7d",
  "pace_min_per_km",
  "avg_pct_hrmax",
  "max_pct_hrmax",
  "rpe",
  "rest_hours",
] as const;

export type FeatureName = (typeof FEATURE_NAMES)[number];

export type Features = Record<FeatureName, number>;

export type Goal = "AEROBIC" | "TEMPO" | "INTERVAL" | "RECOVERY";

export type SessionType =
  | "EASY"
  | "LONG_EASY"
  | "TEMPO"
  | "INTERVAL"
  | "RECOVERY"
  | "REST";

export type PlanDay = {
  dayIndex: number;
  type: SessionType;
  minutes: number | null;

  targetDistanceKm?: {
    min: number;
    max: number;
  };

  targetPace?: {
    min: number;
    max: number;
  };

  description?: string;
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

// =========================================================
// 2. MODEL ARTIFACT
// =========================================================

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

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

// =========================================================
// 3. MODEL VALIDATION

// =========================================================

export function assertModelReady(): void {
  const n = FEATURE_NAMES.length;

  const valid =
    typeof artifact.version === "string" &&
    artifact.version.length > 0 &&
    typeof artifact.algorithm === "string" &&
    artifact.algorithm.toLowerCase().replace(/[\s_-]/g, "") === "kmeans" &&
    artifact.n_clusters === 2 &&
    Array.isArray(artifact.feature_order) &&
    artifact.feature_order.length === n &&
    FEATURE_NAMES.every((name, i) => artifact.feature_order[i] === name) &&
    Array.isArray(artifact.scaler_mean) &&
    artifact.scaler_mean.length === n &&
    Array.isArray(artifact.scaler_scale) &&
    artifact.scaler_scale.length === n &&
    Array.isArray(artifact.cluster_centers_scaled) &&
    artifact.cluster_centers_scaled.length === artifact.n_clusters &&
    artifact.cluster_centers_scaled.every(
      (center) => Array.isArray(center) && center.length === n,
    ) &&
    artifact.scaler_mean.every(Number.isFinite) &&
    artifact.scaler_scale.every((x) => Number.isFinite(x) && x > 0) &&
    artifact.cluster_centers_scaled.every((center) =>
      center.every(Number.isFinite),
    ) &&
    artifact.rest_hours_transform === "log1p" &&
    artifact.history_window_days === 7 &&
    artifact.history_excludes_current_session === true;

  if (!valid) {
    throw new Error(
      "Artifact ML tidak sesuai dengan K-Means K=2 " +
        "dan 8 fitur RunWise. " +
        "Periksa lib/runwise-model.json dan hasil ekspor Colab.",
    );
  }
}

// =========================================================
// 4. HELPERS
// =========================================================

function parseTime(value: string, label: string): number {
  const time = Date.parse(value);

  if (!Number.isFinite(time)) {
    throw new Error(`${label} tidak valid.`);
  }

  return time;
}

function validPositive(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

function validateCurrent(current: ActivityRow): number {
  const currentTime = parseTime(current.start_time, "Waktu sesi");

  if (
    !validPositive(current.distance_km) ||
    !validPositive(current.duration_min)
  ) {
    throw new Error("Jarak dan durasi sesi harus lebih besar dari nol.");
  }

  if (
    !Number.isInteger(current.age_years) ||
    current.age_years < 18 ||
    current.age_years > 90
  ) {
    throw new Error("Usia pengguna harus antara 18–90 tahun.");
  }

  if (
    !validPositive(current.average_hr) ||
    !validPositive(current.peak_hr) ||
    current.peak_hr < current.average_hr
  ) {
    throw new Error("Average HR dan maximum HR sesi tidak valid.");
  }

  if (!Number.isInteger(current.rpe) || current.rpe < 1 || current.rpe > 10) {
    throw new Error("RPE harus berupa bilangan bulat antara 1–10.");
  }

  return currentTime;
}

// =========================================================
// 5. FEATURE ENGINEERING
// =========================================================

/**
 * Menghasilkan 8 RAW features.
 *
 * Transformasi log1p(rest_hours) dilakukan
 * hanya pada predictCluster(), sebelum scaling.
 */

export function buildFeatures(
  history: ActivityRow[],
  current: ActivityRow,
  previous: ActivityRow | null,
): Features {
  const currentTime = validateCurrent(current);

  const cutoff = currentTime - 7 * DAY_MS;

  // -------------------------------------------------------
  // A. RIWAYAT 7 HARI
  // -------------------------------------------------------

  const prior = history.filter((activity) => {
    const time = Date.parse(activity.start_time);

    return Number.isFinite(time) && time >= cutoff && time < currentTime;
  });

  for (const activity of prior) {
    if (
      !validPositive(activity.distance_km) ||
      !validPositive(activity.duration_min)
    ) {
      throw new Error("Riwayat sesi memiliki jarak atau durasi tidak valid.");
    }
  }

  // -------------------------------------------------------
  // B. CARI SESI SEBELUMNYA
  // -------------------------------------------------------

  const earlier = [
    ...history.filter((activity) => {
      const time = Date.parse(activity.start_time);

      return Number.isFinite(time) && time < currentTime;
    }),

    ...(previous ? [previous] : []),
  ].filter((activity) => {
    const time = Date.parse(activity.start_time);

    return Number.isFinite(time) && time < currentTime;
  });

  earlier.sort((a, b) => Date.parse(b.start_time) - Date.parse(a.start_time));

  const latestPrevious = earlier[0];

  if (!latestPrevious) {
    throw new Error(
      "Minimal diperlukan satu sesi sebelumnya " +
        "untuk menghitung rest_hours. " +
        "Tambahkan riwayat latihan terlebih dahulu.",
    );
  }

  if (!validPositive(latestPrevious.duration_min)) {
    throw new Error("Durasi sesi sebelumnya tidak valid.");
  }

  // -------------------------------------------------------
  // C. REST HOURS
  // -------------------------------------------------------

  const previousEnd =
    parseTime(latestPrevious.start_time, "Waktu sesi sebelumnya") +
    latestPrevious.duration_min * 60_000;

  const restHours = (currentTime - previousEnd) / HOUR_MS;

  if (!Number.isFinite(restHours) || restHours < 0) {
    throw new Error(
      "Sesi saling tumpang tindih atau " + "waktu istirahat tidak valid.",
    );
  }

  // -------------------------------------------------------
  // D. HR MAX
  // -------------------------------------------------------

  const hrMax = 220 - current.age_years;

  // -------------------------------------------------------
  // E. FINAL 8 FEATURES
  // -------------------------------------------------------

  const features: Features = {
    // Riwayat 7 hari
    runs_last_7d: prior.length,

    distance_last_7d: prior.reduce(
      (sum, activity) => sum + activity.distance_km,
      0,
    ),

    duration_last_7d: prior.reduce(
      (sum, activity) => sum + activity.duration_min,
      0,
    ),

    // Sesi saat ini
    pace_min_per_km: current.duration_min / current.distance_km,

    avg_pct_hrmax: (current.average_hr / hrMax) * 100,

    max_pct_hrmax: (current.peak_hr / hrMax) * 100,

    rpe: current.rpe,

    // Recovery
    rest_hours: restHours,
  };

  for (const name of FEATURE_NAMES) {
    if (!Number.isFinite(features[name])) {
      throw new Error(`Nilai fitur ${name} tidak valid.`);
    }
  }

  return features;
}

// =========================================================
// 6. PREDICT CLUSTER
// =========================================================

export function predictCluster(features: Features): {
  clusterLabel: 0 | 1;
  distances: number[];
  modelVersion: string;
} {
  assertModelReady();

  // -------------------------------------------------------
  // A. TRANSFORM & STANDARDIZE
  // -------------------------------------------------------

  const scaled = FEATURE_NAMES.map((name, index) => {
    let value = features[name];

    if (!Number.isFinite(value)) {
      throw new Error(`Fitur ${name} tidak valid.`);
    }

    // Transformasi rest_hours sesuai Colab
    if (name === "rest_hours") {
      if (value < 0) {
        throw new Error("rest_hours tidak boleh negatif.");
      }

      value = Math.log1p(value);
    }

    return (value - artifact.scaler_mean[index]) / artifact.scaler_scale[index];
  });

  // -------------------------------------------------------
  // B. EUCLIDEAN DISTANCE
  // -------------------------------------------------------

  const distances = artifact.cluster_centers_scaled.map((center) =>
    Math.sqrt(
      center.reduce(
        (sum, centroidValue, index) =>
          sum + (scaled[index] - centroidValue) ** 2,
        0,
      ),
    ),
  );

  if (distances.some((distance) => !Number.isFinite(distance))) {
    throw new Error("Jarak ke centroid tidak valid.");
  }

  // -------------------------------------------------------
  // C. NEAREST CENTROID
  // -------------------------------------------------------

  const clusterLabel: 0 | 1 = distances[0] <= distances[1] ? 0 : 1;

  return {
    clusterLabel,
    distances,
    modelVersion: artifact.version,
  };
}

// =========================================================
// 7. RECOMMENDATION RULES
// =========================================================

/**
 * Aturan rekomendasi operasional.
 *
 * BUKAN hasil yang dipelajari langsung oleh K-Means.
 * Perlu divalidasi bersama coach.
 */

const TARGET_MAX: Record<Goal, Record<0 | 1, number>> = {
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

type PlanInput = {
  cluster: 0 | 1;
  goal: Goal;
  recentWeeklyFrequency: number;
  recoveryReady: boolean;
  hasWarningSymptoms: boolean;
  availableDays: number[];

  referencePaceMinPerKm?: number;
};

type PlanResult = {
  frequency: number;
  days: PlanDay[];
  reason: string;
  requiresReview: boolean;
};

// =========================================================
// 8. GENERATE TRAINING PLAN
// =========================================================

function restWeek(): PlanDay[] {
  return Array.from({ length: 7 }, (_, dayIndex) => ({
    dayIndex,
    type: "REST" as const,
    minutes: null,
  }));
}

function combinations(items: number[], count: number): number[][] {
  if (count === 0) {
    return [[]];
  }

  if (items.length < count) {
    return [];
  }

  return [
    ...combinations(items.slice(1), count - 1).map((combination) => [
      items[0],
      ...combination,
    ]),

    ...combinations(items.slice(1), count),
  ];
}

const SESSION_GUIDE: Record<
  Exclude<SessionType, "REST">,
  {
    paceFactorMin: number;
    paceFactorMax: number;
    description: string;
  }
> = {
  EASY: {
    paceFactorMin: 1.05,
    paceFactorMax: 1.15,
    description:
      "Lari santai dengan ritme nyaman. Kamu masih bisa berbicara saat berlari.",
  },
  LONG_EASY: {
    paceFactorMin: 1.1,
    paceFactorMax: 1.2,
    description:
      "Lari santai dengan durasi lebih panjang. Fokus pada daya tahan, bukan kecepatan.",
  },
  TEMPO: {
    paceFactorMin: 0.95,
    paceFactorMax: 1.05,
    description:
      "Latihan dengan intensitas sedang hingga berat yang tetap terkendali. Sertakan pemanasan dan pendinginan.",
  },
  INTERVAL: {
    paceFactorMin: 1,
    paceFactorMax: 1,
    description:
      "Latihan bergantian antara lari lebih cepat dan pemulihan. Target jarak total tidak ditentukan dari satu pace.",
  },
  RECOVERY: {
    paceFactorMin: 1.15,
    paceFactorMax: 1.3,
    description:
      "Lari sangat ringan untuk pemulihan. Boleh diselingi jalan kaki.",
  },
};

function enrichPlanDay(day: PlanDay, referencePace?: number): PlanDay {
  if (day.type === "REST" || day.minutes === null) {
    return {
      ...day,
      description: "Hari istirahat untuk membantu pemulihan tubuh.",
    };
  }

  const guide = SESSION_GUIDE[day.type];

  if (
    referencePace === undefined ||
    !Number.isFinite(referencePace) ||
    referencePace <= 0 ||
    day.type === "INTERVAL"
  ) {
    return {
      ...day,
      description: guide.description,
    };
  }

  const paceMin = referencePace * guide.paceFactorMin;
  const paceMax = referencePace * guide.paceFactorMax;

  return {
    ...day,
    targetPace: {
      min: paceMin,
      max: paceMax,
    },
    targetDistanceKm: {
      min: Math.round((day.minutes / paceMax) * 10) / 10,
      max: Math.round((day.minutes / paceMin) * 10) / 10,
    },
    description: guide.description,
  };
}

export function makePlan(input: PlanInput): PlanResult {
  // -------------------------------------------------------
  // A. SAFETY CHECK
  // -------------------------------------------------------

  if (input.hasWarningSymptoms) {
    return {
      frequency: 0,
      days: restWeek(),
      reason:
        "Ada keluhan fisik yang perlu ditinjau. " +
        "Jadwal otomatis tidak diterbitkan.",
      requiresReview: true,
    };
  }

  // -------------------------------------------------------
  // B. FREQUENCY LIMIT
  // -------------------------------------------------------

  const validDays = [...new Set(input.availableDays)]
    .filter((day) => Number.isInteger(day) && day >= 0 && day <= 6)
    .sort((a, b) => a - b);

  const candidate = TARGET_MAX[input.goal][input.cluster];

  const baseline = Number.isFinite(input.recentWeeklyFrequency)
    ? Math.max(0, Math.floor(input.recentWeeklyFrequency))
    : 0;

  const cap = input.recoveryReady ? candidate : Math.min(candidate, 2);

  const frequency = Math.min(cap, baseline, validDays.length);

  if (frequency < 1) {
    return {
      frequency: 0,
      days: restWeek(),
      reason:
        "Riwayat latihan atau hari tersedia " +
        "belum mencukupi untuk menyusun jadwal.",
      requiresReview: true,
    };
  }

  // -------------------------------------------------------
  // C. PILIH HARI LATIHAN
  // -------------------------------------------------------

  const preferred = PRESET[frequency] ?? [];

  const choices = combinations(validDays, frequency);

  const score = (days: number[]): number => {
    // Hitung jarak antarhari termasuk
    // jarak Minggu ke Senin (siklus mingguan).
    const gaps = days.map((day, index) =>
      index === days.length - 1 ? days[0] + 7 - day : days[index + 1] - day,
    );

    const minGap = Math.min(...gaps);

    const preferencePenalty = days.reduce(
      (sum, day, index) => sum + Math.abs(day - (preferred[index] ?? day)),
      0,
    );

    return minGap * 100 - preferencePenalty;
  };

  const chosen = choices.sort((a, b) => score(b) - score(a))[0] ?? [];

  // -------------------------------------------------------
  // D. SESI INTENSITAS TINGGI
  // -------------------------------------------------------

  const hardAllowed =
    input.recoveryReady &&
    baseline >= 3 &&
    frequency >= 3 &&
    (input.goal === "TEMPO" || input.goal === "INTERVAL");

  const hardIndex = hardAllowed ? Math.floor(chosen.length / 2) : -1;

  // -------------------------------------------------------
  // E. GENERATE JADWAL 7 HARI
  // -------------------------------------------------------

  const days: PlanDay[] = Array.from({ length: 7 }, (_, dayIndex): PlanDay => {
    const index = chosen.indexOf(dayIndex);

    if (index < 0) {
      return {
        dayIndex,
        type: "REST",
        minutes: null,
      };
    }

    if (index === hardIndex) {
      return {
        dayIndex,
        type: input.goal === "TEMPO" ? "TEMPO" : "INTERVAL",
        minutes: 25,
      };
    }

    if (input.goal === "RECOVERY" || !input.recoveryReady) {
      return {
        dayIndex,
        type: "RECOVERY",
        minutes: 20,
      };
    }

    if (
      input.goal === "AEROBIC" &&
      index === chosen.length - 1 &&
      frequency >= 3
    ) {
      return {
        dayIndex,
        type: "LONG_EASY",
        minutes: 40,
      };
    }

    return {
      dayIndex,
      type: "EASY",
      minutes: 30,
    };
  });

  // -------------------------------------------------------
  // F. RESULT
  // -------------------------------------------------------

  const detailedDays = days.map((day) =>
    enrichPlanDay(day, input.referencePaceMinPerKm),
  );

  return {
    frequency,
    days: detailedDays,
    requiresReview: false,

    reason:
      `Fokus ${input.goal}; ` +
      `riwayat ${baseline} sesi/minggu; ` +
      `batas prototipe ${candidate} sesi/minggu; ` +
      `direkomendasikan ${frequency} sesi ` +
      `sesuai kondisi dan ketersediaan.`,
  };
}
