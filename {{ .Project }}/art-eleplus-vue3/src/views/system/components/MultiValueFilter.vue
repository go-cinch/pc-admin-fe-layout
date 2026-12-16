<script setup lang="ts">
  import { $t } from '@/locales'
  interface Option {
    value: string
    source?: 'backend' | 'history'
  }
  const props = defineProps<{
    value: string
    label: string
    placeholder?: string
    uppercase: boolean
    disabled: boolean
    suggest: (query: string, accept: (items: Option[]) => void) => void
  }>()
  const emit = defineEmits<{ change: [string]; focus: []; blur: []; removeHistory: [string] }>()
  const query = ref(''),
    options = shallowRef<Option[]>([])
  const selected = shallowRef<string[]>([])
  function normalize(values: string[]) {
    return [
      ...new Set(
        values
          .flatMap((value) => value.split(/[,，\n]/))
          .map((value) => (props.uppercase ? value.trim().toUpperCase() : value.trim()))
          .filter(Boolean)
      )
    ]
  }
  watch(
    () => props.value,
    (value) => (selected.value = normalize([value])),
    { immediate: true }
  )
  let generation = 0
  let keyboardOption = false
  function filter(value: string) {
    if (/[,，]/.test(value)) {
      change([...selected.value, value])
      return
    }
    query.value = value
    keyboardOption = false
    const current = ++generation
    props.suggest(value, (items) => {
      if (current === generation) options.value = items
    })
  }
  function change(values: string[]) {
    selected.value = normalize(values)
    const next = selected.value.join(',')
    query.value = ''
    keyboardOption = false
    generation++
    if (next !== props.value) emit('change', next)
  }
  function commitPending() {
    if (query.value.trim()) change([...selected.value, query.value])
    emit('blur')
  }
  function tokenKey(event: KeyboardEvent) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      keyboardOption = true
      return
    }
    if (
      !['Enter', 'Tab', ',', '，'].includes(event.key) ||
      (event.key === 'Enter' && keyboardOption)
    )
      return
    const input = event.target
    if (!(input instanceof HTMLInputElement) || !input.value.trim()) return
    if (event.key !== 'Tab') {
      event.preventDefault()
      event.stopPropagation()
    }
    change([...selected.value, input.value])
  }
  onBeforeUnmount(() => {
    generation++
  })
</script>
<template>
  <ElSelect
    :model-value="selected"
    :disabled="disabled"
    :aria-label="label"
    :placeholder="placeholder ?? label"
    multiple
    filterable
    allow-create
    clearable
    :reserve-keyword="false"
    :filter-method="filter"
    style="width: 280px"
    @change="change"
    @focus="emit('focus')"
    @visible-change="
      (visible) => {
        if (visible) filter('')
      }
    "
    @keydown.capture="tokenKey"
    @blur="commitPending"
  >
    <ElOptionGroup
      v-for="source in ['backend', 'history'] as const"
      :key="source"
      :label="
        $t(source === 'history' ? 'system.suggestions.history' : 'system.suggestions.backend')
      "
    >
      <ElOption
        v-for="option in options.filter((item) => (item.source ?? 'backend') === source)"
        :key="option.value"
        :label="option.value"
        :value="option.value"
      >
        <div class="multi-value-option">
          <span class="multi-value-option-label" :title="option.value">{{ option.value }}</span>
          <ElButton
            v-if="source === 'history'"
            link
            class="multi-value-option-remove"
            :aria-label="$t('pc.system.suggestions.removeHistory', { value: option.value })"
            @mousedown.stop.prevent
            @click.stop="
              () => {
                emit('removeHistory', option.value)
                filter(query)
              }
            "
            ><ArtSvgIcon icon="lucide:x"
          /></ElButton>
        </div>
      </ElOption>
    </ElOptionGroup>
  </ElSelect>
</template>
<style scoped>
  .multi-value-option {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
    min-width: 0;
  }
  .multi-value-option-label {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .multi-value-option-remove {
    flex: none;
    padding: 2px;
  }
</style>
