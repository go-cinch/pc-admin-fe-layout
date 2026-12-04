"use client";
import { useEffect, useRef, useState } from "react";
import { msgApi } from "@/api/msg";
import { useAdminText } from "@/pages/System/admin-ui";
export default function MessageSearch({
  value,
  onSearch,
}: {
  value: string;
  onSearch: (value: string) => void;
}) {
  const text = useAdminText(),
    [draft, setDraft] = useState(value),
    [suggestions, setSuggestions] = useState<string[]>([]),
    [history, setHistory] = useState<string[]>([]),
    [open, setOpen] = useState(false),
    timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => setDraft(value), [value]);
  useEffect(() => {
    let active = true;
    setSuggestions([]);
    if (!draft.trim()) return;
    const timeout = setTimeout(
      () =>
        msgApi
          .list(true, { q: draft.trim(), f: "title", p: 1, s: 8 })
          .then((data) => {
            if (active)
              setSuggestions([...new Set(data.items.map((row) => row.title))]);
          })
          .catch(() => {}),
      200,
    );
    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [draft]);
  useEffect(() => () => clearTimeout(timer.current), []);
  function search(value = draft) {
    clearTimeout(timer.current);
    const next = value.trim();
    setDraft(next);
    setOpen(false);
    if (next)
      setHistory((old) =>
        [next, ...old.filter((value) => value !== next)].slice(0, 8),
      );
    onSearch(next);
  }
  return (
    <div className="relative flex w-full items-center gap-2 sm:w-auto" data-testid="message-search">
      <label aria-hidden="true" className="shrink-0 text-sm after:content-[':']">{text("msg.keyword")}</label>
      <input
        role="combobox" aria-autocomplete="list" aria-expanded={open && (history.length > 0 || suggestions.length > 0)} aria-controls="sent-message-options"
        aria-label={text("msg.searchMessages")}
        placeholder={text("msg.searchMessages")}
        className="h-8 min-w-0 flex-1 rounded-md border border-gray-300 bg-transparent px-2.5 text-sm sm:w-70 dark:border-gray-700"
        value={draft}
        onChange={(event) => {
          setDraft(event.target.value);
          if (!event.target.value.trim()) search("");
        }}
        onClick={()=>setOpen(true)}
        onFocus={() => {
          clearTimeout(timer.current);
          setOpen(true);
        }}
        onBlur={() => {
          setOpen(false);
          timer.current = setTimeout(() => search(), 300);
        }}
        onKeyDown={(event) => {
          if(event.key === "Escape"){event.stopPropagation();setOpen(false);}
          if (event.key === "Enter") {
            event.preventDefault();
            search();
          }
        }}
      />
      {open && (
        <div role="listbox" id="sent-message-options" className="absolute end-0 top-full z-20 mt-1 max-h-64 w-full overflow-auto rounded-lg border bg-white p-2 shadow-lg sm:w-70 dark:bg-gray-900">
          {[...new Set([...history, ...suggestions])]
            .filter((value) =>
              value.toLocaleLowerCase().includes(draft.toLocaleLowerCase()),
            )
            .map((value) => (
              <button
                role="option" aria-selected={false} type="button"
                key={value}
                className="block w-full p-2 text-start text-sm break-words hover:bg-gray-100 dark:bg-gray-800"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => search(value)}
              >
                {value}
                {history.includes(value) && (
                  <span className="ms-2 text-xs opacity-60">
                    {text("msg.searchHistory")}
                  </span>
                )}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}
