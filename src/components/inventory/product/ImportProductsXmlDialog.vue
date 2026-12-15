<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { $api } from '@/utils/api'
import { useGlobalToast } from '@/composables/useGlobalToast'

const props = defineProps({
  isDialogVisible: {
    type: Boolean,
    required: true,
  },
  categories: {
    type: Array,
    default: () => [],
  },
  warehouses: {
    type: Array,
    default: () => [],
  },
  units: {
    type: Array,
    default: () => [],
  },
  brands: {
    type: Array,
    default: () => [],
  },
})

const emit = defineEmits(['update:isDialogVisible', 'imported'])

const { showNotification } = useGlobalToast()

// Pasos: 'upload' | 'preview' | 'result'
const step = ref('upload')
const xmlFile = ref(null)
const fileInputRef = ref(null)
const isDragging = ref(false)
const isParsing = ref(false)
const isSaving = ref(false)
const errorMessage = ref(null)
const expandedRowIndex = ref(null)

// Catálogos de configuración (con respaldo desde props del padre para carga instantánea)
const fetchedCategories = ref([])
const fetchedWarehouses = ref([])
const fetchedUnits = ref([])
const fetchedBrands = ref([])
const loadingConfig = ref(false)

const categories = computed(() => (fetchedCategories.value.length > 0 ? fetchedCategories.value : (props.categories || [])))
const warehouses = computed(() => (fetchedWarehouses.value.length > 0 ? fetchedWarehouses.value : (props.warehouses || [])))
const units = computed(() => (fetchedUnits.value.length > 0 ? fetchedUnits.value : (props.units || [])))
const availableBrands = computed(() => {
  const src = fetchedBrands.value.length > 0 ? fetchedBrands.value : (props.brands || [])

  return [...new Set(src.map(b => String(b || '').toUpperCase().trim()).filter(Boolean))].sort()
})

// Datos del XML parseado
const documentInfo = ref(null)
const items = ref([])
const filterTab = ref('all') // 'all' | 'new' | 'existing'
const resultSummary = ref(null)

// Valores por bloque / por defecto
const defaults = ref({
  product_categorie_id: null,
  brand: '',
  warehouse_id: null,
  unit_id: null,
  supplier_id: null,
})

const formatCurrency = val => {
  const num = Number(val || 0)

  return `$${num.toFixed(2)}`
}

const toggleExpandRow = idx => {
  expandedRowIndex.value = expandedRowIndex.value === idx ? null : idx
}

const syncDefaultWarehouseAndUnit = () => {
  if (!defaults.value.warehouse_id && warehouses.value.length > 0) {
    defaults.value.warehouse_id = warehouses.value[0].id
  }
  if (!defaults.value.unit_id && units.value.length > 0) {
    const unidad = units.value.find(u => (u.name || '').toUpperCase().includes('UNIDAD'))
    defaults.value.unit_id = unidad ? unidad.id : units.value[0].id
  }
}

const loadConfig = async () => {
  syncDefaultWarehouseAndUnit()
  if (categories.value.length > 0 && warehouses.value.length > 0 && units.value.length > 0) return

  loadingConfig.value = true
  try {
    const resp = await $api('products/config', { method: 'GET' })
    const data = resp?.data || resp || {}
    if (Array.isArray(data.categories) && data.categories.length > 0) {
      fetchedCategories.value = data.categories
    }
    if (Array.isArray(data.warehouses) && data.warehouses.length > 0) {
      fetchedWarehouses.value = data.warehouses
    }
    if (Array.isArray(data.units) && data.units.length > 0) {
      fetchedUnits.value = data.units
    }
    if (Array.isArray(data.brands) && data.brands.length > 0) {
      fetchedBrands.value = data.brands
    }
    syncDefaultWarehouseAndUnit()
  } catch (err) {
    console.error('Error al cargar configuración de productos:', err)
  } finally {
    loadingConfig.value = false
  }
}

onMounted(() => {
  loadConfig()
})

// Aplicar Categoría y/o Marca en bloque a todos los ítems actualmente marcados
const applyBatchCategoryAndBrand = () => {
  const targetItems = items.value.filter(i => i.selected)
  if (targetItems.length === 0) {
    showNotification('Marca al menos un producto para aplicar en bloque', 'warning')
    return
  }

  const batchCat = defaults.value.product_categorie_id
  const batchBrand = (defaults.value.brand || '').toString().toUpperCase().trim()

  if (!batchCat && !batchBrand) {
    showNotification('Selecciona una Categoría y/o Marca arriba para aplicar en bloque', 'warning')
    return
  }

  targetItems.forEach(item => {
    if (batchCat) {
      item.product_categorie_id = batchCat
    }
    if (batchBrand) {
      item.brand = batchBrand
      item.brand_auto_detected = false
    }
  })

  const parts = []
  if (batchCat) parts.push('Categoría')
  if (batchBrand) parts.push(`Marca (${batchBrand})`)
  showNotification(`${parts.join(' y ')} aplicada(s) a ${targetItems.length} producto(s) marcados`, 'success')
}

// Cálculo dinámico de utilidad y descuento máximo permitido (tope estricto 50% de utilidad)
const computeDiscountCap = (purchasePrice, salePrice) => {
  const cost = Math.max(0, Number(purchasePrice) || 0)
  const sale = Math.max(0, Number(salePrice) || 0)
  const profit = Math.max(0, Number((sale - cost).toFixed(2)))
  const maxAllowed = Number((profit * 0.5).toFixed(2))

  return { profit, maxAllowed }
}

const recalculateItemDiscount = (item, preserveCustomWithinCap = false) => {
  const cost = Math.max(0, Number(item.purchase_price) || 0)
  const sale = Math.max(0, Number(item.price_sale) || 0)
  const { profit, maxAllowed } = computeDiscountCap(cost, sale)

  item.profit = profit
  item.max_allowed_discount = maxAllowed

  if (preserveCustomWithinCap) {
    const current = Math.max(0, Number(item.max_discount) || 0)
    item.max_discount = Number(Math.min(current, maxAllowed).toFixed(2))
  } else {
    item.max_discount = maxAllowed
  }

  item.discount_percentage = sale > 0
    ? Number(((item.max_discount / sale) * 100).toFixed(2))
    : 0
}

const onCostChanged = item => {
  const cost = Math.max(0, Number(item.purchase_price) || 0)
  if (!item.exists) {
    item.price_sale = Number((cost * 1.45).toFixed(2))
  }
  recalculateItemDiscount(item, false)
}

const onSalePriceChanged = item => {
  recalculateItemDiscount(item, false)
}

const onMaxDiscountChanged = item => {
  recalculateItemDiscount(item, true)
}

const toggleItemTaxable = item => {
  if (item.is_taxable === 1) {
    item.is_taxable = 2
    item.tax_rate = 0
  } else {
    item.is_taxable = 1
    if (!item.tax_rate || Number(item.tax_rate) <= 0) {
      item.tax_rate = item.tax_detail?.tarifa > 0 ? Number(item.tax_detail.tarifa) : 15
    }
  }
}

const triggerFilePicker = () => {
  if (isParsing.value) return
  if (fileInputRef.value) {
    fileInputRef.value.value = ''
    fileInputRef.value.click()
  }
}

const processSelectedFile = async file => {
  errorMessage.value = null
  if (!file) return

  const name = (file.name || '').toLowerCase()
  if (!name.endsWith('.xml')) {
    errorMessage.value = 'Seleccione un archivo de factura válido con extensión .xml'
    xmlFile.value = null
    return
  }

  xmlFile.value = file
  await parseXml()
}

const handleNativeFileChange = event => {
  const file = event?.target?.files?.[0]
  if (file) {
    processSelectedFile(file)
  }
}

const handleDrop = event => {
  isDragging.value = false
  if (isParsing.value) return
  const file = event?.dataTransfer?.files?.[0]
  if (file) {
    processSelectedFile(file)
  }
}

const parseXml = async () => {
  errorMessage.value = null
  if (!xmlFile.value) {
    errorMessage.value = 'Por favor selecciona un archivo XML de factura.'
    return
  }

  isParsing.value = true
  try {
    const formData = new FormData()
    formData.append('xml', xmlFile.value)

    const resp = await $api('products/xml-catalog/parse', {
      method: 'POST',
      body: formData,
    })

    const data = resp?.data
    if (!data || !Array.isArray(data.items) || data.items.length === 0) {
      errorMessage.value = 'No se encontraron ítems de productos en el XML proporcionado.'
      return
    }

    documentInfo.value = data.document || null
    items.value = data.items.map(it => ({
      ...it,
      purchase_price: Number(it.purchase_price || 0),
      price_sale: Number(it.price_sale || 0),
      new_stock: Number(it.new_stock ?? it.xml_quantity ?? 0),
      max_discount: Number(it.max_discount || 0),
      max_allowed_discount: Number(it.max_allowed_discount || 0),
      discount_percentage: Number(it.discount_percentage || 0),
      tax_rate: Number(it.tax_rate || 0),
      is_taxable: Number(it.is_taxable || 2),
      brand: (it.brand || '').toString().toUpperCase().trim(),
    }))

    if (data.document?.matched_supplier_id) {
      defaults.value.supplier_id = data.document.matched_supplier_id
    }

    expandedRowIndex.value = null
    filterTab.value = 'all'
    step.value = 'preview'
  } catch (err) {
    console.error('Error al leer XML para catálogo:', err)
    errorMessage.value = err?.data?.message || err?.response?._data?.message || 'Error al analizar el archivo XML.'
  } finally {
    isParsing.value = false
  }
}

const filteredItems = computed(() => {
  if (filterTab.value === 'new') return items.value.filter(i => !i.exists)
  if (filterTab.value === 'existing') return items.value.filter(i => i.exists)

  return items.value
})

const selectedItems = computed(() => items.value.filter(i => i.selected))
const selectedNewItems = computed(() => selectedItems.value.filter(i => !i.exists))
const selectedExistingItems = computed(() => selectedItems.value.filter(i => i.exists))
const totalNewCount = computed(() => items.value.filter(i => !i.exists).length)
const totalExistingCount = computed(() => items.value.filter(i => i.exists).length)
const totalLogisticsCount = computed(() => items.value.filter(i => i.is_logistics_or_service).length)

const allVisibleSelected = computed({
  get: () => {
    const selectable = filteredItems.value.filter(i => !i.is_logistics_or_service)

    return selectable.length > 0 && selectable.every(i => i.selected)
  },
  set: val => {
    filteredItems.value.forEach(i => {
      if (!i.is_logistics_or_service || !val) {
        i.selected = Boolean(val)
      }
    })
  },
})

const saveToCatalog = async () => {
  errorMessage.value = null

  if (selectedItems.value.length === 0) {
    errorMessage.value = 'Debe marcar al menos un producto para procesar.'
    return
  }

  const missingCategory = selectedNewItems.value.some(
    i => !i.product_categorie_id && !defaults.value.product_categorie_id,
  )
  if (missingCategory) {
    errorMessage.value = 'Asigne una Categoría (en bloque arriba o individual en cada fila) a todos los productos nuevos marcados.'
    return
  }

  isSaving.value = true
  try {
    const fallbackBrand = (defaults.value.brand || '').toString().toUpperCase().trim()

    const payload = {
      defaults: {
        ...defaults.value,
        brand: fallbackBrand,
        invoice_number: documentInfo.value?.invoice_number || '',
      },
      items: selectedItems.value.map(i => ({
        existing_product_id: i.existing_product_id,
        sku: i.sku,
        code_aux: i.code_aux,
        description: i.description,
        brand: (i.brand || '').toString().toUpperCase().trim() || fallbackBrand || 'SM',
        product_categorie_id: i.product_categorie_id || defaults.value.product_categorie_id,
        warehouse_id: i.warehouse_id || defaults.value.warehouse_id,
        unit_id: i.unit_id || defaults.value.unit_id,
        supplier_id: i.supplier_id || defaults.value.supplier_id,
        new_stock: Number(i.new_stock || 0),
        purchase_price: Number(i.purchase_price || 0),
        price_sale: Number(i.price_sale || 0),
        max_discount: Number(i.max_discount || 0),
        tax_rate: Number(i.tax_rate || 0),
        is_taxable: Number(i.is_taxable || 2),
      })),
    }

    const resp = await $api('products/xml-catalog/store', {
      method: 'POST',
      body: payload,
    })

    resultSummary.value = resp?.summary || {
      created: selectedNewItems.value.length,
      updated: selectedExistingItems.value.length,
      skipped: 0,
      errors: [],
      products: [],
    }
    step.value = 'result'
    showNotification(resp?.message || 'Catálogo actualizado correctamente', 'success')
    emit('imported')
  } catch (err) {
    console.error('Error al guardar productos desde XML:', err)
    errorMessage.value = err?.data?.message || err?.response?._data?.message || 'Ocurrió un error al guardar los productos.'
  } finally {
    isSaving.value = false
  }
}

const resetState = () => {
  step.value = 'upload'
  xmlFile.value = null
  isDragging.value = false
  documentInfo.value = null
  items.value = []
  expandedRowIndex.value = null
  filterTab.value = 'all'
  errorMessage.value = null
  resultSummary.value = null
}

const closeDialog = () => {
  if (isParsing.value || isSaving.value) return
  resetState()
  emit('update:isDialogVisible', false)
}

watch(
  () => props.isDialogVisible,
  visible => {
    if (visible) {
      resetState()
      loadConfig()
    }
  },
  { immediate: true },
)

watch(
  () => [props.warehouses, props.units],
  () => syncDefaultWarehouseAndUnit(),
  { deep: true },
)
</script>

<template>
  <VDialog
    :model-value="props.isDialogVisible"
    :max-width="step === 'preview' ? 1180 : 660"
    :fullscreen="$vuetify.display.smAndDown"
    scrollable
    persistent
    @update:model-value="closeDialog"
  >
    <VCard class="xml-catalog-dialog-card rounded-xl overflow-hidden elevation-12 d-flex flex-column">
      <!-- Header Banner -->
      <div class="xml-dialog-header flex-none">
        <div class="d-flex align-center justify-space-between gap-3">
          <div class="d-flex align-center gap-3 min-w-0">
            <div class="xml-header-avatar flex-shrink-0">
              <VIcon icon="ri-file-code-line" color="white" size="22" />
            </div>
            <div class="min-w-0">
              <h3 class="text-h6 font-weight-bold text-white mb-0 leading-tight">
                Importar XML al Catálogo
              </h3>
              <p class="text-caption text-white mb-0 mt-0.5" style="opacity: 0.85;">
                Solo actualiza el catálogo de productos — sin compras, sin Kardex ni bancos.
              </p>
            </div>
          </div>

          <VBtn
            icon="ri-close-line"
            variant="text"
            size="small"
            class="xml-header-close-btn flex-shrink-0"
            :disabled="isParsing || isSaving"
            @click="closeDialog"
          />
        </div>
      </div>

      <VProgressLinear v-if="isParsing || isSaving" indeterminate color="primary" height="3" />

      <!-- Input oculto + datalist global de marcas para edición rápida por fila -->
      <input
        ref="fileInputRef"
        type="file"
        accept=".xml"
        style="display: none;"
        @change="handleNativeFileChange"
      >
      <datalist id="xml-catalog-brands-datalist">
        <option v-for="b in availableBrands" :key="b" :value="b" />
      </datalist>

      <!-- ==================== PASO 1: SUBIR XML (CARGA AUTOMÁTICA) ==================== -->
      <VCardText v-if="step === 'upload'" class="pa-5 pa-sm-6 xml-dialog-body">
        <div
          class="xml-dropzone rounded-xl pa-7 text-center cursor-pointer"
          :class="{
            'xml-dropzone-active': isDragging,
            'xml-dropzone-loading': isParsing,
          }"
          @click="triggerFilePicker"
          @dragover.prevent="isDragging = true"
          @dragleave.prevent="isDragging = false"
          @drop.prevent="handleDrop"
        >
          <template v-if="isParsing">
            <VProgressCircular indeterminate color="primary" size="46" width="4" class="mb-3" />
            <div class="text-subtitle-1 font-weight-bold text-high-emphasis">
              Cargando productos del XML...
            </div>
            <div class="text-caption text-medium-emphasis mt-1">
              {{ xmlFile?.name }}
            </div>
          </template>

          <template v-else>
            <VAvatar size="56" color="primary" variant="tonal" rounded="xl" class="mb-3">
              <VIcon icon="ri-upload-cloud-2-line" size="28" />
            </VAvatar>
            <div class="text-subtitle-1 font-weight-bold text-high-emphasis mb-1">
              Selecciona o arrastra tu archivo XML aquí
            </div>
            <div class="text-body-2 text-medium-emphasis mb-4">
              Los productos se cargarán automáticamente para revisarlos en listado.
            </div>
            <VBtn
              color="primary"
              variant="elevated"
              prepend-icon="ri-folder-open-line"
              class="font-weight-bold rounded-lg px-5"
              @click.stop="triggerFilePicker"
            >
              Seleccionar Archivo .XML
            </VBtn>
          </template>
        </div>

        <VAlert
          v-if="errorMessage"
          type="error"
          variant="tonal"
          density="compact"
          closable
          class="mt-4 rounded-lg"
          @click:close="errorMessage = null"
        >
          {{ errorMessage }}
        </VAlert>

        <VRow dense class="mt-4">
          <VCol cols="12" sm="4">
            <div class="pa-3 rounded-xl border bg-surface h-100">
              <div class="d-flex align-center gap-2 mb-1">
                <VIcon icon="ri-shield-check-line" size="16" color="secondary" />
                <span class="text-caption font-weight-bold text-high-emphasis">Aislado</span>
              </div>
              <p class="text-caption text-medium-emphasis mb-0" style="line-height: 1.35;">
                No crea compras, ni Kardex, ni bancos. Omite logística automáticamente.
              </p>
            </div>
          </VCol>
          <VCol cols="12" sm="4">
            <div class="pa-3 rounded-xl border bg-surface h-100">
              <div class="d-flex align-center gap-2 mb-1">
                <VIcon icon="ri-add-box-line" size="16" color="success" />
                <span class="text-caption font-weight-bold text-high-emphasis">Nuevos</span>
              </div>
              <p class="text-caption text-medium-emphasis mb-0" style="line-height: 1.35;">
                Stock XML, costo neto, PVP <strong>+45%</strong> y desc. máx. 50%.
              </p>
            </div>
          </VCol>
          <VCol cols="12" sm="4">
            <div class="pa-3 rounded-xl border bg-surface h-100">
              <div class="d-flex align-center gap-2 mb-1">
                <VIcon icon="ri-refresh-line" size="16" color="info" />
                <span class="text-caption font-weight-bold text-high-emphasis">Existentes</span>
              </div>
              <p class="text-caption text-medium-emphasis mb-0" style="line-height: 1.35;">
                Reemplaza stock por el XML, actualiza costo y conserva PVP.
              </p>
            </div>
          </VCol>
        </VRow>
      </VCardText>

      <!-- ==================== PASO 2: LISTADO COMPACTO CON BLOQUE + INDIVIDUAL ==================== -->
      <VCardText v-else-if="step === 'preview'" class="pa-4 xml-dialog-body" style="max-height: 76vh;">
        <!-- Panel Superior: Emisor + Asignación en Bloque -->
        <VCard variant="flat" class="rounded-xl border bg-surface pa-3.5 mb-3">
          <div class="d-flex align-center justify-space-between flex-wrap gap-2 pb-3 mb-3 border-b">
            <div class="d-flex align-center gap-2.5 min-w-0">
              <VAvatar size="34" color="primary" variant="tonal" rounded="lg" class="flex-shrink-0">
                <VIcon icon="ri-store-2-line" size="18" />
              </VAvatar>
              <div class="min-w-0">
                <div class="text-body-2 font-weight-bold text-high-emphasis text-truncate">
                  {{ documentInfo?.supplier_name || 'Emisor XML' }}
                </div>
                <div class="text-caption text-medium-emphasis d-flex align-center flex-wrap gap-2">
                  <span v-if="documentInfo?.supplier_ruc" class="font-mono">RUC: {{ documentInfo.supplier_ruc }}</span>
                  <span v-if="documentInfo?.supplier_ruc" class="text-disabled">•</span>
                  <span>Fact: <strong class="font-mono text-high-emphasis">{{ documentInfo?.invoice_number }}</strong></span>
                  <span v-if="documentInfo?.issue_date" class="text-disabled">•</span>
                  <span v-if="documentInfo?.issue_date">{{ documentInfo.issue_date }}</span>
                </div>
              </div>
            </div>

            <div class="d-flex align-center gap-1.5 flex-wrap">
              <VChip size="x-small" color="success" variant="tonal" class="font-weight-bold">
                {{ totalNewCount }} nuevo{{ totalNewCount === 1 ? '' : 's' }}
              </VChip>
              <VChip size="x-small" color="info" variant="tonal" class="font-weight-bold">
                {{ totalExistingCount }} existente{{ totalExistingCount === 1 ? '' : 's' }}
              </VChip>
              <VChip
                v-if="totalLogisticsCount > 0"
                size="x-small"
                color="warning"
                variant="tonal"
                class="font-weight-bold"
              >
                {{ totalLogisticsCount }} logística omitida
              </VChip>
              <VBtn
                size="x-small"
                variant="tonal"
                color="primary"
                prepend-icon="ri-folder-open-line"
                class="font-weight-semibold rounded-lg ms-1"
                @click="triggerFilePicker"
              >
                Cambiar XML
              </VBtn>
            </div>
          </div>

          <!-- Asignación en Bloque simple (solo Categoría, Marca y botón Aplicar) -->
          <VRow dense align="center">
            <VCol cols="12" sm="5">
              <VAutocomplete
                v-model="defaults.product_categorie_id"
                :items="categories"
                item-title="title"
                item-value="id"
                label="Categoría (en bloque)"
                placeholder="Escribe para buscar categoría..."
                variant="outlined"
                density="compact"
                hide-details
                clearable
                auto-select-first
                no-data-text="Sin coincidencias"
                :loading="loadingConfig"
              />
            </VCol>

            <VCol cols="12" sm="4">
              <VCombobox
                v-model="defaults.brand"
                :items="availableBrands"
                label="Marca (en bloque)"
                placeholder="Ej: IBUKI, KYB, RECORD"
                variant="outlined"
                density="compact"
                hide-details
                clearable
              />
            </VCol>

            <VCol cols="12" sm="3">
              <VBtn
                block
                color="primary"
                variant="tonal"
                size="small"
                height="40"
                prepend-icon="ri-check-double-line"
                class="font-weight-bold rounded-lg"
                :disabled="!defaults.product_categorie_id && !defaults.brand"
                @click="applyBatchCategoryAndBrand"
              >
                Aplicar a marcados ({{ selectedItems.length }})
              </VBtn>
            </VCol>
          </VRow>
        </VCard>

        <!-- Barra de filtros rápidos -->
        <div class="d-flex align-center justify-space-between flex-wrap gap-2 mb-2.5 px-1">
          <div class="d-flex align-center gap-1.5 flex-wrap">
            <VBtn
              size="x-small"
              :variant="filterTab === 'all' ? 'flat' : 'tonal'"
              color="primary"
              class="rounded-pill px-3 font-weight-bold"
              @click="filterTab = 'all'"
            >
              Todos ({{ items.length }})
            </VBtn>
            <VBtn
              size="x-small"
              :variant="filterTab === 'new' ? 'flat' : 'tonal'"
              color="success"
              class="rounded-pill px-3 font-weight-bold"
              @click="filterTab = 'new'"
            >
              Nuevos ({{ totalNewCount }})
            </VBtn>
            <VBtn
              size="x-small"
              :variant="filterTab === 'existing' ? 'flat' : 'tonal'"
              color="info"
              class="rounded-pill px-3 font-weight-bold"
              @click="filterTab = 'existing'"
            >
              Existentes ({{ totalExistingCount }})
            </VBtn>
          </div>

          <span class="text-caption text-medium-emphasis">
            Asigna <strong>Categoría y Marca</strong> en bloque arriba o individualmente en cada fila
          </span>
        </div>

        <VAlert
          v-if="errorMessage"
          type="error"
          variant="tonal"
          density="compact"
          closable
          class="mb-2.5 rounded-lg"
          @click:close="errorMessage = null"
        >
          {{ errorMessage }}
        </VAlert>

        <!-- LISTADO LIMPIO TIPO TABLA (Nombre protagonista + Cat/Marca individual inline + números compactos) -->
        <VCard variant="flat" class="rounded-xl border bg-surface overflow-hidden">
          <div class="overflow-x-auto">
            <table class="xml-clean-list-table">
              <thead>
                <tr>
                  <th class="col-check">
                    <input
                      v-model="allVisibleSelected"
                      type="checkbox"
                      class="native-check"
                      title="Seleccionar todos los productos"
                    >
                  </th>
                  <th class="col-product text-left">Producto / Categoría y Marca</th>
                  <th class="col-stock text-center">Stock</th>
                  <th class="col-num text-right">Costo Neto</th>
                  <th class="col-num text-right">PVP Venta</th>
                  <th class="col-num text-right">Desc. Máx.</th>
                  <th class="col-act text-center" />
                </tr>
              </thead>

              <tbody>
                <template v-for="item in filteredItems" :key="item.index">
                  <tr
                    class="xml-list-row"
                    :class="{
                      'row-dimmed': !item.selected,
                      'row-logistics': item.is_logistics_or_service && !item.selected,
                      'row-expanded-parent': expandedRowIndex === item.index,
                    }"
                  >
                    <!-- Checkbox compacto -->
                    <td class="col-check">
                      <input
                        v-model="item.selected"
                        type="checkbox"
                        class="native-check"
                      >
                    </td>

                    <!-- Nombre completo protagonista + meta + selectores compactos de Categoría y Marca -->
                    <td class="col-product">
                      <div class="product-title-text">
                        {{ item.description }}
                      </div>

                      <div class="product-meta-row">
                        <span
                          v-if="item.is_logistics_or_service"
                          class="meta-badge badge-warn"
                          title="Detectado como gasto de logística/servicio y desmarcado automáticamente"
                        >
                          Logística / Servicio (omitido)
                        </span>
                        <span
                          v-else
                          class="meta-badge"
                          :class="item.exists ? 'badge-existing' : 'badge-new'"
                        >
                          {{ item.exists ? 'Existente' : 'Nuevo' }}
                        </span>

                        <span v-if="item.duplicate_in_xml" class="meta-badge badge-warn">
                          Repetido XML
                        </span>

                        <span v-if="item.sku" class="meta-sku font-mono">
                          {{ item.sku }}
                        </span>

                        <button
                          type="button"
                          class="iva-toggle-pill"
                          :class="item.is_taxable === 1 ? 'iva-on' : 'iva-zero'"
                          title="Clic para alternar IVA"
                          @click="toggleItemTaxable(item)"
                        >
                          {{ item.is_taxable === 1 ? `IVA ${item.tax_rate > 0 ? item.tax_rate : 15}%` : 'IVA 0%' }}
                        </button>
                      </div>

                      <!-- Selectores individuales compactos de Categoría (buscable por teclado) y Marca -->
                      <div v-if="!item.is_logistics_or_service || item.selected" class="inline-meta-controls">
                        <div class="inline-control-group inline-cat-wrapper">
                          <span class="inline-control-lbl">Cat:</span>
                          <VAutocomplete
                            v-model="item.product_categorie_id"
                            :items="categories"
                            item-title="title"
                            item-value="id"
                            density="compact"
                            variant="outlined"
                            hide-details
                            clearable
                            auto-select-first
                            no-data-text="Sin coincidencias"
                            :placeholder="defaults.product_categorie_id ? '↳ Usar bloque' : 'Buscar categoría...'"
                            class="compact-v-cat-autocomplete"
                            :class="{ 'is-empty-required-ac': !item.exists && !item.product_categorie_id && !defaults.product_categorie_id }"
                            :menu-props="{ maxHeight: 240 }"
                          />
                        </div>

                        <div class="inline-control-group">
                          <span class="inline-control-lbl">Marca:</span>
                          <input
                            v-model="item.brand"
                            type="text"
                            list="xml-catalog-brands-datalist"
                            class="compact-inline-brand"
                            :placeholder="defaults.brand ? defaults.brand : 'SM'"
                            title="Marca individual de este producto"
                          >
                        </div>
                      </div>
                    </td>

                    <!-- Stock -->
                    <td class="col-stock text-center">
                      <div v-if="item.exists" class="d-inline-flex flex-column align-center">
                        <span class="stock-chip stock-chip-existing font-mono">
                          {{ item.current_stock }} → <strong>{{ item.new_stock }}</strong>
                        </span>
                        <span class="cell-subhint">Reemplaza</span>
                      </div>
                      <div v-else class="d-inline-flex flex-column align-center">
                        <span class="stock-chip stock-chip-new font-mono">
                          <strong>{{ item.new_stock }}</strong>
                        </span>
                        <span class="cell-subhint">XML</span>
                      </div>
                    </td>

                    <!-- Costo Neto compacto -->
                    <td class="col-num text-right">
                      <div class="compact-money-box">
                        <span class="money-prefix">$</span>
                        <input
                          v-model.number="item.purchase_price"
                          type="number"
                          step="0.01"
                          min="0"
                          class="compact-money-input font-mono"
                          @input="onCostChanged(item)"
                        >
                      </div>
                      <div class="cell-subhint font-mono">
                        <template v-if="item.exists">
                          Ant {{ formatCurrency(item.current_purchase_price) }}
                        </template>
                        <template v-else-if="item.xml_discount > 0">
                          Desc -{{ formatCurrency(item.xml_discount) }}
                        </template>
                        <template v-else>
                          Bruto {{ formatCurrency(item.xml_gross_unit_price) }}
                        </template>
                      </div>
                    </td>

                    <!-- PVP Venta compacto -->
                    <td class="col-num text-right">
                      <div class="compact-money-box compact-money-pvp">
                        <span class="money-prefix">$</span>
                        <input
                          v-model.number="item.price_sale"
                          type="number"
                          step="0.01"
                          min="0"
                          class="compact-money-input font-mono"
                          @input="onSalePriceChanged(item)"
                        >
                      </div>
                      <div
                        class="cell-subhint"
                        :class="item.exists ? 'text-info' : 'text-success'"
                      >
                        {{ item.exists ? `Act ${formatCurrency(item.current_price_sale)}` : '+45% auto' }}
                      </div>
                    </td>

                    <!-- Descuento Máximo compacto -->
                    <td class="col-num text-right">
                      <div class="compact-money-box">
                        <span class="money-prefix">$</span>
                        <input
                          v-model.number="item.max_discount"
                          type="number"
                          step="0.01"
                          min="0"
                          :max="item.max_allowed_discount"
                          class="compact-money-input font-mono"
                          @input="onMaxDiscountChanged(item)"
                        >
                      </div>
                      <div class="cell-subhint font-mono">
                        {{ item.discount_percentage }}% · máx {{ formatCurrency(item.max_allowed_discount) }}
                      </div>
                    </td>

                    <!-- Botón editar nombre/SKU si es necesario -->
                    <td class="col-act text-center">
                      <VBtn
                        :icon="expandedRowIndex === item.index ? 'ri-arrow-up-s-line' : 'ri-pencil-line'"
                        size="x-small"
                        :color="expandedRowIndex === item.index ? 'primary' : 'secondary'"
                        variant="tonal"
                        title="Editar nombre o SKU"
                        @click="toggleExpandRow(item.index)"
                      />
                    </td>
                  </tr>

                  <!-- Fila expandible opcional solo para editar Nombre o SKU -->
                  <tr v-if="expandedRowIndex === item.index" class="xml-expand-row">
                    <td colspan="7" class="pa-3 px-4">
                      <VRow dense align="center">
                        <VCol cols="12" md="7">
                          <VTextField
                            v-model="item.description"
                            label="Nombre / Descripción"
                            density="compact"
                            variant="outlined"
                            hide-details
                            :readonly="item.exists"
                          />
                        </VCol>
                        <VCol cols="6" md="3">
                          <VTextField
                            v-model="item.sku"
                            label="SKU / Código Principal"
                            density="compact"
                            variant="outlined"
                            hide-details
                            :readonly="item.exists"
                          />
                        </VCol>
                        <VCol cols="6" md="2">
                          <VTextField
                            v-model="item.code_aux"
                            label="Cód. Auxiliar"
                            density="compact"
                            variant="outlined"
                            hide-details
                          />
                        </VCol>
                      </VRow>
                    </td>
                  </tr>
                </template>
              </tbody>
            </table>
          </div>
        </VCard>
      </VCardText>

      <!-- ==================== PASO 3: RESULTADO FINAL ==================== -->
      <VCardText v-else class="pa-6 text-center xml-dialog-body">
        <VAvatar size="64" color="success" variant="tonal" class="mb-3">
          <VIcon icon="ri-checkbox-circle-line" size="36" />
        </VAvatar>
        <h3 class="text-h5 font-weight-bold text-high-emphasis mb-1">
          Catálogo Actualizado Correctamente
        </h3>
        <p class="text-body-2 text-medium-emphasis mb-5">
          Se actualizó únicamente el catálogo de productos, sin afectar compras, Kardex ni bancos.
        </p>

        <VRow dense justify="center" class="mb-4">
          <VCol cols="6" sm="5">
            <VCard variant="flat" class="pa-4 rounded-xl border bg-surface">
              <div class="text-caption text-medium-emphasis font-weight-semibold">Productos Nuevos Creados</div>
              <div class="text-h4 font-weight-black text-success font-mono mt-1">
                {{ resultSummary?.created || 0 }}
              </div>
            </VCard>
          </VCol>
          <VCol cols="6" sm="5">
            <VCard variant="flat" class="pa-4 rounded-xl border bg-surface">
              <div class="text-caption text-medium-emphasis font-weight-semibold">Existentes Actualizados</div>
              <div class="text-h4 font-weight-black text-info font-mono mt-1">
                {{ resultSummary?.updated || 0 }}
              </div>
            </VCard>
          </VCol>
        </VRow>

        <VAlert
          v-if="resultSummary?.errors && resultSummary.errors.length > 0"
          type="warning"
          variant="tonal"
          density="compact"
          class="text-left rounded-lg"
        >
          <div class="font-weight-bold mb-1">Advertencias:</div>
          <div v-for="(err, idx) in resultSummary.errors" :key="idx" class="text-caption">
            • {{ err }}
          </div>
        </VAlert>
      </VCardText>

      <!-- Footer -->
      <VDivider />
      <VCardActions class="pa-3.5 px-5 justify-space-between align-center flex-wrap gap-2 bg-surface">
        <div v-if="step === 'preview'" class="text-caption text-medium-emphasis">
          Seleccionados: <strong class="text-high-emphasis">{{ selectedItems.length }}</strong>
          (<strong class="text-success">{{ selectedNewItems.length }}</strong> nuevos ·
          <strong class="text-info">{{ selectedExistingItems.length }}</strong> existentes)
        </div>
        <div v-else />

        <div class="d-flex align-center gap-2 ms-auto">
          <template v-if="step === 'upload'">
            <VBtn
              variant="outlined"
              color="secondary"
              prepend-icon="ri-close-line"
              :disabled="isParsing"
              class="rounded-lg px-5"
              @click="closeDialog"
            >
              Cerrar
            </VBtn>
          </template>

          <template v-else-if="step === 'preview'">
            <VBtn
              variant="outlined"
              color="secondary"
              prepend-icon="ri-close-line"
              :disabled="isSaving"
              class="rounded-lg px-5"
              @click="closeDialog"
            >
              Cancelar
            </VBtn>
            <VBtn
              color="primary"
              variant="elevated"
              prepend-icon="ri-save-3-line"
              :loading="isSaving"
              :disabled="selectedItems.length === 0"
              class="font-weight-bold rounded-lg px-5"
              @click="saveToCatalog"
            >
              Guardar {{ selectedItems.length }} en Catálogo
            </VBtn>
          </template>

          <template v-else>
            <VBtn
              color="primary"
              variant="elevated"
              prepend-icon="ri-check-line"
              class="font-weight-bold rounded-lg px-6"
              @click="closeDialog"
            >
              Finalizar y Ver Catálogo
            </VBtn>
          </template>
        </div>
      </VCardActions>
    </VCard>
  </VDialog>
</template>

<style scoped lang="scss">
.xml-dialog-header {
  background: linear-gradient(135deg, #6366f1 0%, #4338ca 100%);
  color: #ffffff;
  padding: 0.9rem 1.25rem;
}

.xml-header-avatar {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.18);
  border: 1.5px solid rgba(255, 255, 255, 0.28);
  display: flex;
  align-items: center;
  justify-content: center;
}

.xml-header-close-btn {
  color: #ffffff !important;
  background: rgba(255, 255, 255, 0.14) !important;
  border-radius: 8px !important;

  &:hover {
    background: rgba(255, 255, 255, 0.28) !important;
  }
}

.xml-dialog-body {
  background-color: rgba(var(--v-theme-on-surface), 0.02);
}

.xml-dropzone {
  border: 2px dashed rgba(var(--v-theme-primary), 0.35);
  background: rgba(var(--v-theme-primary), 0.03);
  transition: all 0.2s ease;

  &:hover,
  &.xml-dropzone-active {
    border-color: rgb(var(--v-theme-primary));
    background: rgba(var(--v-theme-primary), 0.07);
  }

  &.xml-dropzone-loading {
    pointer-events: none;
    opacity: 0.85;
  }
}

.xml-clean-list-table {
  width: 100%;
  border-collapse: collapse;

  thead th {
    background: #f8fafc;
    color: #475569;
    font-size: 0.7rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    padding: 10px 10px;
    border-bottom: 1px solid #e2e8f0;
    white-space: nowrap;
  }

  tbody tr.xml-list-row {
    border-bottom: 1px solid #f1f5f9;
    transition: background-color 0.15s ease, opacity 0.15s ease;

    &:hover {
      background-color: #f8fafc;
    }

    &.row-dimmed {
      opacity: 0.52;
    }

    &.row-logistics {
      background-color: #fffbeb;
    }

    &.row-expanded-parent {
      background-color: rgba(99, 102, 241, 0.04);
      border-bottom-color: transparent;
    }

    td {
      padding: 10px 10px;
      vertical-align: middle;
    }
  }

  tbody tr.xml-expand-row {
    background-color: #f8fafc;
    border-bottom: 1px solid #e2e8f0;
  }
}

.col-check {
  width: 38px;
  text-align: center;
  padding-left: 12px !important;
  padding-right: 4px !important;
}

.col-product {
  min-width: 340px;
}

.col-stock {
  width: 92px;
  white-space: nowrap;
}

.col-num {
  width: 108px;
  white-space: nowrap;
}

.col-act {
  width: 42px;
}

.native-check {
  width: 16px;
  height: 16px;
  accent-color: rgb(var(--v-theme-primary));
  cursor: pointer;
  vertical-align: middle;
}

.product-title-text {
  font-size: 0.84rem;
  font-weight: 700;
  color: #0f172a;
  line-height: 1.32;
  word-break: break-word;
}

.product-meta-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 4px;
}

.meta-badge {
  display: inline-flex;
  align-items: center;
  padding: 1px 7px;
  border-radius: 9999px;
  font-size: 0.65rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.03em;

  &.badge-new {
    background: #dcfce7;
    color: #15803d;
  }

  &.badge-existing {
    background: #dbeafe;
    color: #1d4ed8;
  }

  &.badge-warn {
    background: #fef3c7;
    color: #b45309;
  }
}

.meta-sku {
  font-size: 0.7rem;
  font-weight: 600;
  color: #475569;
  background: #f1f5f9;
  padding: 1px 6px;
  border-radius: 5px;
}

.iva-toggle-pill {
  border: 1px solid transparent;
  border-radius: 9999px;
  padding: 1px 7px;
  font-size: 0.65rem;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s ease;

  &.iva-on {
    background: #eef2ff;
    color: #4338ca;
    border-color: #c7d2fe;

    &:hover {
      background: #e0e7ff;
    }
  }

  &.iva-zero {
    background: #f1f5f9;
    color: #475569;
    border-color: #cbd5e1;

    &:hover {
      background: #e2e8f0;
    }
  }
}

// Controles compactos de Categoría y Marca individuales por producto
.inline-meta-controls {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 6px;
}

.inline-control-group {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.inline-control-lbl {
  font-size: 0.67rem;
  font-weight: 700;
  color: #64748b;
  text-transform: uppercase;
}

.inline-cat-wrapper {
  min-width: 215px;
  max-width: 245px;
}

.compact-v-cat-autocomplete {
  width: 190px;

  :deep(.v-field) {
    min-height: 28px !important;
    height: 28px !important;
    font-size: 0.73rem !important;
    border-radius: 6px !important;
    background-color: #ffffff;
    padding-inline-end: 4px !important;
  }

  :deep(.v-field__input) {
    min-height: 26px !important;
    padding-top: 2px !important;
    padding-bottom: 2px !important;
    padding-inline-start: 7px !important;
    font-size: 0.73rem !important;
    font-weight: 600 !important;
  }

  :deep(.v-field__append-inner),
  :deep(.v-field__clearable) {
    padding-top: 0 !important;
    align-items: center !important;
  }

  :deep(.v-icon) {
    font-size: 15px !important;
  }

  &.is-empty-required-ac :deep(.v-field__outline) {
    color: #f59e0b !important;
    --v-field-border-opacity: 0.9;
  }

  &.is-empty-required-ac :deep(.v-field) {
    background-color: #fffbeb;
  }
}

.compact-inline-brand {
  height: 28px;
  width: 112px;
  padding: 0 7px;
  font-size: 0.73rem;
  font-weight: 600;
  text-transform: uppercase;
  color: #1e293b;
  background-color: #ffffff;
  border: 1px solid #cbd5e1;
  border-radius: 6px;
  outline: none;

  &:focus {
    border-color: rgb(var(--v-theme-primary));
  }
}

.stock-chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 3px 9px;
  border-radius: 9999px;
  font-size: 0.74rem;
  line-height: 1.2;

  &.stock-chip-new {
    background: #ecfdf5;
    color: #065f46;
    border: 1px solid #a7f3d0;
  }

  &.stock-chip-existing {
    background: #eff6ff;
    color: #1e40af;
    border: 1px solid #bfdbfe;
  }
}

.compact-money-box {
  display: inline-flex;
  align-items: center;
  width: 88px;
  height: 30px;
  padding: 0 7px;
  border-radius: 7px;
  border: 1px solid #cbd5e1;
  background: #ffffff;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;

  &:focus-within {
    border-color: rgb(var(--v-theme-primary));
    box-shadow: 0 0 0 2px rgba(99, 102, 241, 0.14);
  }

  &.compact-money-pvp {
    border-color: rgba(16, 185, 129, 0.45);
    background: rgba(16, 185, 129, 0.03);
  }
}

.money-prefix {
  font-size: 0.74rem;
  font-weight: 600;
  color: #94a3b8;
  margin-right: 3px;
  user-select: none;
}

.compact-money-input {
  width: 100%;
  border: none;
  outline: none;
  background: transparent;
  text-align: right;
  font-size: 0.8rem;
  font-weight: 700;
  color: #0f172a;
  appearance: textfield;
  -moz-appearance: textfield;

  &::-webkit-outer-spin-button,
  &::-webkit-inner-spin-button {
    -webkit-appearance: none;
    margin: 0;
  }
}

.cell-subhint {
  font-size: 0.65rem;
  color: #64748b;
  margin-top: 3px;
  line-height: 1.2;
}

.min-w-0 {
  min-width: 0 !important;
}
</style>
