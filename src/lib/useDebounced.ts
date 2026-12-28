import { useEffect, useState } from 'react'
export function useDebounced(value: string) {
  const [settled, set] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => set(value), 300)
    return () => clearTimeout(timer)
  }, [value])
  return settled
}
