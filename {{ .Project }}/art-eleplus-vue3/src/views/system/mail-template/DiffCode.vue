<script setup lang="ts">
  import type { DiffSegment } from './inline-comparison'
  import { $t } from '@/locales'
  import { foldSegment } from './inline-comparison'

  const props = defineProps<{
    segments: DiffSegment[]
    compact: boolean
    side: 'before' | 'after'
    rowId: string
    expanded: Set<string>
    activeChange: number
  }>()
  const emit = defineEmits<{ expand: [key: string] }>()
  const key = (id: number) => props.rowId + ':' + id
  const parts = computed(() =>
    props.segments.map((segment) => ({ ...segment, fold: foldSegment(segment) }))
  )
</script>

<template>
  <code>
    <component
      v-for="part in parts"
      :key="part.id"
      :is="part.changed ? (side === 'before' ? 'del' : 'ins') : 'span'"
      :class="{
        'changed-character': part.changed,
        'active-change': part.changeIndex === activeChange
      }"
      :data-change-index="part.changeIndex"
      :aria-current="part.changeIndex === activeChange ? 'true' : undefined"
      ><template v-if="compact && part.fold && !expanded.has(key(part.id))"
        >{{ part.fold.prefix
        }}<button
          type="button"
          class="folded-content"
          :aria-label="$t('mailTemplate.expandUnchangedCharacters', { count: part.fold.count })"
          :aria-expanded="false"
          @click="emit('expand', key(part.id))"
          >{{ $t('mailTemplate.foldedCharacters', { count: part.fold.count }) }}</button
        >{{ part.fold.suffix }}</template
      ><template v-else>{{ part.text }}</template></component
    >
  </code>
</template>

<style scoped>
  code {
    flex: 1;
    min-width: 0;
    font:
      12px/1.7 ui-monospace,
      monospace;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }

  .changed-character {
    font-weight: 700;
    border-radius: 2px;
    box-decoration-break: clone;
  }

  del.changed-character {
    background: var(--el-color-danger-light-8);
  }

  ins.changed-character {
    text-underline-offset: 3px;
    background: var(--el-color-success-light-8);
  }

  .active-change {
    outline: 2px solid var(--el-color-primary);
    outline-offset: 2px;
  }

  .folded-content {
    padding: 0 6px;
    margin: 0 4px;
    font: inherit;
    color: var(--el-text-color-primary);
    cursor: pointer;
    background: var(--el-fill-color-light);
    border: 1px dashed var(--el-border-color);
    border-radius: 4px;
  }

  .folded-content:hover {
    background: var(--el-fill-color);
  }

  .folded-content:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: 2px;
  }
</style>
