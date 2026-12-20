import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { BiometricHardwareCheck } from '../types';

const execFileAsync = promisify(execFile);

interface HardwareSnapshot {
  checkedAt: number;
  cameras: string[];
  biometricDevices: string[];
  wbioServiceStatus: string | null;
  probeError: string | null;
}

let cachedSnapshot: HardwareSnapshot | null = null;
const CACHE_TTL_MS = 15_000;

/**
 * Performs a safe, read-only OS hardware check on Windows (PnP device classes
 * Camera / Image / Biometric and WbioSrvc service status). Never fakes devices.
 * On non-Windows or sandboxed hosts, reports UNAVAILABLE honestly with the reason.
 */
async function probeLocalOsHardware(force = false): Promise<HardwareSnapshot> {
  const now = Date.now();
  if (!force && cachedSnapshot && now - cachedSnapshot.checkedAt < CACHE_TTL_MS) {
    return cachedSnapshot;
  }

  // Never spawn slow PowerShell processes during automated unit tests
  if (process.env.NODE_ENV === 'test' || process.env.VITEST) {
    return {
      checkedAt: now,
      cameras: [],
      biometricDevices: [],
      wbioServiceStatus: 'TEST_MODE_NOT_PROBED',
      probeError: 'Hardware probe skipped in unit test environment.',
    };
  }

  if (process.platform !== 'win32') {
    const snap: HardwareSnapshot = {
      checkedAt: now,
      cameras: [],
      biometricDevices: [],
      wbioServiceStatus: null,
      probeError: `Server OS (${process.platform}) requires a certified external camera/scanner bridge; direct server PnP probe applies to Windows kiosk hosts.`,
    };
    cachedSnapshot = snap;
    return snap;
  }

  try {
    const psScript = [
      "$cams = @(Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | Where-Object { $_.Class -in 'Camera','Image' -and $_.Status -eq 'OK' } | Select-Object -ExpandProperty FriendlyName);",
      "$bios = @(Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | Where-Object { $_.Class -eq 'Biometric' -and $_.Status -eq 'OK' } | Select-Object -ExpandProperty FriendlyName);",
      "$svc = Get-Service -Name 'WbioSrvc' -ErrorAction SilentlyContinue;",
      "@{ cameras = $cams; biometricDevices = $bios; wbio = if ($svc) { $svc.Status.ToString() } else { 'NOT_INSTALLED' } } | ConvertTo-Json -Compress",
    ].join(' ');

    const { stdout } = await execFileAsync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', psScript],
      { timeout: 4500, windowsHide: true }
    );

    const parsed = JSON.parse(stdout.trim() || '{}') as {
      cameras?: string | string[];
      biometricDevices?: string | string[];
      wbio?: string;
    };
    const cameras = Array.isArray(parsed.cameras)
      ? parsed.cameras.filter(Boolean)
      : parsed.cameras
        ? [parsed.cameras]
        : [];
    const biometricDevices = Array.isArray(parsed.biometricDevices)
      ? parsed.biometricDevices.filter(Boolean)
      : parsed.biometricDevices
        ? [parsed.biometricDevices]
        : [];

    const snap: HardwareSnapshot = {
      checkedAt: now,
      cameras,
      biometricDevices,
      wbioServiceStatus: parsed.wbio ?? 'UNKNOWN',
      probeError: null,
    };
    cachedSnapshot = snap;
    return snap;
  } catch (err) {
    const snap: HardwareSnapshot = {
      checkedAt: now,
      cameras: [],
      biometricDevices: [],
      wbioServiceStatus: null,
      probeError:
        err instanceof Error
          ? `Read-only hardware probe unavailable: ${err.message}`
          : 'Could not query host hardware.',
    };
    cachedSnapshot = snap;
    return snap;
  }
}

export async function detectCameraHardware(force = false): Promise<BiometricHardwareCheck> {
  const snap = await probeLocalOsHardware(force);
  const available = snap.cameras.length > 0;
  return {
    deviceType: 'CAMERA',
    availability: available ? 'AVAILABLE' : 'UNAVAILABLE',
    detectedDevices: snap.cameras,
    serviceStatus: null,
    reason: available
      ? `Detected ${snap.cameras.length} active camera device(s) on server host.`
      : snap.probeError
        ? `${snap.probeError} Check browser camera availability in the Admin portal.`
        : 'No camera device detected on the host machine. Verify USB/integrated camera connection or browser webcam permissions.',
    checkedAt: new Date(snap.checkedAt).toISOString(),
    browserCheckRecommended: true,
  };
}

export async function detectFingerprintHardware(force = false): Promise<BiometricHardwareCheck> {
  const snap = await probeLocalOsHardware(force);
  const available = snap.biometricDevices.length > 0;
  return {
    deviceType: 'FINGERPRINT_SCANNER',
    availability: available ? 'AVAILABLE' : 'UNAVAILABLE',
    detectedDevices: snap.biometricDevices,
    serviceStatus: snap.wbioServiceStatus,
    reason: available
      ? `Detected ${snap.biometricDevices.length} biometric hardware device(s) (WbioSrvc: ${snap.wbioServiceStatus ?? 'unknown'}). Official SDK/bridge still required for browser access.`
      : snap.probeError
        ? `${snap.probeError} No compatible fingerprint scanner detected.`
        : `No compatible fingerprint scanner detected on host (Windows Biometric Service: ${snap.wbioServiceStatus ?? 'unknown'}). Connect a supported USB scanner (e.g. HID DigitalPersona U.are.U 4500 or ZKTeco SLK20R/ZK9500) and install its official SDK/client service.`,
    checkedAt: new Date(snap.checkedAt).toISOString(),
    browserCheckRecommended: false,
  };
}
