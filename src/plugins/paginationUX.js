/**
 * Plugin global de UX para VPagination (100% frontend, cero costo en reposo).
 * Al cambiar de página en cualquier listado o modal del sistema:
 * 1) Quita el foco del botón inferior para evitar que Chromium/Edge re-enfoque abajo al renderizar.
 * 2) Realiza scroll suave al inicio del listado/página (o del VDialog si está dentro de un modal),
 *    contemplando tanto window como contenedores con scroll interno y re-verificando tras el reflow.
 * 3) Aplica una micro-transición GPU (opacity + transform) al contenedor de datos para dar feedback inmediato.
 */
let initialized = false

const triggerVisualCue = el => {
  if (!el) return
  el.classList.remove('pagination-page-transition')
  void el.offsetWidth
  el.classList.add('pagination-page-transition')
  window.setTimeout(() => {
    el.classList.remove('pagination-page-transition')
  }, 260)
}

const findScrollableAncestor = el => {
  let current = el?.parentElement
  while (current && current !== document.body && current !== document.documentElement) {
    const style = window.getComputedStyle(current)
    const overflowY = style.overflowY
    if ((overflowY === 'auto' || overflowY === 'scroll') && current.scrollHeight > current.clientHeight + 20) {
      return current
    }
    current = current.parentElement
  }

  return null
}

const findListingTarget = paginationEl => {
  const paginationCard = paginationEl.closest('.v-card') || paginationEl.parentElement
  let sibling = paginationCard?.previousElementSibling

  while (sibling) {
    if (sibling.querySelector?.('table, .v-table, .mobile-card-list-container, .v-card, .kardex-container')) {
      return sibling
    }
    sibling = sibling.previousElementSibling
  }

  return null
}

const scrollToTargetTop = (targetTop, scrollAncestor, behavior = 'smooth') => {
  if (scrollAncestor) {
    scrollAncestor.scrollTo({ top: targetTop, behavior })
  }
  window.scrollTo({ top: targetTop, behavior })
  if (behavior === 'auto') {
    document.documentElement.scrollTop = targetTop
    document.body.scrollTop = targetTop
  }
}

const handlePaginationClick = event => {
  const btn = event.target?.closest?.('.v-pagination button')
  if (!btn || btn.disabled || btn.getAttribute('aria-current') === 'true') return

  const paginationEl = btn.closest('.v-pagination')
  if (!paginationEl) return

  // Quitar foco del botón de paginación para evitar que el navegador vuelva a bajar al repintar filas
  if (typeof btn.blur === 'function') {
    window.setTimeout(() => btn.blur(), 0)
  }

  // 1) Si está dentro de un VDialog, hacer scroll suave al inicio del cuerpo del modal
  const dialogScrollBody = paginationEl.closest('.v-dialog')?.querySelector('.v-card-text')
  if (dialogScrollBody) {
    dialogScrollBody.scrollTo({ top: 0, behavior: 'smooth' })
    const tableInDialog = dialogScrollBody.querySelector('.v-table, table')
    triggerVisualCue(tableInDialog || dialogScrollBody)

    return
  }

  // 2) En páginas principales, subir suavemente hacia el inicio del listado/página
  const scrollAncestor = findScrollableAncestor(paginationEl)
  const listingTarget = findListingTarget(paginationEl)

  const computeTargetTop = () => {
    if (!listingTarget || !document.body.contains(listingTarget)) return 0
    const rect = listingTarget.getBoundingClientRect()
    const currentScroll = scrollAncestor ? scrollAncestor.scrollTop : window.scrollY
    const rawTop = Math.max(0, currentScroll + rect.top - 96)

    // Si el inicio de la tabla está cerca del inicio de la página, ir directo al tope (0)
    return rawTop <= 280 ? 0 : rawTop
  }

  const targetTop = computeTargetTop()

  window.requestAnimationFrame(() => {
    scrollToTargetTop(targetTop, scrollAncestor, 'smooth')
    if (listingTarget && document.body.contains(listingTarget)) {
      triggerVisualCue(listingTarget)
    }

    // Re-verificar después del cambio de altura por skeletons/carga para evitar que se quede abajo
    window.setTimeout(() => {
      const currentY = scrollAncestor ? scrollAncestor.scrollTop : window.scrollY
      const refreshedTop = computeTargetTop()
      if (currentY > refreshedTop + 120) {
        scrollToTargetTop(refreshedTop, scrollAncestor, 'smooth')
      }
    }, 180)
  })
}

export default function () {
  if (typeof window === 'undefined' || initialized) return
  initialized = true

  document.addEventListener('click', handlePaginationClick, true)
}
