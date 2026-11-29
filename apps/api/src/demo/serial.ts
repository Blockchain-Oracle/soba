/**
 * Runs work one at a time, in order, in this process. The API is one process,
 * so this is what keeps a house wallet's sends from racing (two grants with
 * the same nonce, or two reads of the same balance) without holding a
 * database client open while waiting, which a burst of demo starts would
 * otherwise use up.
 */
export function oneAtATime(): <T>(work: () => Promise<T>) => Promise<T> {
  let tail: Promise<unknown> = Promise.resolve()
  return <T>(work: () => Promise<T>) => {
    const run = tail.then(work, work)
    tail = run.catch(() => {})
    return run
  }
}
