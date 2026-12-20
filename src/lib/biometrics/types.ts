export type BiometricMethod = 'FACE' | 'FINGERPRINT';

export type BiometricAvailabilityState = 'AVAILABLE' | 'UNAVAILABLE';

/**
 * Legacy-compatible high-level provider state.
 * READY === actually configured AND passed health check.
 * NOT_CONFIGURED === missing credentials/SDK/hardware.
 * OFFLINE === credentials exist, but health check failed or timed out.
 */
export type BiometricProviderState = 'NOT_CONFIGURED' | 'READY' | 'OFFLINE';

export type BiometricPolicyCase =
  | 'BOTH_DISABLED'
  | 'FACE_ONLY'
  | 'FINGERPRINT_ONLY'
  | 'BOTH_REQUIRED';

export interface BiometricAdapterCapabilities {
  enrollment: boolean;
  verification: boolean;
  livenessDetection: boolean;
  requiresHardware: boolean;
  sdkPackage: string | null;
  officialDocsUrl: string;
  pricingSummary: string;
  missingRequirements: string[];
}

export interface BiometricHardwareCheck {
  deviceType: 'CAMERA' | 'FINGERPRINT_SCANNER';
  availability: BiometricAvailabilityState;
  detectedDevices: string[];
  serviceStatus?: string | null;
  reason: string;
  checkedAt: string;
  browserCheckRecommended: boolean;
}

export interface BiometricProviderDescriptor {
  method: BiometricMethod;
  providerId: string;
  displayName: string;
  adapterKind: string;
  availability: BiometricAvailabilityState;
  state: BiometricProviderState;
  connectivityVerified: boolean;
  hardwareRequirement: string;
  endpointConfigured: boolean;
  signingSecretConfigured: boolean;
  credentialsConfigured: boolean;
  statusMessage: string;
  reason: string | null;
  checkedAt: string;
  capabilities: BiometricAdapterCapabilities;
  hardware: BiometricHardwareCheck;
}

export interface BiometricAdapterCatalogEntry {
  adapterId: string;
  method: BiometricMethod;
  displayName: string;
  configured: boolean;
  availability: BiometricAvailabilityState;
  reason: string;
  requiredEnvVars: string[];
  sdkPackage: string | null;
  officialDocsUrl: string;
  hardwareRequirement: string;
}

export interface BiometricPolicy {
  faceVerificationEnabled: boolean;
  fingerprintVerificationEnabled: boolean;
  requireBiometricForAttendance: boolean;
  requireExplicitConsent: boolean;
  allowAlternativeVerification: boolean;
  requireAdminEnrolment: boolean;
  sessionTtlSeconds: number;
  retentionDays: number;
  consentPolicyVersion: string;
  lastConfigReason?: string | null;
}

export interface BiometricProviderCallbackPayload {
  transactionId: string;
  providerId: string;
  method: BiometricMethod;
  studentId: string;
  nonce: string;
  verified: boolean;
  providerResponseRef: string;
  confidenceBand?: 'LOW' | 'MEDIUM' | 'HIGH';
  livenessPassed?: boolean;
  issuedAt: number; // Unix seconds
  expiresAt: number; // Unix seconds
  failureReason?: string;
}

export interface BiometricConsentRecord {
  method: BiometricMethod;
  policyVersion: string;
  consented: boolean;
  consentedAt: string | null;
  revokedAt: string | null;
}

export type BiometricEnrollmentStatus =
  | 'NOT_ENROLLED'
  | 'PENDING_IDENTITY_CHECK'
  | 'ACTIVE'
  | 'REVOKED';

export interface StudentBiometricEnrollmentSummary {
  studentId: string;
  admissionNumber: string;
  studentName: string;
  className: string;
  sectionName: string;
  faceStatus: BiometricEnrollmentStatus;
  faceProviderId: string | null;
  faceEnrolledAt: string | null;
  faceUpdatedAt: string | null;
  faceLastVerifiedAt: string | null;
  faceLastVerificationStatus: string | null;
  faceConsentGranted: boolean;
  fingerprintStatus: BiometricEnrollmentStatus;
  fingerprintProviderId: string | null;
  fingerprintEnrolledAt: string | null;
  fingerprintUpdatedAt: string | null;
  fingerprintLastVerifiedAt: string | null;
  fingerprintLastVerificationStatus: string | null;
  fingerprintConsentGranted: boolean;
  lastEnrolmentUpdate: string | null;
  overallVerificationStatus: string;
  activeExceptionStatus: string | null;
}

export interface BiometricConfigAuditRecord {
  id: string;
  adminUserId: string | null;
  adminName: string | null;
  adminEmail: string | null;
  adminRole: string;
  settingChanged: string;
  previousValue: string;
  newValue: string;
  reason: string;
  ipAddress: string | null;
  createdAt: string;
}

export interface BiometricExceptionRecord {
  id: string;
  studentId: string;
  studentName?: string;
  admissionNumber?: string;
  className?: string;
  reasonType:
    | 'HARDWARE_UNAVAILABLE'
    | 'ACCESSIBILITY_OR_MEDICAL'
    | 'CONSENT_DECLINED'
    | 'PROVIDER_OUTAGE';
  note: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'REVOKED';
  reviewNote: string | null;
  expiresAt: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export interface BiometricSessionSummary {
  transactionId: string;
  method: BiometricMethod;
  providerId: string;
  purpose: 'VERIFICATION' | 'ENROLMENT';
  status: 'PENDING' | 'VERIFIED' | 'FAILED' | 'EXPIRED' | 'CANCELLED' | 'UNAVAILABLE';
  confidenceBand: 'LOW' | 'MEDIUM' | 'HIGH' | null;
  livenessPassed: boolean | null;
  failureReason: string | null;
  expiresAt: string;
  verifiedAt: string | null;
  consumedAt: string | null;
}

export function derivePolicyCase(policy: BiometricPolicy): BiometricPolicyCase {
  if (policy.faceVerificationEnabled && policy.fingerprintVerificationEnabled) {
    return 'BOTH_REQUIRED';
  }
  if (policy.faceVerificationEnabled) return 'FACE_ONLY';
  if (policy.fingerprintVerificationEnabled) return 'FINGERPRINT_ONLY';
  return 'BOTH_DISABLED';
}
