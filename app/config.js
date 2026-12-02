/*
 * Lift Log configuration.
 *
 *  ##########################################################################################################
 *  ##  googleClientId: THE OAUTH CLIENT ID MUST NEVER CHANGE ONCE USERS HAVE SIGNED IN.                     ##
 *  ##  Each user's data lives in the hidden appDataFolder of their own Google Drive, and that folder belongs ##
 *  ##  to this client ID's Google Cloud project. A different client ID sees an empty folder: every user's    ##
 *  ##  workouts would be orphaned (still in their Drive, but unreachable by the app). See SETUP.md.          ##
 *  ##########################################################################################################
 *
 * Leave googleClientId empty ('') to run without Google sign-in: data then stays only on the device, in browser
 * storage, which is how Lift Log worked before Drive sync. The single-file standalone build always runs that way,
 * because Google sign-in can't work from a file:// page.
 */
const LL_CONFIG = {
  googleClientId: '1005802512058-qe4l2hm6gkeaqtgcq880jsdck98foq6d.apps.googleusercontent.com', // set 2026-12-02. NEVER CHANGE

  // Sync timing (milliseconds). Tests shorten these; there's no reason to change them otherwise.
  saveDebounceMs: 1500, // wait this long after the last change before writing to Drive
  backoffBaseMs: 1000, // first retry delay after a 429 or 5xx; doubles each time, with jitter
  backoffMaxMs: 60000, // longest single retry delay
  maxRetries: 6, // give up on a write after this many retries (it's tried again on the next change or reconnect)
  renewMarginMs: 5 * 60 * 1000, // renew the access token this long before it expires
  requestTimeoutMs: 30000, // a Drive request that takes longer counts as offline (a stalled connection can hang forever)
  retryMs: 30000 // while offline or after a temporary error, try syncing again this often
};
