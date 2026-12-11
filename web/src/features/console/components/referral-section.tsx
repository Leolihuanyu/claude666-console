/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { AffiliateRewardsCard } from '@/features/wallet/components/affiliate-rewards-card'
import { TransferDialog } from '@/features/wallet/components/dialogs/transfer-dialog'
import { useAffiliate } from '@/features/wallet/hooks'
import type { TopupInfo, UserWalletData } from '@/features/wallet/types'

/**
 * The wallet's referral program (link, pending / earned / invites, transfer to
 * balance) on the top-up page, which replaced the wallet. Shown while
 * referrals are rewarded, and also while the user still has rewards to
 * transfer after they stopped.
 */
export function ReferralSection(props: {
  topupInfo: TopupInfo | null
  user: UserWalletData | undefined
}) {
  const queryClient = useQueryClient()
  const { affiliateLink, loading, transferQuota, transferring } =
    useAffiliate()
  const [transferOpen, setTransferOpen] = useState(false)

  const inviterBonus = props.topupInfo?.referral_inviter_bonus ?? 0
  const pending = props.user?.aff_quota ?? 0
  if (inviterBonus <= 0 && pending <= 0) return null

  const transfer = async (amount: number) => {
    const ok = await transferQuota(amount)
    if (ok) await queryClient.invalidateQueries({ queryKey: ['console'] })
    return ok
  }

  return (
    <section id='referral' className='scroll-mt-4'>
      <AffiliateRewardsCard
        user={props.user ?? null}
        affiliateLink={affiliateLink}
        inviterBonus={inviterBonus}
        inviteeBonus={props.topupInfo?.referral_invitee_bonus ?? 0}
        minTopup={props.topupInfo?.referral_min_topup ?? 0}
        onTransfer={() => setTransferOpen(true)}
        complianceConfirmed={
          props.topupInfo?.payment_compliance_confirmed !== false
        }
        loading={loading}
      />
      <TransferDialog
        open={transferOpen}
        onOpenChange={setTransferOpen}
        onConfirm={transfer}
        availableQuota={pending}
        transferring={transferring}
      />
    </section>
  )
}
