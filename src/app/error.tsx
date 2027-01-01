'use client'
import { useRouter } from '@/shared/lib/nav'
import { startTransition } from 'react'
import { NoAnswer } from '@/shared/ui/NoAnswer'

/** A page that could not be made says so and can be asked again; the side menu stays. The reason is in the server's log. */
export default function PageError({ reset }: { error: Error; reset: () => void }) {
  const router = useRouter()
  const again = () =>
    startTransition(() => {
      router.refresh()
      reset()
    })
  return <NoAnswer why="Something went wrong" again={again} />
}
