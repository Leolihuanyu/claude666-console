/*
Claude服务站 changes to new-api, distributed under the same
GNU Affero General Public License v3.0 (see LICENSE and NOTICE).
*/

export type GroupVisibilityValues = {
  UserUsableGroups: string
  EnterpriseGroups: string
}

export type GroupVisibilityWrite = {
  key: keyof GroupVisibilityValues
  value: string
}

function parseGroupMap(value: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(value || '{}')
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
  } catch {
    // An invalid value is written as is and the server reports it.
  }
  return {}
}

/**
 * Options are saved one key at a time and the server rejects every write that
 * leaves a group in both UserUsableGroups and EnterpriseGroups
 * (`setting.ValidateGroupVisibilityOption`). Moving a group from one to the
 * other therefore needs the right order, and swapping two groups at once needs
 * an intermediate UserUsableGroups without the groups that are still
 * enterprise on the server.
 */
export function groupVisibilityWrites(
  saved: GroupVisibilityValues,
  next: GroupVisibilityValues
): GroupVisibilityWrite[] {
  const usableChanged = next.UserUsableGroups !== saved.UserUsableGroups
  const enterpriseChanged = next.EnterpriseGroups !== saved.EnterpriseGroups
  if (!usableChanged && !enterpriseChanged) return []
  if (!enterpriseChanged) {
    return [{ key: 'UserUsableGroups', value: next.UserUsableGroups }]
  }
  if (!usableChanged) {
    return [{ key: 'EnterpriseGroups', value: next.EnterpriseGroups }]
  }

  const savedEnterprise = parseGroupMap(saved.EnterpriseGroups)
  const usable = parseGroupMap(next.UserUsableGroups)
  const interim = Object.fromEntries(
    Object.entries(usable).filter(
      ([group]) => !Object.hasOwn(savedEnterprise, group)
    )
  )
  if (Object.keys(interim).length === Object.keys(usable).length) {
    return [
      { key: 'UserUsableGroups', value: next.UserUsableGroups },
      { key: 'EnterpriseGroups', value: next.EnterpriseGroups },
    ]
  }
  return [
    { key: 'UserUsableGroups', value: JSON.stringify(interim) },
    { key: 'EnterpriseGroups', value: next.EnterpriseGroups },
    { key: 'UserUsableGroups', value: next.UserUsableGroups },
  ]
}
