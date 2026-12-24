'use client'
import { useEffect, useRef } from 'react'

const QUESTION = 'Close this window? Changes that were not saved are lost.'

/** Remembers that something was typed or chosen in a window, so that a click beside it asks before it closes the window. */
export function useTyped(open: boolean) {
  const typed = useRef(false)
  useEffect(() => {
    typed.current = false
  }, [open])
  return {
    onInput: () => {
      typed.current = true
    },
    mayClose: () => !typed.current || window.confirm(QUESTION),
  }
}
