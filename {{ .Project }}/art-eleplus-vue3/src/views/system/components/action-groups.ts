import { authClient } from '@/api/auth-service'
import { catalogGroupNames, catalogGroupOrder, refreshI18nCatalog } from '@/locales/catalog'

export {
  ActionGroupCatalogError,
  applyGroupOrder,
  changePermissionGroup,
  groupNames,
  groupWords,
  removePermissionGroup,
  recordGroupRename
} from './action-group-model'
export type { GroupCatalog } from './action-group-model'

async function writeGroups(path: string, data: Record<string, unknown>) {
  try {
    await authClient.patch(path, data)
  } catch (cause: any) {
    if (cause.response?.data?.error_code === 'ACTION_GROUP_CONFLICT') await refreshI18nCatalog()
    throw cause
  }
  await refreshI18nCatalog()
}

export function savePermissionGroup(
  word: string,
  names: Record<string, string>,
  original?: string,
  expectedNames?: Record<string, string>
) {
  return writeGroups(
    '/action/group',
    original
      ? {
          operation: 'update',
          word,
          names,
          original_word: original,
          expected_names: expectedNames ?? catalogGroupNames(original)
        }
      : { operation: 'create', word, names }
  )
}
export const createPermissionGroup = (word: string, names: Record<string, string>) =>
  savePermissionGroup(word, names)
export const deletePermissionGroup = (word: string) =>
  writeGroups('/action/group', {
    operation: 'delete',
    word,
    expected_names: catalogGroupNames(word)
  })
export const savePermissionGroupOrder = (order: string[]) =>
  writeGroups('/action/group/order', { order, expected_order: [...catalogGroupOrder()] })
