/**
 * Plugin global ligero para normalizar campos monetarios/decimales a 2 decimales estrictos.
 * Actúa únicamente en focusout (cero MutationObserver, cero costo en navegación/scroll)
 * sobre cualquier <input type="number" step="0.01"> activo.
 */
let initialized = false

const formatDecimalInput = target => {
  if (!target || target.tagName !== 'INPUT') return
  if (target.disabled || target.readOnly) return
  if (target.dataset.noAutoDecimals !== undefined) return

  const isTwoDecimal =
    (target.type === 'number' && target.getAttribute('step') === '0.01') ||
    target.dataset.decimals === '2'

  if (!isTwoDecimal) return

  const raw = String(target.value ?? '').trim()
  if (raw === '') return

  const parsed = Number(raw.replace(',', '.'))
  if (!Number.isFinite(parsed)) return

  const rounded = Math.round(parsed * 100) / 100
  const formatted = rounded.toFixed(2)

  if (target.value !== formatted) {
    target.value = formatted

    // Sincronizar con v-model solo cuando cambió el valor numérico real (ej. 15.556 -> 15.56)
    if (Math.abs(parsed - rounded) > 1e-9) {
      target.dispatchEvent(new Event('input', { bubbles: true }))
    }
  }
}

export default function () {
  if (typeof window === 'undefined' || initialized) return
  initialized = true

  document.addEventListener('focusout', event => {
    formatDecimalInput(event.target)
  }, true)
}
