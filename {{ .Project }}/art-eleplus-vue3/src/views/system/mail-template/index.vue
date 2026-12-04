<script setup lang="ts">
  import TestSend from './TestSend.vue'
  import SourceEditor from './source-editor.vue'
  import MailComparison from './MailComparison.vue'
  import ResultToolbar from '../components/ResultToolbar.vue'
  import { hasTemplateDifferences } from './comparison'
  import { ElMessageBox } from 'element-plus'
  import type {
    MailCategory,
    MailLocale,
    MailTemplate,
    MailTemplatePage,
    MailTemplateSummary,
    MailVersion
  } from '@/api/mail-template'
  import {
    createMailTemplate,
    deleteMailTemplate,
    discardMailTemplateDraft,
    getMailTemplate,
    getMailVersion,
    listMailTemplates,
    listMailVersions,
    publishMailTemplate,
    updateMailTemplate
  } from '@/api/mail-template'
  import {
    cleanContent,
    emptyContent,
    firstTranslationError,
    mailLocales,
    previewDocument,
    renderSubject,
    templateIDPattern
  } from './content'
  import { usePermissions } from '@/composables/use-permissions'
  import { adminDate } from '@/utils/admin/model'
  import { useAdminTimezone, useDefaultPageSize } from '@/utils/admin/preferences'
  import { onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'
  import { $t } from '@/locales'

  const t = (key: string, values: Record<string, string | number> = {}) =>
    $t('mailTemplate.' + key, values)
  const { hasButton } = usePermissions()
  const can = (key: string) =>
    hasButton('admin:btn:system:mail-template:' + key, '/system/mail-template')
  const categories: MailCategory[] = ['verification', 'confirmation', 'security', 'notification']
  const router = useRouter(),
    route = useRoute(),
    zone = useAdminTimezone()
  const id = computed(() => Number(route.query.template) || 0)
  const q = ref(''),
    category = ref<MailCategory>(),
    page = ref(1),
    size = useDefaultPageSize()
  const results = ref<MailTemplatePage>(),
    record = ref<MailTemplate>(),
    baseline = ref('')
  const listWrap = ref<HTMLElement>()
  const fullscreen = ref(false)
  const tableSize = ref<'small' | 'default' | 'large'>('default')
  const bordered = ref(true)
  const striped = ref(true)
  const sticky = ref(false)
  const columnKeys = [
    'templateID',
    'name',
    'category',
    'status',
    'version',
    'updatedAt',
    'operation'
  ]
  const visibleColumns = ref([...columnKeys])
  const columns = computed(() => columnKeys.map((key) => ({ key, title: t(key) })))
  const pageSizes = computed(() =>
    [...new Set([10, 20, 50, 100, size.value])].sort((a, b) => a - b)
  )
  const loading = ref(false),
    busy = ref(false),
    error = ref(''),
    tab = ref('content'),
    locale = ref<MailLocale>('zh-CN')
  const navigationIds = ref<number[]>([])
  const navigationLoading = ref(false)
  const navigationError = ref('')
  const navigationIndex = computed(() => navigationIds.value.indexOf(id.value))
  const previousId = computed(() => navigationIds.value[navigationIndex.value - 1])
  const nextId = computed(() =>
    navigationIndex.value < 0 ? undefined : navigationIds.value[navigationIndex.value + 1]
  )
  const versions = ref<Omit<MailVersion, 'content'>[]>([]),
    version = ref<MailVersion>()
  const testing = ref(false),
    narrow = ref(false)
  const mode = ref<'html' | 'text'>('html'),
    sourceError = ref(''),
    selectedParameter = ref('')
  const keyError = ref('')
  const subjectError = ref('')
  const saving = ref(false)
  const autoSaved = ref(false)
  const versionOpen = ref(false)
  const versionLocale = ref<MailLocale>('zh-CN')
  const comparisonOpen = ref(false)
  let publishing: { id: number; revision: number; key: string } | undefined
  let pendingSave: Promise<void> | undefined
  let saveTimer: ReturnType<typeof setTimeout> | undefined
  onMounted(() => document.addEventListener('fullscreenchange', syncFullscreen))
  onBeforeUnmount(() => {
    generation++
    navigationGeneration++
    clearTimeout(saveTimer)
    document.removeEventListener('fullscreenchange', syncFullscreen)
  })
  const active = computed(() => record.value?.content[locale.value])
  const localeOptions = [
    { label: '简体中文', value: 'zh-CN' },
    { label: 'English', value: 'en-US' }
  ]
  const versionLocaleOptions = localeOptions.map((option) =>
    option.value === 'zh-CN' ? { ...option, label: '中文' } : option
  )
  const sourceOptions = computed(() => [
    { label: t('html'), value: 'html' },
    { label: t('text'), value: 'text' }
  ])
  const dirty = computed(() => !!record.value && baseline.value !== JSON.stringify(record.value))
  let generation = 0
  let navigationGeneration = 0
  let pendingCreate: { name: string; template_id: string; key: string } | undefined
  const date = (value: number) => adminDate(value, zone.value)
  function accept(data: MailTemplate) {
    record.value = data
    baseline.value = JSON.stringify(data)
  }
  function message(cause: any) {
    return cause?.response?.data?.msg || cause?.message || t('loadFailed')
  }
  async function load() {
    const run = ++generation
    const target = id.value
    loading.value = true
    keyError.value = ''
    subjectError.value = ''
    sourceError.value = ''
    error.value = ''
    record.value = undefined
    clearTimeout(saveTimer)
    version.value = undefined
    versions.value = []
    comparisonOpen.value = false
    autoSaved.value = false
    tab.value = 'content'
    try {
      if (target) {
        const result = await getMailTemplate(target)
        if (run === generation) accept(result)
      } else {
        const data = await listMailTemplates({
          p: page.value,
          s: size.value,
          q: q.value.trim() || undefined,
          category: category.value
        })
        if (run === generation) results.value = data
      }
    } catch (cause) {
      if (run === generation) error.value = message(cause)
    } finally {
      if (run === generation) loading.value = false
    }
  }
  watch([id, page, size], load, { immediate: true })
  async function loadNavigation() {
    const currentId = id.value
    const run = ++navigationGeneration
    const filters = { q: q.value.trim() || undefined, category: category.value }
    const ids: number[] = []
    navigationLoading.value = true
    navigationError.value = ''
    navigationIds.value = []
    try {
      for (let p = 1; ; p++) {
        const data = await listMailTemplates({ ...filters, p, s: 100 })
        if (run !== navigationGeneration) return
        ids.push(...data.items.map((item) => item.id))
        if (!data.items.length || p * data.s >= data.t) break
      }
      if (!ids.includes(currentId)) ids.unshift(currentId)
      navigationIds.value = [...new Set(ids)]
    } catch (cause) {
      if (run === navigationGeneration) navigationError.value = message(cause)
    } finally {
      if (run === navigationGeneration) navigationLoading.value = false
    }
  }
  watch(
    id,
    (currentId) => {
      if (!currentId) {
        navigationGeneration++
        navigationIds.value = []
      } else if (!navigationIds.value.includes(currentId)) {
        void loadNavigation()
      }
    },
    { immediate: true }
  )
  function search() {
    if (page.value === 1) void load()
    else page.value = 1
  }
  function reset() {
    q.value = ''
    category.value = undefined
    search()
  }
  function syncFullscreen() {
    fullscreen.value = document.fullscreenElement === listWrap.value
  }
  async function toggleFullscreen() {
    if (fullscreen.value) await document.exitFullscreen()
    else await listWrap.value?.requestFullscreen()
  }
  function open(value?: Pick<MailTemplateSummary, 'id'>) {
    return router.push({
      path: '/system/mail-template',
      query: value ? { template: value.id } : {}
    })
  }
  async function confirm(label: string, submit = 'confirm') {
    try {
      await ElMessageBox.confirm(t(label), t('title'), {
        confirmButtonText: t(submit),
        cancelButtonText: t('cancel'),
        beforeClose: (_choice, dialog, close) => {
          dialog.showConfirmButton = false
          close()
        }
      })
      return true
    } catch {
      return false
    }
  }
  async function leave() {
    return !busy.value && (!dirty.value || (await confirm('unsaved')))
  }
  onBeforeRouteLeave(leave)
  onBeforeRouteUpdate((to, from) => to.query.template === from.query.template || leave())
  async function action(task: () => Promise<void>) {
    if (busy.value) return
    error.value = ''
    busy.value = true
    try {
      await task()
    } catch (cause) {
      error.value = message(cause)
    } finally {
      busy.value = false
    }
  }
  async function create() {
    let created: MailTemplate | undefined
    await action(async () => {
      pendingCreate ??= {
        name: t('untitled'),
        template_id: 'draft.' + crypto.randomUUID(),
        key: crypto.randomUUID()
      }
      created = await createMailTemplate(
        {
          template_id: pendingCreate.template_id,
          name: pendingCreate.name,
          category: 'notification',
          content: emptyContent()
        },
        pendingCreate.key
      )
      pendingCreate = undefined
    })
    if (created) await open(created)
  }
  function remove(row: MailTemplateSummary) {
    return action(async () => {
      if (await confirm('deleteConfirm', 'delete')) {
        await deleteMailTemplate(row.id)
        await load()
      }
    })
  }
  function valid(row: MailTemplate, publishing: boolean, quiet = false) {
    if (!row.name.trim()) {
      if (!quiet) error.value = t('nameRequired')
      return false
    }
    if (!templateIDPattern.test(row.template_id.trim())) {
      if (!quiet) keyError.value = t('idInvalid')
      return false
    }
    const problem = firstTranslationError(row.content, publishing)
    if (!problem) return true
    if (!quiet) {
      tab.value = 'content'
      locale.value = problem.locale
      if (problem.field === 'subject') subjectError.value = t(problem.message)
      else {
        mode.value = problem.field
        sourceError.value = problem.message
      }
    }
    return false
  }
  async function save(automatic = false) {
    clearTimeout(saveTimer)
    if (pendingSave) await pendingSave
    const row = record.value
    if (!row || !dirty.value || !can('edit')) return
    if (!valid(row, false, automatic)) return
    const snapshot = JSON.stringify(row),
      current = generation
    saving.value = true
    pendingSave = updateMailTemplate(row.id, {
      template_id: row.template_id.trim(),
      name: row.name,
      category: row.category,
      content: cleanContent(row.content),
      revision: row.revision
    })
      .then((data) => {
        if (generation !== current || record.value?.id !== row.id) return
        if (JSON.stringify(record.value) === snapshot) accept(data)
        else {
          record.value.revision = data.revision
          record.value.updated_at = data.updated_at
          record.value.has_draft = data.has_draft
          baseline.value = JSON.stringify(data)
        }
        error.value = ''
        keyError.value = ''
        autoSaved.value = automatic
        if (!automatic) ElMessage.success(t('saved'))
      })
      .catch((cause) => {
        if (
          generation === current &&
          cause.response?.data?.error_code === 'MAIL_TEMPLATE_DUPLICATE'
        )
          keyError.value = t('duplicate')
        throw cause
      })
      .finally(() => {
        pendingSave = undefined
        saving.value = false
      })
    await pendingSave
  }
  watch(
    () => JSON.stringify(record.value),
    () => {
      clearTimeout(saveTimer)
      if (dirty.value && can('edit') && !busy.value) {
        saveTimer = setTimeout(() => {
          void save(true).catch((cause) => {
            error.value = message(cause)
          })
        }, 500)
      }
    }
  )
  function publish() {
    return action(async () => {
      if (
        !record.value ||
        !valid(record.value, true) ||
        !(await confirm('publishConfirm', 'publish'))
      )
        return
      if (dirty.value) await save()
      const row = record.value
      if (!publishing || publishing.id !== row.id || publishing.revision !== row.revision)
        publishing = { id: row.id, revision: row.revision, key: crypto.randomUUID() }
      try {
        accept(await publishMailTemplate(row.id, row.revision, publishing.key))
      } catch (cause: any) {
        if (cause.response && cause.response.status < 500) throw cause
        const current = await getMailTemplate(row.id)
        if (current.published_version !== row.published_version + 1) throw cause
        const live = await getMailVersion(row.id, current.published_version)
        if (hasTemplateDifferences(row, live)) throw cause
        accept(current)
      }
      publishing = undefined
      autoSaved.value = false
      ElMessage.success(t('publishedSuccess'))
    })
  }
  async function showVersions() {
    const current = id.value
    await action(async () => {
      const data = await listMailVersions(current)
      if (current === id.value) versions.value = data
    })
  }
  watch(tab, (value) => {
    if (value === 'versions') void showVersions()
  })
  async function restoreVersion(number: number) {
    const target = id.value
    await action(async () => {
      const loaded = await getMailVersion(target, number)
      if (id.value === target) version.value = loaded
    })
    if (id.value === target && version.value?.version === number) await restore()
  }
  function restore() {
    return action(async () => {
      if (!record.value || !version.value || !(await confirm('restoreConfirm', 'restore'))) return
      const { name, category, content } = version.value
      Object.assign(record.value, { name, category, content: structuredClone(toRaw(content)) })
      await save()
      versionOpen.value = false
      tab.value = 'content'
    })
  }
  function discard() {
    return action(async () => {
      if (record.value && (await confirm('discardDraftConfirm', 'discardDraft'))) {
        accept(await discardMailTemplateDraft(id.value, record.value.revision))
        autoSaved.value = false
      }
    })
  }
</script>
<template>
  <section class="mail-page">
    <ElAlert v-if="error" type="error" :title="error" :closable="false"
      ><ElButton v-if="!dirty" link @click="load">{{ t('retry') }}</ElButton></ElAlert
    >
    <div v-if="!id" ref="listWrap" class="mail-list">
      <ElCard shadow="never">
        <ElForm inline class="mail-search" @submit.prevent="search">
          <ElFormItem :label="t('name')"
            ><ElInput
              v-model="q"
              clearable
              :aria-label="t('searchPlaceholder')"
              :placeholder="t('searchPlaceholder')"
          /></ElFormItem>
          <ElFormItem :label="t('category')"
            ><ElSelect
              v-model="category"
              :aria-label="t('category')"
              @change="search"
              clearable
              :placeholder="t('selectCategory')"
              style="width: 160px"
              ><ElOption
                v-for="item in categories"
                :key="item"
                :label="t(item)"
                :value="item" /></ElSelect
          ></ElFormItem>
          <div class="mail-search-actions">
            <ElButton @click="reset">{{ t('reset') }}</ElButton>
            <ElButton native-type="submit" type="primary">{{ t('query') }}</ElButton>
          </div>
        </ElForm></ElCard
      >
      <ElCard shadow="never"
        ><div class="actions mail-results-actions"
          ><ElButton v-if="can('create')" type="primary" :loading="busy" @click="create">
            <ArtSvgIcon icon="lucide:plus" />{{ t('create') }}
          </ElButton>
          <ResultToolbar
            v-model:size="tableSize"
            v-model:visible="visibleColumns"
            v-model:bordered="bordered"
            v-model:striped="striped"
            v-model:sticky="sticky"
            :columns="columns"
            :fullscreen="fullscreen"
            :loading="loading"
            @refresh="load"
            @fullscreen="toggleFullscreen"
        /></div>
        <ElTable
          v-loading="loading"
          :data="results?.items ?? []"
          :size="tableSize"
          :border="bordered"
          :stripe="striped"
          :max-height="sticky ? '65vh' : undefined"
          row-key="id"
        >
          <ElTableColumn
            v-if="visibleColumns.includes('templateID')"
            prop="template_id"
            :label="t('templateID')"
            min-width="200"
          /><ElTableColumn
            v-if="visibleColumns.includes('name')"
            prop="name"
            :label="t('name')"
            min-width="160"
          />
          <ElTableColumn v-if="visibleColumns.includes('category')" :label="t('category')"
            ><template #default="{ row }">{{ t(row.category) }}</template></ElTableColumn
          >
          <ElTableColumn v-if="visibleColumns.includes('status')" :label="t('status')"
            ><template #default="{ row }"
              ><ElTag :type="row.has_draft ? 'warning' : 'success'">{{
                t(!row.published_version ? 'draft' : row.has_draft ? 'pending' : 'published')
              }}</ElTag></template
            ></ElTableColumn
          >
          <ElTableColumn v-if="visibleColumns.includes('version')" :label="t('version')">
            <template #default="{ row }">{{
              row.published_version ? `v${row.published_version}` : '—'
            }}</template> </ElTableColumn
          ><ElTableColumn
            v-if="visibleColumns.includes('updatedAt')"
            :label="t('updatedAt')"
            width="190"
            ><template #default="{ row }">{{ date(row.updated_at) }}</template></ElTableColumn
          >
          <ElTableColumn
            v-if="visibleColumns.includes('operation')"
            :label="t('operation')"
            fixed="right"
            width="145"
            ><template #default="{ row }"
              ><ElButton link type="primary" @click="open(row)">{{
                t(can('edit') ? 'edit' : 'view')
              }}</ElButton
              ><ElButton v-if="can('delete')" link type="danger" @click="remove(row)">{{
                t('delete')
              }}</ElButton></template
            ></ElTableColumn
          > </ElTable
        ><ElPagination
          v-model:current-page="page"
          v-model:page-size="size"
          :total="results?.t ?? 0"
          :page-sizes="pageSizes"
          layout="total,prev,pager,next,sizes"
        />
      </ElCard>
    </div>
    <ElCard v-else shadow="never">
      <div class="actions editor-navigation">
        <ElButton link type="primary" @click="open()">
          <ArtSvgIcon icon="lucide:arrow-left" />{{ t('back') }}
        </ElButton>
        <div>
          <ElButton
            :disabled="!previousId || navigationLoading || loading || busy"
            @click="previousId && open({ id: previousId })"
          >
            <ArtSvgIcon icon="lucide:chevron-left" />{{ t('previous') }}
          </ElButton>
          <ElButton
            :disabled="!nextId || navigationLoading || loading || busy"
            @click="nextId && open({ id: nextId })"
          >
            {{ t('next') }}<ArtSvgIcon icon="lucide:chevron-right" />
          </ElButton>
        </div>
      </div>
      <ElAlert v-if="navigationError" :title="navigationError" :closable="false" type="error">
        <ElButton link @click="loadNavigation">{{ t('retry') }}</ElButton>
      </ElAlert>
      <div class="actions editor-heading">
        <div class="editor-identity">
          <div class="editor-title">
            <h1>{{ record?.name || t('title') }}</h1>
            <ElTag v-if="record" :type="dirty || record.has_draft ? 'warning' : 'success'">
              {{ t(dirty ? 'dirty' : record.has_draft ? 'draft' : 'published') }}
            </ElTag>
            <ElTag v-if="record && !can('edit')" type="info">{{ t('readonly') }}</ElTag>
          </div>
          <div v-if="record" class="editor-meta">
            <span v-if="saving || autoSaved" role="status" aria-live="polite">
              {{ t(saving ? 'savingDraft' : 'savedAutomatically') }}
            </span>
            <span>
              {{
                record.published_version
                  ? t('liveVersion', { version: record.published_version })
                  : t('unpublished')
              }}
            </span>
          </div>
        </div>
        <div v-if="record || loading" class="editor-actions">
          <ElButton v-if="can('edit')" :disabled="loading || busy" @click="testing = true">
            <ArtSvgIcon icon="lucide:send" />{{ t('testSend') }}
          </ElButton>
          <ElButton :disabled="loading || busy" @click="comparisonOpen = true">
            <ArtSvgIcon icon="lucide:git-compare-arrows" />{{ t('compare') }}
          </ElButton>
          <ElButton
            v-if="can('edit')"
            :loading="saving"
            :disabled="loading || !dirty || busy"
            @click="action(save)"
          >
            {{ t('save') }}
          </ElButton>
          <ElButton
            v-if="can('edit')"
            type="danger"
            plain
            :disabled="
              loading || busy || !record?.published_version || (!record.has_draft && !dirty)
            "
            :title="record && !record.published_version ? t('discardDraftUnavailable') : undefined"
            @click="discard"
          >
            <ArtSvgIcon icon="lucide:undo-2" />{{ t('discardDraft') }}
          </ElButton>
          <ElButton
            v-if="can('publish')"
            type="primary"
            :disabled="
              loading ||
              busy ||
              saving ||
              (!!record?.published_version && !record.has_draft && !dirty) ||
              (dirty && !can('edit'))
            "
            @click="publish"
          >
            {{ t('publish') }}
          </ElButton>
        </div>
      </div>
      <div v-if="loading" class="compose" aria-busy="true">
        <section class="compose-panel">
          <header
            ><strong>{{ t('content') }}</strong></header
          >
          <div class="compose-body"><ElSkeleton animated :rows="8" /></div>
        </section>
        <section class="compose-panel">
          <header
            ><strong>{{ t('preview') }}</strong></header
          >
          <div class="compose-body"><ElSkeleton animated :rows="8" /></div>
        </section>
      </div>
      <ElTabs v-else-if="record && active" v-model="tab">
        <ElTabPane name="content" :label="t('content')">
          <div class="compose">
            <section class="compose-panel">
              <header>
                <strong>{{ t('content') }}</strong>
                <ElSegmented v-model="locale" :options="localeOptions" />
              </header>
              <ElForm class="compose-body" @submit.prevent label-position="top">
                <div class="metadata-fields">
                  <ElFormItem :label="t('name')">
                    <ElInput
                      v-model="record.name"
                      :aria-label="t('name')"
                      :disabled="!can('edit') || busy"
                      maxlength="100"
                    />
                  </ElFormItem>
                  <ElFormItem :label="t('category')">
                    <ElSelect
                      v-model="record.category"
                      :aria-label="t('category')"
                      :disabled="!can('edit') || busy"
                    >
                      <ElOption
                        v-for="item in categories"
                        :key="item"
                        :label="t(item)"
                        :value="item"
                      />
                    </ElSelect>
                  </ElFormItem>
                </div>
                <ElFormItem :label="t('templateID')" :error="keyError">
                  <ElInput
                    v-model="record.template_id"
                    :aria-label="t('templateID')"
                    :disabled="!can('edit') || busy"
                    maxlength="100"
                    @input="keyError = ''"
                  />
                </ElFormItem>
                <ElFormItem :label="t('subject')" :error="subjectError">
                  <ElInput
                    v-model="active.subject"
                    :aria-label="t('subject')"
                    :disabled="!can('edit') || busy"
                    maxlength="500"
                    @input="subjectError = ''"
                  />
                </ElFormItem>
                <div class="source-mode">
                  <ElSegmented v-model="mode" :options="sourceOptions" />
                </div>
                <SourceEditor
                  v-model:error="sourceError"
                  v-model:selected="selectedParameter"
                  :record="record"
                  :locale="locale"
                  :mode="mode"
                  :busy="busy"
                  :can-edit="can('edit')"
                />
              </ElForm>
            </section>
            <section class="compose-panel">
              <header>
                <strong>{{ locale === 'zh-CN' ? '中文' : 'English' }} · {{ t('preview') }}</strong>
                <div class="preview-switch">
                  <ElButton
                    size="small"
                    :type="!narrow ? 'primary' : undefined"
                    :title="t('desktop')"
                    :aria-label="t('desktop')"
                    :aria-pressed="!narrow"
                    @click="narrow = false"
                  >
                    <ArtSvgIcon icon="lucide:monitor" />
                  </ElButton>
                  <ElButton
                    size="small"
                    :type="narrow ? 'primary' : undefined"
                    :title="t('narrow')"
                    :aria-label="t('narrow')"
                    :aria-pressed="narrow"
                    @click="narrow = true"
                  >
                    <ArtSvgIcon icon="lucide:smartphone" />
                  </ElButton>
                </div>
              </header>
              <div class="preview-subject"
                >{{ t('previewTitle') }}: {{ renderSubject(active) }}</div
              >
              <div class="preview-stage">
                <iframe
                  :title="t('preview')"
                  sandbox="allow-popups allow-popups-to-escape-sandbox"
                  referrerpolicy="no-referrer"
                  :class="{ narrow }"
                  :srcdoc="previewDocument(active, locale)"
                />
              </div>
            </section>
          </div>
        </ElTabPane>
        <ElTabPane name="versions" :label="t('versions')">
          <div
            v-if="versions.length"
            class="compose-panel version-history"
            role="table"
            :aria-label="t('versions')"
            :aria-busy="busy"
          >
            <div v-for="item in versions" :key="item.version" class="version-row" role="row">
              <div role="cell" :aria-label="String(item.version)">
                <strong>v{{ item.version }}</strong>
                <ElTag v-if="item.version === record.published_version" type="success" size="small">
                  {{ t('current') }}
                </ElTag>
                <p>{{ date(item.created_at) }}</p>
              </div>
              <div role="cell">
                <ElButton
                  :disabled="busy"
                  @click="
                    action(async () => {
                      version = await getMailVersion(id, item.version)
                      versionLocale = locale
                      versionOpen = true
                    })
                  "
                >
                  {{ t('view') }}
                </ElButton>
                <ElButton
                  v-if="can('edit')"
                  :disabled="busy || saving || dirty"
                  @click="restoreVersion(item.version)"
                >
                  {{ t('restore') }}
                </ElButton>
              </div>
            </div>
          </div>
          <ElSkeleton v-else-if="busy" animated :rows="3" />
          <ElEmpty v-else :description="t('noVersions')" />
        </ElTabPane>
      </ElTabs>
      <ElDialog
        v-model="versionOpen"
        :title="version ? 'v' + version.version : t('versions')"
        width="min(800px, 95vw)"
        :show-close="false"
        destroy-on-close
      >
        <template #header>
          <div class="version-dialog-heading">
            <strong role="heading" aria-level="2">{{
              version ? 'v' + version.version : t('versions')
            }}</strong>
            <ElButton text :aria-label="t('close')" @click="versionOpen = false">
              <ArtSvgIcon icon="lucide:x" />
            </ElButton>
          </div>
        </template>
        <template v-if="version">
          <ElSegmented v-model="versionLocale" :options="versionLocaleOptions" />
          <p class="preview-subject">{{ version.content[versionLocale].subject }}</p>
          <iframe
            :title="t('preview')"
            sandbox="allow-popups allow-popups-to-escape-sandbox"
            referrerpolicy="no-referrer"
            class="version-preview"
            :srcdoc="previewDocument(version.content[versionLocale], versionLocale)"
          />
        </template>
      </ElDialog>
    </ElCard>
    <MailComparison
      v-if="record && comparisonOpen"
      :draft="record"
      :unsaved="dirty"
      @close="comparisonOpen = false"
    />
    <TestSend v-if="record" v-model="testing" :record="record" :locale="locale" />
  </section>
</template>
<style scoped>
  .mail-page,
  .mail-list {
    display: grid;
    align-content: start;
    gap: 16px;
    min-width: 0;
  }
  .mail-list:fullscreen {
    align-content: start;
    padding: 16px;
    overflow: auto;
    background: var(--el-bg-color-page);
  }
  .mail-search {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px 16px;
  }
  .mail-search :deep(.el-form-item) {
    margin: 0;
  }
  .mail-search :deep(.el-input) {
    width: 208px;
  }
  .mail-search-actions,
  .mail-results-actions :deep(.result-toolbar),
  .editor-actions {
    margin-inline-start: auto;
  }
  .editor-navigation,
  .editor-heading {
    justify-content: space-between;
  }
  .editor-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .editor-actions :deep(.el-button + .el-button) {
    margin-inline-start: 0;
  }
  .editor-identity {
    min-width: min(100%, 320px);
  }
  .editor-title,
  .editor-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
  }
  .editor-title h1 {
    font-size: 22px;
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .editor-meta,
  .version-row p {
    margin-top: 7px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
  .mail-page :deep(.el-button > span) {
    gap: 6px;
  }
  h2,
  h3 {
    font-weight: 600;
    margin: 0 0 16px;
  }
  .actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
    margin-bottom: 16px;
  }
  .actions h2,
  .actions h3 {
    margin: 0;
  }
  .compose {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 16px;
    align-items: start;
  }
  .compose-panel {
    min-width: 0;
    overflow: hidden;
    border: 1px solid var(--el-border-color);
    border-radius: var(--el-border-radius-base);
  }
  .compose-panel > header,
  .version-dialog-heading {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
  }
  .compose-panel > header,
  .compose-body {
    padding: 16px;
  }
  .compose-panel > header {
    min-height: 64px;
    border-bottom: 1px solid var(--el-border-color);
  }
  .metadata-fields {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(116px, 160px);
    gap: 12px;
  }
  .source-mode {
    margin-bottom: 12px;
  }
  .preview-switch {
    display: flex;
    gap: 8px;
  }
  .preview-switch :deep(.el-button + .el-button) {
    margin-inline-start: 0;
  }
  .preview-subject {
    padding: 14px 16px;
    overflow-wrap: anywhere;
    border-bottom: 1px solid var(--el-border-color);
  }
  .preview-stage {
    padding: 16px;
    background: var(--el-fill-color-lighter);
  }
  .version-row {
    display: flex;
    flex-wrap: wrap;
    gap: 16px;
    align-items: center;
    justify-content: space-between;
    padding: 20px;
  }
  .version-row + .version-row {
    border-top: 1px solid var(--el-border-color);
  }
  .version-row :deep(.el-tag) {
    margin-inline-start: 8px;
  }
  iframe {
    display: block;
    width: 100%;
    height: 560px;
    margin: 0 auto;
    background: white;
    border: 1px solid var(--el-border-color);
    border-radius: 6px;
  }
  iframe.narrow {
    max-width: 375px;
  }
  .version-preview {
    border: 0;
  }
  .el-pagination {
    justify-content: flex-end;
    margin-top: 16px;
  }
  pre {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  @media (max-width: 900px) {
    .compose {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
