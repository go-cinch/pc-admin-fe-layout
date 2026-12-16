import {changedEditorFields} from "./components/editor-payload";
import { canSystemControl } from "@/utils/admin/system-permissions";
import { defaultUserColumns, systemListFields } from "@/utils/admin/list-fields";
import { authorizedEditorPayload, canManageRecord, isAssignmentField } from "./components/assignment-policy";
import { scrollPaginationToTop } from "@/utils/scrollToTop";
import { isValidActionGroup, selectedGroupFilter } from "./components/action-group-model";
import { permissionResult } from "./components/permission-result";
import { Field } from "./developer/ResourceEditor";
import ActionGroupNavigation from "./ActionGroupNavigation";
import PermissionEditor from "./PermissionEditor";
import { resolveResourceBindings } from "./components/resource-catalog";
import { getPermissionCatalog, type ActionResourceBinding } from "@/api/system";
import { usePublicCatalog } from "@/i18n/catalog";
import NotFound from "@/pages/OtherPage/NotFound";
import ActiveFilters from "./active-filters";
import { useDefaultPageSize } from "@/utils/admin/page-size";
import ManagementOverview from "./management-overview";
import ResourceCards from "./resource-cards";
import RecordDetail from "./record-detail";
import RecordOperationConfirm from "./RecordOperationConfirm";
import AuthPasswordInput from "@/components/auth/AuthPasswordInput";
import DateTimeInput from "@/components/form/DateTimeInput";
import AssociationEditor from "./association-editor";
import GroupMemberEditor from "./group-member-editor";
import {
  AdminDrawer,
  AdminConfirm,
  AButton,
  useAdminText,
  useAdminTimezone,
} from "./admin-ui";
import { getAdminRecord } from "@/utils/admin/service";
import {
  adminDate,
  recordName,
  parseAdminDateTime,
  type AdminRecord,
} from "@/utils/admin/model";
import ResultToolbar from "./ResultToolbar";
import { userPasswordCredential } from "@/api/auth";
import { jsonRequest, ApiError } from "@/api/client";
import {
  createRecord,
  deleteRecords,
  listRecords,
  sanitizeActionConfig,
  updateRecord,
  type ResourceKind,
  type SystemRecord,
  type UserRecord,
} from "@/api/system";
import PageMeta from "@/components/common/PageMeta";
import Switch from "@/components/form/switch/Switch";
import Checkbox from "@/components/form/input/Checkbox";
import { Modal } from "@/components/ui/modal";
import { useAuth } from "@/context/AuthContext";
import {
  ChevronDownIcon,
  ChevronLeftIcon,
  CheckCircleIcon,
  CheckLineIcon,
  InfoIcon,
  LayoutGridIcon,
  OutlineListIcon,
  PlusLineIcon,
  TablePropertiesIcon,
} from "@/icons";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams, useSearchParams } from "react-router";
import { isValidUsername, isValidUserPassword } from "@/utils/userValidation";
import { resourceConfigs, type FieldConfig } from "./resourceConfig";
import SearchFilterInput from "./SearchFilterInput";
import SearchableSelect, { type SearchableOption } from "./SearchableSelect";
import SimpleSelect from "./SimpleSelect";

const inputClass =
  "h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 text-sm text-gray-800 shadow-theme-xs focus:border-brand-300 focus:ring-3 focus:ring-brand-500/10 focus:outline-hidden dark:border-gray-700 dark:bg-gray-900 dark:text-white/90";
const textareaClass =
  "min-h-24 h-auto w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 text-sm text-gray-800 shadow-theme-xs focus:border-brand-300 focus:ring-3 focus:ring-brand-500/10 focus:outline-hidden dark:border-gray-700 dark:bg-gray-900 dark:text-white/90";
const buttonClass =
  "inline-flex items-center justify-center whitespace-nowrap rounded-lg px-4 py-2.5 text-sm font-medium transition";
const listButtonClass =
  "inline-flex h-8 items-center justify-center whitespace-nowrap rounded-md px-3.5 text-sm transition disabled:opacity-50";

function isResource(value?: string): value is ResourceKind {
  return [
    "user",
    "role",
    "user-group",
    "action",
    "dictionary",
  ].includes(value || "");
}

function formatDateTimeInput(value: number, zone?: string) {
  return adminDate(value, zone).slice(0, 16).replace(" ", "T");
}

export default function SystemManagement() {
  const { resource: resourceParam } = useParams();
  const [searchParams] = useSearchParams();
  const resource: ResourceKind = isResource(resourceParam)
    ? resourceParam
    : "user";
  const { t } = useTranslation();
  const auth = useAuth();
  const emailEnabled=Boolean(auth.options?.email_enabled);
  const config=useMemo(()=>{
    const base=resourceConfigs[resource];
    if(resource!=="user" || !emailEnabled)return base;
    const columns=[...base.columns];
    columns.splice(columns.findIndex(column=>column.key==="username")+1,0,{key:"email",label:"security.email"});
    return {...base,columns};
  },[resource,emailEnabled]);
  const userColumns=useMemo(()=>emailEnabled?[defaultUserColumns[0],"email",...defaultUserColumns.slice(1)]:defaultUserColumns,[emailEnabled]);
  const text = useAdminText();
  const timezone = useAdminTimezone();
  const [view, setView] = useState<"cards" | "matrix" | "table">(
    resource === "user" ? "table" : resource === "action" ? "matrix" : "cards",
  );
  const [viewResource, setViewResource] = useState(resource);
  const [summaryRevision, setSummaryRevision] = useState(0);
  const [knownActionGroups,setKnownActionGroups]=useState<string[]>([]);
  const [selectionVisible,setSelectionVisible]=useState(true);
  const [groupCreateRequest,setGroupCreateRequest]=useState(0);
  const [existingDefinition,setExistingDefinition]=useState<SystemRecord>();
  const publicCatalog = usePublicCatalog();
  const actionLocales = publicCatalog?.locales ?? auth.options?.locales ?? [
    { tag: "zh-CN", name: t("developer.zh") },
    { tag: "en-US", name: t("developer.en") },
  ];
  const [detailRecord, setDetailRecord] = useState<AdminRecord>();
  const [memberAdded, setMemberAdded] = useState<number[]>([]);
  const [memberRemoved, setMemberRemoved] = useState<number[]>([]);
  const [discardToDetail,setDiscardToDetail]=useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [records, setRecords] = useState<SystemRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const defaultSize = useDefaultPageSize();
  const [pageSize, setPageSize] = useState(defaultSize);
  useEffect(() => {
    setPageSize(defaultSize);
    setPage(1);
  }, [defaultSize]);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [draftFilters, setDraftFilters] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [createPasswordVisible, setCreatePasswordVisible] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(""), 5000);
    return () => window.clearTimeout(timeout);
  }, [notice]);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<SystemRecord | null>(null);
  const [form, setForm] = useState<Record<string, unknown>>({});
  const [initialForm, setInitialForm] = useState<Record<string, unknown>>({});
  const [submitting, setSubmitting] = useState(false);
  const [permissionValid, setPermissionValid] = useState(true);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [editorOptions, setEditorOptions] = useState<
    Record<string, SearchableOption[]>
  >({});
  const [deleteTarget, setDeleteTarget] = useState<{
    ids: number[];
    label: string;
    resource: ResourceKind;
    control: "delete" | "delete-selected";
    anchor?: HTMLElement;
  }>();
  const [deleting,setDeleting]=useState(false);
  const [reviewTarget,setReviewTarget]=useState<UserRecord|null>(null);
  const [decision,setDecision]=useState<"approve"|"reject">("approve");
  const [reason,setReason]=useState("");
  const [reviewError,setReviewError]=useState("");
  const [unlockTarget, setUnlockTarget] = useState<{ user: UserRecord; anchor: HTMLElement }>();
  const [resetTarget, setResetTarget] = useState<{ user: UserRecord; kind: "password" | "totp" }>();
  const [resetValue,setResetValue] = useState("");
  const [resetConfirmation,setResetConfirmation] = useState("");
  const [resetError,setResetError] = useState("");
  const [resetVisible, setResetVisible] = useState(false);
  const [resetConfirmationVisible, setResetConfirmationVisible] = useState(false);
  function openReset(record: UserRecord, kind: "password" | "totp") {
    setResetValue(""); setResetConfirmation(""); setResetError("");
    setResetVisible(false);
    setResetConfirmationVisible(false);
    setDetailRecord(undefined);
    setResetTarget({ user: record, kind });
  }
  function closeReset() {
    setResetTarget(undefined);setResetValue("");setResetConfirmation("");setResetError("");
  }
  const [lockUser, setLockUser] = useState<UserRecord | null>(null);
  const [lockMode, setLockMode] = useState<"until" | "permanent">("until");
  const [lockUntil, setLockUntil] = useState(() =>
    formatDateTimeInput(Date.now() + 86400000, timezone),
  );
  const [lockError, setLockError] = useState("");
  const [searchExpanded, setSearchExpanded] = useState(false);
  const [tableDensity, setTableDensity] = useState<
    "compact" | "default" | "loose"
  >("default");
  const [tableSettings, setTableSettings] = useState({
    bordered: true,
    sticky: true,
    striped: true,
  });
  const [visibleColumnKeys, setVisibleColumnKeys] = useState(() =>
    resource === "user" ? userColumns : config.columns.map((column) => column.key),
  );
  const [isFullscreen, setIsFullscreen] = useState(false);
  const listRun = useRef(0);
  const editorRun = useRef(0);
  const autoSearchTimer = useRef<number | undefined>(undefined);
  const tableContainerRef = useRef<HTMLDivElement>(null);

  const canOpenPage =
    isResource(resourceParam) &&
    auth.canMenu(
      `/system/${resource}`,
    );
  const access = useRef(auth);
  useEffect(() => { access.current = auth; }, [auth]);
  const canControl = useCallback((control: string) => canSystemControl(auth, resource, control), [auth, resource]);
  const currentControl = (control: string) => canSystemControl(access.current, resource, control);
  const canRead = canOpenPage;
  const manageableRecord = (record: Record<string, unknown>, permissionAuth = auth) =>
    canManageRecord(
      resource,
      record,
      permissionAuth.user?.permission.permission_scope === "*",
      permissionAuth.canButton("system.developer.publish"),
    );
  const canRemoveRecord = (record: Record<string, unknown>, control = "delete", permissionAuth = auth) => canSystemControl(permissionAuth, resource, control) && manageableRecord(record, permissionAuth);
  const canSelectRecord = (record: Record<string, unknown>) => canRemoveRecord(record, "delete-selected");
  const openDetail = (record: AdminRecord) => { if (canControl("view-detail") && !loading) setDetailRecord(record); };

  const protectDeletion = !(auth.user?.permission.permission_scope === "*") && (canControl("delete") || canControl("delete-selected"));
  const listFields = systemListFields(resource, view, visibleColumnKeys, protectDeletion);

  const load = useCallback(async () => {
    const run = ++listRun.current;
    if (viewResource !== resource || !canRead) return;
    setLoading(true);
    setError("");
    try {
      const result = await listRecords(resource, {
        p: page,
        s: pageSize,
        ...filters,
        f: listFields,
      });
      if (run !== listRun.current) return;
      setRecords(
        result.items.map((record) =>
          resource === "user-group"
            ? {
                ...record,
                users:
                  "member_preview" in record
                    ? record.member_preview
                    : "users" in record
                      ? record.users
                      : [],
              }
            : "role_summary" in record ? { ...record, role: record.role_summary } : record,
        ) as SystemRecord[],
      );
      setTotal(result.t);
      setSelected([]);
    } catch (caught) {
      if (run !== listRun.current) return;
      setRecords([]);
      setTotal(0);
      setError(
        caught instanceof ApiError ? caught.message : t("errors.network"),
      );
    } finally {
      if (run === listRun.current) setLoading(false);
    }
  }, [canRead, filters, page, pageSize, resource, t, listFields, viewResource]);

  useEffect(() => {
    void load();
    return () => { listRun.current++; editorRun.current++; };
  }, [load]);
  useEffect(() => {
    const routeFilters = Object.fromEntries(
      [
        ...config.filters,
        ...[
          "created_from",
          "created_to",
          "last_logged_in_from",
          "last_logged_in_to",
          "has_permissions",
          "has_members",
          "group_exact",
          "groups_all",
          "groups_exact",
        ].map((key) => ({ key })),
      ]
        .map((filter) => [filter.key, searchParams.get(filter.key) || ""])
        .filter(([, value]) => value),
    );
    setViewResource(resource);
    setView(
      resource === "user"
        ? "table"
        : resource === "action"
          ? "matrix"
          : "cards",
    );
    setDetailRecord(undefined);
    setPage(1);
    setFilters(routeFilters);
    setDraftFilters(routeFilters);
    setRecords([]);
    setSearchExpanded(false);
    setVisibleColumnKeys(resource === "user" ? userColumns : config.columns.map((column) => column.key));
  }, [config.columns, config.filters, resource, searchParams,userColumns]);
  useEffect(() => () => window.clearTimeout(autoSearchTimer.current), [canControl]);

  const applySearch = (nextFilters = draftFilters, control: "query" | "reset-query" = "query") => {
    if (!currentControl(control)) return;
    window.clearTimeout(autoSearchTimer.current);
    setPage(1);
    setFilters({ ...nextFilters });
  };

  const scheduleSearch = (nextFilters = draftFilters) => {
    window.clearTimeout(autoSearchTimer.current);
    if (!currentControl("query")) return;
    autoSearchTimer.current = window.setTimeout(
      () => applySearch(nextFilters),
      500,
    );
  };

  const searchEditorOptions = async (
    field: FieldConfig,
    query: string,
  ): Promise<SearchableOption[]> => {
    if (field.type === "action-group") {
      const merged = [
        ...new Set([
          ...knownActionGroups,
          ...(publicCatalog?.group_order ?? []),
        ]),
      ];
      return merged
        .filter((g) => g.toLowerCase().includes(query.toLowerCase()))
        .map((group) => ({ label: group, value: group }));
    }
    const definitions =
      field.type === "action-select"
        ? {
            resource: "action" as const,
            fields: ["name", "word"],
            map: (item: SystemRecord) => ({
              label: `${"name" in item ? item.name : ""} · ${"word" in item ? item.word : ""}`,
              value: "code" in item ? item.code : "",
            }),
          }
        : field.type === "role-select"
          ? {
              resource: "role" as const,
              fields: ["name", "word"],
              map: (item: SystemRecord) => ({
                label: `${"name" in item ? item.name : ""} · ${"word" in item ? item.word : ""}`,
                value: item.id,
              }),
            }
          : {
              resource: "user" as const,
              fields: ["username", "code"],
              map: (item: SystemRecord) => ({
                label: `${"username" in item ? item.username : ""} · ${"code" in item ? item.code : ""}`,
                value: item.id,
              }),
            };
    if (!auth.canMenu(`/system/${definitions.resource}`)) return [];
    const f =
      definitions.resource === "role"
        ? "id,name,word,manageable"
        : definitions.resource === "user"
          ? "id,username,code,manageable"
          : "id,name,word,code,manageable";
    const requests = [
      listRecords(definitions.resource, { q: query, p: 1, s: 20, f }),
    ];
    const results = await Promise.all(requests);
    const options = new Map<string, SearchableOption>();
    for (const result of results) {
      for (const item of result.items) {
        if (
          field.type === "role-select" &&
          "manageable" in item &&
          item.manageable === false &&
          item.id !== form.role_id
        ) {
          continue;
        }
        const option = definitions.map(item);
        options.set(String(option.value), option);
      }
    }
    return [...options.values()];
  };

  useEffect(()=>{
    if(!editorOpen || resource!=="action" || editing || typeof form.word!=="string" || !form.word.trim()){
      setExistingDefinition(undefined);return;
    }
    const word=form.word.trim();
    let active=true;
    const timer=window.setTimeout(()=>{
      listRecords("action",{word,p:1,s:20,f:"id,word,config"}).then(result=>{
        if(active)setExistingDefinition(result.items.find(row=>"word" in row && row.word===word));
      }).catch(()=>{if(active)setExistingDefinition(undefined);});
    },180);
    return ()=>{active=false;window.clearTimeout(timer);};
  },[editorOpen,resource,editing,form.word]);

  const openEditor = async (sparse?: SystemRecord) => {
    if (!currentControl(sparse ? "edit" : "create") || (sparse && loading)) return;
    const run = ++editorRun.current;
    let record: SystemRecord | undefined;
    try { record = sparse ? await getAdminRecord(resource, sparse.id) as unknown as SystemRecord : undefined; }
    catch (cause) { if (run === editorRun.current) setError(cause instanceof Error ? cause.message : t("errors.network")); return; }
    if (run !== editorRun.current || !currentControl(sparse ? "edit" : "create")) return;
    if (record && !manageableRecord(record as unknown as AdminRecord, access.current)) return;
    setDetailRecord(undefined);
    setMemberAdded([]);
    setMemberRemoved([]);
    const values: Record<string, unknown> = {};
    const selectedOptions: Record<string, SearchableOption[]> = {};
    for (const field of config.fields) values[field.key] = field.defaultValue;
    if (record) {
      for (const field of config.fields) {
        if (field.key === "password") values.password = "";
        else if (field.key === "user_ids" && "users" in record)
          values.user_ids = (Array.isArray(record.users) ? record.users : []).map((user: { id: number }) => user.id);
        else if (field.key === "value" && "value" in record)
          values.value = JSON.stringify(record.value, null, 2);
        else
          values[field.key] = (record as unknown as Record<string, unknown>)[
            field.key
          ];
      }
      if ("actions" in record)
        selectedOptions.action_codes = record.actions.map((action) => ({
          label: `${action.name} · ${action.word}`,
          value: action.code,
        }));
      if ("role_summary" in record && record.role_summary) {
        const role=record.role_summary as {id:number;name:string;word:string};
        selectedOptions.role_id=[{label:`${role.name} · ${role.word}`,value:role.id}];
      } else if ("role" in record && record.role)
        selectedOptions.role_id = [
          {
            label: `${record.role.name} · ${record.role.word}`,
            value: record.role.id,
          },
        ];
      if ("users" in record)
        selectedOptions.user_ids = (Array.isArray(record.users) ? record.users : []).map((user: { username: string; code: string; id: number }) => ({
          label: `${user.username} · ${user.code}`,
          value: user.id,
        }));
      if ("group" in record && record.group)
        selectedOptions.group = [{ label: record.group, value: record.group }];
    }
    if (resource === "action" && record && "config" in record) {
      values.config = sanitizeActionConfig(record.config);
      values.names = record.names ?? {};
    }
    setPermissionValid(true);
    setEditing(record || null);
    setForm(values);
    setInitialForm(values);
    setEditorOptions(selectedOptions);
    setFormErrors({});
    setError("");
    setCreatePasswordVisible(false);
    setEditorOpen(true);
  };

  const submitEditor = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!currentControl(editing ? "edit" : "create") || (editing && !manageableRecord(editing as unknown as AdminRecord, access.current))) return;
    const nextErrors: Record<string, string> = {};
    for (const field of config.fields) {
      const value = form[field.key];
      if (
        (field.required || (!editing && field.key === "password")) &&
        (value === undefined || value === null || (typeof value==="string" && !value.trim()))
      )
        nextErrors[field.key] = text("system.validation.required", {
          field: t(field.label),
        });
    }
    if (resource === "user") {
      if (form.username && !isValidUsername(form.username))
        nextErrors.username = t("validation.username");
      if ((!editing || form.password) && form.password && !isValidUserPassword(form.password))
        nextErrors.password = t("validation.password");
    }
    if (resource === "action") {
      if (typeof form.word !== "string" || !/^[a-z][a-z0-9_-]*:(?:read|create|update|delete|all|default|grant):[a-z][a-z0-9_-]*(?::[a-z][a-z0-9_-]*)+$/.test(form.word) || form.word.length > 128) nextErrors.word = t("catalogUI.invalid");
      if (typeof form.group !== "string" || !isValidActionGroup(form.group, String(form.word).split(":")[0])) nextErrors.group = text("system.validation.required", {field:t("fields.group")});
    }
    if (resource === "dictionary") {
      if (
        typeof form.key !== "string" ||
        !/^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*$/.test(form.key)
      )
        nextErrors.key = t("validation.dictionaryKey");
      try {
        JSON.parse(String(form.value));
      } catch {
        nextErrors.value = t("validation.json");
      }
    }
    setFormErrors(nextErrors);
    if (Object.keys(nextErrors).length || !permissionValid || (resource==="action"&&!editing&&existingDefinition && "word" in existingDefinition && existingDefinition.word===form.word)) return;
    setSubmitting(true);
    setError("");
    setNotice("");
    try {
      let payload = changedEditorFields(config.fields,form,initialForm,!!editing);
      if (resource === "action") {
        delete payload.name;
        const initialNames = (initialForm.names ?? {}) as Record<string, string>;
        const names = Object.fromEntries(
          Object.entries((form.names ?? {}) as Record<string, string>)
            .filter(([tag, value]) => !editing || value !== initialNames[tag]),
        );
        if (Object.keys(names).length > 0) payload.names = names;
        payload.config = sanitizeActionConfig(
          (form.config as Parameters<typeof sanitizeActionConfig>[0]) ?? { bindings: [] },
        );
      }
      if (form.action_bindings !== undefined) {
        const bindings = form.action_bindings as ActionResourceBinding[];
        if (resource === "action") {
          const catalog = await getPermissionCatalog();
          payload.config = sanitizeActionConfig(
            resolveResourceBindings(
              catalog.resource_catalog,
              String(bindings[0]?.resource_key.split(":")[0] ?? catalog.enabled_scopes?.[0] ?? "admin"),
              bindings,
            ),
          );
        } else {
          delete payload.action_codes;
          payload.action_bindings = bindings;
        }
      }
      if (resource === "user-group" && editing) {
        delete payload.user_ids;
        if (memberAdded.length && currentControl("add-members")) payload.add_user_ids = memberAdded;
        if (memberRemoved.length && currentControl("remove-members")) payload.remove_user_ids = memberRemoved;
      }
      payload = authorizedEditorPayload(resource, payload, currentControl(editing ? "edit" : "create"), currentControl(editing ? "edit" : "create"), !!editing);
      if (editing && Object.keys(payload).length === 0) {
        setError(t("messages.noChanges"));
        return;
      }
      if (!currentControl(editing ? "edit" : "create") || (editing && !manageableRecord(editing as unknown as AdminRecord, access.current))) return;
      const saved = editing ? await updateRecord(resource, editing.id, payload) : await createRecord(resource, payload);
      if (saved?.id && currentControl("view-detail")) setDetailRecord(saved as unknown as AdminRecord);
      setNotice(t(editing ? "messages.updated" : "messages.created"));
      setEditorOpen(false);
      setSummaryRevision((value) => value + 1);
      await load();
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.data.error_code==="DICTIONARY_CONFLICT" ? t("managementValidation.duplicateDictionary") : caught.message
          : caught instanceof Error
            ? caught.message
            : t("errors.network"),
      );
    } finally {
      setSubmitting(false);
    }
  };

  function remove(ids: number[], control: "delete" | "delete-selected" = "delete", anchor?: HTMLElement) {
    if(!ids.length || !currentControl(control) || ids.some(id=>!records.some(record=>record.id===id && canRemoveRecord(record as unknown as AdminRecord,control,access.current))))return;
    const record=records.find(row=>row.id===ids[0]);
    const label = control === "delete-selected"
      ? text("system.confirm.deleteSelected", { count: ids.length })
      : text("system.confirm.delete", { name: recordName(record as unknown as AdminRecord) });
    setDeleteTarget({ resource, ids: [...ids], control, label, anchor });
  }
  async function confirmDelete() {
    if(!deleteTarget || deleteTarget.resource!==resource || deleting)return;
    const {ids,control}=deleteTarget;
    setDeleting(true);
    try {
      if(!currentControl(control))return;
      await deleteRecords(resource,ids);
      setSelected([]);setDeleteTarget(undefined);
      setSummaryRevision(n=>n+1);
      if(records.length===ids.length && page>1)setPage(n=>n-1);else await load();
      setNotice(t("messages.deleted"));
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setDeleteTarget(undefined);
        return;
      }
      setError(err instanceof Error ? err.message : t("errors.network"));
    }
    finally{setDeleting(false);}
  }

  function openReview(user: UserRecord) {
    if(resource!=="user" || !currentControl("approve") || !manageableRecord(user as unknown as AdminRecord, access.current))return;
    setDecision("approve");setReason("");setReviewError("");setReviewTarget(user);
  }
  async function submitReview(event:React.FormEvent) {
    event.preventDefault();
    if(!reviewTarget || submitting || !currentControl("approve"))return;
    if(decision==="reject" && !reason.trim()){setReviewError(t("users.rejectionReason"));return;}
    setSubmitting(true);
    try{
      await updateRecord("user",reviewTarget.id,decision==="approve"?{review_decision:decision}:{review_decision:decision,reject_reason:reason.trim()});
      setReviewTarget(null);setSummaryRevision(n=>n+1);await load();
      setNotice(t(decision==="approve"?"messages.approved":"messages.rejected"));
    }catch(cause){setReviewError(cause instanceof Error?cause.message:t("errors.network"));}
    finally{setSubmitting(false);}
  }
  const unlock = async (user: UserRecord) => {
    if (resource !== "user" || !currentControl("unlock") || !manageableRecord(user as unknown as AdminRecord, access.current)) return;
    await jsonRequest("/user/"+user.id+"/unlock","POST");
    setUnlockTarget(undefined);
    setNotice(t("messages.unlocked"));
    setSummaryRevision((value) => value + 1);
    await load();
  };

  const unlockPassword = async (user: UserRecord) => {
    if (resource !== "user" || !currentControl("unlock-password") || !manageableRecord(user as unknown as AdminRecord, access.current)) return;
    const metadata = { ...(user.metadata || {}) };
    delete metadata.password_change_failures;
    await updateRecord("user", user.id, { metadata });
    setNotice(t("messages.passwordUnlocked"));
    setSummaryRevision((value) => value + 1);
    await load();
  };

  const submitLock = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!lockUser || resource !== "user" || !currentControl("lock")) return;
    const expiration =
      lockMode === "permanent" ? 0 : parseAdminDateTime(lockUntil, timezone);
    // eslint-disable-next-line react-hooks/purity -- This deadline check runs only in the form submit handler.
    if (lockMode === "until" && (!Number.isFinite(expiration) || expiration <= Date.now()))
      return setLockError(t("users.futureLock"));
    setLockError("");
    try {
      await jsonRequest("/user/"+lockUser.id+"/lock","POST",{lock_expired_at:expiration});
    } catch (cause) {
      setLockError(cause instanceof Error ? cause.message : t("errors.network"));
      return;
    }
    setLockUser(null);
    setNotice(t("messages.locked"));
    setSummaryRevision((value) => value + 1);
    await load();
  };

  function finishEditing(toDetail:boolean) {
    setEditorOpen(false);
    if(toDetail && editing && currentControl("view-detail"))setDetailRecord(editing as unknown as AdminRecord);
  }
  function closeEditor(toDetail=false) {
    if(submitting)return;
    if(JSON.stringify(form)!==JSON.stringify(initialForm) || memberAdded.length || memberRemoved.length){
      setDiscardToDetail(toDetail);setDiscardOpen(true);
    }else finishEditing(toDetail);
  }
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const selectableRecords = records.filter(record => canSelectRecord(record as unknown as AdminRecord));
  const checkedSelected = selected.filter(id => selectableRecords.some(record => record.id === id));
  const allSelected = selectableRecords.length > 0 && checkedSelected.length === selectableRecords.length;
  const displayColumns = useMemo(() => {
    if (view !== "matrix") return config.columns;
    const labels: Record<string, string> = {
      menu: "permission-display.relatedMenus",
      resource: "permission-display.allowedOperations",
      button: "permission-display.includedFeatures",
    };
    return ["name", "menu", "resource", "button"].flatMap(key => {
      const column = config.columns.find(item => item.key === key);
      return column ? [{ ...column, label: labels[key] ?? column.label }] : [];
    });
  }, [config.columns, view]);
  const tableColumns = displayColumns.filter(column => visibleColumnKeys.includes(column.key));
  const visibleFilters = searchExpanded
    ? config.filters
    : config.filters.slice(0, 3);
  const cellPadding =
    tableDensity === "compact"
      ? "px-3 py-2"
      : tableDensity === "loose"
        ? "px-5 py-4"
        : "px-4 py-3";

  const renderValue = (record: SystemRecord, key: string, kind?: string) => {
    const value = (record as unknown as Record<string, unknown>)[key];
    if (resource === "action" && ["resource", "menu", "button"].includes(key) && "config" in record) {
      const result = permissionResult(record.config);
      const kind = key === "resource" ? "operations" : key === "menu" ? "menus" : "features";
      const entries = result[kind];
      const readable = (value: string) => t(`${kind}.${value}`, {
        defaultValue: t("permission-display.unresolvedLabel"),
      });
      if (!result.available || (key === "button" && !result.featuresKnown && !result.all)) {
        return <span className="text-xs text-gray-500 dark:text-gray-400">{t("permission-display.unavailable")}</span>;
      }
      if (result.all) {
        const label = { operations: "allOperations", menus: "allMenus", features: "allFeatures" }[kind];
        return <span className="inline-flex items-center whitespace-nowrap rounded bg-error-50 px-2 py-1 text-xs text-error-700 dark:bg-error-500/15 dark:text-error-300">{t(`permission-display.${label}`)}</span>;
      }
      if (!entries.length) {
        const label = { operations: "noOperations", menus: "noResource", features: "noFeatures" }[kind];
        return <span className="text-xs text-gray-500 dark:text-gray-400">{t(`permission-display.${label}`)}</span>;
      }
      const shown = key === "resource" ? entries : entries.slice(0, 3);
      return (
        <div className="flex max-w-96 flex-wrap items-center gap-1.5" data-permission-result={key}>
          {key === "button" ? (
            <span className="wrap-anywhere">{shown.map(readable).join("、")}</span>
          ) : shown.map(value => (
            <span
              className={`rounded px-2 py-1 text-xs wrap-anywhere ${key === "menu" ? "bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300" : value === "delete" ? "bg-error-50 text-error-700 dark:bg-error-500/15 dark:text-error-300" : "bg-gray-100 dark:bg-white/10"}`}
              key={value}
            >
              {readable(value)}
            </span>
          ))}
          {entries.length > shown.length && (canControl("view-detail") ? (
            <button className="text-brand-500 hover:underline" onClick={() => openDetail(record as unknown as AdminRecord)} type="button">
              {t("permission-display.viewAll").replace("{count}", String(entries.length))}
            </button>
          ) : (
            <span className="text-xs text-gray-500 dark:text-gray-400">
              {t("permission-display.total").replace("{count}", String(entries.length))}
            </span>
          ))}
        </div>
      );
    }
    if (key === "last_logged_in_at" && !value)
      return <span className="whitespace-nowrap">{text("system-insights.neverLoggedIn")}</span>;
    if (kind === "date" || key.endsWith("_at"))
      return (
        <span className="whitespace-nowrap tabular-nums">
          {adminDate(value, timezone)}
        </span>
      );
    if (kind === "status")
      return (
        <span
          className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ${value === 1 ? "bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-400" : value === 2 ? "bg-error-50 text-error-700 dark:bg-error-500/15 dark:text-error-400" : "bg-warning-50 text-warning-700 dark:bg-warning-500/15 dark:text-warning-400"}`}
        >
          {t(
            value === 1
              ? "status.active"
              : value === 2
                ? "status.locked"
                : "status.pending",
          )}
        </span>
      );
    if (kind === "role")
      return value && typeof value === "object" && "name" in value ? (
        <Link
          className="text-brand-500 hover:underline"
          to={`/system/role?word=${encodeURIComponent(String("word" in value ? value.word : ""))}`}
        >
          {String(value.name)}
        </Link>
      ) : (
        "—"
      );
    if (kind === "tags" && Array.isArray(value))
      return (
        <div className="flex min-w-48 flex-wrap gap-1">
          {value.map((item) => (
            <Link
              key={String(item)}
              className="rounded bg-brand-50 px-2 py-1 text-xs text-brand-700 dark:bg-brand-500/15 dark:text-brand-300"
              to={`/system/action?code=${encodeURIComponent(value.join(","))}`}
            >
              {String(item)}
            </Link>
          ))}
        </div>
      );
    if (kind === "users" && Array.isArray(value))
      return (
        <div className="flex min-w-40 flex-wrap gap-1">
          {value.map((item) => (
            <Link
              key={(item as { id: number }).id}
              className="rounded bg-gray-100 px-2 py-1 text-xs dark:bg-gray-800"
              to={`/system/user?username=${encodeURIComponent((item as { username: string }).username)}`}
            >
              {(item as { username: string }).username}
            </Link>
          ))}
        </div>
      );
    if (kind === "json") {
      const compact = JSON.stringify(value);
      return (
        <details className="group w-full max-w-48 min-w-0">
          <summary
            title={compact}
            className="block w-full max-w-48 cursor-pointer overflow-hidden text-ellipsis whitespace-nowrap rounded bg-gray-50 px-2 py-1 font-mono text-xs text-gray-600 dark:bg-gray-800 dark:text-gray-300"
          >
            {compact}
          </summary>
          <pre className="mt-2 max-h-72 overflow-auto rounded bg-gray-50 p-2 text-xs whitespace-pre-wrap dark:bg-gray-800">
            {JSON.stringify(value, null, 2)}
          </pre>
        </details>
      );
    }
    if (kind === "boolean")
      return (
        <span
          className={`inline-flex items-center whitespace-nowrap rounded px-2 py-1 text-xs ${value ? "bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-300" : "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300"}`}
        >
          {resource === "dictionary" ? text(value ? "system.enabled.yes" : "system.enabled.no") : t(value ? "common.yes" : "common.no")}
        </span>
      );
    if (kind === "category")
      return (
        <span
          className={`inline-flex items-center whitespace-nowrap rounded px-2 py-1 text-xs ${value === 0 ? "bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300" : "bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-300"}`}
        >
          {t(value === 0 ? "category.permission" : "category.jwt")}
        </span>
      );
    if (kind === "rules" && typeof value === "string")
      return (
        <div className="flex min-w-52 flex-wrap gap-1">
          {value
            .split(/\r?\n/)
            .filter(Boolean)
            .map((rule, index) => (
              <span
                key={`${index}:${rule}`}
                className={`rounded px-2 py-1 text-xs ${"category" in record && typeof record.category === "number" ? (record.category === 0 ? "bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300" : "bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-300") : rule.trim().toUpperCase().startsWith("DELETE|") ? "bg-error-50 text-error-700 dark:bg-error-500/15 dark:text-error-300" : rule.trim().toUpperCase().startsWith("GET|") ? "bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-300" : rule.trim().toUpperCase().startsWith("PATCH|") ? "bg-warning-50 text-warning-700 dark:bg-warning-500/15 dark:text-warning-300" : rule.trim().toUpperCase().startsWith("POST|") ? "bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300" : "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300"}`}
              >
                {rule}
              </span>
            ))}
        </div>
      );
    if (key === "email" && typeof value === "string" && value)
      return (
        <span className="block max-w-60 truncate" title={value}>
          {value}
        </span>
      );
    return value === undefined || value === null || value === ""
      ? "—"
      : String(value);
  };

  const updateForm = (field: FieldConfig, value: unknown) => {
    setForm((current) => ({ ...current, [field.key]: value }));
    setFormErrors((current) => ({ ...current, [field.key]: "" }));
  };

  const selectedActionGroups = selectedGroupFilter(filters.groups_exact, filters.group_exact);
  const entity = t(config.entity);
  const editorDirty = JSON.stringify(form) !== JSON.stringify(initialForm) || memberAdded.length > 0 || memberRemoved.length > 0;
  if (!canOpenPage) return <NotFound />;
  return (
    <>
      <PageMeta
        title={`${t(config.title)} | TailAdmin`}
        description={t("system.description")}
      />
      <h1 className="sr-only">{t(config.title)}</h1>
      <div
        className={`grid grid-cols-1 items-start gap-4 ${resource === "action" ? "md:grid-cols-[10rem_minmax(0,1fr)] xl:grid-cols-[12rem_minmax(0,1fr)]" : ""} ${isFullscreen ? "fixed inset-0 z-99999 content-start overflow-auto bg-gray-50 p-4 dark:bg-gray-950" : ""}`}
        data-testid="system-management-page"
        ref={tableContainerRef}
      >
        {resource !== "dictionary" && <div className="col-span-full min-w-0">
          <ManagementOverview
            resource={resource}
            allowed={canRead}
            refreshKey={summaryRevision}
            filters={filters}
            onFilter={(updates) => {
              const next = { ...draftFilters };
              for (const [key, value] of Object.entries(updates)) {
                if (value === undefined) delete next[key];
                else next[key] = String(value);
              }
              setDraftFilters(next);
              applySearch(next);
            }}
            onGroup={(id) => { if (canControl("view-detail")) void getAdminRecord("user-group", id).then(openDetail); }}
          />
        </div>}
        <div className="col-span-full min-w-0 rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900">
          <ActiveFilters
            filters={filters}
            onChange={(updates) => {
              const next = { ...draftFilters };
              for (const [key, value] of Object.entries(updates)) {
                if (value === undefined) delete next[key];
                else next[key] = String(value);
              }
              setDraftFilters(next);
              applySearch(next);
            }}
          />
          <form
            data-testid="management-search"
            className="flex flex-col items-stretch gap-4 lg:flex-row lg:items-start lg:justify-between"
            onSubmit={(event) => {
              event.preventDefault();
              applySearch();
            }}
          >
            <div className="flex min-w-0 flex-1 flex-wrap items-start gap-x-2 gap-y-3">
              {visibleFilters.map((filter) => (
                <div className="flex w-full items-center gap-2 sm:w-auto" key={filter.key}>
                  <span aria-hidden="true" className="shrink-0 text-sm text-gray-700 after:content-[':'] dark:text-gray-300">
                    {t(filter.label)}
                  </span>
                  <div className={`min-w-0 flex-1 ${filter.type === "status" || filter.type === "tags" ? "sm:w-70" : filter.type ? "sm:w-40" : "sm:w-52"}`}>
                    {filter.type === "status" ? (
                      <SimpleSelect
                        testId={`system-filter-${filter.key}`}
                        ariaLabel={t(filter.label)}
                        name={filter.key}
                        compact
                        multiple
                        clearable
                        onChange={(nextValue) => {
                          const next = {
                            ...draftFilters,
                            [filter.key]: String(nextValue),
                          };
                          setDraftFilters(next);
                          scheduleSearch(next);
                        }}
                        options={[
                          { label: t("status.pending"), value: "0" },
                          { label: t("status.active"), value: "1" },
                          { label: t("status.locked"), value: "2" },
                        ]}
                        placeholder={t(filter.label)}
                        value={draftFilters[filter.key] || ""}
                      />
                    ) : filter.type === "boolean" ? (
                      <SimpleSelect
                        testId={`system-filter-${filter.key}`}
                        ariaLabel={t(filter.label)}
                        name={filter.key}
                        compact
                        clearable
                        onChange={(nextValue) => {
                          const next = {
                            ...draftFilters,
                            [filter.key]: String(nextValue),
                          };
                          setDraftFilters(next);
                          scheduleSearch(next);
                        }}
                        options={[
                          { label: t(filter.label), value: "" },
                          { label: t("common.yes"), value: "true" },
                          { label: t("common.no"), value: "false" },
                        ]}
                        placeholder={t(filter.label)}
                        value={draftFilters[filter.key] || ""}
                      />
                    ) : filter.type === "category" ? (
                      <SimpleSelect
                        testId={`system-filter-${filter.key}`}
                        ariaLabel={t(filter.label)}
                        name={filter.key}
                        compact
                        clearable
                        onChange={(nextValue) => {
                          const next = {
                            ...draftFilters,
                            [filter.key]: String(nextValue),
                          };
                          setDraftFilters(next);
                          scheduleSearch(next);
                        }}
                        options={[
                          { label: t(filter.label), value: "" },
                          { label: t("category.permission"), value: "0" },
                          { label: t("category.jwt"), value: "1" },
                        ]}
                        placeholder={t(filter.label)}
                        value={draftFilters[filter.key] || ""}
                      />
                    ) : (
                      <SearchFilterInput
                        fieldKey={filter.key}
                        label={t(filter.label)}
                        placeholder={text("system.common.enter", { field: t(filter.label) })}
                        multiple={filter.type === "tags"}
                        splitLines={filter.splitLines}
                        onChange={(nextValue) =>
                          setDraftFilters((value) => ({
                            ...value,
                            [filter.key]: nextValue,
                          }))
                        }
                        onCommit={(nextValue) =>
                          scheduleSearch({ ...draftFilters, [filter.key]: nextValue })
                        }
                        onFocus={() => window.clearTimeout(autoSearchTimer.current)}
                        resource={resource}
                        value={draftFilters[filter.key] || ""}
                      />
                    )}
                  </div>
                </div>
              ))}
            </div>
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
              {canControl("reset-query") && <button
                className={`${listButtonClass} border border-gray-300 text-gray-700 dark:border-gray-700 dark:text-gray-300`}
                onClick={() => {
                  if (!canControl("reset-query")) return;
                  setDraftFilters({});
                  applySearch({}, "reset-query");
                }}
                type="button"
              >
                {t("common.reset")}
              </button>}
              {canControl("query") && <button
                className={`${listButtonClass} bg-brand-500 text-white hover:bg-brand-600`}
                aria-busy={loading}
                type="submit"
              >
                {t("common.search")}
              </button>}
              {config.filters.length > 3 && (
                <button
                  className={`${listButtonClass} gap-1 text-brand-500`}
                  data-testid="management-more-filters" aria-expanded={searchExpanded}
                  onClick={() => setSearchExpanded((current) => !current)}
                  type="button"
                >
                  {t(searchExpanded ? "common.less" : "common.more")}
                  <ChevronDownIcon aria-hidden="true" className={`size-4 ${searchExpanded ? "rotate-180" : ""}`} />
                </button>
              )}
            </div>
          </form>
        </div>

        {resource === "action" && <ActionGroupNavigation
          onOptions={setKnownActionGroups}
          createRequest={groupCreateRequest}
          onCreated={group => {
            if (!editorOpen) return;
            setForm(current => ({ ...current, group }));
            setEditorOptions(current => ({ ...current, group: [{ label: group, value: group }] }));
          }}
          onSaved={() => {
            setSummaryRevision(value => value + 1);
            void load();
          }}
          revision={summaryRevision}
          selected={selectedActionGroups}
          onChange={groups => {
            const next = { ...draftFilters };
            delete next.group_exact;
            if (groups.length) next.groups_exact = JSON.stringify(groups);
            else delete next.groups_exact;
            setDraftFilters(next);
            applySearch(next);
          }}
        />}
        <div className="min-w-0 rounded-xl border border-gray-200 bg-white p-4.5 dark:border-gray-800 dark:bg-gray-900">
          {resource !== "user" && (
            <div className="mb-4 flex justify-end" data-testid="management-result-caption">
              <div className="inline-flex rounded-md bg-gray-100 p-0.5 dark:bg-white/5" data-testid="management-view-switch">
                {(
                  [resource === "action" ? "matrix" : "cards", "table"] as const
                ).map((mode) => {
                  const ViewIcon = mode === "cards" ? LayoutGridIcon : mode === "matrix" ? TablePropertiesIcon : OutlineListIcon;
                  return (
                    <label className="relative block cursor-pointer" key={mode}>
                      <input
                        checked={view === mode}
                        className="peer sr-only"
                        name="management-view"
                        onChange={() => setView(mode)}
                        type="radio"
                        value={mode}
                      />
                      <span
                        className="flex h-7 items-center gap-1.5 whitespace-nowrap rounded px-3 text-sm text-gray-600 peer-checked:bg-white peer-checked:font-medium peer-checked:text-[var(--color-brand-text)] peer-focus-visible:ring-2 peer-focus-visible:ring-brand-500 dark:text-gray-300 dark:peer-checked:bg-gray-800"
                        data-testid={`management-view-${mode}`}
                      >
                        <ViewIcon aria-hidden="true" className="size-4" />
                        {text(`system-insights.${mode}`)}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {canControl("create") && (
                <button data-testid="management-create"
                  className={`${listButtonClass} gap-1.5 bg-brand-500 text-white hover:bg-brand-600`}
                  onClick={() => openEditor()}
                  type="button"
                >
                  <PlusLineIcon aria-hidden="true" className="size-4" />
                  {t("common.create")}
                </button>
              )}
              {(view === "cards" || selectionVisible) && canControl("delete-selected") && checkedSelected.length > 0 && (
                <button
                  className={`${listButtonClass} border border-error-500 text-error-600 hover:bg-error-50 dark:hover:bg-error-500/10`}
                  disabled={loading}
                  onClick={() => void remove(checkedSelected, "delete-selected")}
                  type="button"
                >
                  {t("common.batchDelete")}
                </button>
              )}
            </div>
            <ResultToolbar
              loading={loading}
              cardView={view === "cards"}
              canRefresh={canControl("refresh")}
              refresh={() => {
                if (!canControl("refresh")) return;
                setSummaryRevision((value) => value + 1);
                void load();
              }}
              density={tableDensity}
              setDensity={setTableDensity}
              fullscreen={isFullscreen}
              toggleFullscreen={() => setIsFullscreen((v) => !v)}
              columns={displayColumns}
              selectionColumn={{visible:selectionVisible,toggle:()=>{setSelectionVisible(value=>!value);setSelected([]);}}}
              visible={tableColumns.map(column => column.key)}
              setVisible={next => setVisibleColumnKeys(current => {
                const displayKeys = new Set(displayColumns.map(column => column.key));
                const previous = current.filter(key => displayKeys.has(key));
                return [...current.filter(key => !displayKeys.has(key)), ...(typeof next === "function" ? next(previous) : next)];
              })}
              settings={tableSettings}
              setSettings={setTableSettings}
            />
          </div>
          {error && !editorOpen && (
            <p role="alert" className="m-5 rounded-lg bg-error-50 p-3 text-sm text-error-600 dark:bg-error-500/10 dark:text-error-400">
              {error}
            </p>
          )}
          {notice && (
            <div
              className="pointer-events-none fixed inset-x-0 top-4 z-99999 flex justify-center px-4"
              role="status"
            >
              <p className="inline-flex items-center gap-2 rounded-lg bg-success-50 px-4 py-2 text-sm text-success-700 shadow-theme-md dark:bg-gray-800 dark:text-success-300">
                <CheckCircleIcon aria-hidden="true" className="size-4" />
                {notice}
              </p>
            </div>
          )}
          {!canRead ? (
            <p className="p-8 text-center text-gray-500">
              {t("errors.noPermission")}
            </p>
          ) : view === "cards" ? (
            <>
              <div className="mb-3.5 mt-1 flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300">
                <Checkbox
                  ariaLabel={text("system-insights.selectAllPage")}
                  label={text("system-insights.selectAllPage")}
                  checked={allSelected}
                  indeterminate={checkedSelected.length > 0 && !allSelected}
                  disabled={loading || !selectableRecords.length}
                  onChange={(checked) => {
                    if (!currentControl("delete-selected")) return;
                    setSelected(checked ? selectableRecords.map(record => record.id) : []);
                  }}
                />
                {checkedSelected.length > 0 && (
                  <span className="text-gray-500 dark:text-gray-400">
                    {text("system-insights.selected", { count: checkedSelected.length })}
                  </span>
                )}
              </div>
              <ResourceCards
                resource={resource}
                records={records as unknown as AdminRecord[]}
                loading={loading}
                selected={checkedSelected}
                canSelectRecord={canSelectRecord}
                canEditRecord={record => manageableRecord(record)}
                canDeleteRecord={record => canRemoveRecord(record)}
                onSelect={(id) => {
                  if (!records.some(record => record.id === id && canSelectRecord(record as unknown as AdminRecord))) return;
                  setSelected((old) =>
                    old.includes(id)
                      ? old.filter((value) => value !== id)
                      : [...old, id],
                  );
                }}
                onDetail={canControl("view-detail") ? openDetail : undefined}
                onEdit={
                  canControl("edit")
                    ? (record) => openEditor(record as unknown as SystemRecord)
                    : undefined
                }
                onDelete={canControl("delete") ? (id) => void remove([id]) : undefined}
                renderValue={(key, _value, record) =>
                  renderValue(
                    record as unknown as SystemRecord,
                    key,
                    config.columns.find((column) => column.key === key)?.kind,
                  )
                }
              />
            </>
          ) : (
            <div className={`relative overflow-x-auto ${tableSettings.bordered ? "rounded-t-md border border-gray-200 dark:border-gray-800" : ""}`}>
              <table
                data-testid="management-table"
                className="w-full text-start text-sm"
              >
                <thead
                  className={tableSettings.sticky ? "sticky top-0 z-20 bg-gray-50 dark:bg-gray-900" : "bg-gray-50 dark:bg-gray-900"}
                >
                  <tr className="border-b border-gray-200 bg-gray-50 text-gray-700 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-300">
                    {selectionVisible && <th
                      className={`${cellPadding} whitespace-nowrap bg-gray-50 dark:bg-gray-900 ${tableSettings.bordered ? "border-e border-gray-200 dark:border-gray-800" : ""}`}
                    >
                      <Checkbox
                        checked={allSelected}
                        ariaLabel={text("system-insights.selectAllPage")}
                        indeterminate={checkedSelected.length > 0 && !allSelected}
                        disabled={!selectableRecords.length}
                        onChange={(checked) => {
                          if (!currentControl("delete-selected")) return;
                          setSelected(checked ? selectableRecords.map(record => record.id) : []);
                        }}
                      />
                    </th>}
                    {tableColumns.map((column) => (
                      <th
                        className={`${cellPadding} bg-gray-50 text-start whitespace-nowrap dark:bg-gray-900 ${tableSettings.bordered ? "border-e border-gray-200 dark:border-gray-800" : ""}`}
                        key={column.key}
                      >
                        {t(column.label)}
                      </th>
                    ))}
                    {canRead && (
                      <th className={`sticky end-0 z-30 border-s border-gray-200 bg-gray-50 text-start whitespace-nowrap shadow-theme-sm dark:border-gray-800 dark:bg-gray-900 ${cellPadding}`}>
                        {t("common.actions")}
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody aria-busy={loading}>
                  {loading ? (
                    Array.from({ length: 6 }, (_, rowIndex) => (
                      <tr
                        key={`skeleton-${rowIndex}`}
                        className={`border-b border-gray-100 dark:border-gray-800 ${tableSettings.striped && rowIndex % 2 === 1 ? "bg-gray-50 dark:bg-[#161e2e]" : "bg-white dark:bg-gray-900"}`}
                      >
                        {selectionVisible && (
                          <td className={`${cellPadding} ${tableSettings.bordered ? "border-e border-gray-100 dark:border-gray-800" : ""}`}>
                            <div className="size-5 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                          </td>
                        )}
                        {tableColumns.map((column) => (
                          <td
                            key={column.key}
                            className={`${cellPadding} align-top ${tableSettings.bordered ? "border-e border-gray-100 dark:border-gray-800" : ""}`}
                          >
                            {resource === "user" && column.key === "username" ? (
                              <div className="flex min-w-36 items-center gap-2">
                                <div className="size-8 shrink-0 rounded-full bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                                <div className="min-w-0 flex-1 space-y-1.5">
                                  <div className="h-3.5 w-24 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                                  <div className="h-3 w-16 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                                </div>
                              </div>
                            ) : column.kind === "status" || column.kind === "boolean" || column.kind === "category" ? (
                              <div className="h-5 w-16 rounded-full bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                            ) : column.kind === "date" || column.key.endsWith("_at") ? (
                              <div className="h-4 w-32 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                            ) : (
                              <div className="h-4 w-28 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                            )}
                          </td>
                        ))}
                        {canRead && (
                          <td
                            className={`sticky end-0 z-10 min-w-52 border-s border-gray-100 shadow-theme-sm dark:border-gray-800 ${tableSettings.striped && rowIndex % 2 === 1 ? "bg-gray-50 dark:bg-[#161e2e]" : "bg-white dark:bg-gray-900"} ${cellPadding}`}
                          >
                            <div className="flex items-center gap-3">
                              <div className="h-4 w-10 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                              <div className="h-4 w-10 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                              <div className="h-4 w-10 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                            </div>
                          </td>
                        )}
                      </tr>
                    ))
                  ) : records.map((record, rowIndex) => {
                    const stripedRow = tableSettings.striped && rowIndex % 2 === 1;
                    return (
                    <tr data-row-key={record.id}
                      className={`group border-b border-gray-100 text-gray-700 hover:bg-gray-50 dark:border-gray-800 dark:text-gray-300 dark:hover:bg-gray-800 ${stripedRow ? "bg-gray-50 dark:bg-[#161e2e]" : "bg-white dark:bg-gray-900"}`}
                      key={record.id}
                    >
                      {selectionVisible && <td
                        className={`${cellPadding} ${tableSettings.bordered ? "border-e border-gray-100 dark:border-gray-800" : ""}`}
                      >
                        <Checkbox
                          checked={checkedSelected.includes(record.id)}
                          disabled={!canSelectRecord(record as unknown as AdminRecord)}
                          onChange={(checked) => {
                            if (!canSelectRecord(record as unknown as AdminRecord)) return;
                            setSelected((values) =>
                              checked
                                ? [...values, record.id]
                                : values.filter((id) => id !== record.id),
                            );
                          }}
                        />
                      </td>}
                      {tableColumns.map((column) => (
                        <td
                          className={`max-w-96 align-top ${cellPadding} ${tableSettings.bordered ? "border-e border-gray-100 dark:border-gray-800" : ""}`}
                          key={column.key}
                        >
                          {resource === "user" && column.key === "username" ? (
                            <div className="flex min-w-36 items-center gap-2">
                              <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-50 text-sm font-medium text-brand-600 dark:bg-brand-500/15 dark:text-brand-300">
                                {(record as UserRecord).username.slice(0, 1).toUpperCase()}
                              </span>
                              <div className="min-w-0">
                                <strong className="block max-w-48 truncate font-medium" title={(record as UserRecord).username}>{(record as UserRecord).username}</strong>
                                <span className="block max-w-48 truncate text-xs text-gray-500 dark:text-gray-400" title={(record as UserRecord).code}>{(record as UserRecord).code}</span>
                              </div>
                            </div>
                          ) : renderValue(record, column.key, column.kind)}
                        </td>
                      ))}
                      {canRead && (
                        <td
                          className={`sticky end-0 z-10 min-w-52 border-s border-gray-100 align-top shadow-theme-sm group-hover:bg-gray-50 dark:border-gray-800 dark:group-hover:bg-gray-800 ${stripedRow ? "bg-gray-50 dark:bg-[#161e2e]" : "bg-white dark:bg-gray-900"} ${cellPadding}`}
                        >
                          <div className="flex w-max items-center gap-3 whitespace-nowrap">
                            {canControl("view-detail") && <button
                              type="button"
                              className="text-brand-500"
                              onClick={() => openDetail(record as unknown as AdminRecord)}
                            >
                              {text("system-insights.details")}
                            </button>}
                            {canControl("approve") &&
                              resource === "user" &&
                              manageableRecord(record as unknown as AdminRecord) &&
                              (record as UserRecord).status === 0 && (
                                <button
                                  className="text-brand-500"
                                  onClick={() => openReview(record as UserRecord)}
                                  type="button"
                                >
                                  {t("users.approve")}
                                </button>
                              )}
                            {canControl("edit") && manageableRecord(record as unknown as AdminRecord) && (
                              <button
                                className="text-brand-500"
                                onClick={() => openEditor(record)}
                              >
                                {t("common.edit")}
                              </button>
                            )}
                            {canControl("lock") &&
                              resource === "user" &&
                              manageableRecord(record as unknown as AdminRecord) &&
                              (record as UserRecord).status === 1 && (
                                <button
                                  className="text-warning-600"
                                  onClick={() =>
                                    canControl("lock") && setLockUser(record as UserRecord)
                                  }
                                >
                                  {t("users.lock")}
                                </button>
                              )}
                            {canControl("unlock") &&
                              resource === "user" &&
                              manageableRecord(record as unknown as AdminRecord) &&
                              (record as UserRecord).status === 2 && (
                                <button
                                  className="text-success-600"
                                  onClick={(event) => setUnlockTarget({ user: record as UserRecord, anchor: event.currentTarget })}
                                >
                                  {t("users.unlock")}
                                </button>
                              )}
                            {resource==="user" && canControl("reset-password") && manageableRecord(record as unknown as AdminRecord) && <button className="text-brand-500" onClick={()=>openReset(record as UserRecord,"password")}>{t("security.adminResetPassword")}</button>}
                            {resource==="user" && auth.options?.totp_enabled && canControl("reset-totp") && manageableRecord(record as unknown as AdminRecord) && <button className="text-warning-600" onClick={()=>openReset(record as UserRecord,"totp")}>{t("security.resetTotp")}</button>}
                            {canControl("unlock-password") &&
                              resource === "user" &&
                              manageableRecord(record as unknown as AdminRecord) &&
                              Number(
                                (record as UserRecord).metadata
                                  ?.password_change_failures || 0,
                              ) > 0 && (
                                <button
                                  className="text-success-600"
                                  onClick={() =>
                                    void unlockPassword(record as UserRecord)
                                  }
                                >
                                  {t("users.unlockPassword")}
                                </button>
                              )}
                            {canRemoveRecord(record as unknown as AdminRecord) && (
                              <button
                                className="text-error-600 hover:underline dark:text-error-400"
                                onClick={(event) => remove([record.id], "delete", event.currentTarget)}
                              >
                                {t("common.delete")}
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                    );
                  })}
                </tbody>
              </table>
              {!loading && records.length === 0 && (
                <p className="p-8 text-center text-gray-500">
                  {t("table.empty")}
                </p>
              )}
            </div>
          )}
          <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
            <span className="text-sm text-gray-500 dark:text-gray-400">{t("table.total", { count: total })}</span>
            <div className="flex items-center gap-1">
              <button
                aria-label={t("common.previous")}
                className="flex size-8 items-center justify-center rounded-md text-sm hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-gray-800"
                disabled={page <= 1}
                onClick={() => {
                  setPage((value) => value - 1);
                  scrollPaginationToTop(tableContainerRef.current);
                }}
                title={t("table.previousPage")}
                type="button"
              >
                <ChevronLeftIcon className="size-4 rtl:rotate-180" />
              </button>
              {Array.from({ length: pages }, (_, index) => index + 1)
                .filter(
                  (item) =>
                    pages <= 7 ||
                    item === 1 ||
                    item === pages ||
                    Math.abs(item - page) <= 1,
                )
                .map((item, index, items) => (
                  <span className="contents" key={item}>
                    {index > 0 && item - items[index - 1] > 1 && (
                      <span className="px-1 text-gray-400">…</span>
                    )}
                    <button
                      aria-current={item === page ? "page" : undefined}
                      className={`flex size-8 items-center justify-center rounded-md text-sm ${item === page ? "border border-brand-500 font-medium text-brand-600 dark:text-brand-300" : "hover:bg-gray-50 dark:hover:bg-white/5"}`}
                      onClick={() => {
                        setPage(item);
                        scrollPaginationToTop(tableContainerRef.current);
                      }}
                      type="button"
                    >
                      {item}
                    </button>
                  </span>
                ))}
              <button
                aria-label={t("common.next")}
                className="flex size-8 items-center justify-center rounded-md text-sm hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-gray-800"
                disabled={page >= pages}
                onClick={() => {
                  setPage((value) => value + 1);
                  scrollPaginationToTop(tableContainerRef.current);
                }}
                title={t("table.nextPage")}
                type="button"
              >
                <ChevronLeftIcon className="size-4 rotate-180 rtl:rotate-0" />
              </button>
            </div>
            <SimpleSelect
              ariaLabel={t("table.pageSize")}
              className="w-28"
              compact
              onChange={(nextValue) => {
                setPageSize(Number(nextValue));
                setPage(1);
                scrollPaginationToTop(tableContainerRef.current);
              }}
              options={[10, 20, 50, 100].map((size) => ({
                label: `${size} / ${t("table.page")}`,
                value: size,
              }))}
              value={pageSize}
            />
          </div>
        </div>
      </div>

      <RecordDetail
        entity={entity}
        canEditRecord={manageableRecord}
        actions={resource==="user" ? record=><>
          {canControl("reset-password") && manageableRecord(record) && <AButton onClick={()=>openReset(record as unknown as UserRecord,"password")}>{t("security.adminResetPassword")}</AButton>}
          {auth.options?.totp_enabled && canControl("reset-totp") && manageableRecord(record) && <AButton onClick={()=>openReset(record as unknown as UserRecord,"totp")}>{t("security.resetTotp")}</AButton>}
        </> : undefined}
        resource={resource}
        record={canControl("view-detail") ? detailRecord : undefined}
        canViewMembers={canControl("view-members")}
        onClose={() => setDetailRecord(undefined)}
        onEdit={
          canControl("edit")
            ? (record) => openEditor(record as unknown as SystemRecord)
            : undefined
        }
        renderValue={(key, _value, record) =>
          renderValue(
            record as unknown as SystemRecord,
            key,
            config.columns.find((column) => column.key === key)?.kind,
          )
        }
      />
      <Modal
        ariaLabel={t("managementValidation.reviewTitle")}
        className="mx-4 max-w-lg p-6 pe-18"
        closeLabel={t("common.close")}
        isOpen={!!reviewTarget}
        onClose={() => { if (!submitting) setReviewTarget(null); }}
        showCloseButton={!submitting}
      >
        <form className="grid gap-4 text-gray-800 dark:text-white/90" onSubmit={submitReview}>
          <h2 className="text-lg font-semibold">{t("managementValidation.reviewTitle")}</h2>
          <strong>{reviewTarget?.username}</strong>
          <div className="space-y-1.5">
            <span className="block text-sm font-medium">{t("managementValidation.decision")}</span>
            <SimpleSelect
              ariaLabel={t("managementValidation.decision")}
              value={decision}
              onChange={(nextValue) => {
                setDecision(String(nextValue) as typeof decision);
                setReviewError("");
              }}
              options={[
                { value: "approve", label: t("users.approve") },
                { value: "reject", label: t("users.reject") },
              ]}
            />
          </div>
          {decision === "reject" && (
            <label className="block space-y-1.5 text-sm font-medium">
              <span>{t("users.rejectionReason")}</span>
              <textarea
                className={textareaClass}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </label>
          )}
          {reviewError && <p role="alert">{reviewError}</p>}
          <div className="flex justify-end gap-3">
            <button className={buttonClass+" border border-gray-300 dark:border-gray-700"} disabled={submitting} onClick={() => setReviewTarget(null)} type="button">{t("common.cancel")}</button>
            <button className={buttonClass+" bg-brand-500 text-white"} disabled={submitting} type="submit">{t("security.confirmAction")}</button>
          </div>
        </form>
      </Modal>
      {resource === "user" && unlockTarget && (
        <RecordOperationConfirm
          anchor={unlockTarget.anchor}
          title={text("system.confirm.unlock", { name: unlockTarget.user.username })}
          busy={submitting}
          onClose={() => setUnlockTarget(undefined)}
          onConfirm={async () => {
            if (submitting) return;
            setSubmitting(true);
            try {
              await unlock(unlockTarget.user);
            } catch (error) {
              setError(error instanceof Error ? error.message : t("errors.network"));
              setUnlockTarget(undefined);
            } finally {
              setSubmitting(false);
            }
          }}
        />
      )}
      {deleteTarget?.resource === resource && (
        deleteTarget.anchor ? (
          <RecordOperationConfirm
            anchor={deleteTarget.anchor}
            title={deleteTarget.label}
            busy={deleting}
            onClose={() => setDeleteTarget(undefined)}
            onConfirm={() => void confirmDelete()}
          />
        ) : (
          <AdminConfirm
            open
            title={deleteTarget.label}
            busy={deleting}
            onClose={() => setDeleteTarget(undefined)}
            onConfirm={() => void confirmDelete()}
          />
        )
      )}
      <Modal
        ariaLabel={t(resetTarget?.kind === "totp" ? "security.resetTotp" : "security.adminResetPassword")}
        className="mx-4 max-w-lg p-6"
        closeLabel={t("common.close")}
        isOpen={!!resetTarget}
        onClose={() => { if (!submitting) closeReset(); }}
        showCloseButton={!submitting && resetTarget?.kind === "password"}
      >
        {resetTarget && <form className="grid gap-4 text-gray-800 dark:text-white/90" onSubmit={async e=>{
          e.preventDefault();
          if(submitting || !currentControl(resetTarget.kind==="password"?"reset-password":"reset-totp"))return;
          if (resetTarget.kind==="password" && resetValue!==resetConfirmation) {
            setResetError(t("validation.passwordMismatch"));return;
          }
          setSubmitting(true);setResetError("");
          try{
            const id = resetTarget.user.id;
            if(resetTarget.kind==="totp")await jsonRequest("/totp/reset/"+id,"POST",{});
            else await jsonRequest(`/user/${id}/reset-password`,"POST",undefined,{prepareBody:()=>userPasswordCredential(resetValue)});
            closeReset();
            if(id===auth.user?.id)await auth.logout();else await load();
          }catch(err){setResetError(err instanceof Error?err.message:t("errors.network"));}finally{setSubmitting(false);}
        }}>
          <h2 className="pe-12 text-lg font-semibold">
            {t(resetTarget.kind === "totp" ? "security.resetTotp" : "security.adminResetPassword")}
            {resetTarget.kind === "totp" && ` · ${resetTarget.user.username}`}
          </h2>
          {resetTarget.kind === "password" ? <>
          <div className="flex items-center gap-3 rounded-md border border-gray-200 p-3 dark:border-gray-700">
            <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-50 text-sm font-medium text-brand-600 dark:bg-brand-500/15 dark:text-brand-300">
              {resetTarget.user.username.slice(0, 1).toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <strong className="block wrap-anywhere">{resetTarget.user.username}</strong>
              <span className="text-xs text-gray-500 dark:text-gray-400">{resetTarget.user.code}</span>
            </div>
            {renderValue(resetTarget.user, "status", "status")}
          </div>
          <div className="grid items-center gap-2 text-sm sm:grid-cols-[7rem_minmax(0,1fr)]">
            <label htmlFor="admin-reset-password">{t("auth.newPassword")}</label>
            <AuthPasswordInput
              autoComplete="new-password"
              disabled={submitting}
              id="admin-reset-password"
              onChange={(event) => setResetValue(event.target.value)}
              required
              toggleVisibility={() => setResetVisible(!resetVisible)}
              value={resetValue}
              visible={resetVisible}
            />
          </div>
          <div className="grid items-center gap-2 text-sm sm:grid-cols-[7rem_minmax(0,1fr)]">
            <label htmlFor="admin-confirm-password">{t("security.confirmNewPassword")}</label>
            <AuthPasswordInput
              autoComplete="new-password"
              disabled={submitting}
              id="admin-confirm-password"
              onChange={(event) => {
                setResetConfirmation(event.target.value);
                setResetError("");
              }}
              required
              toggleVisibility={() => setResetConfirmationVisible(!resetConfirmationVisible)}
              value={resetConfirmation}
              visible={resetConfirmationVisible}
            />
          </div>
          <p className="flex items-start gap-2 rounded-md border border-brand-200 bg-brand-50 p-3 text-sm text-gray-700 dark:border-brand-500/25 dark:bg-brand-500/10 dark:text-gray-300">
            <InfoIcon aria-hidden="true" className="size-4 shrink-0 text-brand-500" />
            {text("system.user.resetConsequence")}
          </p>
          </> : <p className="text-sm">{t("security.resetTotpConsequence")}</p>}
          {resetError && <p role="alert" className="text-error-500">{resetError}</p>}
          <div className="flex justify-end gap-3">
            <button className={buttonClass+" border border-gray-300 dark:border-gray-700"} disabled={submitting} type="button" onClick={closeReset}>{t("common.cancel")}</button>
            <button className={buttonClass+" bg-brand-500 text-white"} disabled={submitting} type="submit">{t(resetTarget.kind==="password"?"security.confirmReset":"security.confirmAction")}</button>
          </div>
        </form>}
      </Modal>
      <AdminDrawer
        allowFullscreen
        open={editorOpen}
        title={t(editing ? "common.editEntity" : "common.createEntity", {
          entity,
        })}
        recordHeading={{ entity, id: editing?.id, compact: resource === "dictionary" }}
        onClose={()=>closeEditor()}
        footer={
          <>
            <button
              className={`${buttonClass} border border-gray-300 dark:border-gray-700`}
              data-testid="management-cancel-edit"
              disabled={submitting}
              onClick={()=>closeEditor(!!editing)}
              type="button"
            >
              {text(editing ? "system-editor.cancelEdit" : "system-editor.cancel")}
            </button>
            {editorDirty && <span className="text-sm text-gray-500 dark:text-gray-400">{text("system-editor.unsaved")}</span>}
            <button
              className={`${buttonClass} gap-1.5 bg-brand-500 text-white`}
              aria-busy={submitting}
              disabled={submitting}
              type="submit"
              data-testid="management-save"
              form="management-editor-form"
            >
              {editing
                ? <CheckLineIcon aria-hidden="true" className="size-4" />
                : <PlusLineIcon aria-hidden="true" className="size-4" />}
              {editing ? text("system-editor.save") : t("common.createEntity", { entity })}
            </button>
          </>
        }
      >
        <form
          data-testid="management-editor"
          id="management-editor-form"
          className="space-y-5"
          noValidate
          onSubmit={submitEditor}
        >
          {config.fields.filter(field => (resource !== "action" || !["name", "resource", "menu", "button"].includes(field.key)) && (!editing || !(resource==="user" && field.key==="password")) && (!isAssignmentField(resource, field.key) || canControl(editing ? "edit" : "create"))).map((field) => {
            const fieldId = `${resource}-${field.key}`;
            const searchable = [
              "action-group",
              "action-select",
              "role-select",
              "user-select",
            ].includes(field.type);
            return (
              <div key={field.key}>
                <label
                  className="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300"
                  htmlFor={fieldId}
                >
                  {t(field.label)}
                  {(field.required ||
                    (!editing && field.key === "password")) && (
                    <span aria-hidden="true" className="text-error-500"> *</span>
                  )}
                </label>
                {field.key === "user_ids" &&
                editing &&
                resource === "user-group" ? (
                  <GroupMemberEditor
                    record={editing as unknown as AdminRecord}
                    canAdd={canControl("add-members")}
                    canRemove={canControl("remove-members")}
                    canView={canControl("view-members")}
                    added={memberAdded}
                    removed={memberRemoved}
                    onChange={(added, removed) => {
                      setMemberAdded(added);
                      setMemberRemoved(removed);
                    }}
                  />
                ) : field.type === "action-select" && !auth.canMenu("/system/action") ? (
                  <p className="text-sm text-gray-500">{t("managementValidation.readRequired")}</p>
                ) : field.type === "action-select" ? (
                  <PermissionEditor key={`${resource}-${editing?.id ?? "new"}`} codes={(form.action_codes as string[]) ?? []} bindings={form.action_bindings as ActionResourceBinding[] | undefined} disabled={!(canControl(editing ? "edit" : "create"))} onValidity={setPermissionValid} onChange={value => setForm(current => ({ ...current, action_bindings: value }))} />
                ) : field.type === "user-select" ? (
                  <AssociationEditor
                    resource={
                      "user"
                    }
                    seed={
                      editing &&
                      ("users" in editing)
                        ? ((editing as { users: unknown }).users as AdminRecord[])
                        : []
                    }
                    value={(form[field.key] as Array<string | number>) ?? []}
                    onChange={(value) => updateForm(field, value)}
                  />
                ) : field.type === "textarea" || field.type === "json" ? (
                  <textarea
                    aria-invalid={Boolean(formErrors[field.key])}
                    className={`${inputClass} max-h-72 min-h-28 resize-y ${formErrors[field.key] ? "border-error-500 focus:border-error-500" : ""}`}
                    id={fieldId}
                    name={field.key}
                    onChange={(event) => updateForm(field, event.target.value)}
                    value={String(form[field.key] ?? "")}
                  />
                ) : field.type === "boolean" ? (
                  <Switch id={fieldId} ariaLabel={t(field.label)}
                    checked={Boolean(form[field.key])}
                    label={form[field.key] ? t("common.yes") : t("common.no")}
                    onChange={(checked) => updateForm(field, checked)}
                  />
                ) : field.type === "category" ? (
                  <SimpleSelect
                    ariaLabel={t(field.label)}
                    id={fieldId}
                    name={field.key}
                    onChange={(nextValue) =>
                      updateForm(field, Number(nextValue))
                    }
                    options={[
                      { label: t("category.permission"), value: 0 },
                      { label: t("category.jwt"), value: 1 },
                    ]}
                    value={Number(form[field.key] ?? 0)}
                  />
                ) : searchable ? (
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <SearchableSelect
                        id={fieldId}
                        initialOptions={editorOptions[field.key]}
                        multiple={false}
                        name={field.key}
                        onChange={(value) => updateForm(field, value)}
                        onSearch={(query) => searchEditorOptions(field, query)}
                        value={form[field.key]}
                      />
                    </div>
                    {field.type === "action-group" && auth.canButton("system.action.create-group") && (
                      <AButton ariaLabel={t("developer.addGroup")} onClick={() => setGroupCreateRequest(value => value + 1)}>
                        <PlusLineIcon aria-hidden="true" className="size-4" />
                        {t("common.create")}
                      </AButton>
                    )}
                  </div>
                ) : field.type === "password" ? (
                  <AuthPasswordInput
                    autoComplete="new-password"
                    className="rounded-lg!"
                    disabled={resource === "action" && !permissionValid}
                    error={Boolean(formErrors[field.key])}
                    id={fieldId}
                    name={field.key}
                    onChange={(event) => updateForm(field, event.target.value)}
                    toggleVisibility={() =>
                      setCreatePasswordVisible((visible) => !visible)
                    }
                    value={String(form[field.key] ?? "")}
                    visible={createPasswordVisible}
                  />
                ) : (
                  <input
                    aria-invalid={Boolean(formErrors[field.key])}
                    disabled={resource==="action"&&!permissionValid}
                    className={`${inputClass} ${formErrors[field.key] ? "border-error-500 focus:border-error-500" : ""}`}
                    id={fieldId}
                    name={field.key}
                    onChange={(event) => updateForm(field, event.target.value)}
                    type="text"
                    value={String(form[field.key] ?? "")}
                  />
                )}
                {formErrors[field.key] && (
                  <p className="mt-1.5 text-xs text-error-500" role="alert">
                    {formErrors[field.key]}
                  </p>
                )}
              </div>
            );
          })}
          {resource === "action" && (
            <>
              {!editing && existingDefinition && "word" in existingDefinition && existingDefinition.word === form.word && (
                <div role="alert">
                  {t("managementValidation.duplicateAction")}{" "}
                  {canControl("edit") && (
                    <AButton onClick={() => void openEditor(existingDefinition)}>
                      {t("managementValidation.editExisting")}
                    </AButton>
                  )}
                </div>
              )}
              <section className="space-y-3">
                <h3 className="text-sm font-semibold">{t("catalogUI.localizedNames")}</h3>
                <div className="grid gap-3 md:grid-cols-2">
                  {actionLocales.map(locale => (
                    <Field
                      key={locale.tag}
                      title={locale.name}
                      value={(form.names as Record<string, string> | undefined)?.[locale.tag] ?? ""}
                      onChange={value => setForm(current => ({
                        ...current,
                        names: { ...current.names as Record<string, string> | undefined, [locale.tag]: value },
                      }))}
                    />
                  ))}
                </div>
              </section>
              <PermissionEditor
                key={`action-${editing?.id ?? "new"}`}
                definition
                config={form.config as never}
                bindings={form.action_bindings as ActionResourceBinding[] | undefined}
                onValidity={setPermissionValid}
                onChange={value => setForm(current => {
                  const first = value[0];
                  if (editing || current.word || !first) return { ...current, action_bindings: value };
                  const [scope, ...resourcePath] = first.resource_key.split(":");
                  return { ...current, action_bindings: value, word: [scope, first.operation, ...resourcePath].join(":") };
                })}
              />
            </>
          )}
          {error && (
            <p role="alert" className="rounded-lg bg-error-50 p-3 text-sm text-error-600">
              {error}
            </p>
          )}
        </form>
      </AdminDrawer>
      <Modal
        isOpen={discardOpen}
        onClose={() => setDiscardOpen(false)}
        className="max-w-lg p-6"
      >
        <h2 className="mb-4 pe-12 text-lg font-semibold">
          {text("system-editor.discardTitle")}
        </h2>
        <div className="flex justify-end gap-2">
          <AButton onClick={() => setDiscardOpen(false)}>
            {text("system-editor.continue")}
          </AButton>
          <AButton
            onClick={() => {
              setDiscardOpen(false);
              finishEditing(discardToDetail);
            }}
          >
            {text("system-editor.discard")}
          </AButton>
        </div>
      </Modal>

      <Modal
        className="max-w-lg p-6 sm:p-8"
        isOpen={Boolean(lockUser)}
        onClose={() => setLockUser(null)}
      >
        <h3 className="mb-5 pe-12 text-xl font-semibold text-gray-800 dark:text-white/90">
          {t("users.lockTitle", { name: lockUser?.username })}
        </h3>
        <form className="space-y-5" noValidate onSubmit={submitLock}>
          <div>
            <label
              className="mb-2 block text-sm font-medium"
              htmlFor="lock-mode"
            >
              {t("users.lockType")}
            </label>
            <SimpleSelect
              id="lock-mode"
              onChange={(nextValue) =>
                setLockMode(nextValue as "until" | "permanent")
              }
              options={[
                { label: t("users.until"), value: "until" },
                { label: t("users.permanent"), value: "permanent" },
              ]}
              value={lockMode}
            />
          </div>
          {lockMode === "until" && (
            <div>
              <label htmlFor="lock-expiration" className="mb-2 block text-sm font-medium">
                {t("users.lockedUntil")}
              </label>
              <DateTimeInput
                id="lock-expiration"
                error={Boolean(lockError)}
                value={lockUntil}
                onChange={(next) => {
                  setLockUntil(next);
                  setLockError("");
                }}
              />
              {lockError && (
                <p className="mt-1.5 text-xs text-error-500" role="alert">
                  {lockError}
                </p>
              )}
            </div>
          )}
          <div className="flex justify-end gap-3">
            <button
              className={`${buttonClass} border border-gray-300 dark:border-gray-700`}
              onClick={() => setLockUser(null)}
              type="button"
            >
              {t("common.cancel")}
            </button>
            <button
              className={`${buttonClass} bg-warning-500 text-white`}
              type="submit"
            >
              {t("users.lock")}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
