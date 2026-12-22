import { json, preflight } from '@/lib/oauth/http'
import { protectedResource } from '@/lib/oauth/metadata'

export const dynamic = 'force-dynamic'
/** Answers at the plain address and at the one ending in /mcp. Apps try either. */
export async function GET(_: Request, { params }: { params: Promise<{ path?: string[] }> }) {
  const path = (await params).path?.join('/') ?? 'mcp'
  return path === 'mcp' ? json(protectedResource()) : json({ error: 'not_found' }, 404)
}
export const OPTIONS = preflight
