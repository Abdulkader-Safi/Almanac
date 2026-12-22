import { json, preflight } from '@/lib/oauth/http'
import { authorizationServer } from '@/lib/oauth/metadata'

export const dynamic = 'force-dynamic' // the address comes from .env when Almanac starts, not at build
export const GET = () => json(authorizationServer())
export const OPTIONS = preflight
