'use client'

import { useEffect } from 'react'

const EDGE = 28

/**
 * In the installed app: a swipe from the left edge opens the menu, and one to the left closes it.
 * Taking the touch at the edge is also what keeps an iPhone from going back a page. Android's own
 * back gesture belongs to the phone, and no web page can stop it.
 */
export function useSwipe(setOpen: (open: boolean) => void) {
  useEffect(() => {
    if (!matchMedia('(display-mode: standalone)').matches) return
    let start: { x: number; y: number; edge: boolean; target: EventTarget | null } | null = null

    const down = (event: TouchEvent) => {
      start = null
      if (event.touches.length !== 1) return
      const { clientX: x, clientY: y } = event.touches[0]
      const edge = x < EDGE
      if ((edge || x > innerWidth - EDGE) && event.cancelable) event.preventDefault()
      start = { x, y, edge, target: event.target }
    }
    const up = (event: TouchEvent) => {
      if (!start) return
      const { x, y, edge, target } = start
      start = null
      const dx = event.changedTouches[0].clientX - x
      const dy = event.changedTouches[0].clientY - y
      const sideways = Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)
      if (sideways && dx < 0) setOpen(false)
      if (sideways && dx > 0 && edge && !document.querySelector('[role=dialog]')) setOpen(true)
      // A touch taken at the edge no longer clicks by itself.
      const taken = edge || x > innerWidth - EDGE
      if (taken && Math.hypot(dx, dy) < 10 && target instanceof Element) {
        target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
      }
    }
    document.addEventListener('touchstart', down, { passive: false })
    document.addEventListener('touchend', up)
    return () => {
      document.removeEventListener('touchstart', down)
      document.removeEventListener('touchend', up)
    }
  }, [setOpen])
}
