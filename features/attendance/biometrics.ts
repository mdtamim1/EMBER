export const EMBEDDING_DIMENSION = 128;

export const FACE_ANGLES = ['center', 'left', 'right', 'up', 'down'] as const;
export type FaceAngle = (typeof FACE_ANGLES)[number];

export interface FaceAngleSample {
  angle: FaceAngle;
  embedding: number[];
}

export interface StoredFaceEnrollment {
  version: 1;
  model: 'face_recognition_v1';
  enrolledAt: string;
  centroid: number[];
  samples: FaceAngleSample[];
}

export interface FaceMatchComparison {
  score: number;
  centroidScore: number;
  bestAngleScore: number;
  bestAngle: FaceAngle;
}

export function isValidEmbedding(vec: unknown): vec is number[] {
  if (!Array.isArray(vec) || vec.length !== EMBEDDING_DIMENSION) {
    return false;
  }
  let normSq = 0;
  for (let i = 0; i < vec.length; i += 1) {
    const v = vec[i];
    if (typeof v !== 'number' || !Number.isFinite(v)) {
      return false;
    }
    normSq += v * v;
  }
  return normSq > 1e-6;
}

export function normalizeEmbedding(vec: number[]): number[] {
  let normSq = 0;
  for (let i = 0; i < vec.length; i += 1) {
    normSq += vec[i] * vec[i];
  }
  const norm = Math.sqrt(normSq);
  if (norm < 1e-8) {
    throw new Error('Cannot normalize zero-norm face embedding.');
  }
  return vec.map((v) => Number((v / norm).toFixed(6)));
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length !== EMBEDDING_DIMENSION) {
    throw new Error(`Expected ${EMBEDDING_DIMENSION}-D embeddings.`);
  }
  let dot = 0;
  let normASq = 0;
  let normBSq = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    normASq += a[i] * a[i];
    normBSq += b[i] * b[i];
  }
  const denom = Math.sqrt(normASq) * Math.sqrt(normBSq);
  if (denom < 1e-8) return 0;
  const raw = dot / denom;
  return Math.max(0, Math.min(1, raw));
}

export function computeCentroid(embeddings: number[][]): number[] {
  if (embeddings.length === 0) {
    throw new Error('At least one embedding is required to compute centroid.');
  }
  const sum = new Array<number>(EMBEDDING_DIMENSION).fill(0);
  for (const vec of embeddings) {
    const unit = normalizeEmbedding(vec);
    for (let i = 0; i < EMBEDDING_DIMENSION; i += 1) {
      sum[i] += unit[i];
    }
  }
  return normalizeEmbedding(sum);
}

/**
 * Ensures captured 5-angle enrollment samples are not duplicated/replayed identical vectors.
 */
export function hasDistinctSamples(embeddings: number[][]): boolean {
  if (embeddings.length < 2) return true;
  let allNearIdentical = true;
  for (let i = 0; i < embeddings.length; i += 1) {
    for (let j = i + 1; j < embeddings.length; j += 1) {
      if (cosineSimilarity(embeddings[i], embeddings[j]) < 0.9995) {
        allNearIdentical = false;
        break;
      }
    }
    if (!allNearIdentical) break;
  }
  return !allNearIdentical;
}

export function buildFaceEnrollmentPayload(samples: FaceAngleSample[]): StoredFaceEnrollment {
  if (samples.length !== FACE_ANGLES.length) {
    throw new Error(`Expected ${FACE_ANGLES.length} angle samples.`);
  }
  const normalizedSamples = samples.map((sample) => {
    if (!isValidEmbedding(sample.embedding)) {
      throw new Error(`Invalid embedding vector for angle "${sample.angle}".`);
    }
    return {
      angle: sample.angle,
      embedding: normalizeEmbedding(sample.embedding),
    };
  });

  const vectors = normalizedSamples.map((s) => s.embedding);
  if (!hasDistinctSamples(vectors)) {
    throw new Error('Enrollment samples appear identical. Capture 5 live angle frames.');
  }

  return {
    version: 1,
    model: 'face_recognition_v1',
    enrolledAt: new Date().toISOString(),
    centroid: computeCentroid(vectors),
    samples: normalizedSamples,
  };
}

export function compareProbeAgainstEnrollment(
  probe: number[],
  enrollment: StoredFaceEnrollment,
): FaceMatchComparison {
  if (!isValidEmbedding(probe)) {
    throw new Error('Invalid probe embedding vector.');
  }
  const normProbe = normalizeEmbedding(probe);
  const centroidScore = cosineSimilarity(normProbe, enrollment.centroid);

  let bestAngleScore = 0;
  let bestAngle: FaceAngle = 'center';

  for (const sample of enrollment.samples) {
    const score = cosineSimilarity(normProbe, sample.embedding);
    if (score > bestAngleScore) {
      bestAngleScore = score;
      bestAngle = sample.angle;
    }
  }

  const combined = Math.max(centroidScore, bestAngleScore);
  return {
    score: Number(combined.toFixed(4)),
    centroidScore: Number(centroidScore.toFixed(4)),
    bestAngleScore: Number(bestAngleScore.toFixed(4)),
    bestAngle,
  };
}

export function parseStoredEnrollment(raw: unknown): StoredFaceEnrollment | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Partial<StoredFaceEnrollment>;
  if (
    candidate.version !== 1 ||
    !isValidEmbedding(candidate.centroid) ||
    !Array.isArray(candidate.samples) ||
    candidate.samples.length === 0
  ) {
    return null;
  }

  const validSamples = candidate.samples.filter(
    (s): s is FaceAngleSample =>
      Boolean(s) && FACE_ANGLES.includes(s.angle) && isValidEmbedding(s.embedding),
  );
  if (validSamples.length === 0) return null;

  return {
    version: 1,
    model: 'face_recognition_v1',
    enrolledAt: typeof candidate.enrolledAt === 'string' ? candidate.enrolledAt : '',
    centroid: normalizeEmbedding(candidate.centroid),
    samples: validSamples.map((s) => ({
      angle: s.angle,
      embedding: normalizeEmbedding(s.embedding),
    })),
  };
}
