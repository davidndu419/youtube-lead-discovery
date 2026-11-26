import { useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'

import { AuthFormField } from './AuthFormField'
import { AuthNotice } from './AuthNotice'
import { authErrorMessage } from './auth-errors'
import { signInSchema, type SignInValues } from './auth-schemas'
import { useAuth } from './AuthProvider'
import { Button } from '@/components/ui/Button'
import { useZodForm } from '@/hooks/useZodForm'

export function SignInPage() {
  const { signIn } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [searchParams] = useSearchParams()
  const [submitError, setSubmitError] = useState<string>()
  const form = useZodForm<SignInValues>(signInSchema, {
    defaultValues: { email: '', password: '' },
  })

  const from = (location.state as { from?: string } | null)?.from ?? '/'

  const onSubmit = form.handleSubmit(async (values) => {
    setSubmitError(undefined)
    try {
      await signIn(values.email, values.password)
      void navigate(from, { replace: true })
    } catch (error) {
      setSubmitError(authErrorMessage(error))
    }
  })

  return (
    <div>
      <p className="text-sm font-semibold text-blue-700">Welcome back</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">Sign in</h1>
      <p className="mt-2 text-sm leading-6 text-slate-600">
        Enter your account details to open your workspace.
      </p>

      <div className="mt-6 space-y-3">
        {searchParams.has('confirmed') ? (
          <AuthNotice tone="success">
            Your email is confirmed. You can sign in now.
          </AuthNotice>
        ) : null}
        {searchParams.has('recovered') ? (
          <AuthNotice tone="success">
            Your password was updated. Sign in with the new password.
          </AuthNotice>
        ) : null}
        {submitError ? <AuthNotice>{submitError}</AuthNotice> : null}
      </div>

      <form
        className="mt-6 space-y-5"
        noValidate
        onSubmit={(event) => void onSubmit(event)}
      >
        <AuthFormField
          autoComplete="email"
          error={form.formState.errors.email?.message}
          label="Email address"
          type="email"
          {...form.register('email')}
        />
        <div>
          <AuthFormField
            autoComplete="current-password"
            error={form.formState.errors.password?.message}
            label="Password"
            type="password"
            {...form.register('password')}
          />
          <div className="mt-2 text-right">
            <Link
              className="text-sm font-semibold text-blue-700 hover:text-blue-900"
              to="/forgot-password"
            >
              Forgot password?
            </Link>
          </div>
        </div>
        <Button className="w-full" disabled={form.formState.isSubmitting} type="submit">
          {form.formState.isSubmitting ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-slate-600">
        New to SignalDesk?{' '}
        <Link className="font-semibold text-blue-700 hover:text-blue-900" to="/sign-up">
          Create an account
        </Link>
      </p>
    </div>
  )
}
