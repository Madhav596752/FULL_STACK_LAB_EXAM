import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { api, getErrorMessage } from '../../api/client.js';
import { homeFor, useAuthStore } from '../../store/authStore.js';
import AuthLayout, { Field } from './AuthLayout.jsx';
import { fieldErrors, registerSchema } from './schemas.js';

export default function RegisterPage() {
  const { user, setAuth } = useAuthStore();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '', role: 'RIDER' });
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  if (user) return <Navigate to={homeFor(user.role)} replace />;

  const update = (event) => setForm({ ...form, [event.target.name]: event.target.value });

  async function handleSubmit(event) {
    event.preventDefault();
    const parsed = registerSchema.safeParse(form);
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});

    setSubmitting(true);
    try {
      const { data } = await api.post('/auth/register', parsed.data);
      setAuth(data.data);
      navigate(homeFor(data.data.user.role), { replace: true });
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout title="Create account">
      <form onSubmit={handleSubmit} noValidate>
        <div className="mb-4 grid grid-cols-2 gap-2">
          {['RIDER', 'CAPTAIN'].map((role) => (
            <button
              type="button"
              key={role}
              onClick={() => setForm({ ...form, role })}
              className={`rounded-lg border py-3 font-semibold ${
                form.role === role ? 'border-ink bg-brand' : 'border-gray-300'
              }`}
            >
              {role === 'RIDER' ? 'I want rides' : 'I drive a bike'}
            </button>
          ))}
        </div>
        <Field
          label="Full name"
          name="name"
          value={form.name}
          onChange={update}
          error={errors.name}
        />
        <Field
          label="Email"
          name="email"
          type="email"
          value={form.email}
          onChange={update}
          error={errors.email}
        />
        <Field
          label="Phone (10 digits)"
          name="phone"
          inputMode="numeric"
          value={form.phone}
          onChange={update}
          error={errors.phone}
        />
        <Field
          label="Password"
          name="password"
          type="password"
          value={form.password}
          onChange={update}
          error={errors.password}
        />
        <button
          disabled={submitting}
          className="w-full rounded-xl bg-brand py-3 text-lg font-bold disabled:opacity-60"
        >
          {submitting ? 'Creating…' : 'Sign up'}
        </button>
      </form>
      <p className="mt-6 text-center text-sm">
        Already have an account?{' '}
        <Link to="/login" className="font-semibold underline">
          Log in
        </Link>
      </p>
    </AuthLayout>
  );
}
