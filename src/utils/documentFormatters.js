/**
 * Formateador estandarizado de códigos secuenciales para los listados de Servicios
 * (Órdenes de trabajo, Ventas, Cotizaciones, Pedidos y Devoluciones).
 *
 * Muestra siempre el prefijo compacto "00" seguido del número secuencial real
 * sin ceros excesivos al inicio (ej: 1 -> "001", 15 -> "0015", 1856 -> "001856",
 * 001-001-000002179 -> "002179", DEV-0003 -> "003").
 * Solo es visual en el frontend; no altera las secuencias legales almacenadas en BD/SRI.
 */
export function formatShortSequenceNumber(raw, fallbackId = null, emptyFallback = 'S/N') {
  const source = raw !== null && raw !== undefined && String(raw).trim() !== ''
    ? String(raw).trim()
    : (fallbackId !== null && fallbackId !== undefined && String(fallbackId).trim() !== ''
      ? String(fallbackId).trim()
      : '')

  if (!source) {
    return emptyFallback
  }

  // Preservar etiquetas de borrador sin convertir hashes/timestamps a números
  if (/^(borrador|draft)\b/i.test(source)) {
    return 'BORRADOR'
  }

  // Si viene con guiones (ej. 001-001-000002179, OT-0000015, COT-0000042, DEV-0001),
  // tomar el último segmento secuencial.
  const segment = source.includes('-') ? source.split('-').pop() : source
  const digits = String(segment || '').replace(/[^0-9]/g, '')

  if (!digits) {
    const allDigits = source.replace(/[^0-9]/g, '')
    if (!allDigits) return source
    const fallbackVal = parseInt(allDigits, 10)

    return Number.isNaN(fallbackVal) ? source : `00${fallbackVal}`
  }

  const numericValue = parseInt(digits, 10)
  if (Number.isNaN(numericValue)) {
    return source
  }

  return `00${numericValue}`
}
