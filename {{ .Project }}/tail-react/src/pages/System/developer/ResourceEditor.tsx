import { menuPathConflict } from "./resource-editor-model";
import { useTranslation } from "react-i18next";
import {
  text,
  type Catalog,
  type ResourceEditor as Editor,
  type ResourceFeatureDraft,
} from "./catalog-model";
import {
  canReferenceResource,
  availableReferenceOperations,
} from "../components/resource-references";
import SimpleSelect from "../SimpleSelect";
import { AButton } from "../admin-ui";
import Switch from "@/components/form/switch/Switch";
export const fieldClass =
  "w-full rounded-lg border border-gray-300 bg-transparent p-2 text-sm dark:border-gray-700 dark:text-white/90";
export const lines = (value: string) =>
  value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
export function Field({
  testId,
  title,
  value,
  onChange,
  multiline = false,
  disabled = false,
  error = false,
}: {
  testId?: string;
  title: string;
  value: string;
  onChange: (value: string) => void;
  multiline?: boolean;
  disabled?: boolean;
  error?: boolean;
}) {
  return (
    <label className="block space-y-1 text-sm">
      <span>{title}</span>
      {multiline ? (
        <textarea
          data-testid={testId}
          disabled={disabled}
          aria-label={title}
          aria-invalid={error}
          className={`${fieldClass} ${error ? "border-error-500" : ""} max-h-64 min-h-24 overflow-auto`}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <input
          data-testid={testId}
          disabled={disabled}
          aria-label={title}
          aria-invalid={error}
          className={`${fieldClass} ${error ? "border-error-500" : ""}`}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </label>
  );
}
const operations = ["read", "create", "update", "delete"];
export default function ResourceEditor({
  catalog,
  editor,
  disabled,
  onChange,
}: {
  catalog: Catalog;
  editor: Editor;
  disabled: boolean;
  onChange: (editor: Editor) => void;
}) {
  const { t, i18n } = useTranslation();
  const d = (key: string) => t(`developer.${key}`);
  const update = (patch: Partial<Editor>) => onChange({ ...editor, ...patch });
  const changeFeature = (index: number, patch: Partial<ResourceFeatureDraft>) =>
    update({
      features: editor.features.map((feature, i) =>
        i === index ? { ...feature, ...patch } : feature,
      ),
    });
  const scope = editor.key.split(":")[0];
  const routeConflict = menuPathConflict(catalog, scope, editor);
  const menuEntries: Record<string, string> = Object.fromEntries(
    Object.entries(catalog.resource_catalog.resources)
      .filter(([key]) => key !== editor.original && key.startsWith(scope + ":"))
      .flatMap(([, node]) =>
        Object.entries(node.entries ?? {}).map(([key, entry]) => [
          key,
          entry.path,
        ]),
      ),
  );
  for (const entry of editor.entries)
    if (entry.key) menuEntries[entry.key] = entry.path;
  function resourceLabel(key: string) {
    const names: string[] = [];
    const visited = new Set<string>();
    const locale = i18n.language.startsWith("zh") ? "zh-CN" : "en-US";
    let current = key;
    while (current && !visited.has(current)) {
      visited.add(current);
      names.unshift(text(catalog, locale, "resources", current) || current);
      current = catalog.resource_catalog.resources[current]?.parent ?? "";
    }
    return names.join(" / ");
  }
  return (
    <fieldset
      disabled={disabled}
      className="space-y-5"
      data-testid="resource-node-editor"
    >
      <div data-testid="editor-basic" className="grid gap-3 md:grid-cols-2">
        <Field
          title={d("identifier")}
          testId="editor-key"
          value={editor.key}
          disabled={!!editor.original}
          onChange={(key) => update({ key })}
        />
        <SimpleSelect
          ariaLabel={d("nodeType")}
          value={editor.nodeKind}
          options={["directory", "resource"].map((value) => ({
            value,
            label: d(value),
          }))}
          onChange={(kind) => update({ nodeKind: kind as Editor["nodeKind"] })}
        />
        {!editor.original && (
          <SimpleSelect
            ariaLabel={d("parent")}
            value={editor.parent}
            options={[
              { value: "", label: d("root") },
              ...Object.entries(catalog.resource_catalog.resources)
                .filter(
                  ([key, node]) =>
                    key.startsWith(scope + ":") && node.kind === "directory",
                )
                .map(([key]) => ({ value: key, label: key })),
            ]}
            onChange={(value) =>
              update({ parent: String(value), position: undefined })
            }
          />
        )}
        <Field
          title={d("nameZh")}
          testId="editor-zh"
          value={editor.zh}
          onChange={(zh) => update({ zh })}
        />
        <Field
          title={d("nameEn")}
          testId="editor-en"
          value={editor.en}
          onChange={(en) => update({ en })}
        />
        <Field
          title={d("sort")}
          value={String(editor.sort)}
          onChange={(sort) => update({ sort: Number(sort) })}
        />
        <Field
          title={d("position")}
          value={String(editor.position ?? "")}
          onChange={(position) => update({ position: Number(position) })}
        />
      </div>
      {!editor.parent && editor.nodeKind === "directory" && (
        <Switch
          checked={editor.frontendVisible}
          label={d("frontendVisible")}
          onChange={(frontendVisible) => update({ frontendVisible })}
        />
      )}
      {editor.nodeKind === "resource" && (
        <>
          <SimpleSelect
            ariaLabel={d("permissionScope")}
            value={editor.permissionScope ?? ""}
            options={[
              { value: "", label: d("configuredScope") },
              { value: "*", label: d("allScope") },
            ]}
            onChange={(value) => update({ permissionScope: value as "" | "*" })}
          />
          {editor.permissionScope !== "*" && (
            <>
              <div className="flex flex-wrap gap-3">
                {operations.map((operation) => (
                  <label key={operation} className="flex gap-2">
                    <input
                      data-operation={operation}
                      type="checkbox"
                      checked={editor.operations.includes(operation)}
                      onChange={(event) =>
                        update({
                          operations: event.target.checked
                            ? [...editor.operations, operation]
                            : editor.operations.filter(
                                (value) => value !== operation,
                              ),
                        })
                      }
                    />
                    {t(`operations.${operation}`, { defaultValue: operation })}
                  </label>
                ))}
              </div>
              <section data-testid="resource-entries" className="space-y-3">
                <h3 className="font-semibold">{d("entries")}</h3>
                {editor.entries.map((entry, index) => (
                  <div
                    key={index}
                    className="space-y-2 rounded-lg border border-gray-200 p-3 dark:border-gray-700"
                  >
                    {(["key", "path", "parentMenu"] as const).map((key) => (
                      <Field
                        key={key}
                        title={d(
                          key === "key"
                            ? "menuKey"
                            : key === "path"
                              ? "menuPath"
                              : "parentMenu",
                        )}
                        value={entry[key]}
                        onChange={(value) =>
                          update({
                            entries: editor.entries.map((item, i) =>
                              i === index ? { ...item, [key]: value } : item,
                            ),
                          })
                        }
                      />
                    ))}
                    <div className="flex gap-3">
                      {editor.operations.map((operation) => (
                        <label key={operation} className="flex gap-2">
                          <input
                            type="checkbox"
                            checked={entry.operations.includes(operation)}
                            onChange={(event) =>
                              update({
                                entries: editor.entries.map((item, i) =>
                                  i === index
                                    ? {
                                        ...item,
                                        operations: event.target.checked
                                          ? [...item.operations, operation]
                                          : item.operations.filter(
                                              (value) => value !== operation,
                                            ),
                                      }
                                    : item,
                                ),
                              })
                            }
                          />
                          {t(`operations.${operation}`, {
                            defaultValue: operation,
                          })}
                        </label>
                      ))}
                    </div>
                    <AButton
                      danger
                      onClick={() =>
                        update({
                          entries: editor.entries.filter((_, i) => i !== index),
                        })
                      }
                    >
                      {d("remove")}
                    </AButton>
                  </div>
                ))}
                {routeConflict && (
                  <p role="alert" className="text-error-600">
                    {t("developer.menuPathConflictOwner", {
                      key: routeConflict.owner,
                      defaultValue: i18n.language.startsWith("zh")
                        ? "此路由地址已被当前作用域的入口 {key} 使用。"
                        : "This route is already used by {key}.",
                    })}
                  </p>
                )}
                <AButton
                  onClick={() =>
                    update({
                      entries: [
                        ...editor.entries,
                        {
                          key: `${editor.key.replace(":", ":menu:")}`,
                          path: "/",
                          parentMenu: "",
                          operations: ["read"],
                        },
                      ],
                    })
                  }
                >
                  {d("addEntry")}
                </AButton>
              </section>
              <section data-testid="resource-features" className="space-y-3">
                <h3 className="font-semibold">{d("features")}</h3>
                {editor.features.map((feature, index) => (
                  <details
                    data-testid="catalog-feature-editor"
                    key={index}
                    open
                    className="space-y-2 rounded-lg border border-gray-200 p-3 dark:border-gray-700"
                  >
                    <summary className="cursor-pointer font-medium">
                      {feature.en || feature.key || d("newFeature")}
                    </summary>
                    <div className="mt-3 grid gap-3 md:grid-cols-2">
                      <Field
                        title={d("identifier")}
                        value={feature.key}
                        onChange={(key) => changeFeature(index, { key })}
                      />
                      <SimpleSelect
                        ariaLabel={d("operation")}
                        value={feature.operation}
                        options={editor.operations.map((value) => ({
                          value,
                          label: t(`operations.${value}`, {
                            defaultValue: value,
                          }),
                        }))}
                        onChange={(value) =>
                          changeFeature(index, { operation: String(value) })
                        }
                      />
                      <Field
                        testId="feature-zh"
                        title={d("nameZh")}
                        value={feature.zh}
                        onChange={(zh) => changeFeature(index, { zh })}
                      />
                      <Field
                        testId="feature-en"
                        title={d("nameEn")}
                        value={feature.en}
                        onChange={(en) => changeFeature(index, { en })}
                      />
                      <Field
                        title={d("permissionResource")}
                        value={feature.permissionResource ?? ""}
                        onChange={(permissionResource) =>
                          changeFeature(index, { permissionResource })
                        }
                      />
                      <details
                        data-testid="feature-entry-picker"
                        className="rounded-lg border border-gray-200 p-3 dark:border-gray-700"
                      >
                        <summary className="cursor-pointer">
                          {t("developer.linkedEntries", {
                            defaultValue: i18n.language.startsWith("zh")
                              ? "关联页面入口"
                              : "Linked page entries",
                          })}{" "}
                          ({feature.entryKeys?.length ?? 0})
                        </summary>
                        <div className="mt-2 grid max-h-48 gap-2 overflow-auto">
                          {Object.entries(menuEntries).map(([key, path]) => (
                            <label
                              key={key}
                              className="flex items-start gap-2 text-sm break-all"
                            >
                              <input
                                type="checkbox"
                                checked={
                                  feature.entryKeys?.includes(key) ?? false
                                }
                                onChange={(e) =>
                                  changeFeature(index, {
                                    entryKeys: e.target.checked
                                      ? [
                                          ...new Set([
                                            ...(feature.entryKeys ?? []),
                                            key,
                                          ]),
                                        ]
                                      : (feature.entryKeys ?? []).filter(
                                          (item) => item !== key,
                                        ),
                                  })
                                }
                              />
                              {path} · {key}
                            </label>
                          ))}
                          {feature.entryKeys
                            ?.filter((key) => !Object.hasOwn(menuEntries, key))
                            .map((key) => (
                              <label
                                key={key}
                                className="flex gap-2 text-warning-600"
                              >
                                <input
                                  type="checkbox"
                                  checked
                                  onChange={() =>
                                    changeFeature(index, {
                                      entryKeys: feature.entryKeys?.filter(
                                        (item) => item !== key,
                                      ),
                                    })
                                  }
                                />
                                {key}
                              </label>
                            ))}
                        </div>
                      </details>
                      <Field
                        title={d("buttons")}
                        value={feature.buttons.join("\n")}
                        multiline
                        onChange={(value) =>
                          changeFeature(index, { buttons: lines(value) })
                        }
                      />
                      <Field
                        title={d("grpc")}
                        value={feature.grpc.join("\n")}
                        multiline
                        onChange={(value) =>
                          changeFeature(index, { grpc: lines(value) })
                        }
                      />
                    </div>
                    <div className="my-3 space-y-2">
                      <h4>{d("http")}</h4>
                      {feature.http.map((endpoint, endpointIndex) => (
                        <div
                          key={endpointIndex}
                          className="flex items-end gap-2"
                        >
                          <SimpleSelect
                            ariaLabel={d("method")}
                            value={endpoint.method}
                            options={[
                              "GET",
                              "POST",
                              "PUT",
                              "PATCH",
                              "DELETE",
                              "HEAD",
                              "OPTIONS",
                            ].map((value) => ({ value, label: value }))}
                            onChange={(value) =>
                              changeFeature(index, {
                                http: feature.http.map((item, i) =>
                                  i === endpointIndex
                                    ? { ...item, method: String(value) }
                                    : item,
                                ),
                              })
                            }
                          />
                          <Field
                            title={d("path")}
                            value={endpoint.path}
                            onChange={(path) =>
                              changeFeature(index, {
                                http: feature.http.map((item, i) =>
                                  i === endpointIndex
                                    ? { ...item, path }
                                    : item,
                                ),
                              })
                            }
                          />
                          <AButton
                            danger
                            onClick={() =>
                              changeFeature(index, {
                                http: feature.http.filter(
                                  (_, i) => i !== endpointIndex,
                                ),
                              })
                            }
                          >
                            {d("remove")}
                          </AButton>
                        </div>
                      ))}
                      <AButton
                        onClick={() =>
                          changeFeature(index, {
                            http: [
                              ...feature.http,
                              { method: "GET", path: "/" },
                            ],
                          })
                        }
                      >
                        {d("addEndpoint")}
                      </AButton>
                    </div>
                    <AButton
                      danger
                      onClick={() =>
                        update({
                          features: editor.features.filter(
                            (_, i) => i !== index,
                          ),
                        })
                      }
                    >
                      {d("remove")}
                    </AButton>
                  </details>
                ))}
                <AButton
                  disabled={!editor.operations.length}
                  onClick={() =>
                    update({
                      features: [
                        ...editor.features,
                        {
                          key: `${editor.key}:`,
                          zh: "",
                          en: "",
                          operation: editor.operations[0],
                          buttons: [],
                          http: [],
                          grpc: [],
                        },
                      ],
                    })
                  }
                >
                  {d("addFeature")}
                </AButton>
              </section>
            </>
          )}
        </>
      )}
      {editor.nodeKind === "directory" && (
        <section className="space-y-2">
          <h3 className="font-semibold">{d("references")}</h3>
          {Object.entries(catalog.resource_catalog.resources)
            .filter(
              ([key]) =>
                editor.references.includes(key) ||
                canReferenceResource(catalog.resource_catalog, editor.key, key),
            )
            .map(([key]) => (
              <div
                data-reference-target={key}
                key={key}
                className="rounded border border-gray-200 p-3 dark:border-gray-700"
              >
                <label className="flex gap-2">
                  <input
                    type="checkbox"
                    aria-label={resourceLabel(key)}
                    checked={editor.references.includes(key)}
                    onChange={(event) =>
                      update({
                        references: event.target.checked
                          ? [...editor.references, key]
                          : editor.references.filter((value) => value !== key),
                        referenceOperations: {
                          ...editor.referenceOperations,
                          [key]: availableReferenceOperations(
                            catalog.resource_catalog,
                            key,
                          ),
                        },
                      })
                    }
                  />
                  {resourceLabel(key)}{" "}
                  <code className="text-xs text-gray-500">{key}</code>
                </label>
                {editor.references.includes(key) && (
                  <div className="mt-2 flex gap-3">
                    {availableReferenceOperations(
                      catalog.resource_catalog,
                      key,
                    ).map((operation) => (
                      <label key={operation} className="flex gap-2">
                        <input
                          type="checkbox"
                          aria-label={`${resourceLabel(key)} / ${t(`operations.${operation}`, { defaultValue: operation })}`}
                          checked={
                            editor.referenceOperations?.[key]?.includes(
                              operation,
                            ) ?? false
                          }
                          onChange={(event) =>
                            update({
                              referenceOperations: {
                                ...editor.referenceOperations,
                                [key]: event.target.checked
                                  ? [
                                      ...(editor.referenceOperations?.[key] ??
                                        []),
                                      operation,
                                    ]
                                  : (
                                      editor.referenceOperations?.[key] ?? []
                                    ).filter((value) => value !== operation),
                              },
                            })
                          }
                        />
                        {t(`operations.${operation}`, {
                          defaultValue: operation,
                        })}
                      </label>
                    ))}
                  </div>
                )}
              </div>
            ))}
        </section>
      )}
    </fieldset>
  );
}
