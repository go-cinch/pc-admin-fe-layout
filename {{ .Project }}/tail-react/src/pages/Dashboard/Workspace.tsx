import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import PageMeta from "@/components/common/PageMeta";
import Checkbox from "@/components/form/input/Checkbox";
import { useAuth } from "@/context/AuthContext";
import TrafficCharts from "./TrafficCharts";

const projects = [
  { name: "GitHub", key: "github", group: "openSource", link: "https://github.com", color: "text-gray-800 dark:text-gray-200" },
  { name: "Vue", key: "vue", group: "algorithm", link: "https://vuejs.org", color: "text-success-500" },
  { name: "HTML5", key: "html", group: "web", link: "https://developer.mozilla.org/docs/Web/HTML", color: "text-orange-500" },
  { name: "Angular", key: "angular", group: "ui", link: "https://angular.dev", color: "text-error-500" },
  { name: "React", key: "react", group: "technology", link: "https://react.dev", color: "text-blue-light-500" },
  { name: "JS", key: "javascript", group: "architecture", link: "https://developer.mozilla.org/docs/Web/JavaScript", color: "text-warning-500" },
] as const;
const shortcuts = [
  { key: "home", path: "/", color: "text-success-500" },
  { key: "dashboard", path: "/dashboard/overview", color: "text-error-500" },
  { key: "components", path: "/system/developer", color: "text-orange-500" },
  { key: "systemManagement", path: "/system/user", color: "text-success-500" },
  { key: "accessManagement", path: "/system/role", color: "text-success-500" },
  { key: "charts", path: "/audit/login", color: "text-blue-light-500" },
] as const;
const todos = ["codeReview", "performance", "security", "dependencies", "uiIssue"] as const;
const activities = [
  { person: "william", message: "createdProject", date: "justNow", avatar: 1 },
  { person: "evan", message: "followedWilliam", date: "oneHourAgo", avatar: 2 },
  { person: "chris", message: "postedUpdate", date: "oneDayAgo", avatar: 3 },
  { person: "app", message: "publishedVite", date: "twoDaysAgo", avatar: 4 },
  { person: "peter", message: "repliedOptimization", date: "threeDaysAgo", avatar: 1 },
  { person: "jack", message: "closedRunIssue", date: "oneWeekAgo", avatar: 2 },
  { person: "william", message: "postedUpdate", date: "oneWeekAgo", avatar: 3 },
  { person: "william", message: "pushedGithub", date: "2021-04-01 20:00", avatar: 4 },
  { person: "app", message: "publishedAdminVben", date: "2021-03-01 20:00", avatar: 4 },
] as const;
const stats = { todos: "2/10", projects: "8", teams: "300" } as const;
const surface = "min-w-0 overflow-hidden rounded-md border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900";

function WorkspacePanel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={surface}>
      <h2 className="flex min-h-20 items-center px-6 text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function WorkspaceGlyph({ name, className }: { name: string; className: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-block shrink-0 bg-current ${className}`}
      style={{ mask: `url(/images/dashboard/${name}.svg) center/contain no-repeat` }}
    />
  );
}

export default function Workspace() {
  const { t } = useTranslation();
  const { user, canMenu } = useAuth();
  const [completed, setCompleted] = useState<Record<string, boolean>>({ performance: true });
  const text = (key: string) => t(`dashboard.workspacePage.${key}`);
  const greeting = t("dashboard.workspacePage.header.greeting", { name: user?.username ?? "" });
  return (
    <>
      <PageMeta title={`${t("dashboard.workspace")} | ${t("app.shortName")}`} description={greeting} />
      <div className="grid gap-5 p-1">
        <section className={`${surface} flex flex-wrap items-center gap-6 px-4 py-6`}>
          <img src="/images/dashboard/avatar-1.svg" alt="" className="size-20 rounded-full object-cover" />
          <div>
            <h1 className="text-xl font-semibold">{greeting}</h1>
            <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">{text("header.weather")}</p>
          </div>
          <dl className="ms-auto flex flex-wrap justify-end gap-8 pe-4 md:gap-16 md:pe-10">
            {Object.entries(stats).map(([key, value]) => (
              <div className="text-end" key={key}>
                <dt className="text-sm text-gray-600 dark:text-gray-400">{text(`stats.${key}`)}</dt>
                <dd className="text-2xl tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        </section>
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="grid min-w-0 gap-5">
            <WorkspacePanel title={text("sections.projects")}>
              <div className="grid border-t border-gray-200 md:grid-cols-2 lg:grid-cols-3 dark:border-gray-800">
                {projects.map(({ name, key, group, link, color }) => (
                  <a
                    key={key}
                    href={link}
                    target="_blank"
                    rel="noreferrer"
                    className="group grid gap-3.5 border-e border-b border-gray-200 p-4 text-start hover:shadow-theme-lg focus-visible:outline-brand-500 dark:border-gray-800"
                  >
                    <span className="flex items-center gap-4 text-lg font-medium">
                      <WorkspaceGlyph name={key} className={`size-8 group-hover:scale-110 ${color}`} />
                      {name}
                    </span>
                    <span className="min-h-8 text-sm text-gray-600 dark:text-gray-400">{text(`projects.${key}Quote`)}</span>
                    <span className="flex flex-wrap justify-between gap-2 text-sm text-gray-600 dark:text-gray-400">
                      <span>{group === "ui" ? "UI" : text(`groups.${group}`)}</span>
                      <time dateTime="2021-04-01">2021-04-01</time>
                    </span>
                  </a>
                ))}
              </div>
              <div aria-hidden="true" className="h-6" />
            </WorkspacePanel>
            <WorkspacePanel title={text("sections.latestActivity")}>
              <ul className="divide-y divide-gray-200 px-5 pb-5 dark:divide-gray-800">
                {activities.map(({ person, message, date, avatar }, i) => (
                  <li className="flex items-start gap-4 py-6" key={i}>
                    <img src={`/images/dashboard/avatar-${avatar}.svg`} alt="" className="size-10 shrink-0 rounded-full object-cover" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold">{person === "app" ? t("app.shortName") : text(`people.${person}`)}</p>
                      <p className="mt-1 text-xs text-gray-600 dark:text-gray-400">{text(`trends.items.${message}`)}</p>
                    </div>
                    <span className="mt-5 hidden shrink-0 text-xs text-gray-500 sm:block dark:text-gray-400">
                      {date.startsWith("2021") ? date : text(`trends.dates.${date}`)}
                    </span>
                  </li>
                ))}
              </ul>
            </WorkspacePanel>
          </div>
          <div className="grid min-w-0 gap-5">
            <WorkspacePanel title={text("sections.quickNavigation")}>
              <div className="grid grid-cols-3 border-t border-gray-200 dark:border-gray-800">
                {shortcuts.map(({ key, path, color }) => {
                  const contents = (
                    <>
                      <WorkspaceGlyph name={key} className={`size-7 transition-transform group-hover:scale-125 ${color}`} />
                      <span className="min-w-0 wrap-anywhere">{text(`navigation.${key}`)}</span>
                    </>
                  );
                  const cell = "group flex flex-col items-center justify-center gap-2 border-e border-b border-gray-200 px-2 py-8 text-center text-sm nth-[3n]:border-e-0 nth-[n+4]:border-b-0 dark:border-gray-800";
                  return path === "/" || canMenu(path) ? (
                    <Link className={`${cell} hover:shadow-theme-lg focus-visible:outline-brand-500`} key={key} to={path}>{contents}</Link>
                  ) : (
                    <span key={key} aria-disabled="true" className={`${cell} opacity-50`}>{contents}</span>
                  );
                })}
              </div>
              <div aria-hidden="true" className="h-6" />
            </WorkspacePanel>
            <WorkspacePanel title={text("sections.todos")}>
              <ul className="divide-y divide-gray-200 px-5 pb-5 dark:divide-gray-800">
                {todos.map((todo) => {
                  const title = text(`todos.${todo}.title`);
                  return (
                    <li className={`flex items-center gap-4 py-6 ${completed[todo] ? "line-through text-gray-500 dark:text-gray-400" : ""}`} key={todo}>
                      <Checkbox className="size-4 rounded-sm" id={`workspace-${todo}`} checked={!!completed[todo]} onChange={(checked) => setCompleted((current) => ({ ...current, [todo]: checked }))} />
                      <label htmlFor={`workspace-${todo}`} className="min-w-0 flex-1 cursor-pointer">
                        <span className="block text-sm font-semibold">{title}</span>
                        <span className={`mt-1 block truncate text-xs ${completed[todo] ? "text-gray-500 dark:text-gray-400" : "text-gray-600 dark:text-gray-400"}`}>{text(`todos.${todo}.content`)}</span>
                      </label>
                      <time className="mt-5 hidden shrink-0 text-xs text-gray-500 sm:block dark:text-gray-400" dateTime="2024-07-30T11:00:00">2024-07-30 11:00:00</time>
                    </li>
                  );
                })}
              </ul>
            </WorkspacePanel>
            <WorkspacePanel title={t("dashboard.overviewPage.cards.visitSource")}>
              <div className="px-5 pb-4"><TrafficCharts kind="visitSource" /></div>
            </WorkspacePanel>
          </div>
        </div>
      </div>
    </>
  );
}
