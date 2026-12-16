import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { ArrowDownIcon, ArrowUpIcon, CopyIcon } from "@/icons";
import { compareJson, type JsonComparisonBlock } from "./catalog-json-comparison";
type JsonComparison = ReturnType<typeof compareJson>;
import type { Catalog, Change } from "./catalog-model";
import { catalogPathLabel } from "./catalog-path-label";

interface Props {
  local: Catalog;
  online: Catalog;
  changes: Change[];
  filterActive: boolean;
}

const tokenClasses: Record<string, string> = {
  key: "text-purple-700 dark:text-purple-300",
  string: "text-emerald-700 dark:text-emerald-300",
  number: "text-cyan-700 dark:text-sky-300",
  literal: "text-orange-700 dark:text-amber-300",
  plain: "",
};

const matchesBlock = (block: JsonComparisonBlock, change: Change) =>
  block.paths.some((path) =>
    change.path.every((part, index) => path[index] === part),
  );

export default function CatalogJsonCompare({
  local,
  online,
  changes,
  filterActive,
}: Props) {
  const { t } = useTranslation();
  const d = (key: string) => t(`developer.${key}`);
  const viewportRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<number | null>(null);
  const [copiedSide, setCopiedSide] = useState<"" | "local" | "online" | "failed">("");
  const [comparison, setComparison] = useState<JsonComparison | null>(null);
  const [computing, setComputing] = useState(true);

  useEffect(() => {
    let active = true;
    setComputing(true);
    const timer = window.setTimeout(() => {
      const next = compareJson(local, online);
      if (active) {
        setComparison(next);
        setComputing(false);
      }
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [local, online]);

  const blocks = comparison?.blocks ?? [];
  const navigation = useMemo(
    () =>
      filterActive
        ? blocks.filter((block) =>
            changes.some((change) => matchesBlock(block, change)),
          )
        : blocks,
    [blocks, changes, filterActive],
  );

  const position = navigation.findIndex((block) => block.id === active);
  const activePath = useMemo(() => {
    const block = navigation[position];
    if (!block) return [];
    const change = changes.find((c) => matchesBlock(block, c));
    return change?.path ?? block.paths[0] ?? [];
  }, [navigation, position, changes]);

  useEffect(() => {
    if (!navigation.some((block) => block.id === active)) {
      setActive(navigation[0]?.id ?? null);
    }
  }, [navigation, active]);

  useEffect(() => {
    if (active === null || !viewportRef.current) return;
    const target = viewportRef.current.querySelector<HTMLElement>(
      `[data-block-start="${active}"]`,
    );
    if (target) {
      viewportRef.current.scrollTo({
        top: Math.max(0, target.offsetTop - viewportRef.current.clientHeight / 4),
        behavior: "auto",
      });
    }
  }, [active]);

  function navigate(direction: -1 | 1) {
    const target = navigation[position + direction];
    if (target) setActive(target.id);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "F7") return;
    event.preventDefault();
    navigate(event.shiftKey ? -1 : 1);
  }

  async function handleCopy(side: "local" | "online", value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedSide(side);
      setTimeout(() => setCopiedSide(""), 1800);
    } catch {
      setCopiedSide("failed");
      setTimeout(() => setCopiedSide(""), 1800);
    }
  }

  return (
    <section
      className="flex h-[clamp(420px,68dvh,760px)] min-w-0 flex-col overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900"
      data-testid="catalog-json-comparison"
      aria-label={d("jsonDiff")}
    >
      <div className="flex min-h-11 shrink-0 flex-wrap items-center gap-2 border-b border-gray-200 px-3 py-1.5 dark:border-gray-800">
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            title={d("previousChange")}
            aria-label={d("previousChange")}
            disabled={position <= 0}
            onClick={() => navigate(-1)}
            className="inline-flex size-7 items-center justify-center rounded-md text-gray-600 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-35 dark:text-gray-300 dark:hover:bg-white/10"
          >
            <ArrowUpIcon aria-hidden="true" className="size-4" />
          </button>
          <button
            type="button"
            title={d("nextChange")}
            aria-label={d("nextChange")}
            disabled={position < 0 || position >= navigation.length - 1}
            onClick={() => navigate(1)}
            className="inline-flex size-7 items-center justify-center rounded-md text-gray-600 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-35 dark:text-gray-300 dark:hover:bg-white/10"
          >
            <ArrowDownIcon aria-hidden="true" className="size-4" />
          </button>
          <span
            className="mx-2 text-xs tabular-nums whitespace-nowrap text-gray-500 dark:text-gray-400"
            role="status"
            aria-live="polite"
          >
            {d("changePosition")} {position + 1} / {navigation.length}
          </span>
        </div>
        {position >= 0 ? (
          <code
            className="min-w-0 truncate text-xs text-gray-500 dark:text-gray-400"
            title={activePath.join(" / ") || "$"}
          >
            {catalogPathLabel(activePath)}
          </code>
        ) : (
          <span className="text-xs text-gray-500 dark:text-gray-400">
            {d(blocks.length ? "noMatchingDifferences" : "noDifferences")}
          </span>
        )}
        {copiedSide && (
          <span className="ms-auto text-xs text-brand-600 dark:text-brand-300">
            {d(copiedSide === "failed" ? "copyJsonFailed" : "jsonCopied")}
          </span>
        )}
      </div>

      <div
        ref={viewportRef}
        className="relative min-h-0 flex-1 overflow-auto focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand-500"
        tabIndex={0}
        aria-label={d("jsonDiff")}
        onKeyDown={handleKeyDown}
      >
        <div className="sticky top-0 z-10 grid min-h-12 grid-cols-[minmax(0,1fr)_104px_minmax(0,1fr)] border-b border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
          <header className="flex min-w-0 flex-wrap items-center justify-between gap-2 px-3 py-2">
            <strong className="text-sm font-semibold">{d("localDraft")}</strong>
            <div className="inline-flex items-center gap-2">
              <span className="text-xs text-gray-500 dark:text-gray-400">
                {d("fullJson")}
              </span>
              <button
                type="button"
                title={d("copyJson")}
                aria-label={d("copyLocalJson")}
                onClick={() =>
                  comparison && void handleCopy("local", comparison.localText)
                }
                className="inline-flex size-7 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-white/10 dark:hover:text-gray-200"
              >
                <CopyIcon aria-hidden="true" className="size-4" />
              </button>
            </div>
          </header>
          <div
            className="grid grid-cols-2 items-center border-x border-gray-200 bg-gray-50 text-center text-[11px] text-gray-500 select-none dark:border-gray-800 dark:bg-white/[0.04] dark:text-gray-400"
            aria-label={d("lineNumbers")}
          >
            <span>{d("localLine")}</span>
            <span>{d("onlineLine")}</span>
          </div>
          <header className="flex min-w-0 flex-wrap items-center justify-between gap-2 px-3 py-2">
            <strong className="text-sm font-semibold">{d("onlineLatest")}</strong>
            <div className="inline-flex items-center gap-2">
              <span className="text-xs text-gray-500 dark:text-gray-400">
                {d("fullJson")}
              </span>
              <button
                type="button"
                title={d("copyJson")}
                aria-label={d("copyOnlineJson")}
                onClick={() =>
                  comparison && void handleCopy("online", comparison.onlineText)
                }
                className="inline-flex size-7 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-white/10 dark:hover:text-gray-200"
              >
                <CopyIcon aria-hidden="true" className="size-4" />
              </button>
            </div>
          </header>
        </div>

        {computing || !comparison ? (
          <div
            aria-busy="true"
            className="space-y-2 p-3"
            data-testid="catalog-json-skeleton"
          >
            {Array.from({ length: 12 }, (_, idx) => (
              <div
                key={idx}
                className="grid grid-cols-[minmax(0,1fr)_104px_minmax(0,1fr)] gap-2"
              >
                <div className="h-4 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                <div className="h-4 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
                <div className="h-4 rounded bg-gray-100 motion-safe:animate-pulse dark:bg-gray-800" />
              </div>
            ))}
          </div>
        ) : (
          comparison.rows.map((row, index) => {
            const isCurrent = row.block !== null && row.block === active;
            const isStart =
              row.block !== null && comparison.blocks[row.block]?.start === index;
            const isEnd =
              row.block !== null && comparison.blocks[row.block]?.end === index;
            return (
              <div
                key={index}
                data-block-start={isStart ? row.block : undefined}
                data-diff-block={row.block ?? undefined}
                className={`grid min-h-[22px] grid-cols-[minmax(0,1fr)_104px_minmax(0,1fr)] font-mono text-[13px] leading-[22px] ${
                  isStart ? "border-t border-brand-500/25" : ""
                } ${isEnd ? "border-b border-brand-500/25" : ""}`}
              >
                <pre
                  data-local-line={row.local?.number}
                  className={`m-0 min-h-[22px] min-w-0 px-3 whitespace-pre-wrap break-words ${
                    row.block !== null && row.local
                      ? "bg-emerald-50 dark:bg-emerald-950/50"
                      : !row.local
                        ? "bg-gray-100/60 dark:bg-white/[0.03]"
                        : ""
                  } ${isCurrent ? "shadow-[inset_2px_0_0_var(--color-brand-500)]" : ""}`}
                >
                  {row.local?.tokens.map((token, ti) => (
                    <span key={ti} className={tokenClasses[token.kind] ?? ""}>
                      {token.text}
                    </span>
                  ))}
                </pre>
                <div
                  aria-hidden="true"
                  className={`grid grid-cols-2 border-x border-gray-200 text-end text-xs tabular-nums select-none dark:border-gray-800 ${
                    isCurrent
                      ? "bg-brand-500/10 text-brand-600 dark:text-brand-300"
                      : "bg-gray-50/70 text-gray-400 dark:bg-white/[0.03] dark:text-gray-500"
                  }`}
                >
                  <span className="pe-2">{row.local?.number}</span>
                  <span className="border-s border-gray-200/70 pe-2 dark:border-gray-800">
                    {row.online?.number}
                  </span>
                </div>
                <pre
                  data-online-line={row.online?.number}
                  className={`m-0 min-h-[22px] min-w-0 px-3 whitespace-pre-wrap break-words ${
                    row.block !== null && row.online
                      ? "bg-error-50 dark:bg-error-950/40"
                      : !row.online
                        ? "bg-gray-100/60 dark:bg-white/[0.03]"
                        : ""
                  } ${isCurrent ? "shadow-[inset_-2px_0_0_var(--color-brand-500)]" : ""}`}
                >
                  {row.online?.tokens.map((token, ti) => (
                    <span key={ti} className={tokenClasses[token.kind] ?? ""}>
                      {token.text}
                    </span>
                  ))}
                </pre>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
