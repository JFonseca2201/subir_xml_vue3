/**
 * Plugin global para normalizar campos monetarios/decimales a 2 decimales estrictos.
 * Actúa automáticamente sobre cualquier <input type="number" step="0.01"> activo:
 * 1) Al perder el foco (focusout): redondea a 2 decimales y muestra "0.00".
 * 2) Al montarse/abrirse un formulario o VDialog: formatea valores precargados
 *    (ej. "15" -> "15.00", "15.5" -> "15.50") siempre que el campo no tenga el foco.
 */
let initialized = false
let formatTimer = null

const isTwoDecimalInput = el => {
  if (!el || el.tagName !== 'INPUT') return false
  if (el.dataset.noAutoDecimals !== undefined) return false

  return (
    (el.type === 'number' && el.getAttribute('step') === '0.01') ||
    el.dataset.decimals === '2'
  )
}

const formatDecimalInput = (target, { allowDispatch = true } = {}) => {
  if (!isTwoDecimalInput(target)) return
  if (document.activeElement === target) return

  const raw = String(target.value ?? '').trim()
  if (raw === '') return

  const parsed = Number(raw.replace(',', '.'))
  if (!Number.isFinite(parsed)) return

  const rounded = Math.round(parsed * 100) / 100
  const formatted = rounded.toFixed(2)

  if (target.value !== formatted) {
    target.value = formatted

    // Sincronizar con v-model solo cuando cambió el valor numérico real (ej. 15.556 -> 15.56)
    if (allowDispatch && !target.disabled && !target.readOnly && Math.abs(parsed - rounded) > 1e-9) {
      target.dispatchEvent(new Event('input', { bubbles: true }))
    }
  }
}

const scheduleVisibleInputsFormat = () => {
  if (formatTimer) return
  formatTimer = window.setTimeout(() => {
    formatTimer = null
    const inputs = document.querySelectorAll('input[type="number"][step="0.01"], input[data-decimals="2"]')
    inputs.forEach(input => formatDecimalInput(input, { allowDispatch: false }))
  }, 120)
}

export default function () {
  if (typeof window === 'undefined' || initialized) return
  initialized = true

  // Formateo inmediato al salir del campo
  document.addEventListener('focusout', event => {
    formatDecimalInput(event.target, { allowDispatch: true })
  }, true)

  // Formateo suave de valores precargados cuando se abre un diálogo o vista de edición
  if (typeof MutationObserver !== 'undefined' && document.body) {
    const observer = new MutationObserver(mutations => {
      for (const m of mutations) {
        if (m.addedNodes && m.addedNodes.length > 0) {
          scheduleVisibleInputsFormat()
          break
        }
      }
    })

    observer.observe(document.body, { childList: true, subtree: true })
  }
}
