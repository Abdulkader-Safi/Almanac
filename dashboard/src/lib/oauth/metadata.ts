import { publicUrl } from '../publicUrl'

/** What a token is for. It must be the `resource` an app asks for. */
export const mcpUrl = () => publicUrl('/mcp')
/** This install, with no slash at the end. */
export const issuer = () => new URL(publicUrl('/')).origin

export const protectedResource = () => ({
  resource: mcpUrl(),
  resource_name: 'Almanac',
  authorization_servers: [issuer()],
  bearer_methods_supported: ['header'],
})

export const authorizationServer = () => ({
  issuer: issuer(),
  authorization_endpoint: publicUrl('/oauth/authorize'),
  token_endpoint: publicUrl('/oauth/token'),
  registration_endpoint: publicUrl('/oauth/register'),
  revocation_endpoint: publicUrl('/oauth/revoke'),
  response_types_supported: ['code'],
  grant_types_supported: ['authorization_code', 'refresh_token'],
  code_challenge_methods_supported: ['S256'],
  token_endpoint_auth_methods_supported: ['none'],
  revocation_endpoint_auth_methods_supported: ['none'],
  client_id_metadata_document_supported: true,
  authorization_response_iss_parameter_supported: true,
})
