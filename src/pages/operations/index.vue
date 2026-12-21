<script setup>
import { ref, onMounted, onUnmounted, onActivated, computed, watch, nextTick } from 'vue'
import { useLoaderStore } from '@/stores/loader'
import { useGlobalToast } from '@/composables/useGlobalToast'
import { $api } from '@/utils/api'
import { useRouter } from 'vue-router'
import TransferDialog from '@/components/inventory/finances-records/TransferDialog.vue'
import AporteCreateDialog from '@/components/inventory/aportes/AporteCreateDialog.vue'
import MovementReceiptNoteDialog from '@/components/inventory/finances-records/MovementReceiptNoteDialog.vue'
import SaleViewDialog from '@/components/inventory/sales/SaleViewDialog.vue'
import InvoiceShowDialog from '@/components/inventory/invoices/InvoiceShowDialog.vue'
import WorkOrderViewDialog from '@/components/dialogs/WorkOrderViewDialog.vue'
import { usePermissions } from '@/composables/usePermissions'

// --- Router y Seguridad ---
const router = useRouter()
const loader = useLoaderStore()
const { showNotification } = useGlobalToast()
const { can } = usePermissions()

const canAccessOperations = computed(() => {
  return can('list_transaction')
})

// --- Estado de Diálogos Especializados ---
const isSaleViewDialogVisible = ref(false)
const selectedSaleData = ref(null)

const isInvoiceShowDialogVisible = ref(false)
const selectedInvoice = ref(null)

const isWorkOrderDialogVisible = ref(false)
const selectedWorkOrderId = ref(null)

const openSaleView = async saleOrId => {
  try {
    const saleId = typeof saleOrId === 'object' && saleOrId !== null ? saleOrId.id : saleOrId
    const res = await $api(`sales/${saleId}`)
    selectedSaleData.value = res.data || res
    isSaleViewDialogVisible.value = true
  } catch (e) {
    console.error('Error al abrir detalle de venta:', e)
    showNotification('No se pudo cargar la venta completa', 'error')
  }
}

const openInvoiceView = invoiceOrId => {
  const inv = typeof invoiceOrId === 'object' && invoiceOrId !== null ? invoiceOrId : { id: invoiceOrId }
  selectedInvoice.value = inv
  isInvoiceShowDialogVisible.value = true
}

const openWorkOrderView = woOrId => {
  selectedWorkOrderId.value = typeof woOrId === 'object' && woOrId !== null ? woOrId.id : woOrId
  isWorkOrderDialogVisible.value = true
}

// --- Estado del Componente ---
const recentMovements = ref([]) // Datos agrupados para el template
const rawMovementsList = ref([]) // Datos planos de movimientos
const rawTransfersList = ref([]) // Datos planos de transferencias
const accounts = ref([]) // Cuentas bancarias del sistema
const loading = ref(true)
const isTransferDialogVisible = ref(false)
const isAporteDialogVisible = ref(false)
const isReceiptNoteDialogVisible = ref(false)
const selectedMovementForReceipt = ref(null)
const pdfLoading = ref(false)

const openMovementReceipt = movement => {
  selectedMovementForReceipt.value = movement.rawMovement || movement
  isReceiptNoteDialogVisible.value = true
}

// Color del VChip según el tipo de valor del movimiento (ingreso: success, egreso: error, transferencia: info)
const getMovementChipColor = type => {
  if (type === 'transfer' || type === 'internal_transfer') return 'info'
  if (type === 'income' || type === 0 || type === '0') return 'success'
  if (type === 'expense' || type === 1 || type === '1') return 'error'
  return 'secondary'
}

// Filtros de movimientos y estado de paginación
const movementFilter = ref('all') // 'all' | 'income' | 'expense' | 'transfer'
const movementSearch = ref('')
const selectedMonth = ref('all') // 'all' o 'YYYY-MM' (ej. '2026-11')
const currentPage = ref(1)
const itemsPerPage = 15
const movementsLoading = ref(false)
const loadingMore = ref(false)
const hasMore = ref(false)
const infiniteScrollSentinel = ref(null)
let scrollObserver = null
let searchDebounceTimeout = null
const backendAvailableMonths = ref([])
const serverPagination = ref({
  total: 0,
  per_page: 15,
  current_page: 1,
  last_page: 1,
  has_more: false,
  is_paginated: true,
  matches_other_months: 0,
  matches_other_types: 0,
})
const autoExpandedMonthNotice = ref('')

// Órdenes de trabajo
const workOrdersStats = ref({
  in_progress: 0,
  ready_to_invoice: 0,
  total_month: 0,
})

const activeWorkOrders = ref([])
const workOrderFilter = ref('all') // 'all' | 'in_progress' | 'ready'

const financialSummary = ref({
  monthlyIncome: 0,
  monthlyExpense: 0,
  currentBalance: 0,
  incomeCount: 0,
  expenseCount: 0,
  lastTransfer: { amount: 0, from: 'N/A', to: 'N/A', date: '-' },
  alerts: [],
})

// Clasificar método de pago con banco específico
const getPaymentMethodInfo = (movement, accountsList = []) => {
  const rawMethod = (
    movement.method ||
    movement.payment_method ||
    movement.metodo_pago ||
    movement.movable?.metodo_pago ||
    movement.movable?.payment_method ||
    movement.metadata?.metodo ||
    movement.metadata?.payment_method ||
    ''
  ).toString().toUpperCase()

  let accountId = movement.account_id
  if (movement.payment_distributions && movement.payment_distributions.length > 0) {
    accountId = movement.payment_distributions[0].account_id || movement.payment_distributions[0].account || accountId
  }

  let targetAccount = null
  if (accountId && accountsList.length > 0) {
    targetAccount = accountsList.find(acc => String(acc.id) === String(accountId))
  }

  const accName = (targetAccount?.name || movement.account_name || movement.account_label || '').toLowerCase()
  const bankName = (targetAccount?.bank_name || '').toLowerCase()

  if (targetAccount?.type === 'cash' || targetAccount?.code === 'CAJA_CHICA' || accName.includes('caja chica') || accName.includes('caja (efectivo)') || rawMethod === 'CASH' || rawMethod === 'EFECTIVO') {
    return { type: 'EFECTIVO', label: 'Efectivo', icon: 'ri-bill-line', badgeClass: 'method-badge-cash' }
  }

  if (accName.includes('pichincha') || bankName.includes('pichincha') || rawMethod.includes('PICHINCHA')) {
    return { type: 'PICHINCHA', label: 'B. Pichincha', icon: 'ri-bank-line', badgeClass: 'method-badge-pichincha' }
  }

  if (accName.includes('guayaquil') || bankName.includes('guayaquil') || rawMethod.includes('GUAYAQUIL')) {
    return { type: 'GUAYAQUIL', label: 'B. Guayaquil', icon: 'ri-bank-line', badgeClass: 'method-badge-guayaquil' }
  }

  if (rawMethod.includes('TRANS') || rawMethod.includes('BANCO') || rawMethod.includes('DEPOSITO') || (targetAccount && targetAccount.type === 'bank')) {
    return { type: 'TRANSFERENCIA', label: 'Transferencia', icon: 'ri-arrow-left-right-line', badgeClass: 'method-badge-transfer' }
  }

  return { type: 'EFECTIVO', label: 'Efectivo', icon: 'ri-bill-line', badgeClass: 'method-badge-cash' }
}

// Extraer OT, Vehículo y Cliente asociados al movimiento
const extractWorkOrderAndVehicle = m => {
  let workOrderNumber = null
  let workOrderId = null
  let licensePlate = null
  let clientName = null

  // Desde movable (Sale, PaymentDistribution, WorkOrder, etc.)
  if (m.movable) {
    if (m.movable_type?.includes('WorkOrder')) {
      workOrderNumber = workOrderNumber || m.movable.number || m.movable.work_order_number
      workOrderId = workOrderId || m.movable.id || m.movable.work_order_id
      if (m.movable.vehicle?.license_plate) {
        licensePlate = licensePlate || m.movable.vehicle.license_plate
      }
      if (m.movable.client) {
        clientName = clientName || m.movable.client.full_name || `${m.movable.client.name || ''} ${m.movable.client.surname || ''}`.trim()
      }
    }
    if (m.movable.work_order_number) workOrderNumber = workOrderNumber || m.movable.work_order_number
    if (m.movable.work_order_id) workOrderId = workOrderId || m.movable.work_order_id
    if (m.movable.workOrder) {
      workOrderNumber = workOrderNumber || m.movable.workOrder.number
      workOrderId = workOrderId || m.movable.workOrder.id
      if (m.movable.workOrder.vehicle?.license_plate) {
        licensePlate = m.movable.workOrder.vehicle.license_plate
      }
      if (m.movable.workOrder.client) {
        clientName = clientName || m.movable.workOrder.client.full_name || `${m.movable.workOrder.client.name || ''} ${m.movable.workOrder.client.surname || ''}`.trim()
      }
    }

    if (!licensePlate && m.movable.vehicle?.license_plate) {
      licensePlate = m.movable.vehicle.license_plate
    }

    if (m.movable.client) {
      clientName = clientName || m.movable.client.full_name || `${m.movable.client.name || ''} ${m.movable.client.surname || ''}`.trim()
    }

    // Si es PaymentDistribution o FinanceRecord
    if (m.movable.finance_record) {
      if (m.movable.finance_record.work_order_number) {
        workOrderNumber = workOrderNumber || m.movable.finance_record.work_order_number
      }
      if (m.movable.finance_record.client_name) {
        clientName = clientName || m.movable.finance_record.client_name
      }
    }
  }

  // Desde objeto directo
  if (m.client) {
    clientName = clientName || m.client.full_name || `${m.client.name || ''} ${m.client.surname || ''}`.trim()
  }
  if (m.client_name) {
    clientName = clientName || m.client_name
  }

  // Desde metadata
  if (m.metadata) {
    if (!workOrderNumber && (m.metadata.work_order_number || m.metadata.work_order || m.metadata.ot)) {
      workOrderNumber = m.metadata.work_order_number || m.metadata.work_order || m.metadata.ot
    }
    if (!licensePlate && (m.metadata.license_plate || m.metadata.placa)) {
      licensePlate = m.metadata.license_plate || m.metadata.placa
    }
    if (!clientName && (m.metadata.client_name || m.metadata.client || m.metadata.cliente)) {
      clientName = m.metadata.client_name || m.metadata.client || m.metadata.cliente
    }
  }

  // Si es Aporte de socio, asignar el nombre del socio como titular
  if (!clientName) {
    if (m.metadata?.partner_name) {
      clientName = m.metadata.partner_name
    } else if (m.movable?.partner?.name) {
      clientName = m.movable.partner.name
    } else if (m.movable?.partner_nombre) {
      clientName = m.movable.partner_nombre
    }
  }

  // Si el número de OT no tiene prefijo "OT-", formatearlo
  if (workOrderNumber && !String(workOrderNumber).toUpperCase().startsWith('OT')) {
    workOrderNumber = `OT-${workOrderNumber}`
  }

  return { workOrderNumber, workOrderId, licensePlate, clientName }
}

// Agrupar movimientos por fecha
const groupMovementsByDate = movements => {
  if (!movements || !Array.isArray(movements)) return []

  const groups = {}

  movements.forEach(m => {
    const rawDate = m.entry_date || 'Sin fecha'
    const dateKey = rawDate !== 'Sin fecha' ? rawDate.split('T')[0] : 'Sin fecha'

    if (!groups[dateKey]) {
      let displayDate = 'Sin fecha'
      if (rawDate !== 'Sin fecha') {
        displayDate = new Intl.DateTimeFormat('es-EC', {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          year: 'numeric',
          timeZone: 'UTC',
        }).format(new Date(rawDate))

        displayDate = displayDate.charAt(0).toUpperCase() + displayDate.slice(1)
      }
      groups[dateKey] = {
        dateKey,
        date: displayDate,
        totalIncome: 0,
        totalExpense: 0,
        movements: [],
      }
    }

    let finalDesc = m.description || m.movable?.descripcion || 'Movimiento General'
    if (finalDesc.trim().endsWith(':') && m.movable?.descripcion) {
      finalDesc = `${finalDesc.trim()} ${m.movable.descripcion}`
    }

    let moduleName = 'General'
    if (m.type === 'transfer' || m.movable_type?.includes('Transfer') || m.movable_type?.includes('InternalTransfer')) {
      moduleName = 'Internal transfer'
    } else if (m.movable_type) {
      const type = m.movable_type.split('\\').pop()

      const typeMap = {
        'AporteCapital': 'Aporte Socio',
        'EmployeeExpense': 'Gasto Personal',
        'EmployeePayment': 'Nómina',
        'EmployeeAdvance': 'Adelanto',
        'PaymentDistribution': 'Egreso / Pago',
        'Income': 'Ingreso',
        'Expense': 'Egreso',
        'FinanceRecord': 'Registro Financiero',
        'Sale': 'Venta',
        'Purchase': 'Compra',
        'WorkOrder': 'Anticipo OT',
        'WorkOrderAdvance': 'Anticipo OT',
      }

      moduleName = typeMap[type] || type.replace(/([A-Z])/g, ' $1').trim()
    } else if (m.type === 'income') {
      moduleName = 'Ingreso'
    } else if (m.type === 'expense') {
      moduleName = 'Egreso'
    }

    const methodInfo = getPaymentMethodInfo(m, accounts.value)
    const { workOrderNumber, workOrderId, licensePlate, clientName } = extractWorkOrderAndVehicle(m)
    const amountVal = parseFloat(m.amount || 0)

    // Limpieza y formateo del título principal y subtítulo
    let displayTitle = finalDesc

    // Detección de Abono / Anticipo OT
    const isAdvanceMov = m.movable_type?.includes('WorkOrder') || m.metadata?.type === 'work_order_advance' || /(?:abono|anticipo)\s*ot/i.test(finalDesc)

    if (isAdvanceMov) {
      moduleName = 'Anticipo OT'
      const otNum = m.metadata?.work_order_number || m.movable?.number || workOrderNumber || ''
      const cleanOtNum = otNum ? String(otNum).replace(/^OT-?/i, '') : ''
      displayTitle = cleanOtNum ? `Anticipo OT #${cleanOtNum}` : (m.metadata?.receipt_number || 'Anticipo de Orden')
    } else {
      // Regex para detectar ventas, facturas, notas de venta, cotizaciones
      const saleMatch = finalDesc.match(/(?:Venta:\s*)?(invoice|factura|nota_venta|sale_note|nota\s*de\s*venta|sale|quote|cotizacion|cotización)\s*[-–#:\s]*(\d+)/i)
      if (saleMatch) {
        const docType = (saleMatch[1] || '').toLowerCase().replace(/[\s_]/g, '')
        const docNum = saleMatch[2]
        let label = 'Venta'
        if (docType === 'invoice' || docType === 'factura') {
          label = 'Factura'
        } else if (docType === 'quote' || docType.includes('cotiz')) {
          label = 'Cotización'
        } else if (docType.includes('note') || docType.includes('notadeventa') || docType === 'notaventa') {
          label = 'Nota de Venta'
        }

        displayTitle = `${label} #${docNum}`
      } else if (finalDesc.toLowerCase().startsWith('venta:')) {
        displayTitle = finalDesc.replace(/Venta:\s*/i, '').replace(/-\s*(Transferencia|Efectivo|Transfer|Cash)/gi, '').trim()
      } else if (finalDesc.toLowerCase().startsWith('pago por compra a proveedor')) {
        displayTitle = finalDesc.replace(/Pago por Compra a Proveedor/i, 'Compra:').trim()
      }
    }

    // Detección de cobro de saldo restante de una venta con anticipo previo
    let isAdvanceBalance = false
    let totalAdvancesAmount = 0
    let totalSaleAmount = 0

    if (m.metadata?.is_balance || /saldo\s*tras\s*anticipo/i.test(finalDesc)) {
      isAdvanceBalance = true
      totalAdvancesAmount = Number(m.metadata?.total_advances) || parseFloat(finalDesc.match(/anticipo\s*(?:previo\s*de\s*)?\$?([0-9.]+)/i)?.[1] || 0)
      totalSaleAmount = Number(m.metadata?.total_sale) || (amountVal + totalAdvancesAmount)
    }

    if (m.type === 'income') {
      groups[dateKey].totalIncome += amountVal
    } else if (m.type === 'expense') {
      groups[dateKey].totalExpense += amountVal
    }

    const attachmentsCount = (
      m.attachments?.length ||
      m.resolved_attachments?.length ||
      m.movable?.attachments?.length ||
      m.movable?.finance_record?.attachments?.length ||
      0
    )

    groups[dateKey].movements.push({
      ...m,
      id: m.id,
      type: m.type, // 'income' | 'expense' | 'transfer'
      description: finalDesc,
      displayTitle: displayTitle,
      module: moduleName,
      isAdvanceBalance: isAdvanceBalance,
      totalAdvancesAmount: totalAdvancesAmount,
      totalSaleAmount: totalSaleAmount,
      is_mixed_payment: Boolean(m.is_mixed_payment && Array.isArray(m.payment_breakdown) && m.payment_breakdown.length > 1),
      accounts_count: m.accounts_count || (Array.isArray(m.payment_breakdown) ? m.payment_breakdown.length : 1),
      payment_breakdown: Array.isArray(m.payment_breakdown) ? m.payment_breakdown : [],
      methodInfo: methodInfo,
      workOrderNumber: workOrderNumber,
      workOrderId: workOrderId,
      licensePlate: licensePlate,
      clientName: clientName,
      entry_date: m.entry_date || m.created_at,
      time: m.created_at ? new Date(m.created_at).toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit' }) : '--:--',
      amount: amountVal,
      attachmentsCount: attachmentsCount,
      rawMovement: m,
    })
  })

  return Object.values(groups).sort((a, b) => {
    if (a.dateKey === 'Sin fecha') return 1
    if (b.dateKey === 'Sin fecha') return -1

    return new Date(b.dateKey) - new Date(a.dateKey)
  })
}

// Nombres de los meses en español
const monthNames = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
]

// Extraer año-mes seguro 'YYYY-MM'
const getMovementYearMonth = m => {
  const rawDate = m.entry_date || m.created_at
  if (!rawDate || rawDate === 'Sin fecha') return null
  const str = String(rawDate).split('T')[0].split(' ')[0]
  if (/^\d{4}-\d{2}/.test(str)) {
    return str.substring(0, 7)
  }
  return null
}

// Lista de meses disponibles para el selector VSelect (obtenida desde la BD y movimientos)
const availableMonths = computed(() => {
  const monthsSet = new Set(backendAvailableMonths.value)

  rawMovementsList.value.forEach(m => {
    const ym = getMovementYearMonth(m)
    if (ym) {
      monthsSet.add(ym)
    }
  })

  // Asegurar al menos el mes actual si la lista está cargada
  const now = new Date()
  const currentYM = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  monthsSet.add(currentYM)

  const sorted = Array.from(monthsSet).sort().reverse()

  const list = sorted.map(ym => {
    const [year, month] = ym.split('-')
    const monthIndex = parseInt(month, 10) - 1
    const monthName = monthNames[monthIndex] || month
    return {
      title: `${monthName} ${year}`,
      value: ym,
    }
  })

  return [
    { title: 'Todos los meses', value: 'all' },
    ...list,
  ]
})

const selectedMonthLabel = computed(() => {
  const found = availableMonths.value.find(item => item.value === selectedMonth.value)
  return found ? found.title : selectedMonth.value
})

// Todos los movimientos ya procesados de forma plana
const allProcessedMovements = computed(() => {
  return recentMovements.value.flatMap(group => group.movements)
})

// Total de registros calculado desde el backend
const totalFilteredCount = computed(() => {
  if (serverPagination.value.total !== undefined && serverPagination.value.total !== null) {
    return serverPagination.value.total
  }
  return rawMovementsList.value.length
})

// Configuración de IntersectionObserver para Scroll Infinito
const setupIntersectionObserver = () => {
  if (scrollObserver) {
    scrollObserver.disconnect()
    scrollObserver = null
  }
  if (typeof IntersectionObserver === 'undefined') return

  scrollObserver = new IntersectionObserver(
    entries => {
      const entry = entries[0]
      if (entry && entry.isIntersecting) {
        if (!loading.value && !movementsLoading.value && !loadingMore.value && hasMore.value) {
          loadMoreMovements()
        }
      }
    },
    {
      root: null,
      rootMargin: '300px',
      threshold: 0.05,
    }
  )

  if (infiniteScrollSentinel.value) {
    scrollObserver.observe(infiniteScrollSentinel.value)
  }
}

// Fallback por evento de scroll en ventana
const handleWindowScroll = () => {
  if (loading.value || movementsLoading.value || loadingMore.value || !hasMore.value) return
  const scrollY = window.scrollY || document.documentElement.scrollTop
  const windowHeight = window.innerHeight
  const docHeight = document.documentElement.scrollHeight
  if (scrollY + windowHeight >= docHeight - 350) {
    loadMoreMovements()
  }
}

// Cargar movimientos desde el backend con soporte de Scroll Infinito
const fetchMovements = async (reset = true) => {
  if (reset) {
    currentPage.value = 1
    movementsLoading.value = true
  } else {
    loadingMore.value = true
  }

  try {
    const params = {
      month: selectedMonth.value,
      type: movementFilter.value,
      search: movementSearch.value,
      page: currentPage.value,
      per_page: itemsPerPage,
      only_movements: 1,
    }

    const response = await $api('/dashboard-financiero', { params })

    if (response.available_months && Array.isArray(response.available_months)) {
      backendAvailableMonths.value = response.available_months
    }

    if (response.pagination) {
      serverPagination.value = response.pagination
      hasMore.value = Boolean(response.pagination.has_more)

      // Si buscó algo específico en un mes concreto sin resultados pero SÍ existen en otros meses, ampliar a Todos los meses automáticamente
      if (
        reset &&
        movementSearch.value &&
        movementSearch.value.trim() !== '' &&
        selectedMonth.value !== 'all' &&
        (response.pagination.total || 0) === 0 &&
        (response.pagination.matches_other_months || 0) > 0
      ) {
        const previousLabel = selectedMonthLabel.value
        autoExpandedMonthNotice.value = `No hubo coincidencias en ${previousLabel}; mostrando ${response.pagination.matches_other_months} resultado(s) encontrados en Todos los meses.`
        selectedMonth.value = 'all'

        return
      }
    }

    const newItems = response.movements || []

    if (reset) {
      rawMovementsList.value = newItems
    } else {
      const existingIds = new Set(rawMovementsList.value.map(m => m.id))
      const uniqueNew = newItems.filter(m => !existingIds.has(m.id))
      rawMovementsList.value = [...rawMovementsList.value, ...uniqueNew]
    }

    recentMovements.value = groupMovementsByDate(rawMovementsList.value)
    nextTick(() => setupIntersectionObserver())
  } catch (error) {
    console.error('Error al actualizar movimientos desde el backend:', error)
  } finally {
    movementsLoading.value = false
    loadingMore.value = false
  }
}

const loadMoreMovements = async () => {
  if (loading.value || movementsLoading.value || loadingMore.value || !hasMore.value) {
    return
  }
  currentPage.value++
  await fetchMovements(false)
}

const resetFilters = () => {
  autoExpandedMonthNotice.value = ''
  movementFilter.value = 'all'
  movementSearch.value = ''
  selectedMonth.value = 'all'
  fetchMovements(true)
}

watch(selectedMonth, newVal => {
  if (newVal !== 'all') {
    autoExpandedMonthNotice.value = ''
  }
  fetchMovements(true)
})

watch(movementFilter, () => {
  fetchMovements(true)
})

watch(movementSearch, () => {
  autoExpandedMonthNotice.value = ''
  if (searchDebounceTimeout) clearTimeout(searchDebounceTimeout)
  searchDebounceTimeout = setTimeout(() => {
    fetchMovements(true)
  }, 350)
})

// Movimientos agrupados para la vista en template
const filteredGroupedMovements = computed(() => {
  return recentMovements.value
})

// Cargar datos
const dashboardOptions = async (silent = false) => {
  if (silent !== true || recentMovements.value.length === 0) {
    loading.value = true
  }
  try {
    const params = {
      month: selectedMonth.value,
      type: movementFilter.value,
      search: movementSearch.value,
      page: currentPage.value,
      per_page: itemsPerPage,
    }

    const [response, accountsRes] = await Promise.all([
      $api('/dashboard-financiero', { params }),
      $api('accounts').catch(() => []),
    ])

    if (accountsRes && Array.isArray(accountsRes)) {
      accounts.value = accountsRes
    } else if (response.accountsSummary && Array.isArray(response.accountsSummary)) {
      accounts.value = response.accountsSummary
    }

    if (response.available_months && Array.isArray(response.available_months)) {
      backendAvailableMonths.value = response.available_months
    }

    if (response.pagination) {
      serverPagination.value = response.pagination
    }

    if (response.summary) {
      financialSummary.value = {
        ...financialSummary.value,
        monthlyIncome: response.summary.monthlyIncome || 0,
        monthlyExpense: response.summary.monthlyExpense || 0,
        currentBalance: response.summary.currentBalance || 0,
        incomeCount: response.summary.incomeCount || 0,
        expenseCount: response.summary.expenseCount || 0,
      }
    }

    if (response.workOrdersStats) {
      workOrdersStats.value = response.workOrdersStats
    }

    if (response.activeWorkOrders) {
      activeWorkOrders.value = response.activeWorkOrders
    }

    rawMovementsList.value = response.movements || []
    recentMovements.value = groupMovementsByDate(response.movements)
    if (response.pagination) {
      serverPagination.value = response.pagination
      hasMore.value = Boolean(response.pagination.has_more)

      // Si buscó algo específico en un mes concreto sin resultados pero SÍ existen en otros meses, ampliar a Todos los meses automáticamente
      if (
        reset &&
        movementSearch.value &&
        movementSearch.value.trim() !== '' &&
        selectedMonth.value !== 'all' &&
        (response.pagination.total || 0) === 0 &&
        (response.pagination.matches_other_months || 0) > 0
      ) {
        const previousLabel = selectedMonthLabel.value
        autoExpandedMonthNotice.value = `No hubo coincidencias en ${previousLabel}; mostrando ${response.pagination.matches_other_months} resultado(s) encontrados en Todos los meses.`
        selectedMonth.value = 'all'

        return
      }
    }
    nextTick(() => setupIntersectionObserver())

    try {
      const transfersResponse = await $api('transfers')
      let dataArray = []
      if (transfersResponse.data) {
        dataArray = transfersResponse.data
      } else if (Array.isArray(transfersResponse)) {
        dataArray = transfersResponse
      }

      const flatTransfers = []

      dataArray.forEach(group => {
        const items = group.transfers || [group]

        items.forEach(t => flatTransfers.push(t))
      })

      rawTransfersList.value = flatTransfers

      if (flatTransfers.length > 0) {
        const lastTransferObj = flatTransfers[0]
        const tDate = (lastTransferObj.transfer_date || lastTransferObj.created_at || '').split('T')[0]

        financialSummary.value = {
          ...financialSummary.value,
          lastTransfer: {
            amount: parseFloat(lastTransferObj.amount || 0),
            date: tDate || '-',
          },
        }
      }
    } catch (e) {
      console.warn('No se pudieron cargar las transferencias', e)
    }

  } catch (error) {
    console.error('Error al cargar datos del dashboard:', error)
  } finally {
    loading.value = false
  }
}

// Formatear moneda
const formatCurrency = value => {
  return new Intl.NumberFormat('es-EC', {
    style: 'currency',
    currency: 'USD',
  }).format(value || 0)
}

// Helper de estados de OT
const getWorkOrderStatusProps = status => {
  switch (status) {
    case 'ready':
    case 'delivered':
      return { label: 'Listo p/ Facturar', colorClass: 'status-paid', dotColor: '#10b981', icon: 'ri-checkbox-circle-line' }
    case 'in_progress':
      return { label: 'En Progreso', colorClass: 'status-partial', dotColor: '#f59e0b', icon: 'ri-tools-line' }
    case 'received':
    case 'diagnosis':
      return { label: 'Recibido', colorClass: 'status-transfer', dotColor: '#3b82f6', icon: 'ri-file-list-3-line' }
    default:
      return { label: status || 'Borrador', colorClass: 'status-canceled', dotColor: '#94a3b8', icon: 'ri-draft-line' }
  }
}

// OTs filtradas para el widget
const filteredActiveWorkOrders = computed(() => {
  if (workOrderFilter.value === 'in_progress') {
    return activeWorkOrders.value.filter(wo => ['received', 'in_progress', 'diagnosis'].includes(wo.status))
  }
  if (workOrderFilter.value === 'ready') {
    return activeWorkOrders.value.filter(wo => ['ready', 'delivered'].includes(wo.status))
  }

  return activeWorkOrders.value
})

// Generar PDF del backend
const generatePDF = async () => {
  pdfLoading.value = true
  try {
    const todayISO = new Date().toISOString().split('T')[0]

    const params = {
      group_by_type: true,
      separate_sections: true,
      include_transfers: true,
      include_incomes: true,
      include_expenses: true,
    }

    if (selectedMonth.value && selectedMonth.value !== 'all') {
      params.month = selectedMonth.value
    }

    let response
    try {
      response = await $api('financial-movements/pdf', {
        method: 'POST',
        body: params,
        responseType: 'blob',
      })
    } catch (postErr) {
      response = await $api('financial-movements/pdf', {
        method: 'GET',
        params: params,
        responseType: 'blob',
      })
    }

    const blob = new Blob([response], { type: 'application/pdf' })
    const url = window.URL.createObjectURL(blob)
    const a = document.createElement('a')

    a.href = url
    a.download = `Reporte_Operaciones_${todayISO}.pdf`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    window.URL.revokeObjectURL(url)

    showNotification('Reporte PDF generado exitosamente', 'success')
  } catch (error) {
    console.error('Error al generar PDF en el backend:', error)
    showNotification('Error al solicitar el reporte PDF.', 'error')
  } finally {
    pdfLoading.value = false
  }
}

let isFirstActivation = true

onMounted(() => {
  dashboardOptions()
  if (typeof window !== 'undefined') {
    window.addEventListener('scroll', handleWindowScroll, { passive: true })
  }
})

onActivated(() => {
  if (isFirstActivation) {
    isFirstActivation = false

    return
  }
  dashboardOptions(true)
})

onUnmounted(() => {
  if (scrollObserver) {
    scrollObserver.disconnect()
    scrollObserver = null
  }
  if (typeof window !== 'undefined') {
    window.removeEventListener('scroll', handleWindowScroll)
  }
})
</script>

<template>
  <div class="pa-4 pa-sm-6 operations-dashboard-page">
    <!-- Pantalla de Bloqueo -->
    <div v-if="!canAccessOperations" class="d-flex justify-center align-center" style="height: 400px">
      <VCard class="pa-6 text-center" elevation="4" rounded="xl">
        <VIcon size="64" color="error" class="mb-4">
          ri-lock-line
        </VIcon>
        <h3 class="text-h5 mb-2">
          Acceso Restringido
        </h3>
        <p class="text-medium-emphasis">
          No tienes permisos para acceder a la gestión de operaciones.
        </p>
        <VBtn color="primary" class="mt-4" @click="router.push('/dashboard')">
          Volver al Dashboard
        </VBtn>
      </VCard>
    </div>

    <!-- Dashboard Principal -->
    <div v-else>
      <!-- Encabezado Estándar de Operaciones -->
      <div class="d-flex align-center justify-space-between flex-wrap mb-4 mb-md-6 gap-3">
        <div>
          <h1 class="text-h5 text-sm-h4 font-weight-bold mb-1 d-flex align-center">
            <VAvatar size="40" color="primary" variant="tonal" rounded="lg" class="me-3">
              <VIcon icon="ri-exchange-funds-line" size="24" />
            </VAvatar>
            Gestión de Operaciones
          </h1>
          <p class="text-medium-emphasis mb-0 text-body-2">
            Flujo financiero, movimientos diarios y control operativo
          </p>
        </div>
      </div>

      <!-- Tarjetas de Métricas Principales (KPI Cards) -->
      <VRow class="mb-5 d-none d-sm-flex">
        <!-- Ingresos del Mes -->
        <VCol cols="12" sm="6" lg="3">
          <VCard class="kpi-metric-card kpi-income border elevation-0 rounded-2xl h-100">
            <div class="pa-4 d-flex flex-column justify-space-between h-100">
              <div class="d-flex align-center justify-space-between mb-3">
                <span class="kpi-label">Ingresos del Mes</span>
                <div class="kpi-icon-badge kpi-icon-income">
                  <VIcon icon="ri-arrow-down-circle-line" size="22" />
                </div>
              </div>
              <div>
                <div class="kpi-value text-emerald">
                  {{ formatCurrency(financialSummary.monthlyIncome) }}
                </div>
                <div class="d-flex align-center gap-1 mt-1 text-caption text-slate-500 font-weight-medium">
                  <VIcon icon="ri-file-list-line" size="13" />
                  <span>{{ financialSummary.incomeCount }} movimientos registrados</span>
                </div>
              </div>
            </div>
          </VCard>
        </VCol>

        <!-- Egresos del Mes -->
        <VCol cols="12" sm="6" lg="3">
          <VCard class="kpi-metric-card kpi-expense border elevation-0 rounded-2xl h-100">
            <div class="pa-4 d-flex flex-column justify-space-between h-100">
              <div class="d-flex align-center justify-space-between mb-3">
                <span class="kpi-label">Egresos del Mes</span>
                <div class="kpi-icon-badge kpi-icon-expense">
                  <VIcon icon="ri-arrow-up-circle-line" size="22" />
                </div>
              </div>
              <div>
                <div class="kpi-value text-rose">
                  {{ formatCurrency(financialSummary.monthlyExpense) }}
                </div>
                <div class="d-flex align-center gap-1 mt-1 text-caption text-slate-500 font-weight-medium">
                  <VIcon icon="ri-file-list-line" size="13" />
                  <span>{{ financialSummary.expenseCount }} movimientos registrados</span>
                </div>
              </div>
            </div>
          </VCard>
        </VCol>

        <!-- Balance Neto Actual -->
        <VCol cols="12" sm="6" lg="3">
          <VCard class="kpi-metric-card kpi-balance border elevation-0 rounded-2xl h-100">
            <div class="pa-4 d-flex flex-column justify-space-between h-100">
              <div class="d-flex align-center justify-space-between mb-3">
                <span class="kpi-label">Balance Neto Actual</span>
                <div class="kpi-icon-badge kpi-icon-balance">
                  <VIcon icon="ri-wallet-3-line" size="22" />
                </div>
              </div>
              <div>
                <div class="kpi-value" :class="financialSummary.currentBalance >= 0 ? 'text-primary' : 'text-rose'">
                  {{ formatCurrency(financialSummary.currentBalance) }}
                </div>
                <div class="d-flex align-center gap-1 mt-1 text-caption text-slate-500 font-weight-medium">
                  <VIcon :icon="financialSummary.currentBalance >= 0 ? 'ri-arrow-up-line' : 'ri-arrow-down-line'"
                    size="13" />
                  <span>Diferencia acumulada</span>
                </div>
              </div>
            </div>
          </VCard>
        </VCol>

        <!-- Órdenes de Trabajo Activas -->
        <VCol cols="12" sm="6" lg="3">
          <VCard class="kpi-metric-card kpi-workorders border elevation-0 rounded-2xl h-100 cursor-pointer"
            @click="router.push('/work-orders')">
            <div class="pa-4 d-flex flex-column justify-space-between h-100">
              <div class="d-flex align-center justify-space-between mb-3">
                <span class="kpi-label">Órdenes de Trabajo</span>
                <div class="kpi-icon-badge kpi-icon-ot">
                  <VIcon icon="ri-tools-line" size="22" />
                </div>
              </div>
              <div>
                <div class="d-flex align-baseline gap-2">
                  <span class="kpi-value text-indigo">
                    {{ (workOrdersStats.in_progress || 0) + (workOrdersStats.ready_to_invoice || 0) }}
                  </span>
                  <span class="text-caption font-weight-bold text-slate-500">en taller</span>
                </div>
                <div class="d-flex align-center gap-2 mt-1 text-caption font-weight-semibold">
                  <span class="ot-badge-mini ot-badge-progress">
                    {{ workOrdersStats.in_progress || 0 }} en proceso
                  </span>
                  <span class="ot-badge-mini ot-badge-ready">
                    {{ workOrdersStats.ready_to_invoice || 0 }} p/ facturar
                  </span>
                </div>
              </div>
            </div>
          </VCard>
        </VCol>
      </VRow>

      <!-- Layout Principal: Movimientos Recientes a Pantalla Completa -->
      <VRow>
        <VCol cols="12">
          <VCard elevation="0" class="border rounded-2xl h-100 position-relative overflow-hidden bg-white">
            <VProgressLinear v-if="loading || movementsLoading" indeterminate color="primary" height="3"
              class="position-absolute" style="top: 0; left: 0; right: 0; z-index: 10;" />

            <!-- Encabezado de la Tarjeta de Movimientos -->
            <div class="pa-3 pa-sm-4 border-b">
              <div class="d-flex align-center justify-space-between gap-3 w-100">
                <!-- Título + Avatar -->
                <div class="d-flex align-center gap-2.5 min-w-0 flex-grow-1">
                  <VAvatar color="primary" variant="tonal" rounded="lg" size="38" class="elevation-0 shrink-0">
                    <VIcon icon="ri-history-line" size="22" />
                  </VAvatar>
                  <div class="min-w-0">
                    <div class="d-flex align-center gap-2 flex-wrap">
                      <h2 class="text-subtitle-1 text-sm-h6 font-weight-bold text-high-emphasis mb-0">
                        Movimientos Recientes
                      </h2>
                      <span class="status-pill-clean status-primary shrink-0">
                        <span class="status-dot" />
                        <span v-if="rawMovementsList.length < totalFilteredCount">
                          Mostrando {{ rawMovementsList.length }} de {{ totalFilteredCount }} operaciones
                        </span>
                        <span v-else>
                          {{ totalFilteredCount }} operaciones registradas
                        </span>
                      </span>
                    </div>
                    <p class="text-caption text-medium-emphasis mb-0 d-none d-sm-block text-truncate">
                      Historial cronológico de ingresos, egresos y facturación
                    </p>
                  </div>
                </div>

                <!-- Botones de Acción (PDF y Actualizar) -->
                <div class="d-flex align-center gap-1.5 shrink-0">
                  <VBtn color="info" variant="flat" size="small" prepend-icon="ri-download-line"
                    class="font-weight-semibold d-none d-sm-inline-flex" :loading="pdfLoading" @click="generatePDF">
                    Reporte PDF
                  </VBtn>
                  <VBtn icon="ri-file-pdf-line" size="small" variant="tonal" color="secondary"
                    class="rounded-lg d-sm-none" title="Exportar PDF" :loading="pdfLoading" @click="generatePDF" />

                  <VBtn icon="ri-refresh-line" size="small" variant="tonal" color="secondary" class="rounded-lg"
                    title="Actualizar datos" @click="dashboardOptions" />
                </div>
              </div>
            </div>

            <!-- Barra de Filtros y Búsqueda de Movimientos -->
            <div class="px-3 px-sm-4 py-2.5 bg-slate-50 border-b">
              <VRow class="align-center" dense>
                <!-- 6 Columnas: Búsqueda y Selector de Mes -->
                <VCol cols="12" md="6">
                  <div class="d-flex align-center gap-2">
                    <div class="flex-grow-1 min-w-0">
                      <VTextField v-model="movementSearch" density="compact" variant="outlined"
                        placeholder="Buscar factura, OT, cliente, cédula, placa, repuesto..."
                        prepend-inner-icon="ri-search-line" hide-details clearable class="search-field bg-white" />
                    </div>

                    <!-- Filtro por Mes -->
                    <div style="min-width: 175px; max-width: 210px;" class="flex-shrink-0">
                      <VSelect v-model="selectedMonth" :items="availableMonths" item-title="title" item-value="value"
                        density="compact" variant="outlined" prepend-inner-icon="ri-calendar-line" hide-details
                        class="bg-white rounded-lg" />
                    </div>
                  </div>
                </VCol>

                <!-- 1 Columna: Espaciador -->
                <VCol cols="12" md="1" class="d-none d-md-block" />

                <!-- 5 Columnas Restantes: Filtros de Segmento -->
                <VCol cols="12" md="5" class="d-flex justify-start justify-md-end align-center flex-wrap gap-2">
                  <div class="movement-filter-pills d-inline-flex align-center flex-wrap gap-1.5">
                    <button type="button" class="filter-pill-btn" :class="{ active: movementFilter === 'all' }"
                      @click="movementFilter = 'all'">
                      Todos
                    </button>
                    <button type="button" class="filter-pill-btn" :class="{ active: movementFilter === 'income' }"
                      @click="movementFilter = 'income'">
                      <span class="pill-dot dot-income" />
                      Ingresos
                    </button>
                    <button type="button" class="filter-pill-btn" :class="{ active: movementFilter === 'expense' }"
                      @click="movementFilter = 'expense'">
                      <span class="pill-dot dot-expense" />
                      Egresos
                    </button>
                    <button type="button" class="filter-pill-btn" :class="{ active: movementFilter === 'transfer' }"
                      @click="movementFilter = 'transfer'">
                      <span class="pill-dot dot-transfer" />
                      Transf.
                    </button>
                    <VBtn variant="text" color="error" size="small" prepend-icon="ri-filter-off-line"
                      class="font-weight-semibold shrink-0" @click="resetFilters">
                      Limpiar Filtros
                    </VBtn>
                  </div>
                </VCol>
              </VRow>
            </div>

            <!-- Aviso cuando se amplió automáticamente a Todos los meses -->
            <VAlert v-if="autoExpandedMonthNotice" type="info" variant="tonal" density="compact" closable
              class="mx-3 mx-sm-4 mt-3 mb-0 rounded-lg text-caption" @click:close="autoExpandedMonthNotice = ''">
              {{ autoExpandedMonthNotice }}
            </VAlert>

            <!-- Contenido de Movimientos -->
            <div class="pa-0">
              <!-- Skeleton Loader -->
              <div v-if="loading" class="pa-4">
                <div v-for="n in 5" :key="n" class="pa-3 mb-2 border rounded-xl d-flex align-center gap-3 shimmer-row">
                  <div class="shimmer-circle" />
                  <div class="flex-grow-1">
                    <div class="shimmer-line w-50 mb-2" />
                    <div class="shimmer-line w-75" />
                  </div>
                  <div class="shimmer-line w-25" />
                </div>
              </div>

              <!-- Sin Resultados -->
              <div v-else-if="filteredGroupedMovements.length === 0" class="pa-8 pa-sm-10 text-center text-slate-500">
                <VAvatar color="primary" variant="tonal" size="64" class="mb-3">
                  <VIcon icon="ri-folder-open-line" size="32" />
                </VAvatar>
                <h3 class="text-subtitle-1 font-weight-bold text-slate-800">
                  No se encontraron movimientos
                </h3>
                <p class="text-body-2 text-slate-500 mt-1 max-w-sm mx-auto">
                  <template
                    v-if="movementSearch && movementFilter !== 'all' && serverPagination.matches_other_types > 0">
                    No hay coincidencias en el filtro actual, pero existen
                    <strong>{{ serverPagination.matches_other_types }}</strong> movimiento(s) en otros tipos.
                  </template>
                  <template v-else>
                    {{ movementSearch || selectedMonth !== 'all' || movementFilter !== 'all'
                      ? 'No hay registros que coincidan con los filtros seleccionados.' :
                      'No hay movimientos registrados para este período.' }}
                  </template>
                </p>
                <div class="d-flex justify-center flex-wrap gap-2 mt-3">
                  <VBtn v-if="movementSearch && movementFilter !== 'all' && serverPagination.matches_other_types > 0"
                    size="small" variant="elevated" color="primary" prepend-icon="ri-eye-line"
                    @click="movementFilter = 'all'">
                    Ver {{ serverPagination.matches_other_types }} en Todos los tipos
                  </VBtn>
                  <VBtn v-if="movementSearch || movementFilter !== 'all' || selectedMonth !== 'all'" size="small"
                    variant="tonal" color="primary" @click="resetFilters">
                    Limpiar Filtros
                  </VBtn>
                </div>
              </div>

              <!-- Lista de Movimientos Agrupada (Fluida sin scroll interno) -->
              <div v-else class="movements-scroll-container pa-3 pa-sm-5">
                <template v-for="(day, dayIdx) in filteredGroupedMovements" :key="day.dateKey">
                  <!-- VCard Unificada por Día (Fecha en cabecera y facturas separadas por Divider) -->
                  <VCard elevation="0" class="operations-day-card border rounded-xl overflow-hidden"
                    :class="dayIdx === 0 ? 'mt-1 mb-4' : 'mb-4'">
                    <!-- Cabecera de Fecha Integrada -->
                    <div
                      class="operations-date-header d-flex flex-column flex-sm-row align-start align-sm-center justify-space-between px-3 px-sm-4 py-2.5 gap-2">
                      <!-- Fecha y Calendario -->
                      <div class="d-flex align-center gap-2">
                        <div class="date-icon-box">
                          <VIcon icon="ri-calendar-event-line" size="15" />
                        </div>
                        <span class="date-title-text font-weight-bold text-uppercase tracking-wider">
                          {{ day.date }}
                        </span>
                      </div>

                      <!-- Resumen del día: Subtotales + Conteo de Movimientos -->
                      <div class="d-flex align-center gap-1.5 flex-wrap ms-auto ms-sm-0">
                        <span v-if="day.totalIncome > 0" class="day-subtotal day-subtotal-income">
                          +{{ formatCurrency(day.totalIncome) }}
                        </span>
                        <span v-if="day.totalExpense > 0" class="day-subtotal day-subtotal-expense">
                          -{{ formatCurrency(day.totalExpense) }}
                        </span>
                        <span class="status-pill-clean status-transfer">
                          <span class="status-dot" />
                          <span>{{ day.movements.length }} mov.</span>
                        </span>
                      </div>
                    </div>

                    <VDivider class="mx-3 mx-sm-4" />

                    <!-- Movimientos/Facturas del día dentro de la misma tarjeta, separados por Divider -->
                    <template v-for="(movement, movIdx) in day.movements" :key="movement.id">
                      <div
                        class="operations-movement-item d-flex align-center justify-space-between gap-3 px-3 px-sm-4 py-3">

                        <!-- Izquierda: Avatar Icono + Información -->
                        <div class="d-flex align-start gap-2.5 overflow-hidden flex-grow-1 min-w-0">
                          <div class="movement-direction-avatar shrink-0 mt-0.5" :class="`avatar-${movement.type}`">
                            <VIcon
                              :icon="movement.type === 'transfer' ? 'ri-arrow-left-right-line' : (movement.type === 'income' ? 'ri-arrow-down-line' : 'ri-arrow-up-line')"
                              size="18" />
                          </div>

                          <div class="d-flex flex-column text-left min-w-0 flex-grow-1">
                            <!-- Línea 1: Título claro -->
                            <div class="d-flex align-center gap-2">
                              <span class="text-body-2 font-weight-bold text-slate-900 text-truncate cursor-pointer"
                                title="Ver comprobante o comprobantes adjuntos" @click="openMovementReceipt(movement)">
                                {{ movement.displayTitle }}
                              </span>
                            </div>

                            <!-- Línea 2: Datos del Cliente con Icono (si existen) -->
                            <div v-if="movement.clientName"
                              class="movement-client-row d-flex align-center gap-1.5 text-caption font-weight-medium my-0.5 text-truncate">
                              <VIcon icon="ri-user-3-line" size="13" class="text-slate-400 shrink-0" />
                              <span class="text-slate-700 text-truncate font-weight-semibold">
                                {{ movement.clientName }}
                              </span>
                            </div>

                            <!-- Línea 3: Badges ordenados compactos -->
                            <div class="movement-badges-row d-flex align-center flex-wrap gap-1 mt-1 text-caption">
                              <!-- Módulo Origen con VChip con el color del valor -->
                              <VChip size="x-small" :color="getMovementChipColor(movement.type)" variant="tonal"
                                class="font-weight-semibold">
                                <VIcon
                                  :icon="movement.type === 'transfer' ? 'ri-arrow-left-right-line' : (movement.type === 'income' ? 'ri-arrow-down-line' : 'ri-arrow-up-line')"
                                  size="12" class="me-1" />
                                {{ movement.module }}
                              </VChip>

                              <!-- Indicador de Saldo tras Anticipo -->
                              <VChip v-if="movement.isAdvanceBalance" size="x-small" color="info" variant="tonal"
                                class="font-weight-semibold"
                                :title="`Total Factura: $${movement.totalSaleAmount.toFixed(2)} | Anticipo previo: $${movement.totalAdvancesAmount.toFixed(2)} | Saldo cobrado: $${movement.amount.toFixed(2)}`">
                                <VIcon icon="ri-hand-coin-line" size="11" class="me-1" />
                                Saldo (Anticipo: ${{ movement.totalAdvancesAmount.toFixed(2) }} | Total: ${{
                                  movement.totalSaleAmount.toFixed(2) }})
                              </VChip>

                              <!-- Badge de Orden de Trabajo si existe -->
                              <span v-if="movement.workOrderNumber"
                                class="ot-chip-badge d-inline-flex align-center gap-1"
                                title="Orden de Trabajo Asociada">
                                <VIcon icon="ri-tools-line" size="11" />
                                <span>{{ movement.workOrderNumber }}</span>
                              </span>

                              <!-- Badge de Placa Vehicular si existe -->
                              <span v-if="movement.licensePlate" class="license-plate-badge" title="Vehículo">
                                {{ movement.licensePlate.toUpperCase() }}
                              </span>

                              <!-- Método de Pago / Banco Específico (o desglose por cuenta si hubo pago mixto) -->
                              <template v-if="movement.is_mixed_payment && movement.payment_breakdown.length > 1">
                                <span
                                  v-for="(leg, legIdx) in movement.payment_breakdown"
                                  :key="leg.movement_id || legIdx"
                                  class="payment-method-chip d-inline-flex align-center gap-1"
                                  :class="(leg.account_type === 'cash' || (leg.account_name || '').toLowerCase().includes('caja') || (leg.payment_method || '').toLowerCase().includes('efectivo')) ? 'method-badge-cash' : ((leg.account_name || '').toLowerCase().includes('pichincha') ? 'method-badge-pichincha' : ((leg.account_name || '').toLowerCase().includes('guayaquil') ? 'method-badge-guayaquil' : 'method-badge-transfer'))"
                                >
                                  <VIcon
                                    :icon="(leg.account_type === 'cash' || (leg.account_name || '').toLowerCase().includes('caja') || (leg.payment_method || '').toLowerCase().includes('efectivo')) ? 'ri-bill-line' : 'ri-bank-line'"
                                    size="12"
                                  />
                                  <span>{{ leg.account_name }}: <strong>{{ formatCurrency(leg.amount) }}</strong></span>
                                </span>
                              </template>
                              <span v-else class="payment-method-chip d-inline-flex align-center gap-1"
                                :class="movement.methodInfo.badgeClass">
                                <VIcon :icon="movement.methodInfo.icon" size="12" />
                                <span>{{ movement.methodInfo.label }}</span>
                              </span>

                              <!-- Hora -->
                              <span
                                class="movement-time-chip text-slate-400 d-inline-flex align-center gap-1 font-weight-medium">
                                <VIcon icon="ri-time-line" size="12" />
                                {{ movement.time }}
                              </span>
                            </div>
                          </div>
                        </div>

                        <!-- Derecha: Botón Comprobante + Monto al final (único monto) -->
                        <div class="d-flex align-center gap-2 gap-sm-3 shrink-0 ms-auto">
                          <!-- Botón Comprobante -->
                          <div class="movement-actions-container shrink-0">
                            <VBtn size="small" variant="flat" color="primary"
                              class="rounded-lg text-none font-weight-medium px-2.5"
                              title="Ver comprobante o comprobantes adjuntos"
                              @click.stop="openMovementReceipt(movement)">
                              <VIcon icon="ri-file-text-line" size="16" />
                            </VBtn>
                          </div>

                          <!-- Monto con ancho fijo y alineado a la derecha en columna perfecta -->
                          <div class="movement-amount-container text-right shrink-0"
                            style="min-width: 95px; width: 110px;">
                            <span class="text-body-1 font-weight-bold amount-display"
                              :class="movement.type === 'transfer' ? 'text-info' : (movement.type === 'income' ? 'text-emerald' : 'text-rose')">
                              {{ movement.type === 'transfer' ? '' : (movement.type === 'income' ? '+' : '-') }}
                              {{ formatCurrency(movement.amount) }}
                            </span>
                          </div>
                        </div>

                      </div>

                      <!-- Divider entre movimientos (excepto después del último) -->
                      <VDivider v-if="movIdx < day.movements.length - 1" class="mx-3 mx-sm-4" />
                    </template>
                  </VCard>
                </template>
              </div>

              <!-- Centinela y Loader de Scroll Infinito -->
              <div ref="infiniteScrollSentinel" class="py-4 text-center">
                <!-- Spinner cargando más en scroll infinito -->
                <div v-if="loadingMore"
                  class="d-flex align-center justify-center gap-2 py-3 text-caption text-primary font-weight-semibold">
                  <VProgressCircular indeterminate size="22" width="2" color="primary" />
                  <span>Cargando más operaciones...</span>
                </div>

                <!-- Fin del listado alcanzado -->
                <div v-else-if="!hasMore && rawMovementsList.length > 0" class="text-caption text-medium-emphasis py-2">
                  Has llegado al final de las operaciones registradas ({{ totalFilteredCount }} operaciones)
                </div>
              </div>
            </div>
          </VCard>
        </VCol>
      </VRow>

      <!-- Diálogos Globales -->
      <TransferDialog v-model="isTransferDialogVisible" @transferred="dashboardOptions" />
      <AporteCreateDialog v-model="isAporteDialogVisible" @created="dashboardOptions" />
      <MovementReceiptNoteDialog v-if="selectedMovementForReceipt" v-model="isReceiptNoteDialogVisible"
        :movement="selectedMovementForReceipt" :accounts="accounts" @updated="dashboardOptions"
        @view-sale="openSaleView" @view-invoice="openInvoiceView" @view-work-order="openWorkOrderView" />

      <!-- Diálogos Especializados de Detalle Completo -->
      <SaleViewDialog v-if="isSaleViewDialogVisible" v-model:is-dialog-visible="isSaleViewDialogVisible"
        :sale-data="selectedSaleData" />

      <InvoiceShowDialog v-if="isInvoiceShowDialogVisible" v-model:is-dialog-visible="isInvoiceShowDialogVisible"
        :invoice-selected="selectedInvoice" />

      <WorkOrderViewDialog v-if="isWorkOrderDialogVisible" v-model:is-dialog-visible="isWorkOrderDialogVisible"
        :work-order-id="selectedWorkOrderId" />
    </div>
  </div>
</template>



<route lang="yaml">
meta:
  navActiveLink: 'operations-index'
</route>
