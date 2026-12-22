'use client'

import { Check, Copy } from 'lucide-react'
import { useEffect, useState } from 'react'

import { Button, IconButton } from './button'

/** With `label` it is a full button, without it an icon. */
export function CopyButton({ value, label }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1500)
    return () => clearTimeout(timer)
  }, [copied])

  // The browser refuses the clipboard outside https and localhost. The text stays selectable there.
  const copy = () =>
    navigator.clipboard?.writeText(value).then(
      () => setCopied(true),
      () => {},
    )

  return (
    <>
      {label ? (
        <Button variant="outline" type="button" onClick={copy}>
          {copied ? <Check /> : <Copy />}
          {copied ? 'Copied' : label}
        </Button>
      ) : (
        <IconButton
          type="button"
          aria-label="Copy"
          onClick={copy}
          className={copied ? 'text-success' : 'text-muted-foreground'}
        >
          {copied ? <Check /> : <Copy />}
        </IconButton>
      )}
      <span role="status" className="sr-only">
        {copied && 'Copied'}
      </span>
    </>
  )
}
