<script setup>
import { ref, onMounted, onActivated, watch, nextTick, computed } from 'vue'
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
import { useFormDraft } from '@/composables/useFormDraft'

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
const isSavingDraft = ref(false)
const isSubmitting = ref(false)
const showValidationError = ref(false)
const validationErrorMessage = ref('')

const clients = ref([])
const vehicles = ref([])
const products = ref([])
const employees = ref([])

const workOrder = ref({
  number: '',
  date: new Date(Date.now() - (new Date()).getTimezoneOffset() * 60000).toISOString().split('T')[0],
  client_id: null,
  vehicle_id: null,
  quote_id: null,
  quote_number: null,
  user_id: userId.value,
  mileage: null,
  fuel_level: '',
  observations: '',
  technicians: [],
  items: [],
})

const resetWorkOrder = () => {
  workOrder.value = {
    number: '',
    date: new Date(Date.now() - (new Date()).getTimezoneOffset() * 60000).toISOString().split('T')[0],
    client_id: null,
    vehicle_id: null,
    quote_id: null,
    quote_number: null,
    user_id: userId.value,
    mileage: null,
    fuel_level: '',
    observations: '',
    technicians: [],
    items: [],
  }
}

const { hasDraft, draftTimestamp, clearDraft, discardDraft, restoreDraft, checkHasDraft } = useFormDraft('work_order_add', workOrder, {
  autoRestore: false,
  excludeFields: ['number'],
  clearOnRouteLeave: true,
  resetForm: () => {
    resetWorkOrder()
    selectedClient.value = null
    selectedVehicle.value = null
  },
  isMeaningful: data => {
    return !!(
      data.client_id ||
      (data.items && data.items.length > 0) ||
      (data.observations && data.observations.trim()) ||
      data.vehicle_id ||
      data.quote_id
    )
  },
  validateDraft: draftData => {
    if (draftData?.number && workOrder.value.number) {
      const draftNum = parseInt(String(draftData.number).replace(/\D/g, '')) || 0
      const currentNextNum = parseInt(String(workOrder.value.number).replace(/\D/g, '')) || 0
      if (draftNum > 0 && currentNextNum > 0 && draftNum < currentNextNum) {
        return false
      }
    }
    return true
  },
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
const pendingNoVehicleAction = ref('create') // 'create' | 'draft'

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
const pendingWorkOrderStockAction = ref(null) // { product, mode: 'add' | 'set_qty', targetQty }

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
  const matching = workOrder.value.items.filter(i => Number(i.product_id) === Number(entry.product_id))
  let remaining = Math.floor(entry.available)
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

const getWorkOrderItemMaxInputQty = item => {
  if (!item || !item.product_id || isServiceItem(item)) return 999
  const available = Math.max(0, Math.floor(getProductStock(item.product_id, item)))
  return available + 1
}

const isWorkOrderItemAtStockLimit = item => {
  if (!item || !item.product_id || isServiceItem(item)) return false
  return (Number(item.quantity) || 0) >= getWorkOrderItemMaxInputQty(item)
}

const warnWorkOrderItemStock = (item, qty) => {
  if (!item || !item.product_id || isServiceItem(item)) return
  const available = getProductStock(item.product_id, item)
  if (qty > available) {
    showNotification(`Sin stock suficiente para "${item.description}" (disp: ${available}). Reduce la cantidad o edita el stock con el lápiz.`, 'warning')
  }
}

const incrementWorkOrderItemQty = item => {
  const currentQty = Number(item.quantity) || 0
  const maxQty = getWorkOrderItemMaxInputQty(item)
  if (currentQty >= maxQty) {
    if (!isServiceItem(item) && item.product_id) {
      const available = Math.max(0, Math.floor(getProductStock(item.product_id, item)))
      showNotification(`No hay más stock disponible para "${item.description}" (disp: ${available}). Ajusta el stock con el lápiz para subir más.`, 'warning')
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
      if (targetQty <= newStock) {
        existingItem.quantity = targetQty
        existingItem.stock = newStock
      }
    } else if (pending.mode === 'add' && !existingItem) {
      addProductFromSearch({ ...pending.product, ...updatedProduct, stock: newStock })
    }
  }
}
const productSearch = ref(null)

const isNextNumberLoading = ref(false)

const fetchNextWorkOrderNumber = async (force = false) => {
  if (!force && route.query.quote_id && workOrder.value.number) return

  isNextNumberLoading.value = true
  try {
    const nextNumberRes = await $api('work-orders/next-number')
    const nextSeq = nextNumberRes?.data || nextNumberRes?.number || nextNumberRes
    if (typeof nextSeq === 'string' && nextSeq.trim()) {
      workOrder.value.number = nextSeq.trim()
    } else if (typeof nextSeq === 'number') {
      workOrder.value.number = String(nextSeq).padStart(9, '0')
    } else if (!workOrder.value.number) {
      workOrder.value.number = '000000001'
    }
    console.log('[work-orders/add] Número de OT asignado automáticamente:', workOrder.value.number)
  } catch (err) {
    console.warn('Error loading next work order number:', err)
  } finally {
    isNextNumberLoading.value = false
  }
}

const loadInitialData = async () => {
  isLoading.value = true
  try {
    getUserId()
    workOrder.value.user_id = userId.value

    const [employeesRes, productsRes] = await Promise.all([
      $api('employees', { params: { per_page: 1000 } }).catch(err => {
        console.warn('Error loading employees:', err)

        return { data: [] }
      }),
      $api('products', { params: { per_page: 1000 } }).catch(err => {
        console.warn('Error loading products:', err)

        return { data: [] }
      }),
      fetchNextWorkOrderNumber(),
    ])

    employees.value = Array.isArray(employeesRes?.employees) ? employeesRes.employees :
      Array.isArray(employeesRes?.data) ? employeesRes.data : []

    const rawProducts = Array.isArray(productsRes?.products) ? productsRes.products :
      (Array.isArray(productsRes?.data) ? productsRes.data : (Array.isArray(productsRes) ? productsRes : []))

    products.value = rawProducts.map(p => ({
      ...p,
      searchText: `${p.sku || ''} ${p.code || ''} ${p.name || ''} ${p.description || ''}`.toLowerCase(),
      displayTitle: p.description || p.name || '',
    }))

    // Validar si el borrador pertenece a una orden ya guardada en el sistema
    if (!route.query.quote_id) {
      const isValid = checkHasDraft(draftData => {
        if (!draftData) return false
        if (draftData.number) {
          const draftNum = parseInt(String(draftData.number).replace(/\D/g, '')) || 0
          const currentNextNum = parseInt(String(workOrder.value.number).replace(/\D/g, '')) || 0
          if (draftNum > 0 && currentNextNum > 0 && draftNum < currentNextNum) {
            console.log(`[work-orders/add] Borrador descartado: La orden #${draftData.number} ya fue guardada en el sistema.`)
            return false
          }
        }
        return true
      })

      if (isValid) {
        const freshNumber = workOrder.value.number
        restoreDraft()
        // Aseguramos que el número de la nueva OT sea siempre el fresco
        workOrder.value.number = freshNumber
      }
    }

    console.log('Employees loaded:', employees.value.length, 'Next OT Number:', workOrder.value.number)
  } catch (error) {
    console.error('Error al cargar datos:', error)
    showNotification('Error al cargar datos iniciales', 'error')
  } finally {
    isLoading.value = false
  }
}

const validateForm = async () => {
  showValidationError.value = true

  let isFormRefValid = true
  let firstFormError = ''
  if (formRef.value) {
    const { valid, errors } = await formRef.value.validate()
    if (!valid) {
      isFormRefValid = false
      firstFormError = errors?.[0]?.errorMessages?.[0] || ''
    }
  }

  if (!workOrder.value.number || !String(workOrder.value.number).trim()) {
    validationErrorMessage.value = 'El número de orden es requerido'
    showNotification('El número de orden es requerido', 'warning')
    return false
  }

  if (!workOrder.value.date) {
    validationErrorMessage.value = 'La fecha de la orden es requerida'
    showNotification('La fecha de la orden es requerida', 'warning')
    return false
  }

  if (!workOrder.value.client_id || !selectedClient.value) {
    validationErrorMessage.value = 'Debe seleccionar un cliente obligatorio'
    showNotification('Debe seleccionar un cliente obligatorio', 'warning')
    return false
  }

  // Validar que haya al menos un producto o servicio
  if (!workOrder.value.items || workOrder.value.items.length === 0) {
    validationErrorMessage.value = 'Debe agregar al menos un producto o servicio a la orden de trabajo.'
    showNotification('Debe agregar al menos un producto o servicio a la orden de trabajo', 'warning')
    return false
  }

  // Validar cantidades y precios en items
  for (let i = 0; i < workOrder.value.items.length; i++) {
    const item = workOrder.value.items[i]
    if (!item.quantity || item.quantity <= 0) {
      validationErrorMessage.value = `La cantidad del ítem #${i + 1} debe ser mayor a 0`
      showNotification(`La cantidad del ítem #${i + 1} debe ser mayor a 0`, 'warning')
      return false
    }
    if (item.unit_price === null || item.unit_price === undefined || item.unit_price < 0) {
      validationErrorMessage.value = `El precio del ítem #${i + 1} no puede ser negativo`
      showNotification(`El precio del ítem #${i + 1} no puede ser negativo`, 'warning')
      return false
    }
  }

  if (!isFormRefValid) {
    const msg = firstFormError || 'Por favor, complete todos los campos obligatorios marcados con *'
    validationErrorMessage.value = msg
    showNotification(msg, 'warning')
    return false
  }

  return true
}


const saveWorkOrder = async (bypassNoVehicleConfirm = false) => {
  if (!(await validateForm())) {
    console.log('Error de validación')

    return
  }

  if (insufficientStockItems.value.length > 0) {
    const first = insufficientStockItems.value[0]
    showValidationError.value = true
    validationErrorMessage.value = first.available <= 0
      ? `No se puede generar la orden: "${first.name}" tiene stock 0 (agotado). Modifica el stock con el lápiz o quítalo.`
      : `No se puede generar la orden: stock insuficiente para "${first.name}" (disponibles: ${first.available}, solicitadas: ${first.requested}, faltan ${first.missing}).`
    showNotification(validationErrorMessage.value, 'warning')

    return
  }

  // Confirmar explícitamente si se genera la orden sin un vehículo asociado
  if (bypassNoVehicleConfirm !== true && (!workOrder.value.vehicle_id || !selectedVehicle.value)) {
    pendingNoVehicleAction.value = 'create'
    showNoVehicleConfirmDialog.value = true

    return
  }

  isSubmitting.value = true

  // Clonar el objeto y eliminar 'number' para que el backend lo genere fresco
  // y evitar el error de "The number has already been taken" por concurrencia.
  const payload = { ...workOrder.value }

  delete payload.number

  try {
    const response = await $api('work-orders', {
      method: 'POST',
      body: payload,
    })

    const createdNumber = response?.data?.number || response?.workOrder?.number || workOrder.value.number
    if (workOrder.value.quote_number || workOrder.value.quote_id) {
      showNotification(`¡Orden de Trabajo #${createdNumber} creada exitosamente! La cotización #${workOrder.value.quote_number || workOrder.value.quote_id} ha sido sellada y atendida.`, 'success')
    } else {
      showNotification('Orden de trabajo creada exitosamente', 'success')
    }
    clearDraft()
    resetWorkOrder()
    selectedClient.value = null
    selectedVehicle.value = null
    showValidationError.value = false
    router.push('/work-orders')
  } catch (error) {
    console.error('Error al crear orden de trabajo:', error)

    // ofetch usa error.data para la respuesta JSON
    const errorData = error.data || (error.response && error.response._data)

    if (errorData) {
      if (errorData.error === 'stock_insufficient' || errorData.error === 'discount_exceeded') {
        showNotification(errorData.message, 'error')
      } else {
        showNotification(errorData.message || 'Error al crear la orden de trabajo', 'error')
      }
    } else {
      showNotification('Error al crear la orden de trabajo', 'error')
    }
  } finally {
    isSubmitting.value = false
  }
}

const saveDraft = async (bypassNoVehicleConfirm = false) => {
  if (!workOrder.value.client_id) {
    showNotification('Debe seleccionar un cliente para guardar el borrador', 'warning')

    return
  }

  if (!workOrder.value.items || workOrder.value.items.length === 0) {
    validationErrorMessage.value = 'Debe agregar al menos un producto o servicio para guardar el borrador.'
    showValidationError.value = true
    showNotification('Debe agregar al menos un producto o servicio a la orden de trabajo', 'warning')

    return
  }

  if (insufficientStockItems.value.length > 0) {
    const first = insufficientStockItems.value[0]
    showValidationError.value = true
    validationErrorMessage.value = first.available <= 0
      ? `No se puede guardar borrador: "${first.name}" tiene stock 0 (agotado).`
      : `No se puede guardar borrador: stock insuficiente para "${first.name}" (disponibles: ${first.available}, solicitadas: ${first.requested}, faltan ${first.missing}).`
    showNotification(validationErrorMessage.value, 'warning')

    return
  }

  if (bypassNoVehicleConfirm !== true && (!workOrder.value.vehicle_id || !selectedVehicle.value)) {
    pendingNoVehicleAction.value = 'draft'
    showNoVehicleConfirmDialog.value = true

    return
  }

  isSavingDraft.value = true


  const payload = { ...workOrder.value, is_draft: true }

  delete payload.number

  try {
    const response = await $api('work-orders', {
      method: 'POST',
      body: payload,
    })

    showNotification('Borrador de orden guardado exitosamente', 'success')
    clearDraft()
    resetWorkOrder()
    selectedClient.value = null
    selectedVehicle.value = null
    showValidationError.value = false
    router.push('/work-orders')
  } catch (error) {
    console.error('Error al guardar borrador:', error)

    const errorData = error.data || (error.response && error.response._data)
    if (errorData) {
      showNotification(errorData.message || 'Error al guardar borrador', 'error')
    } else {
      showNotification('Error al guardar borrador', 'error')
    }
  } finally {
    isSavingDraft.value = false
  }
}

const cancel = () => {
  clearDraft()
  resetWorkOrder()
  selectedClient.value = null
  selectedVehicle.value = null
  showValidationError.value = false
  router.push('/work-orders')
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

  return Math.max(0, (quantity * unitPrice) - discount)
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

const addProductFromSearch = product => {
  if (product && !products.value.find(p => p.id === product.id)) {
    products.value.push(product)
  }

  // Determinar si es servicio basado en item_type o categoría
  const isService = Number(product.item_type) === 2 ||
    (product.categorie && product.categorie.title && product.categorie.title.toUpperCase().includes('SERVICIO'))

  const availableStock = Number(product.stock ?? 0)
  const existingItemIndex = workOrder.value.items.findIndex(item => item.product_id === product.id)

  if (!isService) {
    if (existingItemIndex === -1 && availableStock <= 0) {
      showNotification(`El producto "${product.description || product.name}" tiene stock 0 (agotado). No podrás guardar hasta ajustar el stock con el lápiz o quitarlo.`, 'warning')
    } else if (existingItemIndex !== -1) {
      const nextQty = Number(workOrder.value.items[existingItemIndex].quantity) + 1
      if (nextQty > availableStock) {
        const missing = Math.max(1, nextQty - availableStock)
        showNotification(`Stock insuficiente para "${product.description || product.name}": disponibles ${availableStock}, solicitadas ${nextQty} (faltan ${missing}). Reduce la cantidad o edita el stock con el lápiz.`, 'warning')
      }
    }
  }

  const finalUnitPrice = getProductPriceWithTax(product)

  if (existingItemIndex !== -1) {
    const existing = workOrder.value.items[existingItemIndex]
    const maxQty = !isService ? (Math.max(0, Math.floor(availableStock)) + 1) : 999
    if (Number(existing.quantity) >= maxQty) {
      showNotification(`No hay más stock disponible para "${product.description || product.name}" (disp: ${availableStock}). Ajusta el stock con el lápiz para subir más.`, 'warning')
    } else {
      existing.quantity += 1
    }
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

const loadQuoteForOrder = async quoteId => {
  if (!quoteId) return
  try {
    isLoading.value = true

    const quoteRes = await $api(`quotes/${quoteId}`)
    const quote = quoteRes.data || quoteRes

    if (quote) {
      workOrder.value.quote_id = quote.id
      workOrder.value.quote_number = quote.document_number
      workOrder.value.client_id = quote.client_id
      workOrder.value.vehicle_id = quote.vehicle_id
      workOrder.value.user_id = quote.user_id || userId.value
      workOrder.value.mileage = quote.mileage
      workOrder.value.fuel_level = quote.fuel_level || '1/2'
      workOrder.value.observations = quote.observations || ''
      workOrder.value.date = quote.date ? quote.date.split(' ')[0] : workOrder.value.date

      if (quote.technicians && Array.isArray(quote.technicians)) {
        workOrder.value.technicians = quote.technicians.map(t => typeof t === 'object' ? t.id : t)
      }

      if (quote.client) {
        selectedClient.value = quote.client
      } else if (quote.client_id) {
        try {
          const clientRes = await $api(`clients/${quote.client_id}`)

          selectedClient.value = clientRes.client || clientRes.data || clientRes
        } catch (e) {
          console.error('Error al cargar cliente:', e)
        }
      }

      if (quote.vehicle) {
        selectedVehicle.value = quote.vehicle
      } else if (quote.vehicle_id) {
        try {
          const vehicleRes = await $api(`vehicles/${quote.vehicle_id}`)

          selectedVehicle.value = vehicleRes.vehicle || vehicleRes.data || vehicleRes
        } catch (e) {
          console.error('Error al cargar vehículo:', e)
        }
      }

      if (quote.details && quote.details.length > 0) {
        workOrder.value.items = quote.details.map(item => {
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
            unit_price: item.price || item.unit_price || 0,
            discount: item.discount || 0,
            subtotal: item.subtotal,
            type: isService ? 'service' : 'product',
            item_type: isService ? 2 : 1,
            sku: matchedProduct?.sku || matchedProduct?.code || item.sku || '',
            stock: matchedProduct?.stock !== undefined ? matchedProduct.stock : item.stock,
            product: matchedProduct || null,
          }
        })
      }

      showNotification(`Cotización #${quote.document_number} cargada para crear Orden de Trabajo`, 'success')
    }
  } catch (e) {
    console.error('Error al cargar cotización para OT:', e)
    showNotification('Error al cargar la cotización seleccionada', 'error')
  } finally {
    isLoading.value = false
  }
}

onMounted(async () => {
  await loadInitialData()

  if (route.query.quote_id) {
    await loadQuoteForOrder(route.query.quote_id)
  }
})

onActivated(async () => {
  getUserId()
  workOrder.value.user_id = userId.value

  const quoteId = route.query.quote_id
  if (quoteId) {
    if (workOrder.value.quote_id !== Number(quoteId) && workOrder.value.quote_id !== String(quoteId)) {
      await loadQuoteForOrder(quoteId)
    }
  } else {
    // Si no es conversión de cotización, refrescar siempre el número consecutivo de la orden
    await fetchNextWorkOrderNumber()
  }
})
</script>

<template>
  <div class="pa-4 pa-sm-6 work-orders-create-page position-relative">
    <!-- Header Principal Sticky -->
    <VCard class="mb-6 rounded-xl border-light pa-3 pa-sm-4 elevation-1 sticky-header">
      <div class="d-flex align-center justify-space-between flex-wrap gap-4">
        <div class="d-flex align-center gap-3">
          <VAvatar color="primary" variant="tonal" rounded="lg" size="44" class="elevation-1">
            <VIcon icon="ri-draft-line" size="24" />
          </VAvatar>
          <div>
            <h1 class="text-h6 font-weight-bold text-high-emphasis mb-0 operations-page-title">
              Nueva Orden de Trabajo
            </h1>
            <p class="text-body-2 text-medium-emphasis mb-0 mt-0 operations-page-subtitle">
              Completa la información para crear una orden de trabajo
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

    <!-- Banner de Conversión desde Cotización -->
    <VCard v-if="workOrder.quote_number || workOrder.quote_id" class="mb-6 rounded-xl border elevation-0 pa-4"
      style="background: linear-gradient(135deg, rgba(var(--v-theme-primary), 0.08) 0%, rgba(var(--v-theme-surface), 1) 100%); border-color: rgba(var(--v-theme-primary), 0.35) !important;">
      <div class="d-flex align-center justify-space-between flex-wrap gap-3">
        <div class="d-flex align-center gap-3">
          <VAvatar color="primary" variant="tonal" rounded="lg" size="40">
            <VIcon icon="ri-file-shield-2-line" size="22" />
          </VAvatar>
          <div>
            <div class="text-subtitle-2 font-weight-bold text-primary mb-0.5 d-flex align-center gap-2">
              <span>⚡ Generando Orden de Trabajo desde Cotización #{{ workOrder.quote_number || workOrder.quote_id
              }}</span>
              <VChip size="x-small" color="primary" variant="elevated" class="font-weight-bold">
                EN CONVERSIÓN
              </VChip>
            </div>
            <p class="text-caption text-medium-emphasis mb-0">
              Los datos del cliente, vehículo, repuestos y servicios han sido precargados. Al guardar esta Orden de
              Trabajo, la cotización quedará automáticamente <strong>sellada y atendida</strong>.
            </p>
          </div>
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
                    :rules="[(v) => !!v || 'Número de orden es requerido']" :loading="isLoading || isNextNumberLoading"
                    :error="showValidationError && (!workOrder.number || !String(workOrder.number).trim())"
                    :error-messages="showValidationError && (!workOrder.number || !String(workOrder.number).trim()) ? ['Número de orden es requerido'] : []"
                    append-inner-icon="ri-refresh-line" @click:append-inner="fetchNextWorkOrderNumber(true)" />
                </VCol>

                <!-- Fecha -->
                <VCol cols="12" sm="6">
                  <VTextField v-model="workOrder.date" type="date" label="Fecha *" prepend-inner-icon="ri-calendar-line"
                    variant="outlined" density="comfortable" hide-details="auto" color="primary"
                    :rules="[(v) => !!v || 'Fecha es requerida']" :error="showValidationError && !workOrder.date"
                    :error-messages="showValidationError && !workOrder.date ? ['Fecha es requerida'] : []" />
                </VCol>

                <!-- Cliente -->
                <VCol cols="12" sm="6">
                  <VSearch v-model="selectedClient" :return-object="true" endpoint="clients/search"
                    item-title="full_name" label="Cliente *" icon="ri-user-line" :initial-item="selectedClient"
                    :rules="[(v) => !!v || !!workOrder.client_id || 'Cliente es requerido']"
                    :error="showValidationError && (!selectedClient || !workOrder.client_id)"
                    :error-messages="showValidationError && (!selectedClient || !workOrder.client_id) ? ['Cliente es requerido'] : []">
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
                      item-title="license_plate"
                      :label="hasServices ? 'Vehículo (Recomendado para servicios)' : 'Vehículo (Opcional)'"
                      icon="ri-car-line" :initial-item="selectedVehicle">

                      <template #item="{ props, item }">
                        <!-- Agregamos border-b para la línea separadora entre cada vehículo -->
                        <VListItem v-bind="props" class="border-b py-2">
                          <!-- Título principal: Placa -->
                          <VListItemTitle class="font-weight-bold text-body-1">
                            {{ item.raw.plate || item.raw.placa }}
                          </VListItemTitle>

                          <!-- Subtítulo: Marca, Color y Propietario en líneas separadas -->
                          <VListItemSubtitle class="text-wrap mt-1">
                            <!-- Línea 1: Marca y Color -->
                            <div class="text-caption text-medium-emphasis">
                              <span>
                                {{ getBrandNameById(item.raw.brand?.name || item.raw.brand || item.raw.brand_id) }}
                                {{ item.raw.model || '' }}
                              </span>
                              <span v-if="item.raw.color" class="ms-1">
                                • Color: {{ item.raw.color }}
                              </span>
                            </div>

                            <!-- Línea 2: Propietario justo ABAJO -->
                            <div v-if="item.raw.client"
                              class="text-primary font-weight-medium text-caption mt-1 d-block">
                              • Propietario: {{ item.raw.client.full_name || (item.raw.client.name + ' ' +
                                (item.raw.client.surname || '')) }}
                            </div>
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
                            ? 'Vehículo registrado delcliente: ' : 'Vehículos registrados del cliente:' }}</span>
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
                    <!-- <VBtn size="small" color="primary" variant="tonal" prepend-icon="ri-box-3-line"
                      class="font-weight-semibold" @click="addTemporaryProduct">
                      Producto Temporal
                    </VBtn> -->

                    <VBtn size="small" color="primary" variant="flat" prepend-icon="ri-draft-line"
                      class="rounded-lg font-weight-semibold text-none" style="flex: 1;" @click="addTemporaryProduct">
                      Producto Temporal
                    </VBtn>

                    <VBtn size="small" color="info" variant="flat" prepend-icon="ri-tools-line"
                      class="rounded-lg font-weight-semibold text-none" @click="showAddServiceDialog = true">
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
                    <tr v-for="(item, index) in workOrder.items" :key="item.id || item.product_id || index"
                      class="hover-row">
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
                              <span class="text-uppercase font-weight-bold cursor-pointer"
                                :class="isServiceItem(item) ? 'text-info' : 'text-secondary'"
                                style="font-size: 0.65rem;" title="Clic para alternar entre Producto y Servicio"
                                @click="toggleItemType(item)">
                                {{ isServiceItem(item) ? 'Servicio' : 'Producto' }}
                              </span>

                              <!-- Stock si es producto (clic en lápiz para ajuste rápido) -->
                              <span v-if="!isServiceItem(item)" class="stock-tag cursor-pointer"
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
                            class="wo-qty-val font-mono"
                            :class="{ 'input-invalid-red': showValidationError && (!item.quantity || item.quantity <= 0) }"
                            :max="getWorkOrderItemMaxInputQty(item)"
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
                        <div class="wo-compact-input-wrap"
                          :class="{ 'wrap-invalid-red': showValidationError && (item.unit_price === null || item.unit_price === undefined || item.unit_price < 0) }">
                          <span class="wo-currency">$</span>
                          <input v-model.number="item.unit_price" type="number" step="0.01" min="0"
                            class="wo-compact-input font-mono font-weight-bold text-slate-800"
                            :class="{ 'input-invalid-red': showValidationError && (item.unit_price === null || item.unit_price === undefined || item.unit_price < 0) }">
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
              <div v-else class="text-center pa-10 rounded-xl transition-all"
                :class="showValidationError && (!workOrder.items || workOrder.items.length === 0) ? 'border-2 border-dashed bg-red-50' : 'bg-slate-50 border border-dashed'"
                :style="showValidationError && (!workOrder.items || workOrder.items.length === 0) ? 'border-color: rgb(var(--v-theme-error)) !important;' : ''">
                <VAvatar
                  :color="showValidationError && (!workOrder.items || workOrder.items.length === 0) ? 'error' : 'primary'"
                  variant="tonal" size="64" class="mb-3">
                  <VIcon
                    :icon="showValidationError && (!workOrder.items || workOrder.items.length === 0) ? 'ri-error-warning-line' : 'ri-shopping-bag-3-line'"
                    size="32" />
                </VAvatar>
                <div class="text-subtitle-1 font-weight-bold"
                  :class="showValidationError && (!workOrder.items || workOrder.items.length === 0) ? 'text-error' : 'text-slate-900'">
                  {{ showValidationError && (!workOrder.items || workOrder.items.length === 0) ?
                    '¡Debe agregar al menos un producto o servicio!' : 'No hay productos o servicios agregados' }}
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
                  style="font-size: 0.95rem; letter-spacing: 0.3px;" :loading="isSubmitting" @click="saveWorkOrder()">
                  Guardar Orden
                </VBtn>

                <div class="d-flex align-center gap-2 w-100 mt-1" style="gap: 8px;">

                  <VBtn color="info" variant="flat" height="38" prepend-icon="ri-draft-line"
                    class="rounded-lg font-weight-semibold text-none" style="flex: 1;" :loading="isSavingDraft"
                    @click="saveDraft()">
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

    <!-- Confirmación cuando se genera una orden de trabajo sin vehículo asignado -->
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
