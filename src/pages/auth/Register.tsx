import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, FocusEvent, FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { registerApi } from '../../services/authApi'
import './Login.css' // shares the Login styles so both screens look the same

type Field = 'name' | 'studentId' | 'email' | 'password' | 'confirmPassword'
type Values = Record<Field, string>
type Errors = Partial<Record<Field, string>>

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function validate(field: Field, value: string, all: Values): string {
  if (field === 'name') {
    const trimmed = value.trim()
    if (!trimmed) return 'Enter your full name.'
    if (trimmed.length < 2) return 'Full name must be at least 2 characters.'
    if (trimmed.length > 100) return 'Full name must be 100 characters or fewer.'
  }
  if (field === 'studentId') {
    if (value.trim().length > 20) return 'Student ID must be 20 characters or fewer.'
  }
  if (field === 'email') {
    const trimmed = value.trim()
    if (!trimmed) return 'Enter your email address.'
    if (!EMAIL_PATTERN.test(trimmed)) return 'Enter a valid email, like name@example.com.'
  }
  if (field === 'password') {
    if (!value) return 'Create a password.'
    if (value.length < 8) return 'Password must be at least 8 characters.'
    if (!/[A-Za-z]/.test(value) || !/[0-9]/.test(value))
      return 'Password must include at least one letter and one number.'
  }
  if (field === 'confirmPassword') {
    if (!value) return 'Re-enter your password.'
    if (value !== all.password) return 'Passwords don’t match.'
  }
  return ''
}

function Register() {
  const navigate = useNavigate()
  const redirectTimerRef = useRef<number | null>(null)
  const [values, setValues] = useState<Values>({
    name: '',
    studentId: '',
    email: '',
    password: '',
    confirmPassword: ''
  })
  const [errors, setErrors] = useState<Errors>({})
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({})
  const [serverError, setServerError] = useState('')
  const [success, setSuccess] = useState(false)
  const [isLoading, setIsLoading] = useState(false)

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current !== null) {
        window.clearTimeout(redirectTimerRef.current)
      }
    }
  }, [])

  function handleChange(e: ChangeEvent<HTMLInputElement>) {
    const field = e.target.name as Field
    const next = { ...values, [field]: e.target.value }
    setValues(next)
    setServerError('')

    // Re-validate visited fields live. Changing the password also affects the confirm field.
    setErrors((prev) => {
      const updated = { ...prev }
      if (touched[field]) updated[field] = validate(field, next[field], next)
      if (field === 'password' && touched.confirmPassword)
        updated.confirmPassword = validate('confirmPassword', next.confirmPassword, next)
      return updated
    })
  }

  function handleBlur(e: FocusEvent<HTMLInputElement>) {
    const field = e.target.name as Field
    setTouched((prev) => ({ ...prev, [field]: true }))
    setErrors((prev) => ({ ...prev, [field]: validate(field, values[field], values) }))
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()

    const nextErrors: Errors = {
      name: validate('name', values.name, values),
      studentId: validate('studentId', values.studentId, values),
      email: validate('email', values.email, values),
      password: validate('password', values.password, values),
      confirmPassword: validate('confirmPassword', values.confirmPassword, values),
    }
    setErrors(nextErrors)
    setTouched({
      name: true,
      studentId: true,
      email: true,
      password: true,
      confirmPassword: true
    })
    if (Object.values(nextErrors).some(Boolean)) return

    setIsLoading(true)
    setServerError('')

    // 1. Call Backend REST API endpoint (POST /api/auth/register)
    const apiRes = await registerApi({
      email: values.email.trim(),
      password: values.password,
      name: values.name.trim(),
      studentId: values.studentId.trim() || undefined,
      role: 'user'
    })

    if (apiRes.success) {
      setSuccess(true)
      setIsLoading(false)
      redirectTimerRef.current = window.setTimeout(() => navigate('/login'), 1500)
      return
    }

    if (apiRes.details) {
      setErrors((prev) => ({
        ...prev,
        ...(apiRes.details?.name ? { name: apiRes.details.name } : {}),
        ...(apiRes.details?.studentId ? { studentId: apiRes.details.studentId } : {}),
        ...(apiRes.details?.email ? { email: apiRes.details.email } : {}),
        ...(apiRes.details?.password ? { password: apiRes.details.password } : {})
      }))
    }

    setServerError(apiRes.error || 'Could not create your account. Please try again.')
    setIsLoading(false)
  }

  return (
    <main className="login">
      <section className="login__panel" aria-labelledby="register-title">
        <h1 id="register-title" className="login__title">Create your account</h1>
        <p className="login__intro">Join queues from anywhere and track your place in line.</p>

        {serverError && (
          <p className="login__alert" role="alert">
            {serverError}
          </p>
        )}

        {success && (
          <p className="login__alert login__alert--success" role="status">
            Account created. Taking you to the login page…
          </p>
        )}

        <form onSubmit={handleSubmit} noValidate>
          <div className="login__field">
            <label htmlFor="name">Full Name</label>
            <input
              id="name"
              name="name"
              type="text"
              autoComplete="name"
              maxLength={100}
              value={values.name}
              onChange={handleChange}
              onBlur={handleBlur}
              aria-invalid={!!errors.name}
              aria-describedby={errors.name ? 'name-error' : undefined}
            />
            {errors.name && (
              <span id="name-error" className="login__error">
                {errors.name}
              </span>
            )}
          </div>

          <div className="login__field">
            <label htmlFor="studentId">Student ID (optional)</label>
            <input
              id="studentId"
              name="studentId"
              type="text"
              maxLength={20}
              placeholder="e.g., 2229999"
              value={values.studentId}
              onChange={handleChange}
              onBlur={handleBlur}
              aria-invalid={!!errors.studentId}
              aria-describedby={errors.studentId ? 'studentId-error' : undefined}
            />
            {errors.studentId && (
              <span id="studentId-error" className="login__error">
                {errors.studentId}
              </span>
            )}
          </div>

          <div className="login__field">
            <label htmlFor="email">Email</label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              value={values.email}
              onChange={handleChange}
              onBlur={handleBlur}
              aria-invalid={!!errors.email}
              aria-describedby={errors.email ? 'email-error' : undefined}
            />
            {errors.email && (
              <span id="email-error" className="login__error">
                {errors.email}
              </span>
            )}
          </div>

          <div className="login__field">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="new-password"
              value={values.password}
              onChange={handleChange}
              onBlur={handleBlur}
              aria-invalid={!!errors.password}
              aria-describedby="password-help"
            />
            <span
              id="password-help"
              className={errors.password ? 'login__error' : 'login__help'}
            >
              {errors.password || 'At least 8 characters, with a letter and a number.'}
            </span>
          </div>

          <div className="login__field">
            <label htmlFor="confirmPassword">Confirm password</label>
            <input
              id="confirmPassword"
              name="confirmPassword"
              type="password"
              autoComplete="new-password"
              value={values.confirmPassword}
              onChange={handleChange}
              onBlur={handleBlur}
              aria-invalid={!!errors.confirmPassword}
              aria-describedby={errors.confirmPassword ? 'confirm-error' : undefined}
            />
            {errors.confirmPassword && (
              <span id="confirm-error" className="login__error">
                {errors.confirmPassword}
              </span>
            )}
          </div>

          <button type="submit" className="login__submit" disabled={success || isLoading}>
            {isLoading ? 'Creating account…' : 'Create account'}
          </button>
        </form>

        <p className="login__switch">
          Already have an account? <Link to="/login">Log in</Link>
        </p>
      </section>
    </main>
  )
}

export default Register
