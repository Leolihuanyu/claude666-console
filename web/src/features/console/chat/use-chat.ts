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
import { useCallback, useEffect, useRef, useState } from 'react'
import { SSE } from 'sse.js'

import { API_ENDPOINTS } from '@/features/playground/constants'
import { createStreamRequestController } from '@/features/playground/hooks/use-stream-request'
import type { ChatCompletionRequest } from '@/features/playground/types'
import { usageLogSchema } from '@/features/usage-logs/data/schema'
import { api, getFreshAuthHeaders } from '@/lib/api'

import { LOG_TYPE_ERROR } from '../lib/usage-csv'
import {
  type ChatThread,
  type ChatTurn,
  type ChatUsage,
  loadThreads,
  saveThreads,
  threadTitle,
} from './threads'

const REQUEST_ID_HEADER = 'X-Oneapi-Request-Id'
/** The usage log is written right after the reply; poll briefly for it. */
const USAGE_POLL_ATTEMPTS = 6
const USAGE_POLL_DELAY_MS = 700

function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

async function fetchUsage(requestId: string): Promise<ChatUsage | null> {
  for (let attempt = 0; attempt < USAGE_POLL_ATTEMPTS; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, USAGE_POLL_DELAY_MS))
    try {
      const res = await api.get('/api/log/self', {
        params: {
          request_id: requestId,
          types: `2,${LOG_TYPE_ERROR}`,
          p: 1,
          page_size: 1,
        },
        skipErrorHandler: true,
      } as Record<string, unknown>)
      const item = res.data?.data?.items?.[0]
      if (!item) continue
      const log = usageLogSchema.parse(item)
      if (log.type === LOG_TYPE_ERROR) return { input: 0, output: 0, quota: 0 }
      return {
        input: log.prompt_tokens,
        output: log.completion_tokens,
        quota: log.quota,
      }
    } catch {
      // Try again; the reply itself is already shown.
    }
  }
  return null
}

type OpenEvent = Event & { headers?: Record<string, string[]> }

/**
 * Chat state of the console conversation page: the saved conversations, the
 * active one, and sending through the playground endpoint (/pg), which bills
 * the user's own balance and group like any API call. Each reply's tokens and
 * charge are read back from its usage log by request id.
 */
export function useChat(group: string) {
  const [threads, setThreads] = useState<ChatThread[]>(() => loadThreads())
  const [activeId, setActiveId] = useState<string | null>(
    () => threads[0]?.id ?? null
  )
  const [streaming, setStreaming] = useState(false)
  // sse.js drops its XHR when the stream ends, so the request id is taken
  // from the response headers on `open`.
  const requestIdRef = useRef('')
  const controllerRef = useRef<ReturnType<
    typeof createStreamRequestController
  > | null>(null)
  if (!controllerRef.current) {
    controllerRef.current = createStreamRequestController({
      getHeaders: getFreshAuthHeaders,
      createSource: (payload, headers) => {
        const source = new SSE(API_ENDPOINTS.CHAT_COMPLETIONS, {
          headers,
          method: 'POST',
          payload: JSON.stringify(payload),
        })
        requestIdRef.current = ''
        source.addEventListener('open', (event: OpenEvent) => {
          requestIdRef.current =
            event.headers?.[REQUEST_ID_HEADER.toLowerCase()]?.[0] ?? ''
        })
        return source
      },
      setStreaming,
    })
  }

  useEffect(() => saveThreads(threads), [threads])
  useEffect(() => () => controllerRef.current?.dispose(), [])

  const updateTurn = useCallback(
    (
      threadId: string,
      turnId: string,
      update: (turn: ChatTurn) => ChatTurn
    ) => {
      setThreads((prev) =>
        prev.map((thread) =>
          thread.id !== threadId
            ? thread
            : {
                ...thread,
                updatedAt: Date.now(),
                turns: thread.turns.map((turn) =>
                  turn.id === turnId ? update(turn) : turn
                ),
              }
        )
      )
    },
    []
  )

  const run = useCallback(
    (existing: ChatThread | undefined, content: string, model: string) => {
      const now = Date.now()
      const userTurn: ChatTurn = {
        id: newId(),
        role: 'user',
        content,
        createdAt: now,
      }
      const reply: ChatTurn = {
        id: newId(),
        role: 'assistant',
        content: '',
        status: 'streaming',
        createdAt: now,
      }
      const thread: ChatThread = existing
        ? {
            ...existing,
            model,
            updatedAt: now,
            turns: [...existing.turns, userTurn, reply],
          }
        : {
            id: newId(),
            title: threadTitle(content),
            model,
            createdAt: now,
            updatedAt: now,
            turns: [userTurn, reply],
          }
      setThreads((prev) => [thread, ...prev.filter((t) => t.id !== thread.id)])
      setActiveId(thread.id)

      const payload: ChatCompletionRequest = {
        model,
        group: group || undefined,
        stream: true,
        messages: thread.turns
          .filter((turn) => turn.id !== reply.id && turn.status !== 'error')
          .map((turn) => ({ role: turn.role, content: turn.content })),
      }
      void controllerRef.current?.send(payload, {
        onUpdate: (type, chunk) => {
          if (type !== 'content') return
          updateTurn(thread.id, reply.id, (turn) => ({
            ...turn,
            content: turn.content + chunk,
          }))
        },
        onComplete: () => {
          const requestId = requestIdRef.current
          updateTurn(thread.id, reply.id, (turn) => ({
            ...turn,
            status: 'done',
            requestId: requestId || undefined,
          }))
          if (!requestId) return
          void fetchUsage(requestId).then((usage) => {
            if (usage) {
              updateTurn(thread.id, reply.id, (turn) => ({ ...turn, usage }))
            }
          })
        },
        onError: (error) => {
          updateTurn(thread.id, reply.id, (turn) => ({
            ...turn,
            status: 'error',
            error,
          }))
        },
      })
    },
    [group, updateTurn]
  )

  const send = useCallback(
    (text: string, model: string) => {
      const content = text.trim()
      if (!content || !model || streaming) return
      run(
        threads.find((t) => t.id === activeId),
        content,
        model
      )
    },
    [activeId, run, streaming, threads]
  )

  /** Asks again for the last reply of the active conversation. */
  const regenerate = useCallback(
    (model: string) => {
      const thread = threads.find((t) => t.id === activeId)
      if (!thread || streaming || !model) return
      const lastUser = thread.turns.map((turn) => turn.role).lastIndexOf('user')
      if (lastUser < 0) return
      run(
        { ...thread, turns: thread.turns.slice(0, lastUser) },
        thread.turns[lastUser].content,
        model
      )
    },
    [activeId, run, streaming, threads]
  )

  const stop = useCallback(() => {
    controllerRef.current?.stop()
    setThreads((prev) =>
      prev.map((thread) => ({
        ...thread,
        turns: thread.turns.map((turn) =>
          turn.status === 'streaming'
            ? { ...turn, status: 'done' as const }
            : turn
        ),
      }))
    )
  }, [])

  const remove = useCallback(
    (threadId: string) => {
      setThreads((prev) => prev.filter((t) => t.id !== threadId))
      if (activeId === threadId) setActiveId(null)
    },
    [activeId]
  )

  return {
    threads,
    active: threads.find((t) => t.id === activeId),
    activeId,
    select: setActiveId,
    startNew: () => setActiveId(null),
    send,
    regenerate,
    stop,
    remove,
    streaming,
  }
}
