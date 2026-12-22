/** An absolute URL on this install, e.g. publicUrl('/mcp'). */
export const publicUrl = (path: string) =>
  new URL(path, process.env.ALMANAC_PUBLIC_URL || 'http://localhost:3000').href
