/*
Claude服务站 changes to new-api, distributed under the same
GNU Affero General Public License v3.0 (see LICENSE and NOTICE).
*/
import { describe, expect, it } from 'vitest'

import { groupVisibilityWrites } from '../group-visibility-writes'

const saved = {
  UserUsableGroups: '{"default":"Default","vip":"VIP"}',
  EnterpriseGroups: '{"acme":"Acme"}',
}

describe('groupVisibilityWrites', () => {
  it('writes nothing when neither option changed', () => {
    expect(groupVisibilityWrites(saved, saved)).toEqual([])
  })

  it('removes a group from UserUsableGroups before making it enterprise', () => {
    const next = {
      UserUsableGroups: '{"default":"Default"}',
      EnterpriseGroups: '{"acme":"Acme","vip":"VIP 专属"}',
    }
    expect(groupVisibilityWrites(saved, next)).toEqual([
      { key: 'UserUsableGroups', value: next.UserUsableGroups },
      { key: 'EnterpriseGroups', value: next.EnterpriseGroups },
    ])
  })

  it('removes a group from EnterpriseGroups before making it selectable', () => {
    const next = {
      UserUsableGroups: '{"default":"Default","vip":"VIP","acme":"Acme"}',
      EnterpriseGroups: '{}',
    }
    expect(groupVisibilityWrites(saved, next)).toEqual([
      { key: 'UserUsableGroups', value: '{"default":"Default","vip":"VIP"}' },
      { key: 'EnterpriseGroups', value: '{}' },
      { key: 'UserUsableGroups', value: next.UserUsableGroups },
    ])
  })

  it('swaps two groups through an intermediate UserUsableGroups', () => {
    const next = {
      UserUsableGroups: '{"default":"Default","acme":"Acme"}',
      EnterpriseGroups: '{"vip":"VIP 专属"}',
    }
    const writes = groupVisibilityWrites(saved, next)
    expect(writes.map((write) => write.key)).toEqual([
      'UserUsableGroups',
      'EnterpriseGroups',
      'UserUsableGroups',
    ])
    expect(JSON.parse(writes[0].value)).toEqual({ default: 'Default' })
  })

  it('writes a single changed option directly', () => {
    const next = { ...saved, EnterpriseGroups: '{"acme":"Acme Inc"}' }
    expect(groupVisibilityWrites(saved, next)).toEqual([
      { key: 'EnterpriseGroups', value: next.EnterpriseGroups },
    ])
  })
})
