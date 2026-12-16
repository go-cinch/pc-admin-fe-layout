<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, onMounted, ref, useId, watch } from 'vue'
  import {
    getMailTemplate,
    getMailVersion,
    type MailTemplate,
    type MailVersion
  } from '@/api/mail-template'
  import { $t } from '@/locales'
  import { templateDifferences } from './comparison'
  import { mailLanguageLabel } from './content'
  import DiffCode from './DiffCode.vue'
  import { compareCharacters } from './inline-comparison'

  const props = defineProps<{ draft: MailTemplate; unsaved: boolean }>()
  const emit = defineEmits<{ close: [] }>()
  const t = (key: string, values: Record<string, number> = {}) => $t('mailTemplate.' + key, values)
  const id = useId()
  const compact = ref(true)
  const showUnchanged = ref(true)
  const published = ref<MailVersion | null>()
  const loading = ref(true)
  const failed = ref(false)
  const activeChange = ref(-1)
  const expanded = ref(new Set<string>())
  const body = ref<HTMLElement>()
  const header = ref<HTMLElement>()
  const baseline = computed(() =>
    published.value === undefined ? props.draft.published_version : (published.value?.version ?? 0)
  )
  const comparison = computed(() => {
    if (published.value === undefined) return { fields: [], count: 0 }
    let count = 0
    const fields = templateDifferences(props.draft, published.value ?? undefined).map((field) => ({
      ...field,
      rows: field.rows.map((row, index) => {
        const renderLine = (value = '') => (field.key === 'category' && value ? t(value) : value)
        const segments = compareCharacters(
          renderLine(row.before?.text),
          renderLine(row.after?.text)
        )
        const changeIndices = new Map<number, number>()
        const parts = [...segments.before, ...segments.after]
        const changedIds = [...new Set(parts.filter((part) => part.changed).map((part) => part.id))]
        for (const part of changedIds.sort((a, b) => a - b)) changeIndices.set(part, count++)
        for (const part of parts) part.changeIndex = changeIndices.get(part.id)
        return {
          ...row,
          id: field.key + ':' + index,
          segments,
          blankChange: row.changed && !changeIndices.size ? count++ : undefined
        }
      })
    }))
    return { fields, count }
  })
  watch(
    comparison,
    ({ count }) => {
      expanded.value.clear()
      activeChange.value = count ? 0 : -1
    },
    { immediate: true }
  )

  async function navigate(direction: number) {
    const count = comparison.value.count
    if (!count) return
    activeChange.value = (activeChange.value + direction + count) % count
    await nextTick()
    const container = body.value
    const selector = '[data-change-index="' + activeChange.value + '"]'
    const target =
      container?.querySelector('.added ' + selector) ?? container?.querySelector(selector)
    if (!container || !target) return
    const headerHeight = header.value?.offsetHeight ?? 0
    container.scrollTo({
      top:
        container.scrollTop +
        target.getBoundingClientRect().top -
        container.getBoundingClientRect().top -
        headerHeight -
        24,
      behavior: 'instant'
    })
  }

  let generation = 0
  async function load() {
    const current = ++generation
    const target = props.draft.id
    loading.value = true
    failed.value = false
    try {
      const latest = await getMailTemplate(target)
      if (current !== generation) return
      const snapshot = latest.published_version
        ? await getMailVersion(target, latest.published_version)
        : null
      if (current !== generation) return
      if (published.value === undefined || published.value?.version !== snapshot?.version) {
        published.value = snapshot
      }
    } catch {
      if (current === generation) failed.value = true
    } finally {
      if (current === generation) loading.value = false
    }
  }
  onMounted(load)
  onBeforeUnmount(() => {
    generation++
  })
</script>

<template>
  <ElDialog
    :model-value="true"
    :title="t('compare')"
    width="min(1200px, calc(100vw - 32px))"
    top="32px"
    :show-close="false"
    @close="emit('close')"
  >
    <template #header>
      <div class="comparison-dialog-heading">
        <h2>{{ t('compare') }}</h2>
        <ElButton text :aria-label="t('close')" @click="emit('close')"
          ><ArtSvgIcon icon="lucide:x"
        /></ElButton>
      </div>
    </template>
    <div ref="body" class="comparison-body" :aria-busy="loading">
      <ElAlert v-if="failed" type="error" :title="t('diffLoadFailed')" :closable="false">
        <ElButton size="small" @click="load">{{ t('retry') }}</ElButton>
      </ElAlert>
      <template v-else>
        <div ref="header" class="comparison-sticky">
          <div class="comparison-toolbar">
            <div class="comparison-navigation">
              <ElButton
                v-for="direction in [-1, 1]"
                :key="direction"
                size="small"
                :disabled="loading || !comparison.count"
                :aria-label="t(direction < 0 ? 'previousChange' : 'nextChange')"
                :title="t(direction < 0 ? 'previousChange' : 'nextChange')"
                @click="navigate(direction)"
                ><ArtSvgIcon :icon="direction < 0 ? 'lucide:arrow-up' : 'lucide:arrow-down'"
              /></ElButton>
              <span class="change-position" role="status" aria-live="polite">
                {{ t('changePosition', { current: activeChange + 1, total: comparison.count }) }}
              </span>
              <span>{{ t('changedFields', { count: comparison.fields.length }) }}</span>
            </div>
            <div class="comparison-actions">
              <label :for="id + '-compact'">{{ t('foldUnchangedContent') }}</label>
              <ElSwitch
                :id="id + '-compact'"
                v-model="compact"
                :aria-label="t('foldUnchangedContent')"
                size="small"
              />
              <label :for="id + '-unchanged'">{{ t('showUnchangedLines') }}</label>
              <ElSwitch
                :id="id + '-unchanged'"
                v-model="showUnchanged"
                :aria-label="t('showUnchangedLines')"
                size="small"
              />
              <ElButton size="small" :disabled="loading" @click="load">{{
                t('refreshDiff')
              }}</ElButton>
            </div>
          </div>
          <ElAlert
            v-if="!baseline && !loading"
            type="info"
            :title="t('diffFirstPublish')"
            :closable="false"
          />
          <div class="comparison-head">
            <strong>{{
              baseline ? t('publishedBaseline', { version: baseline }) : t('noPublishedVersion')
            }}</strong>
            <strong>
              {{ t('currentDraft') }}
              <ElTag v-if="unsaved" type="warning" size="small">{{ t('dirty') }}</ElTag>
            </strong>
          </div>
        </div>
        <div v-if="published === undefined" class="comparison-field" aria-hidden="true">
          <div style="padding: 10px 12px; background: var(--el-fill-color-light)">
            <ElSkeleton animated>
              <template #template>
                <ElSkeletonItem variant="text" style="width: 140px; height: 16px" />
              </template>
            </ElSkeleton>
          </div>
          <div v-for="idx in 6" :key="idx" class="comparison-row">
            <div v-for="side in [0, 1]" :key="side" class="comparison-cell">
              <ElSkeleton animated style="display: flex; align-items: center; gap: 8px; width: 100%">
                <template #template>
                  <ElSkeletonItem variant="text" style="width: 24px; height: 14px; flex: none" />
                  <ElSkeletonItem variant="text" :style="{ width: `${55 + ((idx * 13 + side * 19) % 38)}%`, height: '14px' }" />
                </template>
              </ElSkeleton>
            </div>
          </div>
        </div>
        <ElEmpty v-else-if="!comparison.fields.length" :description="t('noContentDifferences')" />
        <section
          v-for="field in comparison.fields"
          :key="field.key"
          class="comparison-field"
          :aria-labelledby="id + '-' + field.key"
        >
          <h3 :id="id + '-' + field.key">
            {{ field.locale ? mailLanguageLabel(field.locale) + ' · ' : '' }}{{ t(field.label) }}
          </h3>
          <div
            v-for="row in field.rows.filter((item) => showUnchanged || item.changed)"
            :key="row.id"
            class="comparison-row"
            :class="{ 'active-row': row.blankChange === activeChange }"
            :data-change-index="row.blankChange"
          >
            <div
              v-for="side in ['before', 'after'] as const"
              :key="side"
              class="comparison-cell"
              :class="{
                removed: side === 'before' && row.changed && row.before,
                added: side === 'after' && row.changed && row.after,
                blank: !row[side]
              }"
            >
              <span class="line-number" aria-hidden="true">{{ row[side]?.number }}</span>
              <span
                class="line-sign"
                :aria-label="
                  row.changed && row[side]
                    ? t(side === 'before' ? 'removedLine' : 'addedLine')
                    : undefined
                "
                >{{ row.changed && row[side] ? (side === 'before' ? '−' : '+') : '' }}</span
              >
              <DiffCode
                :segments="row.segments[side]"
                :compact="compact"
                :side="side"
                :row-id="row.id"
                :expanded="expanded"
                :active-change="activeChange"
                @expand="expanded.add($event)"
              />
            </div>
          </div>
        </section>
      </template>
    </div>
  </ElDialog>
</template>

<style scoped>
  .comparison-dialog-heading,
  .comparison-toolbar,
  .comparison-actions,
  .comparison-navigation {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
  }

  .comparison-dialog-heading,
  .comparison-toolbar {
    justify-content: space-between;
  }

  .comparison-dialog-heading h2 {
    margin: 0;
    font-size: 18px;
    font-weight: 600;
  }

  .comparison-body {
    max-height: calc(100vh - 160px);
    overflow: auto;
    overscroll-behavior: contain;
  }

  .comparison-toolbar,
  .comparison-head > strong {
    padding: 12px;
  }

  .comparison-navigation :deep(.el-button + .el-button) {
    margin-inline-start: 0;
  }

  .change-position {
    min-width: 96px;
    font-variant-numeric: tabular-nums;
  }

  .comparison-head,
  .comparison-row {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .comparison-sticky {
    position: sticky;
    z-index: 2;
    inset-block-start: 0;
    background: var(--el-bg-color);
  }

  .comparison-head,
  .comparison-field {
    border: 1px solid var(--el-border-color);
  }

  .comparison-head > strong + strong,
  .comparison-cell + .comparison-cell {
    border-inline-start: 1px solid var(--el-border-color);
  }

  .comparison-field {
    margin-block-start: 16px;
    overflow: hidden;
    border-radius: var(--el-border-radius-base);
  }

  .comparison-field h3 {
    padding: 10px 12px;
    margin: 0;
    font-weight: 600;
    background: var(--el-fill-color-light);
  }

  .comparison-cell {
    display: flex;
    gap: 6px;
    align-items: flex-start;
    min-width: 0;
    padding: 5px 8px;
    border-top: 1px solid var(--el-border-color-lighter);
  }

  .comparison-cell.removed {
    background: var(--el-color-danger-light-9);
  }

  .comparison-cell.added {
    background: var(--el-color-success-light-9);
  }

  .comparison-cell.blank {
    background: var(--el-fill-color-lighter);
  }

  .comparison-row.active-row {
    outline: 2px solid var(--el-color-primary);
    outline-offset: -2px;
  }

  .line-number,
  .line-sign {
    flex: none;
    font:
      12px/1.7 ui-monospace,
      monospace;
  }

  .line-number {
    min-width: 24px;
    color: var(--el-text-color-secondary);
    text-align: end;
    user-select: none;
  }

  .line-sign {
    width: 10px;
  }

  .removed .line-sign {
    color: var(--el-color-danger);
  }

  .added .line-sign {
    color: var(--el-color-success);
  }

  .comparison-note {
    margin-block-start: 16px;
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }
</style>
