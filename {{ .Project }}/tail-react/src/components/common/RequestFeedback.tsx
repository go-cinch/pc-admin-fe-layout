import { useEffect, useState } from "react";
export default function RequestFeedback() {
  const [toast, setToast] = useState<{ kind: "error" | "success"; message: string } | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function show(kind: "error" | "success") {
      return (event: Event) => {
        setToast({ kind, message: (event as CustomEvent<string>).detail });
        clearTimeout(timer);
        timer = setTimeout(() => setToast(null), 5000);
      };
    }
    const onError = show("error");
    const onSuccess = show("success");
    window.addEventListener("cinch-request-error", onError);
    window.addEventListener("cinch-request-success", onSuccess);
    return () => {
      window.removeEventListener("cinch-request-error", onError);
      window.removeEventListener("cinch-request-success", onSuccess);
      clearTimeout(timer);
    };
  }, []);
  return toast ? (
    <div
      role={toast.kind === "error" ? "alert" : "status"}
      className={
        toast.kind === "error"
          ? "fixed start-1/2 top-5 z-999999 -translate-x-1/2 rounded-lg border border-error-300 bg-white px-5 py-3 text-sm text-error-600 shadow-theme-lg dark:border-error-700 dark:bg-gray-900 dark:text-error-400"
          : "fixed start-1/2 top-5 z-999999 -translate-x-1/2 rounded-lg border border-success-300 bg-white px-5 py-3 text-sm text-success-600 shadow-theme-lg dark:border-success-700 dark:bg-gray-900 dark:text-success-400"
      }
    >
      {toast.message}
    </div>
  ) : null;
}
