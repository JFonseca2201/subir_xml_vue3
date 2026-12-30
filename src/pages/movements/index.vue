<script setup>

import { ref, onMounted, onActivated, computed, watch } from 'vue'
import { $api } from '@/utils/api'
import { useLoaderStore } from '@/stores/loader'
import { useGlobalToast } from '@/composables/useGlobalToast'
import IncomeDialog from '@/components/inventory/finances-records/IncomeDialog.vue'
import ExpenseDialog from '@/components/inventory/finances-records/ExpenseDialog.vue'
import DeleteDialog from '@/components/inventory/finances-records/DeleteDialog.vue'
import AttachReceiptsDialog from '@/components/common/AttachReceiptsDialog.vue'
import MovementReceiptNoteDialog from '@/components/inventory/finances-records/MovementReceiptNoteDialog.vue'
import InvoicePdfPreviewDialog from '@/components/inventory/invoices/InvoicePdfPreviewDialog.vue'
import InvoiceShowDialog from '@/components/inventory/invoices/InvoiceShowDialog.vue'
import SaleViewDialog from '@/components/inventory/sales/SaleViewDialog.vue'
import WorkOrderViewDialog from '@/components/dialogs/WorkOrderViewDialog.vue'
import AporteCreateDialog from '@/components/inventory/aportes/AporteCreateDialog.vue'
import AporteEditDialog from '@/components/inventory/aportes/AporteEditDialog.vue'
import TransferDialog from '@/components/inventory/finances-records/TransferDialog.vue'

// Composable instances
const loader = useLoaderStore()
const { showNotification } = useGlobalToast()

// Estado del diálogo
const showIncomeDialog = ref(false)
const showExpenseDialog = ref(false)
const showAporteDialog = ref(false)
const showAporteEditDialog = ref(false)
const editingAporte = ref(null)
const showTransferDialog = ref(false)
const isSavingIncome = ref(false)
const isSavingExpense = ref(false)

// Diálogos de factura de compra (PDF SRI / Detalle), venta y OT
const isPurchasePdfDialogVisible = ref(false)
const selectedPurchaseInvoiceForPdf = ref(null)
const isInvoiceShowDialogVisible = ref(false)
const selectedInvoiceForShow = ref(null)
const isSaleViewDialogVisible = ref(false)
const selectedSaleData = ref(null)
const isWorkOrderDialogVisible = ref(false)
const selectedWorkOrderId = ref(null)

const openPurchasePdfDialog = invoice => {
  if (!invoice?.id) return
  selectedPurchaseInvoiceForPdf.value = invoice
  isPurchasePdfDialogVisible.value = true
}

const openInvoiceDetailFromNote = invoiceOrId => {
  const inv = typeof invoiceOrId === 'object' && invoiceOrId !== null ? invoiceOrId : { id: invoiceOrId }
  selectedInvoiceForShow.value = inv
  isInvoiceShowDialogVisible.value = true
}

const openSaleDetailFromNote = async saleOrId => {
  try {
    const saleId = typeof saleOrId === 'object' && saleOrId !== null ? saleOrId.id : saleOrId
    const res = await $api(`sales/${saleId}`)
    selectedSaleData.value = res.data || res
    isSaleViewDialogVisible.value = true
  } catch (e) {
    console.error('Error al cargar detalle de venta:', e)
    showNotification('No se pudo cargar la venta completa', 'error')
  }
}

const openWorkOrderDetailFromNote = woOrId => {
  selectedWorkOrderId.value = typeof woOrId === 'object' && woOrId !== null ? woOrId.id : woOrId
  isWorkOrderDialogVisible.value = true
}

// Datos reactivos
const movements = ref([])
const transfersList = ref([])
const accounts = ref([])
const editingMovement = ref(null)
const showDeleteDialog = ref(false)
const movementToDelete = ref(null)
const loading = ref(true)
const accountsLoading = ref(false)

// Paginación
const currentPage = ref(1)
const itemsPerPage = ref(15)
const isPageChanging = ref(false)
let pageTransitionTimer = null

const handlePageChange = () => {
  if (pageTransitionTimer) clearTimeout(pageTransitionTimer)
  isPageChanging.value = true
  pageTransitionTimer = setTimeout(() => {
    isPageChanging.value = false
    pageTransitionTimer = null
  }, 180)
}
const totalPages = computed(() => Math.ceil(movements.value.length / itemsPerPage.value) || 1)

watch(totalPages, newVal => {
  if (currentPage.value > newVal) {
    currentPage.value = newVal || 1
  }
})

// Búsqueda y Filtros
const searchWorkOrder = ref('')
const rangeDate = ref(null)
const filterSpecificDate = ref(null)
const filterType = ref('')
const filterMonth = ref('')

const resetFilters = () => {
  searchWorkOrder.value = ''
  rangeDate.value = null
  filterSpecificDate.value = null
  filterType.value = ''
  filterMonth.value = ''
}

const backendTotals = ref({
  income: 0,
  expense: 0,
  transfer: 0,
  balance: 0,
})

let searchTimeout = null

// Vigilante para fecha específica ("Solo por el día")
watch(filterSpecificDate, (newVal, oldVal) => {
  const cleanNew = (newVal || '').trim()
  const cleanOld = (oldVal || '').trim()

  // Evitar recargar si no hubo cambio real o si se abrió el picker y se salió sin elegir nada
  if (cleanNew === cleanOld) return
  if (!cleanOld && !cleanNew) return

  if (cleanNew) {
    rangeDate.value = null
  }
  currentPage.value = 1
  if (searchTimeout) clearTimeout(searchTimeout)
  searchTimeout = setTimeout(() => {
    loadMovements()
  }, 350)
})

// Vigilante para rango de fechas: no recargar si se entra y no se escoge nada, o si está incompleto
watch(rangeDate, (newVal, oldVal) => {
  const cleanNew = (newVal || '').trim()
  const cleanOld = (oldVal || '').trim()

  // Si no hay cambio real entre los valores limpios
  if (cleanNew === cleanOld) return

  const isNewComplete = cleanNew.includes(' to ') && cleanNew.split(' to ')[1]?.trim().length >= 8
  const isOldComplete = cleanOld.includes(' to ') && cleanOld.split(' to ')[1]?.trim().length >= 8

  // Si el nuevo valor es incompleto (ej. solo seleccionó una fecha y no la segunda)
  if (cleanNew && !isNewComplete) {
    return
  }

  // Si no había un rango completo previo y el nuevo tampoco es completo (ej. entrar y salir sin elegir nada)
  if (!isOldComplete && !isNewComplete) {
    return
  }

  // Si se seleccionó un rango válido y había fecha específica, limpiarla
  if (isNewComplete && filterSpecificDate.value) {
    filterSpecificDate.value = null
  }

  currentPage.value = 1
  if (searchTimeout) clearTimeout(searchTimeout)
  searchTimeout = setTimeout(() => {
    loadMovements()
  }, 350)
})

// Vigilante para texto, tipo y mes: validar que haya un cambio real antes de recargar
watch([searchWorkOrder, filterType, filterMonth], ([newSearch, newType, newMonth], [oldSearch, oldType, oldMonth]) => {
  const sChanged = (newSearch || '').trim() !== (oldSearch || '').trim()
  const tChanged = (newType || '') !== (oldType || '')
  const mChanged = (newMonth || '') !== (oldMonth || '')

  if (!sChanged && !tChanged && !mChanged) return

  currentPage.value = 1
  if (searchTimeout) clearTimeout(searchTimeout)
  searchTimeout = setTimeout(() => {
    loadMovements()
  }, 500)
})

// Movimientos paginados para la vista actual
const paginatedMovements = computed(() => {
  const start = (currentPage.value - 1) * itemsPerPage.value
  const end = start + itemsPerPage.value

  return movements.value.slice(start, end)
})

// Filtrar movimientos por Ingreso / Egreso
const incomeMovements = computed(() => {
  return movements.value.filter(m => m.type === 0 || m.type === 'income')
})

const expenseMovements = computed(() => {
  return movements.value.filter(m => m.type === 1 || m.type === 'expense')
})

// Computados de totales generales (preferir backendTotals si existen)
const totals = computed(() => {
  if (backendTotals.value.income > 0 || backendTotals.value.expense > 0 || backendTotals.value.transfer > 0) {
    return {
      income: backendTotals.value.income,
      expense: backendTotals.value.expense,
      expenses: backendTotals.value.expense,
      balance: backendTotals.value.balance,
    }
  }
  const income = incomeMovements.value.reduce((acc, m) => acc + parseFloat(m.amount || 0), 0)
  const expenses = expenseMovements.value.reduce((acc, m) => acc + parseFloat(m.amount || 0), 0)

  return {
    income,
    expense: expenses,
    expenses,
    balance: income - expenses,
  }
})

// Agrupar movimientos por día (ingresos y egresos) para la página actual
const groupedMovements = computed(() => {
  const groups = {}

  paginatedMovements.value.forEach(movement => {
    const date = movement.entry_date ? movement.entry_date.split('T')[0] : 'Sin fecha'
    if (!groups[date]) {
      groups[date] = {
        date: date,
        movements: [],
        dailyIncome: 0,
        dailyExpenses: 0,
        dailyBalance: 0,
      }
    }

    groups[date].movements.push(movement)

    if (movement.type === 0 || movement.type === 'income') {
      groups[date].dailyIncome += parseFloat(movement.amount || 0)
    } else if (movement.type === 1 || movement.type === 'expense') {
      groups[date].dailyExpenses += parseFloat(movement.amount || 0)
    }

    groups[date].dailyBalance = groups[date].dailyIncome - groups[date].dailyExpenses
  })

  return Object.values(groups).sort((a, b) => new Date(b.date) - new Date(a.date))
})

// Total de movimientos
const totalMovementsCount = computed(() => movements.value.length)

// Funciones de formato
const formatDate = date => {
  if (!date) return '-'

  try {
    if (typeof date === 'string' && date.includes('-')) {
      const dateParts = date.split('T')[0].split(' ')[0]
      const [year, month, day] = dateParts.split('-')

      if (year && month && day) {
        return `${year}/${month.padStart(2, '0')}/${day.padStart(2, '0')}`
      }
    }

    const dateObj = new Date(date)
    if (isNaN(dateObj.getTime())) {
      return date
    }

    const day = String(dateObj.getDate()).padStart(2, '0')
    const month = String(dateObj.getMonth() + 1).padStart(2, '0')
    const year = dateObj.getFullYear()

    return `${year}/${month}/${day}`
  } catch (error) {
    console.error('Error al formatear fecha:', error, date)

    return String(date)
  }
}

const formatDateHeader = dateStr => {
  if (!dateStr) return 'Movimientos'
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const todayObj = new Date()
    const today = todayObj.getFullYear() + '-' + String(todayObj.getMonth() + 1).padStart(2, '0') + '-' + String(todayObj.getDate()).padStart(2, '0')

    const [year, month, day] = dateStr.split('-')
    const date = new Date(year, month - 1, day)

    const formatted = date.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
      .replace(/^\w/, c => c.toUpperCase())

    if (dateStr === today) {
      return `Hoy — ${formatted}`
    }

    return formatted
  }

  return formatDate(dateStr)
}

const formatCurrency = value => {
  return new Intl.NumberFormat('es-EC', {
    style: 'currency',
    currency: 'USD',
  }).format(value || 0)
}

const cleanAccountName = name => {
  if (!name) return 'N/A'

  return name
    .replace(/\(EFECTIVO\)/gi, '')
    .replace(/\(TRANSFERENCIA\)/gi, '')
    .replace(/\(EFECTIVO\s*\/\s*CAJA\)/gi, '')
    .trim()
}

const formatMovementDescription = desc => {
  if (!desc) return 'Sin descripción'

  return desc
    .replace(/\bVenta:\s*invoice\b/gi, 'Venta: Factura')
    .replace(/\bVenta:\s*note\b/gi, 'Venta: Nota de Venta')
    .replace(/\bVenta:\s*quote\b/gi, 'Venta: Cotización')
}

// Determinar con precisión si el método de pago es TRANSFERENCIA o EFECTIVO
const getPaymentMethod = (movement, accountsList = []) => {
  if (movement.type === 'transfer') {
    return 'TRANSFERENCIA'
  }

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

  if (rawMethod.includes('TRANS') || rawMethod.includes('TRANSFER') || rawMethod.includes('BANCO') || rawMethod.includes('DEPOSITO')) {
    return 'TRANSFERENCIA'
  }

  let accountId = movement.account_id
  if (movement.payment_distributions && movement.payment_distributions.length > 0) {
    accountId = movement.payment_distributions[0].account_id || movement.payment_distributions[0].account || accountId
  }

  if (accountId && accountsList.length > 0) {
    const account = accountsList.find(acc => String(acc.id) === String(accountId))
    if (account) {
      const accType = (account.type || '').toLowerCase()
      const bankName = (account.bank_name || '').toLowerCase()
      const accName = (account.name || '').toLowerCase()

      if (accType === 'bank' || (bankName && !bankName.includes('efectivo') && !bankName.includes('caja'))) {
        return 'TRANSFERENCIA'
      }
      if (accName.includes('transferencia') || accName.includes('banco') || accName.includes('pichincha') || accName.includes('guayaquil') || accName.includes('produbanco') || accName.includes('pacifico')) {
        return 'TRANSFERENCIA'
      }
      if (accType === 'cash' || bankName.includes('efectivo') || bankName.includes('caja') || accName.includes('efectivo') || accName.includes('caja')) {
        return 'EFECTIVO'
      }
    }
  }

  const accLabel = (movement.account_name || movement.account_label || '').toLowerCase()
  if (accLabel.includes('transferencia') || accLabel.includes('banco') || accLabel.includes('pichincha') || accLabel.includes('guayaquil') || accLabel.includes('produbanco') || accLabel.includes('pacifico')) {
    return 'TRANSFERENCIA'
  }

  if (rawMethod === 'CASH') return 'EFECTIVO'

  return 'EFECTIVO'
}

const isGeneratingPDF = ref(false)

// Generar PDF DIRECTAMENTE EN EL BACKEND (Separado por tipo de movimiento)
const generatePDF = async () => {
  isGeneratingPDF.value = true
  try {
    const todayISO = new Date().toISOString().split('T')[0]

    const params = {
      group_by_type: true,
      separate_sections: true,
      include_transfers: true,
      include_incomes: true,
      include_expenses: true,
      search: searchWorkOrder.value || undefined,
      specific_date: filterSpecificDate.value || undefined,
      start_date: (!filterSpecificDate.value && rangeDate.value && rangeDate.value.includes(' to ')) ? rangeDate.value.split(" to ")[0]?.trim() || undefined : undefined,
      end_date: (!filterSpecificDate.value && rangeDate.value && rangeDate.value.includes(' to ')) ? rangeDate.value.split(" to ")[1]?.trim() || undefined : undefined,
      type: filterType.value || undefined,
      month: filterMonth.value || undefined,
    }

    let response
    try {
      response = await $api('financial-movements/pdf', {
        method: 'POST',
        body: params,
        responseType: 'blob',
      })
    } catch (postErr) {
      console.warn('POST a financial-movements/pdf falló, reintentando con GET:', postErr)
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
    a.download = `Reporte_Movimientos_${todayISO}.pdf`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    window.URL.revokeObjectURL(url)

    showNotification('Reporte PDF (separado por tipos) generado exitosamente desde el servidor', 'success')
  } catch (error) {
    console.error('Error al generar PDF en el backend:', error)
    showNotification('Error al solicitar el reporte PDF al servidor.', 'error')
  } finally {
    isGeneratingPDF.value = false
  }
}

const generatingSingleId = ref(null)

const generateSinglePDF = async movement => {
  generatingSingleId.value = movement.id
  try {
    const response = await $api(`financial-movements/${movement.id}/pdf`, {
      method: 'GET',
      responseType: 'blob',
    })

    const blob = new Blob([response], { type: 'application/pdf' })
    const url = window.URL.createObjectURL(blob)
    const a = document.createElement('a')

    a.href = url
    a.download = `comprobante_${movement.type === 0 ? 'ingreso' : 'egreso'}_${movement.id}.pdf`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    window.URL.revokeObjectURL(url)
    showNotification('Comprobante PDF generado exitosamente', 'success')
  } catch (error) {
    console.error('Error al generar PDF individual:', error)
    showNotification('Error al generar el comprobante PDF', 'error')
  } finally {
    generatingSingleId.value = null
  }
}

const openIncomeDialog = () => {
  editingMovement.value = null
  showIncomeDialog.value = true
}

const openExpenseDialog = () => {
  editingMovement.value = null
  showExpenseDialog.value = true
}

const openTransferDialog = () => {
  showTransferDialog.value = true
}

const onTransferCompleted = () => {
  currentPage.value = 1
  loadMovements(false)
  loadAccounts()
  loadTransfers()
}

const getFinanceRecordId = movement => {
  if (!movement) return null

  let metadata = movement.metadata
  if (typeof metadata === 'string') {
    try {
      metadata = JSON.parse(metadata)
    } catch (e) {
      metadata = {}
    }
  }

  // 1. Validar en metadata
  if (metadata?.finance_record_id) {
    return metadata.finance_record_id
  }

  // 2. Validar en el objeto de la distribución / movable
  if (movement.movable?.finance_record_id) {
    return movement.movable.finance_record_id
  }
  const finRecord = movement.movable?.finance_record || movement.movable?.financeRecord
  if (finRecord?.id) {
    return finRecord.id
  }

  // 3. Fallback al ID del movimiento
  return movement.id
}

const editMovement = movement => {
  // Si el movimiento corresponde a un Aporte de Socio, abrir el diálogo especializado de aporte
  const isAporte = (movement.movable_type && movement.movable_type.includes('Aporte')) ||
    (movement.metadata && movement.metadata.aporte_id) ||
    movement.module === 'Aporte Socio'

  if (isAporte) {
    const rawPartnerId = movement.metadata?.partner_id
      ?? movement.movable?.partner_id
      ?? movement.movable?.partner?.id
      ?? null
    const partnerId = rawPartnerId !== null && rawPartnerId !== undefined ? Number(rawPartnerId) : null

    const partnerName = movement.metadata?.partner_name
      ?? movement.movable?.partner?.name
      ?? movement.movable?.partner_nombre
      ?? movement.clientName
      ?? null

    editingAporte.value = {
      id: movement.metadata?.aporte_id || movement.movable_id || movement.id,
      partner_id: partnerId,
      partner_nombre: partnerName,
      monto: parseFloat(movement.amount || 0),
      descripcion: movement.description,
      cuenta_id: movement.account_id,
      metodo_pago: movement.metadata?.metodo || movement.payment_method || (movement.account_id === 1 ? 'EFECTIVO' : 'TRANSFERENCIA'),
      fecha_aporte: movement.entry_date || (movement.created_at ? movement.created_at.substring(0, 10) : ''),
      hora_aporte: movement.time || '12:00',
      attachments: movement.attachments || movement.movable?.attachments || [],
    }
    showAporteEditDialog.value = true
    return
  }

  let movementForEdit = { ...movement }

  // Extraer datos del FinanceRecord si es un registro manual
  const finRecord = movement.movable?.finance_record || movement.movable?.financeRecord
  if (finRecord) {
    movementForEdit.work_order_number = finRecord.work_order_number || movementForEdit.work_order_number
    movementForEdit.invoice_number = finRecord.invoice_number || movementForEdit.invoice_number
    movementForEdit.description = finRecord.description || movementForEdit.description
    movementForEdit.entry_date = finRecord.entry_date || movementForEdit.entry_date
    if (finRecord.payment_distributions || finRecord.paymentDistributions) {
      movementForEdit.payment_distributions = finRecord.payment_distributions || finRecord.paymentDistributions
    }
  }

  if (movement.paymentDistributions) {
    movementForEdit.payment_distributions = movement.paymentDistributions
  }
  if (!movementForEdit.payment_distributions && movement.payment_distributions) {
    movementForEdit.payment_distributions = movement.payment_distributions
  }

  editingMovement.value = movementForEdit

  // En el listado unificado de movimientos, 'income' o 0 es ingreso, 'expense' o 1 es egreso
  if (movement.type === 0 || movement.type === 'income') {
    showIncomeDialog.value = true
  } else {
    showExpenseDialog.value = true
  }
}
const closeIncomeDialog = () => {
  showIncomeDialog.value = false
  editingMovement.value = null
}

const closeExpenseDialog = () => {
  showExpenseDialog.value = false
  editingMovement.value = null
}

const deleteMovement = movement => {
  movementToDelete.value = movement
  showDeleteDialog.value = true
}

const confirmDelete = async () => {
  try {
    const movementId = movementToDelete.value?.id
    if (!movementId) return

    await $api(`financial-movements/${movementId}`, {
      method: 'DELETE',
    })

    showNotification(`${(movementToDelete.value.type === 0 || movementToDelete.value.type === 'income') ? 'Ingreso' : 'Egreso'} eliminado exitosamente`, 'success')
    await loadMovements(false)
    closeDeleteDialog()
  } catch (error) {
    console.error('Error al eliminar movimiento:', error)
    showNotification('Error al eliminar movimiento', 'error')
  }
}

const closeDeleteDialog = () => {
  showDeleteDialog.value = false
  movementToDelete.value = null
}

// Helpers de permisos y acciones para movimientos
const canEditMovement = movement => movement && movement.type !== 'transfer'
const canDeleteMovement = movement => movement && movement.type !== 'transfer'
const openEditDialog = movement => editMovement(movement)

const prepareFinanceRecordPayload = data => {
  if (data && data.receipts && data.receipts.length > 0) {
    const formData = new FormData()

    Object.keys(data).forEach(key => {
      if (key === 'receipts') {
        data.receipts.forEach(file => {
          formData.append('receipts[]', file)
        })
      } else if (key === 'payments' && Array.isArray(data.payments)) {
        data.payments.forEach((p, idx) => {
          if (p.account_id) formData.append(`payments[${idx}][account_id]`, p.account_id)
          formData.append(`payments[${idx}][amount]`, p.amount || 0)
        })
      } else if (data[key] !== null && data[key] !== undefined) {
        formData.append(key, data[key])
      }
    })

    return formData
  }

  return data
}

const saveIncome = async data => {
  isSavingIncome.value = true
  try {
    const payload = prepareFinanceRecordPayload(data)

    if (editingMovement.value) {
      const movementId = editingMovement.value.id

      if (payload instanceof FormData) {
        payload.append('_method', 'PUT')
        await $api(`financial-movements/${movementId}`, {
          method: 'POST',
          body: payload,
        })
      } else {
        await $api(`financial-movements/${movementId}`, {
          method: 'PUT',
          body: payload,
        })
      }
      showNotification('Ingreso actualizado exitosamente', 'success')
    } else {
      await $api('finance-records', {
        method: 'POST',
        body: payload,
      })
      showNotification('Ingreso creado exitosamente', 'success')
    }

    closeIncomeDialog()
    await loadMovements(false)
  } catch (error) {
    console.error('Error al guardar ingreso:', error)

    const errMessage = error?.data?.message || (error?.data?.errors ? Object.values(error.data.errors).flat().join(', ') : 'Error al guardar ingreso')

    showNotification(errMessage, 'error')
  } finally {
    isSavingIncome.value = false
  }
}

const saveExpense = async data => {
  isSavingExpense.value = true
  try {
    const payload = prepareFinanceRecordPayload(data)

    if (editingMovement.value) {
      const movementId = editingMovement.value.id

      if (payload instanceof FormData) {
        payload.append('_method', 'PUT')
        await $api(`financial-movements/${movementId}`, {
          method: 'POST',
          body: payload,
        })
      } else {
        await $api(`financial-movements/${movementId}`, {
          method: 'PUT',
          body: payload,
        })
      }
      showNotification('Egreso actualizado exitosamente', 'success')
    } else {
      await $api('finance-records', {
        method: 'POST',
        body: payload,
      })
      showNotification('Egreso creado exitosamente', 'success')
    }

    closeExpenseDialog()
    await loadMovements(false)
  } catch (error) {
    console.error('Error al guardar egreso:', error)

    const errMessage = error?.data?.message || (error?.data?.errors ? Object.values(error.data.errors).flat().join(', ') : 'Error al guardar egreso')

    showNotification(errMessage, 'error')
  } finally {
    isSavingExpense.value = false
  }
}

const monthsOptions = computed(() => {
  const options = [{ title: 'Todos los meses', value: '' }]
  const date = new Date()
  for (let i = 0; i < 12; i++) {
    const y = date.getFullYear()
    const m = date.getMonth()
    const value = `${y}-${String(m + 1).padStart(2, '0')}`
    const title = new Date(y, m, 1).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' })

    options.push({
      title: title.replace(/^\w/, c => c.toUpperCase()),
      value: value,
    })
    date.setMonth(date.getMonth() - 1)
  }

  return options
})

const loadMovements = async (showOverlay = true, manageLoading = true) => {
  if (manageLoading) {
    loading.value = true
  }
  try {
    const params = {}
    if (searchWorkOrder.value) {
      params.search = searchWorkOrder.value
    }
    if (filterSpecificDate.value) {
      params.specific_date = filterSpecificDate.value
    } else if (rangeDate.value && rangeDate.value.includes(' to ')) {
      const parts = rangeDate.value.split(' to ')
      if (parts[0]) params.start_date = parts[0].trim()
      if (parts[1]) params.end_date = parts[1].trim()
    }
    if (filterType.value) {
      params.type = filterType.value
    }
    if (filterMonth.value) {
      params.month = filterMonth.value
    }

    const requests = [
      $api('financial-movements', {
        params,
      }),
    ]

    if (manageLoading && accounts.value.length === 0) {
      requests.push(loadAccounts())
    }

    const [response] = await Promise.all(requests)

    movements.value = response?.movements || []
    if (response?.totals) {
      backendTotals.value = response.totals
    }
  } catch (error) {
    console.error('Error al cargar movimientos:', error)
    movements.value = []
  } finally {
    if (manageLoading) {
      loading.value = false
    }
  }
}

const loadTransfers = async () => {
  try {
    const response = await $api('transfers')
    let dataArray = []
    if (response?.data) {
      dataArray = response.data
    } else if (Array.isArray(response)) {
      dataArray = response
    }

    const flatTransfers = []

    dataArray.forEach(group => {
      const items = group.transfers || [group]

      items.forEach(t => flatTransfers.push(t))
    })

    transfersList.value = flatTransfers
  } catch (e) {
    console.error('Error al cargar transferencias:', e)
  }
}

const loadAccounts = async () => {
  accountsLoading.value = true
  try {
    const response = await $api('accounts')

    accounts.value = Array.isArray(response) ? response : (response?.data || [])
  } catch (error) {
    console.error('Error al cargar cuentas:', error)
  } finally {
    accountsLoading.value = false
  }
}

const loadAllMovementsData = async (showSkeleton = true) => {
  if (showSkeleton || accounts.value.length === 0 || movements.value.length === 0) {
    loading.value = true
  }
  try {
    await Promise.all([
      loadAccounts(),
      loadMovements(showSkeleton, false),
      loadTransfers(),
    ])
  } finally {
    loading.value = false
  }
}

const getAccountName = movement => {
  if (movement.type === 'transfer') {
    let fromName = movement.metadata?.from_account_name
    let toName = movement.metadata?.to_account_name

    if (!fromName && movement.metadata?.from_account) {
      const acc = accounts.value.find(a => String(a.id) === String(movement.metadata.from_account))
      if (acc) fromName = acc.name || acc.bank_name
    }
    if (!toName && movement.metadata?.to_account) {
      const acc = accounts.value.find(a => String(a.id) === String(movement.metadata.to_account))
      if (acc) toName = acc.name || acc.bank_name
    }

    fromName = fromName || 'Origen'
    toName = toName || 'Destino'

    return `${cleanAccountName(fromName)} → ${cleanAccountName(toName)}`
  }

  if (movement.payment_distributions && movement.payment_distributions.length > 1) {
    return `${movement.payment_distributions.length} cuentas`
  }

  let accountId = movement.account_id
  let inlineAccount = movement.account || null
  if (movement.payment_distributions && movement.payment_distributions.length === 1) {
    const dist = movement.payment_distributions[0]

    if (typeof dist.account === 'object' && dist.account !== null) {
      inlineAccount = dist.account
      accountId = dist.account_id || dist.account.id || accountId
    } else {
      accountId = dist.account_id || dist.account || accountId
    }
  }

  if (accountId && accounts.value.length > 0) {
    const account = accounts.value.find(acc => String(acc.id) === String(accountId))
    if (account) {
      const name = account.bank_name || account.name || account.account_name || account.description
      if (name) return cleanAccountName(name)
    }
  }

  if (inlineAccount && typeof inlineAccount === 'object') {
    const inlineName = inlineAccount.bank_name || inlineAccount.name || inlineAccount.account_name || inlineAccount.description
    if (inlineName) return cleanAccountName(inlineName)
  }

  const labelCandidate = movement.account_label || movement.account_name
  if (labelCandidate && !/^cuenta\s+\d+$/i.test(String(labelCandidate).trim())) {
    return cleanAccountName(labelCandidate)
  }

  if (accountsLoading.value) {
    return 'Cargando...'
  }

  const method = getPaymentMethod(movement, accounts.value)

  return method === 'EFECTIVO' ? 'Caja (Efectivo)' : 'Banco / Transferencia'
}

const getMovementWorkOrderNumber = movement => {
  if (!movement) return '-'

  if (movement.work_order_number) return movement.work_order_number

  let metadata = movement.metadata
  if (typeof metadata === 'string') {
    try { metadata = JSON.parse(metadata) } catch (e) { metadata = {} }
  }
  if (metadata) {
    if (metadata.work_order_number) return metadata.work_order_number
    if (metadata.work_order) return metadata.work_order
    if (metadata.ot_number) return metadata.ot_number
    if (metadata.order_number) return metadata.order_number
  }

  const movable = movement.movable
  if (movable) {
    if (movable.work_order_number) return movable.work_order_number
    if (movable.work_order?.number) return movable.work_order.number
    if (movable.workOrder?.number) return movable.workOrder.number
    if (movable.finance_record?.work_order_number) return movable.finance_record.work_order_number
    if (movable.financeRecord?.work_order_number) return movable.financeRecord.work_order_number
  }

  return '-'
}

const getMovementInvoiceNumber = movement => {
  if (!movement) return '-'

  if (movement.invoice_number) return movement.invoice_number

  let metadata = movement.metadata
  if (typeof metadata === 'string') {
    try { metadata = JSON.parse(metadata) } catch (e) { metadata = {} }
  }
  if (metadata) {
    if (metadata.invoice_number) return metadata.invoice_number
    if (metadata.invoice) return metadata.invoice
    if (metadata.document_number) return metadata.document_number
    if (metadata.factura) return metadata.factura
  }

  const movable = movement.movable
  if (movable) {
    if (movable.invoice_number) return movable.invoice_number
    if (movable.document_number) return movable.document_number
    if (movable.number) return movable.number
    if (movable.finance_record?.invoice_number) return movable.finance_record.invoice_number
    if (movable.financeRecord?.invoice_number) return movable.financeRecord.invoice_number
  }

  if (movement.type === 'transfer') {
    const transferId = movement.movable_id || movement.metadata?.transfer_id || movement.id
    return `TRANS-${String(transferId || '').padStart(4, '0')}`
  }

  return `#${movement.id || '-'}`
}

const getMovementDocNumber = movement => {
  const inv = getMovementInvoiceNumber(movement)
  if (inv && inv !== '-') return inv
  const wo = getMovementWorkOrderNumber(movement)
  if (wo && wo !== '-') return wo

  return `#${movement?.id || '-'}`
}

// --- NOTA DE MOVIMIENTO Y COMPROBANTES ---
const isMovementNoteDialogVisible = ref(false)
const selectedMovementForNote = ref(null)

const openMovementNoteDialog = movement => {
  selectedMovementForNote.value = movement
  isMovementNoteDialogVisible.value = true
}

// --- FOTOS, COMPROBANTES Y DESCARGAS ---
const isReceiptsDialogVisible = ref(false)
const selectedMovementReceipt = ref(null)

const isPhotoViewerVisible = ref(false)
const currentPhotoList = ref([])
const currentPhotoIndex = ref(0)
const currentPhotoMovement = ref(null)

const getAttachmentUrl = att => {
  if (!att) return ''

  let rawPath = ''
  if (typeof att === 'object' && att !== null) {
    rawPath = att.file_path || att.url || ''
  } else {
    rawPath = String(att)
  }

  if (!rawPath) return ''

  // Extraer la ruta relativa dentro de storage
  let cleanPath = rawPath
  if (cleanPath.includes('/storage/')) {
    cleanPath = cleanPath.substring(cleanPath.indexOf('/storage/') + '/storage/'.length)
  } else {
    cleanPath = cleanPath.replace(/^\/?storage\/?/, '')
  }

  // Quitar prefijos http previos si aún existen
  cleanPath = cleanPath.replace(/^https?:\/\/[^\/]+\/storage\//, '')
  cleanPath = cleanPath.replace(/^\/+/, '')

  const apiBase = getApiBaseUrl().replace(/\/api\/?$/, '')
  const encodedSegments = cleanPath.split('/').map(segment => encodeURIComponent(decodeURIComponent(segment))).join('/')

  return `${apiBase}/storage/${encodedSegments}`
}

const hasImageAttachment = movement => {
  const atts = movement?.resolved_attachments || movement?.attachments || []

  return atts.some(att => att.is_image || (att.mime_type && att.mime_type.startsWith('image/')) || /\.(jpg|jpeg|png|webp|gif)$/i.test(att.file_name || att.file_path || ''))
}

const getFirstImageUrl = movement => {
  const atts = movement?.resolved_attachments || movement?.attachments || []
  const imgAtt = atts.find(att => att.is_image || (att.mime_type && att.mime_type.startsWith('image/')) || /\.(jpg|jpeg|png|webp|gif)$/i.test(att.file_name || att.file_path || ''))

  return imgAtt ? getAttachmentUrl(imgAtt) : ''
}

const getMovementAttachableTarget = movement => {
  if (!movement) return { type: 'financial_movement', id: 0 }

  let metadata = movement.metadata
  if (typeof metadata === 'string') {
    try {
      metadata = JSON.parse(metadata)
    } catch (e) {
      metadata = {}
    }
  }

  // 1. Aporte de Capital
  if (movement.partner_id || movement.partner_nombre || movement.type === 'aporte' || movement.movable_type?.includes('AporteCapital')) {
    return {
      type: 'aporte',
      id: movement.movable_id || movement.id,
    }
  }

  // 2. Pago / Anticipo de Empleado
  if (movement.movable_type?.includes('EmployeePayment') || movement.type === 'payment' || movement.referencia === 'employee_payment' || String(movement.type).toLowerCase() === 'pago') {
    return {
      type: 'employee_payment',
      id: movement.movable_id || movement.id,
    }
  }
  if (movement.movable_type?.includes('EmployeeAdvance') || movement.referencia === 'employee_advance') {
    return {
      type: 'employee_advance',
      id: movement.movable_id || movement.id,
    }
  }

  // 3. Transferencia Interna
  if (movement.type === 'transfer' || movement.movable_type?.includes('InternalTransfer')) {
    return {
      type: 'internal_transfer',
      id: movement.movable_id || movement.id,
    }
  }

  // 4. Venta (Sale)
  if (movement.movable_type?.includes('Sale')) {
    return {
      type: 'sale',
      id: movement.movable_id || movement.id,
    }
  }

  // 5. Orden de Trabajo (WorkOrder)
  if (movement.movable_type?.includes('WorkOrder')) {
    return {
      type: 'work_order',
      id: movement.movable_id || movement.id,
    }
  }

  // 6. Factura / Compra (Invoice)
  if (movement.movable_type?.includes('Invoice')) {
    return {
      type: 'invoice',
      id: movement.movable_id || movement.id,
    }
  }

  // 7. FinanceRecord (manual o PaymentDistribution)
  const finRecordId = metadata?.finance_record_id || movement.movable?.finance_record_id || movement.movable?.finance_record?.id || movement.movable?.financeRecord?.id || (movement.movable_type?.includes('FinanceRecord') ? movement.movable_id : null)
  if (finRecordId) {
    return {
      type: 'finance_record',
      id: finRecordId,
    }
  }

  // 8. Fallback a Financial Movement directo
  return {
    type: 'financial_movement',
    id: movement.id,
  }
}

const getMovementAttachableType = movement => getMovementAttachableTarget(movement).type
const getMovementAttachableId = movement => getMovementAttachableTarget(movement).id

const openAttachDialog = movement => {
  selectedMovementReceipt.value = movement
  isReceiptsDialogVisible.value = true
}

const previewMovementPhoto = (movement, index = 0) => {
  const atts = movement?.resolved_attachments || movement?.attachments || []
  if (!atts || atts.length === 0) {
    openAttachDialog(movement)

    return
  }
  currentPhotoMovement.value = movement
  currentPhotoList.value = atts
  currentPhotoIndex.value = index >= 0 && index < atts.length ? index : 0
  isPhotoViewerVisible.value = true
}

const currentActivePhoto = computed(() => {
  if (!currentPhotoList.value || currentPhotoList.value.length === 0) return null

  return currentPhotoList.value[currentPhotoIndex.value] || currentPhotoList.value[0]
})

const isCurrentPhotoAnImage = computed(() => {
  const photo = currentActivePhoto.value
  if (!photo) return false

  return photo.is_image || (photo.mime_type && photo.mime_type.startsWith('image/')) || /\.(jpg|jpeg|png|webp|gif)$/i.test(photo.file_name || photo.file_path || '')
})

const isDownloading = ref(false)

const downloadAttachment = async att => {
  if (!att) return
  isDownloading.value = true
  try {
    const url = getAttachmentUrl(att)
    const fileName = att.file_name || att.original_name || 'comprobante'

    const response = await fetch(url)
    if (!response.ok) throw new Error('Error al descargar archivo')
    const blob = await response.blob()
    const blobUrl = window.URL.createObjectURL(blob)
    const a = document.createElement('a')

    a.href = blobUrl
    a.download = fileName
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    window.URL.revokeObjectURL(blobUrl)
    showNotification('Descarga completada', 'success')
  } catch (error) {
    const a = document.createElement('a')

    a.href = getAttachmentUrl(att)
    a.download = att.file_name || 'comprobante'
    a.target = '_blank'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
  } finally {
    isDownloading.value = false
  }
}

const downloadFirstAttachment = movement => {
  const atts = movement?.resolved_attachments || movement?.attachments || []
  if (atts && atts.length > 0) {
    downloadAttachment(atts[0])
  } else {
    openAttachDialog(movement)
  }
}

const isMixedPayment = movement => {
  return Boolean(
    movement?.is_mixed_payment &&
    Array.isArray(movement?.payment_breakdown) &&
    movement.payment_breakdown.length > 1,
  )
}

const getBreakdownLegLabel = leg => {
  if (!leg) return 'Cuenta'
  if (leg.account_id && accounts.value.length > 0) {
    const acc = accounts.value.find(a => String(a.id) === String(leg.account_id))
    if (acc) {
      const resolved = acc.bank_name || acc.name || acc.account_name
      if (resolved) return cleanAccountName(resolved)
    }
  }

  return cleanAccountName(leg.account_name || 'Cuenta')
}

const isCashLeg = leg => {
  const accType = (leg?.account_type || '').toLowerCase()
  const label = getBreakdownLegLabel(leg).toLowerCase()
  const method = (leg?.payment_method || '').toLowerCase()

  return accType === 'cash' || label.includes('caja') || label.includes('efectivo') || method.includes('efectivo') || method === 'cash'
}

const formatMixedBreakdownSummary = movement => {
  if (!isMixedPayment(movement)) return ''

  return movement.payment_breakdown
    .map(leg => `${getBreakdownLegLabel(leg)}: ${formatCurrency(leg.amount)}`)
    .join(' | ')
}

onMounted(() => {
  loadAllMovementsData(true)
})

onActivated(() => {
  loadAllMovementsData(accounts.value.length === 0 || movements.value.length === 0)
})
</script>

<template>
  <div class="pa-4 pa-sm-6 movements-page">
    <!-- Encabezado Principal (Sin fondo de tarjeta) -->
    <div class="d-flex align-center justify-space-between flex-wrap mb-4 mb-md-6 gap-3 gap-md-4">
      <div class="d-flex align-center gap-3">
        <VAvatar color="primary" variant="tonal" rounded="lg" size="42" size-sm="44">
          <VIcon icon="ri-exchange-dollar-line" size="24" />
        </VAvatar>
        <div>
          <div class="d-flex align-center gap-2">
            <h1
              class="text-h5 text-sm-h4 font-weight-bold text-high-emphasis mb-0 operations-page-title d-flex align-center">
              Ingresos y Egresos
            </h1>
            <VChip size="small" color="primary" variant="tonal" class="font-weight-bold">
              {{ totalMovementsCount }} {{ totalMovementsCount === 1 ? 'registro' : 'registros' }}
            </VChip>
          </div>
          <p class="text-medium-emphasis mb-0 d-none d-sm-block">
            Administración financiera y control de movimientos de caja y cuentas
          </p>
        </div>
      </div>

      <!-- Botones de Acción -->
      <div class="d-flex align-center justify-end gap-2 flex-wrap ms-auto crud-header-actions">
        <VBtn color="primary" variant="elevated" size="default" prepend-icon="ri-add-circle-line"
          class="font-weight-bold elevation-1" @click="openIncomeDialog">
          Nuevo Ingreso
        </VBtn>
        <VBtn color="info" variant="flat" size="default" prepend-icon="ri-indeterminate-circle-line"
          class="font-weight-semibold" @click="openExpenseDialog">
          Nuevo Egreso
        </VBtn>
        <!--  <VBtn color="warning" variant="tonal" size="default" prepend-icon="ri-arrow-left-right-line"
          class="font-weight-semibold" @click="openTransferDialog">
          Nueva Transferencia
        </VBtn> -->
        <VBtn color="secondary" variant="outlined" size="default" prepend-icon="ri-file-pdf-line"
          class="font-weight-medium" :loading="isGeneratingPDF" @click="generatePDF">
          Exportar PDF
        </VBtn>
        <VBtn title="Actualizar datos" variant="outlined" color="secondary" prepend-icon="ri-refresh-line"
          size="default" class="font-weight-medium" :loading="loading" @click="() => loadMovements(false)">

        </VBtn>
      </div>
    </div>

    <!-- Tarjetas de Resumen KPI con colores tonales -->
    <VRow class="mb-5 d-none d-sm-flex">
      <!-- Total Ingresos -->
      <VCol cols="12" sm="6" md="4">
        <VCard
          class="pa-4 rounded-xl tonal-card bg-success-tonal border-success cursor-pointer transition-all hover-scale operations-kpi-card"
          :class="{ 'active-card border-2 elevation-3': filterType === 'income', 'opacity-60': filterType && filterType !== 'income' }"
          elevation="0" @click="filterType = filterType === 'income' ? '' : 'income'">
          <div class="d-flex align-center justify-space-between">
            <div>
              <span class="text-overline font-weight-bold text-success text-uppercase tracking-wider">
                Total Ingresos
              </span>
              <div class="text-h5 font-weight-extrabold text-high-emphasis mt-1 kpi-amount">
                {{ formatCurrency(totals.income) }}
              </div>
              <span class="text-caption text-medium-emphasis font-weight-medium">
                Suma total de ingresos registrados
              </span>
            </div>
            <VAvatar color="success" variant="elevated" size="42" class="elevation-2 kpi-avatar">
              <VIcon size="24" icon="ri-arrow-right-up-line" color="white" />
            </VAvatar>
          </div>
        </VCard>
      </VCol>

      <!-- Total Egresos -->
      <VCol cols="12" sm="6" md="4">
        <VCard
          class="pa-4 rounded-xl tonal-card bg-error-tonal border-error cursor-pointer transition-all hover-scale operations-kpi-card"
          :class="{ 'active-card border-2 elevation-3': filterType === 'expense', 'opacity-60': filterType && filterType !== 'expense' }"
          elevation="0" @click="filterType = filterType === 'expense' ? '' : 'expense'">
          <div class="d-flex align-center justify-space-between">
            <div>
              <span class="text-overline font-weight-bold text-error text-uppercase tracking-wider">
                Total Egresos
              </span>
              <div class="text-h5 font-weight-extrabold text-high-emphasis mt-1 kpi-amount">
                {{ formatCurrency(totals.expenses) }}
              </div>
              <span class="text-caption text-medium-emphasis font-weight-medium">
                Suma total de egresos registrados
              </span>
            </div>
            <VAvatar color="error" variant="elevated" size="42" class="elevation-2 kpi-avatar">
              <VIcon size="24" icon="ri-arrow-right-down-line" color="white" />
            </VAvatar>
          </div>
        </VCard>
      </VCol>

      <!-- Balance Neto -->
      <VCol cols="12" sm="12" md="4">
        <VCard
          class="pa-4 rounded-xl tonal-card bg-primary-tonal border-primary cursor-pointer transition-all hover-scale operations-kpi-card"
          :class="{ 'active-card border-2 elevation-3': filterType === '', 'opacity-60': filterType }" elevation="0"
          @click="filterType = ''">
          <div class="d-flex align-center justify-space-between">
            <div>
              <span class="text-overline font-weight-bold text-primary text-uppercase tracking-wider">
                Balance Neto
              </span>
              <div class="text-h5 font-weight-extrabold text-high-emphasis mt-1 kpi-amount">
                {{ formatCurrency(totals.balance) }}
              </div>
              <span class="text-caption text-medium-emphasis font-weight-medium">
                Diferencia Ingresos - Egresos
              </span>
            </div>
            <VAvatar color="primary" variant="elevated" size="42" class="elevation-2 kpi-avatar">
              <VIcon size="24" icon="ri-wallet-3-line" color="white" />
            </VAvatar>
          </div>
        </VCard>
      </VCol>
    </VRow>

    <!-- Barra de Filtros de Búsqueda -->
    <VCard class="pa-4 mb-6 rounded-xl border-light elevation-1">
      <div class="d-flex align-center justify-space-between mb-3">
        <div class="d-flex align-center gap-2 text-subtitle-2 font-weight-bold text-high-emphasis">
          <VIcon icon="ri-filter-3-line" size="18" color="primary" />
          <span>Filtros de Búsqueda</span>
        </div>

        <VBtn variant="text" color="error" size="small" prepend-icon="ri-filter-off-line" class="font-weight-semibold"
          @click="resetFilters">
          Limpiar Filtros
        </VBtn>
      </div>

      <VRow align="start" density="comfortable">
        <!-- Columna Izquierda (6 columnas): Búsqueda -->
        <VCol cols="12" md="6">
          <VTextField v-model="searchWorkOrder" prepend-inner-icon="ri-search-2-line"
            placeholder="Buscar por OT, Factura, Descripción..." hide-details clearable variant="outlined"
            density="compact" :loading="loading" />
        </VCol>

        <!-- Columna Derecha (6 columnas): Los 4 filtros restantes -->
        <VCol cols="12" md="6">
          <VRow align="center" density="compact">
            <!-- Filtrar por Mes -->
            <VCol cols="12" sm="6" md="3">
              <VSelect v-model="filterMonth" :items="monthsOptions" item-title="title" item-value="value" label="Mes"
                prepend-inner-icon="ri-calendar-event-line" hide-details variant="outlined" density="compact" />
            </VCol>

            <!-- Solo por el día -->
            <VCol cols="12" sm="6" md="3">
              <AppDateTimePicker v-model="filterSpecificDate" label="Por día" placeholder="Elegir día"
                variant="outlined" density="compact" hide-details clearable />
            </VCol>

            <!-- Rango de Fechas -->
            <VCol cols="12" sm="6" md="3">
              <AppDateTimePicker v-model="rangeDate" label="Rango de fechas" placeholder="Rango"
                :config="{ mode: 'range' }" variant="outlined" density="compact" hide-details clearable />
            </VCol>

            <!-- Filtrar por Tipo -->
            <VCol cols="12" sm="6" md="3">
              <VSelect v-model="filterType" :items="[
                { title: 'Todos', value: '' },
                { title: 'Ingresos', value: 'income' },
                { title: 'Egresos', value: 'expense' },
                { title: 'Transferencias', value: 'transfer' }
              ]" item-title="title" item-value="value" label="Tipo" prepend-inner-icon="ri-equalizer-line" hide-details
                variant="outlined" density="compact" />
            </VCol>
          </VRow>
        </VCol>
      </VRow>
    </VCard>

    <!-- Cargando -->
    <!-- Sin registros iniciales (Base de datos vacía) -->
    <VCard v-if="!loading && !movements.length" class="text-center pa-12 rounded-xl border-light elevation-1">
      <VAvatar color="primary" variant="tonal" size="80" class="mb-4">
        <VIcon icon="ri-inbox-line" size="42" color="primary" />
      </VAvatar>
      <h3 class="text-h6 font-weight-bold text-high-emphasis">
        No hay movimientos para mostrar
      </h3>
      <p class="text-body-2 text-medium-emphasis max-w-md mx-auto mt-1 mb-6">
        Intenta ajustar los filtros de búsqueda o registra un nuevo ingreso o egreso.
      </p>
      <div class="d-flex justify-center gap-3">
        <VBtn color="success" variant="elevated" prepend-icon="ri-add-line" class="font-weight-semibold"
          @click="openIncomeDialog">
          Agregar Ingreso
        </VBtn>
        <VBtn color="error" variant="elevated" prepend-icon="ri-subtract-line" class="font-weight-semibold"
          @click="openExpenseDialog">
          Agregar Egreso
        </VBtn>
      </div>
    </VCard>

    <!-- Contenedor v-else para movimientos existentes (Móvil + Desktop + Paginación) -->
    <div v-else>
      <!-- VISTA MÓVIL: TARJETAS TOUCH-FRIENDLY (d-md-none) -->
      <div class="d-md-none d-flex flex-column gap-4 mb-4 mobile-card-list-container">
        <div v-if="loading || isPageChanging" class="d-flex flex-column gap-3">
          <div v-for="n in 3" :key="n" class="pa-4 rounded-xl border bg-surface">
            <div class="shimmer-line w-50 mb-2" />
            <div class="shimmer-line w-75 mb-3" />
            <div class="shimmer-line w-40" />
          </div>
        </div>
        <div v-else-if="groupedMovements.length === 0" class="text-center pa-8 rounded-xl border bg-surface">
          <VAvatar size="56" color="primary" variant="tonal" class="mb-3">
            <VIcon size="28" icon="ri-inbox-line" />
          </VAvatar>
          <p class="text-body-1 font-weight-bold mb-1">
            Sin resultados para la búsqueda
          </p>
          <p class="text-caption text-medium-emphasis mb-0">
            Prueba cambiando el término de búsqueda o limpia el filtro.
          </p>
        </div>
        <div v-for="day in groupedMovements" v-else :key="`mob-day-${day.date}`" class="day-group-mobile">
          <!-- Cabecera de Día Móvil -->
          <div class="day-header-mobile">
            <div class="d-flex align-center justify-space-between flex-wrap gap-2 mb-1.5">
              <div class="d-flex align-center gap-2">
                <VAvatar color="primary" variant="elevated" size="28" rounded="lg" class="elevation-1 flex-shrink-0">
                  <VIcon icon="ri-calendar-event-line" size="15" color="white" />
                </VAvatar>
                <span class="text-subtitle-2 font-weight-bold text-high-emphasis">
                  {{ formatDateHeader(day.date) }}
                </span>
              </div>
              <div class="status-pill-clean status-transfer font-weight-bold">
                <span class="status-dot" />
                <span>{{ day.movements.length }} {{ day.movements.length === 1 ? 'mov.' : 'movs.' }}</span>
              </div>
            </div>
            <div
              class="d-flex align-center justify-space-between pt-1.5 border-t text-caption font-weight-bold flex-wrap gap-1">
              <div class="status-pill-clean status-paid text-caption">
                <span class="status-dot" />
                <span>+{{ formatCurrency(day.dailyIncome) }}</span>
              </div>
              <div class="status-pill-clean status-pending text-caption">
                <span class="status-dot" />
                <span>-{{ formatCurrency(day.dailyExpenses) }}</span>
              </div>
              <div class="status-pill-clean text-caption"
                :class="day.dailyBalance >= 0 ? 'status-transfer' : 'status-other'">
                <span class="status-dot" />
                <span>Neto: {{ formatCurrency(day.dailyBalance) }}</span>
              </div>
            </div>
          </div>

          <!-- Tarjetas de Movimientos del Día -->
          <div class="day-movements-list">
            <div v-for="movement in day.movements" :key="`mob-mov-${movement.id}`" class="mobile-movement-card">

              <!-- Fila Superior: N° Documento, OT, y Tipo -->
              <div class="d-flex align-center justify-space-between pb-2 border-b mb-2 flex-wrap gap-1.5">
                <div class="d-flex align-center gap-1.5 flex-wrap">
                  <span class="text-caption font-weight-black text-high-emphasis font-mono">
                    {{ getMovementInvoiceNumber(movement) }}
                  </span>
                  <span v-if="getMovementWorkOrderNumber(movement) !== '-'" class="ot-chip-badge">
                    <VIcon icon="ri-tools-line" size="11" class="me-0.5" />
                    {{ getMovementWorkOrderNumber(movement) }}
                  </span>
                </div>
                <div v-if="movement.type === 0 || movement.type === 'income'" class="status-pill-clean status-paid">
                  <span class="status-dot" />
                  <span>Ingreso</span>
                </div>
                <div v-else-if="movement.type === 1 || movement.type === 'expense'"
                  class="status-pill-clean status-pending">
                  <span class="status-dot" />
                  <span>Egreso</span>
                </div>
                <div v-else-if="movement.type === 'transfer'" class="status-pill-clean status-transfer">
                  <span class="status-dot" />
                  <span>Transfer.</span>
                </div>
                <div v-else class="status-pill-clean status-other">
                  <span class="status-dot" />
                  <span>{{ movement.type }}</span>
                </div>
              </div>

              <!-- Fila Central: Avatar, Descripción y Cuenta -->
              <div class="d-flex align-start gap-3 mb-2.5">
                <VAvatar size="40"
                  :color="(movement.type === 0 || movement.type === 'income') ? 'success' : ((movement.type === 1 || movement.type === 'expense') ? 'error' : 'info')"
                  variant="tonal" rounded="lg" class="flex-shrink-0 mt-0.5">
                  <VIcon
                    :icon="movement.type === 'transfer' ? 'ri-arrow-left-right-line' : ((movement.type === 0 || movement.type === 'income') ? 'ri-arrow-right-up-line' : 'ri-arrow-right-down-line')"
                    size="20" />
                </VAvatar>
                <div class="min-w-0 flex-grow-1">
                  <div class="font-weight-bold text-high-emphasis text-body-2 cursor-pointer"
                    @click="openMovementNoteDialog(movement)">
                    {{ formatMovementDescription(movement.description) }}
                  </div>
                  <div v-if="isMixedPayment(movement)" class="d-flex flex-column gap-0.5 mt-1">
                    <div v-for="(leg, legIdx) in movement.payment_breakdown" :key="leg.movement_id || legIdx"
                      class="d-flex align-center gap-1 text-caption" style="line-height: 1.35;">
                      <VIcon size="12" :color="isCashLeg(leg) ? 'success' : 'primary'"
                        :icon="isCashLeg(leg) ? 'ri-money-dollar-circle-line' : 'ri-bank-line'" />
                      <span class="font-weight-semibold text-high-emphasis">{{ getBreakdownLegLabel(leg) }}:</span>
                      <span class="font-mono font-weight-bold text-slate-700">{{ formatCurrency(leg.amount) }}</span>
                    </div>
                  </div>
                  <div v-else class="d-flex align-center gap-1.5 flex-wrap mt-1">
                    <span
                      v-if="accountsLoading"
                      class="shimmer-line"
                      style="width: 90px; height: 12px; display: inline-block;"
                    />
                    <span
                      v-else
                      class="text-caption font-weight-medium text-slate-700"
                    >
                      {{ getAccountName(movement) }}
                    </span>
                    <span class="text-caption text-medium-emphasis">·</span>
                    <span class="text-caption font-weight-bold text-medium-emphasis text-uppercase"
                      style="font-size: 10px;">
                      {{ getPaymentMethod(movement, accounts) }}
                    </span>
                  </div>
                </div>
              </div>

              <!-- Comprobante Preview si existe -->
              <div v-if="movement.resolved_attachments && movement.resolved_attachments.length > 0"
                class="d-flex align-center gap-2 mb-2 pa-2 rounded-lg bg-slate-50 border">
                <div v-if="hasImageAttachment(movement)" class="position-relative cursor-pointer"
                  @click="previewMovementPhoto(movement)">
                  <VAvatar size="34" rounded="md" class="border">
                    <VImg :src="getFirstImageUrl(movement)" cover />
                  </VAvatar>
                  <span v-if="movement.resolved_attachments.length > 1" class="attachment-count-badge">
                    +{{ movement.resolved_attachments.length - 1 }}
                  </span>
                </div>
                <span class="text-caption font-weight-medium text-medium-emphasis">
                  {{ movement.resolved_attachments.length }} {{ movement.resolved_attachments.length === 1 ?
                    'comprobante adjunto' : 'comprobantes adjuntos' }}
                </span>
                <VBtn size="x-small" variant="tonal" color="primary" class="ms-auto"
                  @click="previewMovementPhoto(movement)">
                  Ver
                </VBtn>
              </div>

              <!-- Fila Inferior: Monto y Acciones -->
              <div class="d-flex align-center justify-space-between pt-2 border-t flex-wrap gap-2">
                <div>
                  <span class="text-caption text-medium-emphasis d-block" style="font-size: 0.68rem;">MONTO</span>
                  <span class="text-h6 font-weight-black"
                    :class="(movement.type === 0 || movement.type === 'income') ? 'text-success' : ((movement.type === 1 || movement.type === 'expense') ? 'text-error' : 'text-info')">
                    {{ (movement.type === 0 || movement.type === 'income') ? '+' : ((movement.type === 1 ||
                      movement.type === 'expense') ? '-' : '') }}{{ formatCurrency(movement.amount) }}
                  </span>
                </div>

                <div class="d-flex align-center gap-1 ms-auto listing-item-actions">
                  <!-- Ver PDF Factura de Compra (SRI) si aplica -->
                  <VBtn v-if="movement.purchase_invoice?.id" icon="ri-file-check-line" size="small" variant="tonal"
                    color="success" class="rounded-lg" title="Ver y Descargar Factura de Compra (PDF SRI)"
                    @click="openPurchasePdfDialog(movement.purchase_invoice)" />
                  <!-- Ver Nota de Movimiento -->
                  <VBtn icon="ri-file-text-line" size="small" variant="tonal" color="secondary" class="rounded-lg"
                    title="Ver Nota" @click="openMovementNoteDialog(movement)" />
                  <!-- Adjuntar Comprobantes -->
                  <VBtn v-if="movement.type !== 'transfer'" icon="ri-attachment-2" size="small" variant="tonal"
                    color="primary" class="rounded-lg" title="Comprobantes" @click="openAttachDialog(movement)" />
                  <!-- Editar -->
                  <VBtn v-if="canEditMovement(movement)" icon="ri-pencil-line" size="small" variant="tonal"
                    color="warning" class="rounded-lg" title="Editar" @click="editMovement(movement)" />
                  <!-- Eliminar -->
                  <VBtn v-if="canDeleteMovement(movement)" icon="ri-delete-bin-line" size="small" variant="tonal"
                    color="error" class="rounded-lg" title="Eliminar" @click="deleteMovement(movement)" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Lista de Movimientos Unificada Desktop (d-none d-md-block) -->
      <VCard
        class="d-none d-md-block rounded-xl border overflow-hidden elevation-0 bg-surface table-card-responsive position-relative">
        <VProgressLinear v-if="loading || isPageChanging" indeterminate color="primary" height="3" class="position-absolute"
          style="top: 0; left: 0; right: 0; z-index: 10;" />

        <VTable hover class="movements-modern-table overflow-x-auto">
          <thead>
            <tr class="bg-grey-lighten-5">
              <th class="text-left font-weight-bold text-uppercase py-3" style="width: 130px; white-space: nowrap;">
                Documento
              </th>
              <th class="text-left font-weight-bold text-uppercase py-3" style="width: 120px; white-space: nowrap;">
                Fecha
              </th>
              <th class="text-center font-weight-bold text-uppercase py-3" style="width: 120px; white-space: nowrap;">
                Tipo
              </th>
              <th class="text-left font-weight-bold text-uppercase py-3" style="min-width: 220px;">
                Descripción
              </th>
              <th class="text-left font-weight-bold text-uppercase py-3" style="width: 180px; white-space: nowrap;">
                Cuenta / Método
              </th>
              <th class="text-center font-weight-bold text-uppercase py-3" style="width: 110px; white-space: nowrap;">
                Comprobante
              </th>
              <th class="text-right font-weight-bold text-uppercase py-3" style="width: 120px; white-space: nowrap;">
                Monto
              </th>
              <th class="text-center font-weight-bold text-uppercase py-3" style="width: 100px; white-space: nowrap;">
                Acciones
              </th>
            </tr>
          </thead>

          <!-- Cargando (Skeleton Rows) -->
          <tbody v-if="loading || isPageChanging">
            <tr v-for="n in 5" :key="'skel-mov-' + n" class="skeleton-row align-middle">
              <td class="py-4">
                <div class="shimmer-line" style="width: 80px; height: 16px;" />
                <div class="shimmer-line" style="width: 110px; height: 12px;" />
              </td>
              <td class="py-4">
                <div class="shimmer-line" style="width: 85px; height: 14px;" />
              </td>
              <td class="py-4 text-center">
                <div class="shimmer-chip mx-auto" style="width: 80px; height: 24px;" />
              </td>
              <td class="py-4">
                <div class="shimmer-line mb-1.5" style="width: 180px; height: 16px;" />
                <div class="shimmer-line" style="width: 110px; height: 12px;" />
              </td>
              <td class="py-4">
                <div class="d-flex align-center gap-2">
                  <div class="shimmer-circle" style="width: 30px; height: 30px; border-radius: 8px;" />
                  <div>
                    <div class="shimmer-line mb-1" style="width: 90px; height: 14px;" />
                    <div class="shimmer-line" style="width: 60px; height: 10px;" />
                  </div>
                </div>
              </td>
              <td class="py-4 text-center">
                <div class="shimmer-chip mx-auto" style="width: 34px; height: 34px; border-radius: 8px;" />
              </td>
              <td class="py-4 text-right">
                <div class="shimmer-line ms-auto" style="width: 70px; height: 18px;" />
              </td>
              <td class="py-4 text-center">
                <div class="d-flex justify-center align-center gap-1">
                  <div class="shimmer-button rounded" style="width: 32px; height: 32px;" />
                  <div class="shimmer-button rounded" style="width: 32px; height: 32px;" />
                </div>
              </td>
            </tr>
          </tbody>

          <!-- Sin resultados filtrados -->
          <tbody v-else-if="paginatedMovements.length === 0">
            <tr>
              <td colspan="8" class="text-center py-12 text-medium-emphasis">
                <VAvatar color="primary" variant="tonal" size="64" class="mb-3">
                  <VIcon icon="ri-inbox-line" size="32" color="primary" />
                </VAvatar>
                <div class="text-h6 font-weight-bold text-high-emphasis">
                  Sin resultados para la búsqueda
                </div>
                <div class="text-body-2 text-medium-emphasis mt-1">
                  Prueba cambiando el término de búsqueda o limpia el filtro aplicado.
                </div>
              </td>
            </tr>
          </tbody>

          <!-- Datos reales (Una fila por movimiento, sin agrupaciones) -->
          <tbody v-else>
            <tr v-for="movement in paginatedMovements" :key="movement.id" class="movement-table-row">
              <!-- 1. Documento y Orden de Trabajo -->
              <td class="py-3" style="white-space: nowrap;">
                <div class="d-flex flex-column cursor-pointer" title="Clic para ver nota completa y comprobantes"
                  @click="openMovementNoteDialog(movement)">
                  <div class="d-flex align-center gap-1.5">
                    <VIcon icon="ri-file-text-line" size="14" class="text-medium-emphasis flex-shrink-0" />
                    <span class="font-weight-bold text-body-2 font-mono text-high-emphasis">
                      {{ getMovementInvoiceNumber(movement) }}
                    </span>
                  </div>

                  <!-- Orden de Trabajo debajo, más pequeña y gris -->
                  <div v-if="getMovementWorkOrderNumber(movement) !== '-'"
                    class="d-flex align-center gap-1 text-caption text-medium-emphasis mt-0.5"
                    style="font-size: 0.72rem; line-height: 1.2;">
                    <VIcon icon="ri-tools-line" size="9" class="text-medium-emphasis flex-shrink-0" />
                    <span class="font-mono">OT: {{ getMovementWorkOrderNumber(movement) }}</span>
                  </div>
                </div>
              </td>

              <!-- 2. Fecha (En cada fila) -->
              <td class="py-3" style="white-space: nowrap;">
                <div class="d-flex align-center gap-1.5 text-body-2 font-weight-medium text-high-emphasis">
                  <VIcon icon="ri-calendar-line" size="14" class="text-slate-400 flex-shrink-0" />
                  <span>{{ formatDate(movement.entry_date) }}</span>
                </div>
              </td>

              <!-- 4. Tipo -->
              <td class="py-3 text-center" style="white-space: nowrap;">
                <div v-if="movement.type === 0 || movement.type === 'income'"
                  class="status-pill-clean status-paid d-inline-flex">
                  <span class="status-dot" />
                  <span>Ingreso</span>
                </div>
                <div v-else-if="movement.type === 1 || movement.type === 'expense'"
                  class="status-pill-clean status-pending d-inline-flex">
                  <span class="status-dot" />
                  <span>Egreso</span>
                </div>
                <div v-else-if="movement.type === 'transfer'" class="status-pill-clean status-transfer d-inline-flex">
                  <span class="status-dot" />
                  <span>Transfer.</span>
                </div>
                <div v-else class="status-pill-clean status-other d-inline-flex">
                  <span class="status-dot" />
                  <span>{{ movement.type }}</span>
                </div>
              </td>

              <!-- 5. Descripción -->
              <td class="py-3">
                <div class="cursor-pointer text-left font-weight-medium text-body-2 text-high-emphasis line-clamp-2"
                  title="Clic para ver nota completa y comprobantes" @click="openMovementNoteDialog(movement)">
                  {{ formatMovementDescription(movement.description) }}
                </div>
              </td>

              <!-- 6. Cuenta / Método -->
              <td class="py-3" style="white-space: nowrap;">
                <div v-if="isMixedPayment(movement)" class="d-flex flex-column gap-1 text-left">
                  <div v-for="(leg, legIdx) in movement.payment_breakdown" :key="leg.movement_id || legIdx"
                    class="d-flex align-center gap-1.5">
                    <VAvatar size="22" :color="isCashLeg(leg) ? 'success' : 'primary'" variant="tonal" rounded="md"
                      class="flex-shrink-0">
                      <VIcon size="13" :icon="isCashLeg(leg) ? 'ri-money-dollar-circle-line' : 'ri-bank-line'" />
                    </VAvatar>
                    <span class="text-caption font-weight-bold text-high-emphasis">
                      {{ getBreakdownLegLabel(leg) }}:
                    </span>
                    <span class="text-caption font-mono font-weight-bold text-medium-emphasis">
                      {{ formatCurrency(leg.amount) }}
                    </span>
                  </div>
                </div>
                <div v-else class="d-flex align-center gap-2">
                  <VAvatar size="30"
                    :color="getPaymentMethod(movement, accounts) === 'EFECTIVO' ? 'success' : 'primary'" variant="tonal"
                    rounded="lg" class="flex-shrink-0">
                    <VIcon size="16"
                      :icon="getPaymentMethod(movement, accounts) === 'EFECTIVO' ? 'ri-money-dollar-circle-line' : 'ri-bank-line'" />
                  </VAvatar>
                  <div class="d-flex flex-column text-left">
                    <span
                      v-if="accountsLoading"
                      class="shimmer-line mb-1"
                      style="width: 110px; height: 14px;"
                    />
                    <span
                      v-else
                      class="text-body-2 font-weight-bold text-high-emphasis"
                    >
                      {{ cleanAccountName(getAccountName(movement)) }}
                    </span>
                    <span class="text-medium-emphasis font-weight-semibold text-uppercase"
                      style="font-size: 0.68rem !important;">
                      {{ getPaymentMethod(movement, accounts) }}
                    </span>
                  </div>
                </div>
              </td>

              <!-- 7. Comprobante -->
              <td class="py-3 text-center" style="white-space: nowrap;">
                <div v-if="movement.resolved_attachments && movement.resolved_attachments.length > 0"
                  class="d-flex align-center justify-center gap-1">
                  <!-- Miniatura interactiva de foto -->
                  <div v-if="hasImageAttachment(movement)"
                    class="position-relative cursor-pointer attachment-thumb-wrapper"
                    title="Clic para ver foto en tamaño completo" @click="previewMovementPhoto(movement)">
                    <VAvatar size="34" rounded="lg" class="border elevation-1 attachment-thumbnail">
                      <VImg :src="getFirstImageUrl(movement)" cover />
                    </VAvatar>
                    <span v-if="movement.resolved_attachments.length > 1" class="attachment-count-badge">
                      +{{ movement.resolved_attachments.length - 1 }}
                    </span>
                  </div>

                  <!-- Icono si solo es PDF o documento -->
                  <VBtn v-else size="small" variant="tonal" color="primary" icon="ri-file-text-line"
                    title="Ver documento adjunto" @click="previewMovementPhoto(movement)" />

                  <!-- Botón rápido de descarga directa -->
                  <VBtn title="Descargar Foto / Comprobante" size="x-small" variant="text" color="secondary"
                    icon="ri-download-2-line" @click.stop="downloadFirstAttachment(movement)" />
                </div>

                <!-- Si no tiene comprobante aún -->
                <div v-else class="d-flex justify-center align-center">
                  <VBtn v-if="movement.type !== 'transfer'" size="x-small" variant="tonal" color="primary"
                    class="font-weight-medium rounded-pill px-2.5" prepend-icon="ri-attachment-2"
                    title="Adjuntar foto o comprobante" @click="openAttachDialog(movement)">
                    <span>Adjuntar</span>
                  </VBtn>
                  <span v-else class="text-caption text-disabled">—</span>
                </div>
              </td>

              <!-- 8. Monto -->
              <td class="py-3 text-right" style="white-space: nowrap;">
                <span class="text-subtitle-2 font-weight-bold font-mono"
                  :class="(movement.type === 0 || movement.type === 'income') ? 'text-success' : ((movement.type === 1 || movement.type === 'expense') ? 'text-error' : 'text-info')">
                  {{ (movement.type === 0 || movement.type === 'income') ? '+' : ((movement.type === 1 || movement.type
                    === 'expense') ? '-' : '') }}{{ formatCurrency(movement.amount) }}
                </span>
              </td>

              <!-- 9. Acciones -->
              <td class="py-3 text-center" style="white-space: nowrap;">
                <div class="d-flex align-center justify-center gap-1">


                  <!-- Botón Principal: Ver Nota y Comprobantes -->
                  <VBtn title="Ver Nota y Comprobantes" size="small" variant="tonal" color="info" icon="ri-eye-line"
                    @click="openMovementNoteDialog(movement)" />

                  <!-- Menú Más Opciones -->
                  <VBtn v-if="movement.type !== 'transfer'" size="small" color="secondary" variant="tonal"
                    icon="ri-more-2-line" title="Más opciones">
                    <VIcon icon="ri-more-2-line" size="18" />
                    <VMenu activator="parent" transition="slide-y-transition" align="end" location="bottom end">
                      <VList density="compact" elevation="4" class="py-1 rounded-lg border" min-width="220">
                        <VListItem v-if="movement.purchase_invoice?.id" prepend-icon="ri-file-pdf-2-line"
                          title="Ver Factura Compra (SRI)" class="text-success text-body-2 font-weight-medium"
                          @click="openPurchasePdfDialog(movement.purchase_invoice)" />

                        <VListItem :disabled="generatingSingleId === movement.id" prepend-icon="ri-file-pdf-line"
                          title="Descargar Nota PDF" class="text-info text-body-2"
                          @click="generateSinglePDF(movement)" />

                        <VListItem prepend-icon="ri-attachment-2" title="Adjuntar Comprobante"
                          class="text-secondary text-body-2" @click="openAttachDialog(movement)" />

                        <VListItem v-if="canEditMovement(movement)" prepend-icon="ri-edit-line" title="Editar Registro"
                          class="text-warning text-body-2" @click="editMovement(movement)" />

                        <VDivider v-if="canDeleteMovement(movement)" class="my-1" />

                        <VListItem v-if="canDeleteMovement(movement)" prepend-icon="ri-delete-bin-line"
                          title="Eliminar Registro" class="text-error text-body-2" @click="deleteMovement(movement)" />
                      </VList>
                    </VMenu>
                  </VBtn>
                </div>
              </td>
            </tr>
          </tbody>
        </VTable>
      </VCard>

      <!-- Paginación -->
      <VCard v-if="movements.length > 0" class="mt-4 rounded-xl border elevation-0 pa-4 bg-surface">
        <div class="d-flex flex-column flex-sm-row align-center justify-space-between gap-3 w-100">
          <div class="d-flex align-center gap-4 flex-wrap">
            <div class="text-body-2 text-medium-emphasis">
              Mostrando <strong class="text-high-emphasis">{{ paginatedMovements.length > 0 ? `${(currentPage - 1) * itemsPerPage + 1}–${(currentPage - 1) * itemsPerPage + paginatedMovements.length}` : 0 }}</strong> de <strong
                class="text-high-emphasis">{{ movements.length }}</strong> movimientos
            </div>
            <div class="d-flex align-center gap-2" style="min-width: 140px;">
              <span class="text-caption text-medium-emphasis">Por pág:</span>
              <VSelect v-model="itemsPerPage" :items="[10, 15, 25, 50, 100]" variant="outlined" density="compact"
                hide-details style="max-width: 95px;" @update:model-value="currentPage = 1" />
            </div>
          </div>
          <VPagination v-if="totalPages > 1" v-model="currentPage" :length="totalPages" :disabled="loading || isPageChanging"
            rounded="circle" :total-visible="$vuetify.display.xs ? 4 : 7"
            :size="$vuetify.display.xs ? 'small' : 'default'" density="comfortable" color="primary" class="my-0"
            @update:model-value="handlePageChange" />
        </div>
      </VCard>
    </div>

    <!-- Diálogos -->
    <IncomeDialog v-model="showIncomeDialog" :editing-movement="editingMovement" :is-saving="isSavingIncome"
      @saved="saveIncome" />
    <ExpenseDialog v-model="showExpenseDialog" :editing-movement="editingMovement" :is-saving="isSavingExpense"
      @saved="saveExpense" />
    <DeleteDialog v-model="showDeleteDialog" :movement="movementToDelete" @confirm="confirmDelete" />

    <!-- Diálogo de Aporte de Socio (VDialog) -->
    <AporteCreateDialog v-model="showAporteDialog" @created="() => loadMovements(false)" />
    <AporteEditDialog v-model="showAporteEditDialog" :aporte="editingAporte" @updated="() => loadMovements(false)" />
    <TransferDialog v-model="showTransferDialog" @transferred="onTransferCompleted" />

    <!-- Diálogo de Nota de Movimiento y Comprobantes -->
    <MovementReceiptNoteDialog v-if="selectedMovementForNote" v-model="isMovementNoteDialogVisible"
      :movement="selectedMovementForNote" :accounts="accounts" @updated="() => loadMovements(false)"
      @view-invoice="openInvoiceDetailFromNote" @view-sale="openSaleDetailFromNote"
      @view-work-order="openWorkOrderDetailFromNote" />

    <!-- Visor PDF de Factura de Compra (Formato SRI · Solo Taller) -->
    <InvoicePdfPreviewDialog v-model:is-dialog-visible="isPurchasePdfDialogVisible"
      :invoice="selectedPurchaseInvoiceForPdf" />

    <!-- Diálogos Especializados de Detalle Completo -->
    <InvoiceShowDialog v-if="isInvoiceShowDialogVisible" v-model:is-dialog-visible="isInvoiceShowDialogVisible"
      :invoice-selected="selectedInvoiceForShow" />

    <SaleViewDialog v-if="isSaleViewDialogVisible" v-model:is-dialog-visible="isSaleViewDialogVisible"
      :sale-data="selectedSaleData" />

    <WorkOrderViewDialog v-if="isWorkOrderDialogVisible" v-model:is-dialog-visible="isWorkOrderDialogVisible"
      :work-order-id="selectedWorkOrderId" />

    <!-- Diálogo de Gestión de Comprobantes Adjuntos -->
    <AttachReceiptsDialog v-if="selectedMovementReceipt" :is-dialog-visible="isReceiptsDialogVisible"
      :attachable-type="getMovementAttachableType(selectedMovementReceipt)"
      :attachable-id="getMovementAttachableId(selectedMovementReceipt)"
      :title="`Comprobantes de ${selectedMovementReceipt.description || getMovementDocNumber(selectedMovementReceipt)}`"
      :identifier="getMovementDocNumber(selectedMovementReceipt)" :party-name="selectedMovementReceipt.description"
      @update:is-dialog-visible="val => { isReceiptsDialogVisible = val; if (!val) selectedMovementReceipt = null; }"
      @updated="() => loadMovements(false)" />

    <!-- Lightbox / Visor de Fotos en Pantalla Completa con Descarga -->
    <VDialog v-model="isPhotoViewerVisible" max-width="920" scrollable class="photo-viewer-dialog">
      <VCard class="rounded-xl overflow-hidden elevation-10">
        <!-- Header del Visor Primary -->
        <VCardTitle
          class="d-flex align-center justify-space-between bg-primary text-white pa-3 pa-sm-4 flex-none gap-2">
          <div class="d-flex align-center gap-2 gap-sm-3 overflow-hidden me-1" style="min-width: 0; flex: 1 1 auto;">
            <VAvatar color="white" variant="tonal" size="36" rounded="lg" class="flex-shrink-0">
              <VIcon icon="ri-image-line" color="white" size="20" />
            </VAvatar>
            <div style="min-width: 0;" class="overflow-hidden">
              <div class="text-subtitle-1 font-weight-bold text-white leading-tight text-truncate">
                {{ currentActivePhoto?.file_name || 'Comprobante de Pago' }}
              </div>
              <div class="text-caption text-white opacity-80 text-truncate">
                Archivo {{ currentPhotoIndex + 1 }} de {{ currentPhotoList.length }}
                <span v-if="currentPhotoMovement"> • {{ getMovementDocNumber(currentPhotoMovement) }}</span>
              </div>
            </div>
          </div>
          <div class="d-flex align-center gap-1 gap-sm-2 flex-shrink-0">
            <!-- Botón de Descarga Principal -->
            <VBtn color="white" variant="tonal" size="small" class="font-weight-medium text-white me-1"
              :loading="isDownloading" @click="downloadAttachment(currentActivePhoto)">
              <VIcon icon="ri-download-2-line" :class="{ 'me-sm-1': true }" />
              <span class="d-none d-sm-inline">Descargar</span>
            </VBtn>
            <VBtn icon="ri-close-line" variant="text" color="white" size="small"
              @click="isPhotoViewerVisible = false" />
          </div>
        </VCardTitle>

        <!-- Cuerpo del Visor -->
        <VCardText class="pa-2 pa-sm-4 d-flex align-center justify-center position-relative"
          style="min-height: 380px; max-height: 75vh; overflow: auto; background: rgba(var(--v-theme-on-surface), 0.04);">
          <!-- Navegación Anterior -->
          <VBtn v-if="currentPhotoList.length > 1" icon="ri-arrow-left-s-line" variant="elevated" color="primary"
            class="position-absolute elevation-4" style="left: 12px; z-index: 10;" :disabled="currentPhotoIndex === 0"
            @click="currentPhotoIndex--" />

          <!-- Visualización de Imagen -->
          <div v-if="isCurrentPhotoAnImage" class="d-flex align-center justify-center w-100 h-100 pa-2">
            <img :src="getAttachmentUrl(currentActivePhoto)" :alt="currentActivePhoto?.file_name || 'Comprobante'"
              class="img-fluid rounded-xl elevation-4 border"
              style="max-width: 100%; max-height: 68vh; object-fit: contain; background: transparent;">
          </div>

          <!-- Visualización si es PDF -->
          <div v-else class="d-flex flex-column align-center justify-center pa-4 pa-sm-8 text-center">
            <VAvatar color="error" size="64" variant="tonal" class="mb-3">
              <VIcon icon="ri-file-pdf-2-line" size="36" />
            </VAvatar>
            <div class="text-subtitle-1 font-weight-bold mb-1 text-high-emphasis text-truncate"
              style="max-width: 280px;">
              Documento PDF
            </div>
            <div class="text-caption text-medium-emphasis mb-4 text-truncate" style="max-width: 280px;">
              {{ currentActivePhoto?.file_name }}
            </div>
            <div class="d-flex flex-column flex-sm-row gap-2 w-100 justify-center" style="max-width: 320px;">
              <VBtn color="primary" variant="elevated" prepend-icon="ri-external-link-line" target="_blank"
                :href="getAttachmentUrl(currentActivePhoto)" size="small">
                Abrir PDF en pestaña
              </VBtn>
              <VBtn color="success" variant="tonal" prepend-icon="ri-download-2-line" size="small"
                @click="downloadAttachment(currentActivePhoto)">
                Descargar PDF
              </VBtn>
            </div>
          </div>

          <!-- Navegación Siguiente -->
          <VBtn v-if="currentPhotoList.length > 1" icon="ri-arrow-right-s-line" variant="elevated" color="primary"
            class="position-absolute elevation-4" style="right: 12px; z-index: 10;"
            :disabled="currentPhotoIndex === currentPhotoList.length - 1" @click="currentPhotoIndex++" />
        </VCardText>

        <!-- Footer del Visor -->
        <VCardActions
          class="pa-3 pa-sm-4 bg-surface border-t d-flex flex-column flex-sm-row justify-space-between align-stretch align-sm-center flex-none gap-2">
          <div
            class="text-caption text-medium-emphasis font-weight-medium text-center text-sm-start order-1 order-sm-0">
            <span v-if="currentActivePhoto?.file_size">
              Tamaño: {{ (currentActivePhoto.file_size / 1024).toFixed(1) }} KB
            </span>
          </div>
          <div class="photo-viewer-buttons d-flex flex-column flex-sm-row gap-2 order-0 order-sm-1">
            <VBtn variant="elevated" color="primary" size="small" prepend-icon="ri-attachment-2"
              class="font-weight-medium"
              @click="() => { isPhotoViewerVisible = false; openAttachDialog(currentPhotoMovement); }">
              Gestionar Adjuntos
            </VBtn>
            <VBtn variant="outlined" prepend-icon="ri-close-line" color="secondary" size="small"
              class="font-weight-medium px-4" @click="isPhotoViewerVisible = false">
              Cerrar
            </VBtn>
          </div>
        </VCardActions>
      </VCard>
    </VDialog>
  </div>
</template>
<route lang="yaml">
meta:
  navActiveLink: 'movements-index'
</route>
