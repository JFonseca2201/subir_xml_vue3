<script setup>
import { ref, onMounted, computed, nextTick } from 'vue'
import { $api, getApiBaseUrl } from '@/utils/api'
import { useGlobalToast } from '@/composables/useGlobalToast'
import { formatShortSequenceNumber } from '@/utils/documentFormatters'
import DateRangePicker from '@/components/common/DateRangePicker.vue'

const { showNotification } = useGlobalToast()

// Estado reactivo
const isExportingPdf = ref(false)
const isRefreshing = ref(false)
const isFiltering = ref(false)
const isClearing = ref(false)
const isTableLoading = ref(false)
const search = ref('')
const movimientoTipo = ref(null)
const selectedRange = ref('mes_actual')
const startDate = ref('')
const endDate = ref('')
const perPage = ref(15)
const currentPage = ref(1)

// Datos
const kardexData = ref({
  movimientos: [],
  movimientos_agrupados: {},
  resumen_por_dia: {},
  pagination: {},
  filtros_aplicados: {},
})

// Opciones de filtros
const movimientoTipoOptions = [
  { title: 'Todos', value: null },
  { title: 'Ingresos', value: 'income' },
  { title: 'Egresos', value: 'expense' },
  { title: 'Transferencias', value: 'transfer' },
]

// Rango rápido de fechas
const rangeOptions = [
  { title: 'Mes Actual', value: 'mes_actual' },
  { title: 'Última Semana', value: 'ultima_semana' },
  { title: 'Hace 15 Días', value: 'ultimos_15_dias' },
  { title: 'Mes Anterior', value: 'mes_anterior' },
  ...getCurrentYearMonths(),
]

// Generar meses del año actual
function getCurrentYearMonths() {
  const currentYear = new Date().getFullYear()

  const monthNames = [
    'Enero',
    'Febrero',
    'Marzo',
    'Abril',
    'Mayo',
    'Junio',
    'Julio',
    'Agosto',
    'Septiembre',
    'Octubre',
    'Noviembre',
    'Diciembre',
  ]


  return monthNames.map((name, index) => ({
    title: `${name} ${currentYear}`,
    value: `mes_${index}`,
  }))
}

// Formatear Date a YYYY-MM-DD local
function formatDateYMD(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

// Cambiar rango rápido
const onRangeChange = val => {
  if (!val) return

  const today = new Date()
  const currentYear = today.getFullYear()
  let start = null
  let end = null

  if (val === 'ultima_semana') {
    const priorDate = new Date()

    priorDate.setDate(today.getDate() - 7)
    start = formatDateYMD(priorDate)
    end = formatDateYMD(today)
  } else if (val === 'ultimos_15_dias') {
    const priorDate = new Date()

    priorDate.setDate(today.getDate() - 15)
    start = formatDateYMD(priorDate)
    end = formatDateYMD(today)
  } else if (val === 'mes_actual') {
    const firstDay = new Date(today.getFullYear(), today.getMonth(), 1)
    const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0)

    start = formatDateYMD(firstDay)
    end = formatDateYMD(lastDay)
  } else if (val === 'mes_anterior') {
    const firstDay = new Date(today.getFullYear(), today.getMonth() - 1, 1)
    const lastDay = new Date(today.getFullYear(), today.getMonth(), 0)

    start = formatDateYMD(firstDay)
    end = formatDateYMD(lastDay)
  } else if (val.startsWith('mes_')) {
    const monthIndex = parseInt(val.replace('mes_', ''))
    const firstDay = new Date(currentYear, monthIndex, 1)
    const lastDay = new Date(currentYear, monthIndex + 1, 0)

    start = formatDateYMD(firstDay)
    end = formatDateYMD(lastDay)
  }

  if (start && end) {
    startDate.value = start
    endDate.value = end
    currentPage.value = 1
    loadKardex('filter')
  }
}

// Cargar datos del kardex
const loadKardex = async (action = 'refresh') => {
  if (action === 'refresh') isRefreshing.value = true
  else if (action === 'filter') isFiltering.value = true
  else if (action === 'clear') isClearing.value = true

  isTableLoading.value = true
  try {
    const params = {
      search: search.value,
      movimiento_tipo: movimientoTipo.value,
      start_date: startDate.value,
      end_date: endDate.value,
      page: currentPage.value,
      per_page: perPage.value,
    }

    const resp = await $api('kardex', {
      method: 'GET',
      params,
    })

    kardexData.value = resp.data
  } catch (error) {
    console.error('Error al cargar kardex:', error)
  } finally {
    isRefreshing.value = false
    isFiltering.value = false
    isClearing.value = false
    isTableLoading.value = false
  }
}

// Aplicar filtros
const applyFilters = () => {
  currentPage.value = 1
  loadKardex('filter')
}

// Limpiar filtros
const clearFilters = () => {
  search.value = ''
  movimientoTipo.value = null
  selectedRange.value = 'mes_actual'
  currentPage.value = 1

  const today = new Date()
  const firstDay = new Date(today.getFullYear(), today.getMonth(), 1)
  const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0)

  startDate.value = formatDateYMD(firstDay)
  endDate.value = formatDateYMD(lastDay)
  loadKardex('clear')
}

const totalPages = computed(() => kardexData.value.pagination?.total_pages || 1)
const totalItems = computed(() => kardexData.value.pagination?.total || 0)
const kardexTopRef = ref(null)

const scrollToKardexTop = (behavior = 'smooth') => {
  const el = kardexTopRef.value
  const targetTop = el ? Math.max(0, window.scrollY + el.getBoundingClientRect().top - 88) : 0
  const finalTop = targetTop <= 280 ? 0 : targetTop

  window.scrollTo({ top: finalTop, behavior })
  document.documentElement.scrollTop = behavior === 'auto' ? finalTop : document.documentElement.scrollTop
}

const onPageChange = async page => {
  currentPage.value = page
  scrollToKardexTop('smooth')
  await loadKardex('page')
  await nextTick()
  window.requestAnimationFrame(() => {
    scrollToKardexTop('smooth')
  })
}

// Formatear número de comprobante (compacto 00+num para ventas; completo para facturas proveedor/otros)
const formatComprobanteNumber = comp => {
  if (!comp || !comp.numero) return '—'
  if (comp.sale_id) {
    return formatShortSequenceNumber(comp.numero, comp.sale_id, 'S/N')
  }

  return String(comp.numero)
}

const hasComprobantePdf = comp => {
  return !!(comp && (comp.sale_id || comp.invoice_id || comp.movement_id))
}

const openComprobantePdf = comp => {
  if (!comp) return
  const token = localStorage.getItem('token') || localStorage.getItem('accessToken') || ''
  const apiBaseUrl = getApiBaseUrl().replace(/\/$/, '')
  let url = ''

  if (comp.sale_id) {
    url = `${apiBaseUrl}/sales/${comp.sale_id}/pdf?token=${encodeURIComponent(token)}`
  } else if (comp.invoice_id) {
    url = `${apiBaseUrl}/invoices/${comp.invoice_id}/pdf?token=${encodeURIComponent(token)}`
  } else if (comp.movement_id) {
    url = `${apiBaseUrl}/financial-movements/${comp.movement_id}/pdf?token=${encodeURIComponent(token)}`
  }

  if (!url) return
  const win = window.open(url, '_blank')
  if (win) {
    win.focus()
  } else {
    showNotification('Permite las ventanas emergentes para visualizar el comprobante', 'warning')
  }
}

// Formatear fecha para mostrar
const formatDate = dateString => {
  if (!dateString) return ''
  const date = new Date(dateString)
  const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }

  return date.toLocaleDateString('es-ES', options)
}

// Formatear moneda
const formatCurrency = value => {
  if (value === null || value === undefined) return '$0.00'

  return new Intl.NumberFormat('es-EC', {
    style: 'currency',
    currency: 'USD',
  }).format(value)
}

// Determina si un movimiento físico representa una entrada de stock (+) o salida (-)
const isStockEntry = mov => {
  if (
    mov.concepto_tipo === 'compra_inventario' ||
    mov.concepto_tipo === 'ingreso_inventario' ||
    mov.concepto_tipo === 'devolucion_venta' ||
    mov.concepto_tipo === 'ajuste_positivo'
  ) {
    return true
  }
  if (
    mov.concepto_tipo === 'venta_producto' ||
    mov.concepto_tipo === 'salida_inventario' ||
    mov.concepto_tipo === 'devolucion_compra' ||
    mov.concepto_tipo === 'ajuste_negativo'
  ) {
    return false
  }

  return mov.movimiento_tipo === 'salida'
}

// Obtener color según tipo de movimiento
const getMovimientoColor = tipo => {
  return tipo === 'entrada' ? 'success' : 'error'
}

// Obtener icono según concepto tipo
const getConceptoIcon = concepto => {
  const icons = {
    venta_producto: 'ri-shopping-cart-line',
    venta_servicio: 'ri-service-line',
    compra_inventario: 'ri-shopping-bag-3-line',
    pago_sueldo: 'ri-money-dollar-circle-line',
    adelanto: 'ri-hand-coin-line',
    aporte_capital: 'ri-hand-heart-line',
    gasto_general: 'ri-file-list-3-line',
    transferencia: 'ri-arrow-left-right-line',
  }

  return icons[concepto] || 'ri-file-line'
}

// Obtener etiqueta del concepto tipo
const getConceptoLabel = concepto => {
  const labels = {
    venta_producto: 'Venta Producto',
    venta_servicio: 'Venta Servicio',
    compra_inventario: 'Compra Inventario',
    pago_sueldo: 'Pago Sueldo / Nómina',
    adelanto: 'Adelanto Sueldo',
    aporte_capital: 'Aporte de Capital',
    gasto_general: 'Gasto General',
    transferencia: 'Transferencia',
  }

  return labels[concepto] || concepto
}

// Obtener clase de estilo status-pill-clean según concepto
const getConceptoPillClass = concepto => {
  const map = {
    venta_producto: 'status-paid',
    venta_servicio: 'status-paid',
    compra_inventario: 'status-pending',
    pago_sueldo: 'status-partial',
    adelanto: 'status-partial',
    aporte_capital: 'status-primary',
    gasto_general: 'status-pending',
    transferencia: 'status-info',
  }

  return map[concepto] || 'status-secondary'
}

// Formatear cantidades para redondear valores como 4.01 a 4
const formatQuantity = value => {
  if (value === null || value === undefined) return 0
  const num = Number(value)

  // Si está extremadamente cerca de un entero (como 4.01 o 3.99), probablemente fue un error de cálculo o XML
  if (Math.abs(num - Math.round(num)) <= 0.02) {
    return Math.round(num)
  }

  return Number(num.toFixed(2))
}

// Computed para agrupar por producto
const groupedByProduct = computed(() => {
  const groups = {}

  const movimientos = kardexData.value.movimientos || []

  movimientos.forEach(mov => {
    let productName = 'Gastos Operativos y Otros Movimientos'
    let productSku = ''
    let isProduct = false

    if (mov.producto && mov.producto.id) {
      productName = mov.producto.description || mov.descripcion
      productSku = mov.producto.sku || mov.sku || mov.codigo_aux || ''
      isProduct = true
    } else if (mov.codigo_aux || mov.sku || mov.concepto_tipo === 'venta_producto' || mov.concepto_tipo === 'compra_inventario') {
      productName = mov.descripcion || mov.concepto
      productSku = mov.sku || mov.codigo_aux || ''
      isProduct = true
    } else if (mov.concepto_tipo === 'aporte_capital' || (mov.concepto && mov.concepto.includes('APORTE'))) {
      productName = 'Aportes de Capital de Socios'
      productSku = ''
      isProduct = false
    } else if (mov.concepto_tipo === 'pago_sueldo' || mov.concepto_tipo === 'adelanto' || (mov.concepto && (mov.concepto.includes('NÓMINA') || mov.concepto.includes('NOMINA') || mov.concepto.includes('ADELANTO')))) {
      productName = 'Nómina y Pagos a Empleados'
      productSku = ''
      isProduct = false
    } else {
      productName = 'Gastos Operativos y Otros Movimientos'
      productSku = ''
      isProduct = false
    }

    const key = isProduct
      ? (productSku ? `${productName} [SKU:${productSku}]` : productName)
      : productName

    if (!groups[key]) {
      groups[key] = {
        name: productName,
        sku: productSku,
        isProduct: isProduct,
        items: [],
        totalEntradasFinancieras: 0,
        totalSalidasFinancieras: 0,
        totalEntradasFisicas: 0,
        totalSalidasFisicas: 0,
        saldoFinanciero: 0,
      }
    }

    groups[key].items.push(mov)

    const monto = parseFloat(mov.monto_financiero) || 0
    const cant = formatQuantity(mov.cantidad_movida)

    if (mov.movimiento_tipo === 'entrada') {
      groups[key].totalEntradasFinancieras += monto
      if (mov.concepto_tipo === 'venta_producto') {
        // Si vendemos, sale inventario, entra dinero
        groups[key].totalSalidasFisicas += cant
      } else {
        groups[key].totalEntradasFisicas += cant
      }
      groups[key].saldoFinanciero += monto
    } else {
      groups[key].totalSalidasFinancieras += monto
      if (mov.concepto_tipo === 'compra_inventario') {
        // Si compramos, entra inventario, sale dinero
        groups[key].totalEntradasFisicas += cant
      } else {
        groups[key].totalSalidasFisicas += cant
      }
      groups[key].saldoFinanciero -= monto
    }
  })

  // Calcular saldos acumulados
  Object.values(groups).forEach(group => {
    const cronologico = [...group.items].reverse()
    let saldoAcum = 0

    const conSaldo = cronologico.map(m => {
      const monto = parseFloat(m.monto_financiero) || 0
      if (m.movimiento_tipo === 'entrada') saldoAcum += monto
      else saldoAcum -= monto

      return { ...m, saldo_acumulado: saldoAcum }
    })

    group.items = conSaldo.reverse()
  })

  return groups
})

onMounted(() => {
  const today = new Date()
  const firstDay = new Date(today.getFullYear(), today.getMonth(), 1)
  const lastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0)

  startDate.value = formatDateYMD(firstDay)
  endDate.value = formatDateYMD(lastDay)
  loadKardex('initial')
})

// Exportar Reporte General de Kardex en PDF
const exportKardexPDF = () => {
  const token = localStorage.getItem('token') || localStorage.getItem('accessToken') || ''
  const apiBaseUrl = getApiBaseUrl().replace(/\/$/, '')

  const params = new URLSearchParams()

  params.append('token', token)

  if (search.value && search.value.trim()) {
    params.append('search', search.value.trim())
  }
  if (movimientoTipo.value) {
    params.append('movimiento_tipo', movimientoTipo.value)
  }
  if (startDate.value) {
    params.append('start_date', startDate.value)
  }
  if (endDate.value) {
    params.append('end_date', endDate.value)
  }

  const pdfUrl = `${apiBaseUrl}/kardex/pdf?${params.toString()}`

  const printWindow = window.open(pdfUrl, '_blank')
  if (printWindow) {
    printWindow.focus()
    showNotification('Generando Reporte PDF...', 'success')
  } else {
    showNotification('Permite ventanas emergentes para abrir el PDF', 'warning')
  }
}

definePage({ meta: { permission: 'kardex' } })
</script>

<template>
  <div class="pa-4 pa-sm-6 kardex-page">
    <!-- Encabezado de la página -->
    <div class="d-flex align-center justify-space-between flex-wrap gap-4 mb-6">
      <div>
        <h1 class="text-h5 font-weight-bold mb-1 d-flex align-center">
          <VIcon
            icon="ri-file-list-3-line"
            color="primary"
            class="me-2"
            size="24"
          />
          Kardex
        </h1>
        <p class="text-medium-emphasis mb-0 d-none d-sm-block">
          Movimientos financieros consolidados
        </p>
      </div>
      <div class="d-flex align-center justify-end gap-2 flex-wrap ms-auto">
        <VBtn
          color="error"
          variant="tonal"
          prepend-icon="ri-file-pdf-line"
          class="font-weight-medium"
          @click="exportKardexPDF"
        >
          Exportar PDF
        </VBtn>
        <VBtn
          color="primary"
          prepend-icon="ri-refresh-line"
          class="font-weight-semibold"
          :loading="isRefreshing"
          :disabled="isFiltering || isClearing"
          @click="loadKardex('refresh')"
        >
          Actualizar
        </VBtn>
      </div>
    </div>

    <!-- Panel de Filtros -->
    <VCard class="rounded-lg border-light border overflow-hidden elevation-0 mb-6">
      <VCardText class="pa-4">
        <VRow dense>
          <!-- Buscador -->
          <VCol
            cols="12"
            sm="12"
            md="6"
          >
            <VTextField
              v-model="search"
              label="Buscar por descripción, artículo o comprobante"
              placeholder="Texto, nombre, SKU o N° comprobante"
              prepend-inner-icon="ri-search-line"
              density="comfortable"
              variant="outlined"
              hide-details
              clearable
              @keyup.enter="applyFilters"
            />
          </VCol>

          <!-- Tipo de Movimiento -->
          <VCol
            cols="12"
            sm="6"
            md="3"
          >
            <VSelect
              v-model="movimientoTipo"
              :items="movimientoTipoOptions"
              item-title="title"
              item-value="value"
              label="Tipo Flujo"
              placeholder="Todos"
              density="comfortable"
              variant="outlined"
              hide-details
              clearable
            />
          </VCol>

          <!-- Rango rápido -->
          <VCol
            cols="12"
            sm="6"
            md="3"
          >
            <VSelect
              v-model="selectedRange"
              :items="rangeOptions"
              item-title="title"
              item-value="value"
              label="Rango rápido"
              placeholder="Seleccionar rango"
              density="comfortable"
              variant="outlined"
              hide-details
              @update:model-value="onRangeChange"
            />
          </VCol>
        </VRow>

        <VRow
          dense
          class="mt-2"
        >
          <!-- Rango de Fechas unificado -->
          <VCol
            cols="12"
            sm="8"
            md="6"
          >
            <DateRangePicker
              v-model:start-date="startDate"
              v-model:end-date="endDate"
              label="Rango de fechas"
              placeholder="Seleccionar período..."
              density="comfortable"
              @change="applyFilters"
            />
          </VCol>

          <!-- Botones de Acción -->
          <VCol
            cols="12"
            sm="4"
            md="6"
            class="d-flex align-center justify-end gap-2"
          >
            <VBtn
              color="primary"
              variant="elevated"
              :loading="isFiltering"
              :disabled="isRefreshing || isClearing"
              class="px-6"
              @click="applyFilters"
            >
              Filtrar
            </VBtn>
            <VBtn
              color="secondary"
              variant="outlined"
              :loading="isClearing"
              :disabled="isRefreshing || isFiltering"
              @click="clearFilters"
            >
              Limpiar
            </VBtn>
          </VCol>
        </VRow>
      </VCardText>
    </VCard>

    <!-- Ancla superior del listado para scroll suave al cambiar de página -->
    <div ref="kardexTopRef" />

    <!-- Skeleton Loader para Kardex -->
    <div
      v-if="isTableLoading"
      class="kardex-container"
    >
      <div
        v-for="n in 2"
        :key="n"
        class="mb-6"
      >
        <VCard class="rounded-lg border-light border overflow-hidden elevation-0 mb-2 day-header">
          <VCardText class="pa-4">
            <div class="d-flex flex-column flex-md-row justify-space-between align-start align-md-center gap-4">
              <div>
                <div
                  class="shimmer-line w-60 mb-2"
                  style="height: 20px;"
                />
                <div class="shimmer-line w-40" />
              </div>
              <div class="d-flex gap-4 flex-wrap">
                <div
                  v-for="k in 4"
                  :key="k"
                  class="text-center"
                >
                  <div class="shimmer-line w-60 mx-auto mb-1" />
                  <div
                    class="shimmer-line w-80 mx-auto"
                    style="height: 18px;"
                  />
                </div>
              </div>
            </div>
          </VCardText>
        </VCard>

        <VCard class="rounded-lg border-light border overflow-hidden elevation-0">
          <VTable class="kardex-table">
            <thead>
              <tr>
                <th class="text-left font-weight-bold">
                  FECHA
                </th>
                <th class="text-left font-weight-bold">
                  COMPROBANTE
                </th>
                <th class="text-left font-weight-bold">
                  CONCEPTO
                </th>
                <th class="text-left font-weight-bold">
                  DETALLES
                </th>
                <th class="text-center font-weight-bold">
                  CANTIDAD
                </th>
                <th class="text-right font-weight-bold">
                  ENTRADA (+)
                </th>
                <th class="text-right font-weight-bold">
                  SALIDA (-)
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="row in 3"
                :key="row"
                class="skeleton-row align-middle"
              >
                <td class="py-3">
                  <div class="shimmer-line w-60" />
                </td>
                <td class="py-3">
                  <div class="shimmer-line mb-1" style="width: 58px; height: 13px;" />
                  <div class="shimmer-line" style="width: 82px; height: 14px;" />
                </td>
                <td class="py-3">
                  <div class="shimmer-line w-75" />
                </td>
                <td class="py-3">
                  <div class="shimmer-line w-90 mb-1" /><div class="shimmer-line w-50" />
                </td>
                <td class="text-center py-3">
                  <div class="shimmer-chip mx-auto" />
                </td>
                <td class="text-right py-3">
                  <div class="shimmer-line w-50 ms-auto" />
                </td>
                <td class="text-right py-3">
                  <div class="shimmer-line w-50 ms-auto" />
                </td>
              </tr>
            </tbody>
          </VTable>
        </VCard>
      </div>
    </div>

    <div
      v-else-if="Object.keys(groupedByProduct).length === 0"
      class="text-center pa-8"
    >
      <VIcon
        size="64"
        class="mb-3"
        color="grey-lighten-1"
      >
        ri-file-list-3-line
      </VIcon>
      <div class="text-h6 mb-2">
        No hay movimientos registrados
      </div>
      <div class="text-body-2 text-medium-emphasis">
        Aplica filtros o selecciona un rango de fechas diferente
      </div>
    </div>

    <div
      v-else
      class="kardex-container"
    >
      <div
        v-for="(group, key) in groupedByProduct"
        :key="key"
        class="mb-6"
      >
        <!-- Encabezado del Producto con Resumen -->
        <VCard class="rounded-lg border-light border overflow-hidden elevation-0 mb-2 day-header">
          <VCardText class="py-3 px-4">
            <div class="d-flex flex-column flex-md-row justify-space-between align-start align-md-center gap-4">
              <div>
                <div class="text-subtitle-1 font-weight-bold text-high-emphasis mb-1 d-flex align-center gap-2">
                  <VIcon
                    :icon="group.isProduct ? 'ri-box-3-line' : 'ri-wallet-3-line'"
                    color="primary"
                    size="20"
                  />
                  <span>{{ group.name }}</span>
                </div>
                <div class="d-flex align-center gap-2 flex-wrap text-caption text-medium-emphasis mt-1">
                  <div
                    v-if="group.isProduct && group.sku && group.sku !== 'N/A'"
                    class="status-pill-clean status-primary"
                    style="font-size: 0.68rem !important; padding: 2px 8px !important;"
                  >
                    <span class="status-dot" />
                    <span>COD: {{ group.sku }}</span>
                  </div>
                  <span v-if="group.isProduct && group.sku && group.sku !== 'N/A'">•</span>
                  <span>{{ group.items.length }} Movimiento{{ group.items.length > 1 ? 's' : '' }} en este rango</span>
                </div>
              </div>
              <div class="d-flex gap-4 flex-wrap">
                <div
                  v-if="group.isProduct"
                  class="text-center"
                >
                  <div class="text-caption text-medium-emphasis">
                    Und. Compradas
                  </div>
                  <div class="text-body-2 font-weight-bold text-success">
                    {{ formatQuantity(group.totalEntradasFisicas) }}
                  </div>
                </div>
                <div
                  v-if="group.isProduct"
                  class="text-center"
                >
                  <div class="text-caption text-medium-emphasis">
                    Und. Vendidas
                  </div>
                  <div class="text-body-2 font-weight-bold text-error">
                    {{ formatQuantity(group.totalSalidasFisicas) }}
                  </div>
                </div>
                <div class="text-center">
                  <div class="text-caption text-medium-emphasis">
                    Ingresos ($)
                  </div>
                  <div class="text-body-2 font-weight-bold text-success">
                    {{ formatCurrency(group.totalEntradasFinancieras) }}
                  </div>
                </div>
                <div class="text-center">
                  <div class="text-caption text-medium-emphasis">
                    Egresos ($)
                  </div>
                  <div class="text-body-2 font-weight-bold text-error">
                    {{ formatCurrency(group.totalSalidasFinancieras) }}
                  </div>
                </div>
              </div>
            </div>
          </VCardText>
        </VCard>

        <!-- VISTA MÓVIL: TARJETAS TOUCH-FRIENDLY (d-md-none) -->
        <div class="d-md-none d-flex flex-column gap-3 mb-4">
          <div
            v-for="movimiento in group.items"
            :key="movimiento.id"
            class="mobile-kardex-card"
          >
            <!-- Fila Superior: Fecha, Comprobante y Concepto -->
            <div class="d-flex align-center justify-space-between flex-wrap gap-2 pb-2 border-b mb-2">
              <div class="d-flex align-center gap-2 flex-wrap">
                <span class="text-caption font-weight-medium text-medium-emphasis">
                  {{ movimiento.fecha_formateada }}
                </span>
                <template v-if="movimiento.comprobante">
                  <span class="service-doc-label">
                    {{ movimiento.comprobante.tipo }}
                  </span>
                  <span
                    class="service-doc-code"
                    title="Ver comprobante PDF"
                    @click="openComprobantePdf(movimiento.comprobante)"
                  >
                    {{ formatComprobanteNumber(movimiento.comprobante) }}
                  </span>
                  <VBtn
                    v-if="hasComprobantePdf(movimiento.comprobante)"
                    icon
                    size="x-small"
                    color="error"
                    variant="tonal"
                    class="rounded-lg"
                    title="Ver / Descargar Comprobante PDF"
                    @click.stop="openComprobantePdf(movimiento.comprobante)"
                  >
                    <VIcon
                      icon="ri-file-pdf-2-line"
                      size="15"
                    />
                  </VBtn>
                </template>
              </div>
              <div
                class="status-pill-clean"
                :class="getConceptoPillClass(movimiento.concepto_tipo)"
              >
                <VIcon
                  :icon="getConceptoIcon(movimiento.concepto_tipo)"
                  size="12"
                />
                <span>{{ getConceptoLabel(movimiento.concepto_tipo) }}</span>
              </div>
            </div>

            <!-- Fila Central: Descripción / Referencia / Cuenta -->
            <div class="mb-2">
              <div class="text-body-2 font-weight-medium text-high-emphasis">
                {{ movimiento.descripcion || 'Sin descripción' }}
              </div>
              <div
                v-if="movimiento.sku || (movimiento.producto && movimiento.producto.sku) || movimiento.codigo_aux"
                class="d-flex align-center gap-1 mt-1"
              >
                <div
                  class="status-pill-clean status-primary"
                  style="font-size: 0.68rem !important; padding: 2px 8px !important;"
                >
                  <span class="status-dot" />
                  <span>COD: {{ movimiento.sku || movimiento.producto?.sku || movimiento.codigo_aux }}</span>
                </div>
              </div>
              <div
                v-if="movimiento.account"
                class="text-caption text-medium-emphasis d-flex align-center mt-1"
              >
                <VIcon
                  icon="ri-bank-card-line"
                  size="x-small"
                  class="me-1"
                />
                {{ movimiento.account.name }}
              </div>
            </div>

            <!-- Fila Inferior: Cantidad y Flujo Financiero -->
            <div class="pt-2 border-t d-flex align-center justify-space-between flex-wrap gap-2">
              <div v-if="group.isProduct && movimiento.cantidad_movida">
                <div
                  class="status-pill-clean"
                  :class="isStockEntry(movimiento) ? 'status-paid' : 'status-pending'"
                >
                  <span class="status-dot" />
                  <span>{{ isStockEntry(movimiento) ? '+' : '-' }}{{ formatQuantity(movimiento.cantidad_movida) }} uds.</span>
                </div>
              </div>
              <div v-else />

              <div>
                <span
                  v-if="movimiento.movimiento_tipo === 'entrada'"
                  class="text-body-2 font-weight-bold text-success"
                >
                  +{{ formatCurrency(movimiento.monto_financiero) }}
                </span>
                <span
                  v-else-if="movimiento.movimiento_tipo === 'salida'"
                  class="text-body-2 font-weight-bold text-error"
                >
                  -{{ formatCurrency(movimiento.monto_financiero) }}
                </span>
                <span
                  v-else
                  class="text-grey-lighten-2"
                >-</span>
              </div>
            </div>
          </div>
        </div>

        <!-- VISTA DESKTOP: TABLA (d-none d-md-block) -->
        <VCard class="d-none d-md-block rounded-lg border-light border overflow-hidden elevation-0">
          <div class="overflow-x-auto">
            <VTable
              hover
              class="kardex-table"
            >
              <thead>
                <tr>
                  <th class="text-left font-weight-bold" style="width: 105px; white-space: nowrap;">
                    FECHA
                  </th>
                  <th class="text-left font-weight-bold" style="width: 195px; white-space: nowrap;">
                    COMPROBANTE
                  </th>
                  <th class="text-left font-weight-bold" style="width: 155px; white-space: nowrap;">
                    CONCEPTO
                  </th>
                  <th class="text-left font-weight-bold">
                    DETALLES
                  </th>
                  <th
                    v-if="group.isProduct"
                    class="text-center font-weight-bold"
                    style="width: 100px; white-space: nowrap;"
                  >
                    CANTIDAD
                  </th>
                  <th class="text-right font-weight-bold" style="width: 120px; white-space: nowrap;">
                    ENTRADA (+)
                  </th>
                  <th class="text-right font-weight-bold" style="width: 120px; white-space: nowrap;">
                    SALIDA (-)
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="movimiento in group.items"
                  :key="movimiento.id"
                >
                  <td style="white-space: nowrap;">{{ movimiento.fecha_formateada }}</td>

                  <!-- COMPROBANTE -->
                  <td class="py-2.5" style="white-space: nowrap;">
                    <div
                      v-if="movimiento.comprobante"
                      class="d-flex align-center gap-2"
                    >
                      <VBtn
                        v-if="hasComprobantePdf(movimiento.comprobante)"
                        icon
                        size="x-small"
                        color="error"
                        variant="tonal"
                        class="rounded-lg flex-shrink-0"
                        @click.stop="openComprobantePdf(movimiento.comprobante)"
                      >
                        <VIcon
                          icon="ri-file-pdf-2-line"
                          size="16"
                        />
                        <VTooltip
                          activator="parent"
                          location="top"
                        >
                          Ver / Descargar Comprobante PDF
                        </VTooltip>
                      </VBtn>
                      <div class="service-doc-cell">
                        <span class="service-doc-label">
                          {{ movimiento.comprobante.tipo }}
                        </span>
                        <div
                          v-if="hasComprobantePdf(movimiento.comprobante)"
                          class="service-doc-code"
                          title="Clic para ver comprobante PDF"
                          @click="openComprobantePdf(movimiento.comprobante)"
                        >
                          {{ formatComprobanteNumber(movimiento.comprobante) }}
                        </div>
                        <span
                          v-else
                          class="service-doc-code-muted"
                        >
                          {{ formatComprobanteNumber(movimiento.comprobante) }}
                        </span>
                        <span
                          v-if="movimiento.comprobante.work_order_number"
                          class="text-caption text-medium-emphasis font-mono"
                          style="font-size: 0.7rem;"
                        >
                          OT: {{ formatShortSequenceNumber(movimiento.comprobante.work_order_number, null, '-') }}
                        </span>
                        <span
                          v-else-if="movimiento.comprobante.voucher"
                          class="text-caption text-medium-emphasis font-mono"
                          style="font-size: 0.7rem;"
                        >
                          Comp: {{ movimiento.comprobante.voucher }}
                        </span>
                      </div>
                    </div>
                    <span
                      v-else
                      class="text-disabled text-caption"
                    >—</span>
                  </td>

                  <td>
                    <div
                      class="status-pill-clean"
                      :class="getConceptoPillClass(movimiento.concepto_tipo)"
                    >
                      <VIcon
                        :icon="getConceptoIcon(movimiento.concepto_tipo)"
                        size="12"
                      />
                      <span>{{ getConceptoLabel(movimiento.concepto_tipo) }}</span>
                    </div>
                  </td>

                  <!-- REFERENCIA Y DETALLES -->
                  <td>
                    <div class="text-body-2 font-weight-medium text-high-emphasis">
                      {{ movimiento.descripcion || 'Sin descripción' }}
                    </div>
                    <div
                      v-if="movimiento.sku || (movimiento.producto && movimiento.producto.sku) || movimiento.codigo_aux"
                      class="d-flex align-center gap-1 mt-1"
                    >
                      <div
                        class="status-pill-clean status-primary"
                        style="font-size: 0.68rem !important; padding: 2px 8px !important;"
                      >
                        <span class="status-dot" />
                        <span>COD: {{ movimiento.sku || movimiento.producto?.sku || movimiento.codigo_aux }}</span>
                      </div>
                    </div>
                    <div
                      v-if="movimiento.account"
                      class="text-caption text-medium-emphasis d-flex align-center mt-1"
                    >
                      <VIcon
                        icon="ri-bank-card-line"
                        size="x-small"
                        class="me-1"
                      />
                      {{ movimiento.account.name }}
                    </div>
                  </td>

                  <!-- CANTIDAD FÍSICA -->
                  <td
                    v-if="group.isProduct"
                    class="text-center"
                  >
                    <div
                      v-if="movimiento.cantidad_movida"
                      class="status-pill-clean"
                      :class="isStockEntry(movimiento) ? 'status-paid' : 'status-pending'"
                    >
                      <span class="status-dot" />
                      <span>{{ isStockEntry(movimiento) ? '+' : '-' }}{{ formatQuantity(movimiento.cantidad_movida) }}</span>
                    </div>
                    <span
                      v-else
                      class="text-grey"
                    >-</span>
                  </td>

                  <!-- FLUJO FINANCIERO: ENTRADA -->
                  <td class="text-right flow-in-cell">
                    <span
                      v-if="movimiento.movimiento_tipo === 'entrada'"
                      class="font-weight-bold text-success"
                    >
                      +{{ formatCurrency(movimiento.monto_financiero) }}
                    </span>
                    <span
                      v-else
                      class="text-grey-lighten-2"
                    >-</span>
                  </td>

                  <!-- FLUJO FINANCIERO: SALIDA -->
                  <td class="text-right flow-out-cell">
                    <span
                      v-if="movimiento.movimiento_tipo === 'salida'"
                      class="font-weight-bold text-error"
                    >
                      -{{ formatCurrency(movimiento.monto_financiero) }}
                    </span>
                    <span
                      v-else
                      class="text-grey-lighten-2"
                    >-</span>
                  </td>
                </tr>
              </tbody>
            </VTable>
          </div>
        </VCard>
      </div>
    </div>

    <!-- Paginación -->
    <VCard
      v-if="totalItems > 0"
      class="mt-4 rounded-lg border-light border elevation-0 pa-4 bg-surface"
    >
      <div class="d-flex flex-column flex-sm-row align-center justify-space-between gap-3 w-100 text-center text-sm-start">
        <div class="text-body-2 text-medium-emphasis">
          Mostrando <strong class="text-high-emphasis">{{ totalItems > 0 ? `${(currentPage - 1) * perPage + 1}–${Math.min(currentPage * perPage, totalItems)}` : 0 }}</strong> de
          <strong class="text-high-emphasis">{{ totalItems }}</strong> movimientos
        </div>
        <VPagination
          :model-value="currentPage"
          :length="totalPages"
          :disabled="isTableLoading"
          rounded="circle"
          active-color="primary"
          density="comfortable"
          :total-visible="$vuetify.display.xs ? 4 : 7"
          :size="$vuetify.display.xs ? 'small' : 'default'"
          class="my-0"
          @update:model-value="onPageChange"
        />
      </div>
    </VCard>
  </div>
</template>
