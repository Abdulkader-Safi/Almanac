import type { Payload } from 'payload'
import type { z } from 'zod'

import type { AuditLog } from '@/payload-types'
import type { Scope } from '@/lib/oauth/resolveScope'

export type Tool<Input extends z.ZodObject = z.ZodObject> = {
  name: string
  title: string
  description: string
  input: Input
  /** `scope` is what this user can see now. Throw a `ToolError` to tell the user what went wrong. */
  run: (
    args: z.infer<Input>,
    context: {
      payload: Payload
      scope: Scope
      log: Log
      /** Tells the app how far a long question is, if it asked to know. */
      progress?: (done: number, total: number) => Promise<void>
    },
  ) => Promise<object>
}

/** What a tool did, for its audit log entry. The tool fills it in as it goes. */
export type Log = {
  /** From `propertyKey`. */
  properties: string[]
  source: AuditLog['source']
  googleCalls: number
}

/** Keeps the type of `run`'s arguments tied to `input`. */
export const defineTool = <Input extends z.ZodObject>(tool: Tool<Input>) => tool as unknown as Tool

/** Its message goes to the user as it is. The text of any other error stays in the log. */
export class ToolError extends Error {
  name = 'ToolError'
  constructor(
    message: string,
    readonly outcome: 'denied' | 'error' = 'error',
  ) {
    super(message)
  }
}
