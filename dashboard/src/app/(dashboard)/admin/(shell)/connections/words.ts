export const kindLabel = (kind: 'oauth' | 'service_account') =>
  kind === 'oauth' ? 'Google account' : 'Service account'

export const plural = (n: number, word = 'property', many = 'properties') =>
  `${n} ${n === 1 ? word : many}`
