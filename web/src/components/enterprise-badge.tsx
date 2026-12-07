/*
Claude服务站 changes to new-api, distributed under the same
GNU Affero General Public License v3.0 (see LICENSE and NOTICE).
*/
import { Building2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

/**
 * The champagne-gold "企业专供" mark shown wherever an enterprise group or
 * account appears. Whether a group is one is decided by the server
 * (`setting.IsEnterpriseGroup`) and read from the API.
 */
export function EnterpriseBadge(props: { className?: string }) {
  const { t } = useTranslation()
  return (
    <Badge
      variant='outline'
      data-slot='enterprise-badge'
      className={cn(
        'border-gold/45 bg-gold-soft text-gold-deep font-medium tracking-wide',
        props.className
      )}
    >
      <Building2 aria-hidden='true' data-icon='inline-start' />
      {t('Enterprise exclusive')}
    </Badge>
  )
}

/** The badge's icon alone, for option lists and chips. */
export function EnterpriseGroupIcon() {
  return <Building2 aria-hidden='true' className='text-gold-deep size-3.5' />
}
