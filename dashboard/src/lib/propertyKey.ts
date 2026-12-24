/** How the audit log names a property: a site URL, "properties/123" for GA4, "umami/<id>" for Umami. */
export const propertyKey = (
  property: { siteUrl: string } | { propertyId: string } | { websiteId: string },
) => {
  if ('websiteId' in property) return `umami/${property.websiteId}`
  return 'siteUrl' in property ? property.siteUrl : property.propertyId
}
