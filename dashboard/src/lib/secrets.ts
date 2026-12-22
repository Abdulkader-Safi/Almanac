import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

/** Throws when the key is missing or the wrong length. Runs at start, so a bad key shows at once. */
export function encryptionKey() {
  const key = Buffer.from(process.env.ALMANAC_ENCRYPTION_KEY ?? '', 'base64')
  if (key.length !== 32) {
    throw new Error(
      'ALMANAC_ENCRYPTION_KEY must be 32 bytes in base64. Make one with: openssl rand -base64 32',
    )
  }
  return key
}

/** AES-256-GCM. The result is base64 of the IV (12 bytes), the tag (16 bytes) and the ciphertext. */
export function encrypt(text: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv)
  const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64')
}

/** Throws when the value was changed or the key is not the one that encrypted it. */
export function decrypt(value: string) {
  const bytes = Buffer.from(value, 'base64')
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), bytes.subarray(0, 12), {
    authTagLength: 16,
  })
  decipher.setAuthTag(bytes.subarray(12, 28))
  return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8')
}
