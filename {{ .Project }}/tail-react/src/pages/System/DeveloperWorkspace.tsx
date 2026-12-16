import { useEffect, useRef, useState } from "react";
import { useBlocker } from "react-router";
import { useTranslation } from "react-i18next";
import PageMeta from "@/components/common/PageMeta";
import { Modal } from "@/components/ui/modal";
import { registerCloseGuard } from "@/layout/navigationGuard";
import NotFound from "@/pages/OtherPage/NotFound";
import {
  CheckCircleIcon,
  CircleAlertIcon,
  CloseLineIcon,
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
import { adminDate } from "@/utils/admin/model";
import { AButton, AdminDrawer, panelClass, useAdminTimezone } from "./admin-ui";
import { legacyGroupRenames } from "./components/action-group-model";
import CatalogDiff from "./developer/CatalogDiff";
import CatalogGroups from "./developer/CatalogGroups";
import CatalogLanguages from "./developer/CatalogLanguages";
import CatalogResources from "./developer/CatalogResources";
import CatalogScopes from "./developer/CatalogScopes";
import CatalogTranslations from "./developer/CatalogTranslations";
import {
  assign,
  at,
  editor,
  isCatalog,
  messageCategories,
  normalizeCatalog,
  type Catalog,
  type Draft,
} from "./developer/catalog-model";
import { fieldClass } from "./developer/ResourceEditor";
import {
  legacyResourceRenames,
  pendingResourceRenames,
  readRenameMap,
} from "./developer/resource-renames";
import useCatalogDraft from "./developer/useCatalogDraft";

const tabs = [
  { key: "languages", labelKey: "languages", Icon: LanguagesIcon },
  { key: "scopes", labelKey: "scopes", Icon: LayersIcon },
  { key: "resources", labelKey: "resources", Icon: FolderTreeIcon },
  { key: "groups", labelKey: "permissionGroups", Icon: FolderKeyIcon },
  { key: "messages", labelKey: "messages", Icon: MessageSquareTextIcon },
  { key: "diff", labelKey: "diff", Icon: CompareArrowsIcon },
] as const;

export default function DeveloperWorkspace() {
  const state = useCatalogDraft();
  const { t } = useTranslation();
  const d = (key: string) => String(t(`developer.${key}`));
  const timezone = useAdminTimezone();
  const importInputRef = useRef<HTMLInputElement>(null);
  const contentRef = useRef<HTMLElement>(null);

  const [draftDrawer, setDraftDrawer] = useState(false);
  const [confirm, setConfirm] = useState<
    "" | "discard" | "publish" | "import" | "discardMessage"
  >("");
  const [importedDraft, setImportedDraft] = useState<{
    document: Catalog;
    groupRenames: Record<string, string>;
    resourceRenames: Record<string, string>;
    featureRenames: Record<string, string>;
  }>();
  const [notice, setNotice] = useState("");
  const [messageError, setMessageError] = useState("");
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);
  const [closeResolver, setCloseResolver] = useState<
    ((allowed: boolean) => void) | null
  >(null);
  const allowNavigation = useRef(false);

  const value = state.draft?.document;
  const ui = state.draft?.ui;
  const canEdit = state.canEdit;
  const errors = state.problems.filter((problem) => !problem.warning);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  const blocker = useBlocker(
    ({ nextLocation }) =>
      !allowNavigation.current &&
      !nextLocation.pathname.startsWith("/auth/") &&
      !!ui?.resourceEditor,
  );

  useEffect(
    () =>
      registerCloseGuard("/system/developer", async () => {
        if (!ui?.resourceEditor) return true;
        return await new Promise<boolean>((resolve) =>
          setCloseResolver(() => resolve),
        );
      }),
    [ui?.resourceEditor],
  );

  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (state.canRead && ui?.resourceEditor) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [state.canRead, ui?.resourceEditor]);

  if (!state.canRead) return <NotFound />;

  if (!value || !ui) {
    return (
      <>
        <PageMeta title={`${d("title")} | TailAdmin`} description={d("subtitle")} />
        <div className="space-y-4" aria-busy={state.loading} aria-label={d("title")}>
          {state.error ? (
            <div
              role="alert"
              className={`${panelClass} flex flex-wrap items-center justify-between gap-3 border-error-200 bg-error-50 text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300`}
            >
              <span className="inline-flex items-center gap-2 text-sm">
                <CircleAlertIcon aria-hidden="true" className="size-4 shrink-0" />
                {d(
                  ["gateway", "loadFailed"].includes(state.error)
                    ? "initialLoadFailed"
                    : state.error,
                )}
              </span>
              <AButton disabled={state.loading} onClick={() => void state.initialize()}>
                {d("retry")}
              </AButton>
            </div>
          ) : (
            <div data-testid="catalog-page-skeleton" className="space-y-4">
              <div
                className={`${panelClass} flex flex-wrap items-center justify-between gap-3 py-4`}
              >
                <div className="space-y-1.5">
                  <div className="h-4 w-32 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                  <div className="h-3 w-44 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                </div>
                <div className="flex gap-2">
                  <div className="h-9 w-24 rounded-lg bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                  <div className="h-9 w-28 rounded-lg bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                  <div className="h-9 w-24 rounded-lg bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                </div>
              </div>
              <div className="min-h-100 rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
                <div className="flex gap-6 border-b border-gray-200 px-6 py-4 dark:border-gray-700">
                  {[1, 2, 3, 4, 5, 6].map((item) => (
                    <div
                      key={item}
                      className="h-4 w-16 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800"
                    />
                  ))}
                </div>
                <div className="grid gap-5 p-6 lg:grid-cols-3">
                  <div className="space-y-3">
                    <div className="h-10 rounded-lg bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                    <div className="h-9 w-32 rounded-lg bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                    {[1, 2, 3, 4, 5].map((item) => (
                      <div
                        key={item}
                        className="h-8 rounded-lg bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800"
                      />
                    ))}
                  </div>
                  <div className="space-y-4 lg:col-span-2">
                    <div className="h-6 w-48 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                    <div className="h-4 w-64 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                    <div className="grid gap-3 sm:grid-cols-2">
                      {[1, 2, 3, 4].map((item) => (
                        <div
                          key={item}
                          className="h-16 rounded-lg bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800"
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </>
    );
  }

  const update = state.update;
  const edit = (action: (doc: Catalog, draft: Draft) => void) =>
    update((draft) => action(draft.document, draft));

  function navigate(action: () => void) {
    if (!ui?.resourceEditor) {
      action();
      return;
    }
    setPendingAction(() => action);
  }

  function selectTab(key: string) {
    if (ui?.tab === key) return;
    navigate(() => {
      update((draft) => {
        draft.ui.tab = key;
      });
    });
  }

  async function refreshGroupCatalog() {
    if (
      !canEdit ||
      ui?.resourceEditor ||
      ui?.groupEditor ||
      ui?.buffer
    )
      return;
    await state.refresh({ merge: true });
  }

  function exportDraft() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(state.draft, null, 2)], {
        type: "application/json",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "metadata-draft.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function handleImportFile(file?: File) {
    if (!file || !state.draft || !canEdit) return;
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error("size");
      const data: unknown = JSON.parse(await file.text());
      let imported: Catalog | undefined;
      let groupRenames: Record<string, string> = {};
      let resourceRenames: Record<string, string> = {};
      let featureRenames: Record<string, string> = {};
      if (isCatalog(data)) imported = data;
      else if (
        typeof data === "object" &&
        data &&
        "document" in data &&
        isCatalog((data as { document: unknown }).document)
      ) {
        imported = (data as { document: Catalog }).document;
        const uiObj = (data as { ui?: Record<string, unknown> }).ui;
        if (uiObj && typeof uiObj === "object") {
          resourceRenames = readRenameMap(uiObj.resourceRenames);
          featureRenames = readRenameMap(uiObj.featureRenames);
          if (
            uiObj.groupRenames &&
            typeof uiObj.groupRenames === "object" &&
            !Array.isArray(uiObj.groupRenames)
          ) {
            const entries = Object.entries(uiObj.groupRenames);
            if (entries.some(([, v]) => typeof v !== "string"))
              throw new Error("groupRenames");
            groupRenames = Object.fromEntries(entries) as Record<string, string>;
          }
        }
      }
      if (!imported) throw new Error("schema");
      groupRenames = {
        ...legacyGroupRenames(state.draft.base, imported),
        ...groupRenames,
      };
      const renames = legacyResourceRenames(state.draft.base, imported);
      resourceRenames = { ...renames.resources, ...resourceRenames };
      featureRenames = { ...renames.features, ...featureRenames };
      const pending = pendingResourceRenames(
        state.draft.base,
        imported,
        resourceRenames,
        featureRenames,
      );
      setImportedDraft({
        document: normalizeCatalog(imported),
        groupRenames,
        resourceRenames: pending.resources,
        featureRenames: pending.features,
      });
      setConfirm("import");
    } catch {
      state.setError("importFailed");
    }
  }

  function applyMessageBuffer() {
    const b = ui?.buffer;
    if (!b || b.kind !== "message" || !value) return;
    const path = b.key.split(".");
    if (
      path.some(
        (key) =>
          !key.trim() || ["__proto__", "constructor", "prototype"].includes(key),
      )
    ) {
      setMessageError("invalid");
      return;
    }
    if (
      ["zh-CN", "en-US"].some(
        (locale) =>
          at(value.messages, [locale, b.category, ...path]) !== undefined,
      )
    ) {
      setMessageError("duplicate");
      return;
    }
    for (let i = 1; i < path.length; i++) {
      if (
        ["zh-CN", "en-US"].some(
          (locale) =>
            typeof at(value.messages, [
              locale,
              b.category,
              ...path.slice(0, i),
            ]) === "string",
        )
      ) {
        setMessageError("pathCollision");
        return;
      }
    }
    setMessageError("");
    edit((doc, draft) => {
      assign(doc.messages, ["zh-CN", b.category, ...path], b.zh);
      assign(doc.messages, ["en-US", b.category, ...path], b.en);
      draft.ui.buffer = null;
    });
  }

  return (
    <>
      <PageMeta title={`${d("title")} | TailAdmin`} description={d("subtitle")} />

      <div className="space-y-4" data-testid="developer-workspace">
        <section
          aria-label={d("title")}
          className={`${panelClass} flex flex-wrap items-center justify-between gap-3 py-4`}
        >
          <div className="flex flex-col items-start gap-1">
            <span
              role="status"
              aria-live="polite"
              data-testid="draft-status"
              className={`inline-flex items-center gap-1.5 text-sm font-medium ${
                state.storageError || state.external
                  ? "text-error-600 dark:text-error-400"
                  : "text-success-700 dark:text-success-400"
              }`}
            >
              {state.storageError || state.external ? (
                <CircleAlertIcon aria-hidden="true" className="size-4 shrink-0" />
              ) : (
                <CheckCircleIcon aria-hidden="true" className="size-4 shrink-0" />
              )}
              {d(
                state.external
                  ? "externalDraft"
                  : state.storageError
                    ? "saveFailed"
                    : "savedLocally",
              )}
            </span>
            {state.draft?.savedAt ? (
              <small className="text-xs text-gray-500 dark:text-gray-400">
                {d("lastSaved")} {adminDate(state.draft.savedAt, timezone)}
              </small>
            ) : null}
          </div>

          <div className="ms-auto flex flex-wrap items-center gap-2">
            <AButton disabled={!state.draft} onClick={() => setDraftDrawer(true)}>
              <FilePenLineIcon aria-hidden="true" className="size-4" />
              {d("localDraft")}
            </AButton>
            {state.canCompare && (
              <AButton
                testId="compare-online"
                disabled={!state.draft || state.loading}
                onClick={() =>
                  navigate(() => {
                    update((draft) => {
                      draft.ui.tab = "diff";
                    });
                    void state.refresh();
                  })
                }
              >
                <CompareArrowsIcon aria-hidden="true" className="size-4" />
                {d("compareOnline")}
                <span
                  aria-hidden="true"
                  className="min-w-5 rounded bg-gray-100 px-1.5 text-center text-xs tabular-nums text-gray-600 dark:bg-white/10 dark:text-gray-300"
                >
                  {state.changes.length}
                </span>
              </AButton>
            )}
            <AButton
              testId="submit-catalog"
              active
              disabled={
                !canEdit ||
                state.storageError ||
                !state.online ||
                !!ui.buffer ||
                !!ui.resourceEditor ||
                !!ui.groupEditor ||
                !state.changes.length
              }
              onClick={() => {
                if (ui.resourceEditor || ui.groupEditor) return;
                void state.preparePublish().then((ready) => {
                  if (ready) {
                    setConfirm("publish");
                  } else {
                    update((draft) => {
                      draft.ui.tab = "diff";
                    });
                  }
                });
              }}
            >
              <UploadIcon aria-hidden="true" className="size-4" />
              {d("submit")}
            </AButton>
          </div>
        </section>

        {state.error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300"
          >
            <span className="inline-flex items-center gap-2">
              <CircleAlertIcon aria-hidden="true" className="size-4 shrink-0" />
              {d(
                ["gateway", "loadFailed"].includes(state.error)
                  ? "loadFailed"
                  : state.error,
              )}
            </span>
            <AButton
              disabled={state.loading}
              onClick={() => void state.refresh()}
            >
              {d("retry")}
            </AButton>
          </div>
        )}

        {state.storageError && !state.external && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300"
          >
            <span className="inline-flex items-center gap-2">
              <CircleAlertIcon aria-hidden="true" className="size-4 shrink-0" />
              {d("storageFailedHint")}
            </span>
            <div className="flex flex-wrap gap-2">
              <AButton onClick={() => state.persist()}>{d("retry")}</AButton>
              <AButton onClick={exportDraft}>{d("exportDraft")}</AButton>
            </div>
          </div>
        )}

        {state.external && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning-300 bg-warning-50 px-4 py-3 text-sm text-warning-800 dark:border-warning-500/30 dark:bg-warning-500/10 dark:text-warning-200"
          >
            <span className="inline-flex items-center gap-2">
              <CircleAlertIcon aria-hidden="true" className="size-4 shrink-0" />
              {d("externalHint")}
            </span>
            <div className="flex flex-wrap gap-2">
              <AButton onClick={exportDraft}>{d("exportMine")}</AButton>
              <AButton
                testId="load-external-draft"
                onClick={() => navigate(() => void state.initialize())}
              >
                {d("loadExternal")}
              </AButton>
            </div>
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--color-brand-tint-border)] bg-[var(--color-brand-tint-bg)] px-4 py-2.5 text-sm text-[var(--color-brand-text)]"
          >
            <span>{notice}</span>
            <button
              type="button"
              aria-label={t("common.close")}
              onClick={() => setNotice("")}
              className="rounded p-1 hover:bg-brand-100 dark:hover:bg-brand-500/20"
            >
              <CloseLineIcon aria-hidden="true" className="size-3.5" />
            </button>
          </div>
        )}

        <section
          ref={contentRef}
          className="relative min-h-[400px] max-h-[max(25rem,calc(100dvh-18.5rem))] min-w-0 overflow-auto rounded-2xl border border-gray-200 bg-white text-gray-800 dark:border-gray-800 dark:bg-gray-900 dark:text-white/90"
        >
          <div
            role="tablist"
            aria-label={d("title")}
            className="no-scrollbar sticky top-0 z-20 flex items-stretch gap-6 overflow-x-auto border-b border-gray-200 bg-white px-6 dark:border-gray-800 dark:bg-gray-900"
          >
            {tabs.map(({ key, labelKey, Icon }) => (
              <button
                key={key}
                id={`dev-tab-${key}`}
                role="tab"
                aria-selected={ui.tab === key}
                aria-controls={`dev-panel-${key}`}
                type="button"
                onClick={() => selectTab(key)}
                className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap border-b-2 border-transparent py-4 text-sm font-medium text-gray-600 transition hover:text-[var(--color-brand-text)] focus-visible:outline-offset-[-3px] aria-selected:border-[var(--color-brand-text)] aria-selected:text-[var(--color-brand-text)] dark:text-gray-400"
              >
                <Icon aria-hidden="true" className="size-4 shrink-0" />
                {d(labelKey)}
              </button>
            ))}
          </div>

          <div
            role="tabpanel"
            id={`dev-panel-${ui.tab}`}
            aria-labelledby={`dev-tab-${ui.tab}`}
            className="p-6"
          >
            {ui.tab === "languages" && (
              <CatalogLanguages
                catalog={value}
                disabled={!canEdit}
                onChange={(mutate) => edit((doc) => mutate(doc))}
              />
            )}

            {ui.tab === "scopes" && (
              <CatalogScopes
                catalog={value}
                scopeAccess={state.scopeAccess}
                newScope={ui.newScope}
                disabled={!canEdit}
                onChangeNewScope={(next) =>
                  update((draft) => {
                    draft.ui.newScope = next;
                  })
                }
                onChange={(mutate) => edit((doc) => mutate(doc))}
              />
            )}

            {ui.tab === "resources" && state.draft && (
              <CatalogResources
                draft={state.draft}
                disabled={!canEdit}
                navigate={navigate}
                onUpdate={update}
                onNotice={setNotice}
                onError={(code) => state.setError(code)}
              />
            )}

            {ui.tab === "groups" && state.draft && (
              <CatalogGroups
                base={state.draft.base}
                catalog={value}
                draft={state.draft}
                active={ui.tab === "groups"}
                disabled={!canEdit}
                onUpdate={update}
                onRefreshCatalog={() => void refreshGroupCatalog()}
              />
            )}

            {ui.tab === "messages" && (
              <CatalogTranslations
                canEdit={canEdit}
                catalog={value}
                filters={ui}
                onChangeFilters={(patch) =>
                  update((draft) => Object.assign(draft.ui, patch))
                }
                onChangeMessage={(locale, path, translation) =>
                  edit((doc) => {
                    assign(doc.messages, [locale, ui.category, ...path], translation);
                  })
                }
                onCreate={() => {
                  setMessageError("");
                  update((draft) => {
                    draft.ui.bufferScroll = 0;
                    draft.ui.buffer = {
                      ...editor("message"),
                      category: ui.category,
                    };
                  });
                }}
                onDelete={(path) =>
                  edit((doc) => {
                    for (const locale of Object.keys(doc.messages)) {
                      assign(doc.messages, [locale, ui.category, ...path], undefined);
                    }
                  })
                }
                onOpenResources={() => selectTab("resources")}
              />
            )}

            {ui.tab === "diff" &&
              (state.online && state.draft ? (
                <CatalogDiff
                  base={state.draft.base}
                  document={value}
                  online={state.online}
                  ui={ui}
                  changes={state.changes}
                  conflicts={state.conflicts}
                  problems={state.problems}
                  fetchedAt={state.fetchedAt}
                  disabled={!canEdit}
                  loading={state.loading}
                  onRefresh={() => void state.refresh()}
                  onRebase={(next) => state.rebase(next)}
                  onUpdateUI={(mutate) =>
                    update((draft) => {
                      mutate(draft.ui);
                    })
                  }
                  onRevertChange={(path, before) =>
                    edit((doc) => {
                      assign(doc, path, before);
                    })
                  }
                />
              ) : (
                !state.error && (
                  <div className="space-y-3 py-12 text-center">
                    <p className="text-sm text-gray-500 dark:text-gray-400">
                      {d("loadFailed")}
                    </p>
                    <AButton onClick={() => void state.refresh()}>
                      {d("retry")}
                    </AButton>
                  </div>
                )
              ))}
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none sticky bottom-0 z-10 -mt-6 h-6 bg-gradient-to-t from-white via-white/80 to-transparent dark:from-gray-900 dark:via-gray-900/80"
          />
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-gray-500 dark:text-gray-400">
          <span className="inline-flex items-center gap-1.5">
            <HardDriveIcon aria-hidden="true" className="size-3.5 shrink-0" />
            {d("localOnlyHint")}
          </span>
          <div className="flex items-center gap-4 tabular-nums">
            <span>
              {d("pending")} <strong>{state.pending.length}</strong>
            </span>
            <span
              className={
                errors.length ? "text-error-600 dark:text-error-400" : undefined
              }
            >
              {d("errors")} <strong>{errors.length}</strong>
            </span>
            <span
              className={
                state.conflicts.length
                  ? "text-warning-700 dark:text-warning-300"
                  : undefined
              }
            >
              {d("conflicts")} <strong>{state.conflicts.length}</strong>
            </span>
          </div>
        </div>
      </div>

      <AdminDrawer
        open={draftDrawer}
        title={d("localDraft")}
        onClose={() => setDraftDrawer(false)}
      >
        <div className="space-y-4 text-sm" data-testid="catalog-local-draft">
          <div className="flex flex-wrap gap-2">
            <span className="inline-flex items-center rounded-md border border-gray-200 bg-gray-50 px-2 py-0.5 font-mono text-xs text-gray-700 dark:border-gray-700 dark:bg-white/5 dark:text-gray-300">
              METADATA
            </span>
            <span className="inline-flex items-center rounded-md border border-gray-200 bg-gray-50 px-2 py-0.5 text-xs text-gray-700 dark:border-gray-700 dark:bg-white/5 dark:text-gray-300">
              schema v2
            </span>
          </div>
          <div
            className={`flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-sm ${
              state.storageError
                ? "border-error-200 bg-error-50 text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300"
                : "border-success-200 bg-success-50 text-success-800 dark:border-success-500/30 dark:bg-success-500/10 dark:text-success-300"
            }`}
          >
            {state.storageError ? (
              <CircleAlertIcon aria-hidden="true" className="size-4 shrink-0" />
            ) : (
              <CheckCircleIcon aria-hidden="true" className="size-4 shrink-0" />
            )}
            <span>{d(state.storageError ? "saveFailed" : "savedLocally")}</span>
          </div>
          <p className="text-gray-700 dark:text-gray-300">
            {d("lastSaved")}
            <br />
            <span className="text-gray-500 dark:text-gray-400">
              {state.draft?.savedAt
                ? adminDate(state.draft.savedAt, timezone)
                : "—"}
            </span>
          </p>
          <p className="text-gray-700 dark:text-gray-300">
            {d("pending")} {state.pending.length}
          </p>
          <div>
            <h3 className="mb-2 font-semibold text-gray-900 dark:text-white/90">
              {d("restoreIncludes")}
            </h3>
            <ul className="list-disc space-y-1 ps-5 text-gray-600 dark:text-gray-300">
              <li>{d("restoreFields")}</li>
              <li>{d("restoreNavigation")}</li>
              <li>{d("restoreEditor")}</li>
            </ul>
          </div>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {d("storageIsolation")}
          </p>
          <div className="flex flex-wrap gap-2">
            <AButton onClick={exportDraft}>{d("exportDraft")}</AButton>
            <AButton
              disabled={!canEdit}
              onClick={() => importInputRef.current?.click()}
            >
              {d("import")}
            </AButton>
          </div>
          <input
            ref={importInputRef}
            data-testid="import-catalog-draft"
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(event) => {
              void handleImportFile(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <div>
            <AButton
              danger
              disabled={!canEdit || !state.online}
              onClick={() => setConfirm("discard")}
            >
              {d("discardDraft")}
            </AButton>
          </div>
        </div>
      </AdminDrawer>

      <AdminDrawer
        open={ui.buffer?.kind === "message"}
        title={d("addMessage")}
        onClose={() => setConfirm("discardMessage")}
        footer={
          <>
            <AButton onClick={() => setConfirm("discardMessage")}>
              {d("cancel")}
            </AButton>
            <AButton
              testId="apply-message"
              active
              disabled={!canEdit}
              onClick={applyMessageBuffer}
            >
              {d("applyDraft")}
            </AButton>
          </>
        }
      >
        {ui.buffer?.kind === "message" && (
          <div data-testid="message-editor" className="space-y-4">
            <div className="space-y-1.5">
              <div className="text-sm font-medium text-gray-800 dark:text-gray-200">
                {d("category")}
              </div>
              <div
                role="group"
                aria-label={d("category")}
                className="inline-flex rounded-lg bg-gray-100 p-0.5 dark:bg-white/5"
              >
                {messageCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    disabled={!canEdit}
                    aria-pressed={ui.buffer?.category === cat}
                    onClick={() =>
                      update((draft) => {
                        if (draft.ui.buffer) draft.ui.buffer.category = cat;
                      })
                    }
                    className={`rounded-md px-3.5 py-1.5 text-sm font-medium transition ${
                      ui.buffer?.category === cat
                        ? "bg-white text-brand-600 shadow-theme-xs dark:bg-gray-800 dark:text-brand-300"
                        : "text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {d(`messageCategoryHint.${ui.buffer.category}`)}
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-gray-800 dark:text-gray-200">
                <span className="me-1 text-error-500">*</span>
                {d("messageKey")}
              </label>
              <input
                type="text"
                data-testid="message-key"
                aria-label={d("identifier")}
                disabled={!canEdit}
                value={ui.buffer.key}
                className={`${fieldClass} ${messageError ? "border-error-500" : ""}`}
                onChange={(event) => {
                  const val = event.target.value;
                  setMessageError("");
                  update((draft) => {
                    if (draft.ui.buffer) draft.ui.buffer.key = val;
                  });
                }}
              />
              <p
                className={`text-xs ${
                  messageError
                    ? "text-error-600 dark:text-error-400"
                    : "text-gray-500 dark:text-gray-400"
                }`}
              >
                {messageError ? d(messageError) : d("messagePathHint")}
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-gray-800 dark:text-gray-200">
                {d("zh")}
              </label>
              <textarea
                rows={3}
                data-testid="message-zh"
                aria-label={d("zh")}
                disabled={!canEdit}
                value={ui.buffer.zh}
                onChange={(event) => {
                  const val = event.target.value;
                  update((draft) => {
                    if (draft.ui.buffer) draft.ui.buffer.zh = val;
                  });
                }}
                className="w-full rounded-lg border border-gray-300 bg-transparent px-3.5 py-2 text-sm text-gray-800 focus:border-brand-300 focus:ring-3 focus:ring-brand-500/10 focus:outline-hidden dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-gray-800 dark:text-gray-200">
                English
              </label>
              <textarea
                rows={3}
                data-testid="message-en"
                aria-label="English"
                disabled={!canEdit}
                value={ui.buffer.en}
                onChange={(event) => {
                  const val = event.target.value;
                  update((draft) => {
                    if (draft.ui.buffer) draft.ui.buffer.en = val;
                  });
                }}
                className="w-full rounded-lg border border-gray-300 bg-transparent px-3.5 py-2 text-sm text-gray-800 focus:border-brand-300 focus:ring-3 focus:ring-brand-500/10 focus:outline-hidden dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
              />
            </div>

            <p className="text-xs text-gray-500 dark:text-gray-400">
              {d("bufferSaved")}
            </p>
          </div>
        )}
      </AdminDrawer>

      <Modal
        ariaLabel={d("unsavedNodeTitle")}
        className="mx-4 max-w-md p-6"
        closeLabel={t("common.close")}
        isOpen={
          blocker.state === "blocked" || !!closeResolver || !!pendingAction
        }
        onClose={() => {
          if (blocker.state === "blocked") blocker.reset();
          closeResolver?.(false);
          setCloseResolver(null);
          setPendingAction(null);
        }}
      >
        <h2 className="pe-10 text-lg font-semibold">{d("unsavedNodeTitle")}</h2>
        <p className="mt-3 text-sm text-gray-600 dark:text-gray-300">
          {d("unsavedNodeHint")}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <AButton
            onClick={() => {
              if (blocker.state === "blocked") blocker.reset();
              closeResolver?.(false);
              setCloseResolver(null);
              setPendingAction(null);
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
              });
              const act = pendingAction;
              setPendingAction(null);
              closeResolver?.(true);
              setCloseResolver(null);
              if (blocker.state === "blocked") blocker.proceed();
              act?.();
              allowNavigation.current = false;
            }}
          >
            {d("discardAndLeave")}
          </AButton>
        </div>
      </Modal>

      <Modal
        ariaLabel={
          confirm === "publish"
            ? d("submitConfirm")
            : confirm === "import"
              ? d("importConfirm")
              : confirm === "discardMessage"
                ? d("discardForm")
                : d("discardConfirm")
        }
        className="mx-4 max-w-md p-6"
        closeLabel={t("common.close")}
        isOpen={!!confirm}
        onClose={() => setConfirm("")}
      >
        <h2 className="pe-10 text-lg font-semibold">
          {confirm === "publish"
            ? d("submitConfirm")
            : confirm === "import"
              ? d("importConfirm")
              : confirm === "discardMessage"
                ? d("discardForm")
                : d("discardConfirm")}
        </h2>
        <p className="mt-3 text-sm text-gray-600 dark:text-gray-300">
          {confirm === "publish"
            ? `${d("submitConfirmHint")} ${state.changes.length}`
            : confirm === "import"
              ? d("importHint")
              : confirm === "discardMessage"
                ? d("discardFormHint")
                : d("discardHint")}
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <AButton onClick={() => setConfirm("")}>
            {confirm === "discardMessage" ? d("continue") : d("cancel")}
          </AButton>
          <AButton
            danger={confirm === "discard" || confirm === "discardMessage"}
            active={confirm === "publish" || confirm === "import"}
            onClick={() => {
              const mode = confirm;
              setConfirm("");
              if (mode === "discardMessage") {
                update((draft) => {
                  draft.ui.buffer = null;
                });
              } else if (mode === "import" && importedDraft) {
                const payload = importedDraft;
                setImportedDraft(undefined);
                update((draft) => {
                  draft.document = payload.document;
                  draft.ui.groupRenames = payload.groupRenames;
                  draft.ui.resourceRenames = payload.resourceRenames;
                  draft.ui.featureRenames = payload.featureRenames;
                  draft.ui.buffer = null;
                  draft.ui.resourceEditor = null;
                  draft.ui.groupEditor = null;
                  draft.ui.tab = "diff";
                });
              } else if (mode === "discard") {
                state.discard();
              } else if (mode === "publish") {
                void state.publish().then((success) => {
                  if (success) setNotice(d("submitSuccess"));
                });
              }
            }}
          >
            {confirm === "publish"
              ? d("submit")
              : confirm === "import"
                ? d("import")
                : d("discard")}
          </AButton>
        </div>
      </Modal>
    </>
  );
}
