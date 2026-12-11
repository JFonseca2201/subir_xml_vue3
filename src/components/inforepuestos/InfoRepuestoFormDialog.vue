<script setup>
import { ref, watch, computed, onMounted } from 'vue'
import { $api } from '@/utils/api'
import { useGlobalToast } from '@/composables/useGlobalToast'
import { vehicleBrands } from '@/data/vehicleBrands.js'

const props = defineProps({
  isDialogVisible: {
    type: Boolean,
    required: true,
  },
  requestSelected: {
    type: Object,
    default: null,
  },
})

const emit = defineEmits(['update:isDialogVisible', 'saveSuccess'])

const brandOptions = computed(() => {
  return [...new Set(Object.values(vehicleBrands).map(b => b.toUpperCase()))].sort()
})

const categoryOptions = ref([])

const loadCategories = async () => {
  try {
    const resp = await $api('spare-part-requests/categories', { method: 'GET' })
    if (resp && resp.data && Array.isArray(resp.data)) {
      categoryOptions.value = resp.data
    } else {
      const confResp = await $api('products/config', { method: 'GET' })
      if (confResp && confResp.data && confResp.data.categories) {
        categoryOptions.value = confResp.data.categories
          .map(cat => (cat.title || '').toUpperCase().trim())
          .filter(Boolean)
          .sort()
      }
    }
  } catch (err) {
    console.error('Error al cargar categorías del sistema:', err)
  }
}

onMounted(() => {
  loadCategories()
})

const { showNotification } = useGlobalToast()

const isSaving = ref(false)

// Sugerencias rápidas del diccionario de equivalencias al escribir Marca/Modelo
const equivalenceSuggestions = ref([])
const loadingSuggestions = ref(false)
const showAllSuggestions = ref(false)
let suggestionTimer = null

const getFitTypeColor = fitType => {
  const f = (fitType || '').toLowerCase()
  if (f.includes('directo')) return 'success'
  if (f.includes('adaptación') || f.includes('adaptacion')) return 'warning'
  if (f.includes('plataforma')) return 'info'

  return 'secondary'
}

const fetchEquivalenceSuggestions = async () => {
  const brand = (form.value.brand || '').toString().trim()
  const model = (form.value.model || '').toString().trim()

  if (model.length < 2) {
    equivalenceSuggestions.value = []
    return
  }

  loadingSuggestions.value = true
  try {
    const resp = await $api('vehicle-equivalences/suggestions', {
      params: { brand, model, limit: 6 },
    })
    equivalenceSuggestions.value = resp?.data || []
  } catch (err) {
    console.warn('Error al consultar sugerencias de equivalencias:', err)
    equivalenceSuggestions.value = []
  } finally {
    loadingSuggestions.value = false
  }
}

const form = ref({
  brand: '',
  model: '',
  year: null,
  traction: '',
  origin_country: '',
  items: [
    {
      spare_parts_detail: '',
      spare_part_brand: '',
      category: '',
      purchase_price: null,
      public_price: null,
    },
  ],
})

// Rules
const rules = {
  required: v => !!v || 'Este campo es obligatorio',
  year: v => (!!v && v >= 1900 && v <= new Date().getFullYear() + 5) || 'Año no válido',
  price: v => (v !== null && v !== undefined && v !== '' && v >= 0) || 'El precio debe ser un número positivo',
}

const resetForm = () => {
  form.value = {
    brand: '',
    model: '',
    year: null,
    traction: '',
    origin_country: '',
    items: [
      {
        spare_parts_detail: '',
        spare_part_brand: '',
        category: '',
        purchase_price: null,
        public_price: null,
      },
    ],
  }
}

const addItem = () => {
  form.value.items.push({
    spare_parts_detail: '',
    spare_part_brand: '',
    category: '',
    purchase_price: null,
    public_price: null,
  })
}

const removeItem = index => {
  form.value.items.splice(index, 1)
}

// Watch dialog visibility and request selected
watch(
  () => props.isDialogVisible,
  val => {
    if (val) {
      loadCategories()
      equivalenceSuggestions.value = []
      showAllSuggestions.value = false
      if (props.requestSelected) {
        form.value = { 
          ...props.requestSelected,
          items: props.requestSelected.items ? JSON.parse(JSON.stringify(props.requestSelected.items)) : [
            {
              spare_parts_detail: '',
              spare_part_brand: '',
              category: '',
              purchase_price: null,
              public_price: null,
            },
          ],
        }
        fetchEquivalenceSuggestions()
      } else {
        resetForm()
      }
    } else {
      clearTimeout(suggestionTimer)
      equivalenceSuggestions.value = []
    }
  },
)

// Detectar equivalencias mientras se escribe Marca / Modelo
watch(
  [() => form.value.brand, () => form.value.model],
  () => {
    if (!props.isDialogVisible) return
    clearTimeout(suggestionTimer)
    suggestionTimer = setTimeout(() => {
      fetchEquivalenceSuggestions()
    }, 350)
  },
)

const closeDialog = () => {
  emit('update:isDialogVisible', false)
}

// Encabezado estructurado generado automáticamente
const vehicleHeader = computed(() => {
  if (!form.value.brand && !form.value.model) return ''
  const brand = (form.value.brand || '').toUpperCase().trim()
  const model = (form.value.model || '').toUpperCase().trim()
  const traction = (form.value.traction || '').toUpperCase().trim()
  const year = form.value.year || ''
  
  return `VEHÍCULO: ${brand} ${model} ${traction ? traction + ' ' : ''}DEL ${year}`.trim()
})

const save = async () => {
  // Validate vehicle info
  if (!form.value.brand || !form.value.model || !form.value.year) {
    showNotification('Por favor, rellene todos los campos del vehículo', 'error')
    
    return
  }

  // Validate items
  if (!form.value.items || form.value.items.length === 0) {
    showNotification('Debe agregar al menos un repuesto', 'error')
    
    return
  }

  for (let i = 0; i < form.value.items.length; i++) {
    const item = form.value.items[i]
    if (
      !item.spare_parts_detail ||
      !item.spare_part_brand ||
      !item.category ||
      item.purchase_price === null ||
      item.purchase_price === undefined ||
      item.public_price === null ||
      item.public_price === undefined
    ) {
      showNotification(`Por favor, rellene todos los campos del repuesto #${i + 1}`, 'error')
      
      return
    }
  }

  isSaving.value = true
  try {
    const isEdit = !!props.requestSelected
    const url = isEdit ? `spare-part-requests/${props.requestSelected.id}` : 'spare-part-requests'
    const method = isEdit ? 'PUT' : 'POST'

    const response = await $api(url, {
      method,
      body: form.value,
    })

    if (response) {
      showNotification(response.message || 'Registro guardado correctamente', 'success')
      emit('saveSuccess', response.data)
      closeDialog()
    }
  } catch (error) {
    console.error('Error al guardar la búsqueda de repuesto:', error)

    const errorMsg = error.data?.message || error.response?._data?.message || error.message || 'Error al guardar el registro'

    showNotification(errorMsg, 'error')
  } finally {
    isSaving.value = false
  }
}
</script>

<template>
  <VDialog
    max-width="640"
    :model-value="props.isDialogVisible"
    scrollable
    @update:model-value="closeDialog"
  >
    <VCard class="custom-dialog-card overflow-hidden relative">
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
          <VIcon icon="ri-roadster-line" />
        </div>
        <h3 class="custom-dialog-title">
          {{ props.requestSelected ? 'Editar Búsqueda de Repuestos' : 'Registrar Búsqueda de Repuestos' }}
        </h3>
        <p class="custom-dialog-subtitle">
          Gestión de información y consulta técnica de repuestos automotrices
        </p>
      </div>

      <VCardText
        class="pa-4 pa-sm-6"
        style="max-height: 70vh;"
      >
        <!-- Vista previa del encabezado generado -->
        <div
          v-if="vehicleHeader"
          class="mb-6"
        >
          <div class="header-preview-box text-center py-2 px-3 rounded text-subtitle-2 font-weight-bold primary--text">
            {{ vehicleHeader }}
          </div>
        </div>

        <VForm @submit.prevent="save">
          <VRow dense>
            <!-- Sección Datos del Vehículo -->
            <VCol
              cols="12"
              class="mb-4"
            >
              <div
                class="form-group-section pa-5 rounded-xl border"
                style="background-color: rgba(var(--v-theme-on-surface), 0.015); border-color: rgba(var(--v-border-color), 0.12) !important;"
              >
                <div class="d-flex align-center gap-2 mb-4">
                  <VIcon
                    icon="ri-roadster-line"
                    color="primary"
                    size="20"
                  />
                  <span class="text-subtitle-1 font-weight-bold text-high-emphasis">DATOS TÉCNICOS DEL VEHÍCULO</span>
                </div>
                <VRow dense>
                  <VCol
                    cols="12"
                    sm="6"
                  >
                    <VCombobox
                      v-model="form.brand"
                      :items="brandOptions"
                      label="Marca del Vehículo *"
                      placeholder="Seleccione o escriba la marca"
                      prepend-inner-icon="ri-road-map-line"
                      :rules="[rules.required]"
                      clearable
                      variant="outlined"
                      auto-select-first
                    />
                  </VCol>

                  <VCol
                    cols="12"
                    sm="6"
                  >
                    <VTextField
                      v-model="form.model"
                      label="Modelo del Vehículo *"
                      placeholder="Ej: Vitara Clásico"
                      prepend-inner-icon="ri-car-line"
                      :rules="[rules.required]"
                      clearable
                      variant="outlined"
                    />
                  </VCol>

                  <VCol
                    cols="12"
                    sm="4"
                  >
                    <VTextField
                      v-model.number="form.year"
                      label="Año del Vehículo *"
                      type="number"
                      placeholder="Ej: 2007"
                      prepend-inner-icon="ri-calendar-line"
                      :rules="[rules.required, rules.year]"
                      clearable
                      variant="outlined"
                    />
                  </VCol>

                  <VCol
                    cols="12"
                    sm="4"
                  >
                    <VTextField
                      v-model="form.traction"
                      label="Tracción / Suspensión"
                      placeholder="Ej: 4x4, 4x2"
                      prepend-inner-icon="ri-compass-line"
                      clearable
                      variant="outlined"
                    />
                  </VCol>

                  <VCol
                    cols="12"
                    sm="4"
                  >
                    <VTextField
                      v-model="form.origin_country"
                      label="País de Procedencia"
                      placeholder="Ej: Japón, Ecuador"
                      prepend-inner-icon="ri-earth-line"
                      clearable
                      variant="outlined"
                    />
                  </VCol>
                </VRow>

                <!-- Alerta rápida de equivalencias registradas en el diccionario -->
                <VExpandTransition>
                  <div
                    v-if="loadingSuggestions || equivalenceSuggestions.length > 0"
                    class="mt-3"
                  >
                    <VAlert
                      type="info"
                      variant="tonal"
                      density="compact"
                      class="rounded-lg"
                    >
                      <template #prepend>
                        <VIcon icon="ri-exchange-line" size="20" />
                      </template>

                      <div class="d-flex align-center justify-space-between flex-wrap gap-2 mb-1">
                        <span class="text-caption font-weight-bold text-uppercase">
                          {{
                            loadingSuggestions
                              ? 'Buscando equivalencias en el diccionario...'
                              : `Equivalencias detectadas en el diccionario (${equivalenceSuggestions.length})`
                          }}
                        </span>
                        <VBtn
                          v-if="!loadingSuggestions && equivalenceSuggestions.length > 2"
                          size="x-small"
                          variant="text"
                          color="info"
                          @click="showAllSuggestions = !showAllSuggestions"
                        >
                          {{ showAllSuggestions ? 'Ver menos' : `Ver todas (${equivalenceSuggestions.length})` }}
                        </VBtn>
                      </div>

                      <div
                        v-if="!loadingSuggestions && equivalenceSuggestions.length > 0"
                        class="d-flex flex-column gap-2 mt-1"
                      >
                        <div
                          v-for="eq in (showAllSuggestions ? equivalenceSuggestions : equivalenceSuggestions.slice(0, 2))"
                          :key="'form-eq-' + eq.id"
                          class="pa-2 rounded bg-surface border text-caption"
                        >
                          <div class="d-flex align-center justify-space-between flex-wrap gap-1 mb-0.5">
                            <span class="font-weight-bold text-high-emphasis">
                              {{ eq.source_model }} ↔ {{ eq.compatible_model }}
                            </span>
                            <VChip
                              size="x-small"
                              :color="getFitTypeColor(eq.fit_type)"
                              variant="tonal"
                              class="font-weight-bold"
                            >
                              {{ eq.fit_type }}
                            </VChip>
                          </div>
                          <div class="d-flex flex-wrap gap-2 text-medium-emphasis">
                            <span v-if="eq.position"><strong>Posición:</strong> {{ eq.position }}</span>
                            <span v-if="eq.reference_codes" class="font-family-mono"><strong>Ref:</strong> {{ eq.reference_codes }}</span>
                          </div>
                          <div v-if="eq.technical_detail" class="text-medium-emphasis mt-0.5">
                            {{ eq.technical_detail }}
                          </div>
                        </div>
                      </div>
                    </VAlert>
                  </div>
                </VExpandTransition>
              </div>
            </VCol>

            <!-- Sección de Repuestos -->
            <VCol
              cols="12"
              class="mb-4"
            >
              <div
                class="form-group-section pa-5 rounded-xl border"
                style="border-color: rgba(var(--v-border-color), 0.12) !important;"
              >
                <div class="d-flex align-center justify-space-between flex-wrap gap-2 mb-4">
                  <div class="d-flex align-center gap-2">
                    <VIcon
                      icon="ri-settings-3-line"
                      color="primary"
                      size="20"
                    />
                    <span class="text-subtitle-1 font-weight-bold text-high-emphasis">REPUESTOS COMPATIBLES REGISTRADOS</span>
                  </div>
                  <VBtn
                    size="small"
                    color="primary"
                    variant="elevated"
                    prepend-icon="ri-add-line"
                    class="rounded-lg"
                    @click="addItem"
                  >
                    Agregar Repuesto
                  </VBtn>
                </div>

                <div class="d-flex flex-column gap-6">
                  <div 
                    v-for="(item, index) in form.items" 
                    :key="index" 
                    class="form-spare-card pa-4 rounded-xl border relative"
                    style="background-color: rgba(var(--v-theme-primary), 0.01); border-color: rgba(var(--v-border-color), 0.1) !important;"
                  >
                    <!-- Item Header / Delete Button -->
                    <div class="d-flex justify-space-between align-center mb-4 border-b pb-2">
                      <span class="text-subtitle-2 font-weight-bold text-primary">
                        REPUESTO COMPATIBLE #{{ index + 1 }}
                      </span>
                      <VBtn 
                        v-if="form.items.length > 1"
                        size="small" 
                        color="error" 
                        variant="tonal" 
                        prepend-icon="ri-delete-bin-line"
                        class="rounded-lg"
                        @click="removeItem(index)"
                      >
                        Eliminar
                      </VBtn>
                    </div>

                    <VRow dense>
                      <VCol
                        cols="12"
                        class="pb-2"
                      >
                        <VTextarea
                          v-model="item.spare_parts_detail"
                          label="Detalle / Descripción del Repuesto *"
                          placeholder="Ej: Amortiguadores delanteros"
                          prepend-inner-icon="ri-tools-line"
                          rows="2"
                          :rules="[rules.required]"
                          auto-grow
                          clearable
                          variant="outlined"
                        />
                      </VCol>

                      <VCol
                        cols="12"
                        sm="6"
                        class="pb-2"
                      >
                        <VTextField
                          v-model="item.spare_part_brand"
                          label="Marca del Repuesto *"
                          placeholder="Ej: Tokico, KYB"
                          prepend-inner-icon="ri-price-tag-2-line"
                          :rules="[rules.required]"
                          clearable
                          variant="outlined"
                        />
                      </VCol>

                      <VCol
                        cols="12"
                        sm="6"
                        class="pb-2"
                      >
                        <VCombobox
                          v-model="item.category"
                          :items="categoryOptions"
                          label="Categoría / Concepto *"
                          placeholder="Seleccione o escriba la categoría"
                          prepend-inner-icon="ri-folders-line"
                          :rules="[rules.required]"
                          clearable
                          variant="outlined"
                          auto-select-first
                        />
                      </VCol>

                      <VCol
                        cols="12"
                        sm="6"
                        class="pb-2"
                      >
                        <VTextField
                          v-model.number="item.purchase_price"
                          label="Costo Adquisición (Compra) *"
                          type="number"
                          step="0.01"
                          min="0"
                          prefix="$"
                          placeholder="0.00"
                          prepend-inner-icon="ri-money-dollar-circle-line"
                          :rules="[rules.required, rules.price]"
                          clearable
                          variant="outlined"
                        />
                      </VCol>

                      <VCol
                        cols="12"
                        sm="6"
                        class="pb-2"
                      >
                        <VTextField
                          v-model.number="item.public_price"
                          label="PVP (Venta al Público) *"
                          type="number"
                          step="0.01"
                          min="0"
                          prefix="$"
                          placeholder="0.00"
                          prepend-inner-icon="ri-price-tag-3-line"
                          :rules="[rules.required, rules.price]"
                          clearable
                          variant="outlined"
                        />
                      </VCol>
                    </VRow>
                  </div>
                </div>
              </div>
            </VCol>
          </VRow>
          
          <!-- Submit Button dummy to catch form submit -->
          <input
            type="submit"
            style="display: none"
          >
        </VForm>
      </VCardText>

      <!-- Bottom Sticky Actions -->
      <VDivider />
      <VCardActions
        class="pa-4 justify-end bg-surface dialog-actions-responsive"
        style="position: sticky; bottom: 0; z-index: 2;"
      >
        <VBtn
          variant="outlined"
          color="secondary"
          prepend-icon="ri-close-line"
          class="px-6 rounded-lg"
          :disabled="isSaving"
          @click="closeDialog"
        >
          Cancelar
        </VBtn>

        <VBtn
          color="primary"
          variant="elevated"
          prepend-icon="ri-save-3-line"
          :loading="isSaving"
          class="px-6 rounded-lg"
          @click="save"
        >
          {{ props.requestSelected ? 'Actualizar Registro' : 'Guardar Registro' }}
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
