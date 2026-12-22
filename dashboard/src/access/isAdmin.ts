import type { PayloadRequest } from 'payload'

/** Payload reloads the user row on every request, so a disabled or demoted admin is out at once. */
export const isAdmin = ({ req: { user } }: { req: Pick<PayloadRequest, 'user'> }): boolean =>
  user?.role === 'admin' && !user.disabled
