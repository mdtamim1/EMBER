export {
  buildFaceEnrollmentPayload,
  compareProbeAgainstEnrollment,
  computeCentroid,
  cosineSimilarity,
  EMBEDDING_DIMENSION,
  FACE_ANGLES,
  hasDistinctSamples,
  isValidEmbedding,
  normalizeEmbedding,
  parseStoredEnrollment,
  type FaceAngle,
  type FaceAngleSample,
  type FaceMatchComparison,
  type StoredFaceEnrollment,
} from './biometrics';
export {
  captureVideoFrameAsJpeg,
  mapCameraError,
  requestFrontCameraStream,
  stopMediaStream,
  type CameraErrorInfo,
} from './camera';
export {
  ANGLE_GUIDE_LABELS,
  computeEyeAspectRatio,
  computeHeadPoseMetrics,
  LivenessTracker,
  matchesTargetAngle,
  type HeadPoseMetrics,
  type LivenessProofPayload,
  type LivenessSnapshot,
  type Point2D,
} from './liveness';
