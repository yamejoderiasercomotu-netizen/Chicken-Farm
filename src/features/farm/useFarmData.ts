import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { getSettings, listEggs, listFlocks, listHenHistory } from '@/data/repositories'
import type { FlockInput } from '@/domain/eggs'

export function useFarmData() {
  const flocks = useQuery({ queryKey: ['flocks'], queryFn: listFlocks })
  const history = useQuery({ queryKey: ['hen-history'], queryFn: listHenHistory })
  const eggs = useQuery({ queryKey: ['eggs'], queryFn: listEggs })
  const settings = useQuery({ queryKey: ['settings'], queryFn: getSettings })

  const flockInputs: FlockInput[] = useMemo(
    () =>
      (flocks.data ?? []).map((f) => ({
        id: f.id,
        status: f.status,
        breedProfile: f.breed_profile,
        henCount: f.hen_count,
        unproductiveCount: f.unproductive_count,
        conditionFactor: f.condition_factor,
        birthDate: f.birth_date,
        manualRate: f.laying_rate_manual,
        history: (history.data ?? []).filter((h) => h.group_id === f.id).map((h) => ({ date: h.change_date, countAfter: h.count_after })),
      })),
    [flocks.data, history.data],
  )

  return {
    flocks: flocks.data ?? [],
    history: history.data ?? [],
    eggs: eggs.data ?? [],
    latitude: settings.data?.latitude ?? 40.4,
    flockInputs,
    isLoading: flocks.isLoading || history.isLoading || eggs.isLoading || settings.isLoading,
    error: (flocks.error ?? history.error ?? eggs.error ?? settings.error) as Error | null,
  }
}
