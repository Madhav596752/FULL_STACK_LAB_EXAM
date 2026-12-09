import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { api, getErrorMessage } from '../../api/client.js';
import { homeFor, useAuthStore } from '../../store/authStore.js';
import AuthLayout, { Field } from './AuthLayout.jsx';
import { fieldErrors, loginSchema } from './schemas.js';

export default function LoginPage() {
  const { user, setAuth } = useAuthStore();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  if (user) return <Navigate to={homeFor(user.role)} replace />;

  const update = (event) => setForm({ ...form, [event.target.name]: event.target.value });

  async function handleSubmit(event) {
    event.preventDefault();
    const parsed = loginSchema.safeParse(form);
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});

    setSubmitting(true);
    try {
      const { data } = await api.post('/auth/login', parsed.data);
      setAuth(data.data);
      navigate(homeFor(data.data.user.role), { replace: true });
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout title="Log in">
      <form onSubmit={handleSubmit} noValidate>
        <Field
          label="Email or admin username"
          name="email"
          type="text"
          value={form.email}
          onChange={update}
          error={errors.email}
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
          {submitting ? 'Logging in…' : 'Log in'}
        </button>
      </form>
      <p className="mt-6 text-center text-sm">
        New here?{' '}
        <Link to="/register" className="font-semibold underline">
          Create an account
        </Link>
      </p>
    </AuthLayout>
  );
}
