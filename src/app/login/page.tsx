import { Suspense } from 'react'
import { joinLook } from '@/lib/join-look'
import { LoginForm } from './login-form'

export const dynamic = 'force-dynamic'

// The form is unchanged. This wrapper only decides which look it wears: green
// and black once promoter pay is switched on, the look it has always had until then.
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ preview?: string }> }) {
  const { preview } = await searchParams
  const look = await joinLook(preview)
  return (
    <Suspense fallback={<main className="min-h-screen" />}>
      <LoginForm look={look.on ? 'score' : undefined} previewing={look.previewing} />
    </Suspense>
  )
}
