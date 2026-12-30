<script setup>
import StandardSkeleton from '@/components/common/StandardSkeleton.vue'

defineProps({
  modelValue: {
    type: Boolean,
    default: false,
  },
  returnItem: {
    type: Object,
    default: null,
  },
  loading: {
    type: Boolean,
    default: false,
  },
  formatDate: {
    type: Function,
    required: true,
  },
  formatCurrency: {
    type: Function,
    required: true,
  },
})

const emit = defineEmits(['update:modelValue'])

const close = () => {
  emit('update:modelValue', false)
}
</script>

<template>
  <VDialog
    :model-value="modelValue"
    scrollable
    max-width="700"
    @update:model-value="val => emit('update:modelValue', val)"
  >
    <VCard class="custom-dialog-card">
      <div class="custom-dialog-header-primary">
        <VBtn
          icon="ri-close-line"
          variant="text"
          size="small"
          class="custom-dialog-close-btn"
          @click="close"
        />
        <div class="custom-dialog-avatar">
          <VIcon icon="ri-loop-right-line" />
        </div>
        <h3 class="custom-dialog-title">
          Detalle de Devolución #{{ returnItem?.return_number }}
        </h3>
        <p class="custom-dialog-subtitle">
          Información de la devolución e ítems reintegrados al inventario
        </p>
      </div>

      <VCardText class="pa-4">
        <div
          v-if="loading"
          class="py-2"
        >
          <StandardSkeleton
            :rows="4"
            :columns="3"
          />
        </div>
        <div v-else-if="returnItem">
          <VRow class="mb-4">
            <VCol
              cols="12"
              sm="6"
            >
              <div class="text-caption text-grey mb-1">
                Fecha de Registro
              </div>
              <div class="text-body-1 font-weight-medium d-flex align-center">
                <VIcon
                  icon="ri-calendar-line"
                  size="16"
                  class="me-1 text-grey"
                />
                {{ formatDate(returnItem.created_at) }}
              </div>
            </VCol>
            <VCol
              cols="12"
              sm="6"
            >
              <div class="text-caption text-grey mb-1">
                Venta Asociada
              </div>
              <div class="text-body-1 font-weight-semibold text-primary">
                {{ returnItem.sale?.document_number || 'N/A' }}
              </div>
            </VCol>
            <VCol
              cols="12"
              sm="6"
            >
              <div class="text-caption text-grey mb-1">
                Tipo de Devolución
              </div>
              <div>
                <VChip
                  :color="returnItem.type === 'total' ? 'primary' : 'warning'"
                  size="small"
                  label
                  class="font-weight-bold"
                >
                  {{ returnItem.type === 'total' ? 'Total' : 'Parcial' }}
                </VChip>
              </div>
            </VCol>
            <VCol
              cols="12"
              sm="6"
            >
              <div class="text-caption text-grey mb-1">
                Registrado por
              </div>
              <div class="text-body-1 font-weight-medium d-flex align-center">
                <VIcon
                  icon="ri-user-line"
                  size="16"
                  class="me-1 text-grey"
                />
                {{ returnItem.user?.name || 'N/A' }}
              </div>
            </VCol>
            <VCol cols="12">
              <div class="text-caption text-grey mb-1">
                Motivo de la Devolución
              </div>
              <div
                class="text-body-1 font-weight-medium bg-grey-lighten-4 pa-3 rounded-lg text-uppercase"
                style="border: 1px dashed #cbd5e1;"
              >
                {{ returnItem.reason }}
              </div>
            </VCol>
          </VRow>

          <VDivider class="my-4" />

          <div class="text-subtitle-1 font-weight-bold mb-3 d-flex align-center gap-2">
            <VIcon
              icon="ri-list-check"
              color="primary"
            />
            <span>Productos Devueltos</span>
          </div>

          <div
            v-if="returnItem.details && returnItem.details.length > 0"
            class="return-items-table-wrap"
          >
            <VTable class="return-items-table">
              <thead>
                <tr>
                  <th class="text-uppercase text-caption font-weight-bold">
                    Descripción
                  </th>
                  <th
                    class="text-center text-uppercase text-caption font-weight-bold"
                    style="width: 100px;"
                  >
                    Cant.
                  </th>
                  <th
                    class="text-right text-uppercase text-caption font-weight-bold"
                    style="width: 120px;"
                  >
                    Precio Unit.
                  </th>
                  <th
                    class="text-right text-uppercase text-caption font-weight-bold"
                    style="width: 120px;"
                  >
                    Total
                  </th>
                </tr>
              </thead>
              <tbody style="text-transform: uppercase;">
                <tr
                  v-for="item in returnItem.details"
                  :key="item.id"
                >
                  <td>{{ item.description }}</td>
                  <td class="text-center font-weight-semibold">
                    {{ item.quantity }}
                  </td>
                  <td class="text-right">
                    {{ formatCurrency(item.price) }}
                  </td>
                  <td class="text-right font-weight-bold">
                    {{ formatCurrency(item.total) }}
                  </td>
                </tr>
              </tbody>
              <tfoot>
                <tr>
                  <td
                    colspan="3"
                    class="text-right font-weight-bold text-subtitle-1"
                  >
                    Monto de Reembolso:
                  </td>
                  <td class="text-right font-weight-bold text-subtitle-1 text-error">
                    {{ formatCurrency(returnItem.refund_amount) }}
                  </td>
                </tr>
              </tfoot>
            </VTable>
          </div>
          <p
            v-else
            class="text-body-2 text-grey text-center py-4"
          >
            No hay ítems registrados en esta devolución.
          </p>
        </div>
      </VCardText>

      <VDivider />

      <VCardActions
        class="pa-4 d-flex justify-end align-center gap-3"
        style="position: sticky; bottom: 0; z-index: 2;"
      >
        <VBtn
          color="secondary"
          variant="outlined"
          prepend-icon="ri-close-line"
          class="rounded-lg px-6 font-weight-medium"
          height="40"
          @click="close"
        >
          Cerrar
        </VBtn>
      </VCardActions>
    </VCard>
  </VDialog>
</template>
