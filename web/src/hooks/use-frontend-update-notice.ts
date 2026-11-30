/*
Claude服务站 changes to new-api, distributed under the same
GNU Affero General Public License v3.0 (see LICENSE and NOTICE).
*/
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { isNewerFrontendLive, loadedEntryHash } from '@/lib/frontend-update'

const CHECK_INTERVAL_MS = 10 * 60 * 1000
const TOAST_ID = 'frontend-update'

/**
 * Ask the user to reload once a newer console is deployed. Checks when the
 * tab becomes visible again and every 10 minutes; the notice stays until
 * dismissed rather than reloading by itself, so unsaved input is not lost.
 */
export function useFrontendUpdateNotice() {
  const { t } = useTranslation()

  useEffect(() => {
    const loadedHash = loadedEntryHash()
    if (!loadedHash) return
    let notified = false
    let checking = false

    const check = async () => {
      if (notified || checking) return
      checking = true
      const updated = await isNewerFrontendLive(loadedHash)
      checking = false
      if (!updated) return
      notified = true
      toast.info(
        t(
          'The console has been updated. Reload the page to use the new version.'
        ),
        {
          id: TOAST_ID,
          duration: Infinity,
          action: {
            label: t('Refresh'),
            onClick: () => window.location.reload(),
          },
        }
      )
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') void check()
    }

    const timer = window.setInterval(() => void check(), CHECK_INTERVAL_MS)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [t])
}
