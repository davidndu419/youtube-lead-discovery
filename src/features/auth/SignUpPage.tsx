import { useState } from 'react'
import { Link } from 'react-router-dom'

import { AuthFormField } from './AuthFormField'
import { AuthNotice } from './AuthNotice'
import { authErrorMessage } from './auth-errors'
import { signUpSchema, type SignUpValues } from './auth-schemas'
import { useAuth } from './AuthProvider'
import { Button } from '@/components/ui/Button'
import { useZodForm } from '@/hooks/useZodForm'

export function SignUpPage() {
  const { signUp } = useAuth()
  const [submitError, setSubmitError] = useState<string>()
  const [confirmationRequired, setConfirmationRequired] = useState(false)
  const form = useZodForm<SignUpValues>(signUpSchema, {
    defaultValues: { displayName: '', email: '', password: '', confirmPassword: '' },
  })

  const onSubmit = form.handleSubmit(async (values) => {
    setSubmitError(undefined)
    try {
      const result = await signUp(values)
      setConfirmationRequired(result.confirmationRequired)
    } catch (error) {
      setSubmitError(authErrorMessage(error))
    }
  })

  if (confirmationRequired) {
    return (
      <div>
        <p className="text-sm font-semibold text-blue-700">Check your inbox</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">
          Confirm your email
        </h1>
        <div className="mt-6">
          <AuthNotice tone="success">
            We sent a confirmation link. Open it in this browser to finish signing in.
          </AuthNotice>
        </div>
        <Button asChild className="mt-6 w-full" variant="secondary">
          <Link to="/sign-in">Return to sign in</Link>
        </Button>
      </div>
    )
  }

  return (
    <div>
      <p className="text-sm font-semibold text-blue-700">Start securely</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">
        Create your account
      </h1>
      <p className="mt-2 text-sm leading-6 text-slate-600">
        Your isolated workspace and owner role are created automatically.
      </p>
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
          autoComplete="name"
          error={form.formState.errors.displayName?.message}
          label="Your name"
          {...form.register('displayName')}
        />
        <AuthFormField
          autoComplete="email"
          error={form.formState.errors.email?.message}
          label="Email address"
          type="email"
          {...form.register('email')}
        />
        <AuthFormField
          autoComplete="new-password"
          error={form.formState.errors.password?.message}
          label="Password"
          type="password"
          {...form.register('password')}
        />
        <AuthFormField
          autoComplete="new-password"
          error={form.formState.errors.confirmPassword?.message}
          label="Confirm password"
          type="password"
          {...form.register('confirmPassword')}
        />
        <Button className="w-full" disabled={form.formState.isSubmitting} type="submit">
          {form.formState.isSubmitting ? 'Creating account…' : 'Create account'}
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-slate-600">
        Already have an account?{' '}
        <Link className="font-semibold text-blue-700 hover:text-blue-900" to="/sign-in">
          Sign in
        </Link>
      </p>
    </div>
  )
}
