/**
 * Plugin global de UX para VPagination (100% frontend, cero costo en reposo).
 * Al cambiar de página en cualquier listado o modal del sistema:
 * 1) Realiza scroll suave hacia el inicio de la tabla/listado (o del diálogo si está dentro de un VDialog).
 * 2) Aplica una micro-transición GPU (opacity + transform) al contenedor de datos para dar feedback inmediato
 *    incluso en tablas paginadas en memoria.
 */
let initialized = false

const triggerVisualCue = el => {
  if (!el) return
  el.classList.remove('pagination-page-transition')
  // Forzar reinicio limpio de la animación CSS
  void el.offsetWidth
  el.classList.add('pagination-page-transition')
  window.setTimeout(() => {
    el.classList.remove('pagination-page-transition')
  }, 260)
}

const findListingTarget = paginationEl => {
  const paginationCard = paginationEl.closest('.v-card') || paginationEl.parentElement
  let sibling = paginationCard?.previousElementSibling

  while (sibling) {
    if (sibling.querySelector?.('table, .v-table, .mobile-card-list-container, .v-card')) {
      return sibling
    }
    sibling = sibling.previousElementSibling
  }

  return null
}

const handlePaginationClick = event => {
  const btn = event.target?.closest?.('.v-pagination button')
  if (!btn || btn.disabled || btn.getAttribute('aria-current') === 'true') return

  const paginationEl = btn.closest('.v-pagination')
  if (!paginationEl) return

  // 1) Si está dentro de un VDialog, hacer scroll suave al inicio del cuerpo del modal
  const dialogScrollBody = paginationEl.closest('.v-dialog')?.querySelector('.v-card-text')
  if (dialogScrollBody) {
    dialogScrollBody.scrollTo({ top: 0, behavior: 'smooth' })
    const tableInDialog = dialogScrollBody.querySelector('.v-table, table')
    triggerVisualCue(tableInDialog || dialogScrollBody)

    return
  }

  // 2) En páginas principales, subir suavemente hacia el encabezado del listado y dar feedback visual
  const listingTarget = findListingTarget(paginationEl)
  if (listingTarget) {
    const rect = listingTarget.getBoundingClientRect()
    const targetTop = Math.max(0, window.scrollY + rect.top - 96)

    // Solo desplazarse si el usuario está debajo del inicio de la tabla
    if (window.scrollY > targetTop + 30) {
      window.scrollTo({ top: targetTop, behavior: 'smooth' })
    }
    triggerVisualCue(listingTarget)
  } else if (window.scrollY > 120) {
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
}

export default function () {
  if (typeof window === 'undefined' || initialized) return
  initialized = true

  document.addEventListener('click', handlePaginationClick, true)
}
