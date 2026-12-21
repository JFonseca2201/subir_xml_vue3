<script setup>
/* eslint-disable camelcase */
import { ref, watch, onMounted, computed } from 'vue'
import defaultCategoryImg from '@images/misc/default_category.png'
import { useLoaderStore } from '@/stores/loader'
import { $api } from '@/utils/api'
import CategorieAddDialog from '@/components/inventory/config/categories/CategorieAddDialog.vue'
import CategorieEditDialog from '@/components/inventory/config/categories/CategorieEditDialog.vue'
import CategorieDeleteDialog from '@/components/inventory/config/categories/CategorieDeleteDialog.vue'

const loader = useLoaderStore()

const isCategorieAddDialogVisible = ref(false)
const isCategorieEditDialogVisible = ref(false)
const isCategorieDeleteDialogVisible = ref(false)
const isCategorieImageDialogVisible = ref(false)

const list_categories = ref([])
const searchQuery = ref(null)
const categorie_selected_edit = ref(null)
const categorie_selected_delete = ref(null)
const categorie_selected_image = ref(null)

const isLoading = ref(false)
const currentPage = ref(1)
const totalPage = ref(1)
const itemsPerPage = 15

// Métricas computadas
const activeCategoriesCount = computed(() => {
  return list_categories.value.filter(c => parseInt(c.state) === 1).length
})

const categoriesWithImageCount = computed(() => {
  return list_categories.value.filter(c => !!c.imagen && c.imagen !== 'null' && !c.imagen.endsWith('/null')).length
})

const hasActiveFilters = computed(() => {
  return !!(searchQuery.value && searchQuery.value.trim())
})

const resetFilters = () => {
  searchQuery.value = null
  currentPage.value = 1
  list()
}

const formatDate = dateStr => {
  if (!dateStr) return 'N/A'
  let d = new Date(dateStr)
  if (!isNaN(d.getTime())) {
    return d.toLocaleDateString('es-EC', { year: 'numeric', month: '2-digit', day: '2-digit' })
  }
  const normalized = dateStr.replace(/-/g, '/')

  d = new Date(normalized)
  if (!isNaN(d.getTime())) {
    return d.toLocaleDateString('es-EC', { year: 'numeric', month: '2-digit', day: '2-digit' })
  }
  
  return 'N/A'
}

const getCategoryIcon = imagen => {
  if (!imagen || typeof imagen !== 'string') return defaultCategoryImg
  const imgStr = imagen.trim().toLowerCase()
  if (
    imgStr === '' ||
    imgStr === 'null' ||
    imgStr === 'undefined' ||
    imgStr.endsWith('/null') ||
    imgStr.endsWith('/undefined') ||
    imgStr.endsWith('/storage/')
  ) {
    return defaultCategoryImg
  }
  
  return imagen
}

const list = async () => {
  isLoading.value = true
  try {
    const params = {
      page: currentPage.value,
      per_page: itemsPerPage,
      search: searchQuery.value || '',
    }

    const resp = await $api("categories", {
      method: "GET",
      params,
      onResponseError({ response }) {
        console.log(response._data?.error)
      },
    })

    list_categories.value = resp.categories || []

    if (resp.total_pages) {
      totalPage.value = resp.total_pages
    } else if (resp.total) {
      totalPage.value = Math.ceil(resp.total / itemsPerPage)
    } else {
      totalPage.value = 1
    }

    if (resp.current_page) {
      currentPage.value = resp.current_page
    }
  } catch (error) {
    console.log(error)
  } finally {
    isLoading.value = false
  }
}

const addNewCategorie = NewCategorie => {
  list_categories.value.unshift(NewCategorie)
}

const addEditCategorie = editCategorie => {
  if (!editCategorie || !editCategorie.id) {
    list()
    
    return
  }
  const index = list_categories.value.findIndex(categ => categ.id == editCategorie.id)
  if (index !== -1) {
    list_categories.value[index] = editCategorie
  } else {
    list()
  }
}

const addDeleteCategorie = Categorie => {
  const index = list_categories.value.findIndex(categorie => categorie.id == Categorie.id)
  if (index !== -1) {
    list_categories.value.splice(index, 1)
  }
}

const editItem = item => {
  categorie_selected_edit.value = item
  isCategorieEditDialogVisible.value = true
}

const deleteItem = item => {
  categorie_selected_delete.value = item
  isCategorieDeleteDialogVisible.value = true
}

const viewImage = item => {
  categorie_selected_image.value = item
  isCategorieImageDialogVisible.value = true
}

let searchTimeout = null
watch(searchQuery, () => {
  if (searchTimeout) clearTimeout(searchTimeout)
  searchTimeout = setTimeout(() => {
    currentPage.value = 1
    list()
  }, 400)
})

onMounted(() => {
  list()
})

definePage({ meta: { permission: "settings" } })
</script>

<template>
  <div class="pa-4 pa-sm-6 categories-management-page">
    <!-- Encabezado Principal y Acciones -->
    <div class="d-flex align-center justify-space-between flex-wrap gap-4 mb-5">
      <div>
        <h1 class="text-h4 font-weight-bold mb-1 d-flex align-center">
          <VAvatar
            size="42"
            color="primary"
            variant="tonal"
            rounded="lg"
            class="me-3"
          >
            <VIcon
              icon="ri-price-tag-3-line"
              size="26"
            />
          </VAvatar>
          Gestión de Categorías
        </h1>
        <p class="text-medium-emphasis mb-0 d-none d-sm-block">
          Familias y clasificaciones oficiales de repuestos y productos del taller
        </p>
      </div>

      <!-- Botón de Acción -->
      <div class="d-flex align-center justify-end gap-2 flex-wrap ms-auto">
        <VBtn
          color="primary"
          prepend-icon="ri-add-line"
          class="elevation-2 font-weight-bold"
          @click="isCategorieAddDialogVisible = true"
        >
          Nueva Categoría
        </VBtn>
      </div>
    </div>

    <!-- Barra de Métricas Rápidas (KPIs) -->
    <VRow
      class="mb-4 d-none d-sm-flex"
      dense
    >
      <VCol
        cols="12"
        sm="4"
      >
        <VCard class="kpi-stat-card elevation-0 border rounded-xl pa-3.5 bg-surface d-flex align-center gap-3">
          <VAvatar
            size="46"
            color="primary"
            variant="tonal"
            rounded="lg"
          >
            <VIcon
              icon="ri-price-tag-line"
              size="24"
            />
          </VAvatar>
          <div>
            <div class="text-caption text-medium-emphasis font-weight-medium">
              Total Categorías Registradas
            </div>
            <div class="text-h6 font-weight-bold text-high-emphasis">
              {{ list_categories.length }} <span class="text-caption text-disabled font-weight-regular">en página</span>
            </div>
          </div>
        </VCard>
      </VCol>

      <VCol
        cols="12"
        sm="4"
      >
        <VCard class="kpi-stat-card elevation-0 border rounded-xl pa-3.5 bg-surface d-flex align-center gap-3">
          <VAvatar
            size="46"
            color="success"
            variant="tonal"
            rounded="lg"
          >
            <VIcon
              icon="ri-checkbox-circle-line"
              size="24"
            />
          </VAvatar>
          <div>
            <div class="text-caption text-medium-emphasis font-weight-medium">
              Categorías Activas
            </div>
            <div class="text-h6 font-weight-bold text-success">
              {{ activeCategoriesCount }} <span class="text-caption text-disabled font-weight-regular">habilitadas</span>
            </div>
          </div>
        </VCard>
      </VCol>

      <VCol
        cols="12"
        sm="4"
      >
        <VCard class="kpi-stat-card elevation-0 border rounded-xl pa-3.5 bg-surface d-flex align-center gap-3">
          <VAvatar
            size="46"
            color="warning"
            variant="tonal"
            rounded="lg"
          >
            <VIcon
              icon="ri-image-line"
              size="24"
            />
          </VAvatar>
          <div>
            <div class="text-caption text-medium-emphasis font-weight-medium">
              Con Imagen Ilustrativa
            </div>
            <div class="text-h6 font-weight-bold text-warning">
              {{ categoriesWithImageCount }} <span class="text-caption text-disabled font-weight-regular">categorías</span>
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
            <VIcon
              icon="ri-filter-3-line"
              size="18"
              color="primary"
            />
            <span>Filtros de Búsqueda</span>
          </div>

          <VBtn
            variant="text"
            color="error"
            size="small"
            prepend-icon="ri-filter-off-line"
            class="font-weight-semibold"
            @click="resetFilters"
          >
            Limpiar Filtros
          </VBtn>
        </div>

        <VRow
          dense
          class="gap-y-3"
        >
          <VCol cols="12">
            <VTextField
              v-model="searchQuery"
              label="Buscar categoría"
              placeholder="Nombre de categoría..."
              prepend-inner-icon="ri-search-2-line"
              variant="outlined"
              density="comfortable"
              hide-details="auto"
              clearable
              color="primary"
              :loading="isLoading"
            />
          </VCol>
        </VRow>
      </VCardText>
    </VCard>

    <!-- ESTADO VACÍO (Solo si no está cargando y no hay categorías) -->
    <VCard
      v-if="!isLoading && (!list_categories || list_categories.length === 0)"
      class="rounded-xl border elevation-0 pa-10 text-center bg-surface my-4"
    >
      <VAvatar
        size="76"
        color="primary"
        variant="tonal"
        class="mb-4"
      >
        <VIcon
          size="38"
          icon="ri-price-tag-3-line"
        />
      </VAvatar>
      <h3 class="text-h5 font-weight-bold text-high-emphasis mb-2">
        No se encontraron categorías
      </h3>
      <p
        class="text-body-1 text-medium-emphasis mb-5 mx-auto"
        style="max-width: 480px;"
      >
        Intenta ajustar el término de búsqueda o registra una nueva categoría en el sistema.
      </p>
      <div class="d-flex justify-center gap-3">
        <VBtn
          v-if="hasActiveFilters"
          variant="outlined"
          color="secondary"
          prepend-icon="ri-filter-off-line"
          @click="resetFilters"
        >
          Restablecer Filtros
        </VBtn>
        <VBtn
          color="primary"
          prepend-icon="ri-add-line"
          @click="isCategorieAddDialogVisible = true"
        >
          Nueva Categoría
        </VBtn>
      </div>
    </VCard>

    <!-- LISTA DE CATEGORÍAS (MÓVIL Y ESCRITORIO CON SKELETON INTEGRADO) -->
    <div v-else>
      <!-- VISTA MÓVIL: TARJETAS TOUCH-FRIENDLY (d-md-none) -->
      <div class="d-md-none d-flex flex-column gap-3 mb-4">
        <!-- Skeleton Móvil mientras carga -->
        <template v-if="isLoading">
          <div
            v-for="n in 4"
            :key="'mob-skel-cat-' + n"
            class="mobile-category-card"
          >
            <div class="d-flex justify-space-between align-center pb-2 border-b mb-2">
              <div
                class="shimmer-line"
                style="width: 50px; height: 14px;"
              />
              <div class="d-flex gap-1">
                <div
                  class="shimmer-button rounded"
                  style="width: 28px; height: 28px;"
                />
                <div
                  class="shimmer-button rounded"
                  style="width: 28px; height: 28px;"
                />
              </div>
            </div>
            <div class="d-flex align-center gap-3 mb-2">
              <div
                class="shimmer-avatar rounded-lg"
                style="width: 44px; height: 44px;"
              />
              <div class="flex-grow-1">
                <div
                  class="shimmer-line w-60 mb-1"
                  style="height: 16px;"
                />
                <div
                  class="shimmer-line w-40"
                  style="height: 12px;"
                />
              </div>
            </div>
            <div class="pt-2 border-t d-flex justify-end">
              <div
                class="shimmer-chip"
                style="width: 70px; height: 24px;"
              />
            </div>
          </div>
        </template>

        <!-- Tarjetas reales de categorías -->
        <template v-else>
          <div
            v-for="item in list_categories"
            :key="'mob-cat-' + item.id"
            class="mobile-category-card"
          >
          <!-- Fila Superior: ID, Fecha y Acciones -->
          <div class="d-flex align-center justify-space-between pb-2 border-b mb-2">
            <div class="d-flex align-center gap-2">
              <span class="text-caption font-weight-bold text-disabled">#{{ item.id }}</span>
              <span class="text-caption text-medium-emphasis">
                {{ formatDate(item.created_at) }}
              </span>
            </div>
            <div class="d-flex align-center gap-1">
              <VBtn
                size="small"
                color="warning"
                variant="tonal"
                icon="ri-pencil-line"
                title="Editar Categoría"
                @click="editItem(item)"
              />
              <VBtn
                size="small"
                color="error"
                variant="tonal"
                icon="ri-delete-bin-line"
                title="Eliminar Categoría"
                @click="deleteItem(item)"
              />
            </div>
          </div>

          <!-- Fila Central: Categoría con Imagen / Avatar -->
          <div class="d-flex align-center gap-3 mb-2">
            <VAvatar
              rounded="circle"
              size="40"
              color="primary"
              variant="tonal"
              class="cursor-pointer elevation-0 flex-shrink-0"
              @click="editItem(item)"
            >
              <VIcon
                icon="ri-folder-2-line"
                size="20"
                color="primary"
              />
            </VAvatar>
            <div class="min-w-0 flex-grow-1">
              <div class="font-weight-bold text-high-emphasis text-uppercase text-body-1 text-truncate">
                {{ item.title }}
              </div>
            </div>
          </div>

          <!-- Fila Inferior: Estado -->
          <div class="pt-2 border-t d-flex align-center justify-end">
            <div
              class="status-pill-clean"
              :class="item.state == 1 ? 'status-paid' : 'status-pending'"
            >
              <span class="status-dot" />
              <span>{{ item.state == 1 ? 'Activo' : 'Inactivo' }}</span>
            </div>
          </div>
        </div>
        </template>
      </div>

      <!-- VISTA DESKTOP: TABLA (d-none d-md-block) -->
      <VCard class="d-none d-md-block rounded-xl border overflow-hidden elevation-0 bg-surface">
        <VTable
          hover
          class="categories-modern-table overflow-x-auto"
        >
          <thead>
            <tr class="bg-grey-lighten-5">
              <th
                class="text-left font-weight-bold text-uppercase py-3"
                style="width: 65%;"
              >
                Categoría
              </th>
              <th
                class="text-left font-weight-bold text-uppercase py-3"
                style="width: 20%;"
              >
                Fecha Reg.
              </th>
              <th
                class="text-center font-weight-bold text-uppercase py-3"
                style="width: 15%;"
              >
                Acciones
              </th>
            </tr>
          </thead>
          <tbody>
            <template v-if="isLoading">
              <tr
                v-for="n in 5"
                :key="'skel-cat-row-' + n"
                class="skeleton-row align-middle"
              >
                <td class="py-4">
                  <div class="d-flex align-center gap-3">
                    <div class="shimmer-circle flex-shrink-0" style="width: 38px; height: 38px; border-radius: 50%;" />
                    <div class="flex-grow-1">
                      <div class="shimmer-line" style="width: 55%; height: 15px;" />
                    </div>
                  </div>
                </td>
                <td class="py-4">
                  <div class="shimmer-line" style="width: 85px; height: 14px;" />
                </td>
                <td class="text-center py-4">
                  <div class="d-flex justify-center align-center gap-1">
                    <div class="shimmer-button rounded" style="width: 32px; height: 32px;" />
                    <div class="shimmer-button rounded" style="width: 32px; height: 32px;" />
                  </div>
                </td>
              </tr>
            </template>
            <template v-else>
              <tr
                v-for="item in list_categories"
                :key="item.id"
                class="category-table-row"
              >
                <!-- Categoría con ícono circular e indicador de estado -->
                <td class="py-3">
                  <div class="d-flex align-center gap-3 min-w-0">
                    <div class="position-relative d-inline-flex align-center justify-center flex-shrink-0">
                      <VAvatar
                        rounded="circle"
                        size="38"
                        color="primary"
                        variant="tonal"
                        class="cursor-pointer elevation-0"
                        @click="editItem(item)"
                      >
                        <VIcon
                          icon="ri-folder-2-line"
                          size="20"
                          color="primary"
                        />
                      </VAvatar>
                      <VTooltip location="top">
                        <template #activator="{ props: tipProps }">
                          <span
                            v-if="item.state == 1"
                            v-bind="tipProps"
                            class="position-absolute"
                            style="bottom: 0; right: 0; width: 11px; height: 11px; border-radius: 50%; background-color: #22c55e; border: 2px solid rgb(var(--v-theme-surface)); box-shadow: 0 1px 2px rgba(0,0,0,0.18);"
                          />
                          <span
                            v-else
                            v-bind="tipProps"
                            class="position-absolute d-inline-flex align-center justify-center"
                            style="bottom: -1px; right: -1px; width: 15px; height: 15px; border-radius: 50%; background-color: #ef4444; color: #fff; border: 2px solid rgb(var(--v-theme-surface)); box-shadow: 0 1px 2px rgba(0,0,0,0.2);"
                          >
                            <VIcon
                              icon="ri-close-line"
                              size="10"
                            />
                          </span>
                        </template>
                        <span>{{ item.state == 1 ? 'Activo' : 'Inactivo' }}</span>
                      </VTooltip>
                    </div>
                    <div class="min-w-0 flex-grow-1">
                      <div
                        class="font-weight-bold text-high-emphasis text-uppercase text-body-2 text-truncate cursor-pointer hover-underline"
                        :title="item.title"
                        @click="editItem(item)"
                      >
                        {{ item.title }}
                      </div>
                    </div>
                  </div>
                </td>

                <!-- Fecha -->
                <td
                  class="py-3"
                  style="white-space: nowrap;"
                >
                  <span class="text-caption text-medium-emphasis">
                    {{ formatDate(item.created_at) }}
                  </span>
                </td>

                <!-- Acciones -->
                <td class="text-center">
                  <div class="d-flex justify-center align-center gap-1">
                    <VBtn
                      size="small"
                      color="warning"
                      variant="tonal"
                      icon="ri-pencil-line"
                      title="Editar Categoría"
                      @click="editItem(item)"
                    />
                    <VBtn
                      size="small"
                      color="error"
                      variant="tonal"
                      icon="ri-delete-bin-line"
                      title="Eliminar Categoría"
                      @click="deleteItem(item)"
                    />
                  </div>
                </td>
              </tr>
            </template>
          </tbody>
        </VTable>
      </VCard>

      <!-- Paginación -->
      <VCard
        v-if="totalPage > 0"
        class="mt-4 rounded-xl border elevation-0 pa-4 bg-surface"
      >
        <div class="d-flex flex-column flex-sm-row align-center justify-space-between gap-3 w-100 text-center text-sm-start">
          <div class="text-body-2 text-medium-emphasis">
            Mostrando <strong class="text-high-emphasis">{{ list_categories.length }}</strong> categorías registradas
          </div>
          <VPagination
            v-model="currentPage"
            :length="totalPage"
            :disabled="isLoading"
            rounded="circle"
            :total-visible="$vuetify.display.xs ? 4 : 7"
            :size="$vuetify.display.xs ? 'small' : 'default'"
            density="comfortable"
            color="primary"
            class="my-0"
            @update:model-value="list"
          />
        </div>
      </VCard>
    </div>

    <!-- DIÁLOGOS -->
    <CategorieAddDialog
      v-model:isDialogVisible="isCategorieAddDialogVisible"
      @add-categorie="addNewCategorie"
    />

    <CategorieEditDialog
      v-if="categorie_selected_edit && isCategorieEditDialogVisible"
      v-model:isDialogVisible="isCategorieEditDialogVisible"
      :categorie-selected="categorie_selected_edit"
      @edit-categorie="addEditCategorie"
    />

    <CategorieDeleteDialog
      v-if="categorie_selected_delete && isCategorieDeleteDialogVisible"
      v-model:isDialogVisible="isCategorieDeleteDialogVisible"
      :categorie-selected="categorie_selected_delete"
      @delete-categorie="addDeleteCategorie"
    />

    <!-- Diálogo para ver imagen de categoría -->
    <VDialog
      v-model="isCategorieImageDialogVisible"
      scrollable
      max-width="500px"
    >
      <VCard class="custom-dialog-card elevation-12">
        <div class="custom-dialog-header-primary">
          <VBtn
            icon="ri-close-line"
            variant="text"
            size="small"
            class="custom-dialog-close-btn"
            @click="isCategorieImageDialogVisible = false"
          />
          <div class="custom-dialog-avatar">
            <VIcon icon="ri-image-line" />
          </div>
          <h3 class="custom-dialog-title">
            {{ categorie_selected_image?.title || 'Imagen de Categoría' }}
          </h3>
          <p class="custom-dialog-subtitle">
            Vista previa de la imagen asociada
          </p>
        </div>

        <VCardText class="pa-6 text-center">
          <VImg
            :src="getCategoryIcon(categorie_selected_image?.imagen)"
            max-width="360"
            max-height="280"
            contain
            class="rounded-lg mx-auto border"
          />
        </VCardText>

        <VDivider />

        <VCardActions class="pa-4 d-flex justify-end align-center bg-surface">
          <VBtn
            color="secondary"
            variant="outlined"
            prepend-icon="ri-close-line"
            class="rounded-lg px-6 font-weight-medium"
            height="40"
            @click="isCategorieImageDialogVisible = false"
          >
            Cerrar
          </VBtn>
        </VCardActions>
      </VCard>
    </VDialog>
  </div>
</template>
