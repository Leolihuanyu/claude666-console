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
/**
 * Conversation history of the console chat. Upstream's playground keeps a
 * single conversation in localStorage and the server stores none, so the
 * history lives in this browser only (the page says so).
 */

export interface ChatUsage {
  input: number
  output: number
  /** Charged quota; 0 for a failed request. */
  quota: number
}

export interface ChatTurn {
  id: string
  role: 'user' | 'assistant'
  content: string
  status?: 'streaming' | 'done' | 'error'
  error?: string
  /** Filled from the usage log once the reply is billed. */
  usage?: ChatUsage
  requestId?: string
  createdAt: number
}

export interface ChatThread {
  id: string
  title: string
  model: string
  createdAt: number
  updatedAt: number
  turns: ChatTurn[]
}

export const THREADS_STORAGE_KEY = 'leoapi:chat-threads:v1'
/** Older conversations are dropped beyond this many. */
export const MAX_THREADS = 50
const TITLE_LENGTH = 30

/** A conversation's title: the first line of its first message, shortened. */
export function threadTitle(text: string): string {
  const line = text.trim().split('\n')[0]?.trim() ?? ''
  return line.length > TITLE_LENGTH ? `${line.slice(0, TITLE_LENGTH)}…` : line
}

function isTurn(value: unknown): value is ChatTurn {
  const turn = value as ChatTurn
  return (
    !!turn &&
    typeof turn.id === 'string' &&
    (turn.role === 'user' || turn.role === 'assistant') &&
    typeof turn.content === 'string'
  )
}

/** Reads the saved conversations, ignoring anything malformed. */
export function parseThreads(raw: string | null): ChatThread[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter(
        (t): t is ChatThread =>
          !!t &&
          typeof t.id === 'string' &&
          typeof t.updatedAt === 'number' &&
          Array.isArray(t.turns)
      )
      .map((t) => ({
        ...t,
        title: typeof t.title === 'string' ? t.title : '',
        model: typeof t.model === 'string' ? t.model : '',
        // A reply still streaming when the page closed will never finish.
        turns: t.turns
          .filter(isTurn)
          .map((turn) =>
            turn.status === 'streaming'
              ? { ...turn, status: 'done' as const }
              : turn
          ),
      }))
  } catch {
    return []
  }
}

/** Newest first, at most MAX_THREADS, empty conversations left out. */
export function serializeThreads(threads: ChatThread[]): string {
  const kept = [...threads]
    .filter((t) => t.turns.length > 0)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MAX_THREADS)
  return JSON.stringify(kept)
}

export function loadThreads(): ChatThread[] {
  try {
    return parseThreads(localStorage.getItem(THREADS_STORAGE_KEY))
  } catch {
    return []
  }
}

export function saveThreads(threads: ChatThread[]): void {
  try {
    localStorage.setItem(THREADS_STORAGE_KEY, serializeThreads(threads))
  } catch {
    // Private mode or a full quota: history just is not kept.
  }
}

export type ThreadGroupKey = 'today' | 'yesterday' | 'week' | 'older'

/**
 * Conversations grouped by last activity relative to `now` (local days):
 * today, yesterday, the 7 days before, older. Newest first in each group.
 */
export function groupThreads(
  threads: ChatThread[],
  now: Date
): { key: ThreadGroupKey; threads: ChatThread[] }[] {
  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime()
  const day = 24 * 60 * 60 * 1000
  const groups: Record<ThreadGroupKey, ChatThread[]> = {
    today: [],
    yesterday: [],
    week: [],
    older: [],
  }
  for (const thread of [...threads].sort((a, b) => b.updatedAt - a.updatedAt)) {
    if (thread.updatedAt >= startOfToday) {
      groups.today.push(thread)
    } else if (thread.updatedAt >= startOfToday - day) {
      groups.yesterday.push(thread)
    } else if (thread.updatedAt >= startOfToday - 7 * day) {
      groups.week.push(thread)
    } else {
      groups.older.push(thread)
    }
  }
  return (['today', 'yesterday', 'week', 'older'] as const)
    .map((key) => ({ key, threads: groups[key] }))
    .filter((group) => group.threads.length > 0)
}

/** Quota charged for every reply of a conversation so far. */
export function threadQuota(thread: ChatThread | undefined): number {
  if (!thread) return 0
  return thread.turns.reduce((sum, turn) => sum + (turn.usage?.quota ?? 0), 0)
}
