<script setup>
import { ref, computed, onMounted } from 'vue'
import { $api } from '@/utils/api'
import { useTaxConfig } from '@/composables/useTaxConfig'

const props = defineProps({
  isDialogVisible: {
    type: Boolean,
    required: true,
  },
})

const emit = defineEmits([
  'update:isDialogVisible',
  'serviceAdded',
  'addService',
])

const { taxPercent, calculateBaseFromTotal, calculateTaxFromTotal } = useTaxConfig()

// --- ESTADO ---
const loading = ref(false)
const error = ref('')
const formRef = ref(null)
const categories = ref([])
const defaultCategorieId = ref(null)
const defaultUnitId = ref(null)
const defaultWarehouseId = ref(null)

const notificationShow = ref(false)
const notificationMessage = ref('')
const notificationType = ref('success')

const showNotification = (message, type = 'success') => {
  notificationMessage.value = message
  notificationType.value = type
  notificationShow.value = true
}

const serviceForm = ref({
  description: '',
  price_sale: '',
  is_taxable: true,
})

// --- CÁLCULOS DE PRECIO FINAL Y BASE SIN IVA ---
const inputFinalPrice = computed(() => {
  return parseFloat(serviceForm.value.price_sale) || 0
})

// Base sin IVA calculada a partir del precio final ingresado
// Ej. Si ingresa $10.00 con IVA 15% -> Base sin IVA = $8.70
const calculatedBasePrice = computed(() => {
  return calculateBaseFromTotal(inputFinalPrice.value, serviceForm.value.is_taxable)
})

// Impuesto IVA calculado = Precio Final - Base sin IVA
// Ej. $10.00 - $8.70 = $1.30
const calculatedTaxAmount = computed(() => {
  return calculateTaxFromTotal(inputFinalPrice.value, serviceForm.value.is_taxable)
})

// Total final asegurado con IVA
const calculatedFinalPrice = computed(() => {
  return Number(inputFinalPrice.value.toFixed(2))
})

// --- REGLAS ---
const rules = {
  description: [
    v => !!v || 'La descripción es obligatoria',
    v => (v && v.length >= 3) || 'Mínimo 3 caracteres',
  ],
  price_sale: [
    v => !!v || 'El precio es obligatorio',
    v => !isNaN(parseFloat(v)) && parseFloat(v) >= 0 || 'Debe ser un número positivo',
  ],
}

// --- CARGA INICIAL ---
const loadConfig = async () => {
  try {
    const resp = await $api('products/config', { method: 'GET' })
    if (resp && resp.data) {
      categories.value = resp.data.categories || []

      // Intentar encontrar la categoría "SERVICIOS" o "SERVICIO"
      const serviceCat = categories.value.find(c =>
        c.title?.toUpperCase().includes('SERVICIO') ||
        c.title?.toUpperCase().includes('MANO DE OBRA'),
      )

      if (serviceCat) {
        defaultCategorieId.value = serviceCat.id
      } else if (categories.value.length > 0) {
        defaultCategorieId.value = categories.value[0].id
      }

      const units = resp.data.units || []
      if (units.length > 0) {
        defaultUnitId.value = units[0].id
      } else {
        defaultUnitId.value = null
      }
      const whList = resp.data.warehouses || []
      if (whList.length > 0) {
        defaultWarehouseId.value = whList[0].id
      }
    }
  } catch (err) {
    console.error('Error al cargar la configuración de productos:', err)
  }
}

// --- ACCIONES ---
const resetForm = () => {
  serviceForm.value = {
    description: '',
    price_sale: '',
    is_taxable: true,
  }
  formRef.value?.resetValidation()
}

const closeDialog = () => {
  emit('update:isDialogVisible', false)
  resetForm()
}

const saveService = async () => {
  const { valid } = await formRef.value?.validate()
  if (!valid) return

  loading.value = true
  error.value = ''

  // Generar un SKU único y seguro de manera automática para el servicio
  const randomSuffix = Math.floor(1000 + Math.random() * 9000)
  const autoSku = `SRV-${Date.now().toString().slice(-6)}-${randomSuffix}`

  // El usuario ingresa el precio final con IVA (ej. $10.00).
  // Se almacena en base de datos la base imponible sin IVA (ej. $8.70)
  // para que al calcular impuestos no se duplique ni se altere el IVA.
  const basePrice = calculatedBasePrice.value
  const finalPrice = calculatedFinalPrice.value
  const taxRateVal = serviceForm.value.is_taxable ? (Number(taxPercent.value) || 15) : 0

  const payload = {
    description: serviceForm.value.description.toUpperCase().trim(),
    sku: autoSku,
    product_categorie_id: defaultCategorieId.value || null,
    unit_id: defaultUnitId.value || null,
    price: basePrice,
    price_sale: basePrice,
    purchase_price: 0.00,
    tax_rate: taxRateVal,
    max_discount: 0.00,
    discount_percentage: 0.00,
    stock: 0.00,
    item_type: 2, // Servicio / Mano de Obra
    warehouse_id: defaultWarehouseId.value || null,
    min_stock: 0.00,
    max_stock: 0.00,
    is_taxable: serviceForm.value.is_taxable ? 1 : 2,
    is_gift: 2, // No es regalo
    state: 1, // Activo
    notes: 'REGISTRADO DESDE MODAL EXPRESS DE SERVICIOS',
  }

  try {
    const resp = await $api('products', {
      method: 'POST',
      body: payload,
    })

    // Soportar respuestas con estructura diferente
    const rawProduct = resp.product || resp.data || resp

    // Enriquecer el producto para que los componentes receptores
    // dispongan de inmediato tanto del precio base como del precio final exacto
    const newProduct = {
      ...rawProduct,
      price: basePrice,
      price_sale: basePrice,
      tax_rate: taxRateVal,
      is_taxable: serviceForm.value.is_taxable ? 1 : 2,
      final_price: finalPrice,
      pvp: finalPrice,
      price_with_tax: finalPrice,
    }

    showNotification('Servicio express creado exitosamente', 'success')
    resetForm()

    // Esperar un instante corto para que se muestre la notificación y luego cerrar y emitir
    setTimeout(() => {
      emit('update:isDialogVisible', false)
      emit('serviceAdded', newProduct)
      emit('addService', newProduct)
    }, 400)

  } catch (err) {
    error.value = err.response?._data?.message || 'Error al guardar el servicio'
    showNotification(error.value, 'error')
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  loadConfig()
})
</script>

<template>
  <VDialog
    scrollable
    max-width="550"
    :model-value="props.isDialogVisible"
    persistent
    @update:model-value="closeDialog"
  >
    <VCard class="custom-dialog-card pa-0">
      <!-- Header Banner Primary -->
      <div class="custom-dialog-header-primary">
        <VBtn
          icon="ri-close-line"
          variant="text"
          size="small"
          class="custom-dialog-close-btn"
          @click="closeDialog"
        />
        <div class="custom-dialog-avatar">
          <VIcon icon="ri-tools-line" />
        </div>
        <h3 class="custom-dialog-title">
          Registrar Servicio Express
        </h3>
        <p class="custom-dialog-subtitle">
          Crea rápidamente un nuevo servicio para inyectar en la venta u orden
        </p>
      </div>

      <VCardText class="pa-6 pa-sm-8">
        <VForm
          id="addServiceForm"
          ref="formRef"
          @submit.prevent="saveService"
        >
          <VRow>
            <VCol cols="12">
              <VTextField
                v-model="serviceForm.description"
                label="Descripción del Servicio *"
                placeholder="Ej. CAMBIO DE ACEITE Y FILTRO"
                prepend-inner-icon="ri-tools-line"
                :rules="rules.description"
                variant="outlined"
                density="comfortable"
                required
              />
            </VCol>

            <VCol
              cols="12"
              sm="6"
            >
              <VTextField
                v-model="serviceForm.price_sale"
                label="Precio Final (con IVA) *"
                placeholder="0.00"
                prefix="$"
                prepend-inner-icon="ri-money-dollar-circle-line"
                :rules="rules.price_sale"
                variant="outlined"
                density="comfortable"
                type="number"
                step="0.01"
                min="0"
                hint="Monto total a cobrar al cliente"
                persistent-hint
                required
              />
            </VCol>

            <VCol
              cols="12"
              sm="6"
              class="d-flex align-center justify-space-between pl-sm-6"
            >
              <div class="d-flex flex-column">
                <span class="text-subtitle-2 font-weight-bold">Grava IVA ({{ taxPercent }}%)</span>
                <span class="text-caption text-medium-emphasis">¿Aplica impuestos al servicio?</span>
              </div>
              <VSwitch
                v-model="serviceForm.is_taxable"
                color="primary"
                hide-details
              />
            </VCol>

            <!-- Desglose Informativo en tiempo real -->
            <VCol
              v-if="inputFinalPrice > 0"
              cols="12"
            >
              <div
                class="pa-3 rounded-lg d-flex justify-space-between align-center"
                style="background-color: rgba(var(--v-theme-on-surface), 0.04); border: 1px solid rgba(var(--v-theme-on-surface), 0.08);"
              >
                <div class="d-flex flex-column">
                  <span class="text-caption text-medium-emphasis">Precio sin IVA (Subtotal):</span>
                  <span class="text-body-2 font-weight-bold text-slate-800">
                    ${{ calculatedBasePrice.toFixed(2) }}
                  </span>
                </div>
                <div class="d-flex flex-column text-center">
                  <span class="text-caption text-medium-emphasis">IVA ({{ serviceForm.is_taxable ? `${taxPercent}%` : '0%' }}):</span>
                  <span class="text-body-2 font-weight-bold text-primary">
                    ${{ calculatedTaxAmount.toFixed(2) }}
                  </span>
                </div>
                <div class="d-flex flex-column text-right">
                  <span class="text-caption text-medium-emphasis">Total a Cobrar:</span>
                  <span class="text-body-2 font-weight-bold text-success">
                    ${{ calculatedFinalPrice.toFixed(2) }}
                  </span>
                </div>
              </div>
            </VCol>

            <VCol
              v-if="error"
              cols="12"
            >
              <VAlert
                type="error"
                variant="tonal"
                closable
                class="ma-0 text-caption"
              >
                {{ error }}
              </VAlert>
            </VCol>
          </VRow>
        </VForm>
      </VCardText>

      <VDivider />

      <VCardActions
        class="pa-4 d-flex justify-end align-center gap-3 bg-surface"
        style="position: sticky; bottom: 0; z-index: 2;"
      >
        <VBtn
          variant="outlined"
          color="secondary"
          prepend-icon="ri-close-line"
          class="rounded-lg px-6 font-weight-medium"
          height="40"
          :disabled="loading"
          @click="closeDialog"
        >
          Cancelar
        </VBtn>
        <VBtn
          type="submit"
          form="addServiceForm"
          color="primary"
          variant="elevated"
          prepend-icon="ri-save-3-line"
          class="rounded-lg px-6 font-weight-bold"
          height="40"
          :loading="loading"
          :disabled="loading"
        >
          Guardar Servicio
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>

  <VSnackbar
    v-model="notificationShow"
    :color="notificationType"
    :timeout="2000"
    location="top"
  >
    {{ notificationMessage }}
  </VSnackbar>
</template>
