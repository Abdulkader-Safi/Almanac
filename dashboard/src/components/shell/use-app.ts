'use client'

import { useEffect, useState } from 'react'

import {
  hasNotifications,
  turnOffNotifications,
  turnOnNotifications,
} from '@/app/(dashboard)/admin/notifications'

type State = 'loading' | 'unsupported' | 'install-first' | 'blocked' | 'off' | 'on'
/** Chrome's own event. Not in TypeScript's list, and Safari doesn't have it. */
type InstallPrompt = Event & { prompt: () => Promise<unknown> }

const isApple = () =>
  /iPhone|iPad/.test(navigator.userAgent) ||
  (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)

const mySubscription = async () => {
  const worker = await navigator.serviceWorker?.getRegistration('/')
  return worker?.pushManager?.getSubscription()
}
/**
 * For signing out. Ends the subscription in the browser itself, so it also works when the session is
 * already over. Answers with its address, for the server to forget.
 */
export async function leaveDevice() {
  const sub = await mySubscription().catch(() => undefined)
  await sub?.unsubscribe().catch(() => false) // the server still forgets it
  return sub?.endpoint
}

async function look(): Promise<State> {
  if (!('serviceWorker' in navigator)) return 'unsupported'
  await navigator.serviceWorker.register('/sw.js')
  // Safari on an iPhone has notifications only in an app on the Home Screen.
  if (!('PushManager' in window) || !('Notification' in window)) {
    return isApple() ? 'install-first' : 'unsupported'
  }
  if (Notification.permission === 'denied') return 'blocked'
  const sub = await mySubscription()
  return sub && (await hasNotifications(sub.endpoint)) ? 'on' : 'off'
}

/** Almanac as an app on this device: installing it, and its notifications. */
export function useApp(pushKey: string) {
  const [state, setState] = useState<State>('loading')
  const [installer, setInstaller] = useState<InstallPrompt | null>(null)

  useEffect(() => {
    look().then(setState, () => setState('unsupported'))
    const offer = (event: Event) => {
      event.preventDefault()
      setInstaller(event as InstallPrompt)
    }
    const installed = () => setInstaller(null)
    window.addEventListener('beforeinstallprompt', offer)
    window.addEventListener('appinstalled', installed)
    return () => {
      window.removeEventListener('beforeinstallprompt', offer)
      window.removeEventListener('appinstalled', installed)
    }
  }, [])

  return {
    state,
    install:
      installer &&
      (async () => {
        await installer.prompt()
        setInstaller(null) // works once
      }),
    /** Answers with what went wrong, or null. */
    async turnOn() {
      const permission = await Notification.requestPermission()
      if (permission !== 'granted') {
        if (permission === 'denied') setState('blocked')
        return null
      }
      const worker = await navigator.serviceWorker.ready
      await (await worker.pushManager.getSubscription())?.unsubscribe() // it may be for old keys
      const sub = await worker.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: pushKey,
      })
      if (!(await turnOnNotifications(sub.toJSON()))) {
        await sub.unsubscribe()
        return "Almanac couldn't send a notification to this device. Try again in a few minutes."
      }
      setState('on')
      return null
    },
    async turnOff() {
      const sub = await mySubscription()
      if (sub) {
        await turnOffNotifications(sub.endpoint)
        await sub.unsubscribe()
      }
      setState('off')
    },
  }
}
