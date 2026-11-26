import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { AuthFormField } from './AuthFormField'
import { AuthNotice } from './AuthNotice'
import { authErrorMessage } from './auth-errors'
import { resetPasswordSchema, type ResetPasswordValues } from './auth-schemas'
import { useAuth } from './AuthProvider'
import { Button } from '@/components/ui/Button'
import { useZodForm } from '@/hooks/useZodForm'

export function ResetPasswordPage() {
  const { status, updatePassword } = useAuth()
  const navigate = useNavigate()
  const [submitError, setSubmitError] = useState<string>()
  const form = useZodForm<ResetPasswordValues>(resetPasswordSchema, {
    defaultValues: { password: '', confirmPassword: '' },
  })

  const onSubmit = form.handleSubmit(async ({ password }) => {
    setSubmitError(undefined)
    try {
      await updatePassword(password)
      void navigate('/sign-in?recovered=1', { replace: true })
    } catch (error) {
      setSubmitError(authErrorMessage(error))
    }
  })

  if (status === 'loading')
    return (
      <p className="text-sm text-slate-600" role="status">
        Validating recovery link…
      </p>
    )

  if (status !== 'authenticated') {
    return (
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-slate-950">
          Recovery link unavailable
        </h1>
        <div className="mt-6">
          <AuthNotice>
            This recovery link is invalid or expired. Request a new link to continue.
          </AuthNotice>
        </div>
        <Button asChild className="mt-6 w-full">
          <Link to="/forgot-password">Request a new link</Link>
        </Button>
      </div>
    )
  }

  return (
    <div>
      <p className="text-sm font-semibold text-blue-700">Secure account update</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">
        Choose a new password
      </h1>
      {submitError ? (
        <div className="mt-6">
          <AuthNotice>{submitError}</AuthNotice>
        </div>
      ) : null}
      <form
        className="mt-6 space-y-5"
        noValidate
        onSubmit={(event) => void onSubmit(event)}
      >
        <AuthFormField
          autoComplete="new-password"
          error={form.formState.errors.password?.message}
          label="New password"
          type="password"
          {...form.register('password')}
        />
        <AuthFormField
          autoComplete="new-password"
          error={form.formState.errors.confirmPassword?.message}
          label="Confirm new password"
          type="password"
          {...form.register('confirmPassword')}
        />
        <Button className="w-full" disabled={form.formState.isSubmitting} type="submit">
          {form.formState.isSubmitting ? 'Updating…' : 'Update password'}
        </Button>
      </form>
    </div>
  )
}
