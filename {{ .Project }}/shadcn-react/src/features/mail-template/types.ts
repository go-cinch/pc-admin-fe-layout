export type MailLocale = 'en-US' | 'zh-CN';
export type MailCategory = 'confirmation' | 'notification' | 'security' | 'verification';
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
  category: MailCategory;
  created_at: number;
  updated_at: number;
  revision: number;
  published_version: number;
  has_draft: boolean;
  content: MailContent;
}
export type MailTemplateSummary = Omit<MailTemplate, 'content'>;
export interface MailVersion {
  id: number;
  created_at: number;
  version: number;
  name: string;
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
