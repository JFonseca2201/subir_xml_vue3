<script setup>
defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  searchQuery: {
    type: String,
    default: '',
  },
  debouncedSearch: {
    type: String,
    default: '',
  },
  selectedSupplierId: {
    type: [Number, String, null],
    default: null,
  },
  supplierOptions: {
    type: Array,
    default: () => [],
  },
  results: {
    type: Array,
    default: () => [],
  },
  totalResults: {
    type: Number,
    default: 0,
  },
  currentPage: {
    type: Number,
    default: 1,
  },
  totalPages: {
    type: Number,
    default: 1,
  },
  isSearching: {
    type: Boolean,
    default: false,
  },
  formatSupplierName: {
    type: Function,
    required: true,
  },
  getItemPrice: {
    type: Function,
    required: true,
  },
})

const emit = defineEmits([
  'update:modelValue',
  'update:searchQuery',
  'update:selectedSupplierId',
  'update:currentPage',
  'clear-search',
  'page-change',
])

const close = () => {
  emit('update:modelValue', false)
}
</script>

<template>
  <VDialog
    :model-value="modelValue"
    max-width="1140"
    scrollable
    transition="dialog-bottom-transition"
    @update:model-value="val => emit('update:modelValue', val)"
  >
    <VCard class="custom-dialog-card rounded-xl elevation-16 overflow-hidden">
      <div class="custom-dialog-header-primary">
        <VBtn
          icon="ri-close-line"
          variant="text"
          size="small"
          class="custom-dialog-close-btn"
          title="Cerrar modal (Esc)"
          @click="close"
        />
        <div class="custom-dialog-avatar">
          <VIcon icon="ri-search-eye-line" />
        </div>
        <h3 class="custom-dialog-title">
          Coincidencias en Catálogos PDF
        </h3>
        <p class="custom-dialog-subtitle">
          <span v-if="searchQuery || debouncedSearch">
            Resultados para: <strong>"{{ debouncedSearch || searchQuery }}"</strong> • {{ totalResults }} coincidencia(s)
          </span>
          <span v-else>
            Búsqueda de texto plano e identificación de precios en catálogos oficiales
          </span>
        </p>
      </div>

      <div class="pa-3 px-4 px-sm-5 border-b bg-background">
        <VRow
          dense
          align="center"
          class="gap-y-2 py-4"
        >
          <VCol
            cols="12"
            sm="6"
            md="6"
          >
            <VTextField
              :model-value="searchQuery"
              label="Búsqueda instantánea en el texto de los PDFs"
              prepend-inner-icon="ri-search-2-line"
              variant="outlined"
              density="compact"
              hide-details="auto"
              clearable
              color="primary"
              placeholder="Escribe repuesto, modelo o código... (busca mientras tecleas)"
              @update:model-value="val => emit('update:searchQuery', val)"
              @click:clear="emit('clear-search')"
            >
              <template #append-inner>
                <VProgressCircular
                  v-if="isSearching"
                  indeterminate
                  size="18"
                  width="2"
                  color="primary"
                  class="me-1"
                />
                <VChip
                  v-else-if="searchQuery && searchQuery.trim().length >= 2"
                  size="x-small"
                  color="primary"
                  variant="tonal"
                  class="font-mono font-weight-bold px-1.5"
                >
                  Live
                </VChip>
              </template>
            </VTextField>
          </VCol>

          <VCol
            cols="12"
            sm="6"
            md="6"
          >
            <VSelect
              :model-value="selectedSupplierId"
              :items="supplierOptions"
              item-title="title"
              item-value="value"
              label="Distribuidor con PDF"
              prepend-inner-icon="ri-store-2-line"
              variant="outlined"
              density="compact"
              hide-details="auto"
              color="primary"
              @update:model-value="val => emit('update:selectedSupplierId', val)"
            />
          </VCol>
        </VRow>
      </div>

      <VCardText
        class="pa-4 pa-sm-5 overflow-y-auto"
        style="max-height: 65vh;"
      >
        <div
          v-if="isSearching && results.length === 0"
          class="py-6"
        >
          <VSkeletonLoader type="table-row@5" />
        </div>

        <div v-else-if="results.length > 0">
          <VProgressLinear
            v-if="isSearching"
            indeterminate
            height="3"
            color="primary"
            class="mb-3 rounded"
          />

          <VTable
            hover
            class="d-none d-md-table border rounded-xl overflow-hidden mb-3 w-100"
          >
            <thead>
              <tr class="text-caption font-weight-bold text-uppercase bg-background dialog-table-header">
                <th
                  class="text-left py-3 px-3"
                  style="width: 135px;"
                >
                  Distribuidor
                </th>
                <th class="text-left py-3 px-3">
                  Repuesto / Producto
                </th>
                <th
                  class="text-center py-3 px-2"
                  style="width: 105px;"
                >
                  Precio Ref.
                </th>
                <th
                  class="text-center py-3 px-2"
                  style="width: 110px;"
                >
                  Acción
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="res in results"
                :key="res.id"
                class="pdf-result-row"
              >
                <td
                  class="py-3 px-3 text-start"
                  style="width: 135px;"
                >
                  <div
                    class="font-weight-bold text-high-emphasis text-caption text-truncate"
                    style="max-width: 125px; font-size: 0.8rem;"
                    :title="res.supplier_name"
                  >
                    {{ formatSupplierName(res.supplier_name) }}
                  </div>
                  <div
                    class="text-caption text-medium-emphasis text-truncate d-flex align-center gap-1 mt-0.5"
                    style="font-size: 0.68rem; max-width: 125px;"
                    :title="res.catalog_title"
                  >
                    <VIcon
                      icon="ri-file-pdf-2-line"
                      size="11"
                      class="text-primary flex-shrink-0"
                    />
                    <span class="text-truncate">{{ res.catalog_title }}</span>
                  </div>
                </td>

                <td
                  class="py-3 px-3 text-wrap-break"
                  style="white-space: normal;"
                >
                  <div
                    class="pdf-snippet-quote"
                    v-html="res.snippet"
                  />

                  <div
                    v-if="res.code"
                    class="d-flex align-center gap-1.5 mt-1.5"
                  >
                    <span class="pdf-line-code-badge font-mono">
                      <VIcon
                        icon="ri-barcode-line"
                        size="11"
                        class="text-primary"
                      />
                      <span class="text-medium-emphasis">Cód:</span>
                      <strong class="text-high-emphasis font-weight-bold">{{ res.code }}</strong>
                    </span>
                  </div>
                </td>

                <td
                  class="text-center py-3 px-2"
                  style="width: 105px;"
                >
                  <VChip
                    v-if="getItemPrice(res)"
                    size="small"
                    color="success"
                    variant="tonal"
                    class="font-weight-bold font-mono px-2"
                  >
                    <VIcon
                      icon="ri-money-dollar-circle-line"
                      size="13"
                      class="me-0.5"
                    />
                    ${{ getItemPrice(res) }}
                  </VChip>
                  <span
                    v-else
                    class="text-caption text-disabled font-mono"
                  >—</span>
                </td>

                <td
                  class="text-center py-3 px-2"
                  style="width: 110px;"
                >
                  <VBtn
                    size="small"
                    color="primary"
                    variant="tonal"
                    prepend-icon="ri-external-link-line"
                    class="font-weight-bold rounded-lg text-none px-2.5"
                    :href="res.pdf_url"
                    target="_blank"
                  >
                    Pág. {{ res.page_number }}
                  </VBtn>
                </td>
              </tr>
            </tbody>
          </VTable>

          <div class="d-md-none d-flex flex-column gap-3 mb-3">
            <VCard
              v-for="res in results"
              :key="`mob-res-${res.id}`"
              class="rounded-xl border pa-3 bg-surface"
            >
              <div class="d-flex align-center justify-space-between mb-2 pb-1.5 border-b">
                <div class="min-w-0">
                  <div
                    class="font-weight-bold text-caption text-high-emphasis text-truncate"
                    :title="res.supplier_name"
                  >
                    {{ formatSupplierName(res.supplier_name) }}
                  </div>
                  <div
                    class="text-caption text-medium-emphasis text-truncate"
                    style="font-size: 0.72rem;"
                  >
                    {{ res.catalog_title }}
                  </div>
                </div>
                <VChip
                  v-if="res.code"
                  size="x-small"
                  color="secondary"
                  variant="tonal"
                  class="font-weight-bold font-mono flex-shrink-0"
                >
                  <VIcon
                    icon="ri-barcode-line"
                    size="11"
                    class="me-0.5"
                  />
                  {{ res.code }}
                </VChip>
              </div>

              <div
                class="pdf-snippet-quote mb-2"
                v-html="res.snippet"
              />

              <div class="d-flex align-center justify-space-between pt-1.5 border-t">
                <div>
                  <VChip
                    v-if="getItemPrice(res)"
                    size="x-small"
                    color="success"
                    variant="tonal"
                    class="font-weight-bold font-mono"
                  >
                    <VIcon
                      icon="ri-money-dollar-circle-line"
                      size="12"
                      class="me-1"
                    />
                    ${{ getItemPrice(res) }}
                  </VChip>
                  <span
                    v-else
                    class="text-caption text-disabled"
                  >Sin precio ref.</span>
                </div>

                <VBtn
                  size="small"
                  color="primary"
                  variant="tonal"
                  prepend-icon="ri-external-link-line"
                  class="font-weight-bold rounded-lg text-none"
                  :href="res.pdf_url"
                  target="_blank"
                >
                  Pág. {{ res.page_number }}
                </VBtn>
              </div>
            </VCard>
          </div>

          <div
            v-if="totalPages > 1"
            class="d-flex justify-space-between align-center flex-wrap gap-2 pt-3 mt-2 border-t"
          >
            <span class="text-caption text-medium-emphasis">
              Página {{ currentPage }} de {{ totalPages }} ({{ totalResults }} coincidencias)
            </span>
            <div
              style="min-width: 260px; flex-shrink: 0;"
              class="d-flex justify-end"
            >
              <VPagination
                :model-value="currentPage"
                :length="totalPages"
                :total-visible="$vuetify.display.xs ? 4 : 5"
                :disabled="isSearching"
                rounded="circle"
                density="comfortable"
                size="small"
                color="primary"
                class="my-0"
                @update:model-value="val => { emit('update:currentPage', val); emit('page-change', val) }"
              />
            </div>
          </div>
        </div>

        <div
          v-else
          class="text-center pa-8"
        >
          <VAvatar
            size="64"
            color="secondary"
            variant="tonal"
            class="mb-3"
          >
            <VIcon
              icon="ri-search-line"
              size="32"
            />
          </VAvatar>
          <h4 class="text-subtitle-1 font-weight-bold text-high-emphasis mb-1">
            No se encontraron coincidencias para "{{ debouncedSearch || searchQuery }}"
          </h4>
          <p
            class="text-caption text-medium-emphasis mb-3"
            style="max-width: 440px; margin: 0 auto;"
          >
            Prueba buscando por número de parte, aplicación vehicular (ej: Corolla, Accent) o término de repuesto (bujía, pastilla, amortiguador).
          </p>
        </div>
      </VCardText>

      <VDivider />

      <VCardActions class="pa-4 d-flex justify-space-between align-center bg-surface">
        <div class="text-caption text-medium-emphasis d-none d-sm-block">
          Búsqueda en índices de texto plano en disco (Escenario 1)
        </div>
        <VBtn
          variant="outlined"
          color="secondary"
          prepend-icon="ri-close-line"
          class="rounded-lg px-5 font-weight-medium text-none ms-auto"
          height="38"
          @click="close"
        >
          Cerrar
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
