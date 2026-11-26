import { type InputHTMLAttributes } from 'react'

interface AuthFormFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  error?: string
  label: string
}

export function AuthFormField({ error, id, label, ...props }: AuthFormFieldProps) {
  const fieldId = id ?? props.name
  const errorId = error && fieldId ? `${fieldId}-error` : undefined

  return (
    <div>
      <label className="text-sm font-semibold text-slate-800" htmlFor={fieldId}>
        {label}
      </label>
      <input
        aria-describedby={errorId}
        aria-invalid={Boolean(error)}
        className="mt-2 h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-950 transition outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
        id={fieldId}
        {...props}
      />
      {error ? (
        <p className="mt-1.5 text-sm text-red-700" id={errorId} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}
