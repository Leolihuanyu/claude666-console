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
import { cleanup, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'

import { AppHeader } from '../app-header'

vi.mock('@tanstack/react-router', () => ({
  Link: (props: {
    to: string
    'aria-label'?: string
    children?: ReactNode
  }) => (
    <a href={props.to} aria-label={props['aria-label']}>
      {props.children}
    </a>
  ),
}))
vi.mock('@/stores/auth-store', () => ({
  useAuthStore: (select: (state: unknown) => unknown) =>
    select({ auth: { user: { role: 100, enterprise_group: false } } }),
}))
// The server supplies no version, which used to read 未知版本 by the brand.
vi.mock('@/hooks/use-status', () => ({
  useStatus: () => ({ status: { system_name: '狮子API', version: '' } }),
}))
vi.mock('@/hooks/use-system-config', () => ({
  useSystemConfig: () => ({ logo: '/logo.png' }),
}))
vi.mock('@/hooks/use-notifications', () => ({ useNotifications: () => ({}) }))
vi.mock('@/hooks/use-top-nav-links', () => ({ useTopNavLinks: () => [] }))
vi.mock('@/components/config-drawer', () => ({ ConfigDrawer: () => null }))
vi.mock('@/components/enterprise-badge', () => ({
  EnterpriseBadge: () => null,
}))
vi.mock('@/components/language-switcher', () => ({
  LanguageSwitcher: () => null,
}))
vi.mock('@/components/notification-popover', () => ({
  NotificationPopover: () => null,
}))
vi.mock('@/components/profile-dropdown', () => ({
  ProfileDropdown: () => null,
}))
vi.mock('@/components/search', () => ({ Search: () => null }))
vi.mock('@/components/theme-switch', () => ({ ThemeSwitch: () => null }))
vi.mock('../header', () => ({
  Header: (props: { children?: ReactNode }) => (
    <header>{props.children}</header>
  ),
}))
vi.mock('../top-nav', () => ({ TopNav: () => null }))

afterEach(cleanup)

it('the header brand shows the name without a version label, even to admins', () => {
  render(<AppHeader />)

  expect(screen.getByRole('link', { name: 'Go to home' })).toHaveTextContent(
    '狮子API'
  )
  expect(screen.queryByText('Unknown version')).toBeNull()
  expect(screen.queryByRole('button', { name: /System updates/ })).toBeNull()
})
