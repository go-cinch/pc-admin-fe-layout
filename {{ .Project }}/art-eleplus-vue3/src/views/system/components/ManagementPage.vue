<script setup lang="ts">
  import ResultToolbar from './ResultToolbar.vue'
  import ActiveFilters from './ActiveFilters.vue'
  import ManagementOverview from './ManagementOverview.vue'
  import ManagementSwitch from './ManagementSwitch.vue'
  import ManagementDrawer from './ManagementDrawer.vue'
  import ResourceCards from './ResourceCards.vue'
  import RecordDetail from './RecordDetail.vue'
  import AssociationEditor from './AssociationEditor.vue'
  import GroupMembers from './GroupMembers.vue'
  import ActionGroupNav from './action-group-nav.vue'
  import ActionGroupDialog from './action-group-dialog.vue'
  import { applyGroupOrder, deletePermissionGroup } from './action-groups'
  import { managementListFields } from './management-projection'
  import {
    hasManagementControl,
    canManageResourceRecord,
    canRemoveManagementRecord
  } from './management-access'
  import { catalogGroupWords, catalogGroupOrder } from '@/locales/catalog'
  import { $te } from '@/locales'
  import { getAdminSummary } from '@/utils/admin/service'
  import ActionEditor from './action-editor.vue'
  import PermissionAssignment from './permission-assignment.vue'
  import PermissionResultCell from './permission-result-cell.vue'
  import { usePermissions } from '@/composables/use-permissions'
  import { authorizedEditorPayload } from './assignment-policy'
  import { catalogLabel } from '@/locales'
  import RuleListEditor from './RuleListEditor.vue'
  import { getAdminRecord, associationOptions } from '@/utils/admin/service'
  import {
    adminDate,
    changedFields,
    recordName,
    type AdminQuery,
    type AdminRecord
  } from '@/utils/admin/model'
  import { useDefaultPageSize, useAdminTimezone } from '@/utils/admin/preferences'
  import type { FormInstance, TableInstance } from 'element-plus'
  import { ElMessageBox, localeContextKey, useLocale } from 'element-plus'
  import { parseDateTime } from '@/utils/msg-date-time'
  import MultiValueFilter from './MultiValueFilter.vue'
  import { desktopOptions } from '@/store/art-preferences'
  import { sanitizeActionConfig } from '@/api/permission-catalog'
  import { scrollPaginationToTop } from '@/utils/ui/scroll-to-top'
  import { resetManagedPassword, resetManagedTotp, setManagedLock } from '@/api/system-service'
  import { publicOptions } from '@/api/onboarding'
  import { sensitivePrompt } from '@/api/sensitive-operation'
  import { useUserStore } from '@/store/modules/user'
  import type { ResourceKind, SystemRecord, UserRecord } from '@/api/system-service'

  import {
    deleteResources,
    listResource,
    createResource,
    updateResource
  } from '@/api/system-service'
  import { $t } from '@/locales'
  import { isValidUsername, isValidUserPassword } from '@/utils/auth-validation'

  type FieldType =
    | 'input'
    | 'textarea'
    | 'password'
    | 'json'
    | 'switch'
    | 'category'
    | 'role'
    | 'actions'
    | 'users'
  interface Field {
    key: string
    label: string
    type: FieldType
    required?: boolean
    createOnly?: boolean
  }
  interface Column {
    key: string
    label: string
    width?: number
    minWidth?: number
    format?:
      | 'date'
      | 'status'
      | 'category'
      | 'json'
      | 'tags'
      | 'actions'
      | 'role'
      | 'users'
      | 'rules'
      | 'boolean'
  }
  interface Filter {
    key: string
    label: string
    type?: 'status' | 'category' | 'enabled'
    suggestion?: { resource: ResourceKind; fieldKey: string }
  }
  interface FilterSuggestion {
    groupStart?: boolean
    value: string
    source: 'backend' | 'history'
  }
  interface SuggestionSegment {
    matched: boolean
    text: string
  }
  interface Config {
    fields: Field[]
    columns: Column[]
    filters: Filter[]
  }

  const lockTarget = ref<Pick<UserRecord, 'id' | 'username'>>()
  const lockMode = ref<'until' | 'permanent'>('until'),
    lockDate = ref(''),
    lockError = ref(''),
    lockBusy = ref(false)
  const reviewTarget = ref<Pick<UserRecord, 'id' | 'username'>>()
  const reviewDecision = ref<'approve' | 'reject'>('approve'),
    reason = ref(''),
    reviewError = ref(''),
    reviewBusy = ref(false)
  const editorMaximized = ref(false)
  const resetTarget = ref<Pick<UserRecord, 'id' | 'username'>>()
  const newPassword = ref(''),
    confirmation = ref(''),
    resetAttempted = ref(false),
    resetBusy = ref(false)
  const resetPasswordError = computed(() =>
    resetAttempted.value && !isValidUserPassword(newPassword.value)
      ? $t('auth.passwordRequired')
      : ''
  )
  const resetConfirmationError = computed(() => {
    if (!resetAttempted.value) return ''
    if (!isValidUserPassword(confirmation.value)) {
      return $t('pc.system.validation.passwordConfirmation')
    }
    return confirmation.value.trim() === newPassword.value.trim() ? '' : $t('auth.passwordMismatch')
  })
  const store = useUserStore()
  function closePasswordReset() {
    resetTarget.value = undefined
    newPassword.value = ''
    confirmation.value = ''
    resetAttempted.value = false
  }
  function openPasswordReset(user: Pick<UserRecord, 'id' | 'username' | 'manageable'>) {
    if (resetBusy.value || !canControl('reset-password') || !manageable(user)) return
    closePasswordReset()
    resetTarget.value = user
  }
  async function afterCredentialReset(id: number) {
    if (id === store.info.userId) await store.logOut()
    else {
      summaryRevision.value++
      await load()
    }
  }
  async function submitReset() {
    const row = resetTarget.value
    if (!row || !canControl('reset-password') || resetBusy.value) return
    resetAttempted.value = true
    if (resetPasswordError.value || resetConfirmationError.value) return
    resetBusy.value = true
    try {
      await resetManagedPassword(row.id, newPassword.value)
      closePasswordReset()
      ElMessage.success($t('pc.system.messages.passwordReset'))
      await afterCredentialReset(row.id)
    } finally {
      resetBusy.value = false
    }
  }
  async function resetFactor(user: Pick<UserRecord, 'id' | 'username' | 'manageable'>) {
    if (!publicOptions.value?.totp_enabled || !canControl('reset-totp') || !manageable(user))
      return
    try {
      await ElMessageBox.confirm(
        $t('gate.resetFactorWarning', { name: user.username }),
        $t('gate.resetFactor')
      )
    } catch {
      return
    }
    if (!canControl('reset-totp') || !manageable(user)) return
    await resetManagedTotp(user.id)
    await afterCredentialReset(user.id)
  }
  const props = defineProps<{ resource: ResourceKind }>()
  const permissions = usePermissions()
  const editorProblem = ref('')
  const fieldErrors = reactive<Record<string, string>>({})
  function clearFieldErrors() {
    for (const key of Object.keys(fieldErrors)) delete fieldErrors[key]
  }
  const canAssign = computed(
    () =>
      ['user', 'role', 'user-group'].includes(props.resource) &&
      canControl(dialog.record ? 'edit' : 'create')
  )
  const editorFields = computed(() =>
    config.value.fields.filter(
      (field) =>
        (!dialog.record || props.resource !== 'user' || field.key !== 'password') &&
        (canAssign.value || !['actions', 'role', 'users'].includes(field.type)) &&
        (!dialog.record ||
          props.resource !== 'user' ||
          canAssign.value ||
          !['username', 'password'].includes(field.key))
    )
  )
  const editorGroups = ref<string[]>([])
  const groupDialogOpen = ref(false)
  const editingGroup = ref<string>()
  const entity = computed(() =>
    $t(`pc.system.${props.resource === 'user-group' ? 'userGroup' : props.resource}.entity`)
  )
  const drawerSize = computed(() => {
    const width = props.resource === 'dictionary' ? 720 : props.resource === 'whitelist' ? 600 : 1000
    return `min(${width}px, 100vw)`
  })
  const editingPermissionWord = computed(() =>
    props.resource === 'action' && dialog.record ? String(form.word ?? '') : undefined
  )
  const editorTitle = computed(() =>
    editingPermissionWord.value === undefined
      ? $t(`managementTitles.${dialog.record ? 'edit' : 'create'}.${props.resource}`)
      : $t('action-editor.editTitle', { name: recordName(dialog.record as unknown as AdminRecord) })
  )
  const permissionGroupCounts = ref<Array<{ name: string; count: number }>>([])
  const groupsLoading = ref(false)
  const permissionGroups = computed(() => {
    const used = new Set(permissionGroupCounts.value.map((group) => group.name))
    return applyGroupOrder(
      [
        ...permissionGroupCounts.value,
        ...catalogGroupWords()
          .filter((name) => !used.has(name))
          .map((name) => ({ name, count: 0 }))
      ],
      catalogGroupOrder()
    )
  })
  const access = {
    hasButton: permissions.hasButton,
    get hasAllPermissions() {
      return permissions.hasAllPermissions.value
    },
    get canPublishCatalog() {
      return permissions.canManageDeveloper.value
    }
  }
  const canControl = (control: string) => hasManagementControl(props.resource, control, access)
  function buttonLabel(control: string, fallback: string) {
    const key = `buttons.admin:btn:system:${props.resource}:${control}`
    return $t($te(key) ? key : fallback)
  }
  const canResetAuthenticator = computed(
    () => props.resource === 'user' && publicOptions.value?.totp_enabled && canControl('reset-totp')
  )
  const canAddGroupMembers = computed(() => canControl('add-members'))
  const canRemoveGroupMembers = computed(() => canControl('remove-members'))
  const canDetail = computed(() => canControl('view-detail'))
  const canRemoveRecord = (record: AdminRecord, control: 'delete' | 'delete-selected' = 'delete') =>
    canRemoveManagementRecord(props.resource, record, control, access)
  const canSelectRecord = (record: AdminRecord) => canRemoveRecord(record, 'delete-selected')

  async function refreshPermissionGroups() {
    if (props.resource !== 'action' || !allowed('read')) return
    groupsLoading.value = true
    try {
      permissionGroupCounts.value = (await getAdminSummary('action')).groups.map((group) => ({
        name: group.name,
        count: group.count
      }))
    } finally {
      groupsLoading.value = false
    }
  }
  function createPermissionGroup() {
    if (!canControl('create-group')) return
    editingGroup.value = undefined
    groupDialogOpen.value = true
  }
  function editPermissionGroup(word: string) {
    if (!canControl('edit-group')) return
    editingGroup.value = word
    groupDialogOpen.value = true
  }
  function setExactGroups(groups: string[]) {
    if (groups.length) filters.groups_exact = JSON.stringify(groups)
    else delete filters.groups_exact
  }
  function selectPermissionGroup(word?: string) {
    if (!canControl('query')) return
    delete filters.group
    delete filters.group_exact
    if (word === undefined) setExactGroups([])
    else
      setExactGroups(
        selectedExactGroups.value.includes(word)
          ? selectedExactGroups.value.filter((group) => group !== word)
          : [...selectedExactGroups.value, word]
      )
    search()
  }
  async function permissionGroupSaved(word: string) {
    const original = editingGroup.value
    if (original !== undefined && original !== word) {
      setExactGroups(selectedExactGroups.value.map((group) => (group === original ? word : group)))
    }
    summaryRevision.value++
    await load()
  }
  async function removePermissionGroup(word: string) {
    if (
      !canControl('delete-group') ||
      permissionGroups.value.find((group) => group.name === word)?.count !== 0
    )
      return
    try {
      await ElMessageBox.confirm(
        $t('action-editor.deleteGroupConfirm', { name: catalogLabel('groups', word) }),
        $t('action-editor.deleteGroup'),
        {
          confirmButtonText: $t('system.common.delete'),
          cancelButtonText: $t('system.common.cancel'),
          type: 'warning'
        }
      )
    } catch {
      return
    }
    if (!canControl('delete-group')) return
    await deletePermissionGroup(word)
    setExactGroups(selectedExactGroups.value.filter((group) => group !== word))
    summaryRevision.value++
    await load()
  }
  function manageable(record?: any) {
    return !record || canManageResourceRecord(props.resource, record, access)
  }

  const timezone = useAdminTimezone()
  const { locale: elementLocale, t: elementText } = useLocale()
  provide(
    localeContextKey,
    computed(() => {
      const locale = elementLocale.value
      const drawer = locale.el.drawer
      return {
        ...locale,
        el: {
          ...locale.el,
          drawer: { ...(typeof drawer === 'object' ? drawer : {}), close: $t('pc.system-cards.close') }
        }
      }
    })
  )
  const view = ref<'cards' | 'matrix' | 'table'>(
    props.resource === 'user' ? 'table' : props.resource === 'action' ? 'matrix' : 'cards'
  )
  const viewOptions = computed(() => [
    props.resource === 'action'
      ? { value: 'matrix', icon: 'lucide:table-properties', label: $t('pc.system-insights.matrix') }
      : { value: 'cards', icon: 'lucide:layout-grid', label: $t('pc.system-insights.cards') },
    { value: 'table', icon: 'lucide:list', label: $t('pc.system-insights.table') }
  ])
  const summaryRevision = ref(0)
  const detailRecord = ref<AdminRecord>()
  const detailFocusField = ref<'button' | 'menu'>()
  const memberAdded = ref<number[]>([]),
    memberRemoved = ref<number[]>([])
  const initialForm = shallowRef<Record<string, unknown>>({})
  const editorDirty = computed(() => {
    const normalized =
      props.resource === 'action' && form.config
        ? { ...form, config: sanitizeActionConfig(form.config) }
        : form
    return (
      JSON.stringify(normalized) !== JSON.stringify(initialForm.value) ||
      memberAdded.value.length > 0 ||
      memberRemoved.value.length > 0
    )
  })
  const loadError = ref(false)
  let listRun = 0
  const loading = ref(false)
  const saving = ref(false)
  const editorLoading = ref(false)
  const editorPreparing = computed(
    () => editorLoading.value || editorProblem.value === 'action-editor.catalogLoading'
  )
  const rows = ref<SystemRecord[]>([])
  const resultsTable = ref<TableInstance>()
  const selected = ref<SystemRecord[]>([])
  const defaultPageSize = useDefaultPageSize()
  const page = reactive({ current: 1, size: defaultPageSize.value, total: 0 })
  watch(defaultPageSize, (value) => {
    page.size = value
    page.current = 1
    void load()
  })
  const filters = reactive<Record<string, unknown>>({})
  const selectedExactGroups = computed<string[]>(() => {
    const raw = filters.groups_exact
    if (typeof raw !== 'string') return []
    try {
      const groups: unknown = JSON.parse(raw)
      return Array.isArray(groups) ? groups.filter((group) => typeof group === 'string') : [raw]
    } catch {
      return [raw]
    }
  })
  const multiFields = new Set(['code', 'word', 'group', 'action_code'])
  const dialog = reactive({ open: false, record: null as SystemRecord | null })
  const form = reactive<Record<string, any>>({})
  const formRef = ref<FormInstance>()
  const relation = reactive({ actions: [] as any[], roles: [] as any[], users: [] as any[] })
  const visibleColumns = ref<string[]>([])
  const selectionColumnKey = 'rowSelection'
  const tableSize = ref<'small' | 'default' | 'large'>('default')
  const tableBordered = ref(true)
  const tableStriped = ref(true)
  const tableSticky = ref(true)
  const fullscreen = ref(false)
  const searchExpanded = ref(false)
  const tableWrap = ref<HTMLElement>()
  const filterHistoryStorageKey = `art-system-filter-history:${store.info.userId}`
  const filterHistory = reactive<Record<string, string[]>>(loadFilterHistory())
  const filterSuggestionQueries = reactive<Record<string, string>>({})
  const suggestionTimers = new Map<string, ReturnType<typeof setTimeout>>()
  const suggestionRequestIds = new Map<string, number>()
  let autoSearchTimer: ReturnType<typeof setTimeout> | undefined
  let filtersDirty = false

  const commonDates: Column[] = [
    { key: 'created_at', label: 'system.fields.createdAt', width: 175, format: 'date' },
    { key: 'updated_at', label: 'system.fields.updatedAt', width: 175, format: 'date' }
  ]
  const configs: Record<ResourceKind, Config> = {
    action: {
      fields: [],
      columns: [
        { key: 'id', label: 'system.fields.id', width: 80 },
        { key: 'name', label: 'system.fields.name', width: 150 },
        { key: 'group', label: 'system.fields.group', width: 140 },
        { key: 'word', label: 'system.fields.word', width: 150 },
        { key: 'code', label: 'system.fields.code', width: 150 },
        { key: 'resource', label: 'system.fields.resourceRules', width: 260, format: 'rules' },
        { key: 'menu', label: 'system.fields.menuPaths', width: 200, format: 'tags' },
        { key: 'button', label: 'system.fields.buttonPermission', width: 200, format: 'tags' },
        ...commonDates
      ],
      filters: [
        { key: 'name', label: 'system.fields.name' },
        { key: 'group', label: 'system.fields.group' },
        { key: 'word', label: 'system.fields.word' },
        { key: 'code', label: 'system.fields.code' }
      ]
    },
    role: {
      fields: [
        { key: 'name', label: 'system.fields.name', type: 'input', required: true },
        { key: 'word', label: 'system.fields.word', type: 'input', required: true },
        { key: 'action_codes', label: 'system.fields.permissions', type: 'actions' }
      ],
      columns: [
        { key: 'id', label: 'system.fields.id', width: 80 },
        { key: 'name', label: 'system.fields.name', width: 180 },
        { key: 'word', label: 'system.fields.word', width: 180 },
        {
          key: 'action_codes',
          label: 'system.fields.permissions',
          minWidth: 320,
          format: 'actions'
        } as Column,
        ...commonDates
      ],
      filters: [
        { key: 'name', label: 'system.fields.name' },
        { key: 'word', label: 'system.fields.word' },
        {
          key: 'action_code',
          label: 'system.fields.actionCode',
          suggestion: { resource: 'action', fieldKey: 'code' }
        }
      ]
    },
    user: {
      fields: [
        { key: 'username', label: 'system.fields.username', type: 'input', required: true },
        { key: 'password', label: 'system.fields.password', type: 'password' },
        { key: 'role_id', label: 'system.fields.role', type: 'role' },
        { key: 'action_codes', label: 'system.fields.permissions', type: 'actions' }
      ],
      columns: [
        { key: 'id', label: 'system.fields.id', width: 80 },
        { key: 'username', label: 'system.fields.username', width: 180 },
        { key: 'email', label: 'gate.address', width: 280 },
        { key: 'code', label: 'system.fields.userCode', width: 140 },
        { key: 'role', label: 'system.fields.role', width: 140, format: 'role' },
        { key: 'status', label: 'system.fields.status', width: 110, format: 'status' },
        { key: 'login_count', label: 'system.fields.loginCount', width: 110 },
        { key: 'last_logged_in_at', label: 'system.fields.lastLogin', width: 180, format: 'date' },
        { key: 'action_codes', label: 'system.fields.permissions', width: 320, format: 'actions' },
        ...commonDates,
        { key: 'metadata', label: 'system.fields.metadata', width: 300, format: 'json' }
      ],
      filters: [
        { key: 'username', label: 'system.fields.username' },
        { key: 'code', label: 'system.fields.userCode' },
        { key: 'status', label: 'system.fields.status', type: 'status' }
      ]
    },
    'user-group': {
      fields: [
        { key: 'name', label: 'system.fields.name', type: 'input', required: true },
        { key: 'word', label: 'system.fields.word', type: 'input', required: true },
        { key: 'user_ids', label: 'system.fields.members', type: 'users' },
        { key: 'action_codes', label: 'system.fields.permissions', type: 'actions' }
      ],
      columns: [
        { key: 'id', label: 'system.fields.id', width: 80 },
        { key: 'name', label: 'system.fields.name', width: 180 },
        { key: 'word', label: 'system.fields.word', width: 180 },
        { key: 'users', label: 'system.fields.members', width: 300, format: 'users' },
        { key: 'action_codes', label: 'system.fields.permissions', width: 320, format: 'actions' },
        ...commonDates
      ],
      filters: [
        { key: 'name', label: 'system.fields.name' },
        { key: 'word', label: 'system.fields.word' },
        {
          key: 'action_code',
          label: 'system.fields.actionCode',
          suggestion: { resource: 'action', fieldKey: 'code' }
        }
      ]
    },
    dictionary: {
      fields: [
        { key: 'key', label: 'system.fields.dictionaryKey', type: 'input', required: true },
        { key: 'name', label: 'system.fields.name', type: 'input', required: true },
        { key: 'value', label: 'system.fields.dictionaryValue', type: 'json', required: true },
        { key: 'description', label: 'system.fields.description', type: 'textarea' },
        { key: 'enabled', label: 'system.fields.enabled', type: 'switch' }
      ],
      columns: [
        { key: 'id', label: 'system.fields.id', width: 80 },
        { key: 'key', label: 'system.fields.dictionaryKey', width: 260 },
        { key: 'name', label: 'system.fields.name', width: 200 },
        { key: 'value', label: 'system.fields.dictionaryValue', width: 320, format: 'json' },
        { key: 'description', label: 'system.fields.description', width: 240 },
        { key: 'enabled', label: 'system.fields.enabled', width: 100, format: 'boolean' },
        ...commonDates
      ],
      filters: [
        { key: 'key', label: 'system.fields.dictionaryKey' },
        { key: 'name', label: 'system.fields.name' },
        { key: 'enabled', label: 'system.fields.enabled', type: 'enabled' }
      ]
    },
    whitelist: {
      fields: [
        { key: 'category', label: 'system.fields.category', type: 'category', required: true },
        { key: 'resource', label: 'system.fields.resourceRules', type: 'textarea', required: true }
      ],
      columns: [
        { key: 'id', label: 'system.fields.id', width: 80 },
        { key: 'category', label: 'system.fields.category', width: 130, format: 'category' },
        {
          key: 'resource',
          label: 'system.fields.resourceRules',
          minWidth: 360,
          format: 'rules'
        } as Column,
        ...commonDates
      ],
      filters: [
        { key: 'category', label: 'system.fields.category', type: 'category' },
        { key: 'resource', label: 'system.fields.resource' }
      ]
    }
  }

  const config = computed(() => configs[props.resource])
  const visibleFilters = computed(() =>
    searchExpanded.value ? config.value.filters : config.value.filters.slice(0, 3)
  )
  const matrixColumns = ['name', 'menu', 'resource', 'button']
  const matrixColumnWidths: Record<string, number> = {
    name: 180,
    menu: 150,
    resource: 140,
    button: 240
  }
  const matrixColumnLabels: Record<string, string> = {
    menu: 'permission-display.relatedMenus',
    resource: 'action-editor.operation',
    button: 'action-editor.features'
  }
  const displayColumns = computed(() => {
    if (view.value !== 'matrix')
      return config.value.columns.filter(
        (column) => column.key !== 'email' || publicOptions.value?.email_enabled
      )
    return matrixColumns.flatMap((key) => {
      const column = config.value.columns.find((item) => item.key === key)
      return column ? [{ ...column, label: matrixColumnLabels[key] ?? column.label }] : []
    })
  })
  const showSelectionColumn = computed(() => visibleColumns.value.includes(selectionColumnKey))
  const columnOptions = computed(() => [
    { key: selectionColumnKey, title: $t('pc.system.common.selection') },
    ...displayColumns.value.map((column) => ({ key: column.key, title: $t(column.label) }))
  ])
  const adaptiveFormats = new Set<Column['format']>(['actions', 'json', 'rules', 'tags', 'users'])
  const flexibleColumnKeys = new Set([
    'name',
    'username',
    'email',
    'key',
    'word',
    'resource',
    'menu',
    'button',
    'action_codes',
    'description',
    'users',
    'value',
    'metadata'
  ])
  const singleLineColumnKeys = new Set(['username', 'email', 'code', 'word', 'key'])
  const columns = computed(() =>
    displayColumns.value
      .filter((item) => visibleColumns.value.includes(item.key))
      .map((item) => {
        const computedWidth =
          view.value === 'matrix' ? matrixColumnWidths[item.key] : adaptiveColumnWidth(item)
        const flexible =
          view.value === 'matrix' ||
          item.minWidth !== undefined ||
          flexibleColumnKeys.has(item.key)
        return {
          ...item,
          width: flexible ? undefined : computedWidth,
          minWidth: flexible ? computedWidth : undefined
        }
      })
  )
  function allowed(operation: 'create' | 'read' | 'update' | 'delete') {
    if (operation === 'read') return permissions.hasPage(`/system/${props.resource}`)
    return canControl(operation === 'update' ? 'edit' : operation)
  }

  const listFields = computed(() =>
    managementListFields({
      resource: props.resource,
      view: view.value,
      columns: displayColumns.value,
      visible: visibleColumns.value,
      canAssignPermissions: canAssign.value,
      canDelete: allowed('delete'),
      canDeleteSelected: canControl('delete-selected')
    })
  )
  watch(listFields, () => void load())

  async function load() {
    if (!allowed('read')) return
    const run = ++listRun
    loading.value = true
    loadError.value = false
    try {
      const params: Record<string, unknown> = { p: page.current, s: page.size }
      Object.entries(filters).forEach(([key, value]) => {
        if ((value !== '' || key.endsWith('_exact')) && value !== undefined && value !== null)
          params[key] = Array.isArray(value) ? value.join(',') : value
      })
      const result = await listResource(props.resource, {
        ...params,
        f: listFields.value
      })
      if (run !== listRun) return
      rows.value = result.items.map((record) =>
        props.resource === 'user-group'
          ? { ...record, users: (record as any).member_preview ?? (record as any).users ?? [] }
          : props.resource === 'user'
            ? { ...record, role: (record as any).role_summary ?? (record as any).role }
            : record
      )
      page.total = result.t
      selected.value = []
      if (props.resource === 'action') void refreshPermissionGroups()
    } catch {
      if (run === listRun) {
        loadError.value = true
        rows.value = []
        page.total = 0
      }
    } finally {
      if (run === listRun) loading.value = false
    }
  }
  function applyInsight(updates: AdminQuery) {
    if (!canControl('query')) return
    for (const [key, value] of Object.entries(updates)) {
      if (value === undefined) delete filters[key]
      else filters[key] = value
    }
    search()
  }
  function openDetail(record: AdminRecord, field?: string) {
    if (!canDetail.value || loading.value) return
    detailFocusField.value = field === 'button' || field === 'menu' ? field : undefined
    detailRecord.value = record
  }
  function openGroupDetail(id: number) {
    if (!canDetail.value) return
    detailFocusField.value = undefined
    detailRecord.value = { id }
  }
  function refreshFromToolbar() {
    if (!allowed('read') || (view.value !== 'cards' && !canControl('refresh'))) return
    summaryRevision.value++
    void load()
  }
  function selectRows(records: SystemRecord[]) {
    selected.value = canControl('delete-selected')
      ? records.filter((record) => canSelectRecord(record as unknown as AdminRecord))
      : []
  }
  function toggleSelection(id: number) {
    const row = rows.value.find((item) => item.id === id)
    if (!row || !canSelectRecord(row as unknown as AdminRecord)) return
    selectRows(
      selected.value.some((item) => item.id === id)
        ? selected.value.filter((item) => item.id !== id)
        : [...selected.value, row]
    )
  }
  watch(showSelectionColumn, (visible) => {
    if (!visible && view.value !== 'cards') {
      resultsTable.value?.clearSelection()
      selected.value = []
    }
  })
  watch(canDetail, (value) => {
    if (!value) detailRecord.value = undefined
  })
  watch(
    () =>
      rows.value
        .filter((record) => canSelectRecord(record as unknown as AdminRecord))
        .map((record) => record.id)
        .join(','),
    () => selectRows(selected.value)
  )

  async function beforeCloseEditor(done: () => void) {
    if (saving.value) return
    if (editorDirty.value) {
      try {
        await ElMessageBox.confirm(
          $t('pc.system-editor.unsaved'),
          $t('pc.system-editor.discardTitle'),
          {
            confirmButtonText: $t('pc.system-editor.discard'),
            cancelButtonText: $t('pc.system-editor.continue'),
            type: 'warning'
          }
        )
      } catch {
        return
      }
    }
    done()
  }

  function cancelEditor() {
    const record = dialog.record
    void beforeCloseEditor(() => {
      dialog.open = false
      if (record) openDetail(record as unknown as AdminRecord)
    })
  }

  function loadFilterHistory() {
    try {
      const value = JSON.parse(localStorage.getItem(filterHistoryStorageKey) || '{}')
      if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
      return Object.fromEntries(
        Object.entries(value).map(([key, items]) => [
          key,
          Array.isArray(items)
            ? items.filter((item): item is string => typeof item === 'string').slice(0, 10)
            : []
        ])
      )
    } catch {
      return {}
    }
  }

  function filterHistoryKey(fieldKey: string) {
    return `${props.resource}:${fieldKey}`
  }

  function saveFilterHistory() {
    for (const field of config.value.filters) {
      if (field.type) continue
      const value = filters[field.key]
      const values = (Array.isArray(value) ? value : [value])
        .filter((item): item is string => typeof item === 'string')
        .map((item) => item.trim())
        .filter(Boolean)
      if (!values.length) continue
      const key = filterHistoryKey(field.key)
      filterHistory[key] = [
        ...values,
        ...(filterHistory[key] || []).filter((item) => !values.includes(item))
      ].slice(0, 10)
    }
    localStorage.setItem(filterHistoryStorageKey, JSON.stringify(filterHistory))
  }

  function removeFilterHistory(fieldKey: string, value: string) {
    const key = filterHistoryKey(fieldKey)
    const remaining = (filterHistory[key] || []).filter((item) => item !== value)
    if (remaining.length) filterHistory[key] = remaining
    else delete filterHistory[key]
    localStorage.setItem(filterHistoryStorageKey, JSON.stringify(filterHistory))
  }

  function suggestionSegments(value: string, fieldKey: string): SuggestionSegment[] {
    const query = filterSuggestionQueries[filterHistoryKey(fieldKey)] || ''
    if (!query) return [{ matched: false, text: value }]
    const result: SuggestionSegment[] = []
    const normalizedValue = value.toLowerCase()
    const normalizedQuery = query.toLowerCase()
    let cursor = 0
    let index = normalizedValue.indexOf(normalizedQuery)
    if (index < 0) return [{ matched: false, text: value }]
    while (index >= 0) {
      if (index > cursor) result.push({ matched: false, text: value.slice(cursor, index) })
      const end = index + query.length
      result.push({ matched: true, text: value.slice(index, end) })
      cursor = end
      index = normalizedValue.indexOf(normalizedQuery, cursor)
    }
    if (cursor < value.length) result.push({ matched: false, text: value.slice(cursor) })
    return result
  }

  function search() {
    if (!canControl('query') || !allowed('read')) return
    clearTimeout(autoSearchTimer)
    filtersDirty = false
    saveFilterHistory()
    page.current = 1
    load()
  }
  function resetFilters() {
    clearTimeout(autoSearchTimer)
    filtersDirty = false
    Object.keys(filters).forEach((key) => delete filters[key])
    page.current = 1
    void load()
  }

  function reset() {
    if (canControl('reset-query')) resetFilters()
  }

  function markFilterChanged(autoSchedule = false) {
    filtersDirty = true
    if (autoSchedule) scheduleFilterSearch()
  }

  function handleFilterFocus() {
    if (!filtersDirty) clearTimeout(autoSearchTimer)
  }

  function scheduleFilterSearch() {
    if (!canControl('query')) return
    clearTimeout(autoSearchTimer)
    autoSearchTimer = setTimeout(() => {
      if (filtersDirty) search()
    }, 500)
  }

  function fetchFilterSuggestions(
    field: Filter,
    query: string,
    callback: (items: FilterSuggestion[]) => void
  ) {
    if (!canControl('query') || !allowed('read')) {
      callback([])
      return
    }
    const key = filterHistoryKey(field.key)
    const normalizedQuery = query.trim().toLowerCase()
    filterSuggestionQueries[key] = query.trim()
    const history: FilterSuggestion[] = [...new Set(filterHistory[key] || [])]
      .filter((item) => !normalizedQuery || item.toLowerCase().includes(normalizedQuery))
      .map((value, index) => ({ groupStart: index === 0, value, source: 'history' }))
    clearTimeout(suggestionTimers.get(key))
    const requestId = (suggestionRequestIds.get(key) || 0) + 1
    suggestionRequestIds.set(key, requestId)
    if (!normalizedQuery) {
      callback(history)
      return
    }
    suggestionTimers.set(
      key,
      setTimeout(async () => {
        if (!canControl('query') || !allowed('read')) {
          callback([])
          return
        }
        const suggestion = field.suggestion || { resource: props.resource, fieldKey: field.key }
        try {
          const params: Record<string, unknown> = { p: 1, s: 10, f: suggestion.fieldKey }
          if (query.trim()) params[suggestion.fieldKey] = query.trim()
          const result = await listResource(suggestion.resource, params)
          if (suggestionRequestIds.get(key) !== requestId || !canControl('query')) return
          const backend = result.items
            .map((record) => (record as unknown as Record<string, unknown>)[suggestion.fieldKey])
            .filter((value): value is number | string =>
              ['number', 'string'].includes(typeof value)
            )
            .map(String)
          const uniqueBackend = [...new Set(backend)]
          callback([
            ...uniqueBackend.map((value, index) => ({
              groupStart: index === 0,
              source: 'backend' as const,
              value
            })),
            ...history
          ])
        } catch {
          if (suggestionRequestIds.get(key) === requestId) callback(history)
        }
      }, 250)
    )
  }

  async function searchRoles(query = '') {
    if (!permissions.hasPage('/system/role')) return
    const result = await associationOptions('role', { q: query, p: 1, s: 20 })
    const selectedRoleId = form.role_id
    relation.roles = result.items.filter(
      (item) => item.manageable !== false || item.id === selectedRoleId
    )
  }
  async function openEditor(target?: SystemRecord | number) {
    const id = typeof target === 'number' ? target : target?.id
    const operation = id === undefined ? 'create' : 'update'
    if (editorLoading.value || saving.value || !allowed(operation)) return
    const currentSession = store.captureSession()
    const replacingDraft = dialog.open
    editorLoading.value = true
    try {
      const full = id === undefined ? undefined : await getAdminRecord(props.resource, id)
      const groups = props.resource === 'action' ? catalogGroupWords() : []
      if (
        !currentSession() ||
        (replacingDraft && !dialog.open) ||
        !allowed(operation) ||
        !manageable(full)
      )
        return

      const record = full as unknown as SystemRecord | undefined
      editorMaximized.value = false
      clearFieldErrors()
      detailRecord.value = undefined
      memberAdded.value = []
      memberRemoved.value = []
      dialog.record = record ?? null
      Object.keys(form).forEach((key) => delete form[key])
      if (full) Object.assign(form, structuredClone(toRaw(full)))
      editorProblem.value = ''
      if (props.resource === 'action') {
        form.names = (record as any)?.names ?? {}
        form.word = (record as any)?.word ?? ''
        form.group = (record as any)?.group ?? ''
        form.config = (record as any)?.config ?? { bindings: [], ui: [], endpoints: [] }
        editorGroups.value = groups
      }
      if (props.resource === 'dictionary')
        form.value = JSON.stringify(record ? (record as any).value : [], null, 2)
      if (props.resource === 'dictionary' && !record) form.enabled = true
      if (props.resource === 'whitelist' && !record) form.category = 0
      if (props.resource === 'user') form.password = ''
      if (props.resource === 'user-group' && record) form.user_ids = []
      for (const field of config.value.fields) {
        if (['actions', 'users'].includes(field.type) && !Array.isArray(form[field.key]))
          form[field.key] = []
      }
      relation.roles = (record as any)?.role ? [(record as any).role] : []
      const snapshot = structuredClone(toRaw(form))
      if (props.resource === 'action' && snapshot.config) {
        snapshot.config = sanitizeActionConfig(snapshot.config)
      }
      initialForm.value = snapshot
      dialog.open = true
      await nextTick()
      formRef.value?.clearValidate()
    } catch {
      // The request client displays the failure. Preserve the current drawer.
    } finally {
      editorLoading.value = false
    }
  }

  async function save() {
    if (
      saving.value ||
      editorLoading.value ||
      !allowed(dialog.record ? 'update' : 'create') ||
      !manageable(dialog.record)
    )
      return
    if (editorProblem.value) return
    if (!(await formRef.value?.validate().catch(() => false))) return
    if (!allowed(dialog.record ? 'update' : 'create') || !manageable(dialog.record)) return
    const payload: Record<string, unknown> = {}
    for (const field of editorFields.value) {
      if (form[field.key] !== undefined) payload[field.key] = form[field.key]
    }
    if (canAssign.value && form.action_bindings !== undefined) {
      payload.action_bindings = form.action_bindings
      delete payload.action_codes
    }
    if (props.resource === 'action')
      Object.assign(payload, {
        names: form.names,
        word: form.word.trim(),
        group: form.group,
        config: sanitizeActionConfig(form.config)
      })
    if (props.resource === 'dictionary') {
      try {
        payload.value = JSON.parse(String(payload.value))
      } catch {
        return ElMessage.error($t('system.messages.invalidJson'))
      }
    }
    if (props.resource === 'user' && dialog.record && !payload.password) delete payload.password
    if (props.resource === 'user' && !dialog.record && !String(payload.password ?? '').trim())
      return ElMessage.warning($t('auth.passwordRequired'))
    // JSON string values retain their contents, including significant whitespace.
    const jsonFields = new Set(
      config.value.fields.filter((field) => field.type === 'json').map((field) => field.key)
    )
    for (const [key, value] of Object.entries(payload))
      if (typeof value === 'string' && !jsonFields.has(key)) payload[key] = value.trim()
    if (dialog.record) {
      const original: Record<string, unknown> = {}
      for (const field of config.value.fields) {
        if (initialForm.value[field.key] !== undefined)
          original[field.key] =
            field.type === 'json'
              ? JSON.parse(String(initialForm.value[field.key]))
              : initialForm.value[field.key]
      }
      if (props.resource === 'action')
        for (const key of ['names', 'word', 'group', 'config']) original[key] = initialForm.value[key]
      if (props.resource === 'user' && canAssign.value) {
        original.role_id = Number(original.role_id ?? 0)
        payload.role_id = Number(form.role_id ?? 0)
      }
      const delta = changedFields(payload, original)
      Object.keys(payload).forEach((key) => delete payload[key])
      Object.assign(payload, delta)
      if (props.resource === 'user-group') {
        delete payload.user_ids
        if (canAddGroupMembers.value && memberAdded.value.length)
          payload.add_user_ids = memberAdded.value
        if (canRemoveGroupMembers.value && memberRemoved.value.length)
          payload.remove_user_ids = memberRemoved.value
      }
      if (!Object.keys(payload).length) {
        ElMessage.info($t('system.messages.noChanges'))
        return
      }
    }
    const authorized = authorizedEditorPayload(
      props.resource,
      payload,
      canAssign.value,
      canAssign.value,
      !!dialog.record
    )
    Object.keys(payload).forEach((key) => delete payload[key])
    Object.assign(payload, authorized)
    clearFieldErrors()
    saving.value = true
    try {
      const saved = dialog.record
        ? await updateResource(props.resource, dialog.record.id, payload)
        : await createResource(props.resource, payload)
      ElMessage.success(
        dialog.record ? $t('system.messages.updated') : $t('system.messages.created')
      )
      dialog.open = false
      summaryRevision.value++
      await load()
      if (canDetail.value && saved?.id) openDetail(saved as unknown as AdminRecord)
    } catch (cause: any) {
      const data = cause.response?.data
      if (data && /CONFLICT|DUPLICATE|EXISTS/.test(data.error_code || '')) {
        const key =
          props.resource === 'user' ? 'username' : props.resource === 'dictionary' ? 'key' : 'word'
        fieldErrors[key] = data.msg || $t('system.messages.required')
      }
    } finally {
      saving.value = false
    }
  }

  function fieldRules(field: Field) {
    const rules: any[] = []
    if (field.required) {
      rules.push({
        required: true,
        type:
          field.type === 'category'
            ? 'number'
            : field.type === 'switch'
              ? 'boolean'
              : ['actions', 'users'].includes(field.type)
                ? 'array'
                : 'string',
        ...(field.type === 'category' ||
        field.type === 'switch' ||
        ['actions', 'users'].includes(field.type)
          ? {}
          : { whitespace: true }),
        message: $t('gate.requiredField', { field: $t(field.label) }),
        trigger: 'blur'
      })
    }
    if (props.resource === 'user' && field.key === 'username') {
      rules.push({
        trigger: 'blur',
        validator: (_rule: unknown, value: unknown, callback: (error?: Error) => void) =>
          isValidUsername(value) ? callback() : callback(new Error($t('auth.usernameLength')))
      })
    }
    if (props.resource === 'user' && field.key === 'password') {
      rules.push({
        trigger: 'blur',
        validator: (_rule: unknown, value: unknown, callback: (error?: Error) => void) =>
          dialog.record && !value
            ? callback()
            : isValidUserPassword(value)
              ? callback()
              : callback(new Error($t('auth.passwordLength')))
      })
    }
    if (props.resource === 'dictionary' && field.key === 'key')
      rules.push({
        trigger: 'blur',
        validator: (_rule: unknown, value: unknown, callback: (error?: Error) => void) =>
          typeof value === 'string' && /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*$/.test(value)
            ? callback()
            : callback(new Error($t('pc.system.validation.dictionaryKey')))
      })
    if (field.type === 'json')
      rules.push({
        trigger: 'blur',
        validator: (_rule: unknown, value: unknown, callback: (error?: Error) => void) => {
          try {
            JSON.parse(String(value))
            callback()
          } catch {
            callback(new Error($t('pc.system.validation.json')))
          }
        }
      })
    return rules
  }

  function removableIds(ids: number[], control: 'delete' | 'delete-selected') {
    return (
      ids.length > 0 &&
      canControl(control) &&
      ids.every((id) => {
        const record = rows.value.find((item) => item.id === id)
        return record && canRemoveRecord(record as unknown as AdminRecord, control)
      })
    )
  }
  async function remove(ids: number[], control: 'delete' | 'delete-selected') {
    if (!removableIds(ids, control)) return
    await deleteResources(props.resource, ids)
    ElMessage.success($t('system.messages.deleted'))
    if (rows.value.length === ids.length && page.current > 1) page.current--
    summaryRevision.value++
    await load()
  }
  async function confirmRemove(ids: number[], control: 'delete' | 'delete-selected' = 'delete') {
    if (loading.value || !removableIds(ids, control)) return
    const currentSession = store.captureSession()
    const batch = control === 'delete-selected'
    const item =
      !batch && ids.length === 1 ? rows.value.find((row) => row.id === ids[0]) : undefined
    const description = item
      ? $t('system.confirm.deleteRecord', { name: recordName(item as unknown as AdminRecord) })
      : $t('system.confirm.deleteSelected', { count: ids.length })
    const title = $t('system.common.confirm')
    try {
      await ElMessageBox.confirm(description, title, {
        type: 'warning',
        confirmButtonText: batch ? elementText('el.messagebox.confirm') : $t('system.common.confirm'),
        cancelButtonText: $t('system.common.cancel'),
        beforeClose: async (action, instance, done) => {
          if (action !== 'confirm') {
            done()
            return
          }
          if (!currentSession()) {
            done()
            return
          }
          let closed = false
          const finish = () => {
            if (closed) return
            closed = true
            done()
          }
          const stopWatch = watch(
            sensitivePrompt,
            (prompt) => {
              if (prompt) finish()
            },
            { flush: 'sync' }
          )
          instance.confirmButtonLoading = true
          try {
            await remove(ids, control)
            finish()
          } catch (error) {
            if (error instanceof DOMException && error.name === 'AbortError') finish()
          } finally {
            stopWatch()
            instance.confirmButtonLoading = false
          }
        }
      })
    } catch {
      return
    }
  }

  function approve(user: Pick<UserRecord, 'id' | 'username' | 'manageable'>) {
    if (props.resource !== 'user' || !canControl('approve') || !manageable(user)) return
    reviewTarget.value = user
    reviewDecision.value = 'approve'
    reason.value = ''
    reviewError.value = ''
  }
  async function submitReview() {
    const user = reviewTarget.value,
      decision = reviewDecision.value
    if (!user || !canControl('approve') || reviewBusy.value) return
    if (decision === 'reject' && !reason.value.trim()) {
      reviewError.value = $t('pc.system.validation.rejectionRequired')
      return
    }
    reviewBusy.value = true
    try {
      await updateResource(
        'user',
        user.id,
        decision === 'approve'
          ? { review_decision: 'approve' }
          : { review_decision: 'reject', reject_reason: reason.value.trim() }
      )
      reviewTarget.value = undefined
      ElMessage.success(
        $t(decision === 'approve' ? 'system.messages.approved' : 'system.messages.rejected')
      )
      summaryRevision.value++
      await load()
    } finally {
      reviewBusy.value = false
    }
  }
  function lock(user: Pick<UserRecord, 'id' | 'username' | 'manageable'>) {
    if (props.resource !== 'user' || !canControl('lock') || !manageable(user)) return
    lockTarget.value = user
    lockMode.value = 'until'
    lockDate.value = formatDate(Math.floor((Date.now() + 86_400_000) / 60_000) * 60_000)
    lockError.value = ''
  }
  async function submitLock() {
    const user = lockTarget.value
    if (!user || !canControl('lock') || lockBusy.value) return
    const until = lockMode.value === 'permanent' ? 0 : parseDateTime(lockDate.value, timezone.value)
    if (lockMode.value === 'until' && (!until || until <= Date.now())) {
      lockError.value = $t('pc.system.validation.futureLock')
      return
    }
    lockBusy.value = true
    try {
      await setManagedLock(user.id, until!)
      lockTarget.value = undefined
      ElMessage.success($t('system.messages.locked'))
      await afterCredentialReset(user.id)
    } finally {
      lockBusy.value = false
    }
  }

  async function unlock(user: UserRecord) {
    if (props.resource !== 'user' || !canControl('unlock') || !manageable(user)) return
    await setManagedLock(user.id)
    ElMessage.success($t('system.messages.unlocked'))
    summaryRevision.value++
    await load()
  }

  function handlePaginationChange() {
    scrollPaginationToTop(
      tableWrap.value,
      resultsTable.value?.$el?.querySelector?.('.el-scrollbar__wrap') as HTMLElement | null
    )
    void load()
  }

  function disablePastLockDate(date: Date) {
    const day = [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, '0'),
      String(date.getDate()).padStart(2, '0')
    ].join('-')
    return day < formatDate(Date.now()).slice(0, 10)
  }

  function formatDate(value: unknown) {
    return adminDate(value, timezone.value)
  }
  function listValues(value: unknown) {
    return (Array.isArray(value) ? value.map(String) : String(value ?? '').split(/\r?\n/))
      .map((value) => value.trim())
      .filter(Boolean)
  }
  function formatJson(value: unknown, pretty = true) {
    const encoded = JSON.stringify(value, null, pretty ? 2 : 0)
    return encoded === undefined ? 'null' : encoded
  }
  function jsonPreview(value: unknown) {
    const encoded = formatJson(value, false)
    return encoded.length > 88 ? `${encoded.slice(0, 88)}…` : encoded
  }
  function estimatedTextWidth(value: string, maxWidth: number) {
    let width = 0
    for (const character of value) width += (character.codePointAt(0) || 0) > 255 ? 14 : 8
    return Math.min(maxWidth, Math.max(48, width + 22))
  }
  const operationColumnWidth = computed(() => {
    const labels = [
      canDetail.value && buttonLabel('view-detail', 'pc.system-insights.details'),
      allowed('update') && buttonLabel('edit', 'system.common.edit'),
      allowed('delete') && buttonLabel('delete', 'system.common.delete'),
      canResetAuthenticator.value && buttonLabel('reset-totp', 'gate.resetFactor')
    ]
    if (props.resource === 'user') {
      const statusLabels = ['approve', 'lock', 'unlock']
        .filter(canControl)
        .map((control) => buttonLabel(control, `system.user.${control}`))
      labels.push(statusLabels.sort((a, b) => b.length - a.length)[0])
      if (canControl('reset-password')) labels.push(buttonLabel('reset-password', 'gate.resetAccount'))
    }
    return Math.max(
      estimatedTextWidth($t('system.common.operations'), 400),
      labels.reduce((width, label) => width + (label ? estimatedTextWidth(label, 400) : 0), 24)
    )
  })
  const skeletonRows = computed(() =>
    Array.from({ length: Math.min(page.size || 10, 8) }, (_, index) => ({
      __skeleton: true,
      id: -(index + 1)
    }))
  )
  function isSkeletonRow(row: any): boolean {
    return Boolean(row?.__skeleton)
  }
  function adaptiveColumnWidth(column: Column) {
    const maxWidth = column.format === 'json' ? 360 : adaptiveFormats.has(column.format) ? 560 : 280
    let width = Math.min(column.width || column.minWidth || 120, maxWidth)
    const titleWidth = estimatedTextWidth($t(column.label), maxWidth - 32) + 32
    width = Math.max(width, titleWidth)
    for (const row of rows.value as Array<Record<string, any>>) {
      let values: string[] = []
      let pillPadding = 0
      if (column.format === 'users') values = (row.users || []).map((user: any) => user.username)
      else if (column.format === 'json') values = formatJson(row[column.key]).split('\n')
      else if (column.format === 'date') {
        values = [
          column.key === 'last_logged_in_at' && !row[column.key]
            ? $t('pc.system-insights.neverLoggedIn')
            : formatDate(row[column.key])
        ]
      } else if (column.format === 'status') {
        values = [statusLabel(row.status)]
        pillPadding = 20
      } else if (column.format === 'category') {
        values = [$t(row.category === 0 ? 'system.category.permission' : 'system.category.jwt')]
        pillPadding = 20
      } else if (column.format === 'boolean') {
        values = [$t(row[column.key] ? 'system.enabled.yes' : 'system.enabled.no')]
        pillPadding = 20
      } else if (column.format === 'role') {
        values = [row.role?.name || '-']
      } else if (column.format === 'actions') {
        values = listValues(row[column.key]).map((code) => catalogLabel('actions', code))
      } else {
        values = listValues(row[column.key])
      }

      const valueWidth =
        column.format === 'tags' || column.format === 'users' || column.format === 'actions'
          ? values.reduce((total, value) => total + estimatedTextWidth(value, 220) + 6, 0)
          : values.reduce(
              (widest, value) =>
                Math.max(widest, estimatedTextWidth(value, maxWidth - 32) + pillPadding),
              0
            )
      width = Math.max(width, valueWidth + 32)
    }
    return Math.min(maxWidth, width)
  }
  function statusLabel(value: number) {
    return $t(
      ['system.status.pending', 'system.status.active', 'system.status.locked'][value] ||
        'system.status.pending'
    )
  }
  function statusType(value: number) {
    return (['warning', 'success', 'danger'][value] || 'info') as any
  }
  function resourceRuleType(rule: string, category?: number) {
    if (typeof category === 'number') return category === 0 ? 'primary' : 'success'
    const method = rule.split('|', 1)[0]?.trim().toUpperCase()
    return ({ DELETE: 'danger', GET: 'success', PATCH: 'warning', POST: 'primary' }[method || ''] ||
      'info') as any
  }
  function cell(row: any, column: Column) {
    return row[column.key]
  }
  async function toggleFullscreen() {
    if (!document.fullscreenElement) await tableWrap.value?.requestFullscreen()
    else await document.exitFullscreen()
  }
  function syncFullscreenState() {
    fullscreen.value = document.fullscreenElement === tableWrap.value
  }

  watch(
    () => props.resource,
    () => {
      const defaultColumns =
        props.resource === 'user'
          ? ['username', 'email', 'role', 'status', 'login_count', 'last_logged_in_at', 'metadata']
          : config.value.columns.map((item) => item.key)
      visibleColumns.value = [selectionColumnKey, ...defaultColumns]
      resetFilters()
    },
    { immediate: true }
  )

  onBeforeUnmount(() => {
    listRun++
    clearTimeout(autoSearchTimer)
    suggestionTimers.forEach((timer) => clearTimeout(timer))
    document.removeEventListener('fullscreenchange', syncFullscreenState)
  })

  onMounted(() => document.addEventListener('fullscreenchange', syncFullscreenState))
  let activated = false
  onActivated(() => {
    if (activated && allowed('read')) {
      summaryRevision.value++
      void load()
    }
    activated = true
  })
</script>

<template>
  <div
    ref="tableWrap"
    :data-testid="`management-page-${resource}`"
    class="page-content system-management"
    :class="{ 'fullscreen-card': fullscreen }"
  >
    <ManagementOverview
      v-if="allowed('read') && resource !== 'dictionary'"
      :resource="resource"
      :allowed="allowed('read')"
      :can-query="canControl('query')"
      :can-detail="canDetail"
      :revision="summaryRevision"
      :filters="filters as AdminQuery"
      class="mb-4"
      @filter="applyInsight"
      @group="openGroupDetail"
    />
    <ElResult
      v-if="!allowed('read')"
      icon="warning"
      :title="$t('pc.system-insights.noAccess')"
      :sub-title="$t('pc.system-insights.noAccessHint')"
    >
      <template #extra>
        <ElButton v-if="allowed('create')" type="primary" @click="openEditor()">
          <ArtSvgIcon icon="lucide:plus" class="mr-1" />
          {{ buttonLabel('create', 'pc.system.common.create') }}
        </ElButton>
      </template>
    </ElResult>
    <ElCard v-else shadow="never" class="mb-4 management-section">
      <ActiveFilters
        :filters="filters as AdminQuery"
        :editable="canControl('query')"
        @change="applyInsight"
      />
      <ElForm
        data-testid="management-search"
        class="management-search"
        inline
        @submit.prevent="search"
      >
        <div class="management-search-fields">
          <ElFormItem
            v-for="field in visibleFilters"
            :key="field.key"
            :data-testid="`system-filter-${field.key}`"
            :label="$t(field.label)"
          >
            <ElSelect
              :aria-label="$t(field.label)"
              :disabled="!canControl('query')"
              v-if="field.type === 'status'"
              v-model="filters[field.key] as any"
              clearable
              multiple
              collapse-tags
              :placeholder="$t('pc.system.common.select', { field: $t(field.label) })"
              style="width: 200px"
              @focus="handleFilterFocus"
              @blur="scheduleFilterSearch"
              @change="markFilterChanged(true)"
            >
              <ElOption
                v-for="value in [0, 1, 2]"
                :key="value"
                :value="value"
                :label="statusLabel(value)"
              />
            </ElSelect>
            <ElSelect
              :aria-label="$t(field.label)"
              :disabled="!canControl('query')"
              v-else-if="field.type === 'category'"
              v-model="filters[field.key] as any"
              clearable
              :placeholder="$t('pc.system.common.select', { field: $t(field.label) })"
              style="width: 160px"
              @focus="handleFilterFocus"
              @blur="scheduleFilterSearch"
              @change="markFilterChanged(true)"
            >
              <ElOption :value="0" :label="$t('system.category.permission')" /><ElOption
                :value="1"
                :label="$t('system.category.jwt')"
              />
            </ElSelect>
            <ElSelect
              :aria-label="$t(field.label)"
              :disabled="!canControl('query')"
              v-else-if="field.type === 'enabled'"
              :placeholder="$t(field.label)"
              v-model="filters[field.key] as any"
              clearable
              style="width: 160px"
              @focus="handleFilterFocus"
              @blur="scheduleFilterSearch"
              @change="markFilterChanged(true)"
            >
              <ElOption :value="true" :label="$t('system.enabled.yes')" /><ElOption
                :value="false"
                :label="$t('system.enabled.no')"
              />
            </ElSelect>
            <MultiValueFilter
              v-else-if="multiFields.has(field.key)"
              :value="String(filters[field.key] ?? '')"
              :label="$t(field.label)"
              :placeholder="$t('pc.system.common.enter', { field: $t(field.label) })"
              :uppercase="field.key === 'code' || field.key === 'action_code'"
              :disabled="!canControl('query')"
              :suggest="(q, accept) => fetchFilterSuggestions(field, q, accept)"
              @remove-history="(value) => removeFilterHistory(field.key, value)"
              @focus="handleFilterFocus"
              @blur="scheduleFilterSearch"
              @change="
                (value) => {
                  filters[field.key] = value
                  if (field.key === 'group' && value) {
                    delete filters.group_exact
                    delete filters.groups_exact
                  }
                  markFilterChanged(true)
                }
              "
            />
            <ElAutocomplete
              :aria-label="$t(field.label)"
              :disabled="!canControl('query')"
              v-else
              v-model="filters[field.key] as string"
              clearable
              :placeholder="$t('pc.system.common.enter', { field: $t(field.label) })"
              popper-class="system-filter-autocomplete"
              :fetch-suggestions="
                (query: string, callback: any) => fetchFilterSuggestions(field, query, callback)
              "
              :trigger-on-focus="true"
              @input="markFilterChanged()"
              @focus="handleFilterFocus"
              @blur="scheduleFilterSearch"
              @select="markFilterChanged(true)"
              @keyup.enter="search"
            >
              <template #default="{ item }">
                <div v-if="item.groupStart" class="filter-suggestion-group">
                  {{ $t(`system.suggestions.${item.source}`) }}
                </div>
                <div class="filter-suggestion-row">
                  <span class="filter-suggestion-value">
                    <span
                      v-for="(segment, index) in suggestionSegments(item.value, field.key)"
                      :key="index"
                      :class="{ 'filter-suggestion-match': segment.matched }"
                      >{{ segment.text }}</span
                    >
                  </span>
                  <button
                    v-if="item.source === 'history'"
                    class="filter-history-remove"
                    type="button"
                    :aria-label="$t('pc.system.suggestions.removeHistory', { value: item.value })"
                    @mousedown.prevent.stop
                    @click.prevent.stop="removeFilterHistory(field.key, item.value)"
                  >
                    <ArtSvgIcon icon="lucide:x" />
                  </button>
                </div>
              </template>
            </ElAutocomplete>
          </ElFormItem>
        </div>
        <div class="management-search-actions">
          <ElButton v-if="canControl('reset-query')" @click="reset">
            {{ buttonLabel('reset-query', 'system.common.reset') }}
          </ElButton>
          <ElButton
            v-if="canControl('query')"
            type="primary"
            native-type="submit"
            :aria-busy="loading"
            :loading="loading"
          >
            {{ buttonLabel('query', 'pc.system.common.search') }}
          </ElButton>
          <ElButton
            v-if="allowed('read') && config.filters.length > 3"
            link
            type="primary"
            class="management-search-toggle"
            :aria-expanded="searchExpanded"
            @click="searchExpanded = !searchExpanded"
          >
            {{ $t(searchExpanded ? 'system.common.less' : 'system.common.more') }}
            <ArtSvgIcon
              class="ml-1 management-search-toggle-icon"
              :class="{ 'is-expanded': searchExpanded }"
              icon="lucide:chevron-down"
            />
          </ElButton>
        </div>
      </ElForm>
    </ElCard>

    <ActionGroupDialog
      v-model:open="groupDialogOpen"
      :original-word="editingGroup"
      scope="admin"
      :existing-words="permissionGroups.map((group) => group.name)"
      @saved="permissionGroupSaved"
    />
    <div
      v-if="allowed('read')"
      class="management-results"
      :class="{ 'with-group-nav': resource === 'action' }"
    >
      <ActionGroupNav
        v-if="resource === 'action'"
        :groups="permissionGroups"
        :selected="selectedExactGroups"
        :total="permissionGroups.reduce((n, g) => n + g.count, 0)"
        editable
        :show-edit="canControl('edit-group')"
        :show-create="canControl('create-group')"
        :show-delete="canControl('delete-group')"
        :allow-reorder="canControl('reorder-groups')"
        :loading="groupsLoading"
        :query-enabled="canControl('query')"
        @select="selectPermissionGroup"
        @create="createPermissionGroup"
        @edit="editPermissionGroup"
        @remove="removePermissionGroup"
      />
      <ElCard shadow="never" class="management-section">
        <div class="toolbar">
          <div class="toolbar-actions">
            <ElButton v-if="allowed('create')" type="primary" @click="openEditor()">
              <ArtSvgIcon icon="lucide:plus" class="mr-1" />
              {{ buttonLabel('create', 'pc.system.common.create') }}
            </ElButton>
            <ElButton
              v-if="
                canControl('delete-selected') &&
                selected.length &&
                (view === 'cards' || showSelectionColumn)
              "
              type="danger"
              plain
              :disabled="loading"
              @click="
                confirmRemove(
                  selected.map((item) => item.id),
                  'delete-selected'
                )
              "
            >
              {{ buttonLabel('delete-selected', 'pc.system.common.deleteSelected') }}
            </ElButton>
          </div>
          <div class="toolbar-right">
            <div
              v-if="resource !== 'user'"
              class="result-caption"
              data-testid="management-result-caption"
            >
              <ElSegmented
                v-model="view"
                :options="viewOptions"
                :aria-label="$t('pc.system-insights.resultView')"
                class="management-view-switch"
                data-testid="management-view-switch"
              >
                <template #default="{ item }">
                  <span :data-testid="`management-view-${item.value}`" class="management-view-label">
                    <ArtSvgIcon :icon="item.icon" aria-hidden="true" />
                    {{ item.label }}
                  </span>
                </template>
              </ElSegmented>
            </div>
            <ResultToolbar
              v-model:size="tableSize"
              v-model:visible="visibleColumns"
              v-model:bordered="tableBordered"
              v-model:striped="tableStriped"
              v-model:sticky="tableSticky"
              :fullscreen="fullscreen"
              :columns="columnOptions"
              :can-refresh="view === 'cards' || canControl('refresh')"
              :refresh-label="view === 'cards'
                ? $t('system.common.refresh')
                : buttonLabel('refresh', 'system.common.refresh')"
              :loading="loading"
              :table-controls="view !== 'cards'"
              @refresh="refreshFromToolbar"
              @fullscreen="toggleFullscreen"
            />
          </div>
        </div>
        <ElAlert
          v-if="loadError"
          data-testid="management-load-error"
          :title="$t('pc.system-insights.loadError')"
          type="error"
          :closable="false"
          ><ElButton @click="load">{{ $t('pc.system-insights.retry') }}</ElButton></ElAlert
        >
        <ResourceCards
          v-else-if="view === 'cards'"
          :resource="resource"
          :records="rows as unknown as AdminRecord[]"
          :loading="loading"
          :selected="selected.map((row) => row.id)"
          :can-edit="allowed('update')"
          :can-delete="allowed('delete')"
          :can-detail="canDetail"
          :can-edit-record="manageable"
          :can-delete-record="canRemoveRecord"
          :can-select-record="canSelectRecord"
          @select="toggleSelection"
          @select-all="(checked) => selectRows(checked ? rows : [])"
          @detail="openDetail"
          @edit="(record) => openEditor(record as unknown as SystemRecord)"
          @delete="confirmRemove([$event])"
          ><template v-if="resource === 'user'" #actions="{ record }">
            <ElButton
              v-if="canControl('reset-password') && manageable(record)"
              size="small"
              @click="openPasswordReset(record as any)"
              >{{ $t('gate.resetAccount') }}</ElButton
            >
            <ElButton
              v-if="canResetAuthenticator && manageable(record)"
              size="small"
              @click="resetFactor(record as any)"
              >{{ $t('gate.resetFactor') }}</ElButton
            >
          </template></ResourceCards
        >
        <div v-else v-skeleton="loading && rows.length > 0" :aria-busy="loading">
          <ElTable
            ref="resultsTable"
            data-testid="management-table"
            :data="loading && !rows.length ? skeletonRows : rows"
            :border="tableBordered"
            :stripe="tableStriped"
            :size="tableSize"
            style="width: 100%"
            :max-height="
              tableSticky ? (fullscreen ? 'calc(100vh - 170px)' : 'calc(100vh - 345px)') : undefined
            "
            @selection-change="(items: any[]) => selectRows(items.filter((row) => !isSkeletonRow(row)))"
          >
            <ElTableColumn
              v-if="showSelectionColumn"
              type="selection"
              width="48"
              fixed="left"
              :selectable="(row: any) => !isSkeletonRow(row) && canSelectRecord(row)"
            />
            <ElTableColumn
              v-for="column in columns"
              :key="column.key"
              :prop="column.key"
              :label="$t(column.label)"
              :width="column.width"
              :min-width="column.minWidth"
              :show-overflow-tooltip="false"
            >
              <template #default="{ row }">
                <ElSkeleton v-if="isSkeletonRow(row)" animated>
                  <template #template>
                    <ElSkeletonItem
                      v-if="['status', 'category', 'boolean'].includes(column.format || '')"
                      variant="rect"
                      style="width: 56px; height: 22px; border-radius: 4px"
                    />
                    <ElSkeletonItem
                      v-else-if="column.format === 'date'"
                      variant="text"
                      style="width: 132px; height: 14px"
                    />
                    <ElSkeletonItem v-else variant="text" style="width: 72%; height: 14px" />
                  </template>
                </ElSkeleton>
                <PermissionResultCell
                  v-else-if="
                    resource === 'action' && ['resource', 'menu', 'button'].includes(column.key)
                  "
                  :config="row.config"
                  :field="column.key"
                  :can-detail="canDetail"
                  @detail="openDetail(row, column.key)"
                />
                <span v-else-if="view === 'matrix' && ['menu', 'button'].includes(column.key)"
                  ><ElTag v-if="String(row[column.key] ?? '').trim()" type="success" class="cell-pill"
                    >{{ $t('pc.system-insights.configured') }} ({{
                      String(row[column.key]).split(/\r?\n/).filter(Boolean).length
                    }})</ElTag
                  ><span v-else>{{ $t('pc.system-insights.notConfigured') }}</span></span
                >
                <span v-else-if="column.format === 'date'" class="cell-date">{{
                  column.key === 'last_logged_in_at' && !cell(row, column)
                    ? $t('pc.system-insights.neverLoggedIn')
                    : formatDate(cell(row, column))
                }}</span>
                <ElTag
                  v-else-if="column.format === 'status'"
                  class="cell-pill"
                  :type="statusType(row.status)"
                  >{{ statusLabel(row.status) }}</ElTag
                >
                <ElTag
                  v-else-if="column.format === 'category'"
                  class="cell-pill"
                  :type="row.category === 0 ? 'primary' : 'success'"
                  >{{
                    $t(row.category === 0 ? 'system.category.permission' : 'system.category.jwt')
                  }}</ElTag
                >
                <ElTag
                  v-else-if="column.format === 'boolean'"
                  class="cell-pill"
                  :type="cell(row, column) ? 'success' : 'info'"
                  >{{ $t(cell(row, column) ? 'system.enabled.yes' : 'system.enabled.no') }}</ElTag
                >
                <RouterLink
                  v-else-if="column.format === 'role' && row.role"
                  class="text-theme"
                  :to="{ name: 'SystemRole', query: { word: row.role.word } }"
                  >{{ row.role.name }}</RouterLink
                >
                <span v-else-if="column.format === 'role'">-</span>
                <div v-else-if="column.format === 'users'" class="tag-list"
                  ><span>{{
                    $t('pc.system-members.count', {
                      count: row.member_count ?? row.users?.length ?? 0
                    })
                  }}</span
                  ><RouterLink
                    v-for="user in row.users"
                    :key="user.id"
                    :to="{ name: 'SystemUser', query: { username: user.username } }"
                    ><ElTag size="small">{{ user.username }}</ElTag></RouterLink
                  ></div
                >
                <details v-else-if="column.format === 'json'" class="json-cell">
                  <summary>{{ jsonPreview(cell(row, column)) }}</summary>
                  <pre>{{ formatJson(cell(row, column)) }}</pre>
                </details>
                <div v-else-if="column.format === 'actions'" class="tag-list">
                  <RouterLink
                    v-for="item in listValues(cell(row, column))"
                    :key="item"
                    :to="{
                      name: 'SystemAction',
                      query: { code: listValues(cell(row, column)).join(',') }
                    }"
                  >
                    <ElTag size="small" type="primary">{{ catalogLabel('actions', item) }}</ElTag>
                  </RouterLink>
                  <span v-if="!listValues(cell(row, column)).length">-</span>
                </div>
                <div
                  v-else-if="column.format === 'tags' || column.format === 'rules'"
                  class="tag-list"
                  ><ElTag
                    v-for="item in listValues(cell(row, column))"
                    :key="item"
                    size="small"
                    effect="plain"
                    :type="column.format === 'rules' ? resourceRuleType(item, row.category) : 'info'"
                    >{{ item }}</ElTag
                  ><span v-if="!listValues(cell(row, column)).length">-</span></div
                >
                <span
                  v-else-if="singleLineColumnKeys.has(column.key)"
                  class="cell-single-line"
                  :title="String(cell(row, column) ?? '')"
                  >{{ cell(row, column) ?? '-' }}</span
                >
                <span v-else>{{ cell(row, column) ?? '-' }}</span>
              </template>
            </ElTableColumn>
            <ElTableColumn
              :label="$t('system.common.operations')"
              :width="operationColumnWidth"
              fixed="right"
            >
              <template #default="{ row }">
                <div v-if="isSkeletonRow(row)" class="row-actions" aria-hidden="true">
                  <ElSkeleton animated style="display: contents">
                    <template #template>
                      <ElSkeletonItem variant="text" style="width: 36px; height: 14px" />
                      <ElSkeletonItem variant="text" style="width: 36px; height: 14px" />
                      <ElSkeletonItem variant="text" style="width: 36px; height: 14px" />
                    </template>
                  </ElSkeleton>
                </div>
                <div v-else class="row-actions" :data-record-id="row.id">
                  <ElButton v-if="canDetail" link type="primary" size="small" @click="openDetail(row)">{{
                    buttonLabel('view-detail', 'pc.system-insights.details')
                  }}</ElButton>
                  <ElButton
                    v-if="
                      props.resource === 'user' &&
                      row.status === 0 &&
                      canControl('approve') &&
                      manageable(row)
                    "
                    link
                    type="primary"
                    size="small"
                    @click="approve(row)"
                    >{{ buttonLabel('approve', 'system.user.approve') }}</ElButton
                  >
                  <ElButton
                    v-if="allowed('update') && manageable(row)"
                    link
                    type="primary"
                    size="small"
                    @click="openEditor(row)"
                    >{{ buttonLabel('edit', 'system.common.edit') }}</ElButton
                  >
                  <ElButton
                    v-if="
                      props.resource === 'user' &&
                      row.status === 1 &&
                      canControl('lock') &&
                      manageable(row)
                    "
                    link
                    type="primary"
                    size="small"
                    @click="lock(row)"
                    >{{ buttonLabel('lock', 'system.user.lock') }}</ElButton
                  >
                  <ElPopconfirm
                    v-if="
                      props.resource === 'user' &&
                      row.status === 2 &&
                      canControl('unlock') &&
                      manageable(row)
                    "
                    role="dialog"
                    placement="top"
                    hide-icon
                    :hide-after="0"
                    :width="240"
                    :title="$t('pc.system.confirm.unlock', { name: row.username })"
                    :confirm-button-text="elementText('el.messagebox.confirm')"
                    :cancel-button-text="$t('system.common.cancel')"
                    cancel-button-type="default"
                    @confirm="unlock(row)"
                  >
                    <template #reference>
                      <ElButton link type="primary" size="small">
                        {{ buttonLabel('unlock', 'system.user.unlock') }}
                      </ElButton>
                    </template>
                  </ElPopconfirm>
                  <ElButton
                    v-if="resource === 'user' && canControl('reset-password') && manageable(row)"
                    link
                    type="primary"
                    size="small"
                    @click="openPasswordReset(row)"
                    >{{ buttonLabel('reset-password', 'gate.resetAccount') }}</ElButton
                  >
                  <ElButton
                    v-if="canResetAuthenticator && manageable(row)"
                    link
                    type="primary"
                    size="small"
                    @click="resetFactor(row)"
                    >{{ buttonLabel('reset-totp', 'gate.resetFactor') }}</ElButton
                  >
                  <ElPopconfirm
                    v-if="canRemoveRecord(row)"
                    role="dialog"
                    placement="top"
                    hide-icon
                    :hide-after="0"
                    :width="240"
                    :title="$t('pc.system.confirm.delete', { name: recordName(row) })"
                    :confirm-button-text="elementText('el.messagebox.confirm')"
                    :cancel-button-text="$t('system.common.cancel')"
                    cancel-button-type="default"
                    @confirm="remove([row.id], 'delete')"
                  >
                    <template #reference>
                      <ElButton link type="danger" size="small">
                        {{ buttonLabel('delete', 'system.common.delete') }}
                      </ElButton>
                    </template>
                  </ElPopconfirm>
                </div>
              </template>
            </ElTableColumn>
          </ElTable>
        </div>
        <div v-if="!loadError" class="pagination"
          ><ElPagination
            v-model:current-page="page.current"
            v-model:page-size="page.size"
            :total="page.total"
            :page-sizes="[10, 20, 50, 100]"
            layout="total, prev, pager, next, sizes"
            @change="handlePaginationChange"
        /></div>
      </ElCard>
    </div>

    <ElDialog
      :model-value="!!reviewTarget"
      :title="$t('pc.system.user.review')"
      width="min(520px, calc(100vw - 24px))"
      :show-close="!reviewBusy"
      :close-on-press-escape="!reviewBusy"
      :close-on-click-modal="!reviewBusy"
      @close="reviewTarget = undefined"
    >
      <ElForm class="management-dialog-form" label-width="30%" @submit.prevent="submitReview">
        <ElFormItem :label="$t('pc.system.user.entity')">
          {{ reviewTarget?.username }}
        </ElFormItem>
        <ElFormItem :label="$t('pc.system.user.decision')">
          <ElSelect v-model="reviewDecision" @change="reviewError = ''">
            <ElOption value="approve" :label="buttonLabel('approve', 'system.user.approve')" />
            <ElOption value="reject" :label="$t('system.user.reject')" />
          </ElSelect>
        </ElFormItem>
        <ElFormItem
          v-if="reviewDecision === 'reject'"
          :label="$t('pc.system.user.reason')"
          :class="{ 'management-form-warning': reviewError }"
          required
        >
          <ElInput
            v-model="reason"
            type="textarea"
            :autosize="{ minRows: 3, maxRows: 6 }"
            :placeholder="$t('pc.system.user.rejectionPlaceholder')"
            @input="reviewError = ''"
          />
          <div v-if="reviewError" class="management-validation-warning" role="alert">
            {{ reviewError }}
          </div>
        </ElFormItem>
      </ElForm>
      <template #footer>
        <ElButton :disabled="reviewBusy" @click="reviewTarget = undefined">
          {{ $t('system.common.cancel') }}
        </ElButton>
        <ElButton type="primary" :loading="reviewBusy" @click="submitReview">
          {{ elementText('el.messagebox.confirm') }}
        </ElButton>
      </template>
    </ElDialog>
    <ElDialog
      :model-value="!!lockTarget"
      :title="$t('pc.system.user.lockTitle', { name: lockTarget?.username || '' })"
      width="min(520px, calc(100vw - 24px))"
      :show-close="!lockBusy"
      :close-on-press-escape="!lockBusy"
      :close-on-click-modal="!lockBusy"
      @close="lockTarget = undefined"
    >
      <ElForm class="management-dialog-form" label-width="30%" @submit.prevent="submitLock">
        <ElFormItem :label="$t('pc.system.user.lockType')" required>
          <ElSelect v-model="lockMode" :aria-label="$t('gate.lockMode')" @change="lockError = ''">
            <ElOption value="until" :label="$t('gate.until')" />
            <ElOption value="permanent" :label="$t('gate.permanent')" />
          </ElSelect>
        </ElFormItem>
        <ElFormItem
          v-if="lockMode === 'until'"
          :label="$t('pc.system.user.lockedUntil')"
          :class="{ 'management-form-warning': lockError }"
          required
        >
          <ElDatePicker
            v-model="lockDate"
            type="datetime"
            value-format="YYYY-MM-DD HH:mm:ss"
            format="YYYY-MM-DD HH:mm:ss"
            :aria-label="$t('gate.until')"
            :disabled-date="disablePastLockDate"
            @change="lockError = ''"
          />
          <div v-if="lockError" class="management-validation-warning" role="alert">
            {{ lockError }}
          </div>
        </ElFormItem>
      </ElForm>
      <template #footer>
        <ElButton :disabled="lockBusy" @click="lockTarget = undefined">
          {{ $t('system.common.cancel') }}
        </ElButton>
        <ElButton type="primary" :loading="lockBusy" @click="submitLock">
          {{ elementText('el.messagebox.confirm') }}
        </ElButton>
      </template>
    </ElDialog>
    <ElDialog
      :model-value="!!resetTarget"
      :title="buttonLabel('reset-password', 'gate.resetAccount')"
      width="min(520px, calc(100vw - 24px))"
      :show-close="!resetBusy"
      :close-on-press-escape="!resetBusy"
      :close-on-click-modal="!resetBusy"
      @close="closePasswordReset"
    >
      <div v-if="resetTarget" class="management-dialog-account">
        <ElAvatar :size="32">{{ resetTarget.username.slice(0, 1).toUpperCase() }}</ElAvatar>
        <div class="management-dialog-identity">
          <strong>{{ resetTarget.username }}</strong>
          <div v-if="'code' in resetTarget">{{ resetTarget.code }}</div>
        </div>
        <ElTag v-if="'status' in resetTarget" :type="statusType(Number(resetTarget.status))">
          {{ statusLabel(Number(resetTarget.status)) }}
        </ElTag>
      </div>
      <ElForm class="management-dialog-form" label-width="30%" @submit.prevent="submitReset">
        <ElFormItem :label="$t('pc.system.fields.newPassword')" :error="resetPasswordError" required>
          <ElInput
            v-model="newPassword"
            type="password"
            show-password
            autocomplete="new-password"
            :disabled="resetBusy"
            @keyup.enter.prevent="submitReset"
          />
        </ElFormItem>
        <ElFormItem :label="$t('gate.confirmNew')" :error="resetConfirmationError" required>
          <ElInput
            v-model="confirmation"
            type="password"
            show-password
            autocomplete="new-password"
            :disabled="resetBusy"
            @keyup.enter.prevent="submitReset"
          />
        </ElFormItem>
      </ElForm>
      <ElAlert :title="$t('pc.system.user.resetConsequence')" type="info" :closable="false" show-icon />
      <template #footer>
        <ElButton :disabled="resetBusy" @click="closePasswordReset">
          {{ $t('system.common.cancel') }}
        </ElButton>
        <ElButton type="primary" :loading="resetBusy" @click="submitReset">
          {{ $t('gate.confirmReset') }}
        </ElButton>
      </template>
    </ElDialog>
    <RecordDetail
      v-if="detailRecord && !dialog.open"
      :resource="resource"
      :entity="entity"
      :size="drawerSize"
      :record="detailRecord"
      :focus-field="detailFocusField"
      :can-edit="allowed('update') && manageable(detailRecord)"
      :can-reset-authenticator="canResetAuthenticator && manageable(detailRecord)"
      :edit-label="buttonLabel('edit', 'system.common.edit')"
      :reset-authenticator-label="buttonLabel('reset-totp', 'gate.resetFactor')"
      @close="detailRecord = undefined"
      @edit="(record) => openEditor(record as unknown as SystemRecord)"
      @reset-authenticator="(record) => resetFactor({ id: record.id, username: String(record.username) })"
    />
    <ManagementDrawer
      v-if="!detailRecord"
      v-model:open="dialog.open"
      :entity="entity"
      :record-id="dialog.record?.id"
      :mode="dialog.record ? 'edit' : 'create'"
      :busy="saving"
      :before-close="beforeCloseEditor"
      :title="editorTitle"
      :size="desktopOptions.fullscreenForms && editorMaximized ? '100%' : drawerSize"
    >
      <template v-if="editingPermissionWord !== undefined" #description>
        <span>{{ $t('system.fields.word') }}</span>
        <code data-testid="action-editing-word">{{ editingPermissionWord }}</code>
      </template>
      <template v-if="desktopOptions.fullscreenForms" #controls>
        <ElButton
          text
          :aria-pressed="editorMaximized"
          :aria-label="$t('system.table.fullscreen')"
          @click="editorMaximized = !editorMaximized"
        >
          <ArtSvgIcon :icon="editorMaximized ? 'lucide:minimize' : 'lucide:maximize'" />
        </ElButton>
      </template>
      <ElForm ref="formRef" data-testid="management-editor" :model="form" label-position="top">
        <h3 v-if="resource !== 'action'" class="management-editor-heading">
          {{ $t('pc.system-editor.basic') }}
        </h3>
        <ActionEditor
          v-if="resource === 'action'"
          :key="dialog.record?.id ?? 'new'"
          v-model:word="form.word"
          v-model:names="form.names"
          v-model:group="form.group"
          v-model:config="form.config"
          :record-id="dialog.record?.id"
          :record-scope="(dialog.record as any)?.scope"
          :groups="editorGroups"
          :disabled="saving || editorLoading"
          @validity="editorProblem = $event"
          @edit-existing="openEditor"
        />
        <ElAlert
          v-if="
            editorProblem &&
            !['action-editor.catalogError', 'action-editor.catalogLoading'].includes(editorProblem)
          "
          type="error"
          :title="$t(editorProblem)"
          :closable="false"
        />
        <ElFormItem
          v-for="field in editorFields"
          :key="field.key"
          :label="$t(field.label)"
          :for="field.type === 'switch' ? 'management-switch-' + field.key : undefined"
          :prop="field.key"
          :error="fieldErrors[field.key]"
          :rules="fieldRules(field)"
        >
          <template #error="{ error }">
            <div class="el-form-item__error" role="alert">{{ error }}</div>
          </template>
          <ElInput
            v-if="field.type === 'input'"
            v-model="form[field.key]"
            :aria-label="$t(field.label)"
            @input="delete fieldErrors[field.key]"
          />
          <ElInput
            v-else-if="field.type === 'password'"
            v-model="form[field.key]"
            type="password"
            show-password
            :placeholder="dialog.record ? $t('system.user.keepPassword') : ''"
          />
          <RuleListEditor
            v-else-if="resource === 'whitelist' && field.key === 'resource'"
            v-model="form[field.key]"
            :label="$t(field.label)"
          />
          <ElInput
            v-else-if="field.type === 'textarea' || field.type === 'json'"
            :aria-label="$t(field.label)"
            v-model="form[field.key]"
            type="textarea"
            :class="{ 'json-editor': field.type === 'json' }"
            :rows="field.type === 'json' ? 8 : 4"
          />
          <ManagementSwitch
            v-else-if="field.type === 'switch'"
            :id="'management-switch-' + field.key"
            v-model="form[field.key]"
            :label="$t(field.label)"
            :disabled="saving"
          />
          <ElRadioGroup v-else-if="field.type === 'category'" v-model="form[field.key]"
            ><ElRadio :value="0">{{ $t('system.category.permission') }}</ElRadio
            ><ElRadio :value="1">{{ $t('system.category.jwt') }}</ElRadio></ElRadioGroup
          >
          <ElSelect
            v-else-if="field.type === 'role'"
            v-model="form[field.key]"
            clearable
            filterable
            remote
            :remote-method="searchRoles"
            @visible-change="$event && searchRoles()"
            class="w-full"
            ><ElOption
              v-for="role in relation.roles"
              :key="role.id"
              :value="role.id"
              :label="`${role.name} · ${role.word}`"
          /></ElSelect>
          <PermissionAssignment
            v-else-if="field.type === 'actions'"
            :value="form.action_codes ?? []"
            v-model:bindings="form.action_bindings"
            :disabled="saving"
            @validity="editorProblem = $event"
          />
          <div
            v-else-if="field.type === 'users' && dialog.record"
            data-testid="group-member-editor"
            class="w-full"
            ><GroupMembers
              :id="dialog.record.id"
              :removed="memberRemoved"
              :editable="canRemoveGroupMembers"
              hide-heading
              @remove="
                (member) =>
                  (memberRemoved = memberRemoved.includes(member.id)
                    ? memberRemoved.filter((id) => id !== member.id)
                    : [...memberRemoved, member.id])
              " />
            <p v-if="memberAdded.length || memberRemoved.length" class="member-changes" role="status">
              {{
                $t('pc.system-members.changes', {
                  added: memberAdded.length,
                  removed: memberRemoved.length
                })
              }}
            </p>
            <AssociationEditor
              v-if="canAddGroupMembers"
              :model-value="memberAdded"
              resource="user"
              :exclude-group="dialog.record.id"
              @update:model-value="memberAdded = $event.map(Number)"
          /></div>
          <AssociationEditor
            v-else-if="field.type === 'users'"
            v-model="form[field.key]"
            resource="user"
          />
        </ElFormItem>
      </ElForm>
      <template #footer>
        <ElButton :disabled="saving" @click="cancelEditor">
          {{ $t(dialog.record ? 'pc.system-editor.cancelEdit' : 'system.common.cancel') }}
        </ElButton>
        <span v-if="editorDirty" class="management-editor-dirty">{{ $t('pc.system-editor.unsaved') }}</span>
        <ElButton
          v-if="allowed(dialog.record ? 'update' : 'create')"
          data-testid="management-save"
          type="primary"
          :aria-busy="saving || editorPreparing"
          :disabled="editorPreparing"
          :loading="saving"
          @click="save"
        >
          <ArtSvgIcon :icon="dialog.record ? 'lucide:check' : 'lucide:plus'" class="mr-1" />
          {{ dialog.record ? $t('system.common.save') : $t('pc.system.common.createTitle', { entity }) }}
        </ElButton>
      </template>
    </ManagementDrawer>
  </div>
</template>

<style scoped>
  .management-search {
    display: flex;
    gap: 16px;
    align-items: flex-start;
  }

  .management-search-fields {
    display: flex;
    flex: 1;
    flex-wrap: wrap;
    gap: 12px 8px;
    min-width: 0;
  }

  .management-search-fields :deep(.el-form-item) {
    max-width: 100%;
    margin: 0;
  }

  .management-search-fields :deep(.el-autocomplete) {
    width: 208px;
    max-width: 100%;
  }

  .management-search-actions,
  .toolbar-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }

  .management-search-actions {
    flex-shrink: 0;
    justify-content: flex-end;
  }

  .management-search-actions :deep(.el-button + .el-button),
  .toolbar-actions :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .management-search-toggle {
    min-height: var(--el-component-custom-height, 36px);
    padding-inline: 8px;
  }

  .management-search-toggle-icon {
    display: inline-flex;
    transition: transform 0.2s ease;
  }

  .management-search-toggle-icon.is-expanded {
    transform: rotate(180deg);
  }

  .toolbar-right {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
    margin-left: auto;
  }

  .result-caption {
    display: flex;
    align-items: center;
  }

  .management-view-switch {
    --el-segmented-item-selected-color: var(--art-primary-text, var(--el-color-primary));
    --el-segmented-item-selected-bg-color: var(--el-bg-color);
  }

  .management-view-label {
    display: inline-flex;
    gap: 6px;
    align-items: center;
  }

  .management-section :deep(.el-card__body) {
    padding: 18px;
  }

  .toolbar {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 16px;
  }

  .toolbar :deep(.result-toolbar) {
    margin-left: auto;
  }

  .management-results {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
    align-items: start;
  }

  .management-results.with-group-nav {
    grid-template-columns: 190px minmax(0, 1fr);
  }

  @media (max-width: 1000px) {
    .management-search {
      flex-direction: column;
      align-items: stretch;
    }

    .management-results.with-group-nav {
      grid-template-columns: 160px minmax(0, 1fr);
    }
  }

  @media (max-width: 700px) {
    .management-results.with-group-nav {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .tag-list {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .row-actions {
    display: inline-flex;
    gap: 8px;
    align-items: center;
    width: max-content;
    white-space: nowrap;
  }

  .cell-single-line {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .cell-date {
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  .cell-pill {
    white-space: nowrap;
  }

  .row-actions :deep(.el-button + .el-button) {
    margin-left: 0;
  }

  .management-dialog-form :deep(.el-date-editor) {
    width: 100%;
  }

  .management-dialog-account {
    display: flex;
    gap: 12px;
    align-items: center;
    padding: 12px;
    margin-bottom: 16px;
    background: var(--el-fill-color-light);
    border: 1px solid var(--el-border-color);
    border-radius: var(--el-border-radius-base);
  }

  .management-dialog-identity {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .management-dialog-identity div {
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .management-form-warning :deep(.el-input__wrapper),
  .management-form-warning :deep(.el-textarea__inner) {
    box-shadow: 0 0 0 1px var(--el-color-warning) inset;
  }

  .management-validation-warning {
    margin-top: 4px;
    font-size: 12px;
    line-height: 1.4;
    color: var(--el-color-warning);
  }

  .management-editor-heading {
    margin: 0 0 22px;
    font-size: 15px;
    font-weight: 600;
  }

  .management-editor-dirty {
    margin-inline-start: auto;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .member-changes {
    margin-block: 12px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .json-cell {
    margin: 0;
    font: 12px/1.5 monospace;

    summary {
      overflow: hidden;
      color: var(--art-primary-text, var(--el-color-primary));
      text-overflow: ellipsis;
      white-space: nowrap;
      cursor: pointer;
    }

    pre {
      max-height: 240px;
      padding: 10px;
      margin: 8px 0 0;
      overflow: auto;
      overflow-wrap: anywhere;
      white-space: pre-wrap;
      background: var(--el-fill-color-light);
      border-radius: 6px;
    }
  }

  .filter-suggestion-row {
    display: flex;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
    min-height: 34px;
  }

  .filter-suggestion-value {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .filter-suggestion-group {
    padding: 7px 12px 5px;
    margin: 0 -20px 2px;
    font-size: 12px;
    font-weight: 600;
    line-height: 1;
    color: var(--el-text-color-secondary);
    background: var(--el-fill-color-lighter);
  }

  .filter-suggestion-match {
    font-weight: 700;
    color: var(--art-primary-text, var(--el-color-primary));
  }

  .filter-history-remove {
    display: grid;
    flex: 0 0 auto;
    place-items: center;
    width: 24px;
    height: 24px;
    padding: 0;
    color: var(--el-text-color-secondary);
    cursor: pointer;
    background: transparent;
    border: 0;
    border-radius: 5px;

    &:hover {
      color: var(--el-color-danger);
      background: var(--el-fill-color);
    }
  }

  :global(.system-filter-autocomplete .el-autocomplete-suggestion__wrap) {
    padding: 6px;
  }

  :global(.system-filter-autocomplete li) {
    padding: 0 14px;
    border-radius: 6px;
  }

  .pagination {
    display: flex;
    justify-content: flex-end;
    padding-top: 18px;
  }

  :deep(.el-table th .cell) {
    white-space: nowrap;
    overflow-wrap: normal;
  }

  :deep(.el-table td .cell) {
    overflow-wrap: anywhere;
    white-space: normal;
  }

  :deep(.json-editor textarea) {
    max-height: 240px;
    overflow: auto;
  }

  .fullscreen-card {
    box-sizing: border-box;
    height: 100vh;
    padding: 16px;
    background: var(--el-bg-color);

    overflow: auto;
  }
</style>
