/**
 * El análisis de etiquetas por foto necesita un servidor con un proveedor de IA (y una clave que nunca debe estar en el dispositivo).
 * Esta versión funciona solo en local, sin servidor: la lectura por foto no está disponible y la entrada manual es completa.
 */
export const PHOTO_ANALYSIS = {
  available: false as boolean,
  reason: 'Esta versión guarda todo en tu dispositivo y no tiene servidor de IA.',
}
