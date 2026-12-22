/** How the audit log names a property: a site URL, or "properties/123" for GA4. */
export const propertyKey = (property: { siteUrl: string } | { propertyId: string }) =>
  'siteUrl' in property ? property.siteUrl : property.propertyId
