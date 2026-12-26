/**
 * server/src/infra/security/encryption.ts
 * Responsibility: Optional AES-256-GCM field-level envelope encryption for highly sensitive
 * learner notes/accommodations when FIELD_ENCRYPTION_KEY is configured, with key rotation support.
 * Never claims encryption is active when no key is configured.
 */
import crypto from 'node:crypto';
import { config } from '@infra/configuration/index.js';

const PREFIX = 'enc:v1:';
const IV_LENGTH = 12;

export interface FieldCipherOptions {
  primaryKeyBase64?: string;
  previousKeysBase64?: string[];
}

function decodeKey(base64Key: string): Buffer {
  const buf = Buffer.from(base64Key.trim(), 'base64');
  if (buf.length !== 32) {
    throw new Error('FIELD_ENCRYPTION_KEY must decode to exactly 32 bytes (256 bits).');
  }
  return buf;
}

export class FieldEncryptionService {
  private readonly primaryKey: Buffer | null;
  private readonly allKeys: Buffer[];

  constructor(options: FieldCipherOptions = {}) {
    const rawPrimary = options.primaryKeyBase64?.trim();
    this.primaryKey = rawPrimary ? decodeKey(rawPrimary) : null;
    const prev = (options.previousKeysBase64 ?? [])
      .map((k) => k.trim())
      .filter(Boolean)
      .map((k) => decodeKey(k));
    this.allKeys = this.primaryKey ? [this.primaryKey, ...prev] : prev;
  }

  isEnabled(): boolean {
    return this.primaryKey !== null;
  }

  encrypt(plaintext: string): string {
    if (!this.primaryKey) {
      return plaintext;
    }
    const iv = crypto.randomBytes(IV_LENGTH);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.primaryKey, iv);
    const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return `${PREFIX}${iv.toString('base64')}:${authTag.toString('base64')}:${ciphertext.toString('base64')}`;
  }

  decrypt(value: string): string {
    if (!value.startsWith(PREFIX)) {
      return value;
    }
    const payload = value.slice(PREFIX.length);
    const parts = payload.split(':');
    if (parts.length !== 3) {
      throw new Error('Malformed encrypted field payload.');
    }
    const iv = Buffer.from(parts[0], 'base64');
    const authTag = Buffer.from(parts[1], 'base64');
    const ciphertext = Buffer.from(parts[2], 'base64');

    for (const key of this.allKeys) {
      try {
        const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
        decipher.setAuthTag(authTag);
        const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
        return decrypted.toString('utf8');
      } catch {
        // Try next rotated key
      }
    }
    throw new Error('Unable to decrypt field payload with configured encryption keys.');
  }

  encryptNullable(value: string | null | undefined): string | null | undefined {
    if (value === undefined || value === null) return value;
    return this.encrypt(value);
  }

  decryptNullable(value: string | null | undefined): string | null | undefined {
    if (value === undefined || value === null) return value;
    return this.decrypt(value);
  }
}

export const fieldEncryption = new FieldEncryptionService({
  primaryKeyBase64: config.FIELD_ENCRYPTION_KEY,
  previousKeysBase64: config.FIELD_ENCRYPTION_PREVIOUS_KEYS
    ? config.FIELD_ENCRYPTION_PREVIOUS_KEYS.split(',')
    : [],
});
