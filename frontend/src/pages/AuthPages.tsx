import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Cpu, ArrowRight } from 'lucide-react';
import { loginSchema, registerSchema } from '@doombot/shared';
import { z } from 'zod';
import { useAuthStore } from '../store/authStore';
import { useUiStore } from '../store/uiStore';
import { Button, Panel } from '../components/ui/Primitives';

type LoginForm = z.infer<typeof loginSchema>;
type RegisterForm = z.infer<typeof registerSchema>;

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const { login, loading } = useAuthStore();
  const { addToast } = useUiStore();
  const [serverError, setServerError] = useState('');

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginForm>({ resolver: zodResolver(loginSchema) });

  const onSubmit = async (values: LoginForm) => {
    setServerError('');
    try {
      await login(values.email, values.password);
      addToast({ title: 'Signed in', variant: 'success' });
      navigate('/app/overview');
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        (!err?.response ? 'Cannot reach backend API (check VITE_API_URL or CORS).' : `Sign in failed (${err.response.status})`);
      setServerError(msg);
    }
  };

  return (
    <div className="min-h-screen app-canvas flex items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-5">
        <div className="text-center space-y-2">
          <Link to="/" className="inline-flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-2xl bg-[var(--squircle-bg)] text-[var(--squircle-fg)] flex items-center justify-center shadow-sm">
              <Cpu className="h-4.5 w-4.5 stroke-[2.2]" />
            </div>
            <span className="font-display font-semibold text-base tracking-tight">DOOMBOT</span>
          </Link>
          <h1 className="font-display text-2xl font-semibold tracking-tight">Sign in</h1>
        </div>

        <Panel className="p-6">
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            {serverError && (
              <div className="rounded-2xl border border-[#EF4444]/40 bg-[#EF4444]/10 px-3.5 py-2 text-xs text-[#EF4444]">
                {serverError}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-[var(--text-secondary)] pl-1">Email</label>
              <input
                type="email"
                {...register('email')}
                placeholder="kael@doombot.dev"
                className="w-full h-10 px-4 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs focus:outline-none focus:border-[var(--accent-sky)]"
              />
              {errors.email && <p className="text-[11px] text-[#EF4444] pl-1">{errors.email.message}</p>}
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-[var(--text-secondary)] pl-1">Password</label>
              <input
                type="password"
                {...register('password')}
                placeholder="••••••••"
                className="w-full h-10 px-4 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs focus:outline-none focus:border-[var(--accent-sky)]"
              />
              {errors.password && <p className="text-[11px] text-[#EF4444] pl-1">{errors.password.message}</p>}
            </div>

            <Button type="submit" variant="primary" size="md" loading={loading} className="w-full">
              Sign In <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </form>

          <div className="mt-4 pt-3.5 border-t border-[var(--border-subtle)] text-[11px] font-mono-tech text-[var(--text-secondary)] text-center">
            Demo: kael@doombot.dev / DoomBot!2026
          </div>
        </Panel>

        <p className="text-center text-xs text-[var(--text-secondary)]">
          No account?{' '}
          <Link to="/register" className="text-[var(--text-primary)] hover:underline font-medium">
            Create one
          </Link>
        </p>
      </div>
    </div>
  );
};

export const RegisterPage: React.FC = () => {
  const navigate = useNavigate();
  const { register: registerUser, loading } = useAuthStore();
  const { addToast } = useUiStore();
  const [serverError, setServerError] = useState('');

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterForm>({ resolver: zodResolver(registerSchema) });

  const onSubmit = async (values: RegisterForm) => {
    setServerError('');
    try {
      await registerUser(values.username, values.email, values.password);
      addToast({ title: 'Account created', variant: 'success' });
      navigate('/app/overview');
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        (!err?.response
          ? 'Cannot reach backend API (check VITE_API_URL or CORS).'
          : `Registration failed (${err.response.status})`);
      setServerError(msg);
    }
  };

  return (
    <div className="min-h-screen app-canvas flex items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-5">
        <div className="text-center space-y-2">
          <Link to="/" className="inline-flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-2xl bg-[var(--squircle-bg)] text-[var(--squircle-fg)] flex items-center justify-center shadow-sm">
              <Cpu className="h-4.5 w-4.5 stroke-[2.2]" />
            </div>
            <span className="font-display font-semibold text-base tracking-tight">DOOMBOT</span>
          </Link>
          <h1 className="font-display text-2xl font-semibold tracking-tight">Create account</h1>
        </div>

        <Panel className="p-6">
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            {serverError && (
              <div className="rounded-2xl border border-[#EF4444]/40 bg-[#EF4444]/10 px-3.5 py-2 text-xs text-[#EF4444]">
                {serverError}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-[var(--text-secondary)] pl-1">Username</label>
              <input
                type="text"
                {...register('username')}
                placeholder="alex_robotics"
                className="w-full h-10 px-4 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs focus:outline-none focus:border-[var(--accent-sky)]"
              />
              {errors.username && <p className="text-[11px] text-[#EF4444] pl-1">{errors.username.message}</p>}
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-[var(--text-secondary)] pl-1">Email</label>
              <input
                type="email"
                {...register('email')}
                placeholder="alex@domain.com"
                className="w-full h-10 px-4 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs focus:outline-none focus:border-[var(--accent-sky)]"
              />
              {errors.email && <p className="text-[11px] text-[#EF4444] pl-1">{errors.email.message}</p>}
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-[var(--text-secondary)] pl-1">Password</label>
              <input
                type="password"
                {...register('password')}
                placeholder="Min 6 characters"
                className="w-full h-10 px-4 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-xs focus:outline-none focus:border-[var(--accent-sky)]"
              />
              {errors.password && <p className="text-[11px] text-[#EF4444] pl-1">{errors.password.message}</p>}
            </div>

            <Button type="submit" variant="primary" size="md" loading={loading} className="w-full">
              Launch Studio <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </form>
        </Panel>

        <p className="text-center text-xs text-[var(--text-secondary)]">
          Already registered?{' '}
          <Link to="/login" className="text-[var(--text-primary)] hover:underline font-medium">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
};
