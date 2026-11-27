'use client'

import { SAMPLES } from '@soba/glass-format/dev-samples'
import { Lens } from '@/components/lens/lens'

export function LensSheet() {
  return (
    <main className="mx-auto grid max-w-[1400px] gap-8 px-4 py-10 md:grid-cols-2">
      {SAMPLES.map((s) => (
        <section key={s.name} data-sample={s.name} className="grid gap-2">
          <h2 className="font-mono text-sm text-muted-ink">{s.name}</h2>
          <Lens view={s.view} />
        </section>
      ))}
    </main>
  )
}
