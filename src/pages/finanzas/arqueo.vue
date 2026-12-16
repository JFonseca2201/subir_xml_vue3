<script setup>
import { ref, computed, watch, onMounted, onActivated } from 'vue'
import { useRouter } from 'vue-router'
import { $api } from '@/utils/api'
import { useGlobalToast } from '@/composables/useGlobalToast'
import { useLoaderStore } from '@/stores/loader'
const router = useRouter()
const { showNotification } = useGlobalToast()
const loader = useLoaderStore()

const accountsList = ref([])

// List of denominations
const billsList = [100, 50, 20, 10, 5, 1]
const coinsList = ['1.00', '0.50', '0.25', '0.10', '0.05', '0.01']

// Active document loading state
const loading = ref(false)
const saving = ref(false)
const sealing = ref(false)
const confirmSealDialog = ref(false)

// Display details
const dateFormatted = ref('')
const alreadyCounted = ref(false)
const isSealed = ref(false)
const prevCountDetailsDialog = ref(false)
const preloadedFromPreviousDate = ref(null)

// Helpers estrictos de precisión a centavos enteros (evita errores de punto flotante y evita ocultar diferencias de ±$0,01)
const toCents = value => {
  const num = Number(value)
  if (!Number.isFinite(num)) return 0
  return Math.round(num * 100)
}

const fromCents = cents => {
  const safe = Math.round(Number(cents) || 0)
  return safe === 0 ? 0 : safe / 100
}

const getDenomQty = (mapObj, denom) => {
  if (!mapObj || typeof mapObj !== 'object') return 0
  const key = String(denom)
  const floatKey = String(parseFloat(denom))
  const raw = mapObj[key] ?? mapObj[floatKey] ?? 0
  const parsed = parseInt(raw, 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0
}

const initialBalances = ref({
  cash: 0,
  pichincha: 0,
  guayaquil: 0,
  total: 0,
  origin_date: null,
  cash_details: null,
})

// Último cuadre absoluto registrado en el sistema y búsqueda de historial
const latestOverallCount = ref(null)
const historyDialog = ref(false)
const historyLoading = ref(false)
const historySearch = ref('')
const historyItems = ref([])
const historyPage = ref(1)
const historyTotal = ref(0)
const historyLastPage = ref(1)
const selectedHistoryItem = ref(null)
const historyItemDetailDialog = ref(false)

// Live system balances for comparison
const systemBalances = ref({
  cash: 0,
  pichincha: 0,
  guayaquil: 0,
})

const expectedBalances = ref({
  cash: 0,
  pichincha: 0,
  guayaquil: 0,
  total: 0,
})

const dailyMovements = ref({
  cash: { income: 0, expense: 0, net: 0 },
  pichincha: { income: 0, expense: 0, net: 0 },
  guayaquil: { income: 0, expense: 0, net: 0 },
})

import { usePermissions } from '@/composables/usePermissions'

const { can } = usePermissions()
const canAccessArqueo = computed(() => can('list_arqueo'))

// Main reactive payload
const getLocalDateString = () => {
  const tzOffset = (new Date()).getTimezoneOffset() * 60000

  return new Date(Date.now() - tzOffset).toISOString().split('T')[0]
}

const payload = ref({
  count_date: getLocalDateString(),
  pichincha_total: 0.00,
  guayaquil_total: 0.00,
  cash_details: {
    bills: {
      '100': 0, '50': 0, '20': 0, '10': 0, '5': 0, '1': 0,
    },
    coins: {
      '1.00': 0, '0.50': 0, '0.25': 0, '0.10': 0, '0.05': 0, '0.01': 0,
    },
  },
  observations: '',
})

const totalBillsCents = computed(() => {
  return billsList.reduce((sum, val) => {
    const qty = Math.max(0, parseInt(payload.value.cash_details.bills[val], 10) || 0)

    return sum + (toCents(val) * qty)
  }, 0)
})

const totalBills = computed(() => fromCents(totalBillsCents.value))

const totalCoinsCents = computed(() => {
  return coinsList.reduce((sum, val) => {
    const qty = Math.max(0, parseInt(payload.value.cash_details.coins[val], 10) || 0)

    return sum + (toCents(val) * qty)
  }, 0)
})

const totalCoins = computed(() => fromCents(totalCoinsCents.value))

const totalCashCents = computed(() => totalBillsCents.value + totalCoinsCents.value)
const totalCash = computed(() => fromCents(totalCashCents.value))

const pichinchaVal = computed({
  get: () => payload.value.pichincha_total,
  set: val => { payload.value.pichincha_total = fromCents(toCents(val)) },
})

const guayaquilVal = computed({
  get: () => payload.value.guayaquil_total,
  set: val => { payload.value.guayaquil_total = fromCents(toCents(val)) },
})

const systemTotalCents = computed(() => {
  return toCents(systemBalances.value.cash)
    + toCents(systemBalances.value.pichincha)
    + toCents(systemBalances.value.guayaquil)
})

const systemTotal = computed(() => fromCents(systemTotalCents.value))

const grandTotalCents = computed(() => {
  return totalCashCents.value
    + toCents(payload.value.pichincha_total)
    + toCents(payload.value.guayaquil_total)
})

const grandTotal = computed(() => fromCents(grandTotalCents.value))

// Differences vs. live system balances (estrictamente en centavos enteros)
const cashDifferenceCents = computed(() => totalCashCents.value - toCents(systemBalances.value.cash))
const cashDifference = computed(() => fromCents(cashDifferenceCents.value))

const pichinchaDifferenceCents = computed(() => toCents(payload.value.pichincha_total) - toCents(systemBalances.value.pichincha))
const pichinchaDifference = computed(() => fromCents(pichinchaDifferenceCents.value))

const guayaquilDifferenceCents = computed(() => toCents(payload.value.guayaquil_total) - toCents(systemBalances.value.guayaquil))
const guayaquilDifference = computed(() => fromCents(guayaquilDifferenceCents.value))

const totalDifferenceSystemCents = computed(() => grandTotalCents.value - systemTotalCents.value)
const totalDifferenceSystem = computed(() => fromCents(totalDifferenceSystemCents.value))

// Solo se considera cuadrado cuando la diferencia exacta en centavos es 0 (nunca oculta ±$0,01)
const isSystemBalanced = computed(() => totalDifferenceSystemCents.value === 0)

// Total difference vs. previous close (carry-over check)
const totalDifference = computed(() => {
  return fromCents(grandTotalCents.value - toCents(initialBalances.value.total))
})

const applyCashDetailsToPayload = details => {
  billsList.forEach(b => {
    payload.value.cash_details.bills[b] = getDenomQty(details?.bills, b)
  })
  coinsList.forEach(c => {
    payload.value.cash_details.coins[c] = getDenomQty(details?.coins, c)
  })
}

const clearCashCount = () => {
  if (saving.value || loading.value || isSealed.value) return
  billsList.forEach(b => {
    payload.value.cash_details.bills[b] = 0
  })
  coinsList.forEach(c => {
    payload.value.cash_details.coins[c] = 0
  })
  preloadedFromPreviousDate.value = null
}

const restorePreviousCashCount = () => {
  if (saving.value || loading.value || isSealed.value || !initialBalances.value.cash_details) return
  applyCashDetailsToPayload(initialBalances.value.cash_details)
  preloadedFromPreviousDate.value = initialBalances.value.origin_date || null
}

// Helper functions for denomination steppers
const incrementBill = denom => {
  if (saving.value || loading.value || isSealed.value) return
  payload.value.cash_details.bills[denom] = (parseInt(payload.value.cash_details.bills[denom]) || 0) + 1
}

const decrementBill = denom => {
  if (saving.value || loading.value || isSealed.value) return
  const current = parseInt(payload.value.cash_details.bills[denom]) || 0
  if (current > 0) {
    payload.value.cash_details.bills[denom] = current - 1
  }
}

const incrementCoin = denom => {
  if (saving.value || loading.value || isSealed.value) return
  payload.value.cash_details.coins[denom] = (parseInt(payload.value.cash_details.coins[denom]) || 0) + 1
}

const decrementCoin = denom => {
  if (saving.value || loading.value || isSealed.value) return
  const current = parseInt(payload.value.cash_details.coins[denom]) || 0
  if (current > 0) {
    payload.value.cash_details.coins[denom] = current - 1
  }
}

// Currency formatter (normaliza -0 y garantiza siempre exactitud a 2 decimales)
const formatCurrency = value => {
  const safeVal = fromCents(toCents(value))

  return new Intl.NumberFormat('es-EC', {
    style: 'currency',
    currency: 'USD',
  }).format(safeVal)
}

// Extraer siempre la fecha limpia YYYY-MM-DD independientemente del formato recibido (ISO, Timestamp, etc.)
const extractYMD = dateVal => {
  if (!dateVal) return ''
  const str = String(dateVal).trim()
  const clean = str.split('T')[0]
  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (match) {
    return `${match[1]}-${match[2]}-${match[3]}`
  }

  return clean
}

// Formatear estrictamente a DIA/MES/AÑO (ej: 22/09/2026)
const formatDateDMY = dateStr => {
  if (!dateStr) return ''
  try {
    const ymd = extractYMD(dateStr)
    const parts = ymd.split('-')
    if (parts.length === 3) {
      const [y, m, d] = parts

      return `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${y}`
    }

    return dateStr
  } catch (e) {
    return dateStr
  }
}

// Format date strictly in Spanish
const formatSpanishDate = dateStr => {
  if (!dateStr) return ''
  try {
    const ymd = extractYMD(dateStr)
    const [y, m, d] = ymd.split('-').map(Number)
    const dt = new Date(y, m - 1, d)

    const formatted = new Intl.DateTimeFormat('es-EC', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(dt)

    return formatted.charAt(0).toUpperCase() + formatted.slice(1)
  } catch (e) {
    return dateStr
  }
}

const formatShortDate = dateStr => {
  if (!dateStr) return ''
  try {
    const ymd = extractYMD(dateStr)
    const [y, m, d] = ymd.split('-').map(Number)
    const dt = new Date(y, m - 1, d)

    return new Intl.DateTimeFormat('es-EC', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(dt)
  } catch (e) {
    return dateStr
  }
}

const formatLongDate = dateStr => {
  if (!dateStr) return ''
  try {
    const ymd = extractYMD(dateStr)
    const [y, m, d] = ymd.split('-').map(Number)
    const dt = new Date(y, m - 1, d)

    const formatted = new Intl.DateTimeFormat('es-EC', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(dt)

    return formatted.charAt(0).toUpperCase() + formatted.slice(1)
  } catch (e) {
    return dateStr
  }
}

const getActiveBills = cashDetails => {
  if (!cashDetails?.bills) return []
  const active = []

  billsList.forEach(denom => {
    const qty = getDenomQty(cashDetails.bills, denom)
    if (qty > 0) {
      active.push({
        denom,
        qty,
        total: fromCents(toCents(denom) * qty),
      })
    }
  })

  return active
}

const getActiveCoins = cashDetails => {
  if (!cashDetails?.coins) return []
  const active = []

  coinsList.forEach(denom => {
    const qty = getDenomQty(cashDetails.coins, denom)
    if (qty > 0) {
      active.push({
        denom,
        qty,
        total: fromCents(toCents(denom) * qty),
      })
    }
  })

  return active
}

const viewHistoryItemDetail = item => {
  selectedHistoryItem.value = item
  historyItemDetailDialog.value = true
}

// Fetch daily status from Laravel API
const fetchStatus = async date => {
  loading.value = true
  try {
    const response = await $api('daily-cash-counts/status', {
      params: {
        date,
        _t: Date.now(),
      },
    })

    console.log('Daily cash count status response:', response)

    if (response.success) {
      dateFormatted.value = formatSpanishDate(date) || response.date_formatted || ''
      alreadyCounted.value = response.already_counted || false
      isSealed.value = response.is_sealed || false

      if (response.accounts) {
        accountsList.value = response.accounts
      }

      if (response.initial_balances) {
        initialBalances.value = {
          cash: parseFloat(response.initial_balances.cash) || 0,
          pichincha: parseFloat(response.initial_balances.pichincha) || 0,
          guayaquil: parseFloat(response.initial_balances.guayaquil) || 0,
          total: parseFloat(response.initial_balances.total) || 0,
          origin_date: response.initial_balances.origin_date || null,
          cash_details: response.initial_balances.cash_details || null,
        }
      }

      if (response.latest_overall_count) {
        latestOverallCount.value = response.latest_overall_count
      } else {
        latestOverallCount.value = null
      }

      if (response.system_balances) {
        systemBalances.value = {
          cash: parseFloat(response.system_balances.cash) || 0,
          pichincha: parseFloat(response.system_balances.pichincha) || 0,
          guayaquil: parseFloat(response.system_balances.guayaquil) || 0,
        }
      }

      if (response.expected_balances) {
        expectedBalances.value = {
          cash: parseFloat(response.expected_balances.cash) || 0,
          pichincha: parseFloat(response.expected_balances.pichincha) || 0,
          guayaquil: parseFloat(response.expected_balances.guayaquil) || 0,
          total: parseFloat(response.expected_balances.total) || 0,
        }
      }

      if (response.daily_movements) {
        dailyMovements.value = response.daily_movements
      }

      // Populate form if there's already counted data for selected date
      if (response.already_counted && response.current_data) {
        const data = response.current_data
        preloadedFromPreviousDate.value = null

        payload.value.pichincha_total = fromCents(toCents(data.pichincha_total))
        payload.value.guayaquil_total = fromCents(toCents(data.guayaquil_total))
        payload.value.observations = data.observations || ''

        if (data.cash_details) {
          applyCashDetailsToPayload(data.cash_details)
        } else {
          clearCashCount()
        }
      } else {
        // En un día nuevo pendiente de conteo:
        // 1) Sincronizar saldos bancarios con sistema
        // 2) Precargar las denominaciones exactas dejadas en el cierre anterior (100% editables)
        payload.value.pichincha_total = fromCents(toCents(response.system_balances?.pichincha))
        payload.value.guayaquil_total = fromCents(toCents(response.system_balances?.guayaquil))
        payload.value.observations = ''

        if (response.initial_balances?.cash_details) {
          applyCashDetailsToPayload(response.initial_balances.cash_details)
          preloadedFromPreviousDate.value = response.initial_balances.origin_date || null
        } else {
          clearCashCount()
        }
      }
    }
  } catch (error) {
    console.error('Error fetching cash count status:', error)
  } finally {
    loading.value = false
  }
}

// Búsqueda e Historial de Cuadres
const fetchHistory = async (page = 1) => {
  historyLoading.value = true
  historyPage.value = page
  try {
    const response = await $api('daily-cash-counts/history', {
      params: {
        search: historySearch.value || undefined,
        page: page,
        per_page: 12,
      },
    })

    if (response && response.success) {
      historyItems.value = response.data?.data || []
      historyTotal.value = response.data?.total || 0
      historyLastPage.value = response.data?.last_page || 1
    }
  } catch (error) {
    console.error('Error fetching cash count history:', error)
  } finally {
    historyLoading.value = false
  }
}

const openHistoryDialog = () => {
  historyDialog.value = true
  fetchHistory(1)
}

const goToLatestCount = () => {
  if (latestOverallCount.value && latestOverallCount.value.count_date) {
    const cleanDate = extractYMD(latestOverallCount.value.count_date)

    payload.value.count_date = cleanDate
  }
}

const selectHistoryDate = dateStr => {
  if (dateStr) {
    const cleanDate = extractYMD(dateStr)

    payload.value.count_date = cleanDate
    historyDialog.value = false
  }
}

// Save cash counts
const saveArqueo = async () => {
  saving.value = true
  try {
    const response = await $api('daily-cash-counts/save', {
      method: 'POST',
      body: {
        count_date: payload.value.count_date,
        pichincha_total: parseFloat(payload.value.pichincha_total) || 0,
        guayaquil_total: parseFloat(payload.value.guayaquil_total) || 0,
        cash_details: payload.value.cash_details,
        observations: payload.value.observations,
      },
    })

    console.log(response)


    if (response.success) {
      showNotification(response.message || 'Arqueo de caja diario guardado con éxito.', 'success')
      await fetchStatus(payload.value.count_date)
    } else {
      showNotification(response.message || 'Error al procesar el arqueo de caja.', 'error')
    }
  } catch (error) {
    console.error('Error saving daily cash count:', error)

    const apiError = error?.response?.data?.message || 'Error al guardar el arqueo de caja diario.'

    showNotification(apiError, 'error')
  } finally {
    saving.value = false
  }
}

const sealDay = async () => {
  sealing.value = true
  try {
    const response = await $api('daily-cash-counts/seal', {
      method: 'POST',
      body: {
        count_date: payload.value.count_date,
      },
    })

    if (response && response.success) {
      showNotification(response.message || 'Día sellado correctamente.', 'success')
      await fetchStatus(payload.value.count_date)
    } else {
      showNotification(response?.message || 'Error al sellar el día.', 'error')
    }
  } catch (error) {
    console.error('Error sealing day:', error)
    showNotification('Error al sellar el día.', 'error')
  } finally {
    sealing.value = false
  }
}

const confirmSeal = async () => {
  // Close dialog and run the sealing action
  confirmSealDialog.value = false
  await sealDay()
}

// Watch date changes to reload data
watch(() => payload.value.count_date, newDate => {
  if (newDate) {
    fetchStatus(newDate)
  }
})

// Helper functions to get previous counts safely
const getPrevBillQty = denom => {
  return getDenomQty(initialBalances.value.cash_details?.bills, denom)
}

const getPrevCoinQty = denom => {
  return getDenomQty(initialBalances.value.cash_details?.coins, denom)
}

// Initialize & Auto-refresh on navigation
onMounted(() => {
  if (canAccessArqueo.value) {
    fetchStatus(payload.value.count_date)
  }
})

onActivated(() => {
  if (canAccessArqueo.value) {
    fetchStatus(payload.value.count_date)
  }
})
</script>

<template>
  <div class="arqueo-container pa-4 pa-sm-6 position-relative">
    <VProgressLinear v-if="loading" indeterminate color="primary" height="3" class="position-absolute"
      style="top: 0; left: 0; right: 0; z-index: 99;" />
  </div>

  <!-- Pantalla de Bloqueo por Permisos -->
  <div v-if="!canAccessArqueo" class="d-flex justify-center align-center" style="height: 450px">
    <VCard class="pa-8 text-center rounded-xl border-thin" elevation="8" max-width="450">
      <VIcon size="64" color="primary" class="mb-4">
        ri-lock-line
      </VIcon>
      <h3 class="text-h5 mb-2 font-weight-bold">
        Acceso Restringido
      </h3>
      <p class="text-body-1 text-medium-emphasis mb-6">
        Tu rol no cuenta con los permisos necesarios para realizar el
        arqueo de caja diario.
      </p>
      <VBtn color="primary" class="text-none font-weight-bold" prepend-icon="ri-arrow-left-line"
        @click="router.push('/dashboard')">
        Volver al Dashboard
      </VBtn>
    </VCard>
  </div>

  <!-- Skeleton Loader para Arqueo de Caja mientras carga -->
  <div v-else-if="loading" class="arqueo-skeleton-view">
    <!-- Header Skeleton -->
    <VCard class="mb-4 mb-sm-6 rounded-xl border-light pa-3 pa-sm-4 elevation-1">
      <div class="d-flex align-center justify-space-between flex-wrap gap-3">
        <div class="d-flex align-center gap-3">
          <div class="shimmer-box rounded-lg" style="width: 40px; height: 40px;" />
          <div class="d-flex flex-column gap-2">
            <div class="shimmer-line" style="width: 220px; height: 20px;" />
            <div class="shimmer-line d-none d-sm-block" style="width: 320px; height: 12px;" />
          </div>
        </div>
        <div class="d-flex align-center gap-2">
          <div class="shimmer-button" style="width: 130px; height: 36px;" />
          <div class="shimmer-button" style="width: 120px; height: 36px;" />
        </div>
      </div>
    </VCard>

    <!-- Banner Informativo Skeleton -->
    <VCard
      class="pa-3 pa-sm-4 mb-4 mb-sm-5 rounded-xl bg-slate-50 border elevation-0 d-flex justify-space-between align-center flex-wrap gap-2">
      <div class="shimmer-line" style="width: 240px; height: 18px;" />
      <div class="shimmer-button" style="width: 130px; height: 28px;" />
    </VCard>

    <!-- Fila 1 Skeleton: Comparativa (8 cols) + Resumen (4 cols) -->
    <VRow class="mb-4 mb-sm-6">
      <VCol cols="12" md="8">
        <VCard elevation="1" class="rounded-xl border-light pa-4 h-100">
          <div class="d-flex align-center justify-space-between mb-4 pb-2 border-b">
            <div class="d-flex align-center gap-2">
              <div class="shimmer-box rounded-lg" style="width: 32px; height: 32px;" />
              <div class="shimmer-line" style="width: 180px; height: 18px;" />
            </div>
            <div class="shimmer-chip" style="width: 140px; height: 24px;" />
          </div>
          <div class="d-flex flex-column gap-3">
            <div v-for="n in 3" :key="`sk-row-${n}`"
              class="pa-3 rounded-lg border bg-slate-50 d-flex flex-column flex-sm-row align-start align-sm-center justify-space-between gap-2">
              <div class="d-flex align-center gap-2">
                <div class="shimmer-box rounded-lg" style="width: 32px; height: 32px;" />
                <div class="shimmer-line" style="width: 120px; height: 16px;" />
              </div>
              <div class="d-flex gap-3 w-100 w-sm-auto justify-space-between">
                <div class="shimmer-line" style="width: 70px; height: 16px;" />
                <div class="shimmer-line" style="width: 70px; height: 16px;" />
                <div class="shimmer-line" style="width: 70px; height: 16px;" />
              </div>
            </div>
            <div
              class="pa-3 rounded-xl border-2 border-primary bg-primary-tonal d-flex align-center justify-space-between">
              <div class="shimmer-line" style="width: 120px; height: 18px;" />
              <div class="shimmer-line" style="width: 100px; height: 18px;" />
            </div>
          </div>
        </VCard>
      </VCol>

      <VCol cols="12" md="4">
        <VCard elevation="1" class="rounded-xl border-light pa-4 h-100 d-flex flex-column justify-space-between gap-3">
          <div class="d-flex align-center gap-2 pb-2 border-b">
            <div class="shimmer-box rounded-lg" style="width: 32px; height: 32px;" />
            <div class="shimmer-line" style="width: 160px; height: 18px;" />
          </div>
          <div class="pa-3 rounded-lg bg-slate-50 d-flex flex-column gap-2">
            <div class="shimmer-line" style="width: 90px; height: 12px;" />
            <div class="shimmer-line" style="width: 130px; height: 24px;" />
          </div>
          <div class="pa-3 rounded-lg bg-slate-50 d-flex flex-column gap-2">
            <div class="shimmer-line" style="width: 90px; height: 12px;" />
            <div class="shimmer-line" style="width: 130px; height: 20px;" />
          </div>
          <div class="pa-4 rounded-xl border bg-slate-100 text-center d-flex flex-column align-center gap-2">
            <div class="shimmer-line" style="width: 140px; height: 14px;" />
            <div class="shimmer-line" style="width: 150px; height: 26px;" />
          </div>
        </VCard>
      </VCol>
    </VRow>

    <!-- Fila 2 Skeleton: Billetes/Monedas (8 cols) + Cuentas (4 cols) -->
    <VRow>
      <VCol cols="12" md="8">
        <VCard elevation="1" class="rounded-xl border-light pa-4 h-100">
          <div class="d-flex align-center gap-2 mb-4 pb-2 border-b">
            <div class="shimmer-box rounded-lg" style="width: 32px; height: 32px;" />
            <div class="shimmer-line" style="width: 220px; height: 18px;" />
          </div>
          <VRow>
            <VCol cols="12" sm="6">
              <div v-for="n in 6" :key="`sb-${n}`" class="d-flex align-center justify-space-between py-2 border-b">
                <div class="shimmer-chip" style="width: 55px; height: 24px;" />
                <div class="shimmer-button" style="width: 95px; height: 28px;" />
                <div class="shimmer-line" style="width: 50px; height: 16px;" />
              </div>
            </VCol>
            <VCol cols="12" sm="6">
              <div v-for="n in 6" :key="`sc-${n}`" class="d-flex align-center justify-space-between py-2 border-b">
                <div class="shimmer-chip" style="width: 55px; height: 24px;" />
                <div class="shimmer-button" style="width: 95px; height: 28px;" />
                <div class="shimmer-line" style="width: 50px; height: 16px;" />
              </div>
            </VCol>
          </VRow>
        </VCard>
      </VCol>

      <VCol cols="12" md="4">
        <div class="d-flex flex-column gap-4 h-100">
          <VCard elevation="1" class="rounded-xl border-light pa-4">
            <div class="d-flex align-center gap-2 pb-2 border-b mb-3">
              <div class="shimmer-box rounded-lg" style="width: 32px; height: 32px;" />
              <div class="shimmer-line" style="width: 140px; height: 18px;" />
            </div>
            <div class="mb-3 d-flex flex-column gap-2">
              <div class="shimmer-line" style="width: 110px; height: 12px;" />
              <div class="shimmer-box" style="width: 100%; height: 38px;" />
            </div>
            <div class="d-flex flex-column gap-2">
              <div class="shimmer-line" style="width: 110px; height: 12px;" />
              <div class="shimmer-box" style="width: 100%; height: 38px;" />
            </div>
          </VCard>
          <VCard elevation="1" class="rounded-xl border-light pa-4">
            <div class="d-flex align-center gap-2 pb-2 border-b mb-3">
              <div class="shimmer-box rounded-lg" style="width: 32px; height: 32px;" />
              <div class="shimmer-line" style="width: 120px; height: 18px;" />
            </div>
            <div class="shimmer-box" style="width: 100%; height: 55px;" />
          </VCard>
        </div>
      </VCol>
    </VRow>
  </div>

  <!-- Contenido Principal -->
  <div v-else>
    <!-- Encabezado Principal (Sin fondo de tarjeta) -->
    <div class="d-flex align-center justify-space-between flex-wrap mb-4 mb-md-6 gap-3 gap-md-4">
      <div class="d-flex align-center gap-3">
        <VAvatar color="primary" variant="tonal" rounded="lg" size="42" size-sm="44">
          <VIcon icon="ri-safe-2-line" size="24" />
        </VAvatar>
        <div>
          <div class="d-flex align-center gap-2">
            <h1
              class="text-h5 text-sm-h4 font-weight-bold text-high-emphasis mb-0 operations-page-title d-flex align-center">
              Caja Diaria & Conciliación
            </h1>
            <div v-if="isSealed" class="status-pill-clean status-pending shrink-0">
              <span class="status-dot" />
              <span>DÍA SELLADO</span>
            </div>
            <div v-else-if="alreadyCounted" class="status-pill-clean status-paid shrink-0">
              <span class="status-dot" />
              <span>REGISTRADO</span>
            </div>
            <div v-else class="status-pill-clean status-partial shrink-0">
              <span class="status-dot" />
              <span>PENDIENTE</span>
            </div>
          </div>
          <p class="text-medium-emphasis mb-0 d-none d-sm-block">
            Cierre diario de control físico de dinero y conciliación bancaria
          </p>
        </div>
      </div>

      <!-- Acciones de Fecha e Historial -->
      <div class="d-flex align-center gap-2 flex-wrap ms-auto crud-header-actions">
        <!-- Botón Refrescar Saldos en Vivo -->
        <VBtn variant="tonal" color="secondary" size="small" class="rounded-lg text-none font-weight-bold"
          prepend-icon="ri-refresh-line" :loading="loading" title="Actualizar saldos de cuentas en tiempo real"
          @click="fetchStatus(payload.count_date)">
          Refrescar
        </VBtn>

        <!-- Botón Buscar / Historial -->
        <VBtn variant="flat" color="primary" size="small" class="rounded-lg text-none font-weight-bold"
          prepend-icon="ri-history-line" @click="openHistoryDialog">
          Buscar / Historial
        </VBtn>

        <!-- Acceso Rápido al Último Cuadre si la fecha actual es diferente -->
        <VBtn
          v-if="latestOverallCount && latestOverallCount.count_date && latestOverallCount.count_date !== payload.count_date"
          variant="flat" color="info" size="small" class="rounded-lg text-none font-weight-bold d-none d-sm-inline-flex"
          prepend-icon="ri-arrow-go-forward-line" @click="goToLatestCount">
          Último: {{ formatShortDate(latestOverallCount.count_date) }}
        </VBtn>

        <!-- Selector de Fecha de Corte -->
        <div class="d-flex align-center gap-1.5 bg-surface px-2.5 py-1 rounded-lg border custom-date-container">
          <VIcon icon="ri-calendar-event-line" color="primary" size="16" />
          <input v-model="payload.count_date" type="date"
            class="custom-date-input border-0 pa-0 font-weight-bold text-caption" :disabled="saving || loading">
        </div>
      </div>
    </div>

    <!-- Banner Informativo de Fecha -->
    <VCard v-if="dateFormatted"
      class="pa-3 pa-sm-4 mb-4 mb-sm-5 rounded-xl bg-primary-tonal border-primary elevation-0 d-flex justify-space-between align-center flex-wrap gap-2.5">
      <div class="d-flex align-center gap-2 flex-wrap min-w-0">
        <div class="d-flex align-center gap-2 min-w-0">
          <VIcon icon="ri-calendar-check-line" color="primary" size="20" class="shrink-0" />
          <span
            class="text-subtitle-2 text-sm-subtitle-1 font-weight-bold text-slate-900 capitalize-first text-truncate">
            {{ dateFormatted }}
          </span>
        </div>
        <VChip
          v-if="latestOverallCount && latestOverallCount.count_date && latestOverallCount.count_date !== payload.count_date"
          size="small" color="info" variant="tonal" class="font-weight-bold cursor-pointer" @click="goToLatestCount">
          <VIcon start icon="ri-history-line" size="14" />
          Último: {{ formatShortDate(latestOverallCount.count_date) }} ({{
            formatCurrency(latestOverallCount.grand_total) }})
        </VChip>
      </div>
      <div class="d-flex align-center gap-2 ms-auto ms-sm-0">
        <VBtn variant="text" color="primary" size="small" density="compact" class="text-none font-weight-bold"
          prepend-icon="ri-search-2-line" @click="openHistoryDialog">
          Ver todos los cuadres
        </VBtn>
      </div>
    </VCard>

    <!-- Fila 1: Comparativa de Saldos (8 cols) + Resumen de Cuadre (4 cols) -->
    <VRow class="mb-4 mb-sm-6">
      <!-- Columna Izquierda (8 cols): Comparativa Estructurada -->
      <VCol cols="12" md="8">
        <VCard elevation="1" class="rounded-xl border-light h-100 overflow-hidden">
          <VCardItem class="bg-white py-3 px-4 border-b">
            <template #title>
              <div class="d-flex align-center justify-space-between flex-wrap gap-2">
                <div class="d-flex align-center gap-2">
                  <VAvatar color="primary" variant="tonal" size="32" class="rounded-lg shrink-0">
                    <VIcon icon="ri-scales-3-line" size="18" />
                  </VAvatar>
                  <span class="text-subtitle-1 font-weight-bold text-slate-900">
                    Comparativa de Saldos
                  </span>
                </div>
                <div v-if="initialBalances.origin_date" class="status-pill-clean status-transfer cursor-pointer"
                  title="Hacer clic para ir al cuadre del día anterior"
                  @click="selectHistoryDate(initialBalances.origin_date)">
                  <span class="status-dot" />
                  <span>Arrastre: {{ initialBalances.origin_date }}</span>
                  <VIcon icon="ri-arrow-right-s-line" size="14" />
                </div>
              </div>
            </template>
          </VCardItem>

          <VCardText class="pa-0">
            <!-- VISTA MÓVIL COMPARATIVA DE SALDOS (d-md-none) -->
            <div class="d-md-none pa-3 d-flex flex-column gap-3">
              <!-- Efectivo Físico -->
              <div class="pa-3 rounded-xl border bg-slate-50">
                <div class="d-flex align-center justify-space-between mb-2 pb-2 border-b">
                  <div class="d-flex align-center gap-2">
                    <VAvatar color="success" variant="tonal" size="32" class="rounded-lg shrink-0">
                      <VIcon icon="ri-money-dollar-circle-line" size="18" />
                    </VAvatar>
                    <div>
                      <div class="font-weight-bold text-body-2 text-slate-900">
                        Efectivo Físico
                      </div>
                      <div class="text-caption text-slate-500">
                        Caja Chica Principal
                      </div>
                    </div>
                  </div>
                  <VBtn v-if="initialBalances.origin_date" variant="tonal" color="primary" size="x-small"
                    class="text-none font-weight-semibold" prepend-icon="ri-history-line"
                    @click="prevCountDetailsDialog = true">
                    Billetes
                  </VBtn>
                </div>
                <div class="d-flex gap-2 text-center">
                  <div class="flex-1 pa-1.5 rounded-lg bg-white border" style="flex: 1 1 0;">
                    <div class="text-caption text-slate-500 font-weight-medium" style="font-size: 0.68rem !important;">
                      INICIAL
                    </div>
                    <div class="font-weight-bold font-mono text-caption text-slate-800 text-truncate">
                      {{ formatCurrency(initialBalances.cash) }}
                    </div>
                  </div>
                  <div class="flex-1 pa-1.5 rounded-lg bg-white border" style="flex: 1 1 0;">
                    <div class="text-caption text-slate-500 font-weight-medium" style="font-size: 0.68rem !important;">
                      SISTEMA
                    </div>
                    <div class="font-weight-bold font-mono text-caption text-indigo text-truncate">
                      {{ formatCurrency(systemBalances.cash) }}
                    </div>
                  </div>
                  <div class="flex-1 pa-1.5 rounded-lg bg-white border border-success" style="flex: 1 1 0;">
                    <div class="text-caption text-success font-weight-bold" style="font-size: 0.68rem !important;">
                      HOY
                    </div>
                    <div class="font-weight-black font-mono text-caption text-success text-truncate">
                      {{ formatCurrency(totalCash) }}
                    </div>
                  </div>
                </div>
              </div>

              <!-- Banco Pichincha -->
              <div class="pa-3 rounded-xl border bg-slate-50">
                <div class="d-flex align-center gap-2 mb-2 pb-2 border-b">
                  <VAvatar color="warning" variant="tonal" size="32" class="rounded-lg shrink-0">
                    <VIcon icon="ri-bank-line" size="18" />
                  </VAvatar>
                  <div>
                    <div class="font-weight-bold text-body-2 text-slate-900">
                      Banco Pichincha
                    </div>
                    <div class="text-caption text-slate-500">
                      Cuenta de Ahorros
                    </div>
                  </div>
                </div>
                <div class="d-flex gap-2 text-center">
                  <div class="flex-1 pa-1.5 rounded-lg bg-white border" style="flex: 1 1 0;">
                    <div class="text-caption text-slate-500 font-weight-medium" style="font-size: 0.68rem !important;">
                      INICIAL
                    </div>
                    <div class="font-weight-bold font-mono text-caption text-slate-800 text-truncate">
                      {{ formatCurrency(initialBalances.pichincha) }}
                    </div>
                  </div>
                  <div class="flex-1 pa-1.5 rounded-lg bg-white border" style="flex: 1 1 0;">
                    <div class="text-caption text-slate-500 font-weight-medium" style="font-size: 0.68rem !important;">
                      SISTEMA
                    </div>
                    <div class="font-weight-bold font-mono text-caption text-indigo text-truncate">
                      {{ formatCurrency(systemBalances.pichincha) }}
                    </div>
                  </div>
                  <div class="flex-1 pa-1.5 rounded-lg bg-white border border-success" style="flex: 1 1 0;">
                    <div class="text-caption text-success font-weight-bold" style="font-size: 0.68rem !important;">
                      HOY
                    </div>
                    <div class="font-weight-black font-mono text-caption text-success text-truncate">
                      {{ formatCurrency(payload.pichincha_total) }}
                    </div>
                  </div>
                </div>
              </div>

              <!-- Banco Guayaquil -->
              <div class="pa-3 rounded-xl border bg-slate-50">
                <div class="d-flex align-center gap-2 mb-2 pb-2 border-b">
                  <VAvatar color="primary" variant="tonal" size="32" class="rounded-lg shrink-0">
                    <VIcon icon="ri-safe-2-line" size="18" />
                  </VAvatar>
                  <div>
                    <div class="font-weight-bold text-body-2 text-slate-900">
                      Banco Guayaquil
                    </div>
                    <div class="text-caption text-slate-500">
                      BGA Dólares (USD)
                    </div>
                  </div>
                </div>
                <div class="d-flex gap-2 text-center">
                  <div class="flex-1 pa-1.5 rounded-lg bg-white border" style="flex: 1 1 0;">
                    <div class="text-caption text-slate-500 font-weight-medium" style="font-size: 0.68rem !important;">
                      INICIAL
                    </div>
                    <div class="font-weight-bold font-mono text-caption text-slate-800 text-truncate">
                      {{ formatCurrency(initialBalances.guayaquil) }}
                    </div>
                  </div>
                  <div class="flex-1 pa-1.5 rounded-lg bg-white border" style="flex: 1 1 0;">
                    <div class="text-caption text-slate-500 font-weight-medium" style="font-size: 0.68rem !important;">
                      SISTEMA
                    </div>
                    <div class="font-weight-bold font-mono text-caption text-indigo text-truncate">
                      {{ formatCurrency(systemBalances.guayaquil) }}
                    </div>
                  </div>
                  <div class="flex-1 pa-1.5 rounded-lg bg-white border border-success" style="flex: 1 1 0;">
                    <div class="text-caption text-success font-weight-bold" style="font-size: 0.68rem !important;">
                      HOY
                    </div>
                    <div class="font-weight-black font-mono text-caption text-success text-truncate">
                      {{ formatCurrency(payload.guayaquil_total) }}
                    </div>
                  </div>
                </div>
              </div>

              <!-- TOTAL GENERAL CARD -->
              <div class="pa-3 rounded-xl border-2 border-primary bg-primary-tonal">
                <div class="d-flex align-center justify-space-between mb-2">
                  <span class="font-weight-black text-caption text-primary text-uppercase tracking-wider">
                    TOTAL GENERAL
                  </span>
                  <span class="text-body-2 font-weight-black font-mono text-success">
                    {{ formatCurrency(grandTotal) }}
                  </span>
                </div>
                <div class="d-flex gap-2 text-center">
                  <div class="flex-1 pa-1.5 rounded-lg bg-white border" style="flex: 1 1 0;">
                    <div class="text-caption text-slate-500 font-weight-medium" style="font-size: 0.65rem !important;">
                      INICIAL
                    </div>
                    <div class="font-weight-bold font-mono text-caption text-primary text-truncate">
                      {{ formatCurrency(initialBalances.total) }}
                    </div>
                  </div>
                  <div class="flex-1 pa-1.5 rounded-lg bg-white border" style="flex: 1 1 0;">
                    <div class="text-caption text-slate-500 font-weight-medium" style="font-size: 0.65rem !important;">
                      SISTEMA
                    </div>
                    <div class="font-weight-bold font-mono text-caption text-indigo text-truncate">
                      {{ formatCurrency(systemTotal) }}
                    </div>
                  </div>
                  <div class="flex-1 pa-1.5 rounded-lg bg-white border border-success" style="flex: 1 1 0;">
                    <div class="text-caption text-success font-weight-bold" style="font-size: 0.65rem !important;">
                      TOTAL HOY
                    </div>
                    <div class="font-weight-black font-mono text-caption text-success text-truncate">
                      {{ formatCurrency(grandTotal) }}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- VISTA ESCRITORIO COMPARATIVA DE SALDOS (d-none d-md-block) -->
            <div class="d-none d-md-block">
              <VTable hover class="arqueo-summary-table">
                <thead>
                  <tr class="bg-slate-50 text-caption font-weight-bold">
                    <th class="py-3 px-4 text-left font-weight-bold text-slate-700" style="width: 28%;">
                      CUENTA / CAJA
                    </th>
                    <th class="py-3 px-3 text-center font-weight-bold text-primary" style="width: 24%;">
                      <div class="d-flex align-center justify-center gap-1">
                        <VIcon size="16">
                          ri-history-line
                        </VIcon>
                        <span>SALDO INICIAL</span>
                      </div>
                      <div class="text-caption text-slate-500 font-weight-regular text-none"
                        style="font-size: 0.72rem !important;">
                        (Arrastre día anterior)
                      </div>
                    </th>
                    <th class="py-3 px-3 text-center font-weight-bold text-indigo" style="width: 24%;">
                      <div class="d-flex align-center justify-center gap-1">
                        <VIcon size="16">
                          ri-bank-card-line
                        </VIcon>
                        <span>SALDO EN SISTEMA</span>
                      </div>
                      <div class="text-caption text-slate-500 font-weight-regular text-none"
                        style="font-size: 0.72rem !important;">
                        (Movimientos en Cartera)
                      </div>
                    </th>
                    <th class="py-3 px-3 text-center font-weight-bold text-success" style="width: 24%;">
                      <div class="d-flex align-center justify-center gap-1">
                        <VIcon size="16">
                          ri-hand-coin-line
                        </VIcon>
                        <span>CONTEO DE HOY</span>
                      </div>
                      <div class="text-caption text-slate-500 font-weight-regular text-none"
                        style="font-size: 0.72rem !important;">
                        (Arqueo físico ingresado)
                      </div>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <!-- Fila 1: Efectivo -->
                  <tr>
                    <td class="py-3 px-4">
                      <div class="d-flex align-center gap-3">
                        <VAvatar color="success" variant="tonal" size="36" class="rounded-lg">
                          <VIcon icon="ri-money-dollar-circle-line" size="20" />
                        </VAvatar>
                        <div>
                          <div class="font-weight-bold text-body-2 text-slate-900">
                            Efectivo Físico
                          </div>
                          <div class="text-caption text-medium-emphasis">
                            Caja Chica Principal
                          </div>
                        </div>
                      </div>
                    </td>
                    <td class="py-3 px-3 text-center">
                      <div class="font-weight-bold font-mono text-body-1 text-slate-800">
                        {{ formatCurrency(initialBalances.cash) }}
                      </div>
                      <VBtn v-if="initialBalances.origin_date" variant="text" color="primary" size="x-small"
                        class="px-1 text-none font-weight-semibold" prepend-icon="ri-history-line"
                        @click="prevCountDetailsDialog = true">
                        Ver billetes
                      </VBtn>
                    </td>
                    <td class="py-3 px-3 text-center">
                      <div class="font-weight-bold font-mono text-body-1 text-indigo">
                        {{ formatCurrency(systemBalances.cash) }}
                      </div>
                    </td>
                    <td class="py-3 px-3 text-center">
                      <div class="font-weight-black font-mono text-body-1"
                        :class="cashDifferenceCents === 0 ? 'text-success' : 'text-error'">
                        {{ formatCurrency(totalCash) }}
                      </div>
                      <div v-if="cashDifferenceCents !== 0" class="text-caption font-mono font-weight-bold text-error">
                        Dif: {{ cashDifferenceCents > 0 ? '+' : '' }}{{ formatCurrency(cashDifference) }}
                      </div>
                    </td>
                  </tr>

                  <!-- Fila 2: Banco Pichincha -->
                  <tr>
                    <td class="py-3 px-4">
                      <div class="d-flex align-center gap-3">
                        <VAvatar color="warning" variant="tonal" size="36" class="rounded-lg">
                          <VIcon icon="ri-bank-line" size="20" />
                        </VAvatar>
                        <div>
                          <div class="font-weight-bold text-body-2 text-slate-900">
                            Banco Pichincha
                          </div>
                          <div class="text-caption text-medium-emphasis">
                            Cuenta de Ahorros
                          </div>
                        </div>
                      </div>
                    </td>
                    <td class="py-3 px-3 text-center">
                      <div class="font-weight-bold font-mono text-body-1 text-slate-800">
                        {{ formatCurrency(initialBalances.pichincha) }}
                      </div>
                    </td>
                    <td class="py-3 px-3 text-center">
                      <div class="font-weight-bold font-mono text-body-1 text-indigo">
                        {{ formatCurrency(systemBalances.pichincha) }}
                      </div>
                    </td>
                    <td class="py-3 px-3 text-center">
                      <div class="font-weight-black font-mono text-body-1"
                        :class="pichinchaDifferenceCents === 0 ? 'text-success' : 'text-error'">
                        {{ formatCurrency(payload.pichincha_total) }}
                      </div>
                      <div v-if="pichinchaDifferenceCents !== 0" class="text-caption font-mono font-weight-bold text-error">
                        Dif: {{ pichinchaDifferenceCents > 0 ? '+' : '' }}{{ formatCurrency(pichinchaDifference) }}
                      </div>
                    </td>
                  </tr>

                  <!-- Fila 3: Banco Guayaquil -->
                  <tr>
                    <td class="py-3 px-4">
                      <div class="d-flex align-center gap-3">
                        <VAvatar color="primary" variant="tonal" size="36" class="rounded-lg">
                          <VIcon icon="ri-safe-2-line" size="20" />
                        </VAvatar>
                        <div>
                          <div class="font-weight-bold text-body-2 text-slate-900">
                            Banco Guayaquil
                          </div>
                          <div class="text-caption text-medium-emphasis">
                            BGA Dólares (USD)
                          </div>
                        </div>
                      </div>
                    </td>
                    <td class="py-3 px-3 text-center">
                      <div class="font-weight-bold font-mono text-body-1 text-slate-800">
                        {{ formatCurrency(initialBalances.guayaquil) }}
                      </div>
                    </td>
                    <td class="py-3 px-3 text-center">
                      <div class="font-weight-bold font-mono text-body-1 text-indigo">
                        {{ formatCurrency(systemBalances.guayaquil) }}
                      </div>
                    </td>
                    <td class="py-3 px-3 text-center">
                      <div class="font-weight-black font-mono text-body-1"
                        :class="guayaquilDifferenceCents === 0 ? 'text-success' : 'text-error'">
                        {{ formatCurrency(payload.guayaquil_total) }}
                      </div>
                      <div v-if="guayaquilDifferenceCents !== 0" class="text-caption font-mono font-weight-bold text-error">
                        Dif: {{ guayaquilDifferenceCents > 0 ? '+' : '' }}{{ formatCurrency(guayaquilDifference) }}
                      </div>
                    </td>
                  </tr>
                </tbody>

                <!-- Pie de tabla con Totales -->
                <tfoot>
                  <tr class="bg-slate-100 border-t">
                    <td class="py-3 px-4 font-weight-black text-slate-900 text-uppercase">
                      TOTAL GENERAL
                    </td>
                    <td class="py-3 px-3 text-center font-weight-black font-mono text-body-1 text-primary">
                      {{ formatCurrency(initialBalances.total) }}
                    </td>
                    <td class="py-3 px-3 text-center font-weight-black font-mono text-body-1 text-indigo">
                      {{ formatCurrency(systemTotal) }}
                    </td>
                    <td class="py-3 px-3 text-center font-weight-black font-mono text-body-1"
                      :class="isSystemBalanced ? 'text-success' : 'text-error'">
                      {{ formatCurrency(grandTotal) }}
                    </td>
                  </tr>
                </tfoot>
              </VTable>
            </div>
          </VCardText>
        </VCard>
      </VCol>

      <!-- Columna Derecha (4 cols): Resumen de Cuadre -->
      <VCol cols="12" md="4">
        <VCard elevation="1" class="rounded-xl d-flex flex-column h-100 border-light overflow-hidden">
          <VCardItem class="bg-white py-3 px-4 border-b">
            <template #title>
              <div class="d-flex align-center gap-2">
                <VAvatar color="primary" variant="tonal" size="32" class="rounded-lg">
                  <VIcon icon="ri-dashboard-3-line" size="18" />
                </VAvatar>
                <span class="text-subtitle-1 font-weight-bold text-slate-900 text-uppercase">
                  Resumen de Cuadre
                </span>
              </div>
            </template>
          </VCardItem>

          <VCardText class="pa-4 d-flex flex-column flex-grow-1 justify-space-around gap-3">
            <!-- Conteo Físico Total -->
            <div class="d-flex justify-space-between align-center pa-2 rounded-lg bg-slate-50">
              <div>
                <div class="font-weight-bold text-body-2 text-slate-900">
                  Total Físico Hoy
                </div>
                <div class="text-caption text-medium-emphasis">
                  (Arqueo ingresado)
                </div>
              </div>
              <div class="text-h6 font-weight-black font-mono text-primary">
                {{ formatCurrency(grandTotal) }}
              </div>
            </div>

            <!-- Saldo Teórico en Sistema -->
            <div class="d-flex justify-space-between align-center pa-2 rounded-lg bg-slate-50">
              <div>
                <div class="font-weight-bold text-body-2 text-slate-900">
                  Total en Cartera
                </div>
                <div class="text-caption text-medium-emphasis">
                  (Saldo en Sistema)
                </div>
              </div>
              <div class="text-body-1 font-weight-black font-mono text-slate-800">
                {{ formatCurrency(systemTotal) }}
              </div>
            </div>

            <!-- Diferencia (Alerta Cuadrado / Descuadre con precisión exacta a 1 centavo) -->
            <div class="pa-4 rounded-xl text-center"
              :class="isSystemBalanced ? 'bg-success-tonal border-success' : 'bg-error-tonal border-error'">
              <div class="font-weight-bold text-caption text-uppercase mb-1"
                :class="isSystemBalanced ? 'text-success' : 'text-error'">
                {{ isSystemBalanced ? '✓ Arqueo Cuadrado' : '⚠ Diferencia con Sistema' }}
              </div>
              <div class="text-h5 font-weight-black font-mono"
                :class="isSystemBalanced ? 'text-success' : 'text-error'">
                {{ totalDifferenceSystemCents > 0 ? '+' : '' }}{{ formatCurrency(totalDifferenceSystem) }}
              </div>
              <div class="text-caption text-slate-600 mt-1 font-weight-medium">
                {{ isSystemBalanced ? 'Sin diferencias registradas' : (totalDifferenceSystemCents > 0 ? 'Sobrante en caja' : 'Faltante en caja') }}
              </div>
            </div>
          </VCardText>
        </VCard>
      </VCol>
    </VRow>

    <!-- Fila 2: Desglose Físico (8 cols) + Cuentas y Observaciones (4 cols) -->
    <VRow>
      <!-- Desglose Físico de Efectivo -->
      <VCol cols="12" md="8">
        <VCard elevation="1" class="rounded-xl border-light h-100 overflow-hidden">
          <VCardItem class="bg-white py-3 px-4 border-b">
            <template #title>
              <div class="d-flex align-center justify-space-between flex-wrap gap-2">
                <div class="d-flex align-center gap-2 flex-wrap">
                  <VAvatar color="primary" variant="tonal" size="32" class="rounded-lg">
                    <VIcon icon="ri-coins-line" size="18" />
                  </VAvatar>
                  <span class="font-weight-bold text-subtitle-1 text-slate-900">
                    Desglose Físico de Efectivo (Caja Chica)
                  </span>
                  <VChip
                    v-if="!alreadyCounted && preloadedFromPreviousDate"
                    size="x-small"
                    color="info"
                    variant="tonal"
                    prepend-icon="ri-history-line"
                    class="font-weight-semibold"
                  >
                    Precargado de {{ preloadedFromPreviousDate }}
                  </VChip>
                </div>

                <div v-if="!isSealed" class="d-flex align-center gap-1">
                  <VBtn
                    v-if="initialBalances.cash_details && !preloadedFromPreviousDate"
                    variant="text"
                    color="primary"
                    size="x-small"
                    class="text-none font-weight-semibold"
                    prepend-icon="ri-history-line"
                    :disabled="saving || loading"
                    @click="restorePreviousCashCount"
                  >
                    Cargar cierre anterior
                  </VBtn>
                  <VBtn
                    variant="text"
                    color="secondary"
                    size="x-small"
                    class="text-none font-weight-semibold"
                    prepend-icon="ri-eraser-line"
                    :disabled="saving || loading || totalCashCents === 0"
                    title="Poner todos los billetes y monedas en 0 para contar desde cero"
                    @click="clearCashCount"
                  >
                    Limpiar conteo
                  </VBtn>
                </div>
              </div>
            </template>
          </VCardItem>

          <VCardText class="pa-4 bg-white">
            <VRow>
              <!-- Columna Billetes -->
              <VCol cols="12" sm="6" class="border-right-divider pr-sm-4">
                <div class="d-flex align-center justify-space-between mb-3 pb-2 border-b">
                  <div class="d-flex align-center gap-2">
                    <VIcon icon="ri-bill-line" color="primary" size="18" />
                    <span class="font-weight-bold text-subtitle-2 text-slate-800 text-uppercase">Billetes</span>
                  </div>
                  <span class="text-caption font-mono font-weight-bold text-primary">
                    {{ formatCurrency(totalBills) }}
                  </span>
                </div>
                <table class="w-100 table-cash">
                  <thead>
                    <tr>
                      <th class="text-left py-2 text-slate-500 text-caption font-weight-bold">
                        Denom.
                      </th>
                      <th class="text-center py-2 text-slate-500 text-caption font-weight-bold" style="width: 130px;">
                        Cantidad
                      </th>
                      <th class="text-right py-2 text-slate-500 text-caption font-weight-bold">
                        Subtotal
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="denom in billsList" :key="`bill-${denom}`" class="cash-row"
                      :class="{ 'row-active': (parseInt(payload.cash_details.bills[denom]) || 0) > 0 }">
                      <td class="py-1.5">
                        <div class="bill-badge">
                          <VIcon icon="ri-bill-line" size="13" class="me-1 opacity-70" />
                          <span>${{ denom }}</span>
                        </div>
                      </td>
                      <td class="py-1.5 text-center">
                        <div class="cash-stepper"
                          :class="{ 'has-qty': (parseInt(payload.cash_details.bills[denom]) || 0) > 0 }">
                          <button type="button" class="stepper-btn" title="Restar 1"
                            :disabled="saving || loading || isSealed || (parseInt(payload.cash_details.bills[denom]) || 0) <= 0"
                            @click="decrementBill(denom)">
                            <VIcon icon="ri-subtract-line" size="13" />
                          </button>
                          <input v-model.number="payload.cash_details.bills[denom]" type="number" min="0"
                            class="stepper-input" placeholder="0" :disabled="saving || loading || isSealed"
                            @focus="$event.target.select()">
                          <button type="button" class="stepper-btn" title="Sumar 1"
                            :disabled="saving || loading || isSealed" @click="incrementBill(denom)">
                            <VIcon icon="ri-add-line" size="13" />
                          </button>
                        </div>
                      </td>
                      <td class="py-1.5 text-right">
                        <span class="font-mono"
                          :class="(parseInt(payload.cash_details.bills[denom]) || 0) > 0 ? 'font-weight-black text-primary text-body-2' : 'font-weight-medium text-slate-400 text-caption'">
                          {{ formatCurrency(denom * (parseInt(payload.cash_details.bills[denom]) || 0)) }}
                        </span>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </VCol>

              <!-- Columna Monedas -->
              <VCol cols="12" sm="6" class="pl-sm-4">
                <div class="d-flex align-center justify-space-between mb-3 pb-2 border-b">
                  <div class="d-flex align-center gap-2">
                    <VIcon icon="ri-copper-coin-line" color="warning" size="18" />
                    <span class="font-weight-bold text-subtitle-2 text-slate-800 text-uppercase">Monedas</span>
                  </div>
                  <span class="text-caption font-mono font-weight-bold text-warning-darken-1" style="color: #d97706;">
                    {{ formatCurrency(totalCoins) }}
                  </span>
                </div>
                <table class="w-100 table-cash">
                  <thead>
                    <tr>
                      <th class="text-left py-2 text-slate-500 text-caption font-weight-bold">
                        Denom.
                      </th>
                      <th class="text-center py-2 text-slate-500 text-caption font-weight-bold" style="width: 130px;">
                        Cantidad
                      </th>
                      <th class="text-right py-2 text-slate-500 text-caption font-weight-bold">
                        Subtotal
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="denom in coinsList" :key="`coin-${denom}`" class="cash-row"
                      :class="{ 'row-active': (parseInt(payload.cash_details.coins[denom]) || 0) > 0 }">
                      <td class="py-1.5">
                        <div class="coin-badge">
                          <VIcon icon="ri-copper-coin-line" size="13" class="me-1 opacity-70" />
                          <span>${{ denom }}</span>
                        </div>
                      </td>
                      <td class="py-1.5 text-center">
                        <div class="cash-stepper coin-stepper"
                          :class="{ 'has-qty': (parseInt(payload.cash_details.coins[denom]) || 0) > 0 }">
                          <button type="button" class="stepper-btn" title="Restar 1"
                            :disabled="saving || loading || isSealed || (parseInt(payload.cash_details.coins[denom]) || 0) <= 0"
                            @click="decrementCoin(denom)">
                            <VIcon icon="ri-subtract-line" size="13" />
                          </button>
                          <input v-model.number="payload.cash_details.coins[denom]" type="number" min="0"
                            class="stepper-input" placeholder="0" :disabled="saving || loading || isSealed"
                            @focus="$event.target.select()">
                          <button type="button" class="stepper-btn" title="Sumar 1"
                            :disabled="saving || loading || isSealed" @click="incrementCoin(denom)">
                            <VIcon icon="ri-add-line" size="13" />
                          </button>
                        </div>
                      </td>
                      <td class="py-1.5 text-right">
                        <span class="font-mono"
                          :class="(parseInt(payload.cash_details.coins[denom]) || 0) > 0 ? 'font-weight-black text-slate-900 text-body-2' : 'font-weight-medium text-slate-400 text-caption'">
                          {{ formatCurrency(fromCents(toCents(denom) * (parseInt(payload.cash_details.coins[denom], 10) || 0))) }}
                        </span>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </VCol>
            </VRow>

            <!-- Panel Subtotal Efectivo -->
            <div class="total-cash-panel mt-4 pa-3 pa-sm-4 rounded-xl bg-slate-50 border">
              <div class="d-flex justify-space-between align-center flex-wrap gap-2 mb-2">
                <div class="d-flex flex-column">
                  <span class="text-caption font-weight-bold text-slate-500 text-uppercase">Subtotales de
                    Efectivo</span>
                  <span class="text-caption text-sm-body-2 text-slate-800">
                    Billetes: <strong class="font-mono text-slate-900">{{ formatCurrency(totalBills) }}</strong> |
                    Monedas: <strong class="font-mono text-slate-900">{{ formatCurrency(totalCoins) }}</strong>
                  </span>
                </div>
                <div class="d-flex align-center gap-2 gap-sm-3">
                  <span class="text-subtitle-2 text-sm-h6 font-weight-black text-slate-900 text-uppercase">Físico
                    Contado:</span>
                  <span class="text-h6 text-sm-h5 font-weight-black text-success font-mono">{{
                    formatCurrency(totalCash)
                  }}</span>
                </div>
              </div>
              <div class="d-flex justify-space-between align-center pt-2 border-t flex-wrap gap-2">
                <span class="text-caption font-weight-medium text-slate-600">
                  Sistema (Caja Chica):
                  <strong class="font-mono text-slate-900">{{ formatCurrency(systemBalances.cash) }}</strong>
                </span>
                <span class="text-caption font-weight-bold"
                  :class="cashDifferenceCents === 0 ? 'text-success' : 'text-error'">
                  Diferencia:
                  <strong class="font-mono">{{ cashDifferenceCents > 0 ? '+' : '' }}{{ formatCurrency(cashDifference)
                  }}</strong>
                </span>
              </div>
            </div>
          </VCardText>
        </VCard>
      </VCol>

      <!-- Saldos Bancarios y Acciones -->
      <VCol cols="12" md="4">
        <div class="d-flex flex-column gap-5 h-100 justify-space-between">
          <!-- Cuentas Bancarias -->
          <VCard elevation="1" class="rounded-xl border-light overflow-hidden">
            <VCardItem class="bg-white py-3 px-4 border-b">
              <template #title>
                <div class="d-flex align-center gap-2">
                  <VAvatar color="primary" variant="tonal" size="32" class="rounded-lg">
                    <VIcon icon="ri-bank-line" size="18" />
                  </VAvatar>
                  <span class="font-weight-bold text-subtitle-1 text-slate-900">
                    Saldos Bancarios
                  </span>
                </div>
              </template>
            </VCardItem>
            <VCardText class="pa-4 bg-white d-flex flex-column gap-4">
              <!-- Pichincha -->
              <div>
                <div class="d-flex justify-space-between align-center mb-1 flex-wrap gap-1">
                  <label class="text-caption font-weight-bold text-slate-800">Banco Pichincha ($)</label>
                  <div class="d-flex align-center gap-1">
                    <span class="text-caption font-weight-medium text-slate-500">
                      Sistema: <strong class="font-mono text-slate-900">{{ formatCurrency(systemBalances.pichincha)
                      }}</strong>
                    </span>
                    <VBtn v-if="!isSealed" variant="text" color="primary" size="x-small" density="compact"
                      class="px-1 text-none font-weight-bold" title="Copiar saldo de sistema al conteo de hoy"
                      @click="pichinchaVal = systemBalances.pichincha">
                      Copiar
                    </VBtn>
                  </div>
                </div>
                <VTextField v-model.number="pichinchaVal" type="number" min="0" step="0.01" placeholder="0.00"
                  prepend-inner-icon="ri-bank-card-line" variant="outlined" density="comfortable" hide-details="auto"
                  color="primary" class="bank-input" :disabled="saving || loading || isSealed"
                  @focus="$event.target.select()" />
                <div class="text-right text-caption mt-1 font-weight-bold"
                  :class="pichinchaDifferenceCents === 0 ? 'text-success' : 'text-error'">
                  Dif: {{ pichinchaDifferenceCents > 0 ? '+' : '' }}{{ formatCurrency(pichinchaDifference) }}
                </div>
              </div>

              <!-- Guayaquil -->
              <div>
                <div class="d-flex justify-space-between align-center mb-1 flex-wrap gap-1">
                  <label class="text-caption font-weight-bold text-slate-800">Banco Guayaquil ($)</label>
                  <div class="d-flex align-center gap-1">
                    <span class="text-caption font-weight-medium text-slate-500">
                      Sistema: <strong class="font-mono text-slate-900">{{ formatCurrency(systemBalances.guayaquil)
                      }}</strong>
                    </span>
                    <VBtn v-if="!isSealed" variant="text" color="primary" size="x-small" density="compact"
                      class="px-1 text-none font-weight-bold" title="Copiar saldo de sistema al conteo de hoy"
                      @click="guayaquilVal = systemBalances.guayaquil">
                      Copiar
                    </VBtn>
                  </div>
                </div>
                <VTextField v-model.number="guayaquilVal" type="number" min="0" step="0.01" placeholder="0.00"
                  prepend-inner-icon="ri-bank-card-line" variant="outlined" density="comfortable" hide-details="auto"
                  color="primary" class="bank-input" :disabled="saving || loading || isSealed"
                  @focus="$event.target.select()" />
                <div class="text-right text-caption mt-1 font-weight-bold"
                  :class="guayaquilDifferenceCents === 0 ? 'text-success' : 'text-error'">
                  Dif: {{ guayaquilDifferenceCents > 0 ? '+' : '' }}{{ formatCurrency(guayaquilDifference) }}
                </div>
              </div>
            </VCardText>
          </VCard>

          <!-- Observaciones -->
          <VCard elevation="1" class="rounded-xl border-light overflow-hidden">
            <VCardItem class="bg-white py-3 px-4 border-b">
              <template #title>
                <div class="d-flex align-center gap-2">
                  <VAvatar color="secondary" variant="tonal" size="32" class="rounded-lg">
                    <VIcon icon="ri-file-text-line" size="18" />
                  </VAvatar>
                  <span class="font-weight-bold text-subtitle-1 text-slate-900">Observaciones</span>
                </div>
              </template>
            </VCardItem>
            <VCardText class="pa-4 bg-white">
              <VTextarea v-model="payload.observations" label="Describa diferencias o novedades..." rows="2"
                variant="outlined" density="comfortable" hide-details="auto" color="primary"
                :disabled="saving || loading || isSealed" />
            </VCardText>
          </VCard>

          <!-- Botones de Acción -->
          <div class="arqueo-action-buttons d-flex flex-column flex-sm-row flex-md-column gap-2.5 w-100">
            <VBtn variant="elevated" color="primary" height="44"
              class="arqueo-btn font-weight-bold elevation-1 text-none"
              style="font-size: 0.95rem; letter-spacing: 0.2px;" :loading="saving"
              :disabled="saving || sealing || loading || isSealed" prepend-icon="ri-save-3-line" @click="saveArqueo">
              Guardar Arqueo Diario
            </VBtn>
            <VBtn variant="tonal" color="primary" height="44" class="arqueo-btn font-weight-bold text-none"
              style="font-size: 0.95rem; letter-spacing: 0.2px;" :loading="sealing"
              :disabled="sealing || saving || loading || isSealed" prepend-icon="ri-lock-password-line"
              @click="confirmSealDialog = true">
              Sellar Día
            </VBtn>
          </div>
        </div>
      </VCol>
    </VRow>

    <!-- Diálogo de Confirmación de Sellado -->
    <VDialog v-model="confirmSealDialog" scrollable persistent max-width="480">
      <VCard class="custom-dialog-card elevation-24">
        <div class="custom-dialog-header-primary">
          <VBtn icon="ri-close-line" variant="text" size="small" class="custom-dialog-close-btn" :disabled="sealing"
            @click="confirmSealDialog = false" />
          <div class="custom-dialog-avatar">
            <VIcon icon="ri-lock-password-line" />
          </div>
          <h3 class="custom-dialog-title">
            Confirmar Sellado del Día
          </h3>
          <p class="custom-dialog-subtitle">
            Esta acción cerrará permanentemente los registros de arqueo
          </p>
        </div>

        <VCardText class="pa-6 text-center text-body-1">
          ¿Estás seguro de que deseas sellar el día seleccionado? Esta acción no podrá deshacerse.
        </VCardText>

        <VDivider />

        <VCardActions class="pa-4 d-flex justify-end align-center gap-3"
          style="position: sticky; bottom: 0; z-index: 2;">
          <VBtn variant="outlined" color="secondary" prepend-icon="ri-close-line"
            class="rounded-lg px-6 font-weight-medium" height="40" :disabled="sealing"
            @click="confirmSealDialog = false">
            Cancelar
          </VBtn>
          <VBtn color="primary" variant="elevated" prepend-icon="ri-check-line" class="rounded-lg px-6 font-weight-bold"
            height="40" :loading="sealing" :disabled="sealing" @click="confirmSeal">
            Confirmar Sellado
          </VBtn>
        </VCardActions>
      </VCard>
    </VDialog>

    <!-- Diálogo de Desglose Día Anterior -->
    <VDialog v-model="prevCountDetailsDialog" scrollable max-width="600" :fullscreen="$vuetify.display.smAndDown">
      <VCard class="custom-dialog-card elevation-24">
        <div class="custom-dialog-header-primary">
          <VBtn icon="ri-close-line" variant="text" size="small" class="custom-dialog-close-btn"
            @click="prevCountDetailsDialog = false" />
          <div class="custom-dialog-avatar">
            <VIcon icon="ri-history-line" />
          </div>
          <h3 class="custom-dialog-title">
            Desglose de Efectivo del Día Anterior
          </h3>
          <p class="custom-dialog-subtitle">
            Fecha del cierre: {{ initialBalances.origin_date || 'N/A' }}
          </p>
        </div>

        <VCardText v-if="initialBalances.cash_details" class="pa-6">
          <VRow>
            <!-- Billetes -->
            <VCol cols="12" sm="6" class="border-right-divider pr-sm-4">
              <div class="d-flex align-center gap-2 mb-3 pb-2 border-b">
                <VIcon icon="ri-bill-line" color="primary" size="18" />
                <span class="font-weight-bold text-subtitle-2 text-slate-800 text-uppercase">Billetes</span>
              </div>
              <table class="w-100 table-cash text-uppercase">
                <thead>
                  <tr>
                    <th class="text-left py-1 text-slate-500 text-caption font-weight-bold">
                      Denom.
                    </th>
                    <th class="text-center py-1 text-slate-500 text-caption font-weight-bold">
                      Cant.
                    </th>
                    <th class="text-right py-1 text-slate-500 text-caption font-weight-bold">
                      Subtotal
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="denom in billsList" :key="`prev-bill-${denom}`">
                    <td class="py-2">
                      <div class="bill-badge">
                        <VIcon icon="ri-bill-line" size="13" class="me-1 opacity-70" />
                        <span>${{ denom }}</span>
                      </div>
                    </td>
                    <td class="py-2 text-center font-weight-bold font-mono text-slate-800">
                      {{ getPrevBillQty(denom) }}
                    </td>
                    <td class="py-2 text-right font-weight-bold font-mono text-slate-900">
                      {{ formatCurrency(denom * getPrevBillQty(denom)) }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </VCol>

            <!-- Monedas -->
            <VCol cols="12" sm="6" class="pl-sm-4">
              <div class="d-flex align-center gap-2 mb-3 pb-2 border-b">
                <VIcon icon="ri-coins-line" color="secondary" size="18" />
                <span class="font-weight-bold text-subtitle-2 text-slate-800 text-uppercase">Monedas</span>
              </div>
              <table class="w-100 table-cash text-uppercase">
                <thead>
                  <tr>
                    <th class="text-left py-1 text-slate-500 text-caption font-weight-bold">
                      Denom.
                    </th>
                    <th class="text-center py-1 text-slate-500 text-caption font-weight-bold">
                      Cant.
                    </th>
                    <th class="text-right py-1 text-slate-500 text-caption font-weight-bold">
                      Subtotal
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="denom in coinsList" :key="`prev-coin-${denom}`">
                    <td class="py-2">
                      <div class="coin-badge">
                        <VIcon icon="ri-copper-coin-line" size="13" class="me-1 opacity-70" />
                        <span>${{ denom }}</span>
                      </div>
                    </td>
                    <td class="py-2 text-center font-weight-bold font-mono text-slate-800">
                      {{ getPrevCoinQty(denom) }}
                    </td>
                    <td class="py-2 text-right font-weight-bold font-mono text-slate-900">
                      {{ formatCurrency(fromCents(toCents(denom) * getPrevCoinQty(denom))) }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </VCol>
          </VRow>

          <VDivider class="my-4" />

          <div class="d-flex justify-space-between align-center px-2 py-1">
            <span class="font-weight-bold text-subtitle-1 text-slate-900">Total Efectivo Día Anterior:</span>
            <span class="text-h6 font-weight-black text-success font-mono">{{ formatCurrency(initialBalances.cash)
            }}</span>
          </div>
        </VCardText>

        <VCardText v-else class="pa-8 text-center">
          <VIcon size="48" color="warning" class="mb-2">
            ri-information-line
          </VIcon>
          <p class="text-body-1 text-medium-emphasis mb-0">
            No se encontraron detalles de billetes y monedas registrados para el día anterior ({{
              initialBalances.origin_date || 'N/A' }}).
          </p>
        </VCardText>

        <VDivider />
        <VCardActions class="pa-4 d-flex justify-end align-center gap-3 bg-white"
          style="position: sticky; bottom: 0; z-index: 2;">
          <VBtn variant="outlined" color="secondary" prepend-icon="ri-close-line"
            class="rounded-lg px-6 font-weight-medium" height="40" @click="prevCountDetailsDialog = false">
            Cerrar
          </VBtn>
        </VCardActions>
      </VCard>
    </VDialog>

    <!-- Modal de Búsqueda e Historial de Cuadres -->
    <VDialog v-model="historyDialog" max-width="1200" :fullscreen="$vuetify.display.smAndDown" scrollable>
      <VCard class="custom-dialog-card rounded-xl overflow-hidden">
        <!-- Header del Modal con estilo estándar del tema -->
        <div class="custom-dialog-header-primary">
          <VBtn icon="ri-close-line" variant="text" size="small" class="custom-dialog-close-btn"
            @click="historyDialog = false" />
          <div class="custom-dialog-avatar">
            <VIcon icon="ri-history-line" size="24" />
          </div>
          <h3 class="custom-dialog-title">
            Historial y Búsqueda de Cuadres de Caja
          </h3>
          <p class="custom-dialog-subtitle">
            Consulta los arqueos guardados, fechas, observaciones y billetes registrados
          </p>
        </div>

        <VDivider />

        <!-- Buscador y Filtros -->
        <div class="pa-4 bg-slate-50 border-b">
          <div class="d-flex align-center gap-3 flex-wrap">
            <VTextField v-model="historySearch"
              placeholder="Buscar por fecha (ej: 2026-09-22), responsable u observación..." density="compact"
              variant="outlined" prepend-inner-icon="ri-search-line" clearable hide-details class="flex-grow-1 bg-white"
              @keyup.enter="fetchHistory(1)" @click:clear="historySearch = ''; fetchHistory(1)" />
            <VBtn color="primary" variant="flat" class="text-none font-weight-bold px-5" prepend-icon="ri-search-line"
              :loading="historyLoading" @click="fetchHistory(1)">
              Buscar
            </VBtn>
          </div>
        </div>

        <!-- Contenido de la Tabla -->
        <VCardText class="pa-0" style="max-height: 520px;">
          <div v-if="!historyLoading && (!historyItems || historyItems.length === 0)" class="pa-8 text-center">
            <VIcon size="48" color="medium-emphasis" class="mb-2">
              ri-folder-history-line
            </VIcon>
            <p class="text-body-1 font-weight-medium text-slate-700 mb-1">
              No se encontraron cuadres registrados
            </p>
            <p class="text-caption text-medium-emphasis mb-0">
              Prueba con otros términos de búsqueda o registra el primer arqueo del día.
            </p>
          </div>

          <div v-else>
            <!-- VISTA MÓVIL HISTORIAL ARQUEO (d-md-none) -->
            <div class="d-md-none d-flex flex-column gap-3 pa-3">
              <template v-if="historyLoading">
                <div v-for="n in 4" :key="'mob-hist-skel-' + n" class="pa-3 rounded-xl border bg-surface">
                  <div class="d-flex align-center justify-space-between pb-2 border-b mb-2">
                    <div class="shimmer-line w-40" />
                    <div class="shimmer-chip w-25" />
                  </div>
                  <div class="shimmer-line w-60 mb-2" />
                  <div class="d-flex align-center justify-space-between pt-2 border-t">
                    <div class="shimmer-line w-30" />
                    <div class="d-flex gap-1">
                      <div class="shimmer-button w-25" />
                    </div>
                  </div>
                </div>
              </template>
              <template v-else>
                <div v-for="item in historyItems" :key="`history-mob-${item.id}`"
                  class="pa-3 rounded-xl border bg-surface"
                  :class="{ 'border-primary': extractYMD(item.count_date) === payload.count_date }">
                  <!-- Top: Fecha y Estado -->
                  <div class="d-flex align-center justify-space-between pb-2 border-b mb-2">
                    <div class="d-flex align-center gap-1.5 font-weight-black text-body-2 font-mono">
                      <VIcon icon="ri-calendar-line" size="16" color="primary" />
                      <span>{{ formatDateDMY(item.count_date) }}</span>
                      <VChip
                        v-if="latestOverallCount && extractYMD(latestOverallCount.count_date) === extractYMD(item.count_date)"
                        size="x-small" color="primary" variant="tonal" class="font-weight-bold ms-1">
                        ★ Último
                      </VChip>
                    </div>
                    <VChip v-if="item.is_sealed" color="error" variant="tonal" size="x-small" class="font-weight-bold">
                      <VIcon start icon="ri-lock-line" size="11" />
                      Sellado
                    </VChip>
                    <VChip v-else color="success" variant="tonal" size="x-small" class="font-weight-bold">
                      <VIcon start icon="ri-check-line" size="11" />
                      Registrado
                    </VChip>
                  </div>

                  <!-- Info: Responsable y Observaciones -->
                  <div class="d-flex align-center justify-space-between text-caption text-medium-emphasis mb-2">
                    <span>Resp: <strong>{{ item.user?.name || 'Sistema' }}</strong></span>
                    <span v-if="item.notes" class="text-truncate" style="max-width: 160px;">{{ item.notes }}</span>
                  </div>

                  <!-- Totales y Acciones -->
                  <div class="d-flex align-center justify-space-between pt-2 border-t flex-wrap gap-2">
                    <div>
                      <span class="text-caption text-medium-emphasis d-block" style="font-size: 0.68rem;">TOTAL
                        GENERAL</span>
                      <span class="text-subtitle-1 font-weight-black text-slate-900 font-mono">
                        {{ formatCurrency(item.grand_total) }}
                      </span>
                    </div>
                    <div class="d-flex align-center gap-1.5 ms-auto">
                      <VBtn variant="tonal" color="primary" size="small" prepend-icon="ri-eye-line"
                        @click="viewHistoryItemDetail(item)">
                        Desglose
                      </VBtn>
                      <VBtn v-if="extractYMD(item.count_date) !== payload.count_date" variant="elevated" color="primary"
                        size="small" prepend-icon="ri-arrow-right-line" @click="selectHistoryDate(item.count_date)">
                        Cargar
                      </VBtn>
                      <VChip v-else color="primary" variant="flat" size="small" class="font-weight-bold">
                        Activo
                      </VChip>
                    </div>
                  </div>
                </div>
              </template>
            </div>

            <!-- VISTA DESKTOP HISTORIAL (d-none d-md-block) -->
            <VTable hover class="d-none d-md-block text-no-wrap">
              <thead>
                <tr class="bg-slate-50 text-caption font-weight-bold text-slate-700">
                  <th class="py-3 px-4 text-left" style="min-width: 170px;">
                    FECHA DE CORTE
                  </th>
                  <th class="py-3 px-4 text-left">
                    RESPONSABLE
                  </th>
                  <th class="py-3 px-4 text-left" style="min-width: 220px;">
                    TOTAL EFECTIVO
                  </th>
                  <th class="py-3 px-right text-right">
                    TOTALES
                  </th>
                  <th class="py-3 px-4 text-left" style="min-width: 220px;">
                    OBSERVACIONES
                  </th>
                  <th class="py-3 px-4 text-center">
                    ESTADO
                  </th>
                  <th class="py-3 px-4 text-center">
                    ACCIÓN
                  </th>
                </tr>
              </thead>
              <tbody>
                <template v-if="historyLoading">
                  <tr v-for="n in 5" :key="'hist-skel-' + n" class="skeleton-row align-middle">
                    <td class="py-3 px-4">
                      <div class="shimmer-line w-60" />
                    </td>
                    <td class="py-3 px-4">
                      <div class="d-flex align-center gap-2">
                        <div class="shimmer-avatar" style="width: 26px; height: 26px;" />
                        <div class="shimmer-line w-40" />
                      </div>
                    </td>
                    <td class="py-3 px-4">
                      <div class="d-flex align-center gap-3">
                        <div class="shimmer-line w-40" />
                        <div class="shimmer-button w-25" />
                      </div>
                    </td>
                    <td class="py-3 px-4 text-right">
                      <div class="shimmer-line w-50 ms-auto mb-1" />
                      <div class="shimmer-line w-40 ms-auto" />
                    </td>
                    <td class="py-3 px-4">
                      <div class="shimmer-line w-75" />
                    </td>
                    <td class="py-3 px-4 text-center">
                      <div class="shimmer-chip w-40 mx-auto" />
                    </td>
                    <td class="py-3 px-4 text-center">
                      <div class="shimmer-button w-40 mx-auto" />
                    </td>
                  </tr>
                </template>
                <template v-else>
                  <tr v-for="item in historyItems" :key="`history-row-${item.id}`"
                    :class="{ 'bg-primary-tonal': extractYMD(item.count_date) === payload.count_date }">
                    <!-- Fecha de corte estrictamente DIA/MES/AÑO -->
                    <td class="py-3 px-4">
                      <div class="d-flex align-center gap-2">
                        <VIcon
                          :icon="extractYMD(item.count_date) === payload.count_date ? 'ri-calendar-check-fill' : 'ri-calendar-line'"
                          :color="extractYMD(item.count_date) === payload.count_date ? 'primary' : 'secondary'"
                          size="20" />
                        <div>
                          <div class="font-weight-black text-slate-900 font-mono text-body-1">
                            {{ formatDateDMY(item.count_date) }}
                          </div>
                          <div
                            v-if="latestOverallCount && extractYMD(latestOverallCount.count_date) === extractYMD(item.count_date)"
                            class="mt-0.5">
                            <VChip size="x-small" color="primary" variant="tonal" class="font-weight-bold">
                              ★ Último cuadre
                            </VChip>
                          </div>
                        </div>
                      </div>
                    </td>

                    <!-- Responsable -->
                    <td class="py-3 px-4">
                      <div class="d-flex align-center gap-2">
                        <VAvatar size="26" color="primary" variant="tonal" class="text-caption font-weight-bold">
                          {{ (item.user?.name || 'U').charAt(0).toUpperCase() }}
                        </VAvatar>
                        <span class="text-body-2 text-slate-800 font-weight-medium">
                          {{ item.user?.name || 'Sistema' }}
                        </span>
                      </div>
                    </td>

                    <!-- Total de Efectivo y Botón Ver Desglose -->
                    <td class="py-3 px-4">
                      <div class="d-flex align-center gap-3">
                        <span class="font-mono font-weight-black text-subtitle-1 text-success">
                          {{ formatCurrency(item.cash_total) }}
                        </span>
                        <VBtn variant="tonal" color="primary" density="compact" size="small"
                          class="text-none font-weight-bold px-3 rounded-lg" prepend-icon="ri-eye-line"
                          @click="viewHistoryItemDetail(item)">
                          Ver desglose
                        </VBtn>
                      </div>
                    </td>

                    <!-- Totales -->
                    <td class="py-3 px-4 text-right">
                      <div class="font-mono font-weight-black text-subtitle-1 text-slate-900">
                        {{ formatCurrency(item.grand_total) }}
                      </div>
                      <div class="text-caption text-slate-500 font-mono">
                        Bancos: {{ formatCurrency((parseFloat(item.pichincha_total) || 0) +
                          (parseFloat(item.guayaquil_total) || 0)) }}
                      </div>
                    </td>

                    <!-- Observaciones -->
                    <td class="py-3 px-4">
                      <div style="max-width: 240px; min-width: 160px;" class="text-wrap">
                        <div v-if="item.observations" class="d-flex align-start gap-1">
                          <VIcon icon="ri-message-3-line" size="14" color="primary" class="mt-0.5 flex-shrink-0" />
                          <span class="text-caption text-slate-800 font-weight-medium">
                            {{ item.observations }}
                          </span>
                        </div>
                        <span v-else class="text-caption text-medium-emphasis italic">
                          Sin observaciones
                        </span>
                      </div>
                    </td>

                    <!-- Estado -->
                    <td class="py-3 px-4 text-center">
                      <VChip v-if="item.is_sealed" color="error" variant="tonal" size="small" class="font-weight-bold">
                        <VIcon start icon="ri-lock-line" size="12" />
                        Sellado
                      </VChip>
                      <VChip v-else color="success" variant="tonal" size="small" class="font-weight-bold">
                        <VIcon start icon="ri-check-line" size="12" />
                        Registrado
                      </VChip>
                    </td>

                    <!-- Acción -->
                    <td class="py-3 px-4 text-center">
                      <VBtn v-if="extractYMD(item.count_date) !== payload.count_date" color="primary" variant="tonal"
                        size="small" class="text-none font-weight-bold" prepend-icon="ri-arrow-right-line"
                        @click="selectHistoryDate(item.count_date)">
                        Cargar
                      </VBtn>
                      <VChip v-else color="primary" variant="flat" size="small" class="font-weight-bold">
                        Activo
                      </VChip>
                    </td>
                  </tr>
                </template>
              </tbody>
            </VTable>
          </div>
        </VCardText>

        <VDivider />

        <!-- Footer con Paginación -->
        <div class="pa-4 bg-white d-flex justify-space-between align-center flex-wrap gap-3 border-t">
          <span class="text-caption text-medium-emphasis">
            Total de registros: <strong class="text-high-emphasis">{{ historyTotal }}</strong>
          </span>
          <VPagination v-if="historyLastPage > 1" v-model="historyPage" :length="historyLastPage"
            :disabled="historyLoading" rounded="circle" :total-visible="$vuetify.display.xs ? 4 : 7"
            density="comfortable" color="primary" class="my-0" @update:model-value="fetchHistory" />
        </div>
      </VCard>
    </VDialog>

    <!-- Modal de Detalle Completo de Billetes y Monedas del Cuadre Seleccionado -->
    <VDialog v-model="historyItemDetailDialog" max-width="650" :fullscreen="$vuetify.display.smAndDown" scrollable>
      <VCard v-if="selectedHistoryItem" class="rounded-xl overflow-hidden">
        <VCardItem class="bg-primary text-white py-4 px-6">
          <template #prepend>
            <VAvatar color="white" variant="tonal" size="40" class="mr-3 text-white">
              <VIcon icon="ri-money-dollar-circle-line" size="22" />
            </VAvatar>
          </template>
          <template #title>
            <span class="text-h6 font-weight-bold text-white">
              Detalle de Efectivo & Observaciones
            </span>
          </template>
          <template #subtitle>
            <span class="text-caption text-white opacity-90 font-mono font-weight-bold">
              Fecha de Corte: {{ formatDateDMY(selectedHistoryItem.count_date) }}
            </span>
          </template>
          <template #append>
            <VBtn icon="ri-close-line" variant="text" color="white" density="comfortable"
              @click="historyItemDetailDialog = false" />
          </template>
        </VCardItem>

        <VDivider />

        <VCardText class="pa-5">
          <!-- Resumen Superior -->
          <div
            class="d-flex justify-space-between align-center flex-wrap gap-2 mb-4 pa-3 bg-slate-50 rounded-lg border">
            <div>
              <span class="text-caption text-slate-500 d-block">Responsable:</span>
              <span class="font-weight-bold text-slate-900 text-body-2">{{ selectedHistoryItem.user?.name || 'Sistema'
              }}</span>
            </div>
            <div>
              <span class="text-caption text-slate-500 d-block">Estado:</span>
              <VChip :color="selectedHistoryItem.is_sealed ? 'error' : 'success'" variant="tonal" size="small"
                class="font-weight-bold">
                {{ selectedHistoryItem.is_sealed ? 'Sellado' : 'Registrado' }}
              </VChip>
            </div>
            <div>
              <span class="text-caption text-slate-500 d-block text-right">Total Efectivo:</span>
              <span class="font-mono font-weight-black text-h6 text-success text-right d-block">
                {{ formatCurrency(selectedHistoryItem.cash_total) }}
              </span>
            </div>
          </div>

          <!-- Tablas de Billetes y Monedas -->
          <VRow class="mb-3">
            <!-- Billetes -->
            <VCol cols="12" sm="6">
              <div class="d-flex align-center gap-2 mb-2 pb-1 border-b">
                <VIcon icon="ri-money-dollar-box-line" color="primary" size="18" />
                <span class="font-weight-bold text-subtitle-2 text-slate-800 text-uppercase">Billetes</span>
              </div>
              <table class="w-100 table-cash text-uppercase">
                <thead>
                  <tr>
                    <th class="text-left py-1 text-slate-500 text-caption font-weight-bold">
                      Denom.
                    </th>
                    <th class="text-center py-1 text-slate-500 text-caption font-weight-bold">
                      Cant.
                    </th>
                    <th class="text-right py-1 text-slate-500 text-caption font-weight-bold">
                      Subtotal
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="denom in billsList" :key="`detail-bill-${denom}`">
                    <td class="py-1.5">
                      <div class="bill-badge">
                        <VIcon icon="ri-bill-line" size="13" class="me-1 opacity-70" />
                        <span>${{ denom }}</span>
                      </div>
                    </td>
                    <td class="py-1.5 text-center font-weight-bold font-mono text-slate-800">
                      {{ selectedHistoryItem.cash_details?.bills?.[denom] || 0 }}
                    </td>
                    <td class="py-1.5 text-right font-weight-bold font-mono text-slate-900">
                      {{ formatCurrency(denom * (selectedHistoryItem.cash_details?.bills?.[denom] || 0)) }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </VCol>

            <!-- Monedas -->
            <VCol cols="12" sm="6">
              <div class="d-flex align-center gap-2 mb-2 pb-1 border-b">
                <VIcon icon="ri-coins-line" color="warning" size="18" />
                <span class="font-weight-bold text-subtitle-2 text-slate-800 text-uppercase">Monedas</span>
              </div>
              <table class="w-100 table-cash text-uppercase">
                <thead>
                  <tr>
                    <th class="text-left py-1 text-slate-500 text-caption font-weight-bold">
                      Denom.
                    </th>
                    <th class="text-center py-1 text-slate-500 text-caption font-weight-bold">
                      Cant.
                    </th>
                    <th class="text-right py-1 text-slate-500 text-caption font-weight-bold">
                      Subtotal
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="denom in coinsList" :key="`detail-coin-${denom}`">
                    <td class="py-1.5">
                      <div class="coin-badge">
                        <VIcon icon="ri-copper-coin-line" size="13" class="me-1 opacity-70" />
                        <span>${{ denom }}</span>
                      </div>
                    </td>
                    <td class="py-1.5 text-center font-weight-bold font-mono text-slate-800">
                      {{ selectedHistoryItem.cash_details?.coins?.[denom] || 0 }}
                    </td>
                    <td class="py-1.5 text-right font-weight-bold font-mono text-slate-900">
                      {{ formatCurrency(parseFloat(denom) * (selectedHistoryItem.cash_details?.coins?.[denom] || 0))
                      }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </VCol>
          </VRow>

          <!-- Observaciones -->
          <div class="pa-3 rounded-lg border observations-box">
            <div class="d-flex align-center gap-2 mb-1">
              <VIcon icon="ri-message-3-line" size="16" color="primary" />
              <span class="text-caption font-weight-bold text-slate-700 text-uppercase">Observaciones del
                Cuadre:</span>
            </div>
            <p class="text-body-2 text-slate-800 mb-0 font-weight-medium">
              {{ selectedHistoryItem.observations || 'Sin observaciones registradas para este día.' }}
            </p>
          </div>
        </VCardText>

        <VDivider />

        <VCardActions class="pa-4 d-flex justify-space-between align-center">
          <VBtn color="primary" variant="flat" class="text-none font-weight-bold px-5"
            prepend-icon="ri-arrow-right-line"
            @click="historyItemDetailDialog = false; selectHistoryDate(selectedHistoryItem.count_date)">
            Cargar este Arqueo en Pantalla
          </VBtn>
          <VBtn variant="outlined" color="secondary" class="rounded-lg px-4" @click="historyItemDetailDialog = false">
            Cerrar
          </VBtn>
        </VCardActions>
      </VCard>
    </VDialog>
  </div>

</template>

<route lang="yaml">
meta:
  navActiveLink: 'finanzas-arqueo'
</route>
