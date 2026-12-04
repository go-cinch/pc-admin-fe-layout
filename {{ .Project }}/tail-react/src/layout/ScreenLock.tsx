import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { useAuth } from "@/context/AuthContext";
import {
  createLock,
  lockKey,
  unlocks,
  type ScreenLockProof,
} from "@/utils/screenLock";
import { CloseLineIcon, LockKeyholeIcon } from "@/icons";
import AuthPasswordInput from "@/components/auth/AuthPasswordInput";
import Avatar from "@/components/ui/avatar/Avatar";
import Button from "@/components/ui/button/Button";
import { Modal } from "@/components/ui/modal";
import { useAdminNow } from "@/utils/admin/clock";

function LockClock({ entry }: { entry: boolean }) {
  const { i18n } = useTranslation();
  const now = new Date(useAdminNow());
  const hour = String(now.getHours()).padStart(2, "0");
  const minute = String(now.getMinutes()).padStart(2, "0");
  const day = new Intl.DateTimeFormat(i18n.language, { weekday: "long" }).format(now);
  const date = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
  const meridiem = new Intl.DateTimeFormat(i18n.language, { hour: "numeric", hour12: true })
    .formatToParts(now)
    .find((part) => part.type === "dayPeriod")?.value;
  return (
    <>
      {!entry && (
        <div className="flex justify-center gap-4 px-4 sm:gap-6 md:gap-8" aria-hidden="true">
          <div className="relative grid size-35 place-items-center rounded-xl bg-white text-4xl sm:size-40 md:size-50 md:text-7xl dark:bg-gray-900">
            <span className="absolute start-3 top-3 text-xs font-semibold md:text-xl">{meridiem}</span>
            {hour}
          </div>
          <div className="grid size-35 place-items-center rounded-xl bg-white text-4xl sm:size-40 md:size-50 md:text-7xl dark:bg-gray-900">
            {minute}
          </div>
        </div>
      )}
      <div className="absolute inset-x-0 bottom-5 text-center text-xl md:text-3xl">
        {entry && <div className="mb-2">{hour}:{minute} <span className="text-base md:text-lg">{meridiem}</span></div>}
        <time dateTime={now.toISOString()}>{date} {day}</time>
      </div>
    </>
  );
}

export default function ScreenLock({
  account,
  children,
}: {
  account: number;
  children: (open: () => void) => ReactNode;
}) {
  const key = lockKey(account);
  const auth = useAuth();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [locked, setLocked] = useState(
    () => sessionStorage.getItem(key) !== null,
  );
  const [setup, setSetup] = useState(false);
  const [entry, setEntry] = useState(false);
  const [password, setPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const title = t("header.lock");
  function clearPassword() {
    setPassword("");
    setPasswordVisible(false);
    setError("");
  }
  async function logout() {
    if (busy) return;
    setBusy(true);
    try {
      await auth.logout();
    } finally {
      sessionStorage.removeItem(key);
      navigate("/auth/login", { replace: true });
    }
  }
  const form = (
    <form
      className="mx-auto grid w-full gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        if (!password) {
          setError(t("header.lockPasswordRequired"));
          return;
        }
        setBusy(true);
        setError("");
        try {
          if (locked) {
            const proof = JSON.parse(
              sessionStorage.getItem(key) ?? "null",
            ) as ScreenLockProof | null;
            if (!proof || !(await unlocks(proof, password))) {
              setError(t("header.lockPasswordError"));
              return;
            }
            sessionStorage.removeItem(key);
            setLocked(false);
            setEntry(false);
          } else {
            sessionStorage.setItem(
              key,
              JSON.stringify(await createLock(password)),
            );
            setSetup(false);
            setLocked(true);
          }
        } catch {
          setError(t("errors.network"));
        } finally {
          setPassword("");
          setPasswordVisible(false);
          setBusy(false);
        }
      }}
    >
      <Avatar alt={auth.user?.username || ""} size="xxlarge" status={locked ? "none" : "online"} className={`mx-auto h-20 w-20 max-w-20 ${locked ? "mb-4" : ""}`} />
      {!locked && <p className="my-4 text-center font-medium">{auth.user?.username}</p>}
      <AuthPasswordInput
        autoFocus
        id="screen-lock-password"
        name={locked ? "password" : "lockScreenPassword"}
        aria-label={t("header.lockPassword")}
        placeholder={t("header.lockPassword")}
        autoComplete="off"
        value={password}
        error={!!error}
        visible={passwordVisible}
        toggleVisibility={() => setPasswordVisible((visible) => !visible)}
        onChange={(event) => setPassword(event.target.value)}
      />
      {error && (
        <p role="alert" className="text-sm text-error-500">
          {error}
        </p>
      )}
      <Button type="submit" className="!rounded-md !py-2" disabled={busy}>
        {t(locked ? "header.unlock" : "header.lock")}
      </Button>
    </form>
  );
  if (locked)
    return (
      <main className="relative grid min-h-dvh place-items-center bg-gray-100 p-6 text-gray-800 dark:bg-gray-950 dark:text-white">
        {entry ? (
          <div className="grid w-full max-w-75 gap-2 px-4 pb-10">
            {form}
            <button type="button" className="rounded-md py-2 text-sm hover:bg-gray-200 dark:hover:bg-gray-800" disabled={busy} onClick={() => void logout()}>
              {t("security.backToLogin")}
            </button>
            <button type="button" className="rounded-md py-2 text-sm hover:bg-gray-200 dark:hover:bg-gray-800" disabled={busy} onClick={() => {
              clearPassword();
              setEntry(false);
            }}>
              {t("common.back")}
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="group absolute top-6 flex flex-col items-center gap-1 text-xl font-semibold"
            onClick={() => setEntry(true)}
          >
            <LockKeyholeIcon aria-hidden="true" className="size-5 transition-transform group-hover:scale-125" />
            {t("security.clickUnlock")}
          </button>
        )}
        <LockClock entry={entry} />
      </main>
    );
  return (
    <>
      {children(() => {
        clearPassword();
        setSetup(true);
      })}
      <Modal
        isOpen={setup}
        ariaLabel={title}
        onClose={() => {
          if (!busy) {
            setSetup(false);
            clearPassword();
          }
        }}
        showCloseButton={false}
        className="mx-4 max-w-lg rounded-lg"
      >
        <header className="flex items-center justify-between gap-2 px-6 py-4">
          <h2 className="text-lg font-semibold dark:text-white">{title}</h2>
          <button
            type="button"
            aria-label={t("common.close")}
            className="grid size-8 place-items-center rounded-sm text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800"
            disabled={busy}
            onClick={() => { setSetup(false); clearPassword(); }}
          >
            <CloseLineIcon aria-hidden="true" className="size-4" />
          </button>
        </header>
        <div className="px-10 pt-2 pb-10">{form}</div>
      </Modal>
    </>
  );
}
