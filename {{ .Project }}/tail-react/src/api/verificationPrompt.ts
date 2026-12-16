export interface VerificationMethods {
  totp: boolean;
  email: boolean;
  address?: string;
}
export interface VerificationRequest {
  methods: VerificationMethods;
  confirm: (
    headers: Record<string, string>,
    onVerified?: () => Promise<void>,
  ) => Promise<void>;
  cancel: () => void;
}
type Listener = (request: VerificationRequest | null) => void;
let listener: Listener | undefined;
let current: VerificationRequest | undefined;
let activeWait: Promise<void> | undefined;
export function subscribeVerification(next: Listener) {
  listener = next;
  return () => {
    current?.cancel();
    if (listener === next) listener = undefined;
  };
}
export function dismissVerification() {
  current?.cancel();
}
export function requestVerification<T>(
  methods: VerificationMethods,
  submit: (headers: Record<string, string>) => Promise<T>,
  retryable: (error: unknown) => boolean,
): Promise<T> {
  if (!listener)
    return Promise.reject(new Error("Verification unavailable"));
  if (activeWait) {
    return activeWait.then(() => submit({}));
  }
  let resolveGate!: () => void;
  let rejectGate!: (reason: unknown) => void;
  const gate = new Promise<void>((resolve, reject) => {
    resolveGate = resolve;
    rejectGate = reject;
  });
  activeWait = gate;
  return new Promise((resolve, reject) => {
    let busy = false;
    let settled = false;
    let resolvedValue: T;
    function close() {
      if (current === request) {
        current = undefined;
        listener?.(null);
      }
      if (activeWait === gate) {
        activeWait = undefined;
      }
    }
    const request: VerificationRequest = {
      methods,
      async confirm(headers, onVerified) {
        if (busy || current !== request) return;
        busy = true;
        try {
          const result = await submit(headers);
          settled = true;
          resolvedValue = result;
          if (current === request) {
            await onVerified?.();
            if (current === request) {
              close();
              resolveGate();
              resolve(result);
            }
          }
        } catch (error) {
          if (current === request && retryable(error)) throw error;
          close();
          rejectGate(error);
          reject(error);
        } finally {
          busy = false;
        }
      },
      cancel() {
        if (settled) {
          close();
          resolveGate();
          resolve(resolvedValue);
          return;
        }
        const err = new DOMException("Verification cancelled", "AbortError");
        close();
        rejectGate(err);
        reject(err);
      },
    };
    current = request;
    listener?.(request);
  });
}
