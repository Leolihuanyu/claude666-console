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
import { useQuery } from '@tanstack/react-query'
import { History, MessageSquarePlus, RotateCcw, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from '@/components/ai-elements/conversation'
import {
  PromptInput,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
  type PromptInputMessage,
} from '@/components/ai-elements/prompt-input'
import { Response } from '@/components/ai-elements/response'
import { Shimmer } from '@/components/ai-elements/shimmer'
import { CopyButton } from '@/components/copy-button'
import { Main } from '@/components/layout'
import { LeoMark } from '@/components/leo-mark'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { getUserModels } from '@/features/playground/api'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

import { FilterSelect } from '../components/filter-select'
import { useConsoleFormat } from '../lib/use-console-format'
import { type ChatThread, groupThreads, threadQuota } from './threads'
import { useChat } from './use-chat'

const MODEL_STORAGE_KEY = 'leoapi:chat-model'
const GROUP_LABEL = {
  today: 'Today',
  yesterday: 'Yesterday',
  week: 'Previous 7 days',
  older: 'Earlier',
} as const

function preferredModel(models: string[]): string {
  let saved = ''
  try {
    saved = localStorage.getItem(MODEL_STORAGE_KEY) ?? ''
  } catch {
    saved = ''
  }
  if (saved && models.includes(saved)) return saved
  return models.find((m) => m.startsWith('claude-sonnet')) ?? models[0] ?? ''
}

function HistoryList(props: {
  threads: ChatThread[]
  activeId: string | null
  onSelect: (id: string) => void
  onNew: () => void
  onRemove: (id: string) => void
}) {
  const { t } = useTranslation()
  const groups = groupThreads(props.threads, new Date())
  return (
    <div className='flex h-full flex-col gap-1 px-2.5 py-4'>
      <Button
        variant='outline'
        className='bg-card mb-3 justify-start'
        onClick={props.onNew}
      >
        <MessageSquarePlus data-icon='inline-start' />
        {t('New conversation')}
      </Button>
      <div className='min-h-0 flex-1 overflow-y-auto'>
        {groups.length === 0 ? (
          <p className='text-muted-foreground px-2 py-3 text-xs'>
            {t('Your conversations will be listed here.')}
          </p>
        ) : null}
        {groups.map((group) => (
          <div key={group.key}>
            <div className='text-muted-foreground px-2 pt-2.5 pb-1 text-[11px] tracking-wider'>
              {t(GROUP_LABEL[group.key])}
            </div>
            {group.threads.map((thread) => (
              <div
                key={thread.id}
                className={cn(
                  'group/item flex items-center rounded-md',
                  thread.id === props.activeId
                    ? 'bg-muted text-foreground'
                    : 'text-foreground/80 hover:bg-muted/60'
                )}
              >
                <button
                  type='button'
                  className='min-w-0 flex-1 truncate px-2 py-1.5 text-start text-sm outline-none focus-visible:underline'
                  onClick={() => props.onSelect(thread.id)}
                >
                  {thread.title || t('Untitled')}
                </button>
                <button
                  type='button'
                  aria-label={t('Delete conversation')}
                  className='text-muted-foreground hover:text-destructive me-1 hidden rounded p-1 group-hover/item:block focus-visible:block'
                  onClick={() => props.onRemove(thread.id)}
                >
                  <Trash2 className='size-3.5' />
                </button>
              </div>
            ))}
          </div>
        ))}
      </div>
      <p className='text-muted-foreground/80 px-2 pt-2 text-[11px] leading-relaxed'>
        {t('History is saved in this browser only.')}
      </p>
    </div>
  )
}

/**
 * Claude服务站 conversation page (replaces the playground for customers):
 * history by date on the left, the model picker on top, the messages and a
 * rounded composer; each reply shows its tokens and charge, the top bar the
 * conversation's total. Billed like an API call on the user's own balance.
 */
export function ConsoleChatPage() {
  const { t } = useTranslation()
  const format = useConsoleFormat()
  const group = useAuthStore((s) => s.auth.user?.group ?? '')
  const chat = useChat(group)
  const [text, setText] = useState('')
  const [model, setModel] = useState('')
  const [historyOpen, setHistoryOpen] = useState(false)

  const modelsQuery = useQuery({
    queryKey: ['console', 'chat-models', group],
    queryFn: async () => (await getUserModels(group)).map((m) => m.value),
    staleTime: 5 * 60_000,
  })
  const models = useMemo(() => modelsQuery.data ?? [], [modelsQuery.data])
  useEffect(() => {
    if (models.length > 0 && !models.includes(model)) {
      setModel(preferredModel(models))
    }
  }, [models, model])
  useEffect(() => {
    if (chat.active?.model && models.includes(chat.active.model)) {
      setModel(chat.active.model)
    }
    // Switching conversations brings back the model it used.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chat.activeId])

  const pickModel = (value: string) => {
    setModel(value)
    try {
      localStorage.setItem(MODEL_STORAGE_KEY, value)
    } catch {
      // Not remembered in private mode.
    }
  }
  const submit = (message: PromptInputMessage) => {
    if (chat.streaming) {
      chat.stop()
      return
    }
    const value = (message.text ?? text).trim()
    if (!value || !model) return
    chat.send(value, model)
    setText('')
  }

  const turns = chat.active?.turns ?? []
  const spent = threadQuota(chat.active)
  const lastAssistant = [...turns]
    .reverse()
    .find((turn) => turn.role === 'assistant')

  const history = (
    <HistoryList
      threads={chat.threads}
      activeId={chat.activeId}
      onSelect={(id) => {
        chat.select(id)
        setHistoryOpen(false)
      }}
      onNew={() => {
        chat.startNew()
        setHistoryOpen(false)
      }}
      onRemove={chat.remove}
    />
  )

  return (
    <Main className='p-0'>
      <div className='flex h-full min-h-0'>
        <aside className='bg-background hidden w-[260px] shrink-0 border-e md:block'>
          {history}
        </aside>
        <Sheet open={historyOpen} onOpenChange={setHistoryOpen}>
          <SheetContent side='left' className='w-[280px] p-0'>
            <SheetHeader className='sr-only'>
              <SheetTitle>{t('Conversations')}</SheetTitle>
            </SheetHeader>
            {history}
          </SheetContent>
        </Sheet>

        <section className='bg-card flex min-w-0 flex-1 flex-col'>
          <div className='flex items-center justify-between gap-2 border-b px-4 py-2.5 sm:px-6'>
            <div className='flex min-w-0 items-center gap-1'>
              <Button
                variant='ghost'
                size='icon'
                className='md:hidden'
                aria-label={t('Conversations')}
                onClick={() => setHistoryOpen(true)}
              >
                <History />
              </Button>
              <FilterSelect
                label={t('Model')}
                value={model}
                onChange={pickModel}
                options={models.map((m) => ({ value: m, label: m }))}
                className='border-transparent bg-transparent font-medium shadow-none'
              />
            </div>
            <span className='text-muted-foreground shrink-0 text-xs sm:text-[12.5px]'>
              {t('This conversation')}{' '}
              <span className='num text-foreground/80'>
                {format.precise(spent)}
              </span>{' '}
              {format.unit}
            </span>
          </div>

          <Conversation className='min-h-0 flex-1'>
            <ConversationContent className='mx-auto w-full max-w-[808px] px-4 pt-7 pb-2 sm:px-6'>
              {turns.length === 0 ? (
                <div className='flex flex-col items-center gap-3 pt-[12vh] text-center'>
                  <LeoMark className='size-10' />
                  <h1 className='text-xl font-medium'>
                    {t('What can I help you with?')}
                  </h1>
                  <p className='text-muted-foreground max-w-md text-sm'>
                    {t(
                      'Pick a model above and start typing. Each reply is billed by its tokens, from the same balance as your API calls.'
                    )}
                  </p>
                </div>
              ) : null}
              {turns.map((turn) =>
                turn.role === 'user' ? (
                  <div key={turn.id} className='mb-6 flex justify-end'>
                    <div className='bg-muted max-w-[75%] rounded-[18px] px-4 py-2.5 whitespace-pre-wrap'>
                      {turn.content}
                    </div>
                  </div>
                ) : (
                  <div key={turn.id} className='mb-7 flex gap-3.5'>
                    <span className='flex size-7 shrink-0 items-center justify-center rounded-full border'>
                      <LeoMark className='size-4' />
                    </span>
                    <div className='min-w-0 flex-1 leading-[1.8]'>
                      {turn.content ? (
                        <Response final={turn.status !== 'streaming'}>
                          {turn.content}
                        </Response>
                      ) : null}
                      {!turn.content && turn.status === 'streaming' ? (
                        <Shimmer>{t('Thinking…')}</Shimmer>
                      ) : null}
                      {turn.status === 'error' ? (
                        <p className='text-down mt-1 text-sm'>
                          {turn.error ||
                            t('The request failed. You were not charged.')}
                        </p>
                      ) : null}
                      {turn.status !== 'streaming' ? (
                        <div className='text-muted-foreground mt-1.5 flex flex-wrap items-center gap-1 text-xs'>
                          {turn.content ? (
                            <CopyButton
                              value={turn.content}
                              variant='ghost'
                              size='sm'
                              className='h-7 px-2 text-xs'
                              iconClassName='size-3.5'
                              tooltip={t('Copy')}
                              aria-label={t('Copy reply')}
                            >
                              {t('Copy')}
                            </CopyButton>
                          ) : null}
                          {turn.id === lastAssistant?.id ? (
                            <Button
                              variant='ghost'
                              size='sm'
                              className='h-7 px-2 text-xs'
                              onClick={() => chat.regenerate(model)}
                            >
                              <RotateCcw className='size-3.5' />
                              {t('Regenerate')}
                            </Button>
                          ) : null}
                          <span className='num ms-1'>
                            {turn.usage
                              ? `${format.integer(turn.usage.input + turn.usage.output)} tokens · ${format.precise(turn.usage.quota)} ${format.unit}`
                              : null}
                            {!turn.usage && turn.status === 'done'
                              ? t('Counting usage…')
                              : null}
                          </span>
                        </div>
                      ) : null}
                    </div>
                  </div>
                )
              )}
            </ConversationContent>
            <ConversationScrollButton />
          </Conversation>

          <div className='px-4 pt-2 pb-4 sm:px-6 sm:pb-5'>
            <PromptInput
              className='mx-auto max-w-[760px]'
              groupClassName='rounded-[22px] border bg-card shadow-[0_2px_14px_rgba(0,0,0,0.04)] focus-within:border-foreground/25'
              onSubmit={submit}
            >
              <PromptInputTextarea
                value={text}
                onChange={(event) => setText(event.target.value)}
                placeholder={t('Message {{model}}…', {
                  model: model || t('the model'),
                })}
                className='min-h-[52px] px-5 pt-3.5 leading-7'
                disabled={!model}
              />
              <PromptInputFooter className='px-3 pb-2.5'>
                <span className='text-muted-foreground ps-2 text-xs'>
                  {t('Enter to send · Shift+Enter for a new line')}
                </span>
                <PromptInputSubmit
                  status={chat.streaming ? 'streaming' : undefined}
                  disabled={!chat.streaming && (!text.trim() || !model)}
                  className='size-[34px] rounded-full'
                />
              </PromptInputFooter>
            </PromptInput>
            <p className='text-muted-foreground mx-auto mt-2 max-w-[760px] text-center text-[11.5px]'>
              {t(
                'Billed by actual tokens from the same balance as your API calls · AI can make mistakes, check important information'
              )}
            </p>
          </div>
        </section>
      </div>
    </Main>
  )
}
