import type {
  BiometricAdapterCapabilities,
  BiometricAvailabilityState,
  BiometricHardwareCheck,
  BiometricMethod,
  BiometricProviderState,
} from '../types';

export interface ProviderHealthResult {
  adapterId: string;
  method: BiometricMethod;
  displayName: string;
  availability: BiometricAvailabilityState;
  state: BiometricProviderState;
  connectivityVerified: boolean;
  credentialsConfigured: boolean;
  endpointConfigured: boolean;
  signingSecretConfigured: boolean;
  statusMessage: string;
  reason: string | null;
  checkedAt: string;
  capabilities: BiometricAdapterCapabilities;
  hardware: BiometricHardwareCheck;
}

export interface BiometricProviderAdapter {
  readonly adapterId: string;
  readonly method: BiometricMethod;
  readonly displayName: string;
  readonly requiredEnvVars: string[];
  readonly hardwareRequirement: string;
  readonly sdkPackage: string | null;
  readonly officialDocsUrl: string;
  readonly pricingSummary: string;
  isConfigured(): boolean;
  checkHealth(options?: { liveProbe?: boolean }): Promise<ProviderHealthResult>;
}
