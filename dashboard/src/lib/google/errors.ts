/** Google's error as one plain sentence for the dashboard. Never includes the request or a token. */
export function googleError(error: unknown, api: string) {
  const { message = '', status } = (error ?? {}) as { message?: string; status?: number }
  if (/invalid_grant|unauthorized_client/.test(message)) return 'Google ended this login.'
  if (/has not been used in project|is disabled/.test(message)) {
    return `The ${api} is turned off in your Google Cloud project. Turn it on, then refresh properties.`
  }
  if (status === 401 || status === 403) return `Google refused access to the ${api}.`
  return `The ${api} didn't answer. Try again in a few minutes.`
}
