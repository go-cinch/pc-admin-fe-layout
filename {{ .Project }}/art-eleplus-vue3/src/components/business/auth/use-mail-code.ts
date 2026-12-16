import { computed, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { emailStatus, type EmailTicket } from '@/api/onboarding'

export function useMailCode() {
  const ticket = shallowRef<EmailTicket>()
  const clock = ref(Date.now())
  let synced = clock.value
  let timer: ReturnType<typeof setInterval> | undefined

  const stopTimer = () => {
    if (timer !== undefined) {
      clearInterval(timer)
      timer = undefined
    }
  }

  const needsTick = (value?: EmailTicket) => {
    if (!value) return false
    const now = (value.server_time ?? 0) + clock.value - synced
    return (value.retry_at ?? 0) > now || (!!value.verification_id && (value.expired_at ?? 0) > now)
  }

  const ensureTimer = () => {
    if (!needsTick(ticket.value)) {
      stopTimer()
      return
    }
    if (timer === undefined) {
      timer = setInterval(() => {
        clock.value = Date.now()
        if (!needsTick(ticket.value)) stopTimer()
      }, 250)
    }
  }

  onScopeDispose(stopTimer)
  const serverNow = computed(() => (ticket.value?.server_time ?? 0) + clock.value - synced)
  const remaining = computed(() =>
    Math.max(0, Math.ceil(((ticket.value?.retry_at ?? 0) - serverNow.value) / 1000))
  )
  const valid = computed(
    () => !!ticket.value?.verification_id && (ticket.value.expired_at ?? 0) > serverNow.value
  )
  function accept(value?: EmailTicket) {
    synced = clock.value = Date.now()
    ticket.value = value
    ensureTimer()
  }
  return { ticket, remaining, valid, accept }
}

export function useAddressCode(
  mode: 'bind' | 'login',
  address: Ref<string>,
  enabled: () => boolean
) {
  const mailbox = useMailCode()
  const codeStage = ref(false)
  let revision = 0
  function accept(value: EmailTicket) {
    revision++
    mailbox.accept(value)
    if (mailbox.valid.value) codeStage.value = true
  }
  function editAddress() {
    revision++
    codeStage.value = false
  }
  watch(
    [address, enabled],
    ([value, active], _, cleanup) => {
      const request = ++revision
      mailbox.accept()
      codeStage.value = false
      if (!active) return
      const timer = setTimeout(async () => {
        try {
          const status = await emailStatus(mode, value.trim())
          if (request === revision) accept(status)
        } catch {
          // Sending the code reports a failed request in the form.
        }
      }, 240)
      cleanup(() => clearTimeout(timer))
    },
    { immediate: true, flush: 'sync' }
  )
  onScopeDispose(() => {
    revision++
  })
  return { ...mailbox, codeStage, accept, editAddress }
}
