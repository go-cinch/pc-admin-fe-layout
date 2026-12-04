export interface VerificationMethods {
  totp: boolean;
  email: boolean;
  address?: string;
}
export interface VerificationRequest {
  methods: VerificationMethods;
  confirm: (headers: Record<string, string>) => Promise<void>;
  cancel: () => void;
}
type Listener = (request: VerificationRequest | null) => void;
let listener: Listener | undefined;
let current: VerificationRequest | undefined;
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
  if (!listener || current)
    return Promise.reject(new Error("Verification unavailable"));
  return new Promise((resolve, reject) => {
    let busy = false;
    function close() {
      if (current === request) {
        current = undefined;
        listener?.(null);
      }
    }
    const request: VerificationRequest = {
      methods,
      async confirm(headers) {
        if (busy || current !== request) return;
        busy = true;
        try {
          const result = await submit(headers);
          if (current === request) {
            close();
            resolve(result);
          }
        } catch (error) {
          if (current === request && retryable(error)) throw error;
          close();
          reject(error);
        } finally {
          busy = false;
        }
      },
      cancel() {
        close();
        reject(new DOMException("Verification cancelled", "AbortError"));
      },
    };
    current = request;
    listener?.(request);
  });
}
