export function verificationDigits(value: string | number) {
  return String(value).normalize('NFKC').replace(/\D/g, '').slice(0, 6)
}
