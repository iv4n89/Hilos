import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from './api';

export function useInventoryMutations() {
  const qc = useQueryClient();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['inventory'] });
    qc.invalidateQueries({ queryKey: ['stats'] });
  };
  return {
    adjust: useMutation({ mutationFn: ({ id, delta }: { id: number; delta: number }) => api.adjust(id, delta), onSettled: refresh }),
    adjustDmc: useMutation({ mutationFn: ({ code, delta }: { code: string; delta: number }) => api.adjustDmc(code, delta), onSettled: refresh }),
    update: useMutation({ mutationFn: ({ id, ...data }: { id: number; quantity?: number; notes?: string; dmcCode?: string }) => api.update(id, data), onSuccess: refresh }),
    remove: useMutation({ mutationFn: (id: number) => api.remove(id), onSuccess: refresh }),
  };
}
