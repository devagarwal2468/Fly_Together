'use client';

import { useActionState } from 'react';
import { loginAction } from '@/lib/actions/auth';
import { idle } from '@/lib/actions/state';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, fieldAria, Input } from '@/components/ui/field';
import { PasswordInput } from './password-input';

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(loginAction, idle);
  const fe = state.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-5" noValidate>
      <input type="hidden" name="next" value={next} />
      {state.status === 'error' && state.message ? (
        <Alert tone="danger" role="alert">
          {state.message}
        </Alert>
      ) : null}
      <Field id="login-email" label="Email" error={fe.email}>
        <Input
          {...fieldAria('login-email', { error: fe.email })}
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          required
          defaultValue={state.values?.email ?? ''}
        />
      </Field>
      <Field id="login-password" label="Password" error={fe.password}>
        <PasswordInput
          {...fieldAria('login-password', { error: fe.password })}
          name="password"
          autoComplete="current-password"
          required
        />
      </Field>
      <Button type="submit" variant="primary" size="lg" block loading={pending}>
        Sign in
      </Button>
    </form>
  );
}
