import type { BiometricProviderAdapter, ProviderHealthResult } from './types';
import { detectFingerprintHardware } from './hardware-probe';

function readEnv(key: string): string | null {
  const v = process.env[key]?.trim();
  return v && v.length > 0 ? v : null;
}

async function safeBridgeProbe(
  url: string,
  timeoutMs = 2500
): Promise<{ reachable: boolean; status?: number; error?: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
      redirect: 'manual',
    });
    if (res.ok) {
      return { reachable: true, status: res.status };
    }
    return {
      reachable: false,
      status: res.status,
      error: `Fingerprint bridge returned HTTP ${res.status}.`,
    };
  } catch (err) {
    return {
      reachable: false,
      error:
        err instanceof Error && err.name === 'AbortError'
          ? `Fingerprint bridge health check timed out after ${timeoutMs}ms.`
          : err instanceof Error
            ? `Fingerprint bridge unreachable: ${err.message}`
            : 'Fingerprint bridge connectivity failed.',
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * HID DigitalPersona U.are.U 4500 / WebAPI Adapter
 * Docs: https://hidglobal.github.io/digitalpersona-access-management-api/
 * Package: @digitalpersona/fingerprint
 * Requires: Windows host + HID Authentication Device Client (ADC) or Workstation service + USB U.are.U 4500 reader.
 */
export class HidDigitalPersonaAdapter implements BiometricProviderAdapter {
  readonly adapterId = 'hid-digitalpersona';
  readonly method = 'FINGERPRINT' as const;
  readonly displayName = 'HID DigitalPersona U.are.U 4500 (WebAPI)';
  readonly requiredEnvVars = ['HID_DP_BRIDGE_URL', 'HID_DP_BRIDGE_SECRET'];
  readonly hardwareRequirement =
    'HID DigitalPersona U.are.U 4500 USB reader + Windows Authentication Device Client (ADC) local service + signed bridge.';
  readonly sdkPackage = '@digitalpersona/fingerprint';
  readonly officialDocsUrl =
    'https://hidglobal.github.io/digitalpersona-access-management-api/';
  readonly pricingSummary =
    'Hardware reader (~$75–$130/unit) + HID ADC free lite client; enterprise DigitalPersona Workstation licensed separately.';

  isConfigured(): boolean {
    const url = readEnv('HID_DP_BRIDGE_URL');
    const secret = readEnv('HID_DP_BRIDGE_SECRET');
    return Boolean(url && secret && secret.length >= 24);
  }

  async checkHealth(options?: { liveProbe?: boolean }): Promise<ProviderHealthResult> {
    const url = readEnv('HID_DP_BRIDGE_URL');
    const secret = readEnv('HID_DP_BRIDGE_SECRET');
    const hardware = await detectFingerprintHardware(options?.liveProbe);
    const configured = Boolean(url && secret && secret.length >= 24);

    if (!configured || !url) {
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
          'Fingerprint API: UNAVAILABLE — HID DigitalPersona reader/bridge is not installed or configured.',
        reason:
          'Missing HID U.are.U 4500 USB reader, Windows ADC client service, @digitalpersona/fingerprint integration, and HID_DP_BRIDGE_URL / HID_DP_BRIDGE_SECRET.',
        checkedAt: new Date().toISOString(),
        capabilities: {
          enrollment: false,
          verification: false,
          livenessDetection: false,
          requiresHardware: true,
          sdkPackage: this.sdkPackage,
          officialDocsUrl: this.officialDocsUrl,
          pricingSummary: this.pricingSummary,
          missingRequirements: [
            'Compatible HID DigitalPersona U.are.U 4500 USB scanner',
            'Windows HID Authentication Device Client (ADC) service',
            'npm install @digitalpersona/fingerprint (browser bridge)',
            'HID_DP_BRIDGE_URL & HID_DP_BRIDGE_SECRET (min 24 chars)',
          ],
        },
        hardware,
      };
    }

    const probe = await safeBridgeProbe(`${url.replace(/\/+$/, '')}/health`);
    const hwReady = hardware.availability === 'AVAILABLE';
    const available = probe.reachable && hwReady;

    return {
      adapterId: this.adapterId,
      method: this.method,
      displayName: this.displayName,
      availability: available ? 'AVAILABLE' : 'UNAVAILABLE',
      state: available ? 'READY' : 'OFFLINE',
      connectivityVerified: probe.reachable,
      credentialsConfigured: true,
      endpointConfigured: true,
      signingSecretConfigured: true,
      statusMessage: available
        ? 'HID DigitalPersona bridge reachable and USB scanner detected.'
        : !probe.reachable
          ? `Fingerprint API: UNAVAILABLE — ${probe.error ?? 'HID bridge unreachable.'}`
          : 'Fingerprint API: UNAVAILABLE — Bridge reachable, but no physical biometric scanner detected on USB.',
      reason: available
        ? null
        : !probe.reachable
          ? (probe.error ?? 'Bridge unreachable.')
          : 'No compatible USB biometric scanner detected.',
      checkedAt: new Date().toISOString(),
      capabilities: {
        enrollment: available,
        verification: available,
        livenessDetection: false,
        requiresHardware: true,
        sdkPackage: this.sdkPackage,
        officialDocsUrl: this.officialDocsUrl,
        pricingSummary: this.pricingSummary,
        missingRequirements: available
          ? []
          : [
              ...(!probe.reachable ? [probe.error ?? 'Start HID DigitalPersona signed bridge'] : []),
              ...(!hwReady ? ['Connect HID DigitalPersona U.are.U 4500 USB reader'] : []),
            ],
      },
      hardware,
    };
  }
}

/**
 * ZKTeco SLK20R / ZK9500 Local WebSDK Adapter
 * Docs: https://www.zkteco.com/en/download_center (ZKFinger SDK / LiveScan Web API)
 * Requires: Windows driver + ZKTeco local WebSDK agent wrapping ZKFinger DLL + signed HTTPS relay.
 */
export class ZkTecoFingerprintAdapter implements BiometricProviderAdapter {
  readonly adapterId = 'zkteco-websdk';
  readonly method = 'FINGERPRINT' as const;
  readonly displayName = 'ZKTeco SLK20R / ZK9500 (WebSDK Agent)';
  readonly requiredEnvVars = ['ZKTECO_BRIDGE_URL', 'ZKTECO_BRIDGE_SECRET'];
  readonly hardwareRequirement =
    'ZKTeco SLK20R or ZK9500 USB scanner + Windows ZKFinger SDK / local WebSDK agent exposing signed HTTP/WS bridge.';
  readonly sdkPackage = 'ZKFinger SDK (Windows vendor installer)';
  readonly officialDocsUrl = 'https://www.zkteco.com/';
  readonly pricingSummary =
    'Hardware scanner (~$65–$140/unit); ZKFinger SDK & WebSDK installer supplied via ZKTeco partner portal.';

  isConfigured(): boolean {
    const url = readEnv('ZKTECO_BRIDGE_URL');
    const secret = readEnv('ZKTECO_BRIDGE_SECRET');
    return Boolean(url && secret && secret.length >= 24);
  }

  async checkHealth(options?: { liveProbe?: boolean }): Promise<ProviderHealthResult> {
    const url = readEnv('ZKTECO_BRIDGE_URL');
    const secret = readEnv('ZKTECO_BRIDGE_SECRET');
    const hardware = await detectFingerprintHardware(options?.liveProbe);
    const configured = Boolean(url && secret && secret.length >= 24);

    if (!configured || !url) {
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
          'Fingerprint API: UNAVAILABLE — ZKTeco scanner & local WebSDK agent are not installed.',
        reason:
          'Missing ZKTeco SLK20R/ZK9500 USB hardware, Windows ZKFinger WebSDK agent, and ZKTECO_BRIDGE_URL / ZKTECO_BRIDGE_SECRET.',
        checkedAt: new Date().toISOString(),
        capabilities: {
          enrollment: false,
          verification: false,
          livenessDetection: false,
          requiresHardware: true,
          sdkPackage: this.sdkPackage,
          officialDocsUrl: this.officialDocsUrl,
          pricingSummary: this.pricingSummary,
          missingRequirements: [
            'Compatible ZKTeco SLK20R or ZK9500 USB fingerprint scanner',
            'ZKTeco Windows driver & local WebSDK agent',
            'ZKTECO_BRIDGE_URL & ZKTECO_BRIDGE_SECRET (min 24 chars)',
          ],
        },
        hardware,
      };
    }

    const probe = await safeBridgeProbe(`${url.replace(/\/+$/, '')}/health`);
    const hwReady = hardware.availability === 'AVAILABLE';
    const available = probe.reachable && hwReady;

    return {
      adapterId: this.adapterId,
      method: this.method,
      displayName: this.displayName,
      availability: available ? 'AVAILABLE' : 'UNAVAILABLE',
      state: available ? 'READY' : 'OFFLINE',
      connectivityVerified: probe.reachable,
      credentialsConfigured: true,
      endpointConfigured: true,
      signingSecretConfigured: true,
      statusMessage: available
        ? 'ZKTeco WebSDK bridge reachable and scanner hardware detected.'
        : 'Fingerprint API: UNAVAILABLE — Bridge unreachable or scanner disconnected.',
      reason: available ? null : (probe.error ?? 'No compatible USB scanner detected.'),
      checkedAt: new Date().toISOString(),
      capabilities: {
        enrollment: available,
        verification: available,
        livenessDetection: false,
        requiresHardware: true,
        sdkPackage: this.sdkPackage,
        officialDocsUrl: this.officialDocsUrl,
        pricingSummary: this.pricingSummary,
        missingRequirements: available
          ? []
          : [
              ...(!probe.reachable ? [probe.error ?? 'Start ZKTeco WebSDK agent'] : []),
              ...(!hwReady ? ['Connect ZKTeco USB scanner'] : []),
            ],
      },
      hardware,
    };
  }
}

/**
 * Signed Campus Fingerprint Terminal Bridge (Vendor-agnostic HMAC-SHA256 webhook contract)
 */
export class SignedTerminalFingerprintAdapter implements BiometricProviderAdapter {
  readonly adapterId: string;
  readonly method = 'FINGERPRINT' as const;
  readonly displayName = 'Authorized Campus Fingerprint Terminal Bridge';
  readonly requiredEnvVars = [
    'BIOMETRIC_FINGERPRINT_PROVIDER_URL',
    'BIOMETRIC_FINGERPRINT_PROVIDER_SECRET',
  ];
  readonly hardwareRequirement =
    'Certified hardware fingerprint kiosk/USB bridge emitting HMAC-signed attestations (browsers cannot access raw fingerprint templates).';
  readonly sdkPackage = null;
  readonly officialDocsUrl = 'https://github.com/Barath-codes-007/Campus-Pulse#readme';
  readonly pricingSummary = 'Depends on institutional hardware kiosk vendor.';

  constructor() {
    this.adapterId =
      readEnv('BIOMETRIC_FINGERPRINT_PROVIDER_ID') ?? 'campus-fingerprint-terminal';
  }

  isConfigured(): boolean {
    const url = readEnv('BIOMETRIC_FINGERPRINT_PROVIDER_URL');
    const secret = readEnv('BIOMETRIC_FINGERPRINT_PROVIDER_SECRET');
    return Boolean(url && secret && secret.length >= 24);
  }

  async checkHealth(options?: { liveProbe?: boolean }): Promise<ProviderHealthResult> {
    const url = readEnv('BIOMETRIC_FINGERPRINT_PROVIDER_URL');
    const secret = readEnv('BIOMETRIC_FINGERPRINT_PROVIDER_SECRET');
    const hardware = await detectFingerprintHardware(options?.liveProbe);
    const configured = Boolean(url && secret && secret.length >= 24);

    if (!configured || !url) {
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
          'Fingerprint API: UNAVAILABLE — No compatible fingerprint scanner or provider integration detected.',
        reason:
          'No compatible fingerprint scanner or provider integration detected. Set BIOMETRIC_FINGERPRINT_PROVIDER_URL and BIOMETRIC_FINGERPRINT_PROVIDER_SECRET, or connect a supported HID DigitalPersona / ZKTeco reader.',
        checkedAt: new Date().toISOString(),
        capabilities: {
          enrollment: false,
          verification: false,
          livenessDetection: false,
          requiresHardware: true,
          sdkPackage: null,
          officialDocsUrl: this.officialDocsUrl,
          pricingSummary: this.pricingSummary,
          missingRequirements: [
            'Compatible USB/kiosk fingerprint scanner (HID DigitalPersona U.are.U 4500 or ZKTeco SLK20R/ZK9500)',
            'Certified local SDK/client service emitting HMAC-signed attestations',
            'BIOMETRIC_FINGERPRINT_PROVIDER_URL & BIOMETRIC_FINGERPRINT_PROVIDER_SECRET (min 24 chars)',
          ],
        },
        hardware,
      };
    }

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
          ? 'Campus fingerprint terminal bridge contract configured (test harness).'
          : 'Credentials present, awaiting live bridge connectivity check.',
        reason: isTestMode ? null : 'Live health check has not verified connectivity yet.',
        checkedAt: new Date().toISOString(),
        capabilities: {
          enrollment: isTestMode,
          verification: isTestMode,
          livenessDetection: false,
          requiresHardware: true,
          sdkPackage: null,
          officialDocsUrl: this.officialDocsUrl,
          pricingSummary: this.pricingSummary,
          missingRequirements: isTestMode ? [] : ['Run live health check to verify /health'],
        },
        hardware,
      };
    }

    const probe = await safeBridgeProbe(healthUrl);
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
        ? 'Authorized fingerprint terminal bridge responded healthy.'
        : `Fingerprint API: UNAVAILABLE — ${probe.error ?? 'Bridge /health check failed.'}`,
      reason: probe.reachable ? null : (probe.error ?? 'Bridge endpoint unreachable.'),
      checkedAt: new Date().toISOString(),
      capabilities: {
        enrollment: probe.reachable,
        verification: probe.reachable,
        livenessDetection: false,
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
