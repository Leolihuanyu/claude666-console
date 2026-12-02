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
import { Link, useSearch } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { useStatus } from '@/hooks/use-status'

import { AuthLayout } from '../auth-layout'
import { UserAuthForm } from './components/user-auth-form'

export function SignIn() {
  const { t } = useTranslation()
  const { redirect } = useSearch({ from: '/(auth)/sign-in' })
  const { status } = useStatus()

  return (
    <AuthLayout>
      <div className='flex w-full flex-col gap-6'>
        <div>
          <h1 className='text-[22px] font-semibold'>
            {t('Sign in to the console')}
          </h1>
          <p className='text-muted-foreground mt-1'>{t('Welcome back')}</p>
        </div>

        <UserAuthForm redirectTo={redirect} />

        {!status?.self_use_mode_enabled &&
        status?.register_enabled !== false ? (
          <p className='text-muted-foreground text-center text-sm'>
            {t('No account yet?')}{' '}
            <Link to='/sign-up' className='text-gold-deep hover:underline'>
              {t('Sign up')}
            </Link>
          </p>
        ) : null}
      </div>
    </AuthLayout>
  )
}
