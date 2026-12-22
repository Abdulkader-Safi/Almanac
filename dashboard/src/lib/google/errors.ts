const messageOf = (error: unknown) => (error as { message?: string } | null)?.message ?? ''

/** The login itself is over: revoked, password changed, key deleted. Trying again won't help. */
export const loginEnded = (error: unknown) =>
  /invalid_grant|unauthorized_client/.test(messageOf(error))

/** Google's error as one plain sentence for the dashboard. Never includes the request or a token. */
export function googleError(error: unknown, api: string) {
  if (loginEnded(error)) return 'Google ended this login.'
  if (/has not been used in project|is disabled/.test(messageOf(error))) {
    return `The ${api} is turned off in your Google Cloud project. Turn it on, then refresh properties.`
  }
  const status = (error as { status?: number } | null)?.status
  if (status === 401 || status === 403) return `Google refused access to the ${api}.`
  return `The ${api} didn't answer. Try again in a few minutes.`
}
