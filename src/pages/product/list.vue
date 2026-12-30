<script setup>
import { ref, onMounted, onActivated, watch, computed } from 'vue'
import { useRouter } from 'vue-router'
import { $api, getApiBaseUrl } from '@/utils/api'
import { useLoaderStore } from '@/stores/loader'
import ViewProduct from '@/components/inventory/product/ViewProduct.vue'
import DeleteProduct from '@/components/inventory/product/DeleteProdcut.vue'
import ImportProductsDialog from '@/components/inventory/product/ImportProductsDialog.vue'
import ImportProductsXmlDialog from '@/components/inventory/product/ImportProductsXmlDialog.vue'
import ProductQuickEditDialog from '@/components/inventory/product/ProductQuickEditDialog.vue'
import ProductStockDialog from '@/components/inventory/product/ProductStockDialog.vue'
import WorkshopConsumptionsDialog from '@/components/inventory/workshop/WorkshopConsumptionsDialog.vue'

// Router
const router = useRouter()
const loader = useLoaderStore()
import { usePermissions } from '@/composables/usePermissions'

const { can, isAdminOrSuperAdmin } = usePermissions()

// Opciones para el filtro de inventario
const inventoryStatusOptions = [
  { title: 'Todos', value: 'all' },
  { title: 'Inventariados', value: 'inventoried' },
  { title: 'Pendientes', value: 'pending' },
]

// Estado
const loading = ref(true)
const isInitialLoadDone = ref(false)
const products = ref([])
const searchFormRef = ref(null)
const productDialog = ref(false)
const selectedProduct = ref(null)
const deleteDialog = ref(false)
const productToDelete = ref(null)
const importDialog = ref(false)
const importXmlDialog = ref(false)
const workshopConsumptionsDialog = ref(false)

// Estados para diálogos de edición rápida
const quickEditDialog = ref(false)
const selectedQuickProduct = ref(null)
const quickEditTab = ref('stock')

const stockDialog = ref(false)
const selectedStockProduct = ref(null)

const brands = ref([])

// Formulario de búsqueda
const searchForm = ref({
  search: '',
  categorie_id: null,
  warehouse_id: null,
  unit_id: null,
  sucursale_id: null,
  disponibilidad: null,
  is_gift: null,
  inventory_status: 'all',
})

// Paginación
const currentPage = ref(1)
const itemsPerPage = ref(15)
const totalItems = ref(0)
const totalPages = ref(0)

const pagination = ref({
  total: 0,
  per_page: 15,
  current_page: 1,
  last_page: 1,
  from: 0,
  to: 0,
})

// Opciones para selects
const categories = ref([])
const warehouses = ref([])
const units = ref([])
const sucursales = ref([])

const disponibilidadOptions = [
  { title: 'Con stock', value: 'con_stock' },
  { title: 'Sin stock', value: 'sin_stock' },
  { title: 'Stock bajo', value: 'stock_bajo' },
]

const giftOptions = [
  { label: 'Productos Normales', value: 0 },
  { label: 'Regalos', value: 1 },
]

// Headers de la tabla
const headers = [
  { title: 'Imagen', key: 'imagen', sortable: false, width: '80px' },
  { title: 'Producto', key: 'description', sortable: false },
  { title: 'Categoría', key: 'categorie.title', sortable: false },
  { title: 'Almacén', key: 'warehouse.name', sortable: false },
  { title: 'Precio Venta', key: 'price_sale', sortable: false, align: 'end' },
  { title: 'Regalo', key: 'is_gift', sortable: false, width: '40px' },
  { title: 'Stock', key: 'stock', sortable: false, width: '100px' },
  { title: 'Estado', key: 'state', sortable: false, width: '100px' },
  { title: 'Acciones', key: 'actions', sortable: false, width: '90px' },
]

let productsAbortController = null

// Métodos
const searchProducts = async (silent = false) => {
  if (productsAbortController) {
    productsAbortController.abort()
  }
  const currentController = new AbortController()
  productsAbortController = currentController

  if (silent !== true || products.value.length === 0) {
    loading.value = true
  }
  try {
    const params = {
      page: currentPage.value,
      per_page: itemsPerPage.value,
      ...searchForm.value,
    }

    // Eliminar parámetros nulos o vacíos
    Object.keys(params).forEach(key => {
      if (params[key] === null || params[key] === '' || (key === 'inventory_status' && params[key] === 'all')) {
        delete params[key]
      }
    })

    const response = await $api('products', {
      params,
      signal: currentController.signal,
    })

    if (productsAbortController !== currentController) return

    if (response.status === 200) {
      // Acceder a los datos correctos: response.products.data
      products.value = response.products.data || []
      totalItems.value = response.total || 0
      totalPages.value = response.total_pages || 0
      pagination.value = {
        total: response.total || 0,
        per_page: response.per_page || 15,
        current_page: response.current_page || 1,
        last_page: response.total_pages || 1,
        from: response.from || 0,
        to: response.to || 0,
      }
    }
  } catch (error) {
    if (error?.name === 'AbortError' || error?.message?.includes('aborted')) return
    console.error('Error al buscar productos:', error)
  } finally {
    if (productsAbortController === currentController) {
      loading.value = false
      isInitialLoadDone.value = true
    }
  }
}

const clearSearch = () => {
  searchForm.value = {
    search: '',
    categorie_id: null,
    warehouse_id: null,
    unit_id: null,
    sucursale_id: null,
    disponibilidad: null,
    is_gift: null,
    inventory_status: 'all',
  }
  currentPage.value = 1
  searchProducts()
}

// Métricas computadas y filtros
const inStockCount = computed(() => {
  return products.value.filter(p => (parseFloat(p.stock) || 0) > 0).length
})

const lowOrNoStockCount = computed(() => {
  return products.value.filter(p => (parseFloat(p.stock) || 0) <= 0).length
})

const hasActiveFilters = computed(() => {
  return !!(
    (searchForm.value.search && searchForm.value.search.trim()) ||
    searchForm.value.categorie_id ||
    searchForm.value.warehouse_id ||
    searchForm.value.unit_id ||
    searchForm.value.disponibilidad ||
    (searchForm.value.inventory_status && searchForm.value.inventory_status !== 'all')
  )
})

const resetFilters = () => {
  clearSearch()
}

// Decodificar entidades HTML (&eacute;, &#XE9;, &#233;, etc.) para mostrar texto limpio
const decodeProductDescription = desc => {
  if (!desc) return ''
  return desc
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#([0-9]+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
    .replace(/&([a-z]+);/gi, match => {
      const entities = {
        amp: '&', lt: '<', gt: '>', quot: '"', apos: "'",
        eacute: 'é', Eacute: 'É', aacute: 'á', Aacute: 'Á',
        iacute: 'í', Iacute: 'Í', oacute: 'ó', Oacute: 'Ó',
        uacute: 'ú', Uacute: 'Ú', ntilde: 'ñ', Ntilde: 'Ñ',
      }
      return entities[match.slice(1, -1)] || match
    })
}

// Control de fallos de carga de imágenes e iniciales
const failedImages = ref(new Set())

const handleImageError = id => {
  failedImages.value.add(id)
}

const hasValidImage = item => {
  return !!item?.imagen && !failedImages.value.has(item.id)
}

// Obtener las dos primeras iniciales del producto/repuesto
const getProductInitials = desc => {
  if (!desc) return 'PR'
  const clean = decodeProductDescription(desc).trim()
  const words = clean.split(/\s+/).filter(w => w.length > 0)

  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase()
  }
  if (words.length === 1 && words[0].length >= 2) {
    return words[0].substring(0, 2).toUpperCase()
  }
  return clean.substring(0, 2).toUpperCase() || 'PR'
}

// Generar color armónico tonal para el avatar según el nombre
const getProductAvatarColor = text => {
  const colors = ['primary', 'info', 'success', 'warning', 'secondary', 'deep-purple']
  if (!text) return 'primary'
  let hash = 0
  for (let i = 0; i < text.length; i++) {
    hash = text.charCodeAt(i) + ((hash << 5) - hash)
  }
  return colors[Math.abs(hash) % colors.length]
}

const getStockColor = (stock, minStock) => {
  if (stock === 0) return 'error'
  if (stock <= minStock) return 'warning'

  return 'success'
}

const viewProduct = product => {
  console.log('Ver producto:', product)
  selectedProduct.value = product
  productDialog.value = true
}

const openProductDialog = product => {
  selectedProduct.value = product
  productDialog.value = true
}

const editProduct = product => {
  console.log('Editar producto:', product)

  // Navegar a página de edición
  router.push(`/product/edit/${product.id}`)
}

const deleteProduct = product => {
  console.log('Eliminar producto:', product)
  productToDelete.value = product
  deleteDialog.value = true
}

const handleProductDeleted = () => {
  console.log('🗑️ handleProductDeleted llamado', productToDelete.value)

  // Eliminar el producto de la lista localmente
  if (productToDelete.value) {
    const index = products.value.findIndex(p => p.id === productToDelete.value.id)

    console.log('📍 Índice encontrado:', index)

    if (index > -1) {
      products.value.splice(index, 1)
      console.log('✅ Producto eliminado de la lista')

      // Actualizar el total de paginación
      if (pagination.value.total > 0) {
        pagination.value.total -= 1
        console.log('📊 Total actualizado:', pagination.value.total)
      }
    }
  }

  // Cerrar el diálogo y limpiar el producto seleccionado inmediatamente
  console.log('🔒 Cerrando diálogo desde list.vue')
  deleteDialog.value = false
  productToDelete.value = null
  console.log('🔒 Diálogo cerrado y producto limpiado')
}


const importProducts = () => {
  importDialog.value = true
}

const handleProductsImported = () => {
  currentPage.value = 1
  searchProducts()
  importDialog.value = false
}

// Cargar datos iniciales
const loadInitialData = async () => {
  try {
    // Cargar categorías y configuración
    const categoriesResponse = await $api('products/config')

    console.log('📊 Respuesta de categorías:', categoriesResponse)
    if (categoriesResponse.status === 200) {
      categories.value = categoriesResponse.data.categories || []
      warehouses.value = categoriesResponse.data.warehouses || []
      units.value = categoriesResponse.data.units || []
      brands.value = categoriesResponse.data.brands || []

      // TODO: Cargar sucursales cuando esté disponible
    }
  } catch (error) {
    console.error('Error al cargar datos iniciales:', error)
  }
}

// Métodos para Diálogos de Edición Rápida (Móvil y Escritorio)
const openQuickEdit = (product, tab = 'stock') => {
  selectedQuickProduct.value = product
  if (product?.item_type == 2) {
    // Si es un servicio, no se puede modificar stock ni categoría
    tab = 'price'
  }
  quickEditTab.value = (tab === 'all' || !tab) ? 'stock' : tab
  quickEditDialog.value = true
}

const openStockDialog = product => {
  if (product?.item_type == 2) return
  selectedStockProduct.value = product
  stockDialog.value = true
}

const handleProductUpdated = updatedProduct => {
  if (!updatedProduct) return

  const index = products.value.findIndex(p => p.id === updatedProduct.id)
  if (index !== -1) {
    const existing = products.value[index]
    const updatedCategorie = updatedProduct.categorie || categories.value.find(c => c.id === updatedProduct.product_categorie_id) || existing.categorie

    products.value[index] = {
      ...existing,
      ...updatedProduct,
      categorie: updatedCategorie,
    }
  }
}

const buildQueryParams = () => {
  const token = localStorage.getItem('token') || ''
  let query_params = ""
  if (token) {
    query_params += "&token=" + encodeURIComponent(token)
  }
  if (searchForm.value.search) {
    query_params += "&search=" + encodeURIComponent(searchForm.value.search)
  }
  if (searchForm.value.categorie_id) {
    query_params += "&categorie_id=" + searchForm.value.categorie_id
  }
  if (searchForm.value.warehouse_id) {
    query_params += "&warehouse_id=" + searchForm.value.warehouse_id
  }
  if (searchForm.value.unit_id) {
    query_params += "&unit_id=" + searchForm.value.unit_id
  }
  if (searchForm.value.disponibilidad) {
    query_params += "&disponibilidad=" + encodeURIComponent(searchForm.value.disponibilidad)
  }
  if (searchForm.value.inventory_status && searchForm.value.inventory_status !== 'all') {
    query_params += "&inventory_status=" + searchForm.value.inventory_status
  }

  return query_params
}

const getAuthTokenQuery = () => {
  const token = localStorage.getItem('token') || localStorage.getItem('accessToken') || ''

  return token ? `&token=${encodeURIComponent(token)}` : ''
}

const downloadExcelCategory = () => {
  window.open(getApiBaseUrl() + "products-excel?format=category&z=1" + buildQueryParams() + getAuthTokenQuery(), '_blank')
}

const downloadExcelStandard = () => {
  window.open(getApiBaseUrl() + "products-excel?format=standard&z=1" + buildQueryParams() + getAuthTokenQuery(), '_blank')
}

const downloadPdf = () => {
  window.open(getApiBaseUrl() + "products-pdf?z=1" + buildQueryParams() + getAuthTokenQuery(), '_blank')
}


// Montar componente
let isFirstActivation = true

onMounted(() => {
  loadInitialData()
  searchProducts()
})

onActivated(() => {
  if (isFirstActivation) {
    isFirstActivation = false

    return
  }
  searchProducts(true)
})

// Watcher para monitorear el diálogo
watch(deleteDialog, newValue => {
  console.log('👀 deleteDialog cambió a:', newValue)
})

// Watcher para resetear página cuando cambia la búsqueda de texto (con debounce)
let filterTimeout = null
watch(() => searchForm.value.search, () => {
  currentPage.value = 1
  if (filterTimeout) clearTimeout(filterTimeout)
  filterTimeout = setTimeout(() => {
    searchProducts()
  }, 350)
})

// Watcher inmediato para filtros de selección (Stock, Almacén, Inventario, etc.)
watch([
  () => searchForm.value.categorie_id,
  () => searchForm.value.warehouse_id,
  () => searchForm.value.unit_id,
  () => searchForm.value.disponibilidad,
  () => searchForm.value.inventory_status,
], () => {
  currentPage.value = 1
  if (filterTimeout) clearTimeout(filterTimeout)
  searchProducts()
})
</script>

<template>
  <div class="pa-4 pa-sm-6 products-management-page">
    <!-- Encabezado Principal y Acciones -->
    <div class="d-flex align-center justify-space-between flex-wrap gap-4 mb-5">
      <div>
        <h1 class="text-h4 font-weight-bold mb-1 d-flex align-center">
          <VAvatar size="42" color="primary" variant="tonal" rounded="lg" class="me-3">
            <VIcon icon="ri-box-3-line" size="26" />
          </VAvatar>
          Inventario de Productos
        </h1>
        <p class="text-medium-emphasis mb-0 d-none d-sm-block">
          Catálogo de repuestos, insumos, accesorios y control de inventario en almacenes
        </p>
      </div>

      <div class="d-flex align-center justify-end gap-2 flex-wrap ms-auto crud-header-actions">
        <VBtn color="warning" variant="tonal" prepend-icon="ri-archive-line" class="font-weight-medium"
          @click="workshopConsumptionsDialog = true">
          Insumos de Taller
        </VBtn>

        <!-- Menú Unificado de Importación, Exportación y Reportes -->
        <VMenu
          v-if="can('import_xml') || can('register_product') || can('export_data') || can('list_product')"
          location="bottom end"
          transition="scale-transition"
        >
          <template #activator="{ props }">
            <VBtn v-bind="props" color="info" variant="flat"
              prepend-icon="ri-arrow-up-down-line" append-icon="ri-arrow-down-s-line" class="font-weight-medium">
              Importar / Exportar
            </VBtn>
          </template>
          <VList density="comfortable" class="py-2" elevation="6" rounded="lg" min-width="290">
            <!-- Sección Importar -->
            <template v-if="can('import_xml') || can('register_product')">
              <VListSubheader class="text-caption font-weight-bold text-uppercase text-medium-emphasis">
                Importar al Catálogo
              </VListSubheader>
              <VListItem prepend-icon="ri-file-code-line" class="text-primary font-weight-medium cursor-pointer"
                @click="importXmlDialog = true">
                <VListItemTitle class="font-weight-bold">
                  Importar desde XML
                </VListItemTitle>
                <VListItemSubtitle class="text-caption">
                  Leer factura SRI directo al catálogo (sin compras/Kardex)
                </VListItemSubtitle>
              </VListItem>
              <VListItem prepend-icon="ri-upload-2-line" class="text-info font-weight-medium cursor-pointer"
                @click="importProducts">
                <VListItemTitle class="font-weight-bold">
                  Importar desde Excel
                </VListItemTitle>
                <VListItemSubtitle class="text-caption">
                  Carga masiva de productos (.xlsx, .xls, .csv)
                </VListItemSubtitle>
              </VListItem>
              <VDivider v-if="can('export_data') || can('list_product')" class="my-1.5" />
            </template>

            <!-- Sección Exportar / Reportes -->
            <template v-if="can('export_data') || can('list_product')">
              <VListSubheader class="text-caption font-weight-bold text-uppercase text-medium-emphasis">
                Exportar / Reportes
              </VListSubheader>
              <VListItem prepend-icon="ri-file-pdf-2-line" class="text-error font-weight-medium cursor-pointer"
                @click="downloadPdf">
                <VListItemTitle class="font-weight-bold">
                  Reporte PDF
                </VListItemTitle>
                <VListItemSubtitle class="text-caption">
                  Por categorías con métricas y subtotales
                </VListItemSubtitle>
              </VListItem>
              <VListItem prepend-icon="ri-file-excel-2-line" class="text-success font-weight-medium cursor-pointer"
                @click="downloadExcelCategory">
                <VListItemTitle class="font-weight-bold">
                  Excel por Categorías
                </VListItemTitle>
                <VListItemSubtitle class="text-caption">
                  Organizado por categorías con subtotales
                </VListItemSubtitle>
              </VListItem>
              <VListItem prepend-icon="ri-table-line" class="text-primary font-weight-medium cursor-pointer"
                @click="downloadExcelStandard">
                <VListItemTitle class="font-weight-bold">
                  Excel Estándar / Plantilla
                </VListItemTitle>
                <VListItemSubtitle class="text-caption">
                  Formato base para importar o editar productos
                </VListItemSubtitle>
              </VListItem>
            </template>
          </VList>
        </VMenu>

        <VBtn v-if="can('register_product')" color="primary" prepend-icon="ri-add-line" to="/product/add"
          class="elevation-2 font-weight-bold">
          Agregar Producto
        </VBtn>
      </div>
    </div>


    <!-- Barra de Métricas Rápidas (KPIs Interactivos) -->
    <VRow class="mb-4 d-none d-sm-flex" dense>
      <VCol cols="12" sm="4">
        <VCard
          class="kpi-stat-card elevation-0 border rounded-xl pa-3.5 bg-surface d-flex align-center gap-3 cursor-pointer"
          :class="{ 'active-kpi-card': !searchForm.disponibilidad }"
          @click="searchForm.disponibilidad = null">
          <VAvatar size="46" color="primary" variant="tonal" rounded="lg">
            <VIcon icon="ri-box-3-line" size="24" />
          </VAvatar>
          <div>
            <div class="text-caption text-medium-emphasis font-weight-medium">
              Total Productos
            </div>
            <div class="text-h6 font-weight-bold text-high-emphasis">
              {{ totalItems }} <span class="text-caption text-disabled font-weight-regular">&nbsp; en catálogo</span>
            </div>
          </div>
        </VCard>
      </VCol>

      <VCol cols="12" sm="4">
        <VCard
          class="kpi-stat-card elevation-0 border rounded-xl pa-3.5 bg-surface d-flex align-center gap-3 cursor-pointer"
          :class="{ 'active-kpi-card-success': searchForm.disponibilidad === 'con_stock' }"
          @click="searchForm.disponibilidad = searchForm.disponibilidad === 'con_stock' ? null : 'con_stock'">
          <VAvatar size="46" color="success" variant="tonal" rounded="lg">
            <VIcon icon="ri-checkbox-circle-line" size="24" />
          </VAvatar>
          <div>
            <div class="text-caption text-medium-emphasis font-weight-medium">
              Con Stock Disponible
            </div>
            <div class="text-h6 font-weight-bold text-success">
              {{ inStockCount }} <span class="text-caption text-disabled font-weight-regular">&nbsp; en página</span>
            </div>
          </div>
        </VCard>
      </VCol>

      <VCol cols="12" sm="4">
        <VCard
          class="kpi-stat-card elevation-0 border rounded-xl pa-3.5 bg-surface d-flex align-center gap-3 cursor-pointer"
          :class="{ 'active-kpi-card-warning': searchForm.disponibilidad === 'sin_stock' }"
          @click="searchForm.disponibilidad = searchForm.disponibilidad === 'sin_stock' ? null : 'sin_stock'">
          <VAvatar size="46" color="warning" variant="tonal" rounded="lg">
            <VIcon icon="ri-alert-line" size="24" />
          </VAvatar>
          <div>
            <div class="text-caption text-medium-emphasis font-weight-medium">
              Stock Agotado / Bajo
            </div>
            <div class="text-h6 font-weight-bold text-warning">
              {{ lowOrNoStockCount }} <span class="text-caption text-disabled font-weight-regular">&nbsp; requieren
                reposición</span>
            </div>
          </div>
        </VCard>
      </VCol>
    </VRow>

    <!-- Filtros y Búsqueda -->
    <VCard class="rounded-xl border elevation-0 mb-5 bg-surface">
      <VCardText class="pa-4">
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

        <VRow dense class="gap-y-3 align-center">
          <!-- 6 columnas fijas para Buscar producto -->
          <VCol cols="12" md="6">
            <VTextField v-model="searchForm.search" label="Buscar producto"
              placeholder="Descripción, SKU, código auxiliar..." prepend-inner-icon="ri-search-2-line"
              variant="outlined" density="comfortable" hide-details="auto" clearable color="primary"
              :loading="loading" />
          </VCol>

          <!-- 6 columnas restantes repartidas entre los filtros visibles -->
          <VCol cols="12" md="6">
            <div class="d-flex ga-2 filtros-derechos">
              <VSelect v-model="searchForm.categorie_id" :items="categories" item-title="title" item-value="id"
                label="Categoría" placeholder="Todas" prepend-inner-icon="ri-folder-line" variant="outlined"
                density="comfortable" hide-details="auto" clearable color="primary" class="filtro-flex" />

              <!-- Filtro de Stock -->
              <VSelect v-model="searchForm.disponibilidad" :items="disponibilidadOptions" item-title="title"
                item-value="value" label="Stock" placeholder="Todos" prepend-inner-icon="ri-stack-line"
                variant="outlined" density="comfortable" hide-details="auto" clearable color="primary"
                class="filtro-flex" />

              <!-- Filtros de Almacén y Unidad ocultos temporalmente -->
              <!--
              <VSelect v-model="searchForm.warehouse_id" :items="warehouses" item-title="name" item-value="id"
                label="Almacén" placeholder="Todos" prepend-inner-icon="ri-store-2-line" variant="outlined"
                density="comfortable" hide-details="auto" clearable color="primary" class="filtro-flex" />

              <VSelect v-model="searchForm.unit_id" :items="units" item-title="name" item-value="id" label="Unidad"
                placeholder="Todas" prepend-inner-icon="ri-ruler-line" variant="outlined" density="comfortable"
                hide-details="auto" clearable color="primary" class="filtro-flex" />
              -->

              <!-- Filtro de Estado de Inventariado (Solo Superadmin y Administrador) -->
              <VSelect v-if="isAdminOrSuperAdmin" v-model="searchForm.inventory_status" :items="inventoryStatusOptions"
                item-title="title" item-value="value" label="Inventario" prepend-inner-icon="ri-survey-line"
                variant="outlined" density="comfortable" hide-details="auto" color="primary"
                class="filtro-flex filtro-flex--compacto" />
            </div>
          </VCol>
        </VRow>
      </VCardText>
    </VCard>

    <!-- ESTADO VACÍO (Solo si no está cargando y no hay productos) -->
    <VCard v-if="!loading && isInitialLoadDone && (!products || products.length === 0)"
      class="rounded-xl border elevation-0 pa-10 text-center bg-surface my-4">
      <VAvatar size="76" color="primary" variant="tonal" class="mb-4">
        <VIcon size="38" icon="ri-box-3-line" />
      </VAvatar>
      <h3 class="text-h5 font-weight-bold text-high-emphasis mb-2">
        No se encontraron productos
      </h3>
      <p class="text-body-1 text-medium-emphasis mb-5 mx-auto" style="max-width: 480px;">
        Intenta ajustar los criterios de búsqueda o agrega un nuevo repuesto a tu inventario.
      </p>
      <div class="d-flex justify-center gap-3">
        <VBtn v-if="hasActiveFilters" variant="outlined" color="secondary" prepend-icon="ri-filter-off-line"
          @click="resetFilters">
          Restablecer Filtros
        </VBtn>
        <VBtn v-if="can('register_product')" color="primary" prepend-icon="ri-add-line" to="/product/add">
          Agregar Producto
        </VBtn>
      </div>
    </VCard>

    <!-- LISTADO DE PRODUCTOS (MÓVIL Y ESCRITORIO CON SKELETON INTEGRADO) -->
    <div v-else>
      <!-- VISTA MÓVIL: TARJETAS TOUCH-FRIENDLY (d-md-none) -->
      <div class="d-md-none d-flex flex-column gap-3 mb-4">
        <!-- Skeleton Móvil mientras carga -->
        <template v-if="loading">
          <VCard v-for="n in 4" :key="'skel-mob-prod-' + n" class="mobile-product-card elevation-0 pa-4">
            <div class="d-flex align-center gap-3 mb-3">
              <div class="shimmer-button rounded-lg flex-shrink-0" style="width: 48px; height: 48px;" />
              <div class="flex-grow-1">
                <div class="shimmer-line w-40 mb-1.5" />
                <div class="shimmer-line w-75 mb-1.5" />
                <div class="shimmer-line w-50" />
              </div>
            </div>
            <div class="d-flex justify-space-between align-center pt-2 border-t">
              <div class="shimmer-line w-30" />
              <div class="shimmer-chip" style="width: 80px;" />
            </div>
          </VCard>
        </template>

        <!-- Tarjetas reales de productos -->
        <template v-else>
          <VCard v-for="item in products" :key="'mobile-prod-' + item.id" class="mobile-product-card elevation-0">
            <!-- Fila superior: Imagen + Info básica + Estado -->
            <div class="mobile-card-top">
              <div class="mobile-card-thumb cursor-pointer" @click="viewProduct(item)">
                <img v-if="hasValidImage(item)" :src="item.imagen" :alt="decodeProductDescription(item.description)"
                  loading="lazy" style="width: 100%; height: 100%; object-fit: cover;"
                  @error="handleImageError(item.id)">
                <div v-else class="w-100 h-100 d-flex align-center justify-center rounded-lg" :style="{
                  backgroundColor: `rgba(var(--v-theme-${getProductAvatarColor(item.description)}), 0.14)`,
                  color: `rgb(var(--v-theme-${getProductAvatarColor(item.description)}))`
                }" :title="decodeProductDescription(item.description)">
                  <span class="font-weight-bold font-mono" style="font-size: 0.88rem; letter-spacing: 0.05em;">
                    {{ getProductInitials(item.description) }}
                  </span>
                </div>
              </div>

              <div style="flex: 1; min-width: 0;">
                <div class="d-flex align-center justify-space-between gap-1 mb-1">
                  <span class="text-caption font-mono font-weight-bold text-medium-emphasis">
                    SKU: <strong class="text-primary">{{ item.sku || 'S/C' }}</strong>
                  </span>
                  <div class="status-pill-clean" :class="parseInt(item.state) === 1 ? 'status-paid' : 'status-pending'">
                    <span class="status-dot" />
                    <span>{{ parseInt(item.state) === 1 ? 'Activo' : 'Inactivo' }}</span>
                  </div>
                </div>

                <div class="mobile-card-title cursor-pointer text-truncate"
                  :title="decodeProductDescription(item.description)" @click="viewProduct(item)">
                  {{ decodeProductDescription(item.description) }}
                </div>

                <div class="mobile-card-meta">
                  <VChip size="x-small" variant="tonal" color="primary" class="font-weight-medium"
                    :class="{ 'cursor-pointer': item.item_type != 2 }"
                    @click="item.item_type != 2 ? openQuickEdit(item, 'category') : null">
                    {{ item.categorie?.title || 'Sin Categoría' }}
                  </VChip>
                  <VChip v-if="item.brand" size="x-small" variant="outlined" color="secondary"
                    :class="{ 'cursor-pointer': item.item_type != 2 }"
                    @click="item.item_type != 2 ? openQuickEdit(item, 'category') : null">
                    {{ item.brand }}
                  </VChip>
                  <!-- Indicador de Inventariado en Móvil -->
                  <VChip v-if="isAdminOrSuperAdmin" size="x-small"
                    :color="item.inventoried_at ? 'success' : 'secondary'"
                    :variant="item.inventoried_at ? 'tonal' : 'outlined'" class="font-weight-medium">
                    <VIcon :icon="item.inventoried_at ? 'ri-checkbox-circle-fill' : 'ri-time-line'" size="12"
                      class="me-1" />
                    {{ item.inventoried_at ? 'Inventariado' : 'Pendiente' }}
                    <VTooltip activator="parent" location="top">
                      {{ item.inventoried_at ? `Inventariado: ${item.inventoried_at}` : 'Pendiente de re-inventario' }}
                    </VTooltip>
                  </VChip>
                </div>
              </div>
            </div>

            <!-- Cuadrícula de estadísticas: Precio Final y Stock interactivos -->
            <div class="mobile-card-stats-grid">
              <div class="stat-col cursor-pointer" title="Toca para editar precio de venta"
                @click="openQuickEdit(item, 'price')">
                <div class="d-flex align-center justify-space-between">
                  <span class="stat-label">P.V.P Final</span>
                  <VIcon icon="ri-edit-line" size="14" color="success" />
                </div>
                <span class="stat-val text-success">
                  ${{ ((item.price_sale || 0) * (1 + (item.tax_rate || 0) / 100)).toFixed(2) }}
                </span>
              </div>

              <div class="stat-col" :class="{ 'cursor-pointer': item.item_type == 1 }"
                :title="item.item_type == 1 ? 'Toca para ajuste rápido de stock' : ''"
                @click="item.item_type == 1 ? openStockDialog(item) : null">
                <div class="d-flex align-center justify-space-between">
                  <span class="stat-label">Stock Actual</span>
                  <VIcon v-if="item.item_type == 1" icon="ri-edit-line" size="14" color="primary" />
                </div>
                <span v-if="item.item_type == 1" class="stat-val"
                  :class="(item.stock || 0) > 0 ? 'text-primary' : 'text-error'">
                  {{ item.stock || 0 }} <span class="text-caption text-disabled">{{ item.unit?.name || 'UND' }}</span>
                </span>
                <span v-else class="stat-val text-medium-emphasis">Servicio</span>
              </div>
            </div>

            <!-- Acciones en móvil: Botón Edición Rápida + Menú 3 puntos -->
            <div class="mobile-card-actions">
              <VBtn v-if="can('edit_product')" color="primary" variant="tonal" size="small"
                prepend-icon="ri-flashlight-line" class="btn-quick-edit font-weight-bold"
                @click="openQuickEdit(item, item.item_type == 2 ? 'price' : 'stock')">
                Edición Rápida
              </VBtn>

              <!-- Menú de 3 puntos en tarjeta móvil -->
              <VBtn size="small" color="secondary" variant="tonal" icon="ri-more-2-line" title="Más Opciones">
                <VIcon icon="ri-more-2-line" size="18" />
                <VMenu activator="parent" transition="slide-y-transition" align="end" location="bottom end">
                  <VList density="compact" class="py-1 rounded-lg elevation-4 border" min-width="190">
                    <!-- Ajustar Stock -->
                    <VListItem v-if="can('edit_product') && item.item_type == 1" prepend-icon="ri-box-3-line"
                      title="Ajustar Stock" class="text-body-2" @click="openStockDialog(item)" />

                    <!-- Ver Detalle -->
                    <VListItem prepend-icon="ri-eye-line" title="Ver Detalle" class="text-body-2"
                      @click="viewProduct(item)" />

                    <!-- Editar Completo -->
                    <VListItem v-if="can('edit_product')" prepend-icon="ri-pencil-line" title="Editar Completo"
                      class="text-warning text-body-2" @click="editProduct(item)" />

                    <VDivider v-if="can('delete_product')" class="my-1" />

                    <!-- Eliminar Producto -->
                    <VListItem v-if="can('delete_product')" prepend-icon="ri-delete-bin-line" title="Eliminar Producto"
                      class="text-error text-body-2" @click="deleteProduct(item)" />
                  </VList>
                </VMenu>
              </VBtn>
            </div>
          </VCard>
        </template>
      </div>
      <!-- VISTA ESCRITORIO: TABLA MODERNA (d-none d-md-block) -->
      <VCard class="rounded-xl border overflow-hidden elevation-0 bg-surface d-none d-md-block">
        <VTable hover class="products-modern-table overflow-x-auto">
          <thead>
            <tr>
              <th class="text-center font-weight-bold text-uppercase py-3" style="width: 72px;">
                Img
              </th>
              <th class="text-left font-weight-bold text-uppercase py-3" style="min-width: 300px;">
                Producto / Repuesto
              </th>
              <th class="text-left font-weight-bold text-uppercase py-3" style="width: 165px;">
                Categoría & Marca
              </th>
              <th class="text-right font-weight-bold text-uppercase py-3" style="width: 115px;">
                P.V.P
              </th>
              <th class="text-center font-weight-bold text-uppercase py-3" style="width: 110px;">
                Stock
              </th>
              <th class="text-center font-weight-bold text-uppercase py-3" style="width: 130px;">
                Acciones
              </th>
            </tr>
          </thead>
          <tbody>
            <!-- Skeleton Rows en tabla de escritorio -->
            <template v-if="loading">
              <tr v-for="n in (itemsPerPage || 6)" :key="'skel-row-' + n" class="skeleton-row align-middle">
                <td class="py-4 text-center" style="width: 72px;">
                  <div class="shimmer-circle mx-auto" style="width: 36px; height: 36px;" />
                </td>
                <td class="py-4">
                  <div class="shimmer-line w-75 mb-2" />
                  <div class="shimmer-line w-40" />
                </td>
                <td class="py-4">
                  <div class="shimmer-line w-60 mb-1" />
                  <div class="shimmer-line w-40" />
                </td>
                <td class="py-4 text-right" style="width: 115px;">
                  <div class="shimmer-line w-50 ms-auto" />
                </td>
                <td class="py-4 text-center" style="width: 110px;">
                  <div class="shimmer-line w-40 mx-auto" />
                </td>
                <td class="py-4 text-center" style="width: 130px;">
                  <div class="shimmer-button rounded mx-auto" />
                </td>
              </tr>
            </template>

            <!-- Filas reales de productos -->
            <template v-else>
              <tr v-for="item in products" :key="item.id" class="product-table-row">
                <!-- Imagen o Iniciales en círculo con indicador de estado (punto verde Activo / X roja Inactivo) -->
                <td class="text-center py-3">
                  <div class="position-relative d-inline-flex align-center justify-center">
                    <VAvatar v-if="hasValidImage(item)" size="38" rounded="circle"
                      class="cursor-pointer border overflow-hidden" @click="openProductDialog(item)">
                      <img :src="item.imagen" :alt="decodeProductDescription(item.description)" loading="lazy"
                        decoding="async" class="w-100 h-100" style="object-fit: cover;"
                        @error="handleImageError(item.id)">
                    </VAvatar>
                    <VAvatar v-else :color="getProductAvatarColor(item.description)" variant="tonal" size="38"
                      rounded="circle" class="cursor-pointer font-weight-bold"
                      style="font-size: 0.82rem; letter-spacing: 0.04em;"
                      :title="decodeProductDescription(item.description)" @click="openProductDialog(item)">
                      <span class="font-mono">{{ getProductInitials(item.description) }}</span>
                    </VAvatar>

                    <VTooltip location="top">
                      <template #activator="{ props: statusTipProps }">
                        <span v-if="parseInt(item.state) === 1" v-bind="statusTipProps"
                          class="position-absolute"
                          style="bottom: 0; right: 0; width: 12px; height: 12px; border-radius: 50%; background-color: #22c55e; border: 2px solid rgb(var(--v-theme-surface)); box-shadow: 0 1px 2px rgba(0,0,0,0.18);" />
                        <span v-else v-bind="statusTipProps"
                          class="position-absolute d-inline-flex align-center justify-center"
                          style="bottom: -1px; right: -1px; width: 15px; height: 15px; border-radius: 50%; background-color: #ef4444; color: #ffffff; border: 2px solid rgb(var(--v-theme-surface)); box-shadow: 0 1px 2px rgba(0,0,0,0.2);">
                          <VIcon icon="ri-close-line" size="10" />
                        </span>
                      </template>
                      <span>{{ parseInt(item.state) === 1 ? 'Activo' : 'Inactivo' }}</span>
                    </VTooltip>
                  </div>
                </td>

                <!-- Producto -->
                <td class="py-3" style="width: 100%; max-width: 0;">
                  <div class="d-flex flex-column gap-0.5 min-w-0 w-100">
                    <div
                      class="font-weight-bold text-high-emphasis text-body-2 cursor-pointer hover-underline text-truncate w-100"
                      :title="decodeProductDescription(item.description)"
                      @click="viewProduct(item)">
                      {{ decodeProductDescription(item.description) }}
                    </div>
                    <div class="d-flex align-center gap-2 text-caption font-mono flex-wrap">
                      <span class="text-medium-emphasis">SKU: <strong class="text-primary font-weight-bold">{{ item.sku
                        || 'S/C' }}</strong></span>
                      <span v-if="item.code_aux" class="text-medium-emphasis">• Cód. Aux.: <strong
                          class="text-high-emphasis">{{ item.code_aux }}</strong></span>
                    </div>
                  </div>
                </td>

                <!-- Categoría & Marca (Marca más pequeña, clicable para edición rápida solo si NO es servicio) -->
                <td class="py-3">
                  <div class="d-flex flex-column" style="gap: 2px;">
                    <span class="text-caption text-medium-emphasis font-weight-medium text-truncate"
                      style="max-width: 155px; font-size: 0.78rem; line-height: 1.25;"
                      :class="{ 'cursor-pointer hover-underline': item.item_type != 2 }"
                      :title="item.item_type != 2 ? `${item.categorie?.title || 'Sin Categoría'} (Clic para editar)` : (item.categorie?.title || 'Sin Categoría')"
                      @click="item.item_type != 2 ? openQuickEdit(item, 'category') : null">
                      {{ item.categorie?.title || 'Sin Categoría' }}
                    </span>
                    <span v-if="item.brand" class="text-disabled text-truncate"
                      style="max-width: 155px; font-size: 0.67rem; line-height: 1.2;"
                      :class="{ 'cursor-pointer hover-underline': item.item_type != 2 }"
                      :title="item.item_type != 2 ? `Marca: ${item.brand} (Clic para editar)` : `Marca: ${item.brand}`"
                      @click="item.item_type != 2 ? openQuickEdit(item, 'category') : null">
                      Marca: <strong class="font-weight-semibold">{{ item.brand }}</strong>
                    </span>
                  </div>
                </td>

                <!-- Precio Venta Final (Clicable para editar precio) -->
                <td class="text-right py-3">
                  <span class="font-mono font-weight-bold text-body-1 text-high-emphasis cursor-pointer hover-underline"
                    title="Clic para editar precio de venta" @click="openQuickEdit(item, 'price')">
                    ${{ ((item.price_sale || 0) * (1 + (item.tax_rate || 0) / 100)).toFixed(2) }}
                  </span>
                </td>

                <!-- Stock + indicador discreto de inventariado -->
                <td class="text-center py-3" style="white-space: nowrap;">
                  <div class="d-inline-flex align-center justify-center gap-1.5">
                    <span v-if="item.item_type == 1"
                      class="font-mono font-weight-bold text-body-2 px-2 py-0.5 rounded cursor-pointer hover-scale d-inline-block"
                      :class="(item.stock || 0) > 0 ? 'bg-success-lighten-5 text-success' : 'bg-error-lighten-5 text-error'"
                      title="Clic para ajuste rápido de stock" @click="openStockDialog(item)">
                      {{ item.stock || 0 }}
                    </span>
                    <span v-else class="text-caption text-medium-emphasis font-weight-medium">
                      Serv.
                    </span>

                    <VTooltip v-if="isAdminOrSuperAdmin" location="top">
                      <template #activator="{ props: tooltipProps }">
                        <span v-bind="tooltipProps" class="d-inline-flex align-center justify-center cursor-pointer">
                          <VIcon v-if="item.inventoried_at" icon="ri-checkbox-circle-fill" color="success" size="14" />
                          <VIcon v-else icon="ri-time-line" color="secondary" size="13" style="opacity: 0.45;" />
                        </span>
                      </template>
                      <span>
                        {{ item.inventoried_at ? `Inventariado el: ${item.inventoried_at}`
                          : 'Pendiente de re-inventario físico' }}
                      </span>
                    </VTooltip>
                  </div>
                </td>

                <!-- Acciones: Ver, Edición Rápida visible y Menú 3 puntos (con Editar dentro) -->
                <td class="text-center py-3">
                  <div class="d-flex justify-center align-center gap-1">
                    <!-- Ver Detalle -->
                    <VBtn size="small" color="info" variant="tonal" icon="ri-eye-line" title="Ver Detalle"
                      @click="viewProduct(item)" />

                    <!-- Edición Rápida visible directamente en Acciones -->
                    <VBtn v-if="can('edit_product')" size="small" color="primary" variant="tonal"
                      icon="ri-flashlight-line" title="Edición Rápida (Stock, Precio, Categoría, Marca)"
                      @click="openQuickEdit(item, item.item_type == 2 ? 'price' : 'stock')" />

                    <VBtn size="small" color="secondary" variant="tonal" icon="ri-more-2-line"
                      title="Opciones del Producto">
                      <VIcon icon="ri-more-2-line" size="18" />
                      <VMenu activator="parent" transition="slide-y-transition" align="end" location="bottom end">
                        <VList density="compact" class="py-1 rounded-lg elevation-4 border" min-width="190">
                          <!-- Editar Producto completo (dentro de 3 puntos) -->
                          <VListItem v-if="can('edit_product')" prepend-icon="ri-pencil-line" title="Editar Producto"
                            class="text-warning text-body-2 font-weight-medium" @click="editProduct(item)" />

                          <!-- Ajuste Rápido de Stock -->
                          <VListItem v-if="can('edit_product') && item.item_type == 1" prepend-icon="ri-box-3-line"
                            title="Ajustar Stock" class="text-body-2" @click="openStockDialog(item)" />

                          <VDivider v-if="can('delete_product')" class="my-1" />

                          <!-- Eliminar Producto -->
                          <VListItem v-if="can('delete_product')" prepend-icon="ri-delete-bin-line"
                            title="Eliminar Producto" class="text-error text-body-2" @click="deleteProduct(item)" />
                        </VList>
                      </VMenu>
                    </VBtn>
                  </div>
                </td>
              </tr>
            </template>
          </tbody>
        </VTable>
      </VCard>

      <!-- Paginación -->
      <VCard class="mt-4 rounded-xl border elevation-0 pa-4 bg-surface">
        <div
          class="d-flex flex-column flex-sm-row align-center justify-space-between gap-3 w-100 text-center text-sm-start">
          <div class="text-body-2 text-medium-emphasis">
            Mostrando <strong class="text-high-emphasis">{{ totalItems === 0 ? 0 : `${(currentPage - 1) * itemsPerPage + 1}–${Math.min((currentPage - 1) * itemsPerPage + products.length, totalItems)}` }}</strong> de <strong
              class="text-high-emphasis">{{ totalItems }}</strong> productos
          </div>
          <VPagination v-model="currentPage" :length="totalPages" :disabled="loading" rounded="circle"
            :total-visible="$vuetify.display.xs ? 4 : 7" :size="$vuetify.display.xs ? 'small' : 'default'"
            density="comfortable" color="primary" class="my-0" @update:model-value="() => searchProducts()" />
        </div>
      </VCard>
    </div>

    <!-- Diálogo de Detalles del Producto -->
    <ViewProduct v-model:dialog="productDialog" :product="selectedProduct" />

    <!-- Diálogo de Eliminación de Producto -->
    <DeleteProduct v-if="productToDelete" :product="productToDelete" :show-dialog="deleteDialog"
      @update:show-dialog="deleteDialog = $event" @deleted="handleProductDeleted" />

    <!-- Diálogo de Importación de Excel -->
    <ImportProductsDialog v-model:isDialogVisible="importDialog" @imported="handleProductsImported" />

    <!-- Diálogo de Importación de XML directo al Catálogo (Sin Compras/Kardex/Bancos) -->
    <ImportProductsXmlDialog
      v-model:isDialogVisible="importXmlDialog"
      :categories="categories"
      :warehouses="warehouses"
      :units="units"
      :brands="brands"
      @imported="handleProductsImported"
    />

    <!-- Diálogo de Edición Rápida (Stock, Precio Venta Final, Categoría, Marca) -->
    <ProductQuickEditDialog v-if="selectedQuickProduct" v-model:isDialogVisible="quickEditDialog"
      :product="selectedQuickProduct" :categories="categories" :brands="brands" :initial-tab="quickEditTab"
      @updated="handleProductUpdated" />

    <!-- Diálogo de Ajuste Rápido de Stock -->
    <ProductStockDialog v-if="selectedStockProduct" v-model:isDialogVisible="stockDialog"
      :product="selectedStockProduct" @updated="handleProductUpdated" />

    <!-- Diálogo de Gestión y Consumo de Insumos de Taller -->
    <WorkshopConsumptionsDialog v-model="workshopConsumptionsDialog" />
  </div>
</template>
