// Errors go to the browser console as one structured line. Nothing is sent anywhere, and what the
// person said or where they are is never included.
export function logError(where, err) {
  console.error('[transitvoice]', JSON.stringify({ where, name: err?.name || 'Error', message: String(err?.message || err).slice(0, 200), at: new Date().toISOString() }));
}
