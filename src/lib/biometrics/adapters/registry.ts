import type {
  BiometricAdapterCatalogEntry,
  BiometricMethod,
  BiometricProviderDescriptor,
} from '../types';
import type { BiometricProviderAdapter } from './types';
import {
  AwsRekognitionFaceAdapter,
  AzureFaceAdapter,
  SignedExternalFaceAdapter,
} from './face-adapters';
import {
  HidDigitalPersonaAdapter,
  SignedTerminalFingerprintAdapter,
  ZkTecoFingerprintAdapter,
} from './fingerprint-adapters';

function getFaceAdapters(): BiometricProviderAdapter[] {
  return [
    new SignedExternalFaceAdapter(),
    new AzureFaceAdapter(),
    new AwsRekognitionFaceAdapter(),
  ];
}

function getFingerprintAdapters(): BiometricProviderAdapter[] {
  return [
    new SignedTerminalFingerprintAdapter(),
    new HidDigitalPersonaAdapter(),
    new ZkTecoFingerprintAdapter(),
  ];
}

export function getActiveAdapterForMethod(method: BiometricMethod): BiometricProviderAdapter {
  const list = method === 'FACE' ? getFaceAdapters() : getFingerprintAdapters();
  return list.find((a) => a.isConfigured()) ?? list[0]!;
}

/**
 * Inspects actual configured adapters, executes safe connectivity/health checks
 * (unless liveProbe is explicitly false), and runs read-only local hardware detection.
 */
export async function inspectBiometricProvidersHealth(options?: {
  liveProbe?: boolean;
}): Promise<BiometricProviderDescriptor[]> {
  const [faceRes, fpRes] = await Promise.all([
    getActiveAdapterForMethod('FACE').checkHealth(options),
    getActiveAdapterForMethod('FINGERPRINT').checkHealth(options),
  ]);

  return [faceRes, fpRes].map((r) => ({
    method: r.method,
    providerId: r.adapterId,
    displayName: r.displayName,
    adapterKind: r.adapterId,
    availability: r.availability,
    state: r.state,
    connectivityVerified: r.connectivityVerified,
    hardwareRequirement:
      r.method === 'FACE'
        ? getActiveAdapterForMethod('FACE').hardwareRequirement
        : getActiveAdapterForMethod('FINGERPRINT').hardwareRequirement,
    endpointConfigured: r.endpointConfigured,
    signingSecretConfigured: r.signingSecretConfigured,
    credentialsConfigured: r.credentialsConfigured,
    statusMessage: r.statusMessage,
    reason: r.reason,
    checkedAt: r.checkedAt,
    capabilities: r.capabilities,
    hardware: r.hardware,
  }));
}

export async function listAdapterCatalog(): Promise<BiometricAdapterCatalogEntry[]> {
  const all = [...getFaceAdapters(), ...getFingerprintAdapters()];
  return all.map((adapter) => {
    const configured = adapter.isConfigured();
    return {
      adapterId: adapter.adapterId,
      method: adapter.method,
      displayName: adapter.displayName,
      configured,
      availability: 'UNAVAILABLE', // Only marked AVAILABLE after active health check
      reason: configured
        ? 'Credentials detected — verify via live health check.'
        : `Not configured. Required: ${adapter.requiredEnvVars.join(', ')}`,
      requiredEnvVars: adapter.requiredEnvVars,
      sdkPackage: adapter.sdkPackage,
      officialDocsUrl: adapter.officialDocsUrl,
      hardwareRequirement: adapter.hardwareRequirement,
    };
  });
}
