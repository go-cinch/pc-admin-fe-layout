import { apiRequest, jsonRequest } from "./client";
export type MailLocale = string;
export type MailNames = Record<string, string>;
export type MailCategory =
  | "confirmation"
  | "notification"
  | "recovery"
  | "security"
  | "verification";
export interface MailTranslation {
  subject: string;
  html: string;
  text: string;
  preview_values: Record<string, string>;
}
export type MailContent = Record<MailLocale, MailTranslation>;
export interface MailTemplate {
  id: number;
  template_id: string;
  name: string;
  names: MailNames;
  category: MailCategory;
  created_at: number;
  updated_at: number;
  revision: number;
  published_version: number;
  has_draft: boolean;
  content: MailContent;
}
export type MailTemplateSummary = Omit<MailTemplate, "content">;
export interface MailVersion {
  id: number;
  created_at: number;
  version: number;
  name: string;
  names: MailNames;
  category: MailCategory;
  published_by: number;
  content: MailContent;
}
export interface MailTemplatePage {
  items: MailTemplateSummary[];
  t: number;
  p: number;
  s: number;
}

export const listTemplates = (query: URLSearchParams, signal: AbortSignal) =>
  apiRequest<MailTemplatePage>(`/mail-template?${query}`, { signal });
export const getTemplate = (id: number, signal?: AbortSignal) =>
  apiRequest<MailTemplate>(`/mail-template/${id}`, { signal });
type CreateDraft = {
  template_id: string;
  names: MailNames;
  category: MailCategory;
  content: MailContent;
};
type SaveDraft = {
  template_id?: string;
  names: MailNames;
  category: MailCategory;
  content: MailContent;
};
const once = (key: string) => ({
  headers: { "x-idempotent": key },
  retry: false,
});
export const createTemplate = (draft: CreateDraft, key: string) =>
  jsonRequest<MailTemplate>("/mail-template", "POST", draft, once(key));
export const saveTemplate = (id: number, revision: number, draft: SaveDraft) =>
  jsonRequest<MailTemplate>(`/mail-template/${id}`, "PATCH", {
    ...draft,
    revision,
  });
export const publishTemplate = (id: number, revision: number, key: string) =>
  jsonRequest<MailTemplate>(
    `/mail-template/${id}/publish`,
    "POST",
    { revision },
    once(key),
  );
export const getVersions = (id: number) =>
  apiRequest<Omit<MailVersion, "content">[]>(`/mail-template/${id}/version`);
export const getVersion = (id: number, version: number) =>
  apiRequest<MailVersion>(`/mail-template/${id}/version/${version}`);
export const removeTemplate = (id: number) =>
  jsonRequest(`/mail-template/${id}`, "DELETE");
export const sendTest = (
  id: number,
  locale: MailLocale,
  item: MailTranslation,
  key: string,
) => {
  const { subject, html, text, preview_values: values } = item;
  return jsonRequest(
    `/mail-template/${id}/test-send`,
    "POST",
    { locale, content: { subject, html, text }, values },
    once(key),
  );
};
export const discardTemplate = (id: number, revision: number) =>
  jsonRequest<MailTemplate>(`/mail-template/${id}`, "PATCH", {
    revision,
    discard_draft: true,
  });
export const getMailRecipient = () =>
  apiRequest<{ id: number; email?: string; email_verified_at?: number }>(
    "/info?f=id,email,email_verified_at",
  );
