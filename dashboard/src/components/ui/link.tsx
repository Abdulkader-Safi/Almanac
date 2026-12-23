'use client'

import NextLink from 'next/link'
import { useState, type ComponentProps } from 'react'

/**
 * Loads its page when someone points at it or touches it, so it is there when the click lands. Next's
 * own way asks the server twice about every link in view, and gets nothing useful: these pages have
 * no static part.
 */
export function Link(props: ComponentProps<typeof NextLink>) {
  const [near, setNear] = useState(false)
  const load = () => setNear(true)
  return (
    <NextLink
      {...props}
      prefetch={near}
      onMouseEnter={(event) => {
        load()
        props.onMouseEnter?.(event)
      }}
      onTouchStart={(event) => {
        load()
        props.onTouchStart?.(event)
      }}
      onFocus={(event) => {
        load()
        props.onFocus?.(event)
      }}
    />
  )
}
