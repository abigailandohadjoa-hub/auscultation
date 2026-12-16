// Remove only storage used by the retired demonstration. Never migrate it into live workspaces.
export function removeLegacyPreview() {
  try {
    localStorage.removeItem("heartbeat-demo-v1");
  } catch {
    /* Storage may be unavailable in private browser contexts. */
  }
  try {
    const request = indexedDB.deleteDatabase("heartbeat-demo-audio");
    request.onerror = () => {};
    request.onblocked = () => {};
  } catch {
    /* No local database is required for live mode. */
  }
}
