'use client'

import { useEffect } from 'react'

import { mySubscription } from './use-app'

/**
 * Ends this device's notifications in the browser itself, on the page after signing out. By then the
 * sign-out has worked, so a slow push service can't hold it up. It also covers a session that was
 * already over, when the server couldn't tell whose device this is.
 */
export function LeaveDevice() {
  useEffect(() => {
    // If the browser can't, the server has still forgotten the device.
    mySubscription()
      .then((sub) => sub?.unsubscribe())
      .catch(() => {})
  }, [])
  return null
}
