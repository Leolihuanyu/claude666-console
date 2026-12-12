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
import {
  Bitcoin,
  BookOpen,
  Box,
  ChartNoAxesColumn,
  CircleHelp,
  FlaskConical,
  Tag,
  ClipboardList,
  CreditCard,
  FileText,
  Handshake,
  House,
  Key,
  LayoutDashboard,
  ListTodo,
  Megaphone,
  MessageSquare,
  MessagesSquare,
  PlugZap,
  Radio,
  ServerCog,
  Settings,
  Store,
  Ticket,
  User,
  Users,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { SidebarBadges, SidebarData } from '@/components/layout/types'
import { CONTACT_URL, DOCS_URL } from '@/lib/claude666'
import { ROLE } from '@/lib/roles'

/**
 * Root navigation groups for the application sidebar.
 *
 * These are shown when the URL does not match any nested sidebar view
 * registered in `layout/lib/sidebar-view-registry.ts`.
 */
export function useSidebarData(badges: SidebarBadges = {}): SidebarData {
  const { t } = useTranslation()

  return {
    navGroups: [
      {
        id: 'general',
        title: t('Console'),
        items: [
          {
            title: t('Overview'),
            url: '/dashboard/overview',
            icon: House,
          },
          {
            title: t('Conversation'),
            url: '/conversation',
            icon: MessageSquare,
          },
          {
            title: t('API Key'),
            url: '/keys',
            icon: Key,
          },
          {
            title: t('Usage details'),
            url: '/usage',
            icon: ChartNoAxesColumn,
          },
          {
            title: t('Wallet & billing'),
            url: '/billing',
            icon: CreditCard,
          },
          {
            title: t('Yunmao top-up'),
            url: '/card-topup',
            icon: Store,
          },
          {
            title: t('Crypto top-up'),
            url: '/crypto-topup',
            icon: Bitcoin,
            usdtTopupOnly: true,
          },
          {
            title: t('Models & pricing'),
            url: '/prices',
            icon: Tag,
          },
        ],
      },
      {
        // Upstream's consoles, kept for administrators only (Claude服务站
        // customers use the pages above).
        id: 'tools',
        title: t('Tools'),
        items: [
          {
            title: t('Playground'),
            url: '/playground',
            icon: FlaskConical,
            requiredRole: ROLE.ADMIN,
          },
          {
            title: t('Chat'),
            icon: MessagesSquare,
            type: 'chat-presets',
            requiredRole: ROLE.ADMIN,
          },
          {
            title: t('Dashboard'),
            url: '/dashboard/models',
            icon: LayoutDashboard,
            requiredRole: ROLE.ADMIN,
          },
          {
            title: t('Usage Logs'),
            url: '/usage-logs/common',
            icon: FileText,
            requiredRole: ROLE.ADMIN,
          },
          {
            title: t('Audit Logs'),
            url: '/usage-logs/audit',
            icon: ClipboardList,
            requiredRole: ROLE.ADMIN,
          },
          {
            title: t('Task Logs'),
            url: '/usage-logs/task',
            activeUrls: ['/usage-logs/drawing'],
            configUrls: ['/usage-logs/drawing', '/usage-logs/task'],
            icon: ListTodo,
            requiredRole: ROLE.ADMIN,
          },
        ],
      },
      {
        id: 'partner',
        title: t('Partnership'),
        items: [
          {
            title: t('Partner Center'),
            url: '/partner',
            icon: Handshake,
            partnersOnly: true,
          },
        ],
      },
      {
        id: 'help',
        title: t('Help'),
        items: [
          {
            title: t('Integration docs'),
            url: DOCS_URL,
            icon: BookOpen,
            external: true,
          },
          {
            title: t('Contact support'),
            url: CONTACT_URL,
            icon: CircleHelp,
            external: true,
          },
          {
            title: t('Account settings'),
            url: '/profile',
            activeUrls: ['/security'],
            configUrls: ['/profile', '/security'],
            icon: User,
          },
        ],
      },
      {
        id: 'admin',
        title: t('Admin'),
        items: [
          {
            title: t('Channels'),
            url: '/channels',
            icon: Radio,
          },
          {
            title: t('Models'),
            url: '/models/metadata',
            icon: Box,
          },
          {
            title: t('Users'),
            url: '/users',
            icon: Users,
          },
          {
            title: t('Redemption Codes'),
            url: '/redemption-codes',
            icon: Ticket,
          },
          {
            title: t('Subscriptions'),
            url: '/subscriptions',
            icon: CreditCard,
          },
          {
            title: t('Partners'),
            url: '/partners',
            icon: Megaphone,
          },
          {
            title: t('System Info'),
            url: '/system-info',
            icon: ServerCog,
            requiredRole: ROLE.SUPER_ADMIN,
          },
          {
            title: t('Task Plugins'),
            url: '/task-plugins',
            icon: PlugZap,
            requiredRole: ROLE.SUPER_ADMIN,
          },
          {
            title: t('System Settings'),
            url: '/system-settings/site',
            activeUrls: ['/system-settings'],
            icon: Settings,
            requiredRole: ROLE.SUPER_ADMIN,
            // Model pricing lives in System Settings.
            badge: badges.modelPricing,
          },
        ],
      },
    ],
  }
}
