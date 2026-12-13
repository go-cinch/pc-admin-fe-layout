<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';

import {
  Alert,
  Button,
  Drawer,
  FormItem,
  Input,
  Modal,
  Pagination,
  Segmented,
  Switch,
  Tag,
} from 'ant-design-vue';

import { $t } from '#/locales';
import { scrollPaginationToTop } from '#/utils/scroll-to-top';

import { useCatalogEditor } from './catalog-editor-context';
import {
  assign,
  at,
  editor,
  messageCategories,
  messagePaths,
} from './catalog-model';

const props = defineProps<{
  disabled: boolean;
}>();
const emit = defineEmits<{ openResources: [] }>();
const { ui, catalog } = useCatalogEditor();
const t = (key: string) => $t(`developer.${key}`);
const categoryHint = (category: string) => t(`messageCategoryHint.${category}`);
const formBody = ref<HTMLElement>();
const cardRef = ref<HTMLElement>();
const pageSize = ref(20);
watch(
  () => ui.value.category,
  (category) => {
    if (!messageCategories.includes(category)) {
      ui.value.category = 'frontend';
      ui.value.messagePage = 1;
    }
  },
  { immediate: true },
);
watch(
  () => ui.value.buffer,
  async (buffer) => {
    if (!buffer) return;
    if (
      buffer.kind === 'message' &&
      !messageCategories.includes(buffer.category)
    )
      buffer.category = 'frontend';
    await nextTick();
    if (formBody.value) formBody.value.scrollTop = ui.value.bufferScroll;
  },
  { immediate: true },
);
const error = ref('');
const paths = computed(() => [
  ...new Map(
    ['zh-CN', 'en-US']
      .flatMap((locale) =>
        messagePaths(catalog.value.messages[locale]?.[ui.value.category]),
      )
      .map((path) => [JSON.stringify(path), path]),
  ).values(),
]);
const value = (locale: string, path: string[]) =>
  String(
    at(catalog.value.messages, [locale, ui.value.category, ...path]) ?? '',
  );
const filtered = computed(() =>
  paths.value.filter((path) => {
    const q = ui.value.messageQuery.toLocaleLowerCase();
    return (
      (!ui.value.missingOnly ||
        !value('zh-CN', path) ||
        !value('en-US', path)) &&
      (!q ||
        [path.join('.'), value('zh-CN', path), value('en-US', path)].some((v) =>
          v.toLocaleLowerCase().includes(q),
        ))
    );
  }),
);
const rows = computed(() =>
  filtered.value.slice(
    (ui.value.messagePage - 1) * pageSize.value,
    ui.value.messagePage * pageSize.value,
  ),
);
watch([filtered, pageSize], ([items, currentSize]) => {
  ui.value.messagePage = Math.min(
    ui.value.messagePage,
    Math.max(1, Math.ceil(items.length / currentSize)),
  );
});
function changePage(nextPage: number, nextSize: number) {
  if (nextSize && nextSize !== pageSize.value) {
    pageSize.value = nextSize;
    ui.value.messagePage = 1;
  } else {
    ui.value.messagePage = nextPage;
  }
  scrollPaginationToTop(cardRef.value);
}
function set(locale: string, path: string[], next: string) {
  assign(catalog.value.messages, [locale, ui.value.category, ...path], next);
}
function updateMessageQuery(value: string) {
  ui.value.messageQuery = value;
  ui.value.messagePage = 1;
}
function create() {
  ui.value.bufferScroll = 0;
  ui.value.buffer = editor('message');
  ui.value.buffer.category = ui.value.category;
  error.value = '';
}
function apply() {
  const b = ui.value.buffer;
  if (!b) return;
  const path = b.key.split('.');
  if (
    path.some(
      (key) =>
        !key.trim() || ['__proto__', 'constructor', 'prototype'].includes(key),
    )
  ) {
    error.value = 'invalid';
    return;
  }
  if (
    ['zh-CN', 'en-US'].some(
      (locale) =>
        at(catalog.value.messages, [locale, b.category, ...path]) !== undefined,
    )
  ) {
    error.value = 'duplicate';
    return;
  }
  for (let i = 1; i < path.length; i++) {
    if (
      ['zh-CN', 'en-US'].some(
        (locale) =>
          typeof at(catalog.value.messages, [
            locale,
            b.category,
            ...path.slice(0, i),
          ]) === 'string',
      )
    ) {
      error.value = 'pathCollision';
      return;
    }
  }
  assign(catalog.value.messages, ['zh-CN', b.category, ...path], b.zh);
  assign(catalog.value.messages, ['en-US', b.category, ...path], b.en);
  ui.value.buffer = null;
}
function remove(path: string[]) {
  Modal.confirm({
    title: t('deleteConfirm'),
    content: path.join('.'),
    okText: t('delete'),
    cancelText: t('cancel'),
    okButtonProps: { danger: true },
    onOk() {
      for (const locale of Object.keys(catalog.value.messages))
        assign(
          catalog.value.messages,
          [locale, ui.value.category, ...path],
          undefined,
        );
    },
  });
}
function close() {
  Modal.confirm({
    title: t('discardForm'),
    content: t('discardFormHint'),
    okText: t('discard'),
    cancelText: t('continue'),
    onOk: () => {
      ui.value.buffer = null;
    },
  });
}
</script>
<template>
  <div class="catalog-section-heading">
    <h2>{{ t('messages') }}</h2>
    <p>{{ t('messagesDescription') }}</p>
  </div>
  <Alert
    class="catalog-messages-guide"
    type="info"
    show-icon
    :message="t('resourceNamesShared')"
    :description="t('resourceNamesSharedHint')"
  >
    <template #action>
      <Button type="link" @click="emit('openResources')">
        {{ t('openResourceCatalog') }}
      </Button>
    </template>
  </Alert>
  <div class="catalog-filter catalog-message-filter">
    <FormItem :label="t('category')" html-for="developer-message-category">
      <Segmented
        id="developer-message-category"
        v-model:value="ui.category"
        class="catalog-scope-switch"
        :aria-label="t('category')"
        aria-describedby="developer-message-category-hint"
        :options="messageCategories"
        @change="ui.messagePage = 1"
      />
    </FormItem>
    <FormItem :label="t('keyword')" html-for="developer-message-query">
      <Input
        id="developer-message-query"
        :value="ui.messageQuery"
        :aria-label="t('searchMessages')"
        :placeholder="t('searchMessages')"
        allow-clear
        @update:value="updateMessageQuery"
      />
    </FormItem>
    <div class="catalog-actions">
      <Switch
        v-model:checked="ui.missingOnly"
        :aria-label="t('missingOnly')"
        @change="ui.messagePage = 1"
      /><span>{{ t('missingOnly') }}</span>
    </div>
    <p
      id="developer-message-category-hint"
      class="catalog-message-category-hint"
    >
      {{ categoryHint(ui.category) }}
    </p>
  </div>
  <div ref="cardRef" class="catalog-card">
    <div class="catalog-row">
      <Button
        type="primary"
        :disabled="disabled"
        data-testid="add-message"
        @click="create"
      >
        {{ t('addMessage') }} </Button
      ><span class="catalog-muted">{{ t('inlineHint') }}</span>
    </div>
    <div class="catalog-table-wrap">
      <table
        class="catalog-table catalog-messages-table"
        data-testid="messages-table"
      >
        <thead>
          <tr>
            <th>{{ t('messageKey') }}</th>
            <th>{{ t('zh') }} <code>zh-CN</code></th>
            <th>English <code>en-US</code></th>
            <th>{{ t('status') }}</th>
            <th>{{ t('actions') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="path in rows"
            :key="JSON.stringify(path)"
            :data-message-key="path.join('.')"
          >
            <td>
              <code>{{ path.join('.') }}</code
              ><small>{{ ui.category }}</small>
            </td>
            <td>
              <Input.TextArea
                :value="value('zh-CN', path)"
                :aria-label="`${path.join('.')} zh-CN`"
                :disabled="disabled"
                :status="!value('zh-CN', path) ? 'warning' : undefined"
                :auto-size="{ minRows: 1, maxRows: 4 }"
                @update:value="(next) => set('zh-CN', path, next)"
              /><small v-if="!value('zh-CN', path)" class="catalog-warning">{{
                t('translation')
              }}</small>
            </td>
            <td>
              <Input.TextArea
                :value="value('en-US', path)"
                :aria-label="`${path.join('.')} en-US`"
                :disabled="disabled"
                :status="!value('en-US', path) ? 'warning' : undefined"
                :auto-size="{ minRows: 1, maxRows: 4 }"
                @update:value="(next) => set('en-US', path, next)"
              /><small v-if="!value('en-US', path)" class="catalog-warning">{{
                t('translation')
              }}</small>
            </td>
            <td>
              <Tag
                :color="
                  !value('zh-CN', path) || !value('en-US', path)
                    ? 'orange'
                    : 'green'
                "
              >
                {{
                  t(
                    !value('zh-CN', path) || !value('en-US', path)
                      ? 'missing'
                      : 'complete',
                  )
                }}
              </Tag>
            </td>
            <td>
              <Button
                type="link"
                danger
                :disabled="disabled"
                @click="remove(path)"
              >
                {{ t('delete') }}
              </Button>
            </td>
          </tr>
          <tr v-if="!rows.length">
            <td colspan="5">{{ t('empty') }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <Pagination
      :current="ui.messagePage"
      :total="filtered.length"
      :page-size="pageSize"
      show-size-changer
      :show-total="(count: number) => $t('system.table.total', { count })"
      @change="changePage"
    />
  </div>
  <Drawer
    :open="ui.buffer?.kind === 'message'"
    :title="t('addMessage')"
    :width="600"
    :mask-closable="false"
    @close="close"
  >
    <div
      v-if="ui.buffer?.kind === 'message'"
      data-testid="message-editor"
      class="catalog-editor catalog-editor-scroll"
      ref="formBody"
      @scroll="
        (event) => (ui.bufferScroll = (event.target as HTMLElement).scrollTop)
      "
    >
      <FormItem :label="t('category')">
        <Segmented
          v-model:value="ui.buffer.category"
          class="catalog-scope-switch"
          :disabled="disabled"
          :options="messageCategories"
          :aria-label="t('category')"
          aria-describedby="developer-message-editor-category-hint"
        />
      </FormItem>
      <p id="developer-message-editor-category-hint" class="catalog-muted">
        {{ categoryHint(ui.buffer.category) }}
      </p>
      <FormItem
        :label="t('messageKey')"
        required
        :validate-status="error ? 'error' : undefined"
        :help="error ? t(error) : t('messagePathHint')"
      >
        <Input
          v-model:value="ui.buffer.key"
          :aria-label="t('identifier')"
          :disabled="disabled"
          data-testid="message-key"
        />
      </FormItem>
      <FormItem :label="t('zh')">
        <Input.TextArea
          v-model:value="ui.buffer.zh"
          :aria-label="t('zh')"
          :disabled="disabled"
          data-testid="message-zh"
        />
      </FormItem>
      <FormItem label="English">
        <Input.TextArea
          v-model:value="ui.buffer.en"
          aria-label="English"
          :disabled="disabled"
          data-testid="message-en"
        />
      </FormItem>
      <p class="catalog-muted">{{ t('bufferSaved') }}</p>
    </div>
    <template #footer>
      <div class="catalog-actions">
        <Button @click="close">{{ t('cancel') }}</Button
        ><Button
          type="primary"
          :disabled="disabled"
          data-testid="apply-message"
          @click="apply"
        >
          {{ t('applyDraft') }}
        </Button>
      </div>
    </template>
  </Drawer>
</template>
