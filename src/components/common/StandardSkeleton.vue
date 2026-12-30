<script setup>
defineProps({
  variant: {
    type: String,
    default: 'table', // 'table' | 'cards' | 'dashboard'
  },
  rows: {
    type: Number,
    default: 6,
  },
  columns: {
    type: Number,
    default: 5,
  },
  showCards: {
    type: Boolean,
    default: false,
  },
  cardCount: {
    type: Number,
    default: 4,
  },
})
</script>

<template>
  <div class="standard-skeleton-wrapper">
    <!-- Optional KPI summary cards skeleton -->
    <VRow v-if="showCards || variant === 'dashboard'" class="mb-4">
      <VCol v-for="c in cardCount" :key="'skel-card-' + c" cols="12" sm="6" :md="12 / Math.min(cardCount, 4)">
        <VCard class="rounded-lg border elevation-0 pa-4">
          <div class="d-flex align-center justify-space-between mb-3">
            <div class="std-shimmer" style="width: 48%; height: 12px;" />
            <div class="std-shimmer rounded-lg" style="width: 36px; height: 36px;" />
          </div>
          <div class="std-shimmer mb-2" style="width: 62%; height: 24px;" />
          <div class="std-shimmer" style="width: 40%; height: 10px;" />
        </VCard>
      </VCol>
    </VRow>

    <!-- Cards list skeleton -->
    <VRow v-if="variant === 'cards'">
      <VCol v-for="n in rows" :key="'skel-item-' + n" cols="12" md="6">
        <VCard class="rounded-lg border elevation-0 pa-4">
          <div class="d-flex align-center gap-3 mb-3">
            <div class="std-shimmer rounded-lg flex-shrink-0" style="width: 42px; height: 42px;" />
            <div class="flex-grow-1">
              <div class="std-shimmer mb-2" style="width: 65%; height: 14px;" />
              <div class="std-shimmer" style="width: 42%; height: 11px;" />
            </div>
          </div>
          <div class="std-shimmer" style="width: 100%; height: 12px;" />
        </VCard>
      </VCol>
    </VRow>

    <!-- Table skeleton -->
    <VCard v-else class="rounded-lg border elevation-0 overflow-hidden">
      <div class="pa-4 border-b d-flex align-center justify-space-between gap-4">
        <div class="std-shimmer" style="width: 220px; height: 18px;" />
        <div class="std-shimmer" style="width: 120px; height: 14px;" />
      </div>
      <div class="pa-4 d-flex flex-column gap-4">
        <div v-for="r in rows" :key="'skel-row-' + r" class="d-flex align-center gap-4">
          <div v-for="col in columns" :key="'skel-col-' + r + '-' + col" class="std-shimmer flex-grow-1"
            :style="{ height: col === 1 ? '16px' : '13px', opacity: 1 - (col - 1) * 0.08 }" />
        </div>
      </div>
    </VCard>
  </div>
</template>

<style scoped>
.std-shimmer {
  background: linear-gradient(90deg,
      rgba(var(--v-theme-on-surface), 0.06) 25%,
      rgba(var(--v-theme-on-surface), 0.13) 50%,
      rgba(var(--v-theme-on-surface), 0.06) 75%);
  background-size: 200% 100%;
  border-radius: 6px;
  animation: std-shimmer-anim 1.4s ease-in-out infinite;
}

@keyframes std-shimmer-anim {
  0% {
    background-position: 200% 0;
  }

  100% {
    background-position: -200% 0;
  }
}
</style>
