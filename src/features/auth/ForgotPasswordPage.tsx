import { useState } from 'react'
import { Link } from 'react-router-dom'

import { AuthFormField } from './AuthFormField'
import { AuthNotice } from './AuthNotice'
import { authErrorMessage } from './auth-errors'
import { forgotPasswordSchema, type ForgotPasswordValues } from './auth-schemas'
import { useAuth } from './AuthProvider'
import { Button } from '@/components/ui/Button'
import { useZodForm } from '@/hooks/useZodForm'

export function ForgotPasswordPage() {
  const { requestPasswordReset } = useAuth()
  const [sent, setSent] = useState(false)
  const [submitError, setSubmitError] = useState<string>()
  const form = useZodForm<ForgotPasswordValues>(forgotPasswordSchema, {
    defaultValues: { email: '' },
  })

  const onSubmit = form.handleSubmit(async ({ email }) => {
    setSubmitError(undefined)
    try {
      await requestPasswordReset(email)
      setSent(true)
    } catch (error) {
      setSubmitError(authErrorMessage(error))
    }
  })

  return (
    <div>
      <p className="text-sm font-semibold text-blue-700">Account recovery</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">
        Reset your password
      </h1>
      <p className="mt-2 text-sm leading-6 text-slate-600">
        We’ll send a secure recovery link if an account can receive one.
      </p>
      {sent ? (
        <div className="mt-6">
          <AuthNotice tone="success">
            Check your inbox for a recovery link. For privacy, the response is the same
            for every email address.
          </AuthNotice>
        </div>
      ) : null}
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
          autoComplete="email"
          error={form.formState.errors.email?.message}
          label="Email address"
          type="email"
          {...form.register('email')}
        />
        <Button className="w-full" disabled={form.formState.isSubmitting} type="submit">
          {form.formState.isSubmitting ? 'Sending…' : 'Send recovery link'}
        </Button>
      </form>
      <p className="mt-6 text-center text-sm">
        <Link className="font-semibold text-blue-700 hover:text-blue-900" to="/sign-in">
          Return to sign in
        </Link>
      </p>
    </div>
  )
}
