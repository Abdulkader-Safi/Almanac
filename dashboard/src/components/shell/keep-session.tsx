'use client'

import { useEffect } from 'react'

/** Starts the 30 days of "Keep me signed in" again. A page can't set a cookie while it renders. */
export function KeepSession() {
  useEffect(() => {
    // Offline is fine: the session still has weeks, and the next visit tries again.
    fetch('/api/users/refresh-token', { method: 'POST' }).catch(() => {})
  }, [])
  return null
}
