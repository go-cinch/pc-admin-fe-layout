import { useEffect, useRef, useState } from "react";
import { useBlocker } from "react-router";
import { registerCloseGuard } from "@/layout/navigationGuard";
import { useTranslation } from "react-i18next";
import PageMeta from "@/components/common/PageMeta";
import Switch from "@/components/form/switch/Switch";
import NotFound from "@/pages/OtherPage/NotFound";
import {
  CircleAlertIcon,
  CheckCircleIcon,
  CompareArrowsIcon,
  FilePenLineIcon,
  FolderKeyIcon,
  FolderTreeIcon,
  HardDriveIcon,
  LanguagesIcon,
  LayersIcon,
  MessageSquareTextIcon,
  UploadIcon,
} from "@/icons";
import { AButton, AdminDrawer, panelClass, useAdminTimezone } from "./admin-ui";
import SimpleSelect from "./SimpleSelect";
import CatalogTranslations from "./developer/CatalogTranslations";
import useCatalogDraft from "./developer/useCatalogDraft";
import {
  assign,
  clone,
  editor,
  initialUI,
  isCatalog,
  merge,
  normalizeCatalog,
  text,
  type Catalog,
  type Draft,
} from "./developer/catalog-model";
import {
  createResourceEditor,
  applyResourceEditor,
  menuPathConflict,
} from "./developer/resource-editor-model";
import ResourceEditor, { Field } from "./developer/ResourceEditor";
import {
  moveResource,
  moveReference,
  canMoveResource,
  type ResourceDestination,
} from "./developer/resource-movement";
import ResourceTree from "./developer/ResourceTree";
import { resourceChildren, childOrderKey } from "./components/resource-order";
import {
  groupWords,
  groupNames,
  changePermissionGroup,
  removePermissionGroup,
  recordGroupRename,
  legacyGroupRenames,
  isValidActionGroup,
} from "./components/action-group-model";
import { getAdminSummary } from "@/utils/admin/service";
import { adminDate, type SummaryGroup } from "@/utils/admin/model";
import {
  legacyResourceRenames,
  readRenameMap,
  mergeKeyRenames,
} from "./developer/resource-renames";

const tabs = [
  { key: "languages", Icon: LanguagesIcon },
  { key: "scopes", Icon: LayersIcon },
  { key: "resources", Icon: FolderTreeIcon },
  { key: "groups", Icon: FolderKeyIcon },
  { key: "messages", Icon: MessageSquareTextIcon },
  { key: "diff", Icon: CompareArrowsIcon },
];

export default function DeveloperWorkspace() {
  const state = useCatalogDraft();
  const { t, i18n } = useTranslation();
  const d = (key: string) => String(t(`developer.${key}`));
  const timezone = useAdminTimezone();
  const file = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [moveKey, setMoveKey] = useState("");
  const [destination, setDestination] = useState("");
  const [confirm, setConfirm] = useState<"discard" | "publish" | "import" | "">(
    "",
  );
  const [removeTarget, setRemoveTarget] = useState("");
  const [draftDrawer, setDraftDrawer] = useState(false);
  const [importedDraft, setImportedDraft] = useState<{
    document: Catalog;
    ui?: Draft["ui"];
  }>();
  const [conflictChoices, setConflictChoices] = useState<
    Record<string, "online" | "local">
  >({});
  const [notice, setNotice] = useState("");
  const [groupUsage, setGroupUsage] = useState<SummaryGroup[]>();
  const [groupUsageFailed, setGroupUsageFailed] = useState(false);
  const [groupUsageRevision, setGroupUsageRevision] = useState(0);
  useEffect(() => {
    if (state.draft?.ui.tab !== "groups") return;
    let active = true;
    setGroupUsage(undefined);
    setGroupUsageFailed(false);
    getAdminSummary("action")
      .then((summary) => {
        if (active) setGroupUsage(summary.groups);
      })
      .catch(() => {
        if (active) setGroupUsageFailed(true);
      });
    return () => {
      active = false;
    };
  }, [state.draft?.ui.tab, groupUsageRevision]);
  const [closeResolver, setCloseResolver] = useState<
    ((allowed: boolean) => void) | null
  >(null);
  const allowNavigation = useRef(false);
  const blocker = useBlocker(
    ({ nextLocation }) =>
      !allowNavigation.current &&
      !nextLocation.pathname.startsWith("/auth/") &&
      !!(
        state.draft?.ui.resourceEditor ||
        state.draft?.ui.groupEditor ||
        state.draft?.ui.buffer
      ),
  );
  const value = state.draft?.document;
  const ui = state.draft?.ui;
  const locale = i18n.language.startsWith("zh") ? "zh-CN" : "en-US";
  useEffect(
    () =>
      registerCloseGuard("/system/developer", async () => {
        if (
          !state.draft?.ui.resourceEditor &&
          !state.draft?.ui.groupEditor &&
          !state.draft?.ui.buffer
        )
          return true;
        return await new Promise<boolean>((resolve) =>
          setCloseResolver(() => resolve),
        );
      }),
    [
      state.draft?.ui.resourceEditor,
      state.draft?.ui.groupEditor,
      state.draft?.ui.buffer,
    ],
  );
  const canEdit = state.canEdit;
  const update = state.update;
  const edit = (action: (value: Catalog, draft: Draft) => void) =>
    update((draft) => action(draft.document, draft));
  function fail(cause: unknown) {
    state.setError(cause instanceof Error ? cause.message : "invalid");
  }
  useEffect(() => {
    const before = (event: BeforeUnloadEvent) => {
      if (ui?.resourceEditor || ui?.groupEditor || ui?.buffer) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", before);
    return () => window.removeEventListener("beforeunload", before);
  }, [ui?.resourceEditor, ui?.groupEditor, ui?.buffer]);
  if (!state.canRead) return <NotFound />;
  if (!value || !ui)
    return (
      <div className={panelClass} aria-busy={state.loading}>
        {state.error ? (
          <div role="alert">
            {d(state.error)}
            <AButton onClick={() => void state.initialize()}>
              {d("retry")}
            </AButton>
          </div>
        ) : (
          d("loading")
        )}
      </div>
    );
  const label = (key: string) => text(value, locale, "resources", key) || key;
  const scope = ui.scope;
  const tab = ui.tab;
  const changeTab = (tab: string) => {
    if (ui.resourceEditor || ui.groupEditor) {
      state.setError("unsavedNodeHint");
      return;
    }
    update((draft) => {
      draft.ui.tab = tab;
    });
  };
  const executeMove = (key: string, destination: ResourceDestination) => {
    if (!canEdit || ui.resourceEditor || ui.groupEditor || ui.buffer) return;
    try {
      const result = moveResource(value, key, destination, ui.resourceRenames);
      if (!result.moved) {
        setNotice(d("positionUnchanged"));
        return;
      }
      update((draft) => {
        draft.document = result.document;
        draft.ui.resource = result.key;
        draft.ui.resourceRenames = mergeKeyRenames(
          draft.ui.resourceRenames,
          result.resourceKeys,
        );
        draft.ui.featureRenames = mergeKeyRenames(
          draft.ui.featureRenames,
          result.featureKeys,
        );
        draft.ui.expanded = draft.ui.expanded.map(
          (key) => result.resourceKeys[key] ?? key,
        );
      });
      setMoveKey("");
      setNotice(d("movedWithWords"));
    } catch (cause) {
      fail(cause);
    }
  };
  const executeReferenceMove = (
    owner: string,
    key: string,
    destination: ResourceDestination,
  ) => {
    if (!canEdit || ui.resourceEditor || ui.groupEditor || ui.buffer) return;
    try {
      const next = moveReference(value, owner, key, destination);
      if (
        resourceChildren(value.resource_catalog, owner, scope)
          .map(childOrderKey)
          .join("|") ===
        resourceChildren(next.resource_catalog, owner, scope)
          .map(childOrderKey)
          .join("|")
      ) {
        setNotice(d("positionUnchanged"));
        return;
      }
      update((draft) => {
        draft.document = next;
      });
      setNotice(d("referenceOrderSaved"));
    } catch (cause) {
      fail(cause);
    }
  };
  const selected = value.resource_catalog.resources[ui.resource];
  const groupCount = (key: string) =>
    groupUsage
      ?.filter((group) => (ui.groupRenames[group.name] ?? group.name) === key)
      .reduce((sum, group) => sum + group.count, 0);
  const groupWordInvalid =
    !!ui.groupEditor?.attempted &&
    !isValidActionGroup(
      ui.groupEditor.word.trim(),
      ui.groupEditor.original?.split(":")[0],
    );
  const groupNameMissing =
    !!ui.groupEditor?.attempted &&
    !ui.groupEditor.names[value.default_locale]?.trim();
  const exportDraft = () => {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(state.draft, null, 2)], {
        type: "application/json",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "I18N_CATALOG-draft.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  async function importFile(file?: File) {
    if (!file || !canEdit) return;
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error("importFailed");
      const data = JSON.parse(await file.text());
      const imported = isCatalog(data) ? data : data.document;
      if (!isCatalog(imported)) throw new Error("importFailed");
      setImportedDraft({ document: imported, ui: data.ui });
      setConfirm("import");
    } catch (cause) {
      fail(cause);
    }
  }
  function acceptImport() {
    if (!importedDraft) return;
    const data = importedDraft,
      imported = data.document;
    update((draft) => {
      const renames = legacyResourceRenames(draft.base, imported);
      draft.document = normalizeCatalog(imported);
      draft.ui = {
        ...initialUI(),
        tab: "diff",
        groupRenames: {
          ...legacyGroupRenames(draft.base, imported),
          ...readRenameMap(data.ui?.groupRenames),
        },
        resourceRenames: {
          ...renames.resources,
          ...readRenameMap(data.ui?.resourceRenames),
        },
        featureRenames: {
          ...renames.features,
          ...readRenameMap(data.ui?.featureRenames),
        },
      };
    });
    setImportedDraft(undefined);
  }
  async function compareOnline() {
    changeTab("diff");
    await state.refresh();
    setConflictChoices({});
  }
  async function syncOnline() {
    const latest = await state.refresh();
    if (!latest) return;
    update((draft) => {
      const result = merge(draft.base, draft.document, latest);
      const base = clone(latest);
      for (const item of result.conflicts) assign(base, item.path, item.base);
      draft.base = base;
      draft.document = result.document;
      draft.ui.tab = "groups";
    });
  }
  const tabLabel = (key: string) =>
    key === "groups" ? String(t("catalogUI.groups")) : d(key);
  return (
    <>
      <PageMeta
        title={`${d("title")} | TailAdmin`}
        description={d("subtitle")}
      />

      <div className="space-y-4" data-testid="developer-workspace">
        <section aria-label={d("title")} className={`${panelClass} flex flex-wrap items-center justify-between gap-3 py-4`}>
          <div className="flex flex-col items-start gap-1">
            <span className="inline-flex items-center gap-1.5 text-sm" role="status" data-testid="draft-status">
              {state.external || state.storageError
                ? <CircleAlertIcon aria-hidden="true" className="size-4" />
                : <CheckCircleIcon aria-hidden="true" className="size-4" />}
              {state.external
                ? t("catalogUI.external")
                : state.storageError
                  ? t("catalogUI.unsaved")
                  : canEdit
                    ? t("catalogUI.saved")
                    : t("catalogUI.readonly")}
            </span>
            {state.draft?.savedAt && (
              <span className="text-xs text-gray-500 dark:text-gray-400">
                {d("lastSaved")} {adminDate(state.draft.savedAt, timezone)}
              </span>
            )}
          </div>
          <div className="ms-auto flex flex-wrap items-center gap-2">
            <AButton disabled={!state.draft} onClick={() => setDraftDrawer(true)}>
              <FilePenLineIcon aria-hidden="true" className="size-4" />
              {d("localDraft")}
            </AButton>
            {state.canCompare && (
              <AButton
                testId="compare-online"
                disabled={!state.draft || state.loading || !!ui.resourceEditor}
                onClick={() => void compareOnline()}
              >
                <CompareArrowsIcon aria-hidden="true" className="size-4" />
                {d("compareOnline")}
                <span aria-hidden="true" className="rounded bg-gray-100 px-1.5 text-xs tabular-nums dark:bg-white/10">
                  {state.changes.length}
                </span>
              </AButton>
            )}
            <AButton
              testId="submit-catalog"
              disabled={
                !canEdit ||
                state.storageError ||
                !state.changes.length ||
                !!ui.resourceEditor ||
                !!ui.groupEditor ||
                !!ui.buffer
              }
              active
              onClick={() => {
                changeTab("diff");
                void state.preparePublish().then((ready) => {
                  if (ready) setConfirm("publish");
                });
              }}
            >
              <UploadIcon aria-hidden="true" className="size-4" />
              {d("submit")}
            </AButton>
          </div>
        </section>
        {(state.error || notice || state.external) && (
          <div
            role={state.error ? "alert" : "status"}
            className={`${panelClass} border-warning-300 text-warning-700 dark:text-warning-300`}
          >
            {state.error ? d(state.error) : notice}
            {state.external && (
              <AButton onClick={() => void state.initialize()}>
                {t("catalogUI.reload")}
              </AButton>
            )}
          </div>
        )}
        <section className={`${panelClass} min-h-100 max-h-[max(25rem,calc(100dvh-20rem))] min-w-0 overflow-auto p-0 [scrollbar-gutter:stable]`}>
          <div
            role="tablist"
            aria-label={d("title")}
            className="sticky top-0 z-20 flex items-stretch gap-6 overflow-x-auto border-b border-gray-200 bg-white px-6 dark:border-gray-700 dark:bg-gray-900"
          >
            {tabs.map(({ key, Icon }) => (
              <button
                key={key}
                id={"dev-tab-" + key}
                role="tab"
                aria-selected={tab === key}
                aria-controls={"dev-panel-" + key}
                type="button"
                onClick={() => {
                  if (
                    key === "groups" &&
                    state.canRefresh &&
                    !ui.resourceEditor &&
                    !ui.groupEditor
                  )
                    void syncOnline();
                  else changeTab(key);
                }}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 border-transparent py-4 text-sm font-medium hover:text-brand-600 focus-visible:outline-offset-[-3px] aria-selected:border-brand-500 aria-selected:text-brand-600 dark:hover:text-brand-300 dark:aria-selected:text-brand-300"
              >
                <Icon aria-hidden="true" className="size-4" />
                {tabLabel(key)}
              </button>
            ))}
          </div>
          <div
            role="tabpanel"
            id={"dev-panel-" + tab}
            aria-labelledby={"dev-tab-" + tab}
            className="p-6"
          >
            {tab === "resources" && (
              <div className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  {value.scopes.map((key) => (
                    <AButton
                      key={key}
                      active={scope === key}
                      onClick={() =>
                        update((draft) => {
                          draft.ui.scope = key;
                          draft.ui.resource = "";
                        })
                      }
                    >
                      {key}
                    </AButton>
                  ))}
                </div>
                <div className="grid gap-5 lg:grid-cols-3">
                  <aside className="space-y-3">
                    <Field
                      title={d("searchResources")}
                      value={query}
                      onChange={setQuery}
                    />
                    <AButton
                      testId="add-resource-node"
                      disabled={!canEdit}
                      onClick={() =>
                        update((draft) => {
                          draft.ui.resourceEditor = createResourceEditor(
                            draft.document,
                            scope,
                            "",
                            selected?.kind === "directory" ? ui.resource : "",
                          );
                        })
                      }
                    >
                      {d("addDirectory")}
                    </AButton>
                    <ResourceTree
                      catalog={value}
                      scope={scope}
                      query={query}
                      editable={
                        canEdit &&
                        !ui.resourceEditor &&
                        !ui.groupEditor &&
                        !ui.buffer
                      }
                      selected={ui.resource}
                      label={label}
                      onSelect={(key) =>
                        update((draft) => {
                          draft.ui.resource = key;
                        })
                      }
                      onMove={executeMove}
                      onReferenceMove={executeReferenceMove}
                    />
                  </aside>
                  <article
                    data-testid="developer-resource"
                    className="space-y-4 lg:col-span-2"
                  >
                    {ui.resourceEditor ? (
                      <>
                        <ResourceEditor
                          catalog={value}
                          editor={ui.resourceEditor}
                          disabled={!canEdit}
                          onChange={(editor) =>
                            update((draft) => {
                              draft.ui.resourceEditor = editor;
                            })
                          }
                        />
                        {state.error && (
                          <p role="alert" className="text-error-600">
                            {d(state.error)}
                          </p>
                        )}
                        <div className="flex gap-2">
                          <AButton
                            onClick={() =>
                              update((draft) => {
                                draft.ui.resourceEditor = null;
                              })
                            }
                          >
                            {d("cancel")}
                          </AButton>
                          <AButton
                            testId="save-resource-node"
                            active
                            disabled={
                              !canEdit ||
                              !!menuPathConflict(
                                value,
                                scope,
                                ui.resourceEditor,
                              )
                            }
                            onClick={() => {
                              if (!ui.resourceEditor) return;
                              try {
                                const next = applyResourceEditor(
                                  value,
                                  scope,
                                  ui.resourceEditor,
                                  ui.resourceRenames,
                                );
                                update((draft) => {
                                  draft.document = next;
                                  draft.ui.resource = ui.resourceEditor!.key;
                                  draft.ui.resourceEditor = null;
                                });
                              } catch (cause) {
                                fail(cause);
                              }
                            }}
                          >
                            {d("saveToDraft")}
                          </AButton>
                        </div>
                      </>
                    ) : selected ? (
                      <>
                        <h2 className="text-xl font-semibold">
                          {label(ui.resource)}
                        </h2>
                        <code className="block text-sm break-words">
                          {ui.resource}
                        </code>
                        <div className="flex flex-wrap gap-2">
                          <AButton
                            disabled={!canEdit}
                            onClick={() =>
                              update((draft) => {
                                draft.ui.resourceEditor = createResourceEditor(
                                  draft.document,
                                  scope,
                                  ui.resource,
                                );
                              })
                            }
                          >
                            {d("edit")}
                          </AButton>
                          {selected.kind === "directory" && (
                            <AButton
                              disabled={!canEdit}
                              onClick={() =>
                                update((draft) => {
                                  draft.ui.resourceEditor =
                                    createResourceEditor(
                                      draft.document,
                                      scope,
                                      "",
                                      ui.resource,
                                    );
                                })
                              }
                            >
                              {d("addResource")}
                            </AButton>
                          )}
                          <AButton
                            disabled={!canEdit}
                            onClick={() => {
                              setMoveKey(ui.resource);
                              setDestination(selected.parent ?? "");
                            }}
                          >
                            {d("moveTo")}
                          </AButton>
                          <AButton
                            disabled={!canEdit}
                            danger
                            onClick={() => setRemoveTarget(ui.resource)}
                          >
                            {d("delete")}
                          </AButton>
                        </div>
                        <dl className="grid gap-3 sm:grid-cols-2">
                          {Object.entries(selected.entries ?? {}).map(
                            ([key, entry]) => (
                              <div
                                key={key}
                                className="rounded-lg border border-gray-200 p-3 dark:border-gray-700"
                              >
                                <dt className="font-medium">{key}</dt>
                                <dd>{entry.path}</dd>
                              </div>
                            ),
                          )}
                        </dl>
                        {Object.entries(selected.operations ?? {}).map(
                          ([operation, binding]) => (
                            <section
                              key={operation}
                              className="space-y-2 rounded-lg border border-gray-200 p-3 dark:border-gray-700"
                            >
                              <h3 className="font-semibold">
                                {t(`operations.${operation}`, {
                                  defaultValue: operation,
                                })}
                              </h3>
                              {binding.button_keys.map((key) => (
                                <details
                                  key={key}
                                  className="rounded border border-gray-200 p-2 dark:border-gray-700"
                                >
                                  <summary className="cursor-pointer">
                                    {text(value, locale, "features", key) ||
                                      key}
                                  </summary>
                                  <pre className="mt-2 max-h-64 overflow-auto text-xs whitespace-pre-wrap">
                                    {JSON.stringify(
                                      value.resource_catalog.buttons[key],
                                      null,
                                      2,
                                    )}
                                  </pre>
                                </details>
                              ))}
                            </section>
                          ),
                        )}
                        {(selected.references ?? []).map((key) => (
                          <button
                            key={key}
                            className="block text-brand-500 hover:underline"
                            type="button"
                            onClick={() =>
                              update((draft) => {
                                draft.ui.resource = key;
                              })
                            }
                          >
                            ↗ {label(key)} ·{" "}
                            {(selected.reference_operations?.[key] ?? []).join(
                              ", ",
                            )}
                          </button>
                        ))}
                      </>
                    ) : (
                      <p>{d("selectResource")}</p>
                    )}
                  </article>
                </div>
              </div>
            )}
            {tab === "languages" && (
              <div className="space-y-4">
                <SimpleSelect
                  ariaLabel={d("defaultLocale")}
                  value={value.default_locale}
                  options={value.locales
                    .filter((item) => item.enabled)
                    .map((item) => ({ value: item.tag, label: item.name }))}
                  onChange={(locale) =>
                    edit((document) => {
                      document.default_locale = String(locale);
                    })
                  }
                />
                {value.locales.map((item, index) => (
                  <div
                    className="grid gap-3 rounded-lg border border-gray-200 p-3 md:grid-cols-3 dark:border-gray-700"
                    key={index}
                  >
                    <Field
                      title={d("localeTag")}
                      value={item.tag}
                      onChange={(tag) =>
                        edit((document) => {
                          const old = document.locales[index].tag;
                          document.locales[index].tag = tag;
                          if (document.messages[old]) {
                            document.messages[tag] = document.messages[old];
                            delete document.messages[old];
                          }
                          if (document.default_locale === old)
                            document.default_locale = tag;
                        })
                      }
                    />
                    <Field
                      title={d("localeName")}
                      value={item.name}
                      onChange={(name) =>
                        edit((document) => {
                          document.locales[index].name = name;
                        })
                      }
                    />
                    <Switch
                      checked={item.enabled}
                      label={d("enabled")}
                      onChange={(enabled) =>
                        edit((document) => {
                          if (!enabled && document.default_locale === item.tag)
                            throw new Error("defaultLocaleRequired");
                          document.locales[index].enabled = enabled;
                        })
                      }
                    />
                    <AButton
                      disabled={!canEdit || item.tag === value.default_locale}
                      danger
                      onClick={() =>
                        edit((document) => {
                          document.locales.splice(index, 1);
                          delete document.messages[item.tag];
                        })
                      }
                    >
                      {d("delete")}
                    </AButton>
                  </div>
                ))}
                <AButton
                  disabled={!canEdit}
                  onClick={() =>
                    edit((document) => {
                      document.locales.push({
                        tag: "",
                        name: "",
                        enabled: false,
                      });
                    })
                  }
                >
                  {d("addLocale")}
                </AButton>
              </div>
            )}
            {tab === "groups" && (
              <div className="space-y-3">
                {groupUsageFailed && (
                  <p role="alert">
                    {d("loadFailed")}
                    <AButton
                      onClick={() =>
                        setGroupUsageRevision((value) => value + 1)
                      }
                    >
                      {d("retry")}
                    </AButton>
                  </p>
                )}
                <AButton
                  disabled={!canEdit}
                  onClick={() =>
                    update((draft) => {
                      draft.ui.groupEditor = {
                        original: "",
                        word: `${scope}:system:`,
                        names: Object.fromEntries(
                          value.locales.map((locale) => [locale.tag, ""]),
                        ),
                        attempted: false,
                        isDefault: false,
                      };
                    })
                  }
                >
                  {d("addGroup")}
                </AButton>
                {[
                  ...new Set([
                    ...(value.group_order ?? []),
                    ...groupWords(value),
                  ]),
                ].map((key, index, keys) => (
                  <div
                    key={key}
                    className="flex flex-wrap items-center gap-2 rounded-lg border border-gray-200 p-3 dark:border-gray-700"
                  >
                    <span className="min-w-0 flex-1 break-words">
                      {groupNames(value, key)[locale] || key} ·{" "}
                      {groupCount(key) ?? "…"}
                      <code className="ms-2 text-xs">{key}</code>
                    </span>
                    <AButton
                      disabled={!canEdit || index === 0}
                      onClick={() =>
                        edit((document) => {
                          const order = [...keys];
                          [order[index - 1], order[index]] = [
                            order[index],
                            order[index - 1],
                          ];
                          document.group_order = order;
                        })
                      }
                    >
                      ↑
                    </AButton>
                    <AButton
                      disabled={!canEdit || index === keys.length - 1}
                      onClick={() =>
                        edit((document) => {
                          const order = [...keys];
                          [order[index + 1], order[index]] = [
                            order[index],
                            order[index + 1],
                          ];
                          document.group_order = order;
                        })
                      }
                    >
                      ↓
                    </AButton>
                    <AButton
                      disabled={!canEdit}
                      onClick={() =>
                        update((draft) => {
                          draft.ui.groupEditor = {
                            original: key,
                            word: key,
                            names: groupNames(value, key),
                            attempted: false,
                            type: ui.groupTypes[key] ?? 0,
                            isDefault: value.group_defaults?.[key] === true,
                          };
                        })
                      }
                    >
                      {d("edit")}
                    </AButton>
                    <AButton
                      danger
                      disabled={
                        !canEdit ||
                        groupCount(key) !== 0 ||
                        Object.values(value.resource_catalog.resources).some(
                          (node) => node.permission_group === key,
                        )
                      }
                      onClick={() =>
                        update((draft) => {
                          draft.document = removePermissionGroup(
                            draft.document,
                            key,
                          );
                        })
                      }
                    >
                      {d("delete")}
                    </AButton>
                  </div>
                ))}
              </div>
            )}
            {tab === "scopes" && (
              <div className="space-y-3">
                {value.scopes.map((key) => (
                  <div key={key} className="flex items-center gap-3">
                    <code className="flex-1">{key}</code>
                    <AButton
                      danger
                      disabled={
                        !canEdit ||
                        Object.keys(value.resource_catalog.resources).some(
                          (resource) => resource.startsWith(`${key}:`),
                        )
                      }
                      onClick={() =>
                        edit((document) => {
                          document.scopes = document.scopes.filter(
                            (scope) => scope !== key,
                          );
                        })
                      }
                    >
                      {d("delete")}
                    </AButton>
                  </div>
                ))}
                <Field
                  title={d("scope")}
                  value={ui.newScope}
                  onChange={(value) =>
                    update((draft) => {
                      draft.ui.newScope = value;
                    })
                  }
                />
                <AButton
                  disabled={!canEdit}
                  onClick={() =>
                    edit((document, draft) => {
                      const key = draft.ui.newScope.trim();
                      if (
                        !/^[a-z][a-z0-9_-]*$/.test(key) ||
                        document.scopes.includes(key)
                      )
                        throw new Error("invalid");
                      document.scopes.push(key);
                      draft.ui.newScope = "";
                    })
                  }
                >
                  {d("addScope")}
                </AButton>
              </div>
            )}
            {tab === "messages" && (
              <CatalogTranslations
                canEdit={canEdit}
                catalog={value}
                filters={ui}
                onChangeFilters={(patch) => update((draft) => Object.assign(draft.ui, patch))}
                onChangeMessage={(locale, path, translation) => edit((document) => {
                  assign(document.messages, [locale, ui.category, ...path], translation);
                })}
                onCreate={() => update((draft) => {
                  draft.ui.buffer = { ...editor("message"), category: ui.category };
                })}
                onDelete={path => edit((document) => {
                  for (const locale of document.locales) {
                    assign(document.messages, [locale.tag, ui.category, ...path], undefined);
                  }
                })}
                onOpenResources={() => changeTab("resources")}
              />
            )}
            {tab === "diff" && (
              <div className="space-y-4">
                <h2 className="font-semibold">
                  {t("catalogUI.compare")} · {state.changes.length}
                </h2>
                <AButton
                  disabled={!canEdit || !state.online}
                  onClick={() =>
                    update((draft) => {
                      if (!state.online) return;
                      const result = merge(
                        draft.base,
                        draft.document,
                        state.online,
                      );
                      const base = clone(state.online);
                      for (const conflict of result.conflicts)
                        assign(base, conflict.path, conflict.base);
                      draft.document = result.document;
                      draft.base = base;
                    })
                  }
                >
                  {d("mergeOnline")}
                </AButton>
                {!!state.conflicts.length && (
                  <section
                    data-testid="catalog-conflicts"
                    className="grid gap-3"
                  >
                    {state.conflicts.map((conflict) => {
                      const key = JSON.stringify(conflict.path);
                      return (
                        <article
                          key={key}
                          data-field-path={key}
                          className="rounded-lg border border-warning-400 p-3"
                        >
                          <strong className="break-all">
                            {conflict.path.join(" / ")}
                          </strong>
                          <div className="grid gap-3 md:grid-cols-2">
                            {[conflict.before, conflict.after].map((v, i) => (
                              <div key={i} className="min-w-0">
                                <p className="mb-1 text-xs font-medium text-gray-500 dark:text-gray-400">
                                  {d(i === 0 ? "onlineLatest" : "localDraft")}
                                </p>
                                <pre
                                  data-testid={
                                    i === 0
                                      ? "conflict-online"
                                      : "conflict-local"
                                  }
                                  className="max-h-64 overflow-auto text-sm break-all whitespace-pre-wrap"
                                >
                                  {v === undefined
                                    ? "—"
                                    : typeof v === "string"
                                      ? v
                                      : JSON.stringify(v, null, 2)}
                                </pre>
                              </div>
                            ))}
                          </div>
                          <div className="mt-3 flex gap-2">
                            {(["online", "local"] as const).map((side) => (
                              <AButton
                                key={side}
                                disabled={!canEdit}
                                active={conflictChoices[key] === side}
                                onClick={() =>
                                  setConflictChoices((old) => ({
                                    ...old,
                                    [key]: side,
                                  }))
                                }
                              >
                                {d(
                                  side === "online" ? "useOnline" : "keepLocal",
                                )}
                              </AButton>
                            ))}
                          </div>
                        </article>
                      );
                    })}
                    <AButton
                      disabled={
                        !canEdit ||
                        state.conflicts.some(
                          (item) => !conflictChoices[JSON.stringify(item.path)],
                        )
                      }
                      onClick={() => {
                        update((draft) => {
                          for (const item of state.conflicts) {
                            if (
                              conflictChoices[JSON.stringify(item.path)] ===
                              "online"
                            )
                              assign(draft.document, item.path, item.before);
                            assign(draft.base, item.path, item.before);
                          }
                        });
                        setConflictChoices({});
                      }}
                    >
                      {d("applyMerge")}
                    </AButton>
                  </section>
                )}
                <div
                  data-testid="catalog-validation-errors"
                  role={
                    state.problems.some((problem) => !problem.warning)
                      ? "alert"
                      : undefined
                  }
                >
                  {state.problems.map((problem, index) => (
                    <p
                      key={index}
                      className={
                        problem.warning ? "text-warning-600" : "text-error-600"
                      }
                    >
                      {d(problem.code)}: {problem.path.join(" / ")}
                    </p>
                  ))}
                </div>
                {!state.changes.length && <p>{d("noDifferences")}</p>}
                {state.changes.map((change, index) => (
                  <details
                    data-testid="catalog-diff-row"
                    key={index}
                    className="rounded-lg border border-gray-200 p-3 dark:border-gray-700"
                  >
                    <summary className="cursor-pointer break-words">
                      {d(change.kind)} · {change.path.join(" / ")}
                    </summary>
                    <div className="mt-3 grid gap-3 md:grid-cols-2">
                      {[change.before, change.after].map((content, side) => (
                        <div key={side} className="min-w-0">
                          <h3 className="mb-1 text-xs font-medium text-gray-600 dark:text-gray-300">
                            {d(side === 0 ? "onlineLatest" : "localDraft")}
                          </h3>
                          <pre className="font-mono max-h-64 min-h-8 overflow-auto rounded-lg bg-gray-50 p-2 text-xs break-all whitespace-pre-wrap dark:bg-gray-800">
                            {content === undefined
                              ? "—"
                              : typeof content === "string"
                                ? content
                                : JSON.stringify(content, null, 2)}
                          </pre>
                        </div>
                      ))}
                    </div>
                  </details>
                ))}
              </div>
            )}
          </div>
        </section>
        {state.draft && (
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-gray-500 dark:text-gray-400">
            <span className="inline-flex items-center gap-1.5">
              <HardDriveIcon aria-hidden="true" className="size-3.5" />
              {d("localOnlyHint")}
            </span>
            <div className="flex items-center gap-3 tabular-nums">
              <span>{d("pending")} <strong>{state.changes.length}</strong></span>
              <span className={state.problems.length ? "text-error-600 dark:text-error-300" : undefined}>
                {d("errors")} <strong>{state.problems.length}</strong>
              </span>
              <span className={state.conflicts.length ? "text-warning-700 dark:text-warning-300" : undefined}>
                {d("conflicts")} <strong>{state.conflicts.length}</strong>
              </span>
            </div>
          </div>
        )}
      </div>
      <AdminDrawer
        open={!!removeTarget}
        title={d("deleteConfirm")}
        onClose={() => setRemoveTarget("")}
        footer={
          <AButton
            danger
            onClick={() => {
              edit((document) => {
                const nodes = document.resource_catalog.resources;
                if (
                  Object.values(nodes).some(
                    (node) =>
                      node.parent === removeTarget ||
                      node.references?.includes(removeTarget),
                  )
                )
                  throw new Error("referenceInUse");
                for (const operation of Object.values(
                  nodes[removeTarget]?.operations ?? {},
                ))
                  for (const feature of operation.button_keys) {
                    delete document.resource_catalog.buttons[feature];
                    for (const messages of Object.values(document.messages))
                      if (
                        messages.frontend &&
                        typeof messages.frontend === "object"
                      )
                        Reflect.deleteProperty(
                          (messages.frontend as Record<string, object>)
                            .features ?? {},
                          feature,
                        );
                  }
                delete nodes[removeTarget];
                for (const node of Object.values(nodes))
                  if (node.child_order)
                    node.child_order = node.child_order.filter(
                      (item) => item.key !== removeTarget,
                    );
                for (const messages of Object.values(document.messages))
                  if (
                    messages.frontend &&
                    typeof messages.frontend === "object"
                  )
                    Reflect.deleteProperty(
                      (messages.frontend as Record<string, object>).resources ??
                        {},
                      removeTarget,
                    );
              });
              setRemoveTarget("");
            }}
          >
            {d("delete")}
          </AButton>
        }
      >
        <code>{removeTarget}</code>
      </AdminDrawer>
      <AdminDrawer
        open={draftDrawer}
        title={d("localDraft")}
        onClose={() => setDraftDrawer(false)}
      >
        <div className="grid gap-3" data-testid="catalog-local-draft">
          <code>I18N_CATALOG</code>
          {state.canRefresh && (
            <AButton
              disabled={state.loading}
              onClick={() => void state.refresh()}
            >
              {d("fetchOnline")}
            </AButton>
          )}
          <AButton onClick={exportDraft}>{d("exportDraft")}</AButton>
          <AButton disabled={!canEdit} onClick={() => file.current?.click()}>
            {d("import")}
          </AButton>
          <input
            data-testid="import-catalog-draft"
            ref={file}
            type="file"
            hidden
            accept="application/json,.json"
            onChange={(event) => {
              void importFile(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <AButton disabled={!canEdit} onClick={() => setConfirm("discard")}>
            {d("discardDraft")}
          </AButton>
        </div>
      </AdminDrawer>
      <AdminDrawer
        open={!!ui.groupEditor}
        title={d("editGroup")}
        onClose={() =>
          update((draft) => {
            draft.ui.groupEditor = null;
          })
        }
        footer={
          <AButton
            disabled={!canEdit}
            active
            onClick={() => {
              try {
                const group = ui.groupEditor!;
                update((draft) => {
                  draft.ui.groupEditor!.attempted = true;
                });
                if (
                  !isValidActionGroup(
                    group.word.trim(),
                    group.original?.split(":")[0],
                  ) ||
                  !group.names[value.default_locale]?.trim()
                )
                  return;
                const word = group.word.trim();
                const next = changePermissionGroup(
                  value,
                  group.original || undefined,
                  word,
                  group.names,
                  group.isDefault,
                );
                update((draft) => {
                  draft.document = next;
                  draft.ui.groupTypes[word] = group.type ?? 0;
                  if (group.original && group.original !== word) {
                    delete draft.ui.groupTypes[group.original];
                    draft.ui.groupRenames = recordGroupRename(
                      draft.ui.groupRenames,
                      group.original,
                      word,
                    );
                  }
                  draft.ui.groupEditor = null;
                });
              } catch (cause) {
                fail(cause);
              }
            }}
          >
            {d("saveToDraft")}
          </AButton>
        }
      >
        {ui.groupEditor && (
          <div className="space-y-3">
            <Field
              error={groupWordInvalid}
              title={d("identifier")}
              value={ui.groupEditor.word}
              onChange={(word) =>
                update((draft) => {
                  draft.ui.groupEditor!.word = word;
                })
              }
            />
            {groupWordInvalid && (
              <p role="alert" className="text-error-600">
                {d("invalidGroupWord")}
              </p>
            )}
            {value.locales.map((locale) => (
              <Field
                key={locale.tag}
                error={groupNameMissing && locale.tag === value.default_locale}
                title={locale.name}
                value={ui.groupEditor!.names[locale.tag] ?? ""}
                onChange={(name) =>
                  update((draft) => {
                    draft.ui.groupEditor!.names[locale.tag] = name;
                  })
                }
              />
            ))}
            {groupNameMissing && (
              <p role="alert" className="text-error-600">
                {d("groupNameRequired")}
              </p>
            )}
            <SimpleSelect
              ariaLabel={d("groupType")}
              value={ui.groupEditor.type ?? 0}
              options={[0, 1, 2].map((type) => ({
                value: type,
                label: d(
                  ["groupTypeNormal", "groupTypeDefault", "groupTypeRisk"][
                    type
                  ],
                ),
              }))}
              onChange={(type) =>
                update((draft) => {
                  draft.ui.groupEditor!.type = Number(type) as 0 | 1 | 2;
                })
              }
            />
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {d("groupTypeHint")}
            </p>
            <Switch
              checked={ui.groupEditor.isDefault}
              label={d("defaultGroup")}
              onChange={(isDefault) =>
                update((draft) => {
                  draft.ui.groupEditor!.isDefault = isDefault;
                })
              }
            />
            {state.error && (
              <p role="alert" className="text-error-600">
                {d(state.error)}
              </p>
            )}
          </div>
        )}
      </AdminDrawer>
      <AdminDrawer
        open={!!moveKey}
        title={d("moveTo")}
        onClose={() => setMoveKey("")}
        footer={
          <AButton
            active
            disabled={!canEdit || !canMoveResource(value, moveKey, destination)}
            onClick={() => executeMove(moveKey, { parent: destination })}
          >
            {d("confirmMove")}
          </AButton>
        }
      >
        <SimpleSelect
          ariaLabel={d("selectMoveDirectory")}
          value={destination}
          options={[
            { value: "", label: d("root") },
            ...Object.entries(value.resource_catalog.resources)
              .filter(
                ([key, node]) =>
                  node.kind === "directory" &&
                  canMoveResource(value, moveKey, key),
              )
              .map(([key]) => ({ value: key, label: label(key) })),
          ]}
          onChange={(value) => setDestination(String(value))}
        />
      </AdminDrawer>
      <AdminDrawer
        open={!!ui.buffer}
        title={d("addMessage")}
        onClose={() =>
          update((draft) => {
            draft.ui.buffer = null;
          })
        }
        footer={
          <AButton
            testId="apply-message"
            active
            disabled={!canEdit}
            onClick={() =>
              edit((document, draft) => {
                const buffer = draft.ui.buffer!;
                if (
                  !buffer.key.trim() ||
                  !buffer.zh.trim() ||
                  !buffer.en.trim()
                )
                  throw new Error("required");
                for (const [locale, text] of [
                  ["zh-CN", buffer.zh],
                  ["en-US", buffer.en],
                ])
                  assign(
                    document.messages,
                    [locale, buffer.category, ...buffer.key.split(".")],
                    text,
                  );
                draft.ui.buffer = null;
              })
            }
          >
            {d("saveToDraft")}
          </AButton>
        }
      >
        {ui.buffer && (
          <div data-testid="message-editor" className="space-y-3">
            {(["key", "zh", "en"] as const).map((key) => (
              <Field
                key={key}
                testId={`message-${key}`}
                title={d(
                  key === "key"
                    ? "identifier"
                    : key === "zh"
                      ? "nameZh"
                      : "nameEn",
                )}
                value={ui.buffer![key]}
                onChange={(value) =>
                  update((draft) => {
                    draft.ui.buffer![key] = value;
                  })
                }
              />
            ))}
          </div>
        )}
      </AdminDrawer>
      <AdminDrawer
        open={blocker.state === "blocked" || !!closeResolver}
        title={d("unsavedNodeTitle")}
        onClose={() => {
          if (blocker.state === "blocked") blocker.reset();
          closeResolver?.(false);
          setCloseResolver(null);
        }}
        footer={
          <>
            <AButton
              onClick={() => {
                if (blocker.state === "blocked") blocker.reset();
                closeResolver?.(false);
                setCloseResolver(null);
              }}
            >
              {d("continue")}
            </AButton>
            <AButton
              danger
              onClick={() => {
                allowNavigation.current = true;
                update((draft) => {
                  draft.ui.resourceEditor = null;
                  draft.ui.groupEditor = null;
                  draft.ui.buffer = null;
                });
                closeResolver?.(true);
                setCloseResolver(null);
                if (blocker.state === "blocked") blocker.proceed();
              }}
            >
              {d("discardAndLeave")}
            </AButton>
          </>
        }
      >
        <p>{d("unsavedNodeHint")}</p>
      </AdminDrawer>
      <AdminDrawer
        open={!!confirm}
        title={d(
          confirm === "publish"
            ? "submitConfirm"
            : confirm === "import"
              ? "importConfirm"
              : "discardConfirm",
        )}
        onClose={() => setConfirm("")}
        footer={
          <>
            <AButton onClick={() => setConfirm("")}>{d("cancel")}</AButton>
            <AButton
              active
              onClick={() => {
                if (confirm === "import") acceptImport();
                else if (confirm === "discard")
                  update((draft) => {
                    if (!state.online) return;
                    draft.base = clone(state.online);
                    draft.document = clone(state.online);
                    draft.ui = initialUI();
                  });
                else
                  void state.publish().then((success) => {
                    if (success) setNotice(d("submitSuccess"));
                  });
                setConfirm("");
              }}
            >
              {confirm === "publish"
                ? d("submit")
                : confirm === "import"
                  ? d("import")
                  : d("discard")}
            </AButton>
          </>
        }
      >
        <p>{d(confirm === "publish" ? "submitConfirmHint" : "discardHint")}</p>
        <p className="mt-3">{state.changes.length}</p>
      </AdminDrawer>
    </>
  );
}
