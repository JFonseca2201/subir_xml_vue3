<script setup>
import { ref, computed, watch, onMounted, nextTick } from 'vue'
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
import SaleInvoiceConfirmDialog from '@/components/inventory/sales/SaleInvoiceConfirmDialog.vue'
import VSearch from '@/components/common/VSearch.vue'
import { useTaxConfig } from '@/composables/useTaxConfig'

const router = useRouter()
const route = useRoute()
const { showNotification } = useGlobalToast()
const loader = useLoaderStore()
const { taxPercent, taxRate } = useTaxConfig()

const formRef = ref(null)
const isLoading = ref(false)
const isDocumentNumberLoading = ref(false)
const showValidationError = ref(false)
const validationErrorMessage = ref('')

const triggerValidationError = message => {
  showValidationError.value = true
  validationErrorMessage.value = message
  showNotification(message, 'warning')
}
const isClientFinalAddDialogVisible = ref(false)
const isClientCompanyAddDialogVisible = ref(false)
const isVehicleAddDialogVisible = ref(false)

const handleClientAdded = async clientData => {
  if (clientData) {
    const clientObj = clientData.client || clientData.data || clientData
    selectedClient.value = clientObj
  }
}

const handleVehicleAdded = async vehicleData => {
  if (vehicleData) {
    const vehicle = vehicleData.vehicle || vehicleData
    selectedVehicle.value = vehicle
  }
}

const isDispatching = ref(false)
const isConfirmInvoiceDialogVisible = ref(false)
const isSriProgressDialogVisible = ref(false)
const sriSalePayload = ref({})

const getStoredSriAmbiente = () => {
  try {
    const storedAmb = localStorage.getItem('sri_ambiente')
    if (storedAmb) return String(storedAmb)

    const sucursalData = localStorage.getItem('sucursal')
    if (sucursalData) {
      const parsed = JSON.parse(sucursalData)
      if (parsed?.ambiente) return String(parsed.ambiente)
    }

    const userData = localStorage.getItem('user')
    if (userData) {
      const parsedUser = JSON.parse(userData)
      if (parsedUser?.sucursal?.ambiente) return String(parsedUser.sucursal.ambiente)
    }
  } catch (_) { }

  return '1'
}

const sriAmbiente = ref(getStoredSriAmbiente())
const originalDocumentType = ref('')
const originalDocumentNumber = ref('')
const originalServiceDate = ref('')
const originalStatus = ref('')

const isOriginalInvoice = computed(() => {
  return originalDocumentType.value === 'invoice' && (originalStatus.value !== 'draft' || !!sale.value.sri_access_key || !!sale.value.sri_status)
})

const isAuthorizedInvoice = computed(() => {
  return originalDocumentType.value === 'invoice' && sale.value.sri_status === 'AUTORIZADA'
})

const isReadOnly = computed(() => {
  return sale.value.status === 'canceled' || isOriginalInvoice.value
})

const isSaving = ref(false)
// No incluir loader.loading global para no deshabilitar el VForm durante búsquedas VSearch
const isProcessing = computed(() => isSaving.value || isDispatching.value || isReadOnly.value)

// Opciones
const documentTypes = [
  { title: 'Cotización', value: 'quote' },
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
const sale = ref({
  document_type: '',
  document_number: '',
  client_id: null,
  vehicle_id: null,
  work_order_id: null,
  work_order_number: null,
  work_order_date: null,
  mileage: null,
  service_date: '',
  payment_status: '',
  is_credited: false,
  payment_method: null,
  observations: '',
  technicians: [],
  subtotal: 0,
  tax_amount: 0,
  total: 0,
  status: '',
  sri_status: '',
  sri_access_key: '',
  client: null,
  vehicle: null,
  items: [],
})

// Pagos distribuidos
const paymentDistributions = ref([])

// Buscador de productos
const searchProduct = ref(null)
const isAddServiceDialogVisible = ref(false)
const isQuickStockDialogVisible = ref(false)
const selectedStockProduct = ref(null)
const pendingProductAfterStock = ref(null)
const stockErrorProductId = ref(null)
const stockDialogRequiredQty = ref(0)

// Reglas de validación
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

// Helpers
const getClientName = client => {
  if (!client) return 'Consumidor Final'

  return client.full_name || client.name || `${client.first_name || ''} ${client.last_name || ''}`.trim() || 'Cliente Desconocido'
}

const formatCurrency = value => {
  return new Intl.NumberFormat('es-EC', {
    style: 'currency',
    currency: 'USD',
  }).format(value || 0)
}

const formatDate = dateString => {
  if (!dateString) return '-'
  const [year, month, day] = dateString.split('T')[0].split('-')

  return `${day}/${month}/${year}`
}

// Inicializar con un pago distribuido cuando sea al contado o cuando hay items (sin método seleccionado por defecto)
const initializePaymentDistribution = () => {
  if (!paymentDistributions.value || paymentDistributions.value.length === 0) {
    paymentDistributions.value = [{
      account_id: null,
      amount: typeof total.value !== 'undefined' && total.value ? Number(total.value) : 0,
      payment_method: null,
    }]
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

// Watch para cambiar estado de pago cuando es crédito
// Manejadores claros para Contado / Crédito
const setContado = () => {
  if (sale.value.status === 'canceled') return
  sale.value.is_credited = false
  sale.value.payment_status = 'paid'
  sale.value.payment_method = null
  initializePaymentDistribution()
}

const setCredito = () => {
  if (sale.value.status === 'canceled') return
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

// Obtener vista previa del siguiente secuencial real (sin consumirlo) para borradores
const fetchNextPreviewNumber = async docType => {
  if (!docType) return
  isDocumentNumberLoading.value = true
  try {
    const response = await $api(`sales/next-number?document_type=${docType}`)
    if (response && response.data) {
      sale.value.document_number = response.data
    }
  } catch (error) {
    console.error('Error al obtener vista previa de secuencial:', error)
  } finally {
    isDocumentNumberLoading.value = false
  }
}

// Watch para regenerar número cuando cambia el tipo de documento
const onDocumentTypeChange = async () => {
  // 0. Si es un borrador (Factura o Nota de Venta), actualizar el número al siguiente secuencial real del tipo elegido (sin consumirlo todavía)
  if (originalStatus.value === 'draft' && sale.value.document_type !== 'quote') {
    await fetchNextPreviewNumber(sale.value.document_type)

    return
  }

  // 1. Si era Factura emitida (no borrador), no se puede cambiar a ningún otro tipo
  if (originalDocumentType.value === 'invoice' && originalStatus.value !== 'draft' && sale.value.document_type !== 'invoice') {
    showNotification('Una factura no puede convertirse en nota de venta ni en cotización', 'warning')
    sale.value.document_type = 'invoice'

    return
  }

  // 2. Si era Nota de Venta, solo se puede convertir a Factura (no a cotización)
  if (originalDocumentType.value === 'sale_note' && sale.value.document_type === 'quote') {
    showNotification('Una nota de venta no puede convertirse en cotización', 'warning')
    sale.value.document_type = 'sale_note'

    return
  }

  // 3. Conversión de Nota de Venta -> Factura
  if (originalDocumentType.value === 'sale_note' && sale.value.document_type === 'invoice') {
    isDocumentNumberLoading.value = true
    try {
      const response = await $api('sales/next-number?document_type=invoice')
      if (response && response.data) {
        sale.value.document_number = response.data
      }
      showNotification('Convertir a Factura: al guardar se emitirá comprobante electrónico con IVA al SRI', 'info')
    } catch (error) {
      console.error('Error al obtener secuencial de factura:', error)
    } finally {
      isDocumentNumberLoading.value = false
    }

    return
  } else if (originalDocumentType.value === 'sale_note' && sale.value.document_type === 'sale_note') {
    sale.value.document_number = originalDocumentNumber.value

    return
  }

  // 4. Conversión desde Cotización
  if (originalDocumentType.value === 'quote' && sale.value.document_type !== 'quote') {
    isDocumentNumberLoading.value = true
    try {
      const response = await $api(`sales/next-number?document_type=${sale.value.document_type}`)
      if (response && response.data) {
        sale.value.document_number = response.data
      }
    } catch (error) {
      console.error('Error al obtener secuencial:', error)
    } finally {
      isDocumentNumberLoading.value = false
    }

    // Establecer la fecha actual por defecto al cambiar a venta
    const tzOffset = (new Date()).getTimezoneOffset() * 60000

    sale.value.service_date = new Date(Date.now() - tzOffset).toISOString().split('T')[0]
  } else if (originalDocumentType.value === 'quote' && sale.value.document_type === 'quote') {
    sale.value.document_number = originalDocumentNumber.value
    sale.value.service_date = originalServiceDate.value
  }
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

// Gestión del detalle (items)
const removeItem = async index => {
  const item = sale.value.items[index]
  if (item.id) {
    loader.start()
    try {
      const response = await $api(`sales/details/${item.id}`, {
        method: 'DELETE',
      })

      if (response && response.success) {
        sale.value.items.splice(index, 1)
        if (response.sale) {
          sale.value.subtotal = response.sale.subtotal
          sale.value.tax_amount = response.sale.tax_amount
          sale.value.total = response.sale.total
        }
        showNotification('Ítem eliminado correctamente', 'success')
      } else {
        showNotification(response.message || 'Error al eliminar el ítem', 'error')
      }
    } catch (error) {
      console.error('Error al eliminar el ítem:', error)
      showNotification(error.response?._data?.message || 'Error al eliminar el ítem', 'error')
    } finally {
      loader.stop()
    }
  } else {
    sale.value.items.splice(index, 1)
  }
}

const isServiceItem = item => {
  if (!item) return false
  if (item.type === 'service') return true
  if (item.type === 'product') return false
  if (item.item_type === 2) return true
  if (item.item_type === 1) return false
  if (item.product?.item_type === 2) return true
  if (item.product?.item_type === 1) return false
  const product = products.value.find(p => p.id === item.product_id)
  if (product && (product.item_type === 2 || product.type === 'service')) return true
  if (product && product.item_type === 1) return false
  const sku = item.sku || item.product?.sku || product?.sku || ''
  if (sku && String(sku).toUpperCase().startsWith('SRV-')) return true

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
  if (item && item.stock !== undefined && item.stock !== null) {
    return Number(item.stock)
  }
  if (item && item.product && item.product.stock !== undefined && item.product.stock !== null) {
    return Number(item.product.stock)
  }
  const product = products.value.find(p => p.id === productId)

  return product && product.stock !== undefined && product.stock !== null ? Number(product.stock) : 0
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
  if (paymentDistributions.value.length > 1) {
    paymentDistributions.value.splice(index, 1)
  }
}

// Asignar cuenta automáticamente según método de pago
const onPaymentMethodChange = (dist, newMethod) => {
  dist.payment_method = newMethod
  if (newMethod === 'Efectivo') {
    const cajaChica = accounts.value.find(acc => acc.id === 1 || acc.name?.toLowerCase().includes('caja')) || accounts.value.find(acc => acc.type === 'cash')

    dist.account_id = cajaChica ? cajaChica.id : (accounts.value[0]?.id || null)
  } else if (newMethod === 'Transferencia') {
    dist.account_id = null
  } else {
    dist.account_id = null
  }
}

const initializePaymentAccount = dist => {
  if (dist.payment_method === 'Efectivo' && !dist.account_id) {
    const cajaChica = accounts.value.find(acc => acc.id === 1 || acc.name?.toLowerCase().includes('caja')) || accounts.value.find(acc => acc.type === 'cash')

    dist.account_id = cajaChica ? cajaChica.id : (accounts.value[0]?.id || null)
  }
}

const totalDistributed = computed(() => {
  return paymentDistributions.value.reduce((sum, dist) => sum + (Number(dist.amount) || 0), 0)
})



const remainingAmount = computed(() => {
  return total.value - totalDistributed.value
})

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

    let calculatedPrice = getProductPriceWithTax(product)

    // Si el producto tiene unidad y factor, calcular el precio dinámico
    if (product.unit && product.unit.factor && !product.unit.is_base) {
      calculatedPrice = parseFloat((calculatedPrice * product.unit.factor).toFixed(2))
    }

    const availableStock = Number(product.stock ?? 0)
    const existingItem = sale.value.items.find(i => i.product_id === product.id)
    if (existingItem) {
      existingItem.stock = Number(product.stock !== undefined ? product.stock : existingItem.stock)
      const deducted = (originalDocumentType.value !== 'quote' && originalStatus.value !== 'draft' && existingItem.id && Number(existingItem.original_product_id) === Number(existingItem.product_id))
        ? (Number(existingItem.original_quantity) || 0)
        : 0
      const maxAllowed = Math.max(0, Math.floor(availableStock + deducted))
      const maxInputQty = (sale.value.document_type !== 'quote' && !isService) ? (maxAllowed + 1) : 99
      if (Number(existingItem.quantity) >= maxInputQty) {
        showNotification(`No hay más stock disponible para "${product.description || product.name}" (disp: ${maxAllowed}). Actualiza el stock con el lápiz para subir más.`, 'warning')
      } else {
        existingItem.quantity++
        if (sale.value.document_type !== 'quote' && !isService && Number(existingItem.quantity) > maxAllowed) {
          showNotification(`Sin stock suficiente para "${product.description || product.name}" (disp: ${maxAllowed}). Reduce la cantidad o edita el stock con el lápiz.`, 'warning')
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
    initializePaymentDistribution()
    nextTick(() => {
      searchProduct.value = null
    })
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

// Cálculos (Los precios de productos y servicios ya incluyen IVA dinámico)
const grossSubtotal = computed(() => {
  return sale.value.items.reduce((sum, item) => sum + (item.quantity * item.price), 0)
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
    return Number((netItemsTotal.value - subtotal.value).toFixed(2))
  }

  return 0
})

const total = computed(() => {
  return Number(netItemsTotal.value.toFixed(2))
})

watch(total, (newTotal, oldTotal) => {
  // Solo actualizar automáticamente si hay un único método de pago y si coincide con el total anterior
  if (paymentDistributions.value.length === 1) {
    if (isLoading.value) return
    const currentAmount = Number(paymentDistributions.value[0].amount) || 0
    const prevTotal = Number(oldTotal) || 0
    if (Math.abs(currentAmount - prevTotal) <= 0.01) {
      paymentDistributions.value[0].amount = newTotal
    }
  }
})

// Computed para verificar si es cotización
const isQuote = computed(() => {
  return sale.value.document_type === 'quote'
})

// Computed para verificar si se puede convertir a venta
const canConvertToSale = computed(() => {
  return isQuote.value && sale.value.status !== 'canceled' && sale.value.items.length > 0
})

const isLinkedToWorkOrder = computed(() => !!sale.value.work_order_id)

// Refs para almacenar el objeto completo seleccionado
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
    if (clientVehicles.value.length > 1 && !selectedVehicle.value && !isLoading.value) {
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

    // Si aún no hay un cliente seleccionado en la venta/factura, auto-asignar el dueño del vehículo
    const targetClientId = newVal.client_id || newVal.client?.id
    if (targetClientId && !selectedClient.value) {
      if (newVal.client && (newVal.client.name || newVal.client.full_name)) {
        selectedClient.value = newVal.client
      } else {
        try {
          const res = await $api(`clients/${targetClientId}`)

          selectedClient.value = res.client || res.data || res || newVal.client || newVal.client_details
        } catch (e) {
          selectedClient.value = newVal.client || newVal.client_details || null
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

const hasServices = computed(() => {
  return (sale.value.items || []).some(item => isServiceItem(item))
})

const isVehicleRequired = computed(() => hasServices.value)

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

const getVehicleBrandModel = vehicle => {
  if (!vehicle) return ''
  const brand = getBrandNameById(vehicle.brand?.name || vehicle.brand || vehicle.brand_id)
  const model = vehicle.model || ''
  if (brand && model) return `${brand} - ${model}`

  return brand || model || 'Sin marca/modelo'
}

// Cargar datos iniciales
const loadSaleData = async () => {
  isLoading.value = true
  try {
    const sucursalId = JSON.parse(localStorage.getItem('user') || '{}')?.sucursale_id || localStorage.getItem('sucursal_id') || 1

    const [saleRes, clientsRes, vehiclesRes, productsRes, accountsRes, employeesRes, sucursalRes] = await Promise.all([
      $api(`sales/${route.params.id}`),
      Promise.resolve([]),
      Promise.resolve([]),
      $api('products', { params: { per_page: 1000 } }),
      $api('accounts', { params: { per_page: 1000 } }),
      $api('employees', { params: { per_page: 1000 } }),
      $api(`sucursales/${sucursalId}`).catch(() => $api('configuracion-facturacion').catch(() => null)),
    ])

    // Obtener el ambiente SRI configurado directamente en la base de datos (sucursales)
    if (saleRes?.sri_ambiente) {
      sriAmbiente.value = String(saleRes.sri_ambiente)
    } else if (saleRes?.sucursal?.ambiente) {
      sriAmbiente.value = String(saleRes.sucursal.ambiente)
    } else if (sucursalRes?.sucursal?.ambiente) {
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

    const saleData = saleRes.data || saleRes

    originalDocumentType.value = saleData.document_type
    originalDocumentNumber.value = saleData.document_number
    originalStatus.value = saleData.status || ''

    const formatDateForInput = dateVal => {
      if (!dateVal) return ''
      const str = String(dateVal).trim()
      if (str.includes('T')) return str.split('T')[0]
      if (str.includes(' ')) return str.split(' ')[0]
      if (str.length >= 10) return str.substring(0, 10)

      return str
    }

    const initialDate = formatDateForInput(saleData.service_date) ||
      formatDateForInput(saleData.created_at) ||
      new Date(Date.now() - (new Date()).getTimezoneOffset() * 60000).toISOString().split('T')[0]

    originalServiceDate.value = initialDate

    sale.value = {
      document_type: saleData.document_type,
      document_number: saleData.document_number,
      client_id: saleData.client_id,
      vehicle_id: saleData.vehicle_id,
      work_order_id: saleData.work_order_id || null,
      work_order_number: saleData.work_order_number || (saleData.work_order?.number || saleData.workOrder?.number || null),
      work_order_date: (saleData.work_order?.date || saleData.workOrder?.date) ? formatDateForInput(saleData.work_order?.date || saleData.workOrder?.date) : null,
      mileage: saleData.mileage,
      service_date: initialDate,
      payment_status: saleData.payment_status,
      is_credited: saleData.is_credited,
      payment_method: saleData.payment_method,
      observations: saleData.observations || '',
      technicians: (saleData.technicians || []).map(t => t.id),
      subtotal: saleData.subtotal,
      tax_amount: saleData.tax_amount,
      total: saleData.total,
      status: saleData.status,
      sri_status: saleData.sri_status || '',
      sri_access_key: saleData.sri_access_key || '',
      client: saleData.client,
      vehicle: saleData.vehicle,
      items: (saleData.details || []).map(d => {
        const prod = products.value.find(p => p.id === d.product_id)
        const productObj = d.product || prod
        const isService = productObj ? (productObj.item_type === 2 || (productObj.categorie && productObj.categorie.title && productObj.categorie.title.includes('SERVICIO'))) : false

        // Caché del producto inicial
        if (productObj && !products.value.find(p => p.id === productObj.id)) {
          products.value.push(productObj)
        }

        return {
          id: d.id,
          product_id: d.product_id,
          description: d.description,
          quantity: parseInt(d.quantity) || 1,
          price: parseFloat(d.price) || 0,
          discount: parseFloat(d.discount) || 0,
          type: isService ? 'service' : 'product',
          sku: productObj ? (productObj.sku || productObj.code || '') : '',
          original_quantity: parseInt(d.quantity) || 1,
          original_product_id: d.product_id,
        }
      }),
    }

    if (saleData.client) selectedClient.value = saleData.client
    if (saleData.vehicle) selectedVehicle.value = saleData.vehicle

    // Si es un borrador con código temporal BORR-, mostrar el siguiente secuencial real listo para emitir/finalizar
    if (saleData.status === 'draft' || String(saleData.document_number || '').toUpperCase().startsWith('BORR-')) {
      await fetchNextPreviewNumber(saleData.document_type || 'invoice')
    }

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

    // Si no es cotización, cargar los pagos distribuidos existentes
    if (sale.value.document_type !== 'quote' && saleData.finance_record) {
      const financeRecord = saleData.finance_record

      if (financeRecord && financeRecord.payment_distributions && financeRecord.payment_distributions.length > 0) {
        paymentDistributions.value = financeRecord.payment_distributions.map(pd => ({
          account_id: pd.account_id,
          amount: parseFloat(pd.amount) || 0,
          payment_method: pd.payment_method,
        }))
      } else {
        // Si no hay pagos distribuidos, inicializar con uno vacío
        initializePaymentDistribution()
      }

      if (saleData.payment_status === 'paid' && paymentDistributions.value.length === 1) {
        paymentDistributions.value[0].amount = total.value
      }
    } else if (sale.value.document_type !== 'quote' && sale.value.items.length > 0) {
      // Inicializar pagos distribuidos si no es cotización
      initializePaymentDistribution()
    }

    // Verificar si el cliente de la venta pertenece a otra sucursal con configuración específica
    if (saleData?.client?.sucursale_id && Number(saleData.client.sucursale_id) !== Number(sucursalId)) {
      try {
        const clientSucursalRes = await $api(`sucursales/${saleData.client.sucursale_id}`).catch(() => null)
        if (clientSucursalRes?.sucursal?.ambiente) {
          sriAmbiente.value = String(clientSucursalRes.sucursal.ambiente)
        }
      } catch (e) {
        console.warn('No se pudo cargar ambiente SRI de la sucursal del cliente:', e)
      }
    }

  } catch (error) {
    console.error('Error al cargar datos:', error)
    showNotification('Error al cargar los datos de la venta', 'error')
    router.push(sale.value.document_type === 'quote' ? '/quotes/list' : '/sales/list')
  } finally {
    isLoading.value = false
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

  const alreadyDeductedByProduct = new Map()
  if (originalDocumentType.value !== 'quote' && originalStatus.value !== 'draft') {
    for (const item of sale.value.items) {
      if (item.id && item.original_product_id) {
        const pid = Number(item.original_product_id)
        alreadyDeductedByProduct.set(pid, (alreadyDeductedByProduct.get(pid) || 0) + (Number(item.original_quantity) || 0))
      }
    }
  }

  const grouped = new Map()
  for (const item of sale.value.items) {
    if (!item.product_id || isServiceItem(item)) continue
    const product = products.value.find(p => Number(p.id) === Number(item.product_id)) || item.product
    if (Number(product?.item_type ?? item.item_type ?? 1) === 2) continue

    const pid = Number(item.product_id)
    const available = getProductStock(item.product_id, item)
    const deducted = alreadyDeductedByProduct.get(pid) || 0
    const maxAllowed = available + deducted
    const entry = grouped.get(pid) || {
      product_id: pid,
      name: product?.description || product?.name || item.description || 'Producto',
      requested: 0,
      available,
      maxAllowed,
      deducted,
    }
    entry.requested += Number(item.quantity) || 0
    grouped.set(pid, entry)
  }

  return Array.from(grouped.values())
    .filter(e => (e.deducted <= 0 && e.available <= 0) || e.requested > e.maxAllowed)
    .map(e => ({
      ...e,
      missing: Math.max(0, Math.round((e.requested - Math.max(0, e.maxAllowed)) * 100) / 100),
    }))
})

const reduceQuantityToAvailable = entry => {
  if (!entry || entry.maxAllowed <= 0) return
  const matching = sale.value.items.filter(i => Number(i.product_id) === Number(entry.product_id))
  let remaining = Math.floor(entry.maxAllowed)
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

const getItemEffectiveStock = item => {
  const available = getProductStock(item.product_id, item)
  const deducted = (originalDocumentType.value !== 'quote' && originalStatus.value !== 'draft' && item.id && Number(item.original_product_id) === Number(item.product_id))
    ? (Number(item.original_quantity) || 0)
    : 0
  return Math.max(0, Math.floor(available + deducted))
}

const isItemQtyAtStockLimit = item => {
  if (!item || sale.value.document_type === 'quote' || isServiceItem(item) || !item.product_id) return false
  return (Number(item.quantity) || 0) >= getItemEffectiveStock(item) + 1
}

const incrementItemQuantity = item => {
  const currentQty = Number(item.quantity) || 0
  if (currentQty >= 99) return

  if (sale.value.document_type !== 'quote' && !isServiceItem(item) && item.product_id) {
    const maxAllowed = getItemEffectiveStock(item)
    if (currentQty >= maxAllowed + 1) {
      showNotification(`No hay más stock disponible para "${item.description}" (disp: ${maxAllowed}). Ajusta el stock con el lápiz para subir más.`, 'warning')
      return
    }
  }

  const nextQty = currentQty + 1
  item.quantity = nextQty

  if (sale.value.document_type !== 'quote' && !isServiceItem(item) && item.product_id) {
    const maxAllowed = getItemEffectiveStock(item)
    if (nextQty > maxAllowed) {
      showNotification(`Sin stock suficiente para "${item.description}" (disp: ${maxAllowed}). Reduce la cantidad o edita el stock con el lápiz.`, 'warning')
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

  const pending = pendingProductAfterStock.value
  pendingProductAfterStock.value = null
  if (pending && Number(pending.product?.id) === Number(updatedProduct.id) && newStock > 0) {
    const mergedProd = { ...pending.product, ...updatedProduct, stock: newStock }
    const existingItem = sale.value.items.find(i => Number(i.product_id) === Number(updatedProduct.id))
    if (pending.mode === 'set_qty' && existingItem) {
      const targetQty = Number(pending.targetQty) || (Number(existingItem.quantity) + 1)
      const deducted = Number(pending.deducted) || 0
      if (targetQty <= newStock + deducted) {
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

const validateItemsStock = () => {
  stockErrorProductId.value = null
  if (sale.value.document_type === 'quote') return true

  const alreadyDeductedByProduct = new Map()
  if (originalDocumentType.value !== 'quote' && originalStatus.value !== 'draft') {
    for (const item of sale.value.items) {
      if (item.id && item.original_product_id) {
        const pid = Number(item.original_product_id)
        alreadyDeductedByProduct.set(pid, (alreadyDeductedByProduct.get(pid) || 0) + (Number(item.original_quantity) || 0))
      }
    }
  }

  const requestedByProduct = new Map()
  for (const item of sale.value.items) {
    if (!item.product_id) continue
    const product = products.value.find(p => p.id === item.product_id) || item.product
    const isService = item.type === 'service' || Number(product?.item_type ?? item.item_type ?? 1) === 2
    if (isService) continue

    const pid = Number(item.product_id)
    const availableStock = Number(product?.stock !== undefined && product?.stock !== null ? product.stock : (item.stock ?? 0))
    const prev = requestedByProduct.get(pid) || {
      qty: 0,
      stock: availableStock,
      name: product?.description || product?.name || item.description || 'Producto',
    }
    prev.qty += Number(item.quantity) || 0
    requestedByProduct.set(pid, prev)
  }

  for (const [pid, info] of requestedByProduct) {
    const deducted = alreadyDeductedByProduct.get(pid) || 0
    const needed = info.qty - deducted
    if (deducted <= 0 && info.stock <= 0) {
      stockErrorProductId.value = pid
      stockDialogRequiredQty.value = info.qty
      triggerValidationError(`No se puede continuar: "${info.name}" tiene stock 0 (agotado). Modifica el stock con el ícono de lápiz o quita el producto.`)
      return false
    }
    if (needed > 0 && info.stock < needed) {
      const missing = Math.round((needed - info.stock) * 100) / 100
      stockErrorProductId.value = pid
      stockDialogRequiredQty.value = needed
      triggerValidationError(`No se puede continuar: stock insuficiente para "${info.name}" (disponibles: ${info.stock}, requerido: ${needed}, faltan ${missing}). Reduce la cantidad o actualiza el stock con el lápiz.`)
      return false
    }
  }

  return true
}

// Guardar como Borrador
const saveDraft = async () => {
  if (isOriginalInvoice.value) {
    showNotification('Las facturas electrónicas ya creadas no pueden ser modificadas', 'warning')

    return
  }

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

  if (!validateItemsStock()) {
    return
  }

  isSaving.value = true
  loader.start()

  try {
    const payload = {
      ...sale.value,
      // Al guardar nuevamente como borrador, conservar el código BORR- original para no consumir secuencial oficial
      document_number: originalDocumentNumber.value || sale.value.document_number,
      subtotal: subtotal.value,
      tax_amount: taxAmount.value,
      total: total.value,
      items: sale.value.items,
      is_draft: true,
    }

    const validDraftPayments = (paymentDistributions.value || []).filter(d => d.account_id && d.payment_method)
    if (sale.value.document_type !== 'quote' && validDraftPayments.length > 0) {
      payload.payment_distributions = validDraftPayments
    }

    const response = await $api(`sales/${route.params.id}`, {
      method: 'PUT',
      body: payload,
    })

    if (response?.success || response?.status === 200) {
      try {
        localStorage.removeItem('ot_draft_sale_add')
      } catch (e) { }
      showNotification('Borrador actualizado correctamente', 'success')
      router.push(sale.value.document_type === 'quote' ? '/quotes/list' : '/sales/list')
    } else {
      showNotification(response.message || 'Error al actualizar borrador', 'error')
    }
  } catch (error) {
    console.error('Error guardando borrador', error)

    const errMsg = error.response?._data?.message || 'Error al procesar la solicitud'

    showNotification(errMsg, 'error')
  } finally {
    isSaving.value = false
    loader.stop()
  }
}

// Envío del formulario
const submitForm = async () => {
  if (isOriginalInvoice.value) {
    showNotification('Las facturas electrónicas ya creadas no pueden ser modificadas', 'warning')

    return
  }

  showValidationError.value = false
  validationErrorMessage.value = ''

  if (formRef.value) {
    const { valid, errors } = await formRef.value.validate()
    if (!valid) {
      const firstError = errors?.[0]?.errorMessages?.[0] || 'Por favor, complete todos los campos obligatorios marcados con *'
      triggerValidationError(firstError)

      return
    }
  }

  if (!sale.value.client_id) {
    triggerValidationError('Debe seleccionar un cliente para continuar')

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
    triggerValidationError('Debe agregar al menos un producto o servicio')

    return
  }

  // Validar stock acumulado (incluye finalización de borradores)
  if (!validateItemsStock()) {
    return
  }

  // Validar descuentos máximos
  for (const item of sale.value.items) {
    if (item.product_id) {
      const product = products.value.find(p => p.id === item.product_id)
      if (product && product.item_type === 1 && product.max_discount !== null && product.max_discount !== undefined) {
        const maxDiscountAmount = item.quantity * parseFloat(product.max_discount)
        const itemDiscount = parseFloat(item.discount) || 0
        if (itemDiscount > maxDiscountAmount) {
          triggerValidationError(`Descuento total excede el máximo permitido para ${product.description}. Máximo total: ${maxDiscountAmount.toFixed(2)}, Ingresado total: ${itemDiscount.toFixed(2)}`)

          return
        }
      }
    }
  }

  // Validar pagos distribuidos solo si no es cotización
  if (sale.value.document_type !== 'quote') {
    if (sale.value.payment_status === 'pending') {
      sale.value.is_credited = true
      paymentDistributions.value = []
      sale.value.payment_method = ''
    } else {
      const totalDist = Math.round(paymentDistributions.value.reduce((sum, dist) => sum + (Number(dist.amount) || 0), 0) * 100) / 100
      const currentTotal = Math.round(total.value * 100) / 100

      if (paymentDistributions.value.length === 0 || totalDist <= 0) {
        if (sale.value.document_type === 'invoice') {
          showNotification('Revise los datos de la factura y seleccione el tipo de pago', 'info')
          isConfirmInvoiceDialogVisible.value = true

          return
        }

        triggerValidationError('Debe agregar al menos un pago para la venta')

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

          triggerValidationError(`⚠️ Debe seleccionar el Tipo de Pago (Efectivo o Transferencia) para el Pago #${i + 1}`)

          return
        }
        if (dist.payment_method === 'Transferencia' && !dist.account_id) {
          if (sale.value.document_type === 'invoice') {
            showNotification('Revise los datos de la factura y seleccione el tipo de pago', 'info')
            isConfirmInvoiceDialogVisible.value = true

            return
          }

          triggerValidationError(`⚠️ Debe seleccionar la Cuenta Bancaria de destino para la Transferencia (Pago #${i + 1})`)

          return
        }

        // Asegurar cuenta para efectivo si no estaba asignada
        if (dist.payment_method === 'Efectivo' && !dist.account_id) {
          const cajaChica = accounts.value.find(acc => acc.id === 1 || acc.name?.toLowerCase().includes('caja')) || accounts.value.find(acc => acc.type === 'cash')

          dist.account_id = cajaChica ? cajaChica.id : (accounts.value[0]?.id || null)
        }
      }

      if (totalDist > currentTotal + 0.01) {
        triggerValidationError(`La suma de los pagos ($${totalDist.toFixed(2)}) no puede ser mayor al total ($${currentTotal.toFixed(2)})`)

        return
      }

      // Si el pago no está completado, el estado debe quedar en pendiente o partial.
      if (Math.abs(totalDist - currentTotal) <= 0.01) {
        sale.value.payment_status = 'paid'
      } else if (totalDist > 0) {
        sale.value.payment_status = 'partial'
      }
    }
  }

  // Si es cotización y se va a convertir a venta, confirmar
  if (isQuote.value && sale.value.document_type !== 'quote') {
    if (!window.confirm('¿Está seguro de convertir esta cotización en una venta? Esta acción restará el stock y procesará los pagos.')) {
      return
    }
  }

  if (sale.value.document_type !== 'quote' && paymentDistributions.value.length > 0) {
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
    items: sale.value.items,
  }

  // Enviar pagos distribuidos solo si no es cotización
  if (sale.value.document_type !== 'quote' && paymentDistributions.value.length > 0) {
    payload.payment_distributions = paymentDistributions.value
  }

  // Si el comprobante es o se convierte a Factura Electrónica, abrir confirmación
  if (sale.value.document_type === 'invoice') {
    sriSalePayload.value = payload
    isConfirmInvoiceDialogVisible.value = true

    return
  }

  isSaving.value = true
  loader.start()

  try {
    const response = await $api(`sales/${route.params.id}`, {
      method: 'PUT',
      body: payload,
    })

    if (response?.success || response?.status === 200) {
      try {
        localStorage.removeItem('ot_draft_sale_add')
      } catch (e) { }
      showNotification('Venta actualizada correctamente', 'success')
      router.push(sale.value.document_type === 'quote' ? '/quotes/list' : '/sales/list')
    } else {
      showNotification(response.message || 'Error al actualizar', 'error')
    }
  } catch (error) {
    console.error('Error enviando formulario', error)

    const errMsg = error.response?._data?.message || 'Error al procesar la solicitud'

    showNotification(errMsg, 'error')
  } finally {
    isSaving.value = false
    loader.stop()
  }
}

const handleSriCompleted = saleData => {
  showNotification('Factura electrónica emitida y autorizada exitosamente por el SRI', 'success')
  router.push('/sales/list')
}

const handleSriError = errorMsg => {
  console.error('Error en emisión SRI:', errorMsg)
}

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

    const payload = {
      ...sale.value,
      subtotal: subtotal.value,
      tax_amount: taxAmount.value,
      total: total.value,
      items: sale.value.items,
      'payment_distributions': paymentDistributions.value,
    }

    sriSalePayload.value = payload
  }
  isConfirmInvoiceDialogVisible.value = false
  isSriProgressDialogVisible.value = true
}

const dispatchSale = async () => {
  isDispatching.value = true
  sale.value.payment_status = 'pending'
  sale.value.is_credited = true
  paymentDistributions.value = []
  try {
    await submitForm()
  } finally {
    isDispatching.value = false
  }
}

onMounted(() => {
  loadSaleData()
})
</script>

<template>
  <div class="pa-4 pa-sm-6 work-orders-create-page position-relative">
    <VProgressLinear v-if="isLoading" indeterminate color="primary" height="3" class="position-absolute"
      style="top: 0; left: 0; right: 0; z-index: 10;" />

    <!-- Header Principal Sticky -->
    <VCard class="mb-6 rounded-xl border-light pa-3 pa-sm-4 elevation-1 sticky-header">
      <div class="d-flex align-center justify-space-between flex-wrap gap-4">
        <div class="d-flex align-center gap-3">
          <VAvatar
            :color="sale.document_type === 'quote' ? 'info' : (sale.document_type === 'invoice' ? 'primary' : 'success')"
            variant="tonal" rounded="lg" size="44" class="elevation-1">
            <VIcon
              :icon="sale.document_type === 'quote' ? 'ri-file-list-3-line' : (sale.document_type === 'invoice' ? 'ri-bill-line' : 'ri-file-text-line')"
              size="24" />
          </VAvatar>
          <div>
            <div class="d-flex align-center gap-2 flex-wrap">
              <h1 class="text-h6 font-weight-bold text-high-emphasis mb-0 operations-page-title">
                {{ sale.document_type === 'quote' ? 'Editar Cotización' : 'Editar Documento' }}
              </h1>
              <VChip v-if="sale.document_number" color="secondary" size="small" variant="tonal"
                class="font-weight-bold font-mono">
                #{{ sale.document_number }}
              </VChip>
              <VChip v-if="sale.status === 'draft'" color="warning" size="small" variant="tonal"
                class="font-weight-bold" prepend-icon="ri-draft-line">
                Borrador
              </VChip>
              <VChip v-else-if="sale.status === 'canceled'" color="error" size="small" variant="flat"
                class="font-weight-bold">
                ANULADA
              </VChip>
              <VChip v-else-if="isAuthorizedInvoice" color="primary" size="small" variant="tonal"
                class="font-weight-bold" prepend-icon="ri-shield-check-line">
                SRI Autorizada
              </VChip>
            </div>
            <p class="text-body-2 text-medium-emphasis mb-0 mt-0 operations-page-subtitle">
              Actualiza los datos del documento comercial, ítems o condiciones de pago
            </p>
          </div>
        </div>

        <div class="d-flex align-center justify-end gap-2 flex-wrap ms-auto">

          <VBtn variant="text" color="info" class="text-capitalize font-weight-medium px-2" :disabled="isProcessing"
            :to="sale.document_type === 'quote' ? '/quotes/list' : '/sales/list'">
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

    <!-- Contenido cuando ya cargó -->
    <template v-else>
      <!-- Alerta de Factura No Modificable (solo facturas originalmente creadas) -->
      <VAlert v-if="isOriginalInvoice" type="warning" variant="tonal" class="mb-6 rounded-xl border-warning border-2"
        icon="ri-shield-keyhole-line">
        <div class="text-subtitle-1 font-weight-bold text-warning">
          Factura Electrónica No Modificable
        </div>
        <div class="text-body-2">
          Las facturas electrónicas ya creadas no pueden ser modificadas por normativa tributaria del SRI (secuencial
          asignado y clave de acceso generada).
          Si el comprobante fue rechazado o devuelto, debe reintentar su envío desde el listado de ventas. Si requiere
          corregir valores o anular, gestione una Nota de Crédito o anulación según corresponda.
        </div>
        <div class="mt-3">
          <VBtn color="warning" variant="outlined" size="small" prepend-icon="ri-arrow-left-line" to="/sales/list">
            Volver al Listado de Ventas
          </VBtn>
        </div>
      </VAlert>

      <!-- Formulario Principal -->
      <VForm v-else ref="formRef" :disabled="isProcessing" @submit.prevent="submitForm">
        <VRow>
          <!-- Columna Izquierda (8 cols): Comprobante, Cliente y Productos/Servicios -->
          <VCol cols="12" lg="8">
            <!-- Tarjeta 1: Comprobante y Cliente -->
            <VCard class="rounded-xl border-light elevation-1 mb-6 overflow-hidden">
              <VCardItem class="bg-white py-3 px-4 border-b">
                <template #title>
                  <div class="d-flex align-center gap-3">
                    <VAvatar size="36" color="primary" variant="tonal" class="rounded-lg">
                      <VIcon icon="ri-file-list-3-line" size="20" />
                    </VAvatar>
                    <div>
                      <h3 class="text-subtitle-1 font-weight-bold text-slate-900 mb-0">
                        {{ sale.document_type === 'quote' ? 'Información de Cotización' : 'Comprobante & Cliente' }}
                      </h3>
                      <p class="text-caption text-medium-emphasis mb-0">
                        Datos del documento comercial y beneficiario
                      </p>
                    </div>
                  </div>
                </template>
              </VCardItem>

              <VCardText class="pa-4 pa-sm-5 bg-white">
                <!-- Selector cuando el original es Nota de Venta o un Borrador editable -->
                <div v-if="originalDocumentType === 'sale_note' || (originalDocumentType === 'invoice' && originalStatus === 'draft')" class="mb-5">
                  <div class="doc-type-cards-grid">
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
                            {{ originalStatus === 'draft' ? 'Comprobante interno sin IVA' : 'Comprobante comercial actual' }}
                          </div>
                        </div>
                      </div>
                      <div class="d-flex align-center gap-2">
                        <span class="doc-type-badge badge-internal">
                          {{ originalStatus === 'draft' ? 'Uso Interno' : 'Actual' }}
                        </span>
                        <div class="doc-type-radio"
                          :class="{ 'radio-active-note': sale.document_type === 'sale_note' }">
                          <VIcon
                            :icon="sale.document_type === 'sale_note' ? 'ri-checkbox-circle-fill' : 'ri-circle-line'"
                            size="20" />
                        </div>
                      </div>
                    </div>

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
                            {{ originalStatus === 'draft' ? 'Comprobante oficial con IVA (SRI)' : 'Convertir y autorizar con el SRI' }}
                          </div>
                        </div>
                      </div>
                      <div class="d-flex align-center gap-2">
                        <span class="doc-type-badge badge-sri">
                          <VIcon icon="ri-shield-check-line" size="12" class="me-1" />
                          SRI Oficial
                        </span>
                        <div class="doc-type-radio"
                          :class="{ 'radio-active-invoice': sale.document_type === 'invoice' }">
                          <VIcon :icon="sale.document_type === 'invoice' ? 'ri-checkbox-circle-fill' : 'ri-circle-line'"
                            size="20" />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Selector cuando el original es Cotización -->
                <div v-else-if="originalDocumentType === 'quote'" class="mb-5">
                  <div class="doc-type-cards-grid">
                    <!-- Cotización -->
                    <div class="doc-type-card" :class="{ 'active-quote': sale.document_type === 'quote' }"
                      @click="sale.document_type = 'quote'; onDocumentTypeChange()">
                      <div class="d-flex align-center gap-3">
                        <div class="doc-type-icon-wrapper quote-icon">
                          <VIcon icon="ri-file-list-2-line" size="22" />
                        </div>
                        <div>
                          <div class="doc-type-title">
                            Cotización
                          </div>
                          <div class="doc-type-desc">
                            Presupuesto original
                          </div>
                        </div>
                      </div>
                      <div class="d-flex align-center gap-2">
                        <span class="doc-type-badge badge-internal">
                          Presupuesto
                        </span>
                        <div class="doc-type-radio" :class="{ 'radio-active-quote': sale.document_type === 'quote' }">
                          <VIcon :icon="sale.document_type === 'quote' ? 'ri-checkbox-circle-fill' : 'ri-circle-line'"
                            size="20" />
                        </div>
                      </div>
                    </div>

                    <!-- Nota de Venta -->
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
                            Facturación interna
                          </div>
                        </div>
                      </div>
                      <div class="d-flex align-center gap-2">
                        <span class="doc-type-badge badge-internal">
                          Interno
                        </span>
                        <div class="doc-type-radio"
                          :class="{ 'radio-active-note': sale.document_type === 'sale_note' }">
                          <VIcon
                            :icon="sale.document_type === 'sale_note' ? 'ri-checkbox-circle-fill' : 'ri-circle-line'"
                            size="20" />
                        </div>
                      </div>
                    </div>

                    <!-- Factura Electrónica -->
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
                            Oficial con SRI
                          </div>
                        </div>
                      </div>
                      <div class="d-flex align-center gap-2">
                        <span class="doc-type-badge badge-sri">
                          <VIcon icon="ri-shield-check-line" size="12" class="me-1" />
                          SRI Oficial
                        </span>
                        <div class="doc-type-radio"
                          :class="{ 'radio-active-invoice': sale.document_type === 'invoice' }">
                          <VIcon :icon="sale.document_type === 'invoice' ? 'ri-checkbox-circle-fill' : 'ri-circle-line'"
                            size="20" />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Fila 1: Número de documento, Fecha de Factura y Fecha de OT si difiere -->
                <VRow>
                  <VCol cols="12" :sm="hasDifferentWorkOrderDate ? 4 : 6">
                    <VTextField v-model="sale.document_number" label="Número de Documento *" :rules="[requiredRule]"
                      variant="outlined" density="comfortable" prepend-inner-icon="ri-hashtag" hide-details="auto"
                      required color="primary" :loading="isDocumentNumberLoading" />
                  </VCol>
                  <VCol cols="12" :sm="hasDifferentWorkOrderDate ? 4 : 6">
                    <VTextField v-model="sale.service_date" :disabled="sale.status === 'canceled'"
                      :label="sale.document_type === 'invoice' ? 'Fecha de Factura *' : 'Fecha de Servicio *'"
                      type="date" :rules="[requiredRule]" variant="outlined" density="comfortable"
                      prepend-inner-icon="ri-calendar-line" hide-details="auto" required color="primary" />
                  </VCol>
                  <VCol v-if="hasDifferentWorkOrderDate" cols="12" sm="4">
                    <VTextField :model-value="sale.work_order_date" label="Fecha Orden de Trabajo" type="date"
                      variant="outlined" density="comfortable" prepend-inner-icon="ri-calendar-todo-line"
                      hide-details="auto" readonly color="primary" bg-color="grey-lighten-4"
                      hint="Fecha original de creación de la O/T" persistent-hint />
                  </VCol>

                  <!-- Fila 2: Cliente y Vehículo -->
                  <VCol cols="12" sm="6">
                    <VSearch v-model="selectedClient" :disabled="sale.status === 'canceled'" :return-object="true"
                      endpoint="clients/search" item-title="full_name" label="Cliente *" icon="ri-user-line"
                      :initial-item="selectedClient" :rules="[(v) => !!sale.client_id || 'Cliente es requerido']">
                      <template #item="{ props, item }">
                        <VListItem v-bind="props" :title="item.raw.full_name || item.raw.name">
                          <VListItemSubtitle v-if="item.raw.n_document" class="mt-1 text-grey">
                            Documento: {{ item.raw.n_document }}
                          </VListItemSubtitle>
                        </VListItem>
                      </template>
                      <template #append>
                        <VBtn icon size="small" color="primary" variant="tonal" rounded="circle"
                          class="btn-circle-add rounded-circle" style="border-radius: 50% !important;" type="button"
                          :disabled="sale.status === 'canceled'">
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
                      </template>
                    </VSearch>
                  </VCol>

                  <VCol cols="12" sm="6">
                    <div style="text-transform: capitalize;">
                      <VSearch v-model="selectedVehicle" :disabled="sale.status === 'canceled'" :return-object="true"
                        endpoint="vehicles/search" item-title="license_plate"
                        :label="isVehicleRequired ? 'Vehículo * (Obligatorio para servicios)' : 'Vehículo (Opcional)'"
                        icon="ri-car-line" :initial-item="selectedVehicle"
                        :rules="[v => (!isVehicleRequired || !!v || !!sale.vehicle_id) || 'Debe asociar un vehículo obligatorio cuando la venta incluye servicios']"
                        :error="showValidationError && isVehicleRequired && (!selectedVehicle || !sale.vehicle_id)"
                        :error-messages="showValidationError && isVehicleRequired && (!selectedVehicle || !sale.vehicle_id) ? ['Debe asociar un vehículo obligatorio cuando la venta incluye servicios'] : []">
                        <template #item="{ props, item }">
                          <VListItem v-bind="props" :title="item.raw.license_plate">
                            <VListItemSubtitle class="mt-1 text-grey">
                              <span>{{ getBrandNameById(item.raw.brand?.name || item.raw.brand || item.raw.brand_id) }}
                                {{
                                  item.raw.model || '' }}</span>
                              <span v-if="item.raw.color" class="ms-1">• Color: {{ item.raw.color }}</span>
                              <span v-if="item.raw.client" class="text-primary font-weight-medium ms-2">
                                • Propietario: {{ item.raw.client.full_name || (item.raw.client.name + ' ' +
                                  (item.raw.client.surname || '')) }}
                              </span>
                            </VListItemSubtitle>
                          </VListItem>
                        </template>
                        <template #append>
                          <VBtn color="primary" variant="tonal" size="small" rounded="circle"
                            class="btn-circle-add rounded-circle" style="border-radius: 50% !important;" icon
                            type="button" :disabled="sale.status === 'canceled'"
                            @click="isVehicleAddDialogVisible = true">
                            <VIcon icon="ri-add-line" />
                          </VBtn>
                        </template>
                      </VSearch>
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
                </VRow>
              </VCardText>
            </VCard>

            <!-- Tarjeta 2: Detalles del Taller -->
            <VCard class="rounded-xl border-light elevation-1 mb-6 overflow-hidden">
              <VCardItem class="bg-white py-3 px-4 border-b">
                <template #title>
                  <div class="d-flex align-center gap-3">
                    <VAvatar size="36" color="warning" variant="tonal" class="rounded-lg">
                      <VIcon icon="ri-tools-line" size="20" />
                    </VAvatar>
                    <div>
                      <h3 class="text-subtitle-1 font-weight-bold text-slate-900 mb-0">
                        Detalles del Taller
                      </h3>
                      <p class="text-caption text-medium-emphasis mb-0">
                        Kilometraje y asignación técnica
                      </p>
                    </div>
                  </div>
                </template>
              </VCardItem>
              <VCardText class="pa-4 pa-sm-5 bg-white">
                <VRow>
                  <VCol cols="12" sm="6">
                    <label class="text-caption font-weight-bold text-slate-800 mb-1 d-block">Kilometraje</label>
                    <VTextField v-model="sale.mileage" :disabled="sale.status === 'canceled'" placeholder="Ej: 45000"
                      type="number" variant="outlined" density="comfortable" prepend-inner-icon="ri-dashboard-3-line"
                      hide-details="auto" color="primary" />
                  </VCol>
                  <VCol cols="12" sm="6">
                    <label class="text-caption font-weight-bold text-slate-800 mb-1 d-block">Técnicos</label>
                    <VAutocomplete v-model="sale.technicians" :disabled="sale.status === 'canceled'" :items="employees"
                      :item-title="item => `${item.first_name} ${item.last_name}${item.position ? ' - ' + item.position : ''}`"
                      item-value="id" placeholder="Seleccionar técnicos..." prepend-inner-icon="ri-user-settings-line"
                      variant="outlined" density="comfortable" clearable multiple chips class="fix-notch-bug">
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
              <VCardItem class="bg-white py-3 px-4 border-b">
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
                          Agrega los ítems a la venta o cotización
                        </p>
                      </div>
                    </div>
                    <div class="d-flex gap-2">
                      <VBtn :disabled="sale.status === 'canceled'" size="small" color="primary" variant="flat"
                        prepend-icon="ri-box-3-line" class="font-weight-semibold" @click="addTemporaryProduct">
                        Producto Temporal
                      </VBtn>
                      <VBtn :disabled="sale.status === 'canceled'" size="small" color="info" variant="flat"
                        prepend-icon="ri-tools-line" class="font-weight-semibold"
                        @click="isAddServiceDialogVisible = true">
                        Servicio Express
                      </VBtn>
                    </div>
                  </div>
                </template>
              </VCardItem>

              <VCardText class="pa-4 pa-sm-5 bg-white">
                <!-- Cuadro de búsqueda de productos -->
                <div class="mb-4">
                  <VSearch v-model="searchProduct" :disabled="sale.status === 'canceled'" endpoint="products/search"
                    item-title="description" :return-object="true"
                    label="Buscar y agregar producto por nombre, código o SKU..." icon="ri-search-line" class="mb-0"
                    hide-details @change="onProductSelected">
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
                          P.V.P.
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
                              <input v-model="item.description" :disabled="sale.status === 'canceled'" type="text"
                                placeholder="Descripción del ítem..." class="item-title-input"
                                :title="item.description">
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
                            <button type="button" class="qty-mini-btn"
                              :disabled="item.quantity <= 1 || sale.status === 'canceled'" @click="item.quantity--">
                              <VIcon icon="ri-subtract-line" size="12" />
                            </button>
                            <span class="qty-mini-val font-mono">{{ item.quantity }}</span>
                            <button type="button" class="qty-mini-btn"
                              :disabled="item.quantity >= 99 || sale.status === 'canceled' || isItemQtyAtStockLimit(item)" @click="incrementItemQuantity(item)">
                              <VIcon icon="ri-add-line" size="12" />
                            </button>
                          </div>
                        </td>

                        <!-- Columna Precio Unitario -->
                        <td class="td-price text-center">
                          <div class="cell-input-wrapper">
                            <span class="cell-prefix">$</span>
                            <input v-model.number="item.price" :disabled="sale.status === 'canceled'" type="number"
                              min="0" step="0.01" class="cell-number-input font-mono font-weight-bold text-slate-800"
                              placeholder="0.00">
                          </div>
                        </td>

                        <!-- Columna Descuento -->
                        <td class="td-discount text-center">
                          <div class="cell-input-wrapper">
                            <span class="cell-prefix">$</span>
                            <input v-model.number="item.discount" :disabled="sale.status === 'canceled'" type="number"
                              min="0" step="0.01" class="cell-number-input font-mono font-weight-medium text-error"
                              placeholder="0.00">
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
                          <VBtn :disabled="sale.status === 'canceled'" icon="ri-delete-bin-line" size="x-small"
                            color="error" variant="text" class="delete-item-btn" @click="removeItem(index)" />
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
              <VCard v-if="sale.document_type !== 'quote'" class="rounded-xl border-light elevation-1 overflow-hidden">
                <VCardItem class="bg-white py-2.5 px-4 border-b">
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
                      <VBtn v-if="!sale.is_credited && paymentDistributions.length > 0 && sale.status !== 'canceled'"
                        color="primary" variant="flat" size="x-small" prepend-icon="ri-add-line"
                        class="font-weight-bold px-2" @click="addPaymentDistribution">
                        Dividir Pago
                      </VBtn>
                    </div>
                  </template>
                </VCardItem>

                <VCardText class="pa-3 bg-white d-flex flex-column gap-3">
                  <!-- Selector Principal: Contado vs Crédito -->
                  <div class="d-flex gap-2">
                    <div class="payment-mode-card flex-grow-1"
                      :class="{ 'active-contado': !sale.is_credited, 'opacity-50 pointer-events-none': sale.status === 'canceled' }"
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

                    <div class="payment-mode-card flex-grow-1"
                      :class="{ 'active-credito': sale.is_credited, 'opacity-50 pointer-events-none': sale.status === 'canceled' }"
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
                    <div v-if="paymentDistributions.length === 0"
                      class="pa-3 text-center rounded-xl border bg-slate-50">
                      <div class="text-caption text-medium-emphasis mb-2">
                        No hay método de cobro seleccionado
                      </div>
                      <VBtn v-if="sale.status !== 'canceled'" size="x-small" color="primary" variant="tonal"
                        prepend-icon="ri-add-line" @click="initializePaymentDistribution">
                        Agregar Cobro
                      </VBtn>
                    </div>

                    <div v-for="(dist, index) in paymentDistributions" :key="index" class="payment-dist-card">
                      <!-- Encabezado de pago si hay más de 1 -->
                      <div v-if="paymentDistributions.length > 1"
                        class="d-flex justify-space-between align-center pb-2 border-b">
                        <span class="text-caption font-weight-bold text-slate-700">Pago #{{ index + 1 }}</span>
                        <VBtn v-if="sale.status !== 'canceled'" icon="ri-close-line" size="x-small" color="error"
                          variant="text" title="Eliminar este pago" @click="removePaymentDistribution(index)" />
                      </div>

                      <!-- Métodos de pago tipo pastilla -->
                      <div class="payment-methods-row">
                        <div class="payment-method-pill"
                          :class="{ 'active-cash': dist.payment_method === 'Efectivo', 'opacity-50 pointer-events-none': sale.status === 'canceled' }"
                          @click="sale.status !== 'canceled' && onPaymentMethodChange(dist, 'Efectivo')">
                          <VIcon icon="ri-money-dollar-circle-line" size="16" />
                          <span>Efectivo</span>
                        </div>

                        <div class="payment-method-pill"
                          :class="{ 'active-transfer': dist.payment_method === 'Transferencia', 'opacity-50 pointer-events-none': sale.status === 'canceled' }"
                          @click="sale.status !== 'canceled' && onPaymentMethodChange(dist, 'Transferencia')">
                          <VIcon icon="ri-bank-line" size="16" />
                          <span>Transferencia</span>
                        </div>

                        <VMenu v-if="sale.status !== 'canceled'">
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
                      <div v-if="!dist.payment_method && sale.status !== 'canceled'" class="payment-unselected-notice">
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
                        <VSelect v-model="dist.account_id" :disabled="sale.status === 'canceled'" :items="accounts"
                          item-title="name" item-value="id" label="Banco de Destino *"
                          placeholder="Seleccionar banco..." variant="outlined" density="compact" color="info"
                          prepend-inner-icon="ri-bank-line" :rules="[requiredRule]" hide-details="auto" />
                      </div>

                      <!-- Fila de Monto a Cobrar -->
                      <div class="payment-amount-row">
                        <span class="text-caption font-weight-bold text-slate-700">Monto:</span>
                        <div style="width: 140px;">
                          <VTextField v-model.number="dist.amount" :disabled="sale.status === 'canceled'" type="number"
                            min="0" step="0.01" prefix="$" variant="outlined" density="compact" hide-details="auto"
                            class="font-mono font-weight-bold" @input="handlePaymentAmountChange(dist, index)"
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
                <VCardItem class="bg-white py-2 px-4 border-b">
                  <template #title>
                    <div class="d-flex align-center gap-2">
                      <VIcon icon="ri-file-text-line" size="17" class="text-medium-emphasis" />
                      <span class="text-subtitle-2 font-weight-bold text-slate-800">Observaciones y Notas</span>
                    </div>
                  </template>
                </VCardItem>
                <VCardText class="pa-3 bg-white">
                  <VTextarea v-model="sale.observations" :disabled="sale.status === 'canceled'"
                    placeholder="Notas o términos y condiciones adicionales..." variant="outlined" rows="2"
                    density="compact" hide-details="auto" color="primary" />
                </VCardText>
              </VCard>

              <!-- Tarjeta 6: Resumen Financiero & Acciones -->
              <VCard class="rounded-xl border-light elevation-1 overflow-hidden">
                <VCardItem class="bg-white py-3 px-4 border-b">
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

                <VCardText class="pa-4 bg-white d-flex flex-column gap-3">
                  <div class="d-flex justify-space-between align-center text-body-2">
                    <span class="text-medium-emphasis font-weight-medium">Subtotal Bruto:</span>
                    <span class="font-mono font-weight-bold">${{ grossSubtotal.toFixed(2) }}</span>
                  </div>
                  <div v-if="totalDiscount > 0"
                    class="d-flex justify-space-between align-center text-body-2 text-error">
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

                  <div class="d-flex justify-space-between align-center pa-3 rounded-xl bg-slate-50 border mt-1">
                    <div>
                      <div class="text-caption font-weight-bold text-slate-500 text-uppercase">
                        {{ sale.document_type === 'quote' ? 'Total Cotizado' : 'Total a Pagar' }}
                      </div>
                      <div class="text-h4 font-weight-black text-primary font-mono mt-0.5">
                        ${{ total.toFixed(2) }}
                      </div>
                    </div>
                    <VAvatar color="primary" variant="tonal" size="44" class="rounded-xl">
                      <VIcon icon="ri-wallet-3-line" size="24" />
                    </VAvatar>
                  </div>

                  <VAlert v-if="canConvertToSale" type="warning" variant="tonal" density="compact"
                    class="rounded-lg text-caption font-weight-medium mt-1">
                    <strong>Esta es una cotización</strong>. Puedes convertirla a venta cambiando el tipo de
                    comprobante.
                  </VAlert>
                </VCardText>

                <VDivider />

                <VCardActions class="pa-4 bg-white d-flex flex-column gap-2">
                  <!-- Alerta de Validación Visible -->
                  <VAlert v-if="showValidationError && validationErrorMessage" type="warning" variant="tonal"
                    density="compact" closable class="w-100 mb-2 text-caption font-weight-bold" icon="ri-alert-fill"
                    @click:close="showValidationError = false; stockErrorProductId = null">
                    {{ validationErrorMessage }}
                  </VAlert>

                  <!-- Botón Principal Prominente -->
                  <VBtn type="submit" block :disabled="sale.status === 'canceled' || isProcessing" color="primary"
                    variant="elevated" height="44" prepend-icon="ri-save-3-line"
                    class="rounded-lg font-weight-bold elevation-2 text-none"
                    style="font-size: 0.95rem; letter-spacing: 0.3px;" :loading="isSaving && !isDispatching">
                    {{ sale.status === 'draft' ? 'Finalizar Venta' : 'Guardar Cambios' }}
                  </VBtn>

                  <!-- Botón Despachar sin Pago -->
                  <VBtn v-if="sale.document_type !== 'quote' && sale.status !== 'canceled'" block color="info"
                    variant="tonal" height="38" prepend-icon="ri-truck-line"
                    class="rounded-lg font-weight-semibold text-none" :loading="isDispatching" :disabled="isProcessing"
                    @click.prevent="dispatchSale">
                    Despachar (Pago Pendiente)
                  </VBtn>

                  <!-- Fila de Acciones Secundarias Equilibradas -->
                  <div class="d-flex align-center gap-2 w-100 mt-1" style="gap: 8px;">

                    <VBtn v-if="sale.status === 'draft' && sale.document_type !== 'quote'" color="info" variant="flat"
                      height="38" prepend-icon="ri-draft-line" class="rounded-lg font-weight-semibold text-none"
                      style="flex: 1;" :loading="isSaving && !isDispatching" :disabled="isProcessing"
                      @click.prevent="saveDraft">
                      Borrador
                    </VBtn>

                    <VBtn color="secondary" variant="outlined" height="38" prepend-icon="ri-close-line"
                      class="rounded-lg font-weight-medium text-none" style="flex: 1;" :disabled="isProcessing"
                      @click="router.push(sale.document_type === 'quote' ? '/quotes/list' : '/sales/list')">
                      Cancelar
                    </VBtn>
                  </div>
                </VCardActions>
              </VCard>
            </div>
          </VCol>
        </VRow>
      </VForm>
    </template>
    <!-- Dialogs para agregar Cliente y Vehículo -->
    <ClientFinalAddDialog v-if="isClientFinalAddDialogVisible" v-model:isDialogVisible="isClientFinalAddDialogVisible"
      @add-client-final="handleClientAdded" />
    <ClientCompanyAddDialog v-if="isClientCompanyAddDialogVisible"
      v-model:isDialogVisible="isClientCompanyAddDialogVisible" @add-client-company="handleClientAdded" />
    <VehicleAddDialog v-if="isVehicleAddDialogVisible" v-model:isDialogVisible="isVehicleAddDialogVisible"
      :client-selected-id="sale.client_id" @add-vehicle="handleVehicleAdded" />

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

    <!-- Diálogo de confirmación para Factura en Edición / Conversión -->
    <SaleInvoiceConfirmDialog v-model:is-dialog-visible="isConfirmInvoiceDialogVisible" :client="selectedClient"
      :vehicle="selectedVehicle" :sale="sale" :payment-distributions="paymentDistributions" :accounts="accounts"
      :total="total" :sri-environment="sriAmbiente" :is-submitting="isProcessing" @confirm="triggerInvoiceEmission" />

    <!-- Modal de Progreso y Autorización SRI Animado en Edición / Conversión -->
    <SriInvoiceProgressDialog v-model:is-dialog-visible="isSriProgressDialogVisible" :sale-id="route.params.id"
      :sale-payload="sriSalePayload"
      :client-name="selectedClient ? (selectedClient.full_name || `${selectedClient.name || ''} ${selectedClient.surname || ''}`.trim() || selectedClient.n_document) : 'Consumidor Final'"
      :client-document="selectedClient?.n_document || ''" :total-amount="total" :sri-environment="sriAmbiente"
      method="PUT" @completed="handleSriCompleted" @error="handleSriError" />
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
