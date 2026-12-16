import { useState, type ChangeEvent } from "react";
import { useTranslation } from "react-i18next";
import type { MetadataScope, MetadataScopeAccess } from "@/api/system";
import Switch from "@/components/form/switch/Switch";
import { ArrowDownIcon, ArrowUpIcon, PlusIcon } from "@/icons";
import { AButton } from "../admin-ui";
import { setText, text, type Catalog } from "./catalog-model";
import { fieldClass } from "./ResourceEditor";

interface Props {
  catalog: Catalog;
  scopeAccess?: MetadataScopeAccess;
  newScope: string;
  disabled: boolean;
  onChangeNewScope: (value: string) => void;
  onChange: (mutate: (document: Catalog) => void) => void;
}

const normalizeScopeIdentifier = (value: string) =>
  value.toLowerCase().replace(/[^a-z]/g, "");

export default function CatalogScopes({
  catalog,
  scopeAccess,
  newScope,
  disabled,
  onChangeNewScope,
  onChange,
}: Props) {
  const { t } = useTranslation();
  const d = (key: string) => t(`developer.${key}`);
  const [error, setError] = useState("");

  const canAddScope = !scopeAccess || scopeAccess.all;
  const canManageScope = (key: string) =>
    !scopeAccess || scopeAccess.all || scopeAccess.scopes.includes(key);
  const enabledCount = catalog.scopes.filter((s) => s.enabled).length;
  const isLastEnabledScope = (scope: MetadataScope) =>
    scope.enabled && enabledCount <= 1;

  function handleInput(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const raw = input.value;
    const cursor = input.selectionStart;
    const normalized = normalizeScopeIdentifier(raw);
    onChangeNewScope(normalized);
    if (raw !== normalized && cursor !== null) {
      const pos = normalizeScopeIdentifier(raw.slice(0, cursor)).length;
      requestAnimationFrame(() => input.setSelectionRange(pos, pos));
    }
    setError("");
  }

  function addScope() {
    if (disabled || !canAddScope) return;
    const normalized = normalizeScopeIdentifier(newScope);
    onChangeNewScope(normalized);
    if (!/^[a-z]+$/.test(normalized)) {
      setError("scopeIdentifierInvalid");
      return;
    }
    if (catalog.scopes.some((s) => s.key === normalized)) {
      setError("duplicate");
      return;
    }
    onChange((document) => {
      document.scopes.push({ key: normalized, enabled: true });
    });
    onChangeNewScope("");
    setError("");
  }

  function toggleScopeEnabled(scope: MetadataScope, nextEnabled: boolean) {
    if (disabled || !canManageScope(scope.key)) return;
    if (!nextEnabled && isLastEnabledScope(scope)) {
      setError("atLeastOneEnabledScope");
      return;
    }
    onChange((document) => {
      const target = document.scopes.find((s) => s.key === scope.key);
      if (target) target.enabled = nextEnabled;
    });
    setError("");
  }

  function removeScope(scope: MetadataScope) {
    if (disabled || !canManageScope(scope.key)) return;
    if (isLastEnabledScope(scope)) {
      setError("atLeastOneEnabledScope");
      return;
    }
    if (
      Object.keys(catalog.resource_catalog.resources).some((key) =>
        key.startsWith(`${scope.key}:`),
      )
    ) {
      setError("scopeInUse");
      return;
    }
    onChange((document) => {
      const idx = document.scopes.findIndex((s) => s.key === scope.key);
      if (idx !== -1) document.scopes.splice(idx, 1);
    });
    setError("");
  }

  function move(index: number, delta: number) {
    const target = index + delta;
    const current = catalog.scopes[index];
    if (
      !current ||
      disabled ||
      !canManageScope(current.key) ||
      target < 0 ||
      target >= catalog.scopes.length
    )
      return;
    onChange((document) => {
      const first = document.scopes[index];
      const second = document.scopes[target];
      if (first !== undefined && second !== undefined) {
        document.scopes[target] = first;
        document.scopes[index] = second;
      }
    });
  }

  return (
    <section className="max-w-[960px]" aria-label={d("scopes")}>
      <header className="mb-4">
        <h2 className="text-lg font-semibold leading-6 text-gray-900 dark:text-white/95">
          {d("scopes")}
        </h2>
        <p className="mt-1.5 text-[13px] leading-relaxed text-gray-500 dark:text-gray-400">
          {d("scopesHint")}
        </p>
      </header>

      <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-gray-800">
        <table className="w-full min-w-[740px] text-start text-sm">
          <thead className="border-b border-gray-200 bg-gray-50 text-xs font-medium text-gray-500 dark:border-gray-800 dark:bg-white/[0.03] dark:text-gray-400">
            <tr>
              <th className="px-4 py-3 text-start font-medium">{d("identifier")}</th>
              <th className="w-[100px] px-4 py-3 text-start font-medium">{d("status")}</th>
              <th className="px-4 py-3 text-start font-medium">{d("zh")}</th>
              <th className="px-4 py-3 text-start font-medium">English</th>
              <th className="w-[180px] px-4 py-3 text-start font-medium">{d("actions")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 dark:divide-gray-800">
            {catalog.scopes.map((scope, index) => {
              const allowed = canManageScope(scope.key);
              const lastEnabled = isLastEnabledScope(scope);
              const switchTip = !allowed
                ? d("scopeAdminRequired")
                : lastEnabled
                  ? d("atLeastOneEnabledScope")
                  : undefined;
              const removeTip = !allowed
                ? d("scopeAdminRequired")
                : lastEnabled
                  ? d("atLeastOneEnabledScope")
                  : undefined;
              return (
                <tr key={scope.key}>
                  <td className="px-4 py-3 align-middle">
                    <code className="inline-block rounded-md border border-gray-200 bg-gray-50 px-2 py-1 text-xs whitespace-nowrap text-gray-800 dark:border-gray-700 dark:bg-white/5 dark:text-gray-200">
                      {scope.key}
                    </code>
                  </td>
                  <td className="px-4 py-3 align-middle">
                    <span
                      data-testid={`scope-enabled-${scope.key}`}
                      title={switchTip}
                      className="inline-flex"
                    >
                      <Switch
                        ariaLabel={`${scope.key} ${d("status")}`}
                        checked={scope.enabled}
                        disabled={disabled || !allowed || lastEnabled}
                        onChange={(checked) => toggleScopeEnabled(scope, checked)}
                      />
                    </span>
                  </td>
                  <td className="px-4 py-3 align-middle">
                    <input
                      type="text"
                      className={fieldClass}
                      disabled={disabled || !allowed}
                      title={!allowed ? d("scopeAdminRequired") : undefined}
                      aria-label={`${scope.key} zh-CN`}
                      value={text(catalog, "zh-CN", "scopes", scope.key)}
                      onChange={(event) =>
                        onChange((document) =>
                          setText(
                            document,
                            "zh-CN",
                            "scopes",
                            scope.key,
                            event.target.value,
                          ),
                        )
                      }
                    />
                  </td>
                  <td className="px-4 py-3 align-middle">
                    <input
                      type="text"
                      className={fieldClass}
                      disabled={disabled || !allowed}
                      title={!allowed ? d("scopeAdminRequired") : undefined}
                      aria-label={`${scope.key} en-US`}
                      value={text(catalog, "en-US", "scopes", scope.key)}
                      onChange={(event) =>
                        onChange((document) =>
                          setText(
                            document,
                            "en-US",
                            "scopes",
                            scope.key,
                            event.target.value,
                          ),
                        )
                      }
                    />
                  </td>
                  <td className="px-4 py-3 align-middle">
                    <div className="flex items-center gap-2 whitespace-nowrap">
                      <button
                        type="button"
                        disabled={disabled || !allowed || index === 0}
                        aria-label={`${d("up")} ${scope.key}`}
                        title={!allowed ? d("scopeAdminRequired") : d("up")}
                        onClick={() => move(index, -1)}
                        className="inline-flex size-8 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-600 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-white/5"
                      >
                        <ArrowUpIcon aria-hidden="true" className="size-4" />
                      </button>
                      <button
                        type="button"
                        disabled={
                          disabled || !allowed || index === catalog.scopes.length - 1
                        }
                        aria-label={`${d("down")} ${scope.key}`}
                        title={!allowed ? d("scopeAdminRequired") : d("down")}
                        onClick={() => move(index, 1)}
                        className="inline-flex size-8 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-600 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-white/5"
                      >
                        <ArrowDownIcon aria-hidden="true" className="size-4" />
                      </button>
                      <button
                        type="button"
                        disabled={disabled || !allowed || lastEnabled}
                        title={removeTip}
                        onClick={() => removeScope(scope)}
                        className="rounded-lg px-2 py-1 text-sm text-error-600 transition hover:bg-error-50 disabled:cursor-not-allowed disabled:opacity-40 dark:text-error-400 dark:hover:bg-error-500/10"
                      >
                        {d("remove")}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div
        className="catalog-add-scope mt-5 max-w-[320px] space-y-1.5"
        title={!canAddScope ? d("addScopeAdminRequired") : undefined}
      >
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={newScope}
            disabled={disabled || !canAddScope}
            aria-label={d("newScope")}
            aria-invalid={!!error}
            aria-describedby="developer-new-scope-hint"
            placeholder={d("newScope")}
            autoCapitalize="none"
            spellCheck={false}
            className={`${fieldClass} ${error ? "border-error-500 dark:border-error-500" : ""}`}
            onChange={handleInput}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                addScope();
              }
            }}
          />
          <AButton disabled={disabled || !canAddScope} onClick={addScope}>
            <PlusIcon aria-hidden="true" className="size-4" />
            {d("add")}
          </AButton>
        </div>
        <p
          id="developer-new-scope-hint"
          role={error ? "alert" : undefined}
          className={`text-xs ${
            error
              ? "text-error-600 dark:text-error-400"
              : "text-gray-500 dark:text-gray-400"
          }`}
        >
          {error ? d(error) : d("scopeIdentifierHint")}
        </p>
      </div>
    </section>
  );
}
