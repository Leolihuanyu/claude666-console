/*
Claude服务站 changes to new-api, distributed under the same
GNU Affero General Public License v3.0 (see LICENSE and NOTICE).
*/
import { describe, expect, it } from 'vitest'

import {
  apiBaseUrl,
  claudeCodeSetup,
  enterpriseGroupsFirst,
  parseCardFaceValuesInput,
} from '../claude666'

describe('apiBaseUrl', () => {
  it('maps the console host to the api host and keeps the port', () => {
    expect(apiBaseUrl('https://console.claude666.top:8443')).toBe(
      'https://api.claude666.top:8443'
    )
    expect(apiBaseUrl('https://console.claude666.top/')).toBe(
      'https://api.claude666.top'
    )
  })

  it('leaves other hosts unchanged', () => {
    expect(apiBaseUrl('http://localhost:3001')).toBe('http://localhost:3001')
    expect(apiBaseUrl('https://api.claude666.top:8443')).toBe(
      'https://api.claude666.top:8443'
    )
  })

  it('returns unparsable input as is', () => {
    expect(apiBaseUrl('not a url')).toBe('not a url')
  })
})

describe('claudeCodeSetup', () => {
  it('strips the /v1 path from the endpoint', () => {
    expect(
      claudeCodeSetup(
        'https://api.claude666.top:8443/v1/chat/completions',
        'sk-x'
      )
    ).toBe(
      [
        'export ANTHROPIC_BASE_URL=https://api.claude666.top:8443',
        'export ANTHROPIC_AUTH_TOKEN=sk-x',
        'claude',
      ].join('\n')
    )
  })
})

describe('enterpriseGroupsFirst', () => {
  it('moves enterprise groups to the front and keeps the rest in order', () => {
    expect(
      enterpriseGroupsFirst(
        ['default', 'gpt', 'acme', 'gemini'],
        (g) => g === 'acme'
      )
    ).toEqual(['acme', 'default', 'gpt', 'gemini'])
  })

  it('returns the same list when there is no enterprise group', () => {
    const groups = ['default', 'gpt']
    expect(enterpriseGroupsFirst(groups, () => false)).toBe(groups)
  })
})

describe('parseCardFaceValuesInput', () => {
  it('sorts and de-duplicates comma-separated values', () => {
    expect(parseCardFaceValuesInput('200, 50,100，50')).toEqual([50, 100, 200])
  })

  it('reads blank input as no card values', () => {
    expect(parseCardFaceValuesInput('')).toEqual([])
    expect(parseCardFaceValuesInput('  ')).toEqual([])
  })

  it.each(['0', '50,-1', '50.5', 'abc', '1,2,3,4,5,6,7,8,9,10,11,12,13'])(
    'rejects %s',
    (input) => {
      expect(parseCardFaceValuesInput(input)).toBeNull()
    }
  )

  it('accepts twelve values', () => {
    expect(parseCardFaceValuesInput('1,2,3,4,5,6,7,8,9,10,11,12')).toHaveLength(
      12
    )
  })
})
