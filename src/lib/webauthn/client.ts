import {
  browserSupportsWebAuthn,
  platformAuthenticatorIsAvailable,
  startAuthentication,
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/browser';

export interface DeviceCapability {
  supported: boolean;
  platformAuthenticator: boolean;
}

export async function detectWebAuthnCapability(): Promise<DeviceCapability> {
  if (typeof window === 'undefined') {
    return { supported: false, platformAuthenticator: false };
  }
  const supported = browserSupportsWebAuthn();
  if (!supported) {
    return { supported: false, platformAuthenticator: false };
  }
  try {
    const platformAuthenticator = await platformAuthenticatorIsAvailable();
    return { supported: true, platformAuthenticator };
  } catch {
    return { supported: true, platformAuthenticator: false };
  }
}

export async function performPasskeyRegistration(
  optionsJSON: PublicKeyCredentialCreationOptionsJSON
): Promise<RegistrationResponseJSON> {
  return startRegistration({ optionsJSON });
}

export async function performPasskeyAuthentication(
  optionsJSON: PublicKeyCredentialRequestOptionsJSON
): Promise<AuthenticationResponseJSON> {
  return startAuthentication({ optionsJSON });
}

export function formatWebAuthnError(err: unknown): string {
  if (!err || typeof err !== 'object') {
    return 'Device verification could not be completed.';
  }
  const e = err as { name?: string; message?: string };
  switch (e.name) {
    case 'NotAllowedError':
      return 'Device verification was cancelled or timed out. Please try again or use an approved recovery option.';
    case 'InvalidStateError':
      return 'This device authenticator is already registered to your account.';
    case 'NotSupportedError':
      return 'This browser or device does not support the required platform authenticator.';
    case 'SecurityError':
      return 'Device verification requires a secure HTTPS (or localhost) connection.';
    case 'AbortError':
      return 'Device verification prompt was dismissed.';
    default:
      return e.message || 'Device verification failed. Please retry or contact administration.';
  }
}
