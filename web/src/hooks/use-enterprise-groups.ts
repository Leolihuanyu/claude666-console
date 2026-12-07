/*
Claude服务站 changes to new-api, distributed under the same
GNU Affero General Public License v3.0 (see LICENSE and NOTICE).
*/
import { useQuery } from '@tanstack/react-query'

import { getEnterpriseGroups } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'

const EMPTY: Record<string, string> = {}

/**
 * Admin pages: enterprise group → the name its customer sees. Empty until
 * loaded or when the request fails, so pages simply show no marks.
 */
export function useEnterpriseGroups(enabled = true): Record<string, string> {
  const query = useQuery({
    queryKey: ['enterprise-groups'],
    queryFn: async () => requireServerSuccess(await getEnterpriseGroups()),
    enabled,
    staleTime: 60_000,
    meta: { errorToast: false },
  })
  return query.data?.data ?? EMPTY
}
