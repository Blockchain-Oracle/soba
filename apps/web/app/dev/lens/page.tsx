import { notFound } from 'next/navigation'
import { LensSheet } from './sheet'

export const metadata = { title: 'Lens 3.0 sheet', robots: { index: false } }

/** Lens 3.0's sheet (plan R7 S1): every template, drawn by the real frame plan. Development only. */
export default function Page() {
  if (process.env.NODE_ENV === 'production') notFound()
  return <LensSheet />
}
