export type Problem = {
  error?: string
  /** What is wrong with each field, by name. Only when the server refused what was typed. */
  fields?: Record<string, string>
}

/** Calls our API from the browser. Resolves to its answer, or to `error` in words. Never throws. */
export async function api<T>(
  method: string,
  path: string,
  body?: string,
): Promise<Partial<T> & Problem> {
  const error = "That didn't work. Try again."
  try {
    const res = await fetch(`/api/${path}`, {
      method,
      body,
      headers: { 'content-type': 'application/json' },
    })
    const answer = await res.json()
    if (res.ok) return answer
    // Our own endpoints send `error`, Payload's send `errors`.
    const [first] = answer.errors ?? []
    const list: { path: string; message: string }[] = first?.data?.errors ?? []
    return {
      error:
        [answer.error, list[0]?.message, first?.message].find((e) => typeof e === 'string') ??
        error,
      fields: Object.fromEntries(list.map((e) => [e.path, e.message])),
    } as Partial<T> & Problem
  } catch {
    return { error } as Partial<T> & Problem
  }
}
