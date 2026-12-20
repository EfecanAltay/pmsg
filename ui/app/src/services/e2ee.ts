export const E2EE_ALGORITHM = 'ECDH-P256-AES256-GCM';

interface StoredKeyPair {
  publicKeyJwk: JsonWebKey;
  privateKeyJwk: JsonWebKey;
  publicKeyB64: string;
}

export interface ClientIdentityKeys {
  publicKeyB64: string;
  privateKey: CryptoKey;
}

export interface EncryptedPayload {
  ciphertext: string;
  iv: string;
  algorithm: string;
}

const KEY_STORAGE_PREFIX = 'pmsg.e2ee.keys.';
const sharedKeyCache = new Map<string, CryptoKey>();

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const buffer = new ArrayBuffer(binary.length);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export async function generateIdentityKeyPair(): Promise<ClientIdentityKeys & { stored: StoredKeyPair }> {
  const pair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits'],
  );
  const spki = await crypto.subtle.exportKey('spki', pair.publicKey);
  const publicKeyB64 = bytesToBase64(new Uint8Array(spki));
  const publicKeyJwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
  const privateKeyJwk = await crypto.subtle.exportKey('jwk', pair.privateKey);

  return {
    publicKeyB64,
    privateKey: pair.privateKey,
    stored: { publicKeyJwk, privateKeyJwk, publicKeyB64 },
  };
}

export async function ensureIdentityKeys(
  userId: number,
): Promise<ClientIdentityKeys> {
  const storageKey = `${KEY_STORAGE_PREFIX}${userId}`;
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw) as StoredKeyPair;
      const privateKey = await crypto.subtle.importKey(
        'jwk',
        parsed.privateKeyJwk,
        { name: 'ECDH', namedCurve: 'P-256' },
        true,
        ['deriveBits'],
      );
      return { publicKeyB64: parsed.publicKeyB64, privateKey };
    }
  } catch {
    // Regenerate keys if stored key data is corrupted.
  }

  const generated = await generateIdentityKeyPair();
  try {
    localStorage.setItem(storageKey, JSON.stringify(generated.stored));
  } catch {
    // Ignore storage quota/restriction errors.
  }
  return {
    publicKeyB64: generated.publicKeyB64,
    privateKey: generated.privateKey,
  };
}

async function deriveSharedAesKey(
  myPrivateKey: CryptoKey,
  peerPublicKeyB64: string,
): Promise<CryptoKey> {
  const cached = sharedKeyCache.get(peerPublicKeyB64);
  if (cached) return cached;

  const peerSpki = base64ToBytes(peerPublicKeyB64);
  const peerPublicKey = await crypto.subtle.importKey(
    'spki',
    peerSpki,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );

  const sharedBits = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: peerPublicKey },
    myPrivateKey,
    256,
  );

  const hkdfKey = await crypto.subtle.importKey(
    'raw',
    sharedBits,
    'HKDF',
    false,
    ['deriveKey'],
  );

  const aesKey = await crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new Uint8Array(32),
      info: new TextEncoder().encode('pmsg-e2ee-v1'),
    },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );

  sharedKeyCache.set(peerPublicKeyB64, aesKey);
  return aesKey;
}

export async function encryptMessage(
  myPrivateKey: CryptoKey,
  peerPublicKeyB64: string,
  plaintext: string,
): Promise<EncryptedPayload> {
  const aesKey = await deriveSharedAesKey(myPrivateKey, peerPublicKeyB64);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const cipherBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    aesKey,
    encoded,
  );

  return {
    ciphertext: bytesToBase64(new Uint8Array(cipherBuffer)),
    iv: bytesToBase64(iv),
    algorithm: E2EE_ALGORITHM,
  };
}

export async function decryptMessage(
  myPrivateKey: CryptoKey,
  peerPublicKeyB64: string,
  ciphertext: string,
  iv: string,
): Promise<string> {
  try {
    const aesKey = await deriveSharedAesKey(myPrivateKey, peerPublicKeyB64);
    const plainBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: base64ToBytes(iv) },
      aesKey,
      base64ToBytes(ciphertext),
    );
    return new TextDecoder().decode(plainBuffer);
  } catch {
    return '[Şifreli mesaj çözülemedi]';
  }
}

export function clearSharedKeyCache(): void {
  sharedKeyCache.clear();
}
