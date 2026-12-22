'use client'

import { useSyncExternalStore } from 'react'

const never = () => () => {}

/** "2026-12-22 10:00" in the reader's own time zone. The server doesn't know it, so it sends UTC. */
export function Time({
  value,
  dateOnly,
  timeOnly,
  seconds,
}: {
  value: string
  dateOnly?: boolean
  timeOnly?: boolean
  seconds?: boolean
}) {
  const format = (timeZone?: string) =>
    new Date(value).toLocaleString('sv-SE', {
      dateStyle: timeOnly ? undefined : 'short',
      timeStyle: dateOnly ? undefined : seconds ? 'medium' : 'short',
      timeZone,
    })
  const text = useSyncExternalStore(
    never,
    () => format(),
    () => format('UTC'),
  )
  return <time dateTime={value}>{text}</time>
}
