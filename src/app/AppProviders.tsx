import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { type PropsWithChildren, useState } from 'react'

import { AuthProvider, useAuth } from '@/features/auth/AuthProvider'
import { WorkspaceProvider } from '@/features/workspace/WorkspaceProvider'

export function AppProviders({ children }: PropsWithChildren) {
  return (
    <AuthProvider>
      <SessionScope>{children}</SessionScope>
    </AuthProvider>
  )
}
function SessionScope({ children }: PropsWithChildren) {
  const { user } = useAuth()
  return <SessionCache key={user?.id ?? 'guest'}>{children}</SessionCache>
}
function SessionCache({ children }: PropsWithChildren) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: (failures, error) =>
              failures < 1 &&
              (error instanceof TypeError ||
                (error instanceof Error &&
                  'retryable' in error &&
                  error.retryable === true)),
            retryDelay: () => 650 + Math.random() * 400,
            gcTime: 120000,
            staleTime: 30_000,
            refetchOnWindowFocus: false,
          },
          mutations: {
            retry: false,
          },
        },
      }),
  )

  return (
    <QueryClientProvider client={queryClient}>
      <WorkspaceProvider>{children}</WorkspaceProvider>
    </QueryClientProvider>
  )
}
