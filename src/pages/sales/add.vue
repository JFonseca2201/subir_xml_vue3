<script setup>
import { ref, computed, watch, onMounted, onActivated, nextTick } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { $api } from '@/utils/api'
import { useGlobalToast } from '@/composables/useGlobalToast'
import { useLoaderStore } from '@/stores/loader'
import { getBrandNameById } from '@/data/vehicleBrands.js'

import ClientFinalAddDialog from '@/components/inventory/clients/ClientFinalAddDialog.vue'
import ClientCompanyAddDialog from '@/components/inventory/clients/ClientCompanyAddDialog.vue'
import VehicleAddDialog from '@/components/inventory/vehicles/VehicleAddDialog.vue'
import AddServiceDialog from '@/components/inventory/product/AddServiceDialog.vue'
import ProductStockDialog from '@/components/inventory/product/ProductStockDialog.vue'
import SriInvoiceProgressDialog from '@/components/inventory/sales/SriInvoiceProgressDialog.vue'
import WorkOrderImportDialog from '@/components/inventory/sales/WorkOrderImportDialog.vue'
import SaleInvoiceConfirmDialog from '@/components/inventory/sales/SaleInvoiceConfirmDialog.vue'
import VSearch from '@/components/common/VSearch.vue'
import { useFormDraft } from '@/composables/useFormDraft'
import { useTaxConfig } from '@/composables/useTaxConfig'

const router = useRouter()
const route = useRoute()
const { showNotification } = useGlobalToast()
const loader = useLoaderStore()
const { taxPercent, taxRate } = useTaxConfig()
const userId = ref(null)

const getUserId = () => {
  const userData = JSON.parse(localStorage.getItem('user'))

  userId.value = userData ? userData.id : null
}

const formRef = ref(null)
const isLoading = ref(true)
const isSavingDraft = ref(false)
const isDispatching = ref(false)
const isSubmitting = ref(false)
// No incluir loader.loading global: cada búsqueda ($api en VSearch) activa el loader y deshabilitaba el VForm impidiendo escoger cliente/vehículo
const isProcessing = computed(() => isSubmitting.value || isSavingDraft.value || isDispatching.value)
const showValidationError = ref(false)
const validationErrorMessage = ref('')
const isConfirmInvoiceDialogVisible = ref(false)
const isSriProgressDialogVisible = ref(false)
const sriSalePayload = ref({})
const sriAmbiente = ref(localStorage.getItem('sri_ambiente') || '1')

const triggerValidationError = message => {
  showValidationError.value = true
  validationErrorMessage.value = message
  showNotification(message, 'warning')
}

const scrollToPaymentConditions = () => {
  const el = document.getElementById('payment-conditions-section')
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }
}


// Opciones
const documentTypes = [
  { title: 'Nota de Venta', value: 'sale_note' },
  { title: 'Factura', value: 'invoice' },
]

const paymentStatuses = [
  { title: 'Pagado', value: 'paid' },
  { title: 'Parcial', value: 'partial' },
  { title: 'Pendiente', value: 'pending' },
]

const paymentMethods = [
  { title: 'Efectivo', value: 'Efectivo' },
  { title: 'Transferencia', value: 'Transferencia' },
  { title: 'Tarjeta de Crédito', value: 'Tarjeta de Crédito' },
  { title: 'Tarjeta de Débito', value: 'Tarjeta de Débito' },
]

const clients = ref([])
const vehicles = ref([])
const products = ref([])
const accounts = ref([])
const employees = ref([])

// Estado del formulario
const getLocalDateString = () => {
  const tzOffset = (new Date()).getTimezoneOffset() * 60000

  return new Date(Date.now() - tzOffset).toISOString().split('T')[0]
}

const sale = ref({
  document_type: 'invoice',
  document_number: '',
  client_id: null,
  vehicle_id: null,
  quote_id: null,
  quote_number: null,
  work_order_id: null,
  work_order_number: null,
  work_order_date: null,
  mileage: null,
  service_date: getLocalDateString(),
  payment_status: 'paid',
  is_credited: false,
  payment_method: null,
  observations: '',
  technicians: [],
  items: [],
  user_id: userId.value,
})

const resetSaleForm = () => {
  sale.value = {
    document_type: 'invoice',
    document_number: '',
    client_id: null,
    vehicle_id: null,
    quote_id: null,
    quote_number: null,
    work_order_id: null,
    work_order_number: null,
    work_order_date: null,
    mileage: null,
    service_date: getLocalDateString(),
    payment_status: 'paid',
    is_credited: false,
    payment_method: null,
    observations: '',
    technicians: [],
    items: [],
    user_id: userId.value,
  }
  selectedClient.value = null
  selectedVehicle.value = null
  clientVehicles.value = []
  showVehicleSuggestionDialog.value = false
  importedWorkOrderAdvances.value = []
  paymentDistributions.value = []
  lastLoadedWorkOrderId.value = null
  isImportingWorkOrder.value = false
  initializePaymentDistribution()
}

const cancelAndReturn = () => {
  clearDraft()
  resetSaleForm()
  router.push('/sales/list')
}

// Autoguardado inteligente de borrador para evitar pérdida de datos si se cierra la sesión por imprevisto
const { hasDraft, draftTimestamp, clearDraft, discardDraft, restoreDraft, checkHasDraft } = useFormDraft(
  'sale_add',
  sale,
  {
    autoRestore: false,
    excludeFields: ['document_number'],
    clearOnRouteLeave: true,
    resetForm: resetSaleForm,
    isMeaningful: data => {
      return !!(
        data.client_id ||
        (data.items && data.items.length > 0) ||
        (data.observations && data.observations.trim()) ||
        data.vehicle_id ||
        data.work_order_id ||
        data.quote_id
      )
    },
    validateDraft: draftData => {
      if (draftData?.document_number && nextGlobalNumber.value) {
        const draftNum = parseInt(String(draftData.document_number).replace(/\D/g, '')) || 0
        const currentNextNum = parseInt(String(nextGlobalNumber.value).replace(/\D/g, '')) || 0
        if (draftNum > 0 && currentNextNum > 0 && draftNum < currentNextNum) {
          return false
        }
      }
      return true
    },
  }
)

// Regla de campo obligatorio que acepta 0 como valor válido
const positiveNumberRule = v => v >= 0 || 'El valor no puede ser negativo'

const requiredRule = v => (
  v !== null &&
  v !== undefined &&
  v !== '' &&
  !(typeof v === 'number' && Number.isNaN(v))
) || 'Campo obligatorio'

const hasDifferentWorkOrderDate = computed(() => {
  if (!sale.value.work_order_date || !sale.value.service_date) return false
  const woD = String(sale.value.work_order_date).split('T')[0].split(' ')[0]
  const svD = String(sale.value.service_date).split('T')[0].split(' ')[0]
  return woD !== svD
})

// Pagos distribuidos y anticipos de OT
const paymentDistributions = ref([])
const importedWorkOrderAdvances = ref([])

const importedWorkOrderTotalAdvances = computed(() => {
  return importedWorkOrderAdvances.value.reduce((sum, a) => sum + (parseFloat(a.amount) || 0), 0)
})

const balanceToCollectToday = computed(() => {
  const currentTotal = typeof total.value !== 'undefined' && total.value ? Number(total.value) : 0

  return Math.max(0, currentTotal - importedWorkOrderTotalAdvances.value)
})

// Inicializar con un pago distribuido cuando sea al contado o cuando hay items (sin método seleccionado por defecto)
const initializePaymentDistribution = () => {
  const targetAmount = balanceToCollectToday.value
  if (!paymentDistributions.value || paymentDistributions.value.length === 0) {
    paymentDistributions.value = [{
      account_id: null,
      amount: targetAmount,
      payment_method: null,
    }]
  } else if (paymentDistributions.value.length === 1 && !paymentDistributions.value[0].payment_method) {
    paymentDistributions.value[0].amount = targetAmount
  }
}

// Sincronizar cuenta de Efectivo cuando carguen las cuentas si ya se seleccionó Efectivo
watch(accounts, newAccounts => {
  if (newAccounts && newAccounts.length > 0 && paymentDistributions.value && paymentDistributions.value.length > 0) {
    const cajaChica = newAccounts.find(acc => acc.id === 1 || acc.name?.toLowerCase().includes('caja')) || newAccounts.find(acc => acc.type === 'cash')
    const defId = cajaChica ? cajaChica.id : (newAccounts[0]?.id || null)

    paymentDistributions.value.forEach(dist => {
      if (dist.payment_method === 'Efectivo' && !dist.account_id) {
        dist.account_id = defId
      }
    })
  }
}, { immediate: true, deep: true })

// Sincronizar sale.payment_method con las distribuciones
watch(paymentDistributions, newDists => {
  if (!sale.value.is_credited && newDists && newDists.length > 0) {
    const methods = [...new Set(newDists.map(d => d.payment_method).filter(Boolean))]
    if (methods.length === 1) {
      sale.value.payment_method = methods[0]
    } else if (methods.length > 1) {
      sale.value.payment_method = methods.join(', ')
    } else {
      sale.value.payment_method = null
    }
  }
}, { deep: true })

// Manejadores claros para Contado / Crédito
const setContado = () => {
  sale.value.is_credited = false
  sale.value.payment_status = 'paid'
  sale.value.payment_method = null
  initializePaymentDistribution()
}

const setCredito = () => {
  sale.value.is_credited = true
  sale.value.payment_status = 'pending'
  paymentDistributions.value = []
  sale.value.payment_method = 'Crédito / Pendiente'
}

const onCreditChange = () => {
  if (sale.value.is_credited) {
    setContado()
  } else {
    setCredito()
  }
}

// Watcher reactivo: si no es crédito y la lista de pagos está vacía, auto-inicializar inmediatamente
watch(() => sale.value.is_credited, isCredited => {
  if (!isCredited && (!paymentDistributions.value || paymentDistributions.value.length === 0)) {
    initializePaymentDistribution()
  }
})

// Watch para cuando cambia el estado de pago directamente en el selector
watch(() => sale.value.payment_status, newStatus => {
  if (newStatus === 'pending') {
    sale.value.is_credited = true
    paymentDistributions.value = []
    sale.value.payment_method = 'Crédito / Pendiente'
  } else {
    if (newStatus === 'paid') {
      sale.value.is_credited = false
    }
    initializePaymentDistribution()
  }
})

// Variable reactiva para almacenar el número real desde el backend
const nextGlobalNumber = ref('')

// Generar número de documento
const generateDocumentNumber = type => {
  return nextGlobalNumber.value || '000000000'
}

const isLinkedToWorkOrder = computed(() => !!sale.value.work_order_id)

// Watch para regenerar número cuando cambia el tipo de documento
const onDocumentTypeChange = async () => {
  // Obtener el secuencial correcto según el tipo de documento
  try {
    const docType = sale.value.document_type
    const nextNumberRes = await $api(`sales/next-number?document_type=${docType}`)

    nextGlobalNumber.value = nextNumberRes?.data || '000000000'
    sale.value.document_number = generateDocumentNumber(sale.value.document_type)
  } catch (error) {
    console.error('Error al obtener secuencial:', error)
  }
  sale.value.payment_status = sale.value.is_credited ? 'pending' : 'paid'
}

// Estado de diálogos y manejadores
const isClientFinalAddDialogVisible = ref(false)
const isClientCompanyAddDialogVisible = ref(false)
const isVehicleAddDialogVisible = ref(false)
const isWorkOrderImportDialogVisible = ref(false)
const isAddServiceDialogVisible = ref(false)
const isQuickStockDialogVisible = ref(false)
const selectedStockProduct = ref(null)
const pendingProductAfterStock = ref(null) // { product, mode: 'add' | 'increment' | 'set_qty', targetQty?: number }
const stockErrorProductId = ref(null)
const stockDialogRequiredQty = ref(0)

const loadClients = async () => {
  try {
    const clientsRes = await $api('clients', { params: { per_page: 1000 } })
    if (Array.isArray(clientsRes)) clients.value = clientsRes
    else if (clientsRes?.clients && Array.isArray(clientsRes.clients)) clients.value = clientsRes.clients
    else if (clientsRes?.data && Array.isArray(clientsRes.data)) clients.value = clientsRes.data
  } catch (error) {
    console.error('Error al recargar clientes:', error)
  }
}

const loadVehicles = async () => {
  try {
    const vehiclesRes = await $api('vehicles', { params: { per_page: 1000 } })
    let rawVehicles = []
    if (Array.isArray(vehiclesRes)) rawVehicles = vehiclesRes
    else if (vehiclesRes?.vehicles && Array.isArray(vehiclesRes.vehicles)) rawVehicles = vehiclesRes.vehicles
    else if (vehiclesRes?.data && Array.isArray(vehiclesRes.data)) rawVehicles = vehiclesRes.data

    vehicles.value = rawVehicles.map(v => {
      const brandId = typeof v.brand === 'object' ? v.brand.id : v.brand
      const brandName = brandId ? getBrandNameById(brandId) : ''
      const parts = [v.license_plate, brandName, v.model].filter(p => p !== undefined && p !== null)
      const displayTitle = parts.length > 0 ? parts.join(' - ') : v.license_plate || 'Vehículo'

      return {
        ...v,
        brand: brandId,
        displayTitle,
      }
    })
  } catch (error) {
    console.error('Error al recargar vehículos:', error)
  }
}

const selectedClient = ref(null)
const selectedVehicle = ref(null)
const clientVehicles = ref([])
const isLoadingClientVehicles = ref(false)
const showVehicleSuggestionDialog = ref(false)

const fetchClientVehicles = async clientId => {
  if (!clientId) {
    clientVehicles.value = []
    showVehicleSuggestionDialog.value = false
    return
  }
  isLoadingClientVehicles.value = true
  try {
    const vRes = await $api('vehicles/search', { params: { client_id: clientId, limit: 50 } })
    clientVehicles.value = vRes?.data || vRes?.vehicles || (Array.isArray(vRes) ? vRes : [])
    if (clientVehicles.value.length > 1 && !selectedVehicle.value) {
      showVehicleSuggestionDialog.value = true
    }
  } catch (e) {
    console.warn('Error cargando vehículos del cliente:', e)
    clientVehicles.value = []
  } finally {
    isLoadingClientVehicles.value = false
  }
}

const selectSuggestedVehicle = veh => {
  selectedVehicle.value = veh
  showVehicleSuggestionDialog.value = false
}

const dismissSuggestedVehicle = veh => {
  if (veh && veh.id !== undefined) {
    clientVehicles.value = clientVehicles.value.filter(v => v.id !== veh.id)
  } else {
    clientVehicles.value = []
  }
}

watch(() => selectedClient.value, async (newVal, oldVal) => {
  if (newVal && newVal.id) {
    sale.value.client_id = newVal.id
    if (!newVal.email) {
      try {
        const res = await $api(`clients/${newVal.id}`)
        const fullClient = res.client || res.data || res
        if (fullClient && fullClient.email && selectedClient.value?.id === newVal.id) {
          selectedClient.value = { ...newVal, ...fullClient }
        }
      } catch (e) {
        console.warn('Error fetching full client:', e)
      }
    }

    // Cargar vehículos registrados del cliente solo cuando cambia de cliente
    if (!oldVal || oldVal.id !== newVal.id) {
      await fetchClientVehicles(newVal.id)
    }
  } else {
    sale.value.client_id = null
    clientVehicles.value = []
    showVehicleSuggestionDialog.value = false
  }
})

watch(() => selectedVehicle.value, async newVal => {
  if (newVal && newVal.id) {
    sale.value.vehicle_id = newVal.id

    if (!newVal.color) {
      try {
        const fullVehicle = await $api(`vehicles/${newVal.id}`)
        if (fullVehicle && (fullVehicle.id || fullVehicle.vehicle?.id)) {
          selectedVehicle.value = { ...newVal, ...(fullVehicle.vehicle || fullVehicle) }
        }
      } catch (e) {
        console.warn('Error fetching full vehicle:', e)
      }
    }

    // Si aún no se ha seleccionado cliente en la venta/factura, auto-asignar el dueño del vehículo
    const targetClientId = newVal.client_id || newVal.client?.id
    if (targetClientId && !selectedClient.value) {
      if (newVal.client && (newVal.client.name || newVal.client.full_name)) {
        selectedClient.value = newVal.client
      } else {
        try {
          const res = await $api(`clients/${targetClientId}`)

          selectedClient.value = res.client || res.data || res
        } catch (e) {
          console.warn('Error fetching client for vehicle:', e)
        }
      }
    }
  } else {
    sale.value.vehicle_id = null
  }
})

const isVehicleOwnerDifferentFromClient = computed(() => {
  if (!selectedVehicle.value || !selectedClient.value) return false
  const vehicleClientId = selectedVehicle.value.client_id || selectedVehicle.value.client?.id

  return !!(vehicleClientId && vehicleClientId !== selectedClient.value.id)
})

const getVehicleOwnerName = computed(() => {
  if (!selectedVehicle.value) return ''
  const owner = selectedVehicle.value.client
  if (owner) {
    return owner.full_name || (owner.name + (owner.surname ? ' ' + owner.surname : ''))
  }

  return ''
})

const setClientToVehicleOwner = () => {
  if (selectedVehicle.value?.client) {
    selectedClient.value = selectedVehicle.value.client
  }
}

const isAssigningDefaultVehicle = ref(false)

const assignDefaultVehicle = async () => {
  isAssigningDefaultVehicle.value = true
  try {
    const params = {}
    if (sale.value.client_id) {
      params.client_id = sale.value.client_id
    }
    const res = await $api('vehicles/default', { params })
    const defVehicle = res.vehicle || res.data || res
    if (defVehicle && defVehicle.id) {
      selectedVehicle.value = defVehicle
      sale.value.vehicle_id = defVehicle.id
      if (defVehicle.client_id && !sale.value.client_id) {
        selectedClient.value = defVehicle.client
      }
    }
  } catch (error) {
    console.error('Error al asignar vehículo por defecto:', error)
    showNotification('Error al obtener vehículo por defecto', 'error')
  } finally {
    isAssigningDefaultVehicle.value = false
  }
}

const handleClientAdded = async clientData => {
  if (clientData) {
    const clientObj = clientData.client || clientData.data || clientData

    await loadClients()

    selectedClient.value = clientObj
  }
}

const handleVehicleAdded = async vehicleData => {
  if (vehicleData) {
    const vehicle = vehicleData.vehicle || vehicleData

    await loadClients()
    await loadVehicles()

    selectedVehicle.value = vehicle
  }
}

const handleServiceAdded = async newService => {
  if (newService) {
    const mappedService = {
      ...newService,
      searchText: `${newService.sku || ''} ${newService.code || ''} ${newService.name || ''} ${newService.description || ''}`.toLowerCase(),
      displayTitle: newService.description || newService.name || '',
    }


    // Inyectar en el listado de productos de búsqueda
    products.value = [mappedService, ...products.value]

    // Agregar directamente al carrito
    onProductSelected(mappedService)
  }
}


// Función para seleccionar una orden de trabajo
const applyWorkOrderTechnicians = workOrder => {
  sale.value.technicians = (workOrder.technicians || []).map(t => t.id)
}

const applyWorkOrderToSale = async workOrder => {
  sale.value.work_order_id = workOrder.id
  sale.value.work_order_number = workOrder.number
  sale.value.work_order_date = workOrder.date ? workOrder.date.split(' ')[0] : ''
  sale.value.client_id = workOrder.client_id
  sale.value.vehicle_id = workOrder.vehicle_id
  sale.value.mileage = workOrder.mileage
  sale.value.service_date = getLocalDateString()
  if (workOrder.observations) {
    sale.value.observations = workOrder.observations
  }
  applyWorkOrderTechnicians(workOrder)

  if (workOrder.client) {
    selectedClient.value = workOrder.client
  } else if (workOrder.client_id) {
    try {
      const clientRes = await $api(`clients/${workOrder.client_id}`)

      selectedClient.value = clientRes.client || clientRes.data || clientRes
    } catch (e) {
      console.error('Error al cargar cliente de la OT:', e)
    }
  }

  if (workOrder.vehicle) {
    selectedVehicle.value = workOrder.vehicle
  } else if (workOrder.vehicle_id) {
    try {
      const vehicleRes = await $api(`vehicles/${workOrder.vehicle_id}`)

      selectedVehicle.value = vehicleRes.vehicle || vehicleRes.data || vehicleRes
    } catch (e) {
      console.error('Error al cargar vehículo de la OT:', e)
    }
  } else {
    selectedVehicle.value = null
    sale.value.vehicle_id = null
  }

  // Importar items de la orden de trabajo
  if (workOrder.items && workOrder.items.length > 0) {
    sale.value.items = workOrder.items.map(item => {
      let matchedProduct = item.product || null
      if (!matchedProduct && item.product_id) {
        matchedProduct = products.value.find(p => p.id === item.product_id)
      }
      if (matchedProduct) {
        const existingIdx = products.value.findIndex(p => p.id === matchedProduct.id)
        if (existingIdx >= 0) {
          products.value[existingIdx] = { ...products.value[existingIdx], ...matchedProduct }
        } else {
          products.value.push(matchedProduct)
        }
      }

      const isService = item.type === 'service' ||
        matchedProduct?.item_type === 2 ||
        (matchedProduct?.categorie && matchedProduct.categorie.title && matchedProduct.categorie.title.includes('SERVICIO'))

      return {
        product_id: item.product_id,
        description: item.description,
        quantity: item.quantity,
        price: item.unit_price || item.price || 0,
        discount: item.discount || 0,
        subtotal: item.subtotal,
        type: isService ? 'service' : 'product',
        item_type: isService ? 2 : 1,
        sku: item.product?.sku || item.product?.code || item.sku || '',
        stock: Number(matchedProduct?.stock !== undefined ? matchedProduct.stock : (item.stock ?? 0)),
        product: matchedProduct,
      }
    })
  }

  // Cargar abonos previos de la OT
  importedWorkOrderAdvances.value = workOrder.advances || []
  try {
    const advRes = await $api(`work-orders/${workOrder.id}/advances`)
    if (advRes?.data?.advances) {
      importedWorkOrderAdvances.value = advRes.data.advances
    }
  } catch (e) {
    console.warn('Error fetching OT advances:', e)
  }

  initializePaymentDistribution()

  if (importedWorkOrderTotalAdvances.value > 0) {
    showNotification(`OT importada con anticipo previo de $${importedWorkOrderTotalAdvances.value.toFixed(2)}. Saldo a cobrar hoy: $${balanceToCollectToday.value.toFixed(2)}`, 'success')
  } else {
    showNotification('Orden de trabajo importada exitosamente', 'success')
  }
}

const selectWorkOrder = async workOrder => {
  await applyWorkOrderToSale(workOrder)
  isWorkOrderImportDialogVisible.value = false
}

// Abrir diálogo de importación de órdenes de trabajo
const openWorkOrderImportDialog = () => {
  isWorkOrderImportDialogVisible.value = true
}

const searchProduct = ref(null)
const isClearingSearch = ref(false)

// Helpers
const getClientName = c => {
  if (!c) return 'Cliente'

  return c.full_name || c.name || `${c.first_name || ''} ${c.last_name || ''}`.trim() || 'Cliente'
}

// Carga inicial
const loadInitialData = async () => {
  isLoading.value = true
  try {
    // Cargar datos en paralelo optimizado
    const [clientsRes, vehiclesRes, productsRes, accountsRes, salesRes, workOrdersRes, employeesRes, nextNumberRes, sucursalRes] = await Promise.all([
      Promise.resolve([]),
      Promise.resolve([]),
      $api('products', { params: { per_page: 1000 } }),
      $api('accounts', { params: { per_page: 100 } }),
      Promise.resolve([]),
      Promise.resolve([]),
      $api('employees', { params: { per_page: 1000 } }),
      $api('sales/next-number?document_type=' + (route.query.doc_type || route.query.type || sale.value.document_type || 'invoice')),
      $api(`sucursales/${JSON.parse(localStorage.getItem('user') || '{}')?.sucursale_id || localStorage.getItem('sucursal_id') || 1}`).catch(() => null),
    ])

    if (sucursalRes?.sucursal?.ambiente) {
      sriAmbiente.value = String(sucursalRes.sucursal.ambiente)
    }

    const extractArray = (res, key) => {
      if (Array.isArray(res)) return res
      if (res?.[key] && Array.isArray(res[key])) return res[key]
      if (res?.[key]?.data && Array.isArray(res[key].data)) return res[key].data
      if (res?.data && Array.isArray(res.data)) return res.data
      if (res?.data?.data && Array.isArray(res.data.data)) return res.data.data

      return []
    }

    clients.value = extractArray(clientsRes, 'clients')

    const rawVehicles = extractArray(vehiclesRes, 'vehicles')

    // Agregar campo de búsqueda combinado para vehículos
    vehicles.value = rawVehicles.map(v => {
      const brandId = typeof v.brand === 'object' ? v.brand.id : v.brand
      const brandName = brandId ? getBrandNameById(brandId) : ''
      const parts = [v.license_plate, brandName, v.model].filter(p => p !== undefined && p !== null)
      const displayTitle = parts.length > 0 ? parts.join(' - ') : v.license_plate || 'Vehículo'

      return {
        ...v,
        brand: brandId,
        displayTitle,
      }
    })

    const rawProducts = extractArray(productsRes, 'products')

    // Agregar campo de búsqueda combinado para productos
    products.value = rawProducts.map(p => ({
      ...p,
      searchText: `${p.sku || ''} ${p.code || ''} ${p.name || ''} ${p.description || ''}`.toLowerCase(),
      displayTitle: p.description || p.name || '',
    }))
    accounts.value = extractArray(accountsRes, 'accounts').map(acc => {
      const cleaned = (acc.name || '')
        .replace(/\(EFECTIVO\)/gi, '')
        .replace(/\(TRANSFERENCIA\)/gi, '')
        .replace(/\(EFECTIVO\s*\/\s*CAJA\)/gi, '')
        .trim()

      return {
        ...acc,
        name: acc.bank_name ? `${acc.bank_name} (${cleaned})` : cleaned,
      }
    })
    employees.value = extractArray(employeesRes, 'employees')

    // Asignar el correlativo global desde el backend
    nextGlobalNumber.value = nextNumberRes?.data || '000000000'

    sale.value.document_number = generateDocumentNumber(sale.value.document_type)

    // Validar si el borrador guardado pertenece a una venta que ya fue salvada
    if (!route.query.work_order_id && !route.query.quote_id) {
      const isValid = checkHasDraft(draftData => {
        if (!draftData) return false
        if (draftData.document_number) {
          const draftNum = parseInt(String(draftData.document_number).replace(/\D/g, '')) || 0
          const currentNextNum = parseInt(String(nextGlobalNumber.value).replace(/\D/g, '')) || 0
          if (draftNum > 0 && currentNextNum > 0 && draftNum < currentNextNum) {
            console.log(`[sales/add] Borrador descartado: La venta #${draftData.document_number} ya fue guardada en el sistema.`)
            return false
          }
        }
        return true
      })

      if (isValid) {
        const freshDocNumber = sale.value.document_number
        restoreDraft()
        sale.value.document_number = freshDocNumber
      }
    }

  } catch (error) {
    console.error('Error al cargar datos:', error)
    showNotification('Error al cargar datos iniciales', 'error')
  }
}

// Refrescar inventario de productos en memoria
const refreshProducts = async () => {
  try {
    const productsRes = await $api('products', { params: { per_page: 1000 } })
    const extractArray = (res, key) => {
      if (Array.isArray(res)) return res
      if (res?.[key] && Array.isArray(res[key])) return res[key]
      if (res?.[key]?.data && Array.isArray(res[key].data)) return res[key].data
      if (res?.data && Array.isArray(res.data)) return res.data
      if (res?.data?.data && Array.isArray(res.data.data)) return res.data.data
      return []
    }
    const rawProducts = extractArray(productsRes, 'products')
    products.value = rawProducts.map(p => ({
      ...p,
      searchText: `${p.sku || ''} ${p.code || ''} ${p.name || ''} ${p.description || ''}`.toLowerCase(),
      displayTitle: p.description || p.name || '',
    }))

    // Sincronizar el stock en los items ya agregados al detalle
    sale.value.items.forEach(item => {
      if (item.product_id) {
        const prod = products.value.find(p => p.id === item.product_id)
        if (prod && prod.stock !== undefined) {
          item.stock = Number(prod.stock)
        }
      }
    })
  } catch (error) {
    console.error('Error al refrescar productos:', error)
  }
}

// Gestión del detalle (items)
const removeItem = index => {
  sale.value.items.splice(index, 1)
}

const addTemporaryProduct = () => {
  sale.value.items.push({
    product_id: null,
    description: 'Producto Temporal',
    quantity: 1,
    price: 0,
    discount: 0,
    type: 'product',
    sku: '',
  })
}

const isServiceItem = item => {
  if (!item) return false
  if (item.type === 'service') return true
  if (item.type === 'product') return false
  if (item.item_type === 2) return true
  if (item.item_type === 1) return false
  if (item.product?.item_type === 2) return true
  if (item.product?.item_type === 1) return false
  const itemSku = item.sku || item.product?.sku || ''

  const product = products.value.find(p =>
    (item.product_id && p.id === item.product_id) ||
    (itemSku && (p.sku === itemSku || p.code === itemSku || p.code_aux === itemSku)),
  )

  if (product && (product.item_type === 2 || product.type === 'service')) return true
  if (product && product.item_type === 1) return false
  if (itemSku && String(itemSku).toUpperCase().startsWith('SRV-')) return true

  return false
}

const toggleItemType = item => {
  if (!item) return
  if (isServiceItem(item)) {
    item.type = 'product'
    item.item_type = 1
  } else {
    item.type = 'service'
    item.item_type = 2
  }
}

const getProductStock = (productId, item = null) => {
  const itemSku = item?.sku || item?.product?.sku || ''

  const product = products.value.find(p =>
    (productId && p.id === productId) ||
    (itemSku && (p.sku === itemSku || p.code === itemSku || p.code_aux === itemSku)),
  )

  if (product && product.stock !== undefined && product.stock !== null) {
    return Number(product.stock)
  }

  if (item && item.stock !== undefined && item.stock !== null) {
    return Number(item.stock)
  }

  if (item && item.product && item.product.stock !== undefined && item.product.stock !== null) {
    return Number(item.product.stock)
  }

  return 0
}

const getProductSku = productId => {
  const product = products.value.find(p => p.id === productId)

  return product ? (product.sku || product.code_aux || product.code || '') : ''
}

// Gestión de pagos distribuidos
const addPaymentDistribution = () => {
  const rem = remainingAmount.value > 0 ? Number(remainingAmount.value.toFixed(2)) : 0

  const newPayment = {
    account_id: null,
    amount: rem,
    payment_method: null,
  }

  paymentDistributions.value.push(newPayment)
}

const removePaymentDistribution = index => {
  // No permitir eliminar si es el último pago
  if (paymentDistributions.value.length > 1) {
    paymentDistributions.value.splice(index, 1)
  }
}

// Asignar cuenta automáticamente según método de pago
const onPaymentMethodChange = (dist, newMethod) => {
  dist.payment_method = newMethod
  if (newMethod === 'Efectivo') {
    // Caja Chica (account_id 1 o cuenta tipo cash)
    const cajaChica = accounts.value.find(acc => acc.type === 'cash' || acc.name?.toLowerCase().includes('caja') || acc.name?.toLowerCase().includes('efectivo')) || accounts.value.find(acc => acc.id === 1)

    dist.account_id = cajaChica ? cajaChica.id : (accounts.value[0]?.id || null)
  } else if (newMethod === 'Transferencia') {
    // No asignar automáticamente, obligar al usuario a elegir
    dist.account_id = null
  } else {
    // Tarjetas u otros métodos: asignar cuenta si es banco o dejar null
    dist.account_id = null
  }
}

// Watch para asignar cuenta automáticamente cuando se inicializa un pago
const initializePaymentAccount = dist => {
  if (dist.payment_method === 'Efectivo' && !dist.account_id) {
    const cajaChica = accounts.value.find(acc => acc.type === 'cash' || acc.name?.toLowerCase().includes('caja') || acc.name?.toLowerCase().includes('efectivo')) || accounts.value.find(acc => acc.id === 1)

    dist.account_id = cajaChica ? cajaChica.id : (accounts.value[0]?.id || null)
  }
}

const totalDistributed = computed(() => {
  return paymentDistributions.value.reduce((sum, dist) => sum + (Number(dist.amount) || 0), 0)
})



const remainingAmount = computed(() => {
  return balanceToCollectToday.value - totalDistributed.value
})

const handlePaymentAmountChange = (dist, index) => {
  const otherPaymentsTotal = paymentDistributions.value.reduce((sum, d, i) => {
    return i !== index ? sum + (Number(d.amount) || 0) : sum
  }, 0)

  const maxAllowed = Number((balanceToCollectToday.value - otherPaymentsTotal).toFixed(2))

  if (Number(dist.amount) > maxAllowed) {
    dist.amount = maxAllowed > 0 ? maxAllowed : 0
    showNotification(`El pago no puede exceder el saldo a cobrar hoy ($${maxAllowed.toFixed(2)})`, 'warning')
  }
}

const getPaymentIcon = method => {
  const icons = {
    'Efectivo': 'ri-money-dollar-circle-line',
    'Transferencia': 'ri-bank-transfer-line',
    'Tarjeta de Crédito': 'ri-bank-card-line',
    'Tarjeta de Débito': 'ri-bank-card-2-line',
  }


  return icons[method] || 'ri-money-dollar-circle-line'
}

const getProductPriceWithTax = product => {
  if (!product) return 0
  if (product.final_price !== undefined && product.final_price !== null && !isNaN(parseFloat(product.final_price))) {
    return parseFloat(Number(product.final_price).toFixed(2))
  }
  const rawPrice = parseFloat(product.price_sale) || parseFloat(product.price) || 0
  const taxRate = parseFloat(product.tax_rate) || 0

  if (taxRate > 0) {
    return parseFloat((rawPrice * (1 + (taxRate / 100))).toFixed(2))
  }

  return parseFloat(rawPrice.toFixed(2))
}

const onProductSelected = product => {
  // Solo procesar si es un objeto (producto seleccionado)
  if (product && typeof product === 'object') {
    // Sincronizar / actualizar caché local con los datos frescos del servidor
    const existingIdx = products.value.findIndex(p => p.id === product.id)
    if (existingIdx >= 0) {
      products.value[existingIdx] = { ...products.value[existingIdx], ...product }
    } else {
      products.value.push(product)
    }

    const isService = Number(product.item_type) === 2 ||
      (product.categorie && product.categorie.title && product.categorie.title.toUpperCase().includes('SERVICIO'))

    // Calcular precio dinámico basado en el factor de la unidad y con IVA
    let calculatedPrice = getProductPriceWithTax(product)

    // Si el producto tiene unidad y factor, calcular el precio dinámico
    if (product.unit && product.unit.factor && !product.unit.is_base) {
      calculatedPrice = parseFloat((calculatedPrice * product.unit.factor).toFixed(2))
    }

    const availableStock = Number(product.stock ?? 0)
    const existingItem = sale.value.items.find(i => i.product_id === product.id)
    if (existingItem) {
      existingItem.stock = Number(product.stock !== undefined ? product.stock : existingItem.stock)
      const maxInputQty = (sale.value.document_type !== 'quote' && !isService)
        ? Math.max(0, Math.floor(availableStock)) + 1
        : 99
      if (Number(existingItem.quantity) >= maxInputQty) {
        showNotification(`No hay más stock disponible para "${product.description || product.name}" (disponible: ${availableStock}). Actualiza el stock con el ícono de lápiz para subir más.`, 'warning')
      } else {
        existingItem.quantity++
        if (sale.value.document_type !== 'quote' && !isService && Number(existingItem.quantity) > availableStock) {
          showNotification(`Sin stock suficiente para "${product.description || product.name}" (disponible: ${availableStock}). Reduce la cantidad o edita el stock con el lápiz.`, 'warning')
        }
      }
    } else {
      if (sale.value.document_type !== 'quote' && !isService && availableStock <= 0) {
        showNotification(`El producto "${product.description || product.name}" tiene stock 0 (agotado). No podrás guardar hasta ajustar el stock con el lápiz o quitarlo.`, 'warning')
      }
      sale.value.items.push({
        product_id: product.id,
        description: product.description || product.name || '',
        quantity: 1,
        price: calculatedPrice,
        discount: 0,
        type: isService ? 'service' : 'product',
        item_type: isService ? 2 : 1,
        sku: product.sku || product.code || '',
        unit_id: product.unit_id || null,
        unit: product.unit || null,
        stock: Number(product.stock !== undefined ? product.stock : 0),
        product: product,
      })
    }

    // Inicializar pago distribuido si es el primer item
    initializePaymentDistribution()

    // Limpiar campo de búsqueda
    nextTick(() => {
      searchProduct.value = null
    })
  }
}



// Cálculos (Los precios de productos y servicios ya incluyen IVA dinámico)
const grossSubtotal = computed(() => {
  return sale.value.items.reduce((sum, item) => {
    const price = item.price || item.unit_price || 0
    const quantity = item.quantity || 0

    return sum + (quantity * parseFloat(price))
  }, 0)
})

const totalDiscount = computed(() => {
  return sale.value.items.reduce((sum, item) => sum + (Number(item.discount) || 0), 0)
})

const netItemsTotal = computed(() => {
  return Math.max(0, grossSubtotal.value - totalDiscount.value)
})

const subtotal = computed(() => {
  if (sale.value.document_type === 'invoice') {
    const sumSubtotal = sale.value.items.reduce((sum, item) => {
      const price = item.price || item.unit_price || 0
      const quantity = item.quantity || 0
      const discount = Number(item.discount) || 0
      const itemNet = Math.max(0, (quantity * parseFloat(price)) - discount)
      const currentTaxPercent = item.tax_rate !== undefined && item.tax_rate !== null ? Number(item.tax_rate) : taxPercent.value
      const rate = currentTaxPercent / 100
      const base = rate > 0 ? (itemNet / (1 + rate)) : itemNet

      return sum + base
    }, 0)

    return Number(sumSubtotal.toFixed(2))
  }

  return Number(netItemsTotal.value.toFixed(2))
})

const taxAmount = computed(() => {
  if (sale.value.document_type === 'invoice') {
    return Number(Math.max(0, netItemsTotal.value - subtotal.value).toFixed(2))
  }

  return 0
})

const total = computed(() => {
  return Number(netItemsTotal.value.toFixed(2))
})

watch(total, newTotal => {
  // Solo actualizar automáticamente si hay un único método de pago
  if (paymentDistributions.value.length === 1) {
    const target = importedWorkOrderTotalAdvances.value > 0 ? balanceToCollectToday.value : newTotal
    paymentDistributions.value[0].amount = target
  }
})

watch(importedWorkOrderTotalAdvances, () => {
  if (paymentDistributions.value.length === 1) {
    paymentDistributions.value[0].amount = balanceToCollectToday.value
  }
})

const hasServices = computed(() => {
  return (sale.value.items || []).some(item => isServiceItem(item))
})

const isVehicleRequired = computed(() => hasServices.value)

const getVehicleBrandModel = vehicle => {
  if (!vehicle) return ''
  const brand = getBrandNameById(vehicle.brand?.name || vehicle.brand || vehicle.brand_id)
  const model = vehicle.model || ''
  if (brand && model) return `${brand} - ${model}`

  return brand || model || 'Sin marca/modelo'
}

// Envío del formulario
const submitForm = async () => {
  if (isSubmitting.value) return

  getUserId()
  sale.value.user_id = userId.value

  showValidationError.value = false
  validationErrorMessage.value = ''

  if (formRef.value) {
    const { valid, errors } = await formRef.value.validate()
    if (!valid) {
      const firstError = errors?.[0]?.errorMessages?.[0] || 'Complete todos los campos obligatorios del formulario.'
      triggerValidationError(firstError)

      return
    }
  }

  // Validar que haya un cliente seleccionado
  if (!sale.value.client_id) {
    triggerValidationError('Debe seleccionar un cliente para continuar.')

    return
  }

  // Validar vehículo SOLO si la venta contiene servicios
  if (isVehicleRequired.value && (!sale.value.vehicle_id || !selectedVehicle.value)) {
    await assignDefaultVehicle()
    if (!sale.value.vehicle_id || !selectedVehicle.value) {
      triggerValidationError('Esta venta contiene servicios y requiere asociar un vehículo obligatorio.')

      return
    }
  }

  // Validaciones fiscales para Facturas Electrónicas SRI
  if (sale.value.document_type === 'invoice' && selectedClient.value) {
    const docNum = (selectedClient.value.n_document || '').trim()
    const clientName = (selectedClient.value.full_name || selectedClient.value.name || '').toUpperCase()
    const isFinalConsumer = docNum === '9999999999999' || docNum === '9999999999' || clientName.includes('CONSUMIDOR FINAL')

    // Regla SRI: Límite de $50.00 para Consumidor Final
    if (isFinalConsumer && total.value >= 50.00) {
      triggerValidationError('Por normativa del SRI, no se pueden emitir Facturas a Consumidor Final por montos iguales o superiores a $50.00. Debe registrar o seleccionar un cliente con Cédula o RUC.')

      return
    }

    // Regla SRI: Formato de Cédula (10 dígitos) o RUC (13 dígitos)
    if (!isFinalConsumer) {
      const isNumeric = /^\d+$/.test(docNum)
      if (!isNumeric || (docNum.length !== 10 && docNum.length !== 13)) {
        triggerValidationError(`La identificación del cliente (${docNum || 'vacía'}) no es válida para Facturación Electrónica SRI. Debe ser una Cédula de 10 dígitos o un RUC de 13 dígitos numéricos.`)

        return
      }
    }
  }

  // Validar que haya al menos un producto/servicio
  if (sale.value.items.length === 0) {
    triggerValidationError('Debe agregar al menos un producto o servicio para continuar.')

    return
  }

  // Validar stock acumulado de productos físicos (item_type == 1)
  if (!validateItemsStock()) {
    return
  }

  // Validar descuentos y margen (sólo aplica para item_type == 1 / Productos Físicos)
  for (const item of sale.value.items) {
    if (item.product_id) {
      const product = products.value.find(p => p.id === item.product_id)
      if (product && product.item_type === 1) {
        const itemDiscount = Number(item.discount) || 0
        const finalPrice = (item.quantity * item.price) - itemDiscount
        const minFinalPrice = item.quantity * (parseFloat(product.purchase_price) || 0)

        // A. Validar margen
        if (finalPrice < minFinalPrice) {
          triggerValidationError(`El descuento excede el margen permitido para ${product.description}. El precio final no puede ser menor al costo de compra ($${product.purchase_price} c/u).`)

          return
        }

        // B. Validar porcentaje de descuento máximo
        if (product.discount_percentage > 0) {
          const maxDiscountAmountByPct = (item.quantity * item.price) * (parseFloat(product.discount_percentage) / 100)
          if (itemDiscount > maxDiscountAmountByPct) {
            triggerValidationError(`El descuento total excede el porcentaje máximo permitido (${product.discount_percentage}%) para ${product.description}. Máximo permitido: $${maxDiscountAmountByPct.toFixed(2)}`)

            return
          }
        }

        // C. Validar max_discount (monto absoluto o porcentaje según lógica del sistema)
        if (product.max_discount > 0) {
          const maxDiscountAmountByVal = item.quantity * parseFloat(product.max_discount)
          if (itemDiscount > maxDiscountAmountByVal) {
            triggerValidationError(`El descuento total excede el máximo permitido para ${product.description}. Máximo permitido: $${maxDiscountAmountByVal.toFixed(2)}`)

            return
          }
        }
      }
    }
  }

  // Validar pagos distribuidos
  if (sale.value.payment_status === 'pending') {
    sale.value.is_credited = true
    paymentDistributions.value = []
    sale.value.payment_method = 'Crédito / Pendiente'
  } else {
    // Si no es a crédito, debe tener al menos un pago y forma de pago seleccionada
    const hasMissingMethod = !paymentDistributions.value ||
      paymentDistributions.value.length === 0 ||
      paymentDistributions.value.some(dist => !dist.payment_method)

    if (hasMissingMethod) {
      if (sale.value.document_type === 'invoice') {
        showNotification('Revise los datos de la factura y seleccione el tipo de pago', 'info')
        isConfirmInvoiceDialogVisible.value = true

        return
      }

      triggerValidationError('Debe escoger una forma de pago (Efectivo o Transferencia)')

      return
    }

    const totalDist = Math.round(paymentDistributions.value.reduce((sum, dist) => sum + (Number(dist.amount) || 0), 0) * 100) / 100
    const currentTotal = Math.round(total.value * 100) / 100
    const targetBalance = importedWorkOrderTotalAdvances.value > 0 ? Math.round(balanceToCollectToday.value * 100) / 100 : currentTotal

    if (totalDist <= 0 && targetBalance > 0) {
      if (sale.value.document_type === 'invoice') {
        showNotification('Revise los datos de la factura y seleccione el tipo de pago', 'info')
        isConfirmInvoiceDialogVisible.value = true

        return
      }

      triggerValidationError('Debe escoger una forma de pago (Efectivo o Transferencia)')

      return
    }

    // Validar que cada pago tenga un método de pago seleccionado y cuenta si es transferencia
    for (let i = 0; i < paymentDistributions.value.length; i++) {
      const dist = paymentDistributions.value[i]
      if (!dist.payment_method) {
        if (sale.value.document_type === 'invoice') {
          showNotification('Revise los datos de la factura y seleccione el tipo de pago', 'info')
          isConfirmInvoiceDialogVisible.value = true

          return
        }

        triggerValidationError('Debe escoger una forma de pago (Efectivo o Transferencia)')

        return
      }
      if (dist.payment_method === 'Transferencia' && !dist.account_id) {
        if (sale.value.document_type === 'invoice') {
          showNotification('Revise los datos de la factura y seleccione el tipo de pago', 'info')
          isConfirmInvoiceDialogVisible.value = true

          return
        }

        triggerValidationError('Debe seleccionar la Cuenta Bancaria de destino para la Transferencia')
        scrollToPaymentConditions()

        return
      }

      // Asegurar cuenta para efectivo si no estaba asignada
      if (dist.payment_method === 'Efectivo' && !dist.account_id) {
        const cajaChica = accounts.value.find(acc => acc.type === 'cash' || acc.name?.toLowerCase().includes('caja') || acc.name?.toLowerCase().includes('efectivo')) || accounts.value.find(acc => acc.id === 1)

        dist.account_id = cajaChica ? cajaChica.id : (accounts.value[0]?.id || null)
      }
    }

    if (totalDist > targetBalance + 0.01) {
      triggerValidationError(`La suma de los pagos ($${totalDist.toFixed(2)}) no puede ser mayor al saldo a cobrar hoy ($${targetBalance.toFixed(2)})`)

      return
    }

    // Si el pago cubre el saldo a cobrar hoy, el estado de la venta es paid
    if (Math.abs(totalDist - targetBalance) <= 0.01) {
      sale.value.payment_status = 'paid'
    } else if (totalDist > 0 || importedWorkOrderTotalAdvances.value > 0) {
      sale.value.payment_status = 'partial'
    }
  }

  // Sincronizar método de pago de cabecera con los pagos distribuidos antes de confirmar
  if (paymentDistributions.value.length > 0) {
    const methods = [...new Set(paymentDistributions.value.map(d => d.payment_method).filter(Boolean))]
    if (methods.length === 1) {
      sale.value.payment_method = methods[0]
    } else if (methods.length > 1) {
      sale.value.payment_method = methods.join(', ')
    }
  }

  // Si es Factura, abrimos el VDialog de confirmación
  if (sale.value.document_type === 'invoice') {
    showNotification('Revise los datos de la factura antes de la emisión SRI', 'info')
    isConfirmInvoiceDialogVisible.value = true
  } else {
    await executeSaleSubmission()
  }
}

// Disparador de emisión con modal interactivo de progreso SRI
const triggerInvoiceEmission = (paymentData = null) => {
  if (paymentData?.['payment_method']) {
    sale.value['payment_method'] = paymentData['payment_method']
    sale.value['payment_status'] = 'paid'
    sale.value['is_credited'] = false
    paymentDistributions.value = paymentData['payment_distributions'] || [{
      amount: total.value,
      'payment_method': paymentData['payment_method'],
      'account_id': paymentData['account_id'],
    }]
  } else if (paymentDistributions.value.length > 0) {
    const methods = [...new Set(paymentDistributions.value.map(d => d['payment_method']).filter(Boolean))]
    if (methods.length === 1) {
      sale.value['payment_method'] = methods[0]
    } else if (methods.length > 1) {
      sale.value['payment_method'] = methods.join(', ')
    }
  }

  const payload = {
    ...sale.value,
    subtotal: subtotal.value,
    tax_amount: taxAmount.value,
    total: total.value,
  }

  // Asegurar que las distribuciones incluyan el anticipo de forma dividida
  let distsToSend = paymentDistributions.value || []
  if (importedWorkOrderTotalAdvances.value > 0) {
    const hasAdvanceDist = distsToSend.some(d => d.is_advance)
    if (!hasAdvanceDist) {
      const advanceDists = []
      if (importedWorkOrderAdvances.value && importedWorkOrderAdvances.value.length > 0) {
        importedWorkOrderAdvances.value.forEach(a => {
          advanceDists.push({
            account_id: a.account_id,
            amount: Number(parseFloat(a.amount) || 0),
            payment_method: a.payment_method || 'Efectivo',
            is_advance: true,
            work_order_advance_id: a.id,
          })
        })
      } else {
        advanceDists.push({
          account_id: accounts.value[0]?.id || 1,
          amount: importedWorkOrderTotalAdvances.value,
          payment_method: 'Efectivo',
          is_advance: true,
        })
      }
      distsToSend = [...advanceDists, ...distsToSend.map(d => ({ ...d, is_advance: false }))]
    }
  }

  if (distsToSend.length > 0) {
    payload['payment_distributions'] = distsToSend
  }

  sriSalePayload.value = payload
  isConfirmInvoiceDialogVisible.value = false
  isSriProgressDialogVisible.value = true
  showNotification('Procesando comprobante electrónico ante el SRI...', 'info')
}

const handleSriCompleted = async saleData => {
  clearDraft()
  await refreshProducts()
  showNotification('¡Factura autorizada exitosamente por el SRI!', 'success')
}

const handleSriError = errorMsg => {
  console.error('Error en emisión SRI:', errorMsg)
  showNotification(errorMsg || 'Error al emitir factura ante el SRI', 'error')
}

// Ejecución real del registro de la venta o nota de venta
const executeSaleSubmission = async () => {
  if (isSubmitting.value) return
  isSubmitting.value = true

  try {
    // Sincronizar método de pago de cabecera con los pagos distribuidos reales
    if (paymentDistributions.value.length > 0) {
      const methods = [...new Set(paymentDistributions.value.map(d => d.payment_method).filter(Boolean))]
      if (methods.length === 1) {
        sale.value.payment_method = methods[0]
      } else if (methods.length > 1) {
        sale.value.payment_method = methods.join(', ')
      }
    }

    const payload = {
      ...sale.value,
      subtotal: subtotal.value,
      tax_amount: taxAmount.value,
      total: total.value,
    }

    // Enviar pagos distribuidos divididos (Anticipo + Saldo)
    if (paymentDistributions.value.length > 0) {
      const fullDists = []
      if (importedWorkOrderTotalAdvances.value > 0) {
        importedWorkOrderAdvances.value.forEach(a => {
          fullDists.push({
            account_id: a.account_id,
            amount: parseFloat(a.amount) || 0,
            payment_method: a.payment_method || 'Efectivo',
            is_advance: true,
            work_order_advance_id: a.id,
          })
        })
      }
      paymentDistributions.value.forEach(d => {
        if (!d.is_advance) {
          fullDists.push({
            ...d,
            is_advance: false,
          })
        }
      })
      payload.payment_distributions = fullDists.length > 0 ? fullDists : paymentDistributions.value
    }

    const response = await $api('sales', {
      method: 'POST',
      body: payload,
    })

    if (response.success || response.status === 201 || response.status === 200) {
      clearDraft()
      resetSaleForm()
      await refreshProducts()
      showValidationError.value = false
      isConfirmInvoiceDialogVisible.value = false
      showNotification(
        sale.value.document_type === 'invoice'
          ? 'Factura generada y encolada para autorización SRI'
          : 'Nota de venta registrada exitosamente',
        'success',
      )
      router.push('/sales/list')
    } else {
      showNotification(response.message || 'Error al registrar', 'error')
    }
  } catch (error) {
    console.error('Error enviando formulario', error)

    const errMsg = error.data?.error || error.data?.message || error.response?._data?.error || error.response?._data?.message || error.message || 'Error al procesar la solicitud'

    showNotification(errMsg, 'error')
  } finally {
    isSubmitting.value = false
  }
}

const openQuickStockDialog = (productId, fallbackObj = null, requiredQty = 0) => {
  const prodFromCache = products.value.find(p => Number(p.id) === Number(productId))
  const target = prodFromCache || fallbackObj?.product || (fallbackObj?.id ? fallbackObj : null)
  if (!target || Number(target.item_type) === 2) return
  stockDialogRequiredQty.value = Number(requiredQty) || 0
  selectedStockProduct.value = { ...target }
  isQuickStockDialogVisible.value = true
}

const insufficientStockItems = computed(() => {
  if (sale.value.document_type === 'quote') return []

  const grouped = new Map()
  for (const item of sale.value.items) {
    if (!item.product_id || isServiceItem(item)) continue
    const product = products.value.find(p => Number(p.id) === Number(item.product_id)) || item.product
    if (Number(product?.item_type ?? item.item_type ?? 1) === 2) continue

    const pid = Number(item.product_id)
    const available = getProductStock(item.product_id, item)
    const entry = grouped.get(pid) || {
      product_id: pid,
      name: product?.description || product?.name || item.description || 'Producto',
      requested: 0,
      available,
      item,
    }
    entry.requested += Number(item.quantity) || 0
    grouped.set(pid, entry)
  }

  return Array.from(grouped.values())
    .filter(e => e.available <= 0 || e.requested > e.available)
    .map(e => ({
      ...e,
      missing: Math.max(0, Math.round((e.requested - Math.max(0, e.available)) * 100) / 100),
    }))
})

const reduceQuantityToAvailable = entry => {
  if (!entry || entry.available <= 0) return
  const matching = sale.value.items.filter(i => Number(i.product_id) === Number(entry.product_id))
  let remaining = Math.floor(entry.available)
  matching.forEach((it, idx) => {
    if (idx === 0) {
      it.quantity = Math.max(1, remaining)
      remaining = 0
    } else {
      it.quantity = 0
    }
  })
  sale.value.items = sale.value.items.filter(i => i.quantity > 0)
}

const isItemQtyAtStockLimit = item => {
  if (!item || sale.value.document_type === 'quote' || isServiceItem(item) || !item.product_id) return false
  const available = Math.max(0, Math.floor(getProductStock(item.product_id, item)))
  return (Number(item.quantity) || 0) >= available + 1
}

const incrementItemQuantity = item => {
  const currentQty = Number(item.quantity) || 0
  if (currentQty >= 99) return

  if (sale.value.document_type !== 'quote' && !isServiceItem(item) && item.product_id) {
    const available = Math.max(0, Math.floor(getProductStock(item.product_id, item)))
    if (currentQty >= available + 1) {
      showNotification(`No hay más stock disponible para "${item.description}" (disp: ${available}). Ajusta el stock con el lápiz para subir más.`, 'warning')
      return
    }
  }

  const nextQty = currentQty + 1
  item.quantity = nextQty

  if (sale.value.document_type !== 'quote' && !isServiceItem(item) && item.product_id) {
    const available = getProductStock(item.product_id, item)
    if (nextQty > available) {
      showNotification(`Sin stock suficiente para "${item.description}" (disp: ${available}). Reduce la cantidad o edita el stock con el lápiz.`, 'warning')
    }
  }
}

const handleQuickStockUpdated = updatedProduct => {
  if (!updatedProduct || !updatedProduct.id) return

  const newStock = Number(updatedProduct.stock ?? 0)
  const idx = products.value.findIndex(p => Number(p.id) === Number(updatedProduct.id))
  if (idx >= 0) {
    products.value[idx] = { ...products.value[idx], ...updatedProduct, stock: newStock }
  } else {
    products.value.push({ ...updatedProduct, stock: newStock })
  }

  // Sincronizar el stock actualizado en las filas ya presentes en la venta
  sale.value.items.forEach(item => {
    if (Number(item.product_id) === Number(updatedProduct.id)) {
      item.stock = newStock
      if (item.product) item.product.stock = newStock
    }
  })

  if (Number(stockErrorProductId.value) === Number(updatedProduct.id)) {
    stockErrorProductId.value = null
    showValidationError.value = false
    validationErrorMessage.value = ''
  }

  // Si se abrió al intentar agregar/aumentar un producto y ahora alcanza el stock, aplicarlo automáticamente
  const pending = pendingProductAfterStock.value
  pendingProductAfterStock.value = null
  if (pending && Number(pending.product?.id) === Number(updatedProduct.id) && newStock > 0) {
    const mergedProd = { ...pending.product, ...updatedProduct, stock: newStock }
    const existingItem = sale.value.items.find(i => Number(i.product_id) === Number(updatedProduct.id))
    if (pending.mode === 'set_qty' && existingItem) {
      const targetQty = Number(pending.targetQty) || (Number(existingItem.quantity) + 1)
      if (targetQty <= newStock) {
        existingItem.quantity = targetQty
        existingItem.stock = newStock
      }
    } else if (pending.mode === 'increment' && existingItem) {
      if (Number(existingItem.quantity) + 1 <= newStock) {
        existingItem.quantity++
        existingItem.stock = newStock
      }
    } else if (!existingItem) {
      onProductSelected(mergedProd)
    }
  }
}

// Validador estricto y acumulado de stock para productos físicos (ventas, facturas, despachos y borradores)
const validateItemsStock = () => {
  stockErrorProductId.value = null
  if (sale.value.document_type === 'quote') return true

  const totalsByProduct = new Map()
  for (const item of sale.value.items) {
    if (!item.product_id) continue
    const product = products.value.find(p => p.id === item.product_id) || item.product
    const isService = isServiceItem(item) || Number(product?.item_type ?? item.item_type ?? 1) === 2
    if (isService) continue

    const pid = Number(item.product_id)
    const availableStock = Number(product?.stock !== undefined && product?.stock !== null ? product.stock : (item.stock ?? 0))
    const prev = totalsByProduct.get(pid) || {
      qty: 0,
      stock: availableStock,
      name: product?.description || product?.name || item.description || 'Producto',
    }
    prev.qty += Number(item.quantity) || 0
    totalsByProduct.set(pid, prev)
  }

  for (const [pid, info] of totalsByProduct) {
    if (info.stock <= 0) {
      stockErrorProductId.value = pid
      stockDialogRequiredQty.value = info.qty
      triggerValidationError(`No se puede continuar: "${info.name}" tiene stock 0 (agotado). Modifica el stock con el ícono de lápiz o quita el producto.`)
      return false
    }
    if (info.stock < info.qty) {
      const missing = Math.round((info.qty - info.stock) * 100) / 100
      stockErrorProductId.value = pid
      stockDialogRequiredQty.value = info.qty
      triggerValidationError(`No se puede continuar: stock insuficiente para "${info.name}" (disponibles: ${info.stock}, solicitadas: ${info.qty}, faltan ${missing}). Reduce la cantidad o actualiza el stock con el lápiz.`)
      return false
    }
  }

  return true
}

// Guardar como Borrador
const saveDraft = async () => {
  getUserId()
  sale.value.user_id = userId.value

  showValidationError.value = false
  validationErrorMessage.value = ''

  if (!sale.value.client_id) {
    triggerValidationError('Debe seleccionar un cliente para guardar el borrador')

    return
  }

  if (sale.value.items.length === 0) {
    triggerValidationError('Debe agregar al menos un producto o servicio para guardar el borrador')

    return
  }

  // No permitir guardar borradores con productos físicos sin stock
  if (!validateItemsStock()) {
    return
  }

  if (isVehicleRequired.value && !sale.value.vehicle_id) {
    await assignDefaultVehicle()
  }

  isSavingDraft.value = true

  try {
    const payload = {
      ...sale.value,
      subtotal: subtotal.value,
      tax_amount: taxAmount.value,
      total: total.value,
      is_draft: true,
    }

    const validDraftPayments = (paymentDistributions.value || []).filter(d => d.account_id && d.payment_method)
    if (validDraftPayments.length > 0) {
      payload.payment_distributions = validDraftPayments
    }

    const response = await $api('sales', {
      method: 'POST',
      body: payload,
    })

    if (response.success || response.status === 201 || response.status === 200) {
      clearDraft()
      resetSaleForm()
      await refreshProducts()
      showValidationError.value = false
      showNotification('Borrador guardado exitosamente', 'success')
      router.push('/sales/list')
    } else {
      showNotification(response.message || 'Error al guardar borrador', 'error')
    }
  } catch (error) {
    console.error('Error guardando borrador', error)

    const errMsg = error.data?.message || error.response?._data?.message || error.message || 'Error al procesar la solicitud'

    showNotification(errMsg, 'error')
  } finally {
    isSavingDraft.value = false
  }
}

// Despachar venta con pago pendiente
const dispatchSale = async () => {
  if (isDispatching.value) return

  getUserId()
  sale.value.user_id = userId.value

  showValidationError.value = false
  validationErrorMessage.value = ''

  // Validar que haya un cliente seleccionado
  if (!sale.value.client_id) {
    triggerValidationError('Debe seleccionar un cliente para continuar')

    return
  }

  // Validar que haya al menos un producto/servicio
  if (sale.value.items.length === 0) {
    triggerValidationError('Debe agregar al menos un producto o servicio')

    return
  }

  // Validar vehículo SOLO si la venta contiene servicios
  if (isVehicleRequired.value && (!sale.value.vehicle_id || !selectedVehicle.value)) {
    await assignDefaultVehicle()
    if (!sale.value.vehicle_id || !selectedVehicle.value) {
      triggerValidationError('Esta venta contiene servicios y requiere asociar un vehículo obligatorio.')

      return
    }
  }

  // Validar stock acumulado de productos físicos (item_type == 1)
  if (!validateItemsStock()) {
    return
  }

  // Validar descuentos y margen (sólo aplica para item_type == 1 / Productos Físicos)
  for (const item of sale.value.items) {
    if (item.product_id) {
      const product = products.value.find(p => p.id === item.product_id)
      if (product && product.item_type === 1) {
        const itemDiscount = Number(item.discount) || 0
        const finalPrice = (item.quantity * item.price) - itemDiscount
        const minFinalPrice = item.quantity * (parseFloat(product.purchase_price) || 0)

        // A. Validar margen
        if (finalPrice < minFinalPrice) {
          triggerValidationError(`El descuento excede el margen permitido para ${product.description}. El precio final no puede ser menor al costo de compra ($${product.purchase_price} c/u).`)

          return
        }

        // B. Validar porcentaje de descuento máximo
        if (product.discount_percentage > 0) {
          const maxDiscountAmountByPct = (item.quantity * item.price) * (parseFloat(product.discount_percentage) / 100)
          if (itemDiscount > maxDiscountAmountByPct) {
            triggerValidationError(`El descuento excede el porcentaje máximo permitido (${product.discount_percentage}%) para ${product.description}. Máximo permitido: $${maxDiscountAmountByPct.toFixed(2)}`)

            return
          }
        }

        // C. Validar max_discount (monto absoluto o porcentaje según lógica del sistema)
        if (product.max_discount > 0) {
          const maxDiscountAmountByVal = (item.quantity * item.price) * (parseFloat(product.max_discount) / 100)
          if (itemDiscount > maxDiscountAmountByVal) {
            triggerValidationError(`El descuento excede el máximo permitido para ${product.description}. Máximo permitido: $${maxDiscountAmountByVal.toFixed(2)}`)

            return
          }
        }
      }
    }
  }

  isDispatching.value = true

  try {
    const payload = {
      document_number: sale.value.document_number,
      client_id: sale.value.client_id,
      vehicle_id: sale.value.vehicle_id,
      work_order_id: sale.value.work_order_id,
      user_id: userId.value,
      mileage: sale.value.mileage,
      service_date: sale.value.service_date,
      subtotal: subtotal.value,
      tax_amount: taxAmount.value,
      total: total.value,
      observations: sale.value.observations,
      technicians: sale.value.technicians,
      items: sale.value.items,
    }

    const response = await $api('sales/dispatch', {
      method: 'POST',
      body: payload,
    })

    if (response.success || response.status === 201 || response.status === 200) {
      clearDraft()
      resetSaleForm()
      await refreshProducts()
      showValidationError.value = false
      showNotification('Venta despachada correctamente con pago pendiente', 'success')
      router.push('/sales/list')
    } else {
      showNotification(response.message || 'Error al despachar', 'error')
    }
  } catch (error) {
    console.error('Error al despachar venta', error)

    const errMsg = error.data?.error || error.data?.message || error.response?._data?.error || error.response?._data?.message || error.message || 'Error al procesar la solicitud'

    showNotification(errMsg, 'error')
  } finally {
    isDispatching.value = false
  }
}

// Cargar cotización cuando se pasa quote_id por query parameter
const loadQuoteData = async quoteId => {
  try {
    const quoteRes = await $api(`quotes/${quoteId}`)
    const quote = quoteRes.data || quoteRes

    if (quote) {
      sale.value.quote_id = quote.id
      sale.value.quote_number = quote.document_number
      sale.value.client_id = quote.client_id
      sale.value.vehicle_id = quote.vehicle_id
      sale.value.mileage = quote.mileage
      sale.value.service_date = quote.date ? quote.date.split(' ')[0] : sale.value.service_date
      sale.value.observations = quote.observations || ''

      if (route.query.doc_type) {
        sale.value.document_type = route.query.doc_type
      }

      if (quote.technicians && Array.isArray(quote.technicians)) {
        sale.value.technicians = quote.technicians.map(t => typeof t === 'object' ? t.id : t)
      }

      if (quote.client) {
        selectedClient.value = quote.client
      } else if (quote.client_id) {
        try {
          const clientRes = await $api(`clients/${quote.client_id}`)

          selectedClient.value = clientRes.client || clientRes.data || clientRes
        } catch (e) {
          console.error('Error al cargar cliente de la cotización:', e)
        }
      }

      if (quote.vehicle) {
        selectedVehicle.value = quote.vehicle
      } else if (quote.vehicle_id) {
        try {
          const vehicleRes = await $api(`vehicles/${quote.vehicle_id}`)

          selectedVehicle.value = vehicleRes.vehicle || vehicleRes.data || vehicleRes
        } catch (e) {
          console.error('Error al cargar vehículo de la cotización:', e)
        }
      }

      // Importar items de la cotización
      if (quote.details && quote.details.length > 0) {
        sale.value.items = quote.details.map(item => {
          let matchedProduct = item.product || null
          if (!matchedProduct && item.product_id) {
            matchedProduct = products.value.find(p => p.id === item.product_id)
          }
          if (!matchedProduct && item.description) {
            const cleanDesc = item.description.trim().toLowerCase()
            matchedProduct = products.value.find(p =>
              p.description && p.description.trim().toLowerCase() === cleanDesc
            )
          }

          if (matchedProduct) {
            const existingIdx = products.value.findIndex(p => p.id === matchedProduct.id)
            if (existingIdx >= 0) {
              products.value[existingIdx] = { ...products.value[existingIdx], ...matchedProduct }
            } else {
              products.value.push(matchedProduct)
            }
          }

          const rawType = item.type || (matchedProduct?.item_type === 2 ? 'service' : (matchedProduct?.item_type === 1 ? 'product' : null))

          const isService = rawType === 'service' ||
            item.item_type === 2 ||
            matchedProduct?.item_type === 2 ||
            (item.sku && String(item.sku).toUpperCase().startsWith('SRV-')) ||
            (matchedProduct?.sku && String(matchedProduct.sku).toUpperCase().startsWith('SRV-')) ||
            (matchedProduct?.categorie && matchedProduct.categorie.title && matchedProduct.categorie.title.includes('SERVICIO'))

          return {
            product_id: matchedProduct ? matchedProduct.id : (item.product_id || null),
            description: item.description,
            quantity: item.quantity,
            price: item.price || item.unit_price || 0,
            discount: item.discount || 0,
            subtotal: item.subtotal,
            type: isService ? 'service' : 'product',
            item_type: isService ? 2 : 1,
            sku: matchedProduct?.sku || matchedProduct?.code || item.sku || '',
            stock: matchedProduct?.stock !== undefined ? matchedProduct.stock : item.stock,
            product: matchedProduct || null,
            unit_id: item.unit_id || matchedProduct?.unit_id || null,
            unit: item.unit || matchedProduct?.unit || null,
          }
        })
        initializePaymentDistribution()
      }

      showNotification(`Cotización #${quote.document_number} cargada para facturar`, 'success')
    }
  } catch (e) {
    console.error('Error al cargar cotización para venta:', e)
    showNotification('Error al cargar la cotización seleccionada', 'error')
  }
}

const isImportingWorkOrder = ref(false)
const lastLoadedWorkOrderId = ref(null)

const loadWorkOrderFromQuery = async workOrderId => {
  if (!workOrderId) return
  if (isImportingWorkOrder.value) return
  if (lastLoadedWorkOrderId.value === String(workOrderId) && sale.value.work_order_id) return

  isImportingWorkOrder.value = true
  lastLoadedWorkOrderId.value = String(workOrderId)
  try {
    const workOrderRes = await $api(`work-orders/${workOrderId}`)
    const workOrder = workOrderRes.data || workOrderRes

    if (workOrder) {
      await applyWorkOrderToSale(workOrder)
    }
  } catch (error) {
    console.error('Error al importar orden de trabajo:', error)
    showNotification('Error al importar la orden de trabajo', 'error')
  } finally {
    isImportingWorkOrder.value = false
  }
}

onMounted(async () => {
  isLoading.value = true
  try {
    if (route.query.doc_type) {
      sale.value.document_type = route.query.doc_type
    } else if (route.query.type && route.query.type !== 'quote') {
      sale.value.document_type = route.query.type
    } else if (route.query.work_order_id) {
      sale.value.document_type = 'invoice'
    }

    await loadInitialData()

    // Si se intenta acceder con ?type=quote, redirigir al módulo de cotizaciones
    const typeParam = route.query.type
    const workOrderId = route.query.work_order_id
    const quoteId = route.query.quote_id

    if (typeParam === 'quote' && !workOrderId && !quoteId) {
      router.replace('/quotes/add')

      return
    }

    // Verificar si hay un work_order_id en el query parameter
    if (workOrderId) {
      await loadWorkOrderFromQuery(workOrderId)
    } else if (quoteId) {
      await loadQuoteData(quoteId)
    } else {
      initializePaymentDistribution()
    }

    await onDocumentTypeChange()
  } catch (err) {
    console.error('Error al inicializar formulario de venta:', err)
  } finally {
    isLoading.value = false
  }
})

onActivated(async () => {
  getUserId()
  sale.value.user_id = userId.value

  // Refrescar inventario de productos en memoria para mostrar siempre stock actualizado
  await refreshProducts()

  const workOrderId = route.query.work_order_id
  const quoteId = route.query.quote_id

  if (route.query.doc_type) {
    sale.value.document_type = route.query.doc_type
  } else if (workOrderId && !sale.value.document_type) {
    sale.value.document_type = 'invoice'
  }

  if (workOrderId) {
    if (!sale.value.work_order_id || String(sale.value.work_order_id) !== String(workOrderId)) {
      await loadWorkOrderFromQuery(workOrderId)
    }
  } else if (quoteId && (!sale.value.quote_id || String(sale.value.quote_id) !== String(quoteId))) {
    await loadQuoteData(quoteId)
  } else if (!sale.value.work_order_id && !sale.value.quote_id) {
    // Si no está convirtiendo OT ni Cotización, asegurar número fresco del documento
    await onDocumentTypeChange()
  }
})
</script>

<template>
  <div class="pa-4 pa-sm-6 work-orders-create-page position-relative">
    <!-- Header Principal Sticky -->
    <VCard class="mb-6 rounded-xl border-light pa-3 pa-sm-4 elevation-1 sticky-header">
      <div class="d-flex align-center justify-space-between flex-wrap gap-4">
        <div class="d-flex align-center gap-3">
          <VAvatar :color="sale.document_type === 'invoice' ? 'primary' : 'success'" variant="tonal" rounded="lg"
            size="44" class="elevation-1">
            <VIcon :icon="sale.document_type === 'invoice' ? 'ri-bill-line' : 'ri-file-text-line'" size="24" />
          </VAvatar>
          <div>
            <div class="d-flex align-center gap-2 flex-wrap">
              <h1 class="text-h6 font-weight-bold text-high-emphasis mb-0 operations-page-title">
                {{ sale.document_type === 'invoice' ? 'Registrar Factura' : 'Registrar Nota de Venta' }}
              </h1>
              <VChip v-if="sale.document_type === 'invoice'" color="primary" size="small" variant="tonal"
                class="font-weight-bold" prepend-icon="ri-shield-check-line">
                SRI Electrónica
              </VChip>
              <VChip v-else color="success" size="small" variant="tonal" class="font-weight-bold"
                prepend-icon="ri-store-2-line">
                Nota de Venta
              </VChip>
            </div>
            <p class="text-body-2 text-medium-emphasis mb-0 mt-0 operations-page-subtitle">
              {{ sale.document_type === 'invoice' ? 'Emisión de comprobante fiscal electrónico autorizado por el SRI' :
                'Crea un nuevo comprobante comercial de venta interno' }}
            </p>
          </div>
        </div>

        <div class="d-flex align-center justify-end gap-2 flex-wrap ms-auto">
          <VBtn variant="text" color="info" class="text-capitalize font-weight-medium px-2" @click="cancelAndReturn">
            <template #prepend>
              <VAvatar color="info" size="36" class="mr-2">
                <VIcon icon="ri-arrow-left-s-line" color="white" size="22" />
              </VAvatar>
            </template>
            Listado
          </VBtn>


        </div>
      </div>
    </VCard>

    <!-- Form Skeleton loader -->
    <div v-if="isLoading" class="d-flex flex-column gap-6">
      <VRow>
        <VCol cols="12" lg="8">
          <VCard class="pa-6 rounded-xl border-light mb-6">
            <div class="shimmer-line w-40 mb-6" style="height: 24px;" />
            <VRow class="mb-4">
              <VCol cols="12" sm="6">
                <div class="shimmer-line w-100 mb-2" style="height: 48px; border-radius: 8px;" />
              </VCol>
              <VCol cols="12" sm="6">
                <div class="shimmer-line w-100 mb-2" style="height: 48px; border-radius: 8px;" />
              </VCol>
            </VRow>
            <div class="shimmer-line w-100 mb-4" style="height: 80px; border-radius: 8px;" />
            <div class="shimmer-line w-100" style="height: 120px; border-radius: 8px;" />
          </VCard>
        </VCol>
        <VCol cols="12" lg="4">
          <VCard class="pa-6 rounded-xl border-light mb-6">
            <div class="shimmer-line w-60 mb-6" style="height: 24px;" />
            <div class="shimmer-line w-100 mb-4" style="height: 48px; border-radius: 8px;" />
            <div class="shimmer-line w-100 mb-4" style="height: 48px; border-radius: 8px;" />
            <VDivider class="my-4" />
            <div class="d-flex justify-space-between mb-2">
              <div class="shimmer-line w-30" />
              <div class="shimmer-line w-20" />
            </div>
            <div class="d-flex justify-space-between mb-4">
              <div class="shimmer-line w-40" />
              <div class="shimmer-line w-30" />
            </div>
            <div class="shimmer-line w-100" style="height: 48px; border-radius: 8px;" />
          </VCard>
        </VCol>
      </VRow>
    </div>

    <!-- Formulario Principal -->
    <VForm v-else ref="formRef" :disabled="isProcessing" @submit.prevent="submitForm">
      <VRow>
        <!-- Columna Izquierda (8 cols): Comprobante, Cliente y Productos/Servicios -->
        <VCol cols="12" lg="8">
          <!-- Tarjeta 1: Tipo de Comprobante (VCard sola) -->
          <VCard class="rounded-xl border-light elevation-1 mb-6 overflow-hidden">
            <VCardItem class="py-3 px-4 border-b">
              <template #title>
                <div class="d-flex align-center justify-space-between flex-wrap gap-2">
                  <div class="d-flex align-center gap-3">
                    <VAvatar size="36" color="primary" variant="tonal" class="rounded-lg">
                      <VIcon icon="ri-file-list-3-line" size="20" />
                    </VAvatar>
                    <div>
                      <h3 class="text-subtitle-1 font-weight-bold text-slate-900 mb-0">
                        Tipo de Comprobante
                      </h3>
                      <p class="text-caption text-medium-emphasis mb-0">
                        Selecciona el tipo de documento a emitir
                      </p>
                    </div>
                  </div>
                  <div class="d-flex align-center gap-2">
                    <div v-if="isLinkedToWorkOrder" class="text-right d-flex align-center gap-2">
                      <VChip color="error" variant="tonal" size="small" class="font-weight-bold font-mono">
                        OT #{{ sale.work_order_number }}
                      </VChip>
                    </div>
                    <VBtn color="info" variant="flat" prepend-icon="ri-file-download-line" size="small"
                      class="font-weight-semibold" @click="openWorkOrderImportDialog">
                      Importar OT
                    </VBtn>
                  </div>
                </div>
              </template>
            </VCardItem>

            <VCardText class="pa-4 pa-sm-5">
              <div class="doc-type-cards-grid">
                <!-- Opción Factura -->
                <div class="doc-type-card" :class="{ 'active-invoice': sale.document_type === 'invoice' }"
                  @click="sale.document_type = 'invoice'; onDocumentTypeChange()">
                  <div class="d-flex align-center gap-3">
                    <div class="doc-type-icon-wrapper invoice-icon">
                      <VIcon icon="ri-bill-line" size="22" />
                    </div>
                    <div>
                      <div class="doc-type-title">
                        Factura Electrónica
                      </div>
                      <div class="doc-type-desc">
                        Documento fiscal válido SRI
                      </div>
                    </div>
                  </div>
                  <div class="d-flex align-center gap-2">
                    <span class="doc-type-badge badge-sri">
                      <VIcon icon="ri-shield-check-line" size="12" class="me-1" />
                      SRI Oficial
                    </span>
                    <div class="doc-type-radio" :class="{ 'radio-active-invoice': sale.document_type === 'invoice' }">
                      <VIcon :icon="sale.document_type === 'invoice' ? 'ri-checkbox-circle-fill' : 'ri-circle-line'"
                        size="20" />
                    </div>
                  </div>
                </div>

                <!-- Opción Nota de Venta -->
                <div class="doc-type-card" :class="{ 'active-sale-note': sale.document_type === 'sale_note' }"
                  @click="sale.document_type = 'sale_note'; onDocumentTypeChange()">
                  <div class="d-flex align-center gap-3">
                    <div class="doc-type-icon-wrapper note-icon">
                      <VIcon icon="ri-file-text-line" size="22" />
                    </div>
                    <div>
                      <div class="doc-type-title">
                        Nota de Venta
                      </div>
                      <div class="doc-type-desc">
                        Comprobante comercial interno
                      </div>
                    </div>
                  </div>
                  <div class="d-flex align-center gap-2">
                    <span class="doc-type-badge badge-internal">
                      Interno
                    </span>
                    <div class="doc-type-radio" :class="{ 'radio-active-note': sale.document_type === 'sale_note' }">
                      <VIcon :icon="sale.document_type === 'sale_note' ? 'ri-checkbox-circle-fill' : 'ri-circle-line'"
                        size="20" />
                    </div>
                  </div>
                </div>
              </div>
            </VCardText>
          </VCard>

          <!-- Tarjeta 2: Cliente, Vehículo y Detalles del Taller (Unidos) -->
          <VCard class="rounded-xl border-light elevation-1 mb-6 overflow-hidden">
            <VCardItem class="py-3 px-4 border-b">
              <template #title>
                <div class="d-flex align-center gap-3">
                  <VAvatar size="36" color="primary" variant="tonal" class="rounded-lg">
                    <VIcon icon="ri-user-settings-line" size="20" />
                  </VAvatar>
                  <div>
                    <h3 class="text-subtitle-1 font-weight-bold text-slate-900 mb-0">
                      Cliente y Detalles del Taller
                    </h3>
                    <p class="text-caption text-medium-emphasis mb-0">
                      Datos del cliente, vehículo y servicio técnico
                    </p>
                  </div>
                </div>
              </template>
            </VCardItem>

            <VCardText class="pa-4 pa-sm-5">
              <VRow>
                <!-- Fila 1: Número de documento, Fecha de Factura y Fecha de OT si difiere -->
                <VCol cols="12" :sm="hasDifferentWorkOrderDate ? 4 : 6">
                  <VTextField v-model="sale.document_number" label="Número de Documento *" :rules="[requiredRule]"
                    variant="outlined" density="comfortable" prepend-inner-icon="ri-hashtag" hide-details="auto"
                    required color="primary" :readonly="isLinkedToWorkOrder" :loading="isLoading"
                    :error="showValidationError && (!sale.document_number || !String(sale.document_number).trim())"
                    :error-messages="showValidationError && (!sale.document_number || !String(sale.document_number).trim()) ? ['Número de documento es requerido'] : []"
                    append-inner-icon="ri-refresh-line" @click:append-inner="onDocumentTypeChange"
                    :hint="isLinkedToWorkOrder ? `Vinculado a OT: ${sale.work_order_number || ''}` : undefined"
                    persistent-hint />
                </VCol>
                <VCol cols="12" :sm="hasDifferentWorkOrderDate ? 4 : 6">
                  <VTextField v-model="sale.service_date"
                    :label="sale.document_type === 'invoice' ? 'Fecha de Factura *' : 'Fecha de Servicio *'" type="date"
                    :rules="[requiredRule]" variant="outlined" density="comfortable"
                    prepend-inner-icon="ri-calendar-line" hide-details="auto" required color="primary"
                    :error="showValidationError && !sale.service_date"
                    :error-messages="showValidationError && !sale.service_date ? ['Fecha es requerida'] : []" />
                </VCol>
                <VCol v-if="hasDifferentWorkOrderDate" cols="12" sm="4">
                  <VTextField :model-value="sale.work_order_date" label="Fecha Orden de Trabajo" type="date"
                    variant="outlined" density="comfortable" prepend-inner-icon="ri-calendar-todo-line"
                    hide-details="auto" readonly color="primary" bg-color="grey-lighten-4"
                    hint="Fecha original de creación de la O/T" persistent-hint />
                </VCol>

                <!-- Fila 2: Cliente y Vehículo -->
                <VCol cols="12" sm="6">
                  <div class="d-flex align-center gap-2">
                    <VSearch v-model="selectedClient" :return-object="true" endpoint="clients/search"
                      item-title="full_name" label="Cliente *" icon="ri-user-line" :initial-item="selectedClient"
                      :rules="[(v) => !!v || !!sale.client_id || 'Cliente es requerido']"
                      :error="showValidationError && (!selectedClient || !sale.client_id)"
                      :error-messages="showValidationError && (!selectedClient || !sale.client_id) ? ['Cliente es requerido'] : []">
                      <template #item="{ props, item }">
                        <VListItem v-bind="props" :title="item.raw.full_name || item.raw.name">
                          <VListItemSubtitle v-if="item.raw.n_document" class="mt-1 text-grey">
                            Documento: {{ item.raw.n_document }}
                          </VListItemSubtitle>
                        </VListItem>
                      </template>
                    </VSearch>
                    <VBtn icon size="small" color="primary" variant="tonal" rounded="circle" type="button"
                      class="btn-circle-add rounded-circle" style="border-radius: 50% !important;">
                      <VIcon icon="ri-add-line" />
                      <VMenu activator="parent">
                        <VList density="compact" class="rounded-lg elevation-4 border">
                          <VListItem prepend-icon="ri-user-line" title="Cliente Final"
                            @click="isClientFinalAddDialogVisible = true" />
                          <VListItem prepend-icon="ri-building-line" title="Cliente Empresa"
                            @click="isClientCompanyAddDialogVisible = true" />
                        </VList>
                      </VMenu>
                    </VBtn>
                  </div>
                </VCol>

                <VCol cols="12" sm="6">
                  <div class="d-flex align-center gap-2" style="text-transform: capitalize;">
                    <VSearch v-model="selectedVehicle" :return-object="true" endpoint="vehicles/search"
                      item-title="license_plate"
                      :label="isVehicleRequired ? 'Vehículo * (Obligatorio para servicios)' : 'Vehículo (Opcional)'"
                      icon="ri-car-line" :initial-item="selectedVehicle"
                      :rules="[v => (!isVehicleRequired || !!v || !!sale.vehicle_id) || 'Debe asociar un vehículo obligatorio cuando la venta incluye servicios']"
                      :error="showValidationError && isVehicleRequired && (!selectedVehicle || !sale.vehicle_id)"
                      :error-messages="showValidationError && isVehicleRequired && (!selectedVehicle || !sale.vehicle_id) ? ['Debe asociar un vehículo obligatorio cuando la venta incluye servicios'] : []">
                      <template #item="{ props, item }">
                        <VListItem v-bind="props" :title="item.raw.license_plate">
                          <VListItemSubtitle class="mt-1 text-grey">
                            <span>{{ getBrandNameById(item.raw.brand?.name || item.raw.brand || item.raw.brand_id) }} {{
                              item.raw.model || '' }}</span>
                            <span v-if="item.raw.color" class="ms-1">• Color: {{ item.raw.color }}</span>
                            <span v-if="item.raw.client" class="text-primary font-weight-medium ms-2">
                              • Propietario: {{ item.raw.client.full_name || (item.raw.client.name + ' ' +
                                (item.raw.client.surname || '')) }}
                            </span>
                          </VListItemSubtitle>
                        </VListItem>
                      </template>
                    </VSearch>
                    <VBtn color="primary" variant="tonal" size="small" rounded="circle" type="button"
                      class="btn-circle-add rounded-circle" style="border-radius: 50% !important;" icon="ri-add-line"
                      @click="isVehicleAddDialogVisible = true" />
                  </div>
                </VCol>

                <!-- Fila de Resumen 50% Cliente / 50% Vehículo (siempre mitad y mitad) -->
                <template v-if="selectedClient || selectedVehicle || clientVehicles.length > 0">
                  <!-- Mitad Izquierda: Datos del Cliente -->
                  <VCol cols="12" sm="6" class="pt-0">
                    <div v-if="selectedClient" class="rounded-xl border bg-slate-50 pa-3 h-100 d-flex align-center gap-3">
                      <VAvatar color="primary" variant="tonal" size="38" class="rounded-lg flex-shrink-0">
                        <VIcon icon="ri-id-card-line" size="20" />
                      </VAvatar>
                      <div class="d-flex flex-column overflow-hidden flex-grow-1 min-w-0">
                        <div class="d-flex align-center gap-2 flex-wrap">
                          <span class="font-mono font-weight-bold text-slate-800 text-body-2">
                            {{ selectedClient.n_document || 'Sin Documento' }}
                          </span>
                          <span v-if="selectedClient.type_client" class="text-caption text-medium-emphasis">
                            • {{ selectedClient.type_client == 2 ? 'Empresa' : 'Persona Natural' }}
                          </span>
                        </div>
                        <div class="d-flex align-center gap-x-3 gap-y-0.5 mt-0.5 text-caption text-medium-emphasis flex-wrap">
                          <span v-if="selectedClient.phone" class="d-flex align-center gap-1">
                            <VIcon icon="ri-phone-line" size="13" /> {{ selectedClient.phone }}
                          </span>
                          <span v-if="selectedClient.email" class="d-flex align-center gap-1 text-truncate">
                            <VIcon icon="ri-mail-line" size="13" /> {{ selectedClient.email }}
                          </span>
                          <span v-if="selectedClient.address" class="d-flex align-center gap-1 text-truncate">
                            <VIcon icon="ri-map-pin-line" size="13" /> {{ selectedClient.address }}
                          </span>
                        </div>
                      </div>
                    </div>
                  </VCol>

                  <!-- Mitad Derecha: Vehículo seleccionado o sugerencias registradas del cliente -->
                  <VCol cols="12" sm="6" class="pt-0">
                    <div v-if="selectedVehicle" class="rounded-xl border bg-slate-50 pa-3 h-100 d-flex align-center gap-3">
                      <VAvatar color="secondary" variant="tonal" size="38" class="rounded-lg flex-shrink-0">
                        <VIcon icon="ri-car-line" size="20" color="secondary" />
                      </VAvatar>
                      <div class="d-flex flex-column flex-grow-1 overflow-hidden min-w-0">
                        <div class="d-flex align-center gap-2 flex-wrap">
                          <span class="font-mono font-weight-bold text-slate-800 text-body-2">
                            {{ selectedVehicle.formatted_plate || selectedVehicle.license_plate }}
                          </span>
                          <span v-if="selectedVehicle.year && !getVehicleBrandModel(selectedVehicle).includes(selectedVehicle.year)"
                            class="text-caption text-slate-500">
                            • {{ selectedVehicle.year }}
                          </span>
                          <span v-if="selectedVehicle.color" class="text-caption text-slate-500">
                            • {{ String(selectedVehicle.color).toUpperCase() }}
                          </span>
                        </div>
                        <div class="text-caption text-slate-700 font-weight-medium text-truncate mt-0.5"
                          :title="getVehicleBrandModel(selectedVehicle)">
                          {{ getVehicleBrandModel(selectedVehicle) }}
                        </div>

                        <div v-if="isVehicleOwnerDifferentFromClient"
                          class="d-flex align-center justify-space-between gap-2 mt-1 px-2 py-0.5 rounded border border-warning bg-amber-50">
                          <span class="text-caption text-amber-900 text-truncate" style="font-size: 0.75rem;">
                            <VIcon icon="ri-user-shared-line" size="13" color="warning" class="me-1" />
                            Dueño: <strong>{{ getVehicleOwnerName || 'Otro cliente' }}</strong>
                          </span>
                          <VBtn size="x-small" variant="text" color="warning" density="compact"
                            class="font-weight-bold text-none px-1" type="button" @click="setClientToVehicleOwner">
                            Asignar
                          </VBtn>
                        </div>
                      </div>
                    </div>

                    <div v-else-if="clientVehicles.length > 0"
                      class="rounded-xl border bg-slate-50 pa-3 h-100 d-flex flex-column justify-center gap-2"
                      style="border-color: rgba(var(--v-theme-primary), 0.25) !important;">
                      <div class="d-flex align-center justify-space-between gap-2">
                        <div class="d-flex align-center gap-1.5 text-caption font-weight-bold text-primary min-w-0">
                          <VIcon icon="ri-lightbulb-line" size="15" color="primary" class="flex-shrink-0" />
                          <span class="text-truncate">{{ clientVehicles.length === 1 ? 'Vehículo registrado del cliente:' : 'Vehículos registrados del cliente:' }}</span>
                        </div>
                        <div class="d-flex align-center gap-0.5 flex-shrink-0">
                          <VBtn v-if="clientVehicles.length === 1" size="x-small" variant="text" color="primary"
                            density="compact" type="button" class="text-none font-weight-semibold px-1.5"
                            style="min-width: auto; font-size: 0.75rem; letter-spacing: 0;"
                            @click="selectSuggestedVehicle(clientVehicles[0])">
                            Asignar
                          </VBtn>
                          <VBtn v-else size="x-small" variant="text" color="primary" density="compact"
                            prepend-icon="ri-list-check" type="button" class="text-none font-weight-semibold px-1.5"
                            style="min-width: auto; font-size: 0.75rem; letter-spacing: 0;"
                            @click="showVehicleSuggestionDialog = true">
                            Ver lista ({{ clientVehicles.length }})
                          </VBtn>
                          <VBtn icon="ri-close-line" size="x-small" variant="text" color="secondary" density="compact"
                            type="button" title="Cerrar sugerencia" @click="dismissSuggestedVehicle()" />
                        </div>
                      </div>

                      <div class="d-flex flex-column gap-2">
                        <VCard v-for="veh in clientVehicles.slice(0, 2)" :key="veh.id"
                          class="pa-2 px-3 rounded-lg border bg-white cursor-pointer transition-all hover-elevate d-flex align-center gap-2.5 elevation-0 w-100"
                          style="border-color: #cbd5e1 !important;" @click="selectSuggestedVehicle(veh)">
                          <VAvatar size="30" color="primary" variant="tonal" rounded="lg" class="flex-shrink-0">
                            <VIcon icon="ri-car-fill" size="16" />
                          </VAvatar>
                          <div class="d-flex flex-column min-w-0 flex-grow-1">
                            <div class="d-flex align-center gap-1.5 flex-wrap">
                              <span class="font-mono font-weight-bold text-slate-900 text-body-2">
                                {{ veh.formatted_plate || veh.license_plate }}
                              </span>
                              <span v-if="veh.year" class="text-caption text-medium-emphasis" style="font-size: 11px;">
                                • {{ veh.year }}
                              </span>
                              <span v-if="veh.color" class="text-caption text-medium-emphasis" style="font-size: 11px;">
                                • {{ String(veh.color).toUpperCase() }}
                              </span>
                            </div>
                            <div v-if="veh.brand || veh.model"
                              class="text-caption font-weight-medium text-slate-700 text-truncate"
                              :title="getVehicleBrandModel(veh)">
                              {{ getVehicleBrandModel(veh) }}
                            </div>
                          </div>
                        </VCard>
                      </div>
                    </div>
                  </VCol>
                </template>

                <!-- Fila 3: Kilometraje y Técnicos -->
                <VCol cols="12" sm="6">
                  <label class="text-caption font-weight-bold text-slate-800 mb-1 d-block">Kilometraje</label>
                  <VTextField v-model="sale.mileage" placeholder="Ej: 45000" type="number" variant="outlined"
                    density="comfortable" prepend-inner-icon="ri-dashboard-3-line" hide-details="auto"
                    color="primary" />
                </VCol>
                <VCol cols="12" sm="6">
                  <label class="text-caption font-weight-bold text-slate-800 mb-1 d-block">Técnicos</label>
                  <VAutocomplete v-model="sale.technicians" :items="employees"
                    :item-title="item => `${item.first_name} ${item.last_name}${item.position ? ' - ' + item.position : ''}`"
                    item-value="id" placeholder="Seleccionar técnicos..." prepend-inner-icon="ri-user-settings-line"
                    variant="outlined" density="comfortable" clearable multiple chips :readonly="isLinkedToWorkOrder"
                    :hint="isLinkedToWorkOrder ? 'Heredados de la orden de trabajo' : 'Opcional: uno o más'"
                    persistent-hint class="fix-notch-bug">
                    <template #chip="{ props, item }">
                      <VChip v-bind="props" size="small" color="primary" variant="tonal"
                        :text="`${item.raw.first_name} ${item.raw.last_name}`" />
                    </template>
                  </VAutocomplete>
                </VCol>
              </VRow>
            </VCardText>
          </VCard>

          <!-- Tarjeta 3: Productos y Servicios -->
          <VCard class="rounded-xl border-light elevation-1 mb-6 overflow-hidden">
            <VCardItem class="py-3 px-4 border-b">
              <template #title>
                <div class="d-flex align-center justify-space-between flex-wrap gap-2">
                  <div class="d-flex align-center gap-3">
                    <VAvatar size="36" color="success" variant="tonal" class="rounded-lg">
                      <VIcon icon="ri-shopping-bag-3-line" size="20" />
                    </VAvatar>
                    <div>
                      <h3 class="text-subtitle-1 font-weight-bold text-slate-900 mb-0">
                        Productos y Servicios
                      </h3>
                      <p class="text-caption text-medium-emphasis mb-0">
                        Agrega ítems
                      </p>
                    </div>
                  </div>
                  <div class="d-flex gap-2">
                    <VBtn size="small" color="primary" variant="flat" prepend-icon="ri-box-3-line"
                      class="font-weight-semibold" @click="addTemporaryProduct">
                      Producto Temporal
                    </VBtn>
                    <VBtn size="small" color="info" variant="flat" prepend-icon="ri-tools-line"
                      class="font-weight-semibold" @click="isAddServiceDialogVisible = true">
                      Servicio Express
                    </VBtn>
                  </div>
                </div>
              </template>
            </VCardItem>

            <VCardText class="pa-4 pa-sm-5">
              <!-- Cuadro de búsqueda de productos -->
              <div class="mb-4">
                <VSearch v-model="searchProduct" endpoint="products/search" item-title="description"
                  :return-object="true" label="Buscar y agregar producto por nombre, código o SKU..."
                  icon="ri-search-line" class="mb-0" hide-details @change="onProductSelected">
                  <template #item="{ props, item }">
                    <VListItem v-bind="props" :title="undefined">
                      <template #prepend>
                        <VAvatar size="32" color="primary" variant="tonal" class="rounded-lg">
                          <VIcon icon="ri-box-3-line" size="18" />
                        </VAvatar>
                      </template>
                      <VListItemTitle style="white-space: normal !important; line-height: 1.4;"
                        class="font-weight-medium text-body-2">
                        {{ item.raw.description || item.raw.name }}
                      </VListItemTitle>
                      <VListItemSubtitle v-if="item.raw.code_aux || item.raw.sku" class="mt-1 text-grey">
                        Código: {{ item.raw.code_aux || item.raw.sku }}
                      </VListItemSubtitle>
                      <template #append>
                        <VChip size="small" color="success" variant="tonal" class="font-weight-bold">
                          ${{ getProductPriceWithTax(item.raw).toFixed(2) }}
                        </VChip>
                      </template>
                    </VListItem>
                  </template>
                </VSearch>
              </div>

              <!-- Tabla de items -->
              <div v-if="sale.items.length > 0" class="rounded-xl border overflow-hidden">
                <table class="custom-sales-items-table">
                  <thead>
                    <tr class="bg-slate-50 text-caption font-weight-bold">
                      <th class="text-left th-desc">
                        Ítem / Descripción
                      </th>
                      <th class="text-center th-qty">
                        Cant.
                      </th>
                      <th class="text-center th-price">
                        P.V.P
                      </th>
                      <th class="text-center th-discount">
                        Desc. $
                      </th>
                      <th class="text-right th-subtotal">
                        Subtotal
                      </th>
                      <th class="text-center th-actions">
                        Acc.
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="(item, index) in sale.items" :key="index" class="sales-item-row">
                      <!-- Columna Descripción -->
                      <td class="td-desc">
                        <div class="d-flex align-center gap-2 py-1">
                          <VAvatar size="28" :color="item.type === 'service' ? 'info' : 'primary'" variant="tonal"
                            class="rounded-lg flex-shrink-0">
                            <VIcon :icon="item.type === 'service' ? 'ri-tools-line' : 'ri-box-3-line'" size="14" />
                          </VAvatar>
                          <div class="desc-content-col">
                            <input v-model="item.description" type="text" placeholder="Descripción del ítem..."
                              class="item-title-input" :title="item.description">
                            <div class="item-meta-row mt-0.5">
                              <span class="meta-tag cursor-pointer"
                                :class="isServiceItem(item) ? 'tag-service' : 'tag-product'"
                                title="Clic para alternar entre Producto y Servicio" @click="toggleItemType(item)">
                                {{ isServiceItem(item) ? 'Servicio' : 'Producto' }}
                              </span>
                              <span v-if="!isServiceItem(item) && sale.document_type !== 'quote'"
                                class="meta-stock cursor-pointer d-inline-flex align-center gap-1"
                                :class="{ 'stock-low stock-insufficient-pill': item.quantity > getProductStock(item.product_id, item) || getProductStock(item.product_id, item) <= 0 }"
                                title="Clic para ajustar stock del producto"
                                @click.stop="item.product_id ? openQuickStockDialog(item.product_id, item, item.quantity) : null">
                                <template v-if="getProductStock(item.product_id, item) <= 0">
                                  Sin stock (0)
                                </template>
                                <template v-else-if="item.quantity > getProductStock(item.product_id, item)">
                                  Sin stock suficiente (disp: {{ getProductStock(item.product_id, item) }})
                                </template>
                                <template v-else>
                                  {{ getProductStock(item.product_id, item) }} stock
                                </template>
                                <VIcon v-if="item.product_id" icon="ri-edit-line" size="11" />
                              </span>
                              <span v-if="getProductSku(item.product_id) || item.sku" class="meta-sku font-mono">
                                {{ getProductSku(item.product_id) || item.sku }}
                              </span>
                            </div>
                          </div>
                        </div>
                      </td>

                      <!-- Columna Cantidad -->
                      <td class="td-qty text-center">
                        <div class="qty-stepper-mini">
                          <button type="button" class="qty-mini-btn" :disabled="item.quantity <= 1"
                            @click="item.quantity--">
                            <VIcon icon="ri-subtract-line" size="12" />
                          </button>
                          <span class="qty-mini-val font-mono">{{ item.quantity }}</span>
                          <button type="button" class="qty-mini-btn"
                            :disabled="item.quantity >= 99 || isItemQtyAtStockLimit(item)"
                            @click="incrementItemQuantity(item)">
                            <VIcon icon="ri-add-line" size="12" />
                          </button>
                        </div>
                      </td>

                      <!-- Columna Precio Unitario -->
                      <td class="td-price text-center">
                        <div class="cell-input-wrapper">
                          <span class="cell-prefix">$</span>
                          <input v-model.number="item.price" type="number" min="0" step="0.01"
                            class="cell-number-input font-mono font-weight-bold text-slate-800" placeholder="0.00">
                        </div>
                      </td>

                      <!-- Columna Descuento -->
                      <td class="td-discount text-center">
                        <div class="cell-input-wrapper">
                          <span class="cell-prefix">$</span>
                          <input v-model.number="item.discount" type="number" min="0" step="0.01"
                            class="cell-number-input font-mono font-weight-medium text-error" placeholder="0.00">
                        </div>
                      </td>

                      <!-- Columna Subtotal -->
                      <td class="td-subtotal text-right">
                        <span class="font-mono font-weight-black text-success" style="font-size: 0.88rem;">
                          ${{ ((item.quantity * item.price) - (item.discount || 0)).toFixed(2) }}
                        </span>
                      </td>

                      <!-- Columna Acciones -->
                      <td class="td-actions text-center">
                        <VBtn icon="ri-delete-bin-line" size="x-small" color="error" variant="text"
                          class="delete-item-btn" @click="removeItem(index)" />
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <!-- Estado Vacío -->
              <div v-else class="text-center pa-10 rounded-xl bg-slate-50 border border-dashed">
                <VAvatar color="primary" variant="tonal" size="64" class="mb-3">
                  <VIcon icon="ri-shopping-cart-line" size="32" />
                </VAvatar>
                <div class="text-subtitle-1 font-weight-bold text-slate-900">
                  No hay productos o servicios agregados
                </div>
                <div class="text-body-2 text-medium-emphasis mt-1">
                  Usa el buscador para agregar ítems o crea un producto/servicio temporal.
                </div>
              </div>
            </VCardText>
          </VCard>
        </VCol>

        <!-- Columna Derecha (4 cols): Pagos, Observaciones y Resumen Financiero -->
        <VCol cols="12" lg="4">
          <div class="d-flex flex-column gap-4">
            <!-- Tarjeta 4: Condiciones de Pago (Elegante, Intuitiva y Compacta) -->
            <VCard v-if="sale.document_type !== 'quote'" id="payment-conditions-section"
              class="rounded-xl border-light elevation-1 overflow-hidden">
              <VCardItem class="py-2.5 px-4 border-b">
                <template #title>
                  <div class="d-flex align-center justify-space-between w-100">
                    <div class="d-flex align-center gap-2">
                      <VAvatar size="30" color="primary" variant="tonal" class="rounded-lg">
                        <VIcon icon="ri-wallet-3-line" size="17" />
                      </VAvatar>
                      <div>
                        <h3 class="text-subtitle-2 font-weight-bold text-slate-900 mb-0">
                          Condiciones de Pago
                        </h3>
                      </div>
                    </div>
                    <VBtn v-if="!sale.is_credited && paymentDistributions.length > 0" color="primary" variant="flat"
                      size="x-small" prepend-icon="ri-add-line" class="font-weight-bold px-2"
                      @click="addPaymentDistribution">
                      Dividir Pago
                    </VBtn>
                  </div>
                </template>
              </VCardItem>

              <VCardText class="pa-3 d-flex flex-column gap-3">
                <!-- Banner informativo de anticipos en la OT vinculada -->
                <div v-if="importedWorkOrderTotalAdvances > 0"
                  class="pa-3 rounded-xl bg-emerald-50 border border-emerald-200 d-flex align-start gap-2.5">
                  <VIcon icon="ri-hand-coin-line" size="22" color="success" class="mt-0.5 shrink-0" />
                  <div class="flex-grow-1">
                    <div class="d-flex align-center justify-space-between flex-wrap gap-1">
                      <span class="text-caption font-weight-bold text-emerald-900">
                        Anticipo Previo en OT: ${{ importedWorkOrderTotalAdvances.toFixed(2) }}
                      </span>
                      <VChip size="x-small" color="success" variant="flat" class="font-weight-bold">
                        Saldo a Cobrar: ${{ balanceToCollectToday.toFixed(2) }}
                      </VChip>
                    </div>
                    <div class="text-caption text-emerald-800 mt-0.5" style="font-size: 0.73rem; line-height: 1.25;">
                      El cliente ya abonó ${{ importedWorkOrderTotalAdvances.toFixed(2) }} a cuenta. La factura se
                      emitirá por
                      el total (${{ total.toFixed(2) }}), pero solo se ingresará a caja/banco el saldo de <strong>${{
                        balanceToCollectToday.toFixed(2) }}</strong>.
                    </div>
                  </div>
                </div>

                <!-- Selector Principal: Contado vs Crédito -->
                <div class="d-flex gap-2">
                  <div class="payment-mode-card flex-grow-1" :class="{ 'active-contado': !sale.is_credited }"
                    @click="setContado">
                    <div class="mode-icon-circle">
                      <VIcon icon="ri-money-dollar-circle-line" size="18" />
                    </div>
                    <div>
                      <div class="mode-title">
                        Al Contado
                      </div>
                      <div class="mode-subtitle">
                        Cobro inmediato
                      </div>
                    </div>
                  </div>

                  <div class="payment-mode-card flex-grow-1" :class="{ 'active-credito': sale.is_credited }"
                    @click="setCredito">
                    <div class="mode-icon-circle">
                      <VIcon icon="ri-calendar-todo-line" size="18" />
                    </div>
                    <div>
                      <div class="mode-title">
                        A Crédito
                      </div>
                      <div class="mode-subtitle">
                        Pago diferido
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Mensaje cuando es a crédito -->
                <div v-if="sale.is_credited"
                  class="pa-3 rounded-xl bg-amber-50/80 border border-amber-200 d-flex align-start gap-2.5">
                  <VIcon icon="ri-information-line" size="20" color="warning" class="mt-0.5 shrink-0" />
                  <div>
                    <div class="text-caption font-weight-bold text-amber-900">
                      Venta registrada a crédito
                    </div>
                    <div class="text-caption text-amber-800" style="font-size: 0.72rem; line-height: 1.2;">
                      Se emitirá con estado de pago pendiente como cuenta por cobrar.
                    </div>
                  </div>
                </div>

                <!-- Lista de Pagos cuando es al contado -->
                <template v-else>
                  <!-- Anticipo OT previo compacto y sobrio -->
                  <div v-if="importedWorkOrderTotalAdvances > 0"
                    class="d-flex justify-space-between align-center py-2 px-3 mb-3 rounded-lg bg-slate-50 border">
                    <span class="text-caption font-weight-medium text-slate-700">
                      Anticipo en OT #{{ sale.work_order_number || '' }}: <strong class="text-success font-mono">${{
                        importedWorkOrderTotalAdvances.toFixed(2) }}</strong>
                    </span>
                    <span class="text-caption text-slate-600">
                      Saldo a cobrar: <strong class="text-primary font-mono">${{ balanceToCollectToday.toFixed(2)
                      }}</strong>
                    </span>
                  </div>

                  <div v-if="paymentDistributions.length === 0" class="pa-3 text-center rounded-xl border bg-slate-50">
                    <div class="text-caption text-medium-emphasis mb-2">
                      No hay método de cobro seleccionado
                    </div>
                    <VBtn size="x-small" color="primary" variant="tonal" prepend-icon="ri-add-line"
                      @click="initializePaymentDistribution">
                      Agregar Cobro
                    </VBtn>
                  </div>

                  <div v-for="(dist, index) in paymentDistributions" :key="index" class="payment-dist-card">
                    <!-- Encabezado de pago si hay más de 1 -->
                    <div v-if="paymentDistributions.length > 1"
                      class="d-flex justify-space-between align-center pb-2 border-b">
                      <span class="text-caption font-weight-bold text-slate-700">Pago #{{ index + 1 }}</span>
                      <VBtn icon="ri-close-line" size="x-small" color="error" variant="text" title="Eliminar este pago"
                        @click="removePaymentDistribution(index)" />
                    </div>

                    <!-- Métodos de pago tipo pastilla -->
                    <div class="payment-methods-row">
                      <div class="payment-method-pill" :class="{ 'active-cash': dist.payment_method === 'Efectivo' }"
                        @click="onPaymentMethodChange(dist, 'Efectivo')">
                        <VIcon icon="ri-money-dollar-circle-line" size="16" />
                        <span>Efectivo</span>
                      </div>

                      <div class="payment-method-pill"
                        :class="{ 'active-transfer': dist.payment_method === 'Transferencia' }"
                        @click="onPaymentMethodChange(dist, 'Transferencia')">
                        <VIcon icon="ri-bank-line" size="16" />
                        <span>Transferencia</span>
                      </div>

                      <VMenu>
                        <template #activator="{ props }">
                          <div v-bind="props" class="payment-method-pill flex-grow-0 px-2.5"
                            :class="{ 'active-other': dist.payment_method && dist.payment_method !== 'Efectivo' && dist.payment_method !== 'Transferencia' }"
                            title="Más opciones de pago">
                            <VIcon icon="ri-more-fill" size="16" />
                          </div>
                        </template>
                        <VList density="compact">
                          <VListItem title="Tarjeta de Crédito" prepend-icon="ri-bank-card-line"
                            @click="onPaymentMethodChange(dist, 'Tarjeta de Crédito')" />
                          <VListItem title="Tarjeta de Débito" prepend-icon="ri-bank-card-2-line"
                            @click="onPaymentMethodChange(dist, 'Tarjeta de Débito')" />
                        </VList>
                      </VMenu>
                    </div>

                    <!-- Indicador si no ha seleccionado método de pago -->
                    <div v-if="!dist.payment_method" class="payment-unselected-notice">
                      <VIcon icon="ri-information-line" size="16" class="notice-icon" />
                      <span class="notice-text">Selecciona una forma de pago para registrar el cobro</span>
                    </div>

                    <!-- Etiqueta si seleccionó tarjeta -->
                    <div
                      v-if="dist.payment_method && dist.payment_method !== 'Efectivo' && dist.payment_method !== 'Transferencia'"
                      class="text-caption font-weight-bold text-primary d-flex align-center gap-1.5 py-1 px-2.5 rounded-lg bg-indigo-50 border border-indigo-100">
                      <VIcon icon="ri-checkbox-circle-fill" size="14" />
                      <span>Método: {{ dist.payment_method }}</span>
                    </div>

                    <!-- Selector de Banco si es Transferencia -->
                    <div v-if="dist.payment_method === 'Transferencia'" class="payment-bank-select-wrapper">
                      <VSelect v-model="dist.account_id" :items="accounts" item-title="name" item-value="id"
                        label="Banco de Destino *" placeholder="Seleccionar banco..." variant="outlined"
                        density="compact" color="info" prepend-inner-icon="ri-bank-line" :rules="[requiredRule]"
                        hide-details="auto" />
                    </div>

                    <!-- Fila de Monto a Cobrar -->
                    <div class="payment-amount-row">
                      <span class="text-caption font-weight-bold text-slate-700">
                        {{ importedWorkOrderTotalAdvances > 0 ? 'Saldo a Cobrar Hoy:' : 'Monto:' }}
                      </span>
                      <div style="width: 140px;">
                        <VTextField v-model.number="dist.amount" type="number" min="0" step="0.01" prefix="$"
                          variant="outlined" density="compact" hide-details="auto" class="font-mono font-weight-bold"
                          @input="handlePaymentAmountChange(dist, index)"
                          @blur="handlePaymentAmountChange(dist, index)" />
                      </div>
                    </div>
                  </div>

                  <!-- Indicador de balance pendiente si existe -->
                  <div v-if="paymentDistributions.length > 0 && Math.abs(remainingAmount) > 0.009"
                    class="text-caption text-right font-weight-bold"
                    :class="remainingAmount < 0 ? 'text-error' : 'text-primary'">
                    {{ remainingAmount > 0 ? `Falta distribuir: $${remainingAmount.toFixed(2)}` : `Excedente:
                    $${Math.abs(remainingAmount).toFixed(2)}` }}
                  </div>
                </template>
              </VCardText>
            </VCard>

            <!-- Tarjeta 5: Observaciones y Notas (Compacta) -->
            <VCard class="rounded-xl border-light elevation-1 overflow-hidden">
              <VCardItem class="py-2 px-4 border-b">
                <template #title>
                  <div class="d-flex align-center gap-2">
                    <VIcon icon="ri-file-text-line" size="17" class="text-medium-emphasis" />
                    <span class="text-subtitle-2 font-weight-bold text-slate-800">Observaciones y Notas</span>
                  </div>
                </template>
              </VCardItem>
              <VCardText class="pa-3">
                <VTextarea v-model="sale.observations" placeholder="Notas o términos y condiciones adicionales..."
                  variant="outlined" rows="2" density="compact" hide-details="auto" color="primary" />
              </VCardText>
            </VCard>

            <!-- Tarjeta 6: Resumen Financiero & Acciones -->
            <VCard class="rounded-xl border-light elevation-1 overflow-hidden">
              <VCardItem class="py-3 px-4 border-b">
                <template #title>
                  <div class="d-flex align-center gap-3">
                    <VAvatar size="36" color="primary" variant="tonal" class="rounded-lg">
                      <VIcon icon="ri-calculator-line" size="20" />
                    </VAvatar>
                    <div>
                      <h3 class="text-subtitle-1 font-weight-bold text-slate-900 mb-0">
                        Resumen Financiero
                      </h3>
                      <p class="text-caption text-medium-emphasis mb-0">
                        {{ sale.items.length }} {{ sale.items.length === 1 ? 'ítem agregado' : 'ítems agregados' }}
                      </p>
                    </div>
                  </div>
                </template>
              </VCardItem>

              <VCardText class="pa-4 d-flex flex-column gap-3">
                <div class="d-flex justify-space-between align-center text-body-2">
                  <span class="text-medium-emphasis font-weight-medium">Subtotal Bruto:</span>
                  <span class="font-mono font-weight-bold">${{ grossSubtotal.toFixed(2) }}</span>
                </div>
                <div v-if="totalDiscount > 0" class="d-flex justify-space-between align-center text-body-2 text-error">
                  <span class="font-weight-medium">Descuento:</span>
                  <span class="font-mono font-weight-bold">-${{ totalDiscount.toFixed(2) }}</span>
                </div>
                <div class="d-flex justify-space-between align-center text-body-2">
                  <span class="text-medium-emphasis font-weight-medium">Base Imponible:</span>
                  <span class="font-mono font-weight-bold">${{ subtotal.toFixed(2) }}</span>
                </div>
                <div v-if="sale.document_type === 'invoice'"
                  class="d-flex justify-space-between align-center text-body-2">
                  <span class="text-medium-emphasis font-weight-medium">IVA (15%):</span>
                  <span class="font-mono font-weight-bold">${{ taxAmount.toFixed(2) }}</span>
                </div>

                <!-- Desglose de Anticipo si la OT tiene abonos -->
                <div v-if="importedWorkOrderTotalAdvances > 0"
                  class="d-flex justify-space-between align-center text-body-2 py-1 px-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
                  <span class="text-caption font-weight-bold text-emerald-900 d-flex align-center gap-1">
                    <VIcon icon="ri-hand-coin-line" size="15" color="success" />
                    Menos Anticipo OT:
                  </span>
                  <span class="font-mono font-weight-bold text-success">- ${{ importedWorkOrderTotalAdvances.toFixed(2)
                  }}</span>
                </div>

                <div v-if="importedWorkOrderTotalAdvances > 0"
                  class="d-flex justify-space-between align-center text-body-2 font-weight-bold text-slate-800">
                  <span>Saldo a Cobrar Hoy:</span>
                  <span class="font-mono text-subtitle-2 text-primary font-weight-black">${{
                    balanceToCollectToday.toFixed(2)
                  }}</span>
                </div>

                <div class="d-flex justify-space-between align-center pa-3 rounded-xl bg-slate-50 border mt-1">
                  <div>
                    <div class="text-caption font-weight-bold text-slate-500 text-uppercase">
                      {{ sale.document_type === 'quote' ? 'Total Cotizado'
                        : (sale.document_type === 'invoice' ? 'Total Factura(SRI)' : 'Total a Pagar') }}
                    </div>
                    <div class="text-h4 font-weight-black text-primary font-mono mt-0.5">
                      ${{ total.toFixed(2) }}
                    </div>
                    <div v-if="importedWorkOrderTotalAdvances > 0"
                      class="text-caption text-success font-weight-semibold" style="font-size: 0.72rem;">
                      Cobro neto hoy: ${{ balanceToCollectToday.toFixed(2) }}
                    </div>
                  </div>
                  <VAvatar color="primary" variant="tonal" size="44" class="rounded-xl">
                    <VIcon icon="ri-wallet-3-line" size="24" />
                  </VAvatar>
                </div>
              </VCardText>

              <VDivider />

              <VCardActions class="pa-4 d-flex flex-column gap-2">
                <!-- Alerta de Validación Visible -->
                <VAlert v-if="showValidationError && validationErrorMessage" type="warning" variant="tonal"
                  density="compact" closable class="w-100 mb-2 text-caption font-weight-bold" icon="ri-alert-fill"
                  @click:close="showValidationError = false; stockErrorProductId = null">
                  {{ validationErrorMessage }}
                </VAlert>

                <!-- Botón Principal Prominente -->
                <VBtn type="submit" block color="primary" variant="elevated" height="44" prepend-icon="ri-save-3-line"
                  class="rounded-lg font-weight-bold elevation-2 text-none"
                  style="font-size: 0.95rem; letter-spacing: 0.3px;" :loading="isSubmitting" :disabled="isProcessing">
                  {{ sale.document_type === 'invoice' ? 'Crear Factura' : 'Crear Nota de Venta' }}
                </VBtn>

                <!-- Botón Despachar sin Pago -->
                <VBtn v-if="sale.document_type !== 'quote'" block color="info" variant="tonal" height="38"
                  prepend-icon="ri-truck-line" class="rounded-lg font-weight-semibold text-none"
                  :loading="isDispatching" :disabled="isProcessing" @click.prevent="dispatchSale">
                  Despachar sin pago (Pendiente)
                </VBtn>

                <!-- Fila de Acciones Secundarias Equilibradas -->
                <div class="d-flex align-center gap-2 w-100 mt-1" style="gap: 8px;">

                  <VBtn color="info" variant="flat" height="38" prepend-icon="ri-draft-line"
                    class="rounded-lg font-weight-semibold text-none" style="flex: 1;" :loading="isSavingDraft"
                    @click="saveDraft">
                    Borrador
                  </VBtn>

                  <VBtn color="secondary" variant="outlined" height="38" prepend-icon="ri-close-line"
                    class="rounded-lg font-weight-medium text-none" style="flex: 1;" :disabled="isProcessing"
                    @click="cancelAndReturn">
                    Cancelar
                  </VBtn>
                </div>
              </VCardActions>
            </VCard>
          </div>
        </VCol>
      </VRow>
    </VForm>


    <!-- Dialogs -->
    <ClientFinalAddDialog v-if="isClientFinalAddDialogVisible" v-model:isDialogVisible="isClientFinalAddDialogVisible"
      @add-client-final="handleClientAdded" />
    <ClientCompanyAddDialog v-if="isClientCompanyAddDialogVisible"
      v-model:isDialogVisible="isClientCompanyAddDialogVisible" @add-client-company="handleClientAdded" />
    <VehicleAddDialog v-if="isVehicleAddDialogVisible" v-model:isDialogVisible="isVehicleAddDialogVisible"
      :client-selected-id="sale.client_id" @add-vehicle="handleVehicleAdded" />

    <!-- Diálogo de importación de orden de trabajo -->
    <WorkOrderImportDialog v-model:is-dialog-visible="isWorkOrderImportDialogVisible" @select-order="selectWorkOrder" />

    <!-- Dialog para agregar servicio express -->
    <AddServiceDialog :is-dialog-visible="isAddServiceDialogVisible"
      @update:is-dialog-visible="isAddServiceDialogVisible = $event" @service-added="handleServiceAdded" />

    <!-- Diálogo de Ajuste Rápido de Stock (mismo que en Listado de Productos) -->
    <ProductStockDialog v-if="selectedStockProduct" v-model:isDialogVisible="isQuickStockDialogVisible"
      :product="selectedStockProduct" :required-quantity="stockDialogRequiredQty" @updated="handleQuickStockUpdated" />
    <!-- Diálogo para escoger vehículo cuando el cliente tiene múltiples vehículos -->
    <VDialog v-model="showVehicleSuggestionDialog" max-width="580" scrollable>
      <VCard class="custom-dialog-card rounded-xl overflow-hidden">
        <div class="d-flex align-center justify-space-between px-5 py-4 bg-white">
          <div class="d-flex align-center gap-3 min-w-0">
            <VAvatar size="40" color="primary" variant="tonal" rounded="lg" class="flex-shrink-0">
              <VIcon icon="ri-car-line" size="21" />
            </VAvatar>
            <div class="min-w-0">
              <h3 class="text-subtitle-1 font-weight-bold text-high-emphasis mb-0" style="line-height: 1.25;">
                Vehículos Registrados del Cliente
              </h3>
              <p class="text-caption text-medium-emphasis mb-0 mt-0.5">
                Selecciona el vehículo asociado a la venta
              </p>
            </div>
          </div>
          <VBtn icon="ri-close-line" variant="text" size="small" color="secondary"
            @click="showVehicleSuggestionDialog = false" />
        </div>

        <VDivider />

        <VCardText class="pa-5 bg-white" style="max-height: 440px;">
          <div v-if="selectedClient"
            class="mb-4 pa-3 rounded-lg border d-flex align-center justify-space-between gap-3"
            style="background-color: #f8fafc; border-color: #e2e8f0 !important;">
            <div class="d-flex align-center gap-2 min-w-0">
              <VIcon icon="ri-user-line" size="17" color="primary" class="flex-shrink-0" />
              <div class="text-caption text-high-emphasis text-truncate">
                <span class="text-medium-emphasis">Cliente:</span>
                <strong class="ms-1">{{ selectedClient.full_name || selectedClient.name }}</strong>
              </div>
            </div>
            <VChip size="x-small" color="primary" variant="tonal" class="font-weight-semibold flex-shrink-0">
              {{ clientVehicles.length }} {{ clientVehicles.length === 1 ? 'vehículo' : 'vehículos' }}
            </VChip>
          </div>

          <div class="d-flex flex-column gap-3">
            <div v-for="veh in clientVehicles" :key="veh.id"
              class="wo-vehicle-option-row d-flex align-center justify-space-between gap-3 pa-3 rounded-lg border bg-white cursor-pointer"
              @click="selectSuggestedVehicle(veh)">
              <div class="d-flex align-center gap-3 min-w-0 flex-grow-1">
                <VAvatar size="40" color="primary" variant="tonal" rounded="lg" class="flex-shrink-0">
                  <VIcon icon="ri-car-fill" size="20" />
                </VAvatar>
                <div class="d-flex flex-column min-w-0 flex-grow-1">
                  <div class="d-flex align-center gap-2 flex-wrap">
                    <span class="font-mono font-weight-bold text-high-emphasis text-body-2">
                      {{ veh.formatted_plate || veh.license_plate }}
                    </span>
                    <VChip size="x-small" color="primary" variant="tonal" class="font-weight-semibold">
                      {{ getBrandNameById(veh.brand?.name || veh.brand || veh.brand_id) }}
                    </VChip>
                  </div>
                  <div class="text-caption text-high-emphasis font-weight-medium text-truncate mt-0.5"
                    :title="veh.model || 'Sin modelo especificado'">
                    {{ veh.model || 'Sin modelo especificado' }}
                  </div>
                  <div v-if="veh.year || veh.color" class="d-flex align-center gap-1.5 mt-0.5 text-caption text-medium-emphasis"
                    style="font-size: 11px;">
                    <span v-if="veh.year">Año: {{ veh.year }}</span>
                    <span v-if="veh.year && veh.color">•</span>
                    <span v-if="veh.color">Color: {{ String(veh.color).toUpperCase() }}</span>
                  </div>
                </div>
              </div>

              <VBtn size="small" variant="tonal" color="primary" append-icon="ri-check-line"
                class="rounded-lg font-weight-semibold text-none px-3 flex-shrink-0"
                @click.stop="selectSuggestedVehicle(veh)">
                Elegir
              </VBtn>
            </div>
          </div>
        </VCardText>

        <VDivider />

        <VCardActions class="px-5 py-3 bg-white d-flex align-center justify-space-between flex-wrap gap-2">
          <VBtn variant="tonal" color="primary" size="small" prepend-icon="ri-add-line"
            class="rounded-lg font-weight-semibold text-none px-3"
            @click="showVehicleSuggestionDialog = false; isVehicleAddDialogVisible = true">
            Registrar Nuevo Vehículo
          </VBtn>
          <VBtn variant="outlined" color="secondary" size="small"
            class="rounded-lg font-weight-medium text-none px-4"
            @click="showVehicleSuggestionDialog = false">
            Continuar sin vehículo
          </VBtn>
        </VCardActions>
      </VCard>
    </VDialog>

    <!-- Diálogo de confirmación para Factura -->
    <SaleInvoiceConfirmDialog v-model:is-dialog-visible="isConfirmInvoiceDialogVisible" :client="selectedClient"
      :vehicle="selectedVehicle" :sale="sale" :payment-distributions="paymentDistributions" :accounts="accounts"
      :total="total" :advances="importedWorkOrderAdvances" :advance-amount="importedWorkOrderTotalAdvances"
      :sri-environment="sriAmbiente" :is-submitting="isSubmitting" @confirm="triggerInvoiceEmission" />

    <!-- Modal de Progreso y Autorización SRI Animado -->
    <SriInvoiceProgressDialog v-model:is-dialog-visible="isSriProgressDialogVisible" :sale-payload="sriSalePayload"
      :client-name="selectedClient ? (selectedClient.full_name || `${selectedClient.name || ''} ${selectedClient.surname || ''}`.trim() || selectedClient.n_document) : 'Consumidor Final'"
      :client-document="selectedClient?.n_document || ''" :total-amount="total" :sri-environment="sriAmbiente"
      @completed="handleSriCompleted" @error="handleSriError" />
  </div>
</template>

<style scoped>
.stock-insufficient-pill {
  background-color: transparent !important;
  color: #dc2626 !important;
  border: none !important;
  padding: 0 !important;
  border-radius: 0 !important;
  font-size: 0.68rem !important;
  line-height: 1.2 !important;
  font-weight: 600 !important;
  display: inline-flex !important;
  align-items: center !important;
  gap: 3px !important;
}

.stock-insufficient-pill:hover {
  color: #b91c1c !important;
  text-decoration: underline;
}

.wo-vehicle-option-row {
  border-color: #e2e8f0 !important;
  transition: border-color 0.15s ease, background-color 0.15s ease;
}

.wo-vehicle-option-row:hover {
  border-color: rgb(var(--v-theme-primary)) !important;
  background-color: rgba(var(--v-theme-primary), 0.03) !important;
}
</style>
