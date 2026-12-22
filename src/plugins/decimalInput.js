/**
 * Plugin global ligero para mostrar y normalizar a 2 decimales estrictos
 * cualquier <input type="number" step="0.01"> (nativos y VTextField de Vuetify).
 *
 * - Cero MutationObserver, cero querySelectorAll, cero costo en scroll/navegación.
 * - Intercepta en O(1) las asignaciones programáticas de Vue/Vuetify cuando el campo
 *   NO tiene foco (carga inicial, al agregar un ítem en tabla, al cambiar cantidad, etc.),
 *   evitando que Vue sobrescriba "12.50" -> "12.5" o "0.00" -> "0" en cada re-render.
 * - Mientras el usuario escribe (campo con foco), no interfiere; al salir (focusout)
 *   formatea estrictamente a 2 decimales y sincroniza el v-model si hubo redondeo real.
 */
let initialized = false

const isTwoDecimalInput = el => {
  if (!el || el.tagName !== 'INPUT') return false
  if (el.dataset && el.dataset.noAutoDecimals !== undefined) return false

  return (
    (el.type === 'number' && (el.step === '0.01' || el.getAttribute('step') === '0.01')) ||
    (el.dataset && el.dataset.decimals === '2')
  )
}

const toTwoDecimalString = val => {
  if (val === null || val === undefined) return null
  const raw = String(val).trim()
  if (raw === '') return null

  const parsed = Number(raw.replace(',', '.'))
  if (!Number.isFinite(parsed)) return null

  const rounded = Math.round(parsed * 100) / 100

  return {
    parsed,
    rounded,
    formatted: rounded.toFixed(2),
  }
}

export default function () {
  if (typeof window === 'undefined' || initialized) return
  initialized = true

  const valueDesc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')
  const stepDesc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'step')
  const originalSetAttribute = HTMLInputElement.prototype.setAttribute

  const setNativeValue = (el, val) => {
    if (valueDesc && valueDesc.set) {
      valueDesc.set.call(el, val)
    } else {
      el.value = val
    }
  }

  const getNativeValue = el => {
    if (valueDesc && valueDesc.get) {
      return valueDesc.get.call(el)
    }

    return el.value
  }

  const formatElement = (el, { force = false, syncModel = false } = {}) => {
    if (!isTwoDecimalInput(el)) return
    if (!force && document.activeElement === el) return

    const current = getNativeValue(el)
    const result = toTwoDecimalString(current)
    if (!result) return

    if (current !== result.formatted) {
      setNativeValue(el, result.formatted)

      // Sincronizar con v-model solo en focusout cuando cambió el valor numérico real (ej. 15.556 -> 15.56)
      if (syncModel && !el.disabled && !el.readOnly && Math.abs(result.parsed - result.rounded) > 1e-9) {
        el.dispatchEvent(new Event('input', { bubbles: true }))
      }
    }
  }

  // 1. Interceptar asignación programática de .value (Vue v-model / Vuetify :value)
  if (valueDesc && valueDesc.configurable && valueDesc.get && valueDesc.set) {
    Object.defineProperty(HTMLInputElement.prototype, 'value', {
      configurable: true,
      enumerable: valueDesc.enumerable,
      get() {
        return valueDesc.get.call(this)
      },
      set(val) {
        if (isTwoDecimalInput(this) && document.activeElement !== this) {
          const result = toTwoDecimalString(val)
          if (result) {
            if (valueDesc.get.call(this) !== result.formatted) {
              valueDesc.set.call(this, result.formatted)
            }

            return
          }
        }
        valueDesc.set.call(this, val)
      },
    })
  }

  // 2. Si Vuetify/Vue asigna .step = '0.01' después de .value durante el mount, formatear al instante
  if (stepDesc && stepDesc.configurable && stepDesc.get && stepDesc.set) {
    Object.defineProperty(HTMLInputElement.prototype, 'step', {
      configurable: true,
      enumerable: stepDesc.enumerable,
      get() {
        return stepDesc.get.call(this)
      },
      set(val) {
        stepDesc.set.call(this, val)
        if (String(val) === '0.01') {
          formatElement(this)
        }
      },
    })
  }

  // 3. Si Vue asigna type="number" o step="0.01" vía setAttribute después de .value, formatear al instante
  if (typeof originalSetAttribute === 'function') {
    HTMLInputElement.prototype.setAttribute = function (name, value) {
      originalSetAttribute.call(this, name, value)
      const lower = String(name).toLowerCase()
      if ((lower === 'step' && String(value) === '0.01') || (lower === 'type' && String(value) === 'number')) {
        formatElement(this)
      }
    }
  }

  // 4. Al salir del campo (focusout), normalizar estrictamente a 2 decimales
  document.addEventListener('focusout', event => {
    formatElement(event.target, { force: true, syncModel: true })
  }, true)
}
