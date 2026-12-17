<script setup>
import { ref, onMounted, watch, nextTick } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { $api } from '@/utils/api'
import { useGlobalToast } from '@/composables/useGlobalToast'
import { useLoaderStore } from '@/stores/loader'
import { getBrandNameById } from '@/data/vehicleBrands'

import ClientFinalAddDialog from '@/components/inventory/clients/ClientFinalAddDialog.vue'
import ClientCompanyAddDialog from '@/components/inventory/clients/ClientCompanyAddDialog.vue'
import VehicleAddDialog from '@/components/inventory/vehicles/VehicleAddDialog.vue'
import AddServiceDialog from '@/components/inventory/product/AddServiceDialog.vue'
import ProductStockDialog from '@/components/inventory/product/ProductStockDialog.vue'
import VSearch from '@/components/common/VSearch.vue'

const router = useRouter()
const route = useRoute()
const { showNotification } = useGlobalToast()
const loader = useLoaderStore()
const userId = ref(null)

const getUserId = () => {
  const userData = JSON.parse(localStorage.getItem('user'))

  userId.value = userData ? userData.id : null
}

const formRef = ref(null)
const isLoading = ref(false)
const showValidationError = ref(false)
const validationErrorMessage = ref('')
const originalQuantities = ref({})

const clients = ref([])
const vehicles = ref([])
const products = ref([])
const employees = ref([])

const workOrder = ref({
  number: '',
  date: new Date(Date.now() - (new Date()).getTimezoneOffset() * 60000).toISOString().split('T')[0],
  client_id: null,
  vehicle_id: null,
  user_id: userId.value,
  mileage: null,
  fuel_level: '',
  observations: '',
  technicians: [],
  items: [],
})

const fuelLevels = [
  { title: '1/4', value: '1/4' },
  { title: '1/2', value: '1/2' },
  { title: '3/4', value: '3/4' },
  { title: 'Full', value: 'Full' },
  { title: 'Reserva', value: 'Reserva' },
]

const showClientDialog = ref(false)
const showCompanyDialog = ref(false)
const showVehicleDialog = ref(false)
const showNoVehicleConfirmDialog = ref(false)
const pendingNoVehicleAction = ref('save') // 'save' | 'draft'

const confirmProceedWithoutVehicle = async () => {
  const action = pendingNoVehicleAction.value
  showNoVehicleConfirmDialog.value = false
  if (action === 'draft') {
    await saveDraft(true)
  } else {
    await saveWorkOrder(true)
  }
}
const showAddServiceDialog = ref(false)
const isQuickStockDialogVisible = ref(false)
const selectedStockProduct = ref(null)
const stockDialogRequiredQty = ref(0)
const pendingWorkOrderStockAction = ref(null)

const openQuickStockDialog = (productId, fallbackItem = null, requiredQty = 0) => {
  const prod = products.value.find(p => Number(p.id) === Number(productId)) || fallbackItem?.product || (fallbackItem?.id ? fallbackItem : null)
  if (!prod || Number(prod.item_type) === 2) return
  stockDialogRequiredQty.value = Number(requiredQty) || 0
  selectedStockProduct.value = { ...prod }
  isQuickStockDialogVisible.value = true
}

const insufficientStockItems = computed(() => {
  const grouped = new Map()
  for (const item of workOrder.value.items) {
    if (!item.product_id || item.type === 'service') continue
    const product = products.value.find(p => Number(p.id) === Number(item.product_id)) || item.product
    if (Number(product?.item_type ?? item.item_type ?? 1) === 2) continue

    const pid = Number(item.product_id)
    const available = getProductStock(item.product_id, item)
    const origQty = Number(originalQuantities.value[pid] || 0)
    const maxAllowed = available + origQty
    const entry = grouped.get(pid) || {
      product_id: pid,
      name: product?.description || product?.name || item.description || 'Producto',
      requested: 0,
      available,
      origQty,
      maxAllowed,
    }
    entry.requested += Number(item.quantity) || 0
    grouped.set(pid, entry)
  }

  return Array.from(grouped.values())
    .filter(e => (e.origQty <= 0 && e.available <= 0) || e.requested > e.maxAllowed)
    .map(e => ({
      ...e,
      missing: Math.max(0, Math.round((e.requested - Math.max(0, e.maxAllowed)) * 100) / 100),
    }))
})

const reduceQuantityToAvailable = entry => {
  if (!entry || entry.maxAllowed <= 0) return
  const matching = workOrder.value.items.filter(i => Number(i.product_id) === Number(entry.product_id))
  let remaining = Math.floor(entry.maxAllowed)
  matching.forEach((it, idx) => {
    if (idx === 0) {
      it.quantity = Math.max(1, remaining)
      remaining = 0
    } else {
      it.quantity = 0
    }
  })
  workOrder.value.items = workOrder.value.items.filter(i => i.quantity > 0)
}

const getWorkOrderItemEffectiveStock = item => {
  const available = getProductStock(item.product_id, item)
  const origQty = Number(originalQuantities.value[item.product_id] || 0)
  return Math.max(0, Math.floor(available + origQty))
}

const getWorkOrderItemMaxInputQty = item => {
  if (!item || !item.product_id || item.type === 'service') return 999
  return getWorkOrderItemEffectiveStock(item) + 1
}

const isWorkOrderItemAtStockLimit = item => {
  if (!item || !item.product_id || item.type === 'service') return false
  return (Number(item.quantity) || 0) >= getWorkOrderItemMaxInputQty(item)
}

const warnWorkOrderItemStock = (item, qty) => {
  if (!item || !item.product_id || item.type === 'service') return
  const maxAllowed = getWorkOrderItemEffectiveStock(item)
  if (qty > maxAllowed) {
    showNotification(`Sin stock suficiente para "${item.description}" (disp: ${maxAllowed}). Reduce la cantidad o edita el stock con el lápiz.`, 'warning')
  }
}

const incrementWorkOrderItemQty = item => {
  const currentQty = Number(item.quantity) || 0
  const maxQty = getWorkOrderItemMaxInputQty(item)
  if (currentQty >= maxQty) {
    if (item.type !== 'service' && item.product_id) {
      const maxAllowed = getWorkOrderItemEffectiveStock(item)
      showNotification(`No hay más stock disponible para "${item.description}" (disp: ${maxAllowed}). Ajusta el stock con el lápiz para subir más.`, 'warning')
    }
    return
  }
  const nextQty = currentQty + 1
  item.quantity = nextQty
  warnWorkOrderItemStock(item, nextQty)
}

const onWorkOrderItemQtyInput = item => {
  const maxQty = getWorkOrderItemMaxInputQty(item)
  if (Number(item.quantity) > maxQty) {
    item.quantity = maxQty
    warnWorkOrderItemStock(item, maxQty)
  }
}

const onWorkOrderItemQtyBlur = item => {
  if (!item.quantity || item.quantity < 1) {
    item.quantity = 1
    return
  }
  const maxQty = getWorkOrderItemMaxInputQty(item)
  if (Number(item.quantity) > maxQty) {
    item.quantity = maxQty
  }
  warnWorkOrderItemStock(item, Number(item.quantity))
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
  workOrder.value.items.forEach(item => {
    if (Number(item.product_id) === Number(updatedProduct.id)) {
      item.stock = newStock
      if (item.product) item.product.stock = newStock
    }
  })

  const pending = pendingWorkOrderStockAction.value
  pendingWorkOrderStockAction.value = null
  if (pending && Number(pending.product?.id) === Number(updatedProduct.id) && newStock > 0) {
    const existingItem = workOrder.value.items.find(i => Number(i.product_id) === Number(updatedProduct.id))
    if (pending.mode === 'set_qty' && existingItem) {
      const targetQty = Number(pending.targetQty) || Number(existingItem.quantity)
      const origQty = Number(pending.origQty) || 0
      if ((targetQty - origQty) <= newStock) {
        existingItem.quantity = targetQty
        existingItem.stock = newStock
      }
    } else if (pending.mode === 'add' && !existingItem) {
      addProductFromSearch({ ...pending.product, ...updatedProduct, stock: newStock })
    }
  }
}
const productSearch = ref(null)

const loadInitialData = async () => {
  isLoading.value = true
  try {
    getUserId()
    workOrder.value.user_id = userId.value

    const [employeesRes, productsRes, workOrdersRes] = await Promise.all([
      $api('employees', { params: { per_page: 1000 } }),
      $api('products', { params: { per_page: 1000 } }),
      $api('work-orders'),
    ])

    employees.value = Array.isArray(employeesRes.employees) ? employeesRes.employees :
      Array.isArray(employeesRes.data) ? employeesRes.data : []

    const rawProducts = Array.isArray(productsRes.products) ? productsRes.products :
      (Array.isArray(productsRes.data) ? productsRes.data : (Array.isArray(productsRes) ? productsRes : []))

    products.value = rawProducts.map(p => ({
      ...p,
      searchText: `${p.sku || ''} ${p.code || ''} ${p.name || ''} ${p.description || ''}`.toLowerCase(),
      displayTitle: p.description || p.name || '',
    }))

    const workOrdersList = Array.isArray(workOrdersRes.data) ? workOrdersRes.data :
      (Array.isArray(workOrdersRes) ? workOrdersRes : [])

    let maxOtNumber = 0
    for (const wo of workOrdersList) {
      if (wo.number?.toUpperCase().startsWith('OT-')) {
        const match = wo.number.match(/OT-?(\d+)/i)
        if (match) {
          const num = parseInt(match[1])
          if (num > maxOtNumber) maxOtNumber = num
        }
      }
    }
    workOrder.value.number = 'OT-' + String(maxOtNumber + 1).padStart(7, '0')

    console.log('Employees loaded:', employees.value.length)

    // Si es edición, cargar la orden de trabajo
    const orderId = route.params.id
    if (orderId) {
      await loadWorkOrder(orderId)
    }

  } catch (error) {
    console.error('Error al cargar datos:', error)
    showNotification('Error al cargar datos iniciales', 'error')
  } finally {
    isLoading.value = false
  }
}

const originalStatus = ref('')

const loadWorkOrder = async id => {
  try {
    const response = await $api(`work-orders/${id}`)
    const data = response.data || response

    if (data.sale && data.sale.document_type !== 'quote' && data.sale.status !== 'canceled') {
      const docType = data.sale.document_type === 'invoice' ? 'factura' : 'venta'

      showNotification(`Esta orden de trabajo ya cuenta con una ${docType} (#${data.sale.document_number || data.sale.id}) y no puede ser editada.`, 'warning')
      router.replace('/work-orders/list')

      return
    }

    originalStatus.value = data.status

    workOrder.value = {
      number: data.number,
      date: data.date ? new Date(data.date).toISOString().split('T')[0] : new Date(data.created_at).toISOString().split('T')[0],
      client_id: data.client_id,
      vehicle_id: data.vehicle_id,
      user_id: data.user_id,
      mileage: data.mileage,
      fuel_level: data.fuel_level,
      observations: data.observations || '',
      technicians: data.technicians ? data.technicians.map(t => t.id) : [],
      items: (data.items || []).map(item => {
        if (item.product && !products.value.find(p => p.id === item.product.id)) {
          products.value.push(item.product)
        }

        return {
          product_id: item.product_id,
          product: item.product || null,
          description: item.description,
          quantity: item.quantity,
          unit_price: parseFloat(item.unit_price) || 0,
          discount: parseFloat(item.discount) || 0,
          type: item.type,
          sku: item.product ? (item.product.sku || item.product.code_aux || item.product.code || '') : (item.sku || ''),
          code_aux: item.product ? (item.product.code_aux || '') : (item.code_aux || ''),
        }
      }),
    }

    // Guardar las cantidades originales de los productos en esta OT
    originalQuantities.value = {}
    if (data.items) {
      data.items.forEach(item => {
        if (item.product_id) {
          originalQuantities.value[item.product_id] = (originalQuantities.value[item.product_id] || 0) + item.quantity
        }
      })
    }

    if (data.client) selectedClient.value = data.client
    if (data.vehicle) selectedVehicle.value = data.vehicle
  } catch (error) {
    console.error('Error al cargar la orden:', error)
    showNotification('Error al cargar la orden de trabajo', 'error')
  }
}

const validateForm = async () => {
  if (!workOrder.value.number) {
    validationErrorMessage.value = 'El número de orden es requerido'
    showValidationError.value = true
    showNotification('El número de orden es requerido', 'warning')

    return false
  }
  if (!workOrder.value.client_id) {
    validationErrorMessage.value = 'Debe seleccionar un cliente'
    showValidationError.value = true
    showNotification('Debe seleccionar un cliente', 'warning')

    return false
  }

  // Validar que haya al menos un producto o servicio
  if (!workOrder.value.items || workOrder.value.items.length === 0) {
    validationErrorMessage.value = 'Debe agregar al menos un producto o servicio a la orden de trabajo.'
    showValidationError.value = true
    showNotification('Debe agregar al menos un producto o servicio a la orden de trabajo', 'warning')

    return false
  }

  return true
}


const saveWorkOrder = async (bypassNoVehicleConfirm = false) => {
  if (!(await validateForm())) return

  if (insufficientStockItems.value.length > 0) {
    const first = insufficientStockItems.value[0]
    showValidationError.value = true
    validationErrorMessage.value = first.maxAllowed <= 0
      ? `No se puede guardar la orden: "${first.name}" tiene stock 0 (agotado). Modifica el stock con el lápiz o quítalo.`
      : `No se puede guardar la orden: stock insuficiente para "${first.name}" (disponibles: ${first.maxAllowed}, solicitadas: ${first.requested}, faltan ${first.missing}).`
    showNotification(validationErrorMessage.value, 'warning')

    return
  }

  if (bypassNoVehicleConfirm !== true && (!workOrder.value.vehicle_id || !selectedVehicle.value)) {
    pendingNoVehicleAction.value = 'save'
    showNoVehicleConfirmDialog.value = true

    return
  }

  isLoading.value = true
  try {
    const payload = {
      ...workOrder.value,
      technicians: workOrder.value.technicians.map(t => typeof t === 'object' ? t.id : t),
      is_draft: false,
    }

    const response = await $api(`work-orders/${route.params.id}`, {
      method: 'PUT',
      body: payload,
    })

    try {
      localStorage.removeItem('ot_draft_work_order_add')
    } catch (e) { }
    showNotification('Orden de trabajo finalizada exitosamente', 'success')
    router.push({ name: 'work-orders-list' })
  } catch (error) {
    console.error('Error al actualizar orden de trabajo:', error)

    // ofetch usa error.data para la respuesta JSON
    const errorData = error.data || (error.response && error.response._data)

    if (errorData) {
      if (errorData.error === 'stock_insufficient' || errorData.error === 'discount_exceeded') {
        showNotification(errorData.message, 'error')
      } else {
        showNotification(errorData.message || 'Error al actualizar la orden de trabajo', 'error')
      }
    } else {
      showNotification('Error al actualizar la orden de trabajo', 'error')
    }
  } finally {
    isLoading.value = false
  }
}

const saveDraft = async (bypassNoVehicleConfirm = false) => {
  if (!(await validateForm())) return

  if (insufficientStockItems.value.length > 0) {
    const first = insufficientStockItems.value[0]
    showValidationError.value = true
    validationErrorMessage.value = first.maxAllowed <= 0
      ? `No se puede guardar borrador: "${first.name}" tiene stock 0 (agotado).`
      : `No se puede guardar borrador: stock insuficiente para "${first.name}" (disponibles: ${first.maxAllowed}, solicitadas: ${first.requested}, faltan ${first.missing}).`
    showNotification(validationErrorMessage.value, 'warning')

    return
  }

  if (bypassNoVehicleConfirm !== true && (!workOrder.value.vehicle_id || !selectedVehicle.value)) {
    pendingNoVehicleAction.value = 'draft'
    showNoVehicleConfirmDialog.value = true

    return
  }

  isLoading.value = true
  try {
    const payload = {
      ...workOrder.value,
      technicians: workOrder.value.technicians.map(t => typeof t === 'object' ? t.id : t),
      is_draft: true,
    }

    const response = await $api(`work-orders/${route.params.id}`, {
      method: 'PUT',
      body: payload,
    })

    try {
      localStorage.removeItem('ot_draft_work_order_add')
    } catch (e) { }
    showNotification('Borrador de orden actualizado exitosamente', 'success')
    router.push({ name: 'work-orders-list' })
  } catch (error) {
    console.error('Error al guardar borrador:', error)

    const errorData = error.data || (error.response && error.response._data)
    if (errorData) {
      showNotification(errorData.message || 'Error al guardar borrador', 'error')
    } else {
      showNotification('Error al guardar borrador', 'error')
    }
  } finally {
    isLoading.value = false
  }
}

const cancel = () => {
  router.push({ name: 'work-orders-list' })
}

const selectedClient = ref(null)
const selectedVehicle = ref(null)

const onClientAdded = async newClient => {
  const clientObj = newClient.client || newClient.data || newClient

  selectedClient.value = clientObj
  showClientDialog.value = false
}

const onCompanyAdded = async newCompany => {
  const companyObj = newCompany.client || newCompany.data || newCompany

  selectedClient.value = companyObj
  showCompanyDialog.value = false
}

const onVehicleAdded = async newVehicle => {
  const vehicleObj = newVehicle.vehicle || newVehicle.data || newVehicle

  selectedVehicle.value = vehicleObj
  showVehicleDialog.value = false
}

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
    const vRes = await $api('vehicles/search', { params: { client_id: clientId } })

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
    workOrder.value.client_id = newVal.id
    if (!newVal.email) {
      try {
        const res = await $api(`clients/${newVal.id}`)
        const fullClient = res.client || res.data || res
        if (fullClient && fullClient.email) {
          selectedClient.value = { ...newVal, ...fullClient }
        }
      } catch (e) {
        console.warn('Error fetching full client:', e)
      }
    }

    // Cargar sugerencias de vehículos del cliente (únicamente sugerir, no auto-asignar)
    await fetchClientVehicles(newVal.id)
  } else {
    workOrder.value.client_id = null
    clientVehicles.value = []
  }
})


watch(() => selectedVehicle.value, async newVal => {
  if (newVal && newVal.id) {
    workOrder.value.vehicle_id = newVal.id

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

    // Si aún no hay un cliente seleccionado en la orden, auto-asignar el dueño del vehículo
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
    workOrder.value.vehicle_id = null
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

const isServiceItem = item => {
  if (!item) return false
  if (item.type === 'service') return true
  if (item.type === 'product') return false
  if (item.item_type === 2) return true
  if (item.item_type === 1) return false
  if (item.product?.item_type === 2) return true
  if (item.product?.item_type === 1) return false
  const product = products.value.find(p => p.id === item.product_id)
  if (product && (product.item_type === 2 || product.type === 'service' || product.product_type == 2)) return true
  if (product && (product.item_type === 1 || product.product_type == 1)) return false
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

const hasServices = computed(() => {
  return (workOrder.value.items || []).some(item => isServiceItem(item))
})

const isAssigningDefaultVehicle = ref(false)

const assignDefaultVehicle = async () => {
  isAssigningDefaultVehicle.value = true
  try {
    const params = {}
    if (workOrder.value.client_id) {
      params.client_id = workOrder.value.client_id
    }
    const res = await $api('vehicles/default', { params })
    const defVehicle = res.vehicle || res.data || res
    if (defVehicle && defVehicle.id) {
      selectedVehicle.value = defVehicle
      workOrder.value.vehicle_id = defVehicle.id
      if (defVehicle.client_id && !workOrder.value.client_id) {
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

const handleServiceAdded = newService => {
  if (newService) {
    products.value = [newService, ...products.value]
    addProductFromSearch(newService)
  }
}

// Funciones para items

const removeItem = index => {
  workOrder.value.items.splice(index, 1)
}

const addTemporaryProduct = () => {
  workOrder.value.items.push({
    product_id: null,
    description: 'Producto Temporal',
    quantity: 1,
    unit_price: 0,
    discount: 0,
    type: 'product',
    sku: '',
  })
}

const calculateItemSubtotal = item => {
  const quantity = parseFloat(item.quantity) || 0
  const unitPrice = parseFloat(item.unit_price) || 0
  const discount = parseFloat(item.discount) || 0

  return (quantity * unitPrice) - discount
}

const calculateTotal = () => {
  return workOrder.value.items.reduce((total, item) => {
    return total + calculateItemSubtotal(item)
  }, 0)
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

const getProductPrice = productId => {
  const product = products.value.find(p => p.id === productId)

  return product ? getProductPriceWithTax(product) : 0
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

const getItemCode = item => {
  if (!item) return ''
  if (item.sku) return item.sku
  if (item.code_aux) return item.code_aux
  if (item.code) return item.code
  if (item.product) {
    return item.product.sku || item.product.code_aux || item.product.code || ''
  }
  if (item.product_id) {
    const prod = products.value.find(p => p.id === item.product_id)
    if (prod) {
      return prod.sku || prod.code_aux || prod.code || ''
    }
  }
  return ''
}

const onProductChanged = item => {
  if (item.product_id) {
    const product = products.value.find(p => p.id === item.product_id)
    if (product) {
      item.description = product.name || product.description || ''
      item.unit_price = getProductPriceWithTax(product)
    }
  }
}

// Agregar producto desde búsqueda
const addProductFromSearch = product => {
  if (product && !products.value.find(p => p.id === product.id)) {
    products.value.push(product)
  }

  // Determinar si es servicio basado en item_type o categoría
  const isService = product.item_type === 2 ||
    (product.categorie && product.categorie.title && product.categorie.title.includes('SERVICIO'))

  const existingItemIndex = workOrder.value.items.findIndex(item => item.product_id === product.id)
  const finalUnitPrice = getProductPriceWithTax(product)

  if (existingItemIndex !== -1) {
    workOrder.value.items[existingItemIndex].quantity += 1
  } else {
    workOrder.value.items.push({
      product_id: product.id,
      product: product,
      description: product.description || product.name || '',
      quantity: 1,
      unit_price: finalUnitPrice,
      discount: 0,
      type: isService ? 'service' : 'product',
      sku: product.sku || product.code_aux || product.code || '',
      code_aux: product.code_aux || '',
    })
  }
  nextTick(() => {
    productSearch.value = null
  })
}

watch(() => workOrder.value.vehicle_id, newVal => {
  if (isLoading.value) return // Ignorar durante la carga inicial

  if (newVal && !workOrder.value.client_id) {
    const selectedVeh = vehicles.value.find(v => v.id === newVal)
    if (selectedVeh && selectedVeh.client_id) {
      workOrder.value.client_id = selectedVeh.client_id
    }
  }
})

onMounted(() => {
  loadInitialData()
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
          <VAvatar color="primary" variant="tonal" rounded="lg" size="44" class="elevation-1">
            <VIcon icon="ri-draft-line" size="24" />
          </VAvatar>
          <div>
            <div class="d-flex align-center gap-2 flex-wrap">
              <h1 class="text-h6 font-weight-bold text-high-emphasis mb-0 operations-page-title">
                Editar Orden de Trabajo
              </h1>
              <VChip v-if="workOrder.number" color="primary" size="small" variant="tonal"
                class="font-weight-black font-mono">
                #{{ workOrder.number }}
              </VChip>
              <VChip v-if="originalStatus" :color="originalStatus === 'draft' ? 'warning' : 'info'" size="small"
                variant="tonal" class="font-weight-bold">
                {{ originalStatus === 'draft' ? 'Borrador' : originalStatus.toUpperCase() }}
              </VChip>
            </div>
            <p class="text-body-2 text-medium-emphasis mb-0 mt-0 operations-page-subtitle">
              Modifica la información de la orden de trabajo
            </p>
          </div>
        </div>

        <div class="d-flex align-center justify-end gap-2 flex-wrap ms-auto">
          <VBtn variant="text" color="info" class="text-capitalize font-weight-medium px-2" @click="cancel">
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
    <VForm v-else ref="formRef" @submit.prevent>
      <VRow>
        <!-- Columna Izquierda (8 cols): Cliente, Vehículo y Productos/Servicios -->
        <VCol cols="12" lg="8">
          <!-- Tarjeta 1: Información del Cliente y Vehículo -->
          <VCard class="rounded-xl border-light elevation-1 mb-6 overflow-hidden">
            <VCardItem class="bg-white py-3 px-4 border-b">
              <template #title>
                <div class="d-flex align-center gap-3">
                  <VAvatar size="36" color="primary" variant="tonal" class="rounded-lg">
                    <VIcon icon="ri-car-line" size="20" />
                  </VAvatar>
                  <div>
                    <h3 class="text-subtitle-1 font-weight-bold text-slate-900 mb-0">
                      Información del Cliente y Vehículo
                    </h3>
                    <p class="text-caption text-medium-emphasis mb-0">
                      Selecciona el cliente y el vehículo para la orden
                    </p>
                  </div>
                </div>
              </template>
            </VCardItem>

            <VCardText class="pa-4 pa-sm-5 bg-white">
              <VRow>
                <!-- Número de Orden -->
                <VCol cols="12" sm="6">
                  <VTextField v-model="workOrder.number" label="Número de Orden *" prepend-inner-icon="ri-hashtag"
                    variant="outlined" density="comfortable" hide-details="auto" color="primary"
                    :rules="[(v) => !!v || 'Número de orden es requerido']" :loading="isLoading" />
                </VCol>

                <!-- Fecha -->
                <VCol cols="12" sm="6">
                  <VTextField v-model="workOrder.date" type="date" label="Fecha *" prepend-inner-icon="ri-calendar-line"
                    variant="outlined" density="comfortable" hide-details="auto" color="primary"
                    :rules="[(v) => !!v || 'Fecha es requerida']" />
                </VCol>

                <!-- Cliente -->
                <VCol cols="12" sm="6">
                  <VSearch v-model="selectedClient" :return-object="true" endpoint="clients/search"
                    item-title="full_name" label="Cliente *" icon="ri-user-line" :initial-item="selectedClient"
                    :rules="[(v) => !!workOrder.client_id || 'Cliente es requerido']">
                    <template #item="{ props, item }">
                      <VListItem v-bind="props" :title="item.raw.full_name || item.raw.name">
                        <VListItemSubtitle v-if="item.raw.n_document" class="mt-1 text-grey">
                          Documento: {{ item.raw.n_document }}
                        </VListItemSubtitle>
                      </VListItem>
                    </template>
                    <template #append>
                      <VBtn icon size="small" variant="tonal" color="primary" rounded="circle"
                        class="btn-circle-add rounded-circle" style="border-radius: 50% !important;" type="button">
                        <VIcon icon="ri-add-line" />
                        <VMenu activator="parent">
                          <VList density="compact" class="rounded-lg elevation-4 border">
                            <VListItem prepend-icon="ri-user-line" title="Cliente Final"
                              @click="showClientDialog = true" />
                            <VListItem prepend-icon="ri-building-line" title="Cliente Empresa"
                              @click="showCompanyDialog = true" />
                          </VList>
                        </VMenu>
                      </VBtn>
                    </template>
                  </VSearch>
                </VCol>

                <!-- Vehículo -->
                <VCol cols="12" sm="6">
                  <div style="text-transform: capitalize;">
                    <VSearch v-model="selectedVehicle" :return-object="true" endpoint="vehicles/search"
                      item-title="license_plate" label="Vehículo (Opcional)" icon="ri-car-line"
                      :initial-item="selectedVehicle">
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
                      <template #append>
                        <VBtn icon size="small" variant="tonal" color="primary" rounded="circle"
                          class="btn-circle-add rounded-circle" style="border-radius: 50% !important;" type="button"
                          @click="showVehicleDialog = true">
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
                    <div v-if="selectedClient"
                      class="rounded-xl border bg-slate-50 pa-3 h-100 d-flex align-center gap-3">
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
                        <div
                          class="d-flex align-center gap-x-3 gap-y-0.5 mt-0.5 text-caption text-medium-emphasis flex-wrap">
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
                    <!-- Caso 1: Vehículo seleccionado -->
                    <div v-if="selectedVehicle"
                      class="rounded-xl border bg-slate-50 pa-3 h-100 d-flex align-center gap-3">
                      <VAvatar color="secondary" variant="tonal" size="38" class="rounded-lg flex-shrink-0">
                        <VIcon icon="ri-car-line" size="20" color="secondary" />
                      </VAvatar>
                      <div class="d-flex flex-column flex-grow-1 overflow-hidden min-w-0">
                        <div class="d-flex align-center gap-2 flex-wrap">
                          <span class="font-mono font-weight-bold text-slate-800 text-body-2">
                            {{ selectedVehicle.formatted_plate || selectedVehicle.license_plate }}
                          </span>
                          <span
                            v-if="selectedVehicle.year && !getVehicleBrandModel(selectedVehicle).includes(selectedVehicle.year)"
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

                        <!-- Dueño diferente del cliente asignado -->
                        <div v-if="isVehicleOwnerDifferentFromClient"
                          class="d-flex align-center justify-space-between gap-2 mt-1 px-2 py-0.5 rounded border border-warning bg-amber-50">
                          <span class="text-caption text-amber-900 text-truncate" style="font-size: 0.75rem;">
                            <VIcon icon="ri-user-shared-line" size="13" color="warning" class="me-1" />
                            Dueño: <strong>{{ getVehicleOwnerName || 'Otro cliente' }}</strong>
                          </span>
                          <VBtn size="x-small" variant="text" color="warning" density="compact"
                            class="font-weight-bold text-none px-1" @click="setClientToVehicleOwner">
                            Asignar
                          </VBtn>
                        </div>
                      </div>
                    </div>

                    <!-- Caso 2: Sin vehículo seleccionado, mostrar vehículos registrados del cliente -->
                    <div v-else-if="clientVehicles.length > 0"
                      class="rounded-xl border bg-slate-50 pa-3 h-100 d-flex flex-column justify-center gap-2"
                      style="border-color: rgba(var(--v-theme-primary), 0.25) !important;">
                      <div class="d-flex align-center justify-space-between gap-2">
                        <div class="d-flex align-center gap-1.5 text-caption font-weight-bold text-primary min-w-0">
                          <VIcon icon="ri-lightbulb-line" size="15" color="primary" class="flex-shrink-0" />
                          <span class="text-truncate">{{ clientVehicles.length === 1
                            ? 'Vehículo registrado del cliente: ' : 'Vehículos registrados del cliente: ' }}</span>
                        </div>
                        <div class="d-flex align-center gap-0.5 flex-shrink-0">
                          <VBtn v-if="clientVehicles.length === 1" size="x-small" variant="text" color="primary"
                            density="compact" class="text-none font-weight-semibold px-1.5"
                            style="min-width: auto; font-size: 0.75rem; letter-spacing: 0;"
                            @click="selectSuggestedVehicle(clientVehicles[0])">
                            Asignar
                          </VBtn>
                          <VBtn v-else size="x-small" variant="text" color="primary" density="compact"
                            prepend-icon="ri-list-check" class="text-none font-weight-semibold px-1.5"
                            style="min-width: auto; font-size: 0.75rem; letter-spacing: 0;"
                            @click="showVehicleSuggestionDialog = true">
                            Ver lista ({{ clientVehicles.length }})
                          </VBtn>
                          <VBtn icon="ri-close-line" size="x-small" variant="text" color="secondary" density="compact"
                            title="Cerrar sugerencia" @click="dismissSuggestedVehicle()" />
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
                      Kilometraje, combustible y técnicos asignados
                    </p>
                  </div>
                </div>
              </template>
            </VCardItem>

            <VCardText class="pa-4 pa-sm-5 bg-white">
              <VRow>
                <!-- Kilometraje -->
                <VCol cols="12" sm="4">
                  <label class="text-caption font-weight-bold text-slate-800 mb-1 d-block">Kilometraje</label>
                  <VTextField v-model.number="workOrder.mileage" type="number" placeholder="Ej: 45000"
                    prepend-inner-icon="ri-speed-line" variant="outlined" density="comfortable" hide-details="auto"
                    color="primary" />
                </VCol>

                <!-- Nivel de Combustible -->
                <VCol cols="12" sm="4">
                  <label class="text-caption font-weight-bold text-slate-800 mb-1 d-block">Nivel de Combustible</label>
                  <VSelect v-model="workOrder.fuel_level" :items="fuelLevels" placeholder="Seleccionar nivel"
                    prepend-inner-icon="ri-gas-station-line" variant="outlined" density="comfortable"
                    hide-details="auto" color="primary" clearable />
                </VCol>

                <!-- Técnicos Asignados -->
                <VCol cols="12" sm="4">
                  <label class="text-caption font-weight-bold text-slate-800 mb-1 d-block">Técnicos (máximo 2)</label>
                  <VAutocomplete v-model="workOrder.technicians" :items="employees"
                    :item-title="(item) => `${item.first_name} ${item.last_name} - ${item.position || ''}`"
                    item-value="id" placeholder="Seleccionar técnicos..." prepend-inner-icon="ri-user-settings-line"
                    variant="outlined" density="comfortable" hide-details="auto" color="primary" clearable
                    :loading="isLoading" multiple chips :rules="[(v) => !v || v.length <= 2 || 'Máximo 2 técnicos']"
                    class="fix-notch-bug">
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
                        Agrega los items a la orden de trabajo
                      </p>
                    </div>
                  </div>
                  <div class="d-flex gap-2">
                    <VBtn size="small" color="primary" variant="flat" prepend-icon="ri-box-3-line"
                      class="font-weight-semibold" @click="addTemporaryProduct">
                      Producto Temporal
                    </VBtn>
                    <VBtn size="small" color="info" variant="flat" prepend-icon="ri-tools-line"
                      class="font-weight-semibold" @click="showAddServiceDialog = true">
                      Servicio Express
                    </VBtn>
                  </div>
                </div>
              </template>
            </VCardItem>

            <VCardText class="pa-4 pa-sm-5 bg-white">
              <!-- Cuadro de búsqueda de productos -->
              <div class="mb-4">
                <VSearch v-model="productSearch" endpoint="products/search" item-title="description"
                  :return-object="true" label="Buscar y agregar producto por nombre, código o SKU..."
                  icon="ri-search-line" class="mb-0" hide-details @change="addProductFromSearch">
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
                        Código/SKU: {{ item.raw.code_aux || item.raw.sku }}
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
              <div v-if="workOrder.items.length > 0" class="rounded-xl border overflow-hidden">
                <VTable class="custom-items-table w-100">
                  <thead>
                    <tr class="bg-slate-50 text-caption font-weight-bold">
                      <th class="text-left font-weight-bold text-slate-700">
                        Ítem / Descripción
                      </th>
                      <th class="text-center font-weight-bold text-slate-700" style="width: 95px;">
                        Cant.
                      </th>
                      <th class="text-center font-weight-bold text-slate-700" style="width: 95px;">
                        P. Unit.
                      </th>
                      <th class="text-center font-weight-bold text-slate-700" style="width: 85px;">
                        Desc.
                      </th>
                      <th class="text-center font-weight-bold text-slate-700" style="width: 90px;">
                        Subtotal
                      </th>
                      <th class="text-center font-weight-bold text-slate-700" style="width: 44px;" />
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="(item, index) in workOrder.items" :key="index" class="hover-row">
                      <td class="py-2">
                        <div class="d-flex align-center gap-2.5">
                          <VAvatar size="24" :color="item.type === 'service' ? 'info' : 'primary'" variant="tonal"
                            class="rounded-md flex-shrink-0">
                            <VIcon :icon="item.type === 'service' ? 'ri-tools-line' : 'ri-box-3-line'" size="13" />
                          </VAvatar>
                          <div class="flex-grow-1 min-w-0">
                            <input v-model="item.description" type="text" placeholder="Descripción del ítem..."
                              class="wo-item-desc-input font-weight-bold text-slate-900">
                            <div class="text-caption text-medium-emphasis mt-0.5 d-flex align-center flex-wrap gap-1.5">
                              <!-- Código / SKU en Primer Lugar -->
                              <span v-if="getItemCode(item)"
                                class="font-mono font-weight-bold text-slate-800 px-1.5 py-0.5 rounded bg-slate-100 border border-slate-300 d-inline-flex align-center"
                                style="font-size: 0.68rem; line-height: 1.2;">
                                <VIcon icon="ri-barcode-line" size="12" class="me-1 text-slate-500" />
                                {{ getItemCode(item) }}
                              </span>

                              <!-- Tipo de Item (Servicio / Producto) -->
                              <span class="text-uppercase font-weight-bold"
                                :class="item.type === 'service' ? 'text-info' : 'text-secondary'"
                                style="font-size: 0.65rem;">
                                {{ item.type === 'service' ? 'Servicio' : 'Producto' }}
                              </span>

                              <!-- Stock si es producto (clic en lápiz para ajuste rápido) -->
                              <span v-if="item.type === 'product'" class="stock-tag cursor-pointer"
                                :class="{ 'stock-low stock-insufficient-pill': item.quantity > getProductStock(item.product_id, item) || getProductStock(item.product_id, item) <= 0 }"
                                title="Clic para ajustar stock del producto"
                                @click.stop="item.product_id ? openQuickStockDialog(item.product_id, item, item.quantity) : null">
                                <VIcon icon="ri-stack-line" size="11" class="mr-0.5" />
                                <template v-if="getProductStock(item.product_id, item) <= 0">
                                  Sin stock (0)
                                </template>
                                <template v-else-if="item.quantity > getProductStock(item.product_id, item)">
                                  Sin stock suficiente (disp: {{ getProductStock(item.product_id, item) }})
                                </template>
                                <template v-else>
                                  {{ getProductStock(item.product_id, item) }} stock
                                </template>
                                <VIcon v-if="item.product_id" icon="ri-edit-line" size="11" class="ms-1" />
                              </span>
                            </div>
                          </div>
                        </div>
                      </td>
                      <td class="text-center py-2">
                        <div class="wo-qty-box">
                          <button type="button" class="wo-qty-btn" :disabled="item.quantity <= 1"
                            @click="item.quantity--">
                            <VIcon icon="ri-subtract-line" size="13" />
                          </button>
                          <input v-model.number="item.quantity" type="number" min="1" max="999"
                            class="wo-qty-val font-mono" :max="getWorkOrderItemMaxInputQty(item)"
                            @input="onWorkOrderItemQtyInput(item)"
                            @blur="onWorkOrderItemQtyBlur(item)">
                          <button type="button" class="wo-qty-btn"
                            :disabled="item.quantity >= 999 || isWorkOrderItemAtStockLimit(item)"
                            @click="incrementWorkOrderItemQty(item)">
                            <VIcon icon="ri-add-line" size="13" />
                          </button>
                        </div>
                      </td>
                      <td class="text-center py-2">
                        <div class="wo-compact-input-wrap">
                          <span class="wo-currency">$</span>
                          <input v-model.number="item.unit_price" type="number" step="0.01" min="0"
                            class="wo-compact-input font-mono font-weight-bold text-slate-800">
                        </div>
                      </td>
                      <td class="text-center py-2">
                        <div class="wo-compact-input-wrap">
                          <span class="wo-currency">$</span>
                          <input v-model.number="item.discount" type="number" step="0.01" min="0"
                            class="wo-compact-input font-mono font-weight-medium text-error">
                        </div>
                      </td>
                      <td class="text-center py-2">
                        <span class="text-body-2 font-weight-black text-success font-mono">
                          ${{ calculateItemSubtotal(item).toFixed(2) }}
                        </span>
                      </td>
                      <td class="text-center py-2">
                        <VBtn icon="ri-delete-bin-line" size="x-small" color="error" variant="text" class="delete-btn"
                          @click="removeItem(index)" />
                      </td>
                    </tr>
                  </tbody>
                </VTable>
              </div>

              <!-- Estado Vacío -->
              <div v-else class="text-center pa-10 rounded-xl bg-slate-50 border border-dashed transition-all"
                :class="showValidationError && (!workOrder.items || workOrder.items.length === 0) ? 'border-error bg-red-50' : ''">
                <VAvatar
                  :color="showValidationError && (!workOrder.items || workOrder.items.length === 0) ? 'error' : 'primary'"
                  variant="tonal" size="64" class="mb-3">
                  <VIcon
                    :icon="showValidationError && (!workOrder.items || workOrder.items.length === 0) ? 'ri-error-warning-line' : 'ri-shopping-cart-line'"
                    size="32" />
                </VAvatar>
                <div class="text-subtitle-1 font-weight-bold"
                  :class="showValidationError && (!workOrder.items || workOrder.items.length === 0) ? 'text-error' : 'text-slate-900'">
                  {{ showValidationError && (!workOrder.items || workOrder.items.length === 0) ?
                    '¡Debe agregar al menos un producto o servicio!' :
                    'No hay productos o servicios agregados' }}
                </div>
                <div class="text-body-2 text-medium-emphasis mt-1">
                  Usa el buscador para agregar ítems o crea un producto/servicio temporal.
                </div>
              </div>
            </VCardText>
          </VCard>
        </VCol>

        <!-- Columna Derecha (4 cols): Observaciones y Resumen -->
        <VCol cols="12" lg="4">
          <div class="d-flex flex-column gap-6">
            <!-- Tarjeta 4: Observaciones -->
            <VCard class="rounded-xl border-light elevation-1 overflow-hidden">
              <VCardItem class="bg-white py-3 px-4 border-b">
                <template #title>
                  <div class="d-flex align-center gap-3">
                    <VAvatar size="36" color="secondary" variant="tonal" class="rounded-lg">
                      <VIcon icon="ri-file-text-line" size="20" />
                    </VAvatar>
                    <div>
                      <h3 class="text-subtitle-1 font-weight-bold text-slate-900 mb-0">
                        Observaciones
                      </h3>
                      <p class="text-caption text-medium-emphasis mb-0">
                        Notas internas o novedades
                      </p>
                    </div>
                  </div>
                </template>
              </VCardItem>
              <VCardText class="pa-4 bg-white">
                <VTextarea v-model="workOrder.observations" rows="3" variant="outlined" density="comfortable"
                  placeholder="Describe cualquier novedad u observación del vehículo..." hide-details="auto"
                  color="primary" />
              </VCardText>
            </VCard>

            <!-- Tarjeta 5: Resumen Económico y Acciones -->
            <VCard class="rounded-xl border-light elevation-1 overflow-hidden">
              <VCardItem class="bg-white py-3 px-4 border-b">
                <template #title>
                  <div class="d-flex align-center gap-3">
                    <VAvatar size="36" color="primary" variant="tonal" class="rounded-lg">
                      <VIcon icon="ri-money-dollar-circle-line" size="20" />
                    </VAvatar>
                    <div>
                      <h3 class="text-subtitle-1 font-weight-bold text-slate-900 mb-0">
                        Resumen de la Orden
                      </h3>
                      <p class="text-caption text-medium-emphasis mb-0">
                        {{ workOrder.items.length }} {{ workOrder.items.length === 1 ? 'ítem agregado'
                          : 'ítems agregados' }}
                      </p>
                    </div>
                  </div>
                </template>
              </VCardItem>

              <VCardText class="pa-4 bg-white d-flex flex-column gap-3">
                <div class="d-flex justify-space-between align-center">
                  <span class="text-body-2 text-slate-600 font-weight-medium">Items en Orden:</span>
                  <VChip size="small" color="primary" variant="tonal" class="font-weight-bold">
                    {{ workOrder.items.length }} ítems
                  </VChip>
                </div>

                <div class="d-flex justify-space-between align-center pa-3 rounded-xl bg-slate-50 border">
                  <div>
                    <div class="text-caption font-weight-bold text-slate-500 text-uppercase">
                      Total a Pagar
                    </div>
                    <div class="text-h4 font-weight-black text-primary font-mono mt-0.5">
                      ${{ calculateTotal().toFixed(2) }}
                    </div>
                  </div>
                  <VAvatar color="primary" variant="tonal" size="44" class="rounded-xl">
                    <VIcon icon="ri-wallet-3-line" size="24" />
                  </VAvatar>
                </div>
              </VCardText>

              <VDivider />

              <VCardActions class="pa-4 bg-white d-flex flex-column gap-2">
                <VBtn block color="primary" variant="elevated" height="44" prepend-icon="ri-save-3-line"
                  class="rounded-lg font-weight-bold elevation-2 text-none"
                  style="font-size: 0.95rem; letter-spacing: 0.3px;" :loading="isLoading" @click="saveWorkOrder()">
                  {{ originalStatus === 'draft' ? 'Finalizar Orden de Trabajo' : 'Guardar Cambios' }}
                </VBtn>

                <div class="d-flex align-center gap-2 w-100 mt-1" style="gap: 8px;">
                  <!-- <VBtn v-if="originalStatus === 'draft'" color="secondary" variant="tonal" height="38"
                    prepend-icon="ri-draft-line" class="rounded-lg font-weight-semibold text-none" style="flex: 1;"
                    :loading="isLoading" @click="saveDraft">
                    Borrador
                  </VBtn> -->

                  <VBtn v-if="originalStatus === 'draft'" color="info" variant="flat" height="38"
                    prepend-icon="ri-draft-line" class="rounded-lg font-weight-semibold text-none" style="flex: 1;"
                    :loading="isLoading" @click="saveDraft()">
                    Borrador
                  </VBtn>

                  <VBtn color="secondary" variant="outlined" height="38" prepend-icon="ri-close-line"
                    class="rounded-lg font-weight-medium text-none" style="flex: 1;" @click="cancel">
                    Cancelar
                  </VBtn>
                </div>
              </VCardActions>
            </VCard>
          </div>
        </VCol>
      </VRow>
    </VForm>

    <!-- Dialog para agregar cliente -->
    <ClientFinalAddDialog :is-dialog-visible="showClientDialog" @update:is-dialog-visible="showClientDialog = $event"
      @add-client-final="onClientAdded" />

    <!-- Dialog para agregar cliente empresa -->
    <ClientCompanyAddDialog :is-dialog-visible="showCompanyDialog"
      @update:is-dialog-visible="showCompanyDialog = $event" @add-client-company="onCompanyAdded" />

    <!-- Dialog para agregar vehículo -->
    <VehicleAddDialog :is-dialog-visible="showVehicleDialog" :client-selected-id="workOrder.client_id"
      @update:is-dialog-visible="showVehicleDialog = $event" @add-vehicle="onVehicleAdded" />

    <!-- Dialog para agregar servicio express -->
    <AddServiceDialog v-model:isDialogVisible="showAddServiceDialog" @service-added="handleServiceAdded" />

    <!-- Diálogo de Ajuste Rápido de Stock (mismo que en Listado de Productos) -->
    <ProductStockDialog v-if="selectedStockProduct" v-model:isDialogVisible="isQuickStockDialogVisible"
      :product="selectedStockProduct" :required-quantity="stockDialogRequiredQty" @updated="handleQuickStockUpdated" />

    <!-- Confirmación cuando se guarda una orden de trabajo sin vehículo asignado -->
    <VDialog v-model="showNoVehicleConfirmDialog" max-width="460" persistent>
      <VCard class="custom-dialog-card elevation-24">
        <div class="custom-dialog-header-warning">
          <VBtn icon="ri-close-line" variant="text" size="small" class="custom-dialog-close-btn"
            @click="showNoVehicleConfirmDialog = false" />
          <div class="custom-dialog-avatar">
            <VIcon icon="ri-car-line" />
          </div>
          <h3 class="custom-dialog-title">
            Orden sin Vehículo
          </h3>
          <p class="custom-dialog-subtitle">
            Confirmación antes de continuar
          </p>
        </div>

        <VCardText class="pa-5 text-center">
          <p class="text-body-1 font-weight-semibold text-high-emphasis mb-2">
            ¿Está seguro que desea generar la orden sin un vehículo?
          </p>
          <p class="text-caption text-medium-emphasis mb-0">
            No se ha seleccionado ningún vehículo para esta orden de trabajo. Si deseas vincular uno, presiona Cancelar
            para
            seleccionarlo o registrarlo.
          </p>
          <VAlert v-if="hasServices" type="warning" variant="tonal" density="compact"
            class="mt-3 text-left text-caption">
            Esta orden incluye servicios. Puedes continuar sin vehículo si lo deseas, o cancelar para asociar el
            vehículo
            atendido.
          </VAlert>
        </VCardText>

        <VDivider />
        <VCardActions class="pa-4 d-flex justify-end align-center gap-3 bg-surface">
          <VBtn variant="outlined" color="secondary" prepend-icon="ri-close-line"
            class="rounded-lg px-5 font-weight-medium" height="40" @click="showNoVehicleConfirmDialog = false">
            Cancelar
          </VBtn>
          <VBtn color="primary" variant="elevated" prepend-icon="ri-check-line" class="rounded-lg px-6 font-weight-bold"
            height="40" @click="confirmProceedWithoutVehicle">
            Sí, continuar sin vehículo
          </VBtn>
        </VCardActions>
      </VCard>
    </VDialog>

    <!-- Diálogo para escoger vehículo cuando el cliente tiene múltiples vehículos -->
    <VDialog v-model="showVehicleSuggestionDialog" max-width="580" scrollable>
      <VCard class="custom-dialog-card rounded-xl overflow-hidden">
        <!-- Cabecera limpia acorde al sistema -->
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
                Selecciona el vehículo que ingresa al taller
              </p>
            </div>
          </div>
          <VBtn icon="ri-close-line" variant="text" size="small" color="secondary"
            @click="showVehicleSuggestionDialog = false" />
        </div>

        <VDivider />

        <VCardText class="pa-5 bg-white" style="max-height: 440px;">
          <!-- Resumen del Cliente -->
          <div v-if="selectedClient" class="mb-4 pa-3 rounded-lg border d-flex align-center justify-space-between gap-3"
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

          <!-- Listado simétrico de vehículos -->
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
                  <div v-if="veh.year || veh.color"
                    class="d-flex align-center gap-1.5 mt-0.5 text-caption text-medium-emphasis"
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
          <VBtn variant="flat" color="primary" size="small" prepend-icon="ri-add-line"
            class="rounded-lg font-weight-semibold text-none px-3"
            @click="showVehicleSuggestionDialog = false; showVehicleDialog = true">
            Registrar Nuevo Vehículo
          </VBtn>
          <VBtn variant="flat" color="secondary" size="small" class="rounded-lg font-weight-medium text-none px-4"
            @click="showVehicleSuggestionDialog = false">
            Continuar sin vehículo
          </VBtn>
        </VCardActions>
      </VCard>
    </VDialog>
  </div>
</template>

<style scoped>
.wo-vehicle-option-row {
  border-color: #e2e8f0 !important;
  transition: border-color 0.15s ease, background-color 0.15s ease;
}

.wo-vehicle-option-row:hover {
  border-color: rgb(var(--v-theme-primary)) !important;
  background-color: rgba(var(--v-theme-primary), 0.03) !important;
}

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
</style>
