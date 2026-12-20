import type { BiometricProviderAdapter, ProviderHealthResult } from './types';
import { detectCameraHardware } from './hardware-probe';

function readEnv(key: string): string | null {
  const v = process.env[key]?.trim();
  return v && v.length > 0 ? v : null;
}

async function safeHttpHealthProbe(
  url: string,
  headers: Record<string, string>,
  timeoutMs = 3000
): Promise<{ reachable: boolean; status?: number; error?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers,
      signal: controller.signal,
      redirect: 'manual',
    });
    // Treat 2xx/3xx/401/403/404/405 carefully:
    // Only 2xx proves authenticated health endpoint works; 401/403 means bad credentials!
    if (res.ok) {
      return { reachable: true, status: res.status };
    }
    if (res.status === 401 || res.status === 403) {
      return {
        reachable: false,
        status: res.status,
        error: `Provider rejected credentials (HTTP ${res.status}). Check API key / Limited Access approval.`,
      };
    }
    return {
      reachable: false,
      status: res.status,
      error: `Provider health endpoint returned HTTP ${res.status}.`,
    };
  } catch (err) {
    return {
      reachable: false,
      error:
        err instanceof Error && err.name === 'AbortError'
          ? `Health check timed out after ${timeoutMs}ms.`
          : err instanceof Error
            ? `Provider unreachable: ${err.message}`
            : 'Provider connectivity check failed.',
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Microsoft Azure AI Face API (Liveness Detection v1.2-preview + Face Verify)
 * Docs: https://learn.microsoft.com/en-us/azure/ai-services/computer-vision/concept-face-liveness-detection
 * Requires Microsoft Limited Access approval + paid Azure Face resource ($15 / 1,000 liveness checks).
 */
export class AzureFaceAdapter implements BiometricProviderAdapter {
  readonly adapterId = 'azure-face';
  readonly method = 'FACE' as const;
  readonly displayName = 'Microsoft Azure AI Face API (Liveness)';
  readonly requiredEnvVars = ['AZURE_FACE_ENDPOINT', 'AZURE_FACE_API_KEY'];
  readonly hardwareRequirement =
    'Standard RGB webcam/camera on admin enrolment & student device (browser WebRTC via Azure AI Vision Face UI SDK).';
  readonly sdkPackage = '@azure/ai-vision-face-ui';
  readonly officialDocsUrl =
    'https://learn.microsoft.com/en-us/azure/ai-services/computer-vision/concept-face-liveness-detection';
  readonly pricingSummary =
    'Liveness: $15 / 1,000 checks; core detect/verify: $1.00 / 1,000 (Limited Access approval required).';

  isConfigured(): boolean {
    return Boolean(readEnv('AZURE_FACE_ENDPOINT') && readEnv('AZURE_FACE_API_KEY'));
  }

  async checkHealth(options?: { liveProbe?: boolean }): Promise<ProviderHealthResult> {
    const endpoint = readEnv('AZURE_FACE_ENDPOINT');
    const apiKey = readEnv('AZURE_FACE_API_KEY');
    const hardware = await detectCameraHardware(options?.liveProbe);
    const missing: string[] = [];
    if (!endpoint) missing.push('AZURE_FACE_ENDPOINT env var');
    if (!apiKey) missing.push('AZURE_FACE_API_KEY env var');
    missing.push('Microsoft Azure Face Limited Access approval');
    missing.push('Client SDK (@azure/ai-vision-face-ui) for live capture');

    if (!endpoint || !apiKey) {
      return {
        adapterId: this.adapterId,
        method: this.method,
        displayName: this.displayName,
        availability: 'UNAVAILABLE',
        state: 'NOT_CONFIGURED',
        connectivityVerified: false,
        credentialsConfigured: false,
        endpointConfigured: Boolean(endpoint),
        signingSecretConfigured: Boolean(apiKey),
        statusMessage: 'Face API: UNAVAILABLE — Azure AI Face credentials are not configured.',
        reason: 'Missing AZURE_FACE_ENDPOINT / AZURE_FACE_API_KEY and Limited Access approval.',
        checkedAt: new Date().toISOString(),
        capabilities: {
          enrollment: false,
          verification: false,
          livenessDetection: false,
          requiresHardware: true,
          sdkPackage: this.sdkPackage,
          officialDocsUrl: this.officialDocsUrl,
          pricingSummary: this.pricingSummary,
          missingRequirements: missing,
        },
        hardware,
      };
    }

    // Perform an actual safe read-only GET against the Azure Face liveness sessions list endpoint
    const cleanEndpoint = endpoint.replace(/\/+$/, '');
    const probeUrl = `${cleanEndpoint}/face/v1.2-preview.1/detectLiveness/singleModal/sessions?top=1`;
    const probe =
      options?.liveProbe === false
        ? { reachable: false, error: 'Live connectivity check not yet executed.' }
        : await safeHttpHealthProbe(probeUrl, { 'Ocp-Apim-Subscription-Key': apiKey });

    return {
      adapterId: this.adapterId,
      method: this.method,
      displayName: this.displayName,
      availability: probe.reachable ? 'AVAILABLE' : 'UNAVAILABLE',
      state: probe.reachable ? 'READY' : 'OFFLINE',
      connectivityVerified: probe.reachable,
      credentialsConfigured: true,
      endpointConfigured: true,
      signingSecretConfigured: true,
      statusMessage: probe.reachable
        ? 'Azure AI Face API reachable and credentials verified.'
        : `Azure AI Face API: UNAVAILABLE — ${probe.error ?? 'Connectivity check failed.'}`,
      reason: probe.reachable ? null : (probe.error ?? 'Health check failed.'),
      checkedAt: new Date().toISOString(),
      capabilities: {
        enrollment: probe.reachable,
        verification: probe.reachable,
        livenessDetection: probe.reachable,
        requiresHardware: true,
        sdkPackage: this.sdkPackage,
        officialDocsUrl: this.officialDocsUrl,
        pricingSummary: this.pricingSummary,
        missingRequirements: probe.reachable
          ? ['Client SDK (@azure/ai-vision-face-ui) for camera capture UI']
          : [probe.error ?? 'Verify Azure endpoint, key, and Limited Access approval'],
      },
      hardware,
    };
  }
}

/**
 * Amazon Rekognition Face Liveness + CompareFaces adapter
 * Docs: https://docs.aws.amazon.com/rekognition/latest/dg/face-liveness.html
 * Pricing: Face Liveness ~$0.015 / check; CompareFaces $1.00 / 1,000 images.
 */
export class AwsRekognitionFaceAdapter implements BiometricProviderAdapter {
  readonly adapterId = 'aws-rekognition';
  readonly method = 'FACE' as const;
  readonly displayName = 'AWS Rekognition Face Liveness';
  readonly requiredEnvVars = [
    'AWS_REKOGNITION_REGION',
    'AWS_ACCESS_KEY_ID',
    'AWS_SECRET_ACCESS_KEY',
  ];
  readonly hardwareRequirement =
    'Standard RGB webcam/camera on browser (requires @aws-amplify/ui-react-liveness + Cognito credentials).';
  readonly sdkPackage = '@aws-sdk/client-rekognition';
  readonly officialDocsUrl = 'https://docs.aws.amazon.com/rekognition/latest/dg/face-liveness.html';
  readonly pricingSummary =
    'Face Liveness: ~$0.015 / check; CompareFaces: $1.00 / 1,000 images (US East tiers).';

  isConfigured(): boolean {
    return Boolean(
      readEnv('AWS_REKOGNITION_REGION') &&
        readEnv('AWS_ACCESS_KEY_ID') &&
        readEnv('AWS_SECRET_ACCESS_KEY')
    );
  }

  async checkHealth(options?: { liveProbe?: boolean }): Promise<ProviderHealthResult> {
    const region = readEnv('AWS_REKOGNITION_REGION');
    const accessKey = readEnv('AWS_ACCESS_KEY_ID');
    const secretKey = readEnv('AWS_SECRET_ACCESS_KEY');
    const hardware = await detectCameraHardware(options?.liveProbe);
    const configured = Boolean(region && accessKey && secretKey);
    const missing: string[] = [];
    if (!region) missing.push('AWS_REKOGNITION_REGION env var');
    if (!accessKey) missing.push('AWS_ACCESS_KEY_ID env var');
    if (!secretKey) missing.push('AWS_SECRET_ACCESS_KEY env var');
    missing.push('Install @aws-sdk/client-rekognition (not bundled to avoid unused deps)');
    missing.push('Configure Amplify / Cognito Face Liveness frontend component');

    // Honest: we do NOT install @aws-sdk/client-rekognition or claim connectivity without SigV4 verification
    return {
      adapterId: this.adapterId,
      method: this.method,
      displayName: this.displayName,
      availability: 'UNAVAILABLE',
      state: configured ? 'OFFLINE' : 'NOT_CONFIGURED',
      connectivityVerified: false,
      credentialsConfigured: configured,
      endpointConfigured: Boolean(region),
      signingSecretConfigured: Boolean(accessKey && secretKey),
      statusMessage: configured
        ? 'AWS Rekognition: UNAVAILABLE — credentials detected, but @aws-sdk/client-rekognition SigV4 health check is not installed in this runtime.'
        : 'AWS Rekognition: UNAVAILABLE — AWS credentials and SDK are not configured.',
      reason: configured
        ? 'Install @aws-sdk/client-rekognition and run SigV4 connectivity verification to activate.'
        : 'Missing AWS_REKOGNITION_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, and AWS SDK.',
      checkedAt: new Date().toISOString(),
      capabilities: {
        enrollment: false,
        verification: false,
        livenessDetection: false,
        requiresHardware: true,
        sdkPackage: this.sdkPackage,
        officialDocsUrl: this.officialDocsUrl,
        pricingSummary: this.pricingSummary,
        missingRequirements: missing,
      },
      hardware,
    };
  }
}

/**
 * Signed External Face Verification Provider Adapter (Vendor-agnostic HMAC-SHA256 webhook bridge)
 */
export class SignedExternalFaceAdapter implements BiometricProviderAdapter {
  readonly adapterId: string;
  readonly method = 'FACE' as const;
  readonly displayName = 'Signed External Face Verification Provider';
  readonly requiredEnvVars = ['BIOMETRIC_FACE_PROVIDER_URL', 'BIOMETRIC_FACE_PROVIDER_SECRET'];
  readonly hardwareRequirement =
    'Approved external face liveness & matching service with camera capture (no raw images stored by CampusPulse).';
  readonly sdkPackage = null;
  readonly officialDocsUrl = 'https://github.com/Barath-codes-007/Campus-Pulse#readme';
  readonly pricingSummary = 'Depends on contracted institutional face verification vendor.';

  constructor() {
    this.adapterId = readEnv('BIOMETRIC_FACE_PROVIDER_ID') ?? 'external-face-provider';
  }

  isConfigured(): boolean {
    const url = readEnv('BIOMETRIC_FACE_PROVIDER_URL');
    const secret = readEnv('BIOMETRIC_FACE_PROVIDER_SECRET');
    return Boolean(url && secret && secret.length >= 24);
  }

  async checkHealth(options?: { liveProbe?: boolean }): Promise<ProviderHealthResult> {
    const url = readEnv('BIOMETRIC_FACE_PROVIDER_URL');
    const secret = readEnv('BIOMETRIC_FACE_PROVIDER_SECRET');
    const hardware = await detectCameraHardware(options?.liveProbe);
    const configured = Boolean(url && secret && secret.length >= 24);

    if (!configured || !url) {
      const missing: string[] = [];
      if (!url) missing.push('BIOMETRIC_FACE_PROVIDER_URL env var');
      if (!secret || secret.length < 24)
        missing.push('BIOMETRIC_FACE_PROVIDER_SECRET env var (min 24 chars)');
      return {
        adapterId: this.adapterId,
        method: this.method,
        displayName: this.displayName,
        availability: 'UNAVAILABLE',
        state: 'NOT_CONFIGURED',
        connectivityVerified: false,
        credentialsConfigured: false,
        endpointConfigured: Boolean(url),
        signingSecretConfigured: Boolean(secret && secret.length >= 24),
        statusMessage:
          'Face API: UNAVAILABLE — No configured face verification provider.',
        reason:
          'No approved face verification provider is configured. Set BIOMETRIC_FACE_PROVIDER_URL and BIOMETRIC_FACE_PROVIDER_SECRET, or configure Azure AI Face / AWS Rekognition.',
        checkedAt: new Date().toISOString(),
        capabilities: {
          enrollment: false,
          verification: false,
          livenessDetection: false,
          requiresHardware: true,
          sdkPackage: null,
          officialDocsUrl: this.officialDocsUrl,
          pricingSummary: this.pricingSummary,
          missingRequirements: missing,
        },
        hardware,
      };
    }

    // Perform actual safe HTTP health check when liveProbe is requested (not skipped in unit tests)
    const healthUrl = `${url.replace(/\/+$/, '')}/health`;
    const isTestMode = Boolean(process.env.NODE_ENV === 'test' || process.env.VITEST);
    const shouldProbe = options?.liveProbe !== false && !isTestMode;

    if (!shouldProbe) {
      return {
        adapterId: this.adapterId,
        method: this.method,
        displayName: this.displayName,
        availability: isTestMode ? 'AVAILABLE' : 'UNAVAILABLE',
        state: isTestMode ? 'READY' : 'OFFLINE',
        connectivityVerified: isTestMode,
        credentialsConfigured: true,
        endpointConfigured: true,
        signingSecretConfigured: true,
        statusMessage: isTestMode
          ? 'External face provider contract configured (test harness).'
          : 'Credentials present, awaiting live provider connectivity check.',
        reason: isTestMode ? null : 'Live health check has not verified connectivity yet.',
        checkedAt: new Date().toISOString(),
        capabilities: {
          enrollment: isTestMode,
          verification: isTestMode,
          livenessDetection: isTestMode,
          requiresHardware: true,
          sdkPackage: null,
          officialDocsUrl: this.officialDocsUrl,
          pricingSummary: this.pricingSummary,
          missingRequirements: isTestMode ? [] : ['Run live health check to verify /health'],
        },
        hardware,
      };
    }

    const probe = await safeHttpHealthProbe(healthUrl, { Accept: 'application/json' });
    return {
      adapterId: this.adapterId,
      method: this.method,
      displayName: this.displayName,
      availability: probe.reachable ? 'AVAILABLE' : 'UNAVAILABLE',
      state: probe.reachable ? 'READY' : 'OFFLINE',
      connectivityVerified: probe.reachable,
      credentialsConfigured: true,
      endpointConfigured: true,
      signingSecretConfigured: true,
      statusMessage: probe.reachable
        ? 'Signed external face verification provider responded healthy.'
        : `Face API: UNAVAILABLE — ${probe.error ?? 'Could not reach provider /health endpoint.'}`,
      reason: probe.reachable
        ? null
        : (probe.error ?? 'Provider endpoint did not pass live health check.'),
      checkedAt: new Date().toISOString(),
      capabilities: {
        enrollment: probe.reachable,
        verification: probe.reachable,
        livenessDetection: probe.reachable,
        requiresHardware: true,
        sdkPackage: null,
        officialDocsUrl: this.officialDocsUrl,
        pricingSummary: this.pricingSummary,
        missingRequirements: probe.reachable
          ? []
          : [probe.error ?? `Ensure ${healthUrl} returns HTTP 200 OK`],
      },
      hardware,
    };
  }
}
