/**
 * Luna Concierge is off unless the server env says otherwise.
 *
 * CONCIERGE_ENABLED must be exactly the string 'true'. Unset, empty or
 * anything else is off, in production, preview and dev alike. While it is
 * off every concierge page and API route answers 404 and nothing new shows
 * anywhere else in the app.
 */
export function conciergeEnabled(): boolean {
  return process.env.CONCIERGE_ENABLED === 'true'
}
