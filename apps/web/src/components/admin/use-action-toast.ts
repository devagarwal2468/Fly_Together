'use client';

import { useEffect, useRef } from 'react';
import { useToast } from '@/components/ui/toast';
import type { ActionState } from '@/lib/actions/state';

/** Shows one toast per action result (keyed on `at`, so repeated results still notify). */
export function useActionToast(state: ActionState, successTitle?: string) {
  const toast = useToast();
  const seen = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!state.at || state.at === seen.current) return;
    seen.current = state.at;
    if (state.status === 'success')
      toast({ tone: 'success', title: successTitle ?? state.message ?? 'Saved' });
    else if (state.status === 'error')
      toast({
        tone: 'error',
        title: state.message ?? 'That did not work',
        description: state.requestId ? `Reference: ${state.requestId}` : undefined,
      });
  }, [state, toast, successTitle]);
}
