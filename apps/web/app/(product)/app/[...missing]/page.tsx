import { notFound } from 'next/navigation'

/** Any unknown address under /app shows the not-found page inside the app, not a bare one. */
export default function Missing() {
  notFound()
}
