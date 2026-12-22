# Fórmulas, referencias e incertidumbres

Estado de cada valor: **[exacto]** definición matemática; **[estimación]** valor orientativo editable o que debe contrastarse.
Ninguna estimación debe presentarse como medición. Las curvas y rangos de abajo son **aproximaciones de orden de magnitud**,
no transcripciones de una tabla concreta: antes de tomar decisiones de manejo, contrástalos con la guía de tu estirpe.

Referencias generales a consultar:
- Guías de manejo de las estirpes comerciales de ponedoras (Lohmann LSL-Lite / Brown-Lite, Hy-Line W-36 / Brown, ISA): curvas de puesta, consumo y especificaciones nutricionales.
- NRC (1994). *Nutrient Requirements of Poultry*, 9.ª ed. National Academies Press.
- Para compostaje (Fase 5): literatura de compostaje (p. ej. Rynk et al., *On-Farm Composting Handbook*, NRAES-54) y análisis propios de los materiales.

## 1. Producción de huevos (`src/domain/eggs`)
- **[exacto]** Huevos diarios = gallinas ponedoras × tasa de puesta. Semanal ×7, mensual ×365/12, anual ×365.
- **[exacto]** Gallinas ponedoras = total − temporalmente improductivas.
- **[exacto]** Tasa real = huevos recogidos / (gallinas × días **con registro**). Los días sin registro no cuentan como cero.
- **[exacto]** Aprovechables = recogidos − rotos − defectuosos.
- **[estimación]** Curva por edad: arranque en `startWeek` con 5 %, rampa lineal hasta `peakRate` en `peakWeek`, descenso lineal `declinePerWeek` hasta un suelo. Perfiles genéricos (híbrida comercial, ligera, rústica, pesada) en `breeds.ts`.
- **[estimación]** Factor de luz: ≥ 14 h → 1; ≤ 10 h → 0,70; lineal entre ambas. Horas de luz por modelo astronómico simple (declinación solar) según latitud.
- **[estimación]** Factor de temperatura: óptimo 10-27 °C; −1 %/°C por debajo (mín. 0,8); −2 %/°C por encima (mín. 0,7). Hoy no se registra temperatura, así que vale 1.
- **[estimación]** Factor de estado nutricional/sanitario elegido por el usuario (1 / 0,9 / 0,75).
- **[estimación]** Escenarios: conservador ×0,9, esperado ×1, optimista ×1,05 (tasa limitada a 1).
- La tasa manual del usuario sustituye siempre al modelo.

## 2. Alimentación (`src/domain/feed`)
- **[exacto]** Consumo diario (kg) = gallinas × g/gallina / 1000. Mensual ×365/12, anual ×365.
- **[exacto]** Existencias = suma de movimientos (compra +, consumo −, pérdida −, ajuste ±).
- **[exacto]** Días restantes = existencias / consumo diario. Agotamiento = hoy + ⌊días⌋.
- **[exacto]** Fecha de compra = agotamiento − margen − plazo de entrega (nunca anterior a hoy). Cantidad recomendada = consumo × días de cobertura − existencias (≥ 0).
- **[exacto]** Precio medio = Σ precio total / Σ kg (ponderado). Coste por huevo = kg consumidos × precio / huevos aprovechables, solo en días con ambos registros.
- **[estimación]** Ingesta orientativa: ponedoras ≈ 115 g (100-130); pollitas 10→50 g (0-8 sem.); recría 50→100 g (8-18 sem.), ±15 %. Depende de estirpe, temperatura y energía del pienso; siempre editable.
- **[aproximación]** Caducidad: el consumo se reparte entre lotes por antigüedad (FIFO) para saber qué queda en almacén.

## 3. Evaluación nutricional (`src/domain/nutrition`)
- **[estimación]** Rangos por etapa (puesta, prepuesta, recría, pollitas) con zona óptima y límites absolutos en `references.ts`.
- **[exacto, sobre esos rangos]** Adecuación = 100 en la zona óptima; decae linealmente a 0 en el límite absoluto.
- **[estimación]** Puntuación = media ponderada de adecuaciones **solo de los nutrientes con dato** (pesos: proteína 20, calcio 20, energía 10, fósforo 10, lisina 8, metionina 8, fibra 8, sodio 6, grasa 5), menos hasta 15 puntos por ingredientes/aditivos a vigilar (−3 atención, −8 crítico).
- **Categorías:** *No recomendado* si algún nutriente conocido cae fuera del límite absoluto, hay un ingrediente/aditivo crítico o la puntuación es < 65; *Incompleto* si faltan proteína, calcio o fósforo, o el peso evaluado es < 60 %; *Óptimo* ≥ 85; *Aceptable* ≥ 65.
- Sin datos esenciales **no se calcula puntuación**. Los campos vacíos son «desconocido»: nunca se rellenan.
- El fósforo de etiqueta es **total**; el disponible no puede derivarse sin datos de fitato/fitasa. Se indica en el resultado.
- Los ingredientes se evalúan por su naturaleza, no por su posición en la lista.
- Los aditivos críticos (coccidiostatos en puesta, antibióticos promotores) se basan en la normativa de la UE; verifica la vigente.
- Los requisitos reales dependen de consumo, temperatura y estirpe; la puntuación **no** refleja digestibilidad ni calidad real de las materias primas.

## 4. Cama y compostaje (`src/domain/compost`)
- **[exacto]** Para cada material: MS = kg húmedos × %MS; C = MS × %C; N = MS × %N (porcentajes sobre materia seca). Humedad = 1 − %MS.
- **[exacto]** C/N de la mezcla = ΣC / ΣN (balance de masas). Nunca se promedian relaciones C/N ni se mezclan kg húmedos con secos.
- **[exacto]** Material carbonoso a añadir para llegar a T: `x = (T·N − C) / (c_s − T·n_s)` kg de MS (÷ %MS = kg húmedos). Solo es posible si el C/N del material supera T.
  Material rico en nitrógeno (exceso de carbono): `x = (C − T·N) / (T·n_m − c_m)`. Solo si su C/N es menor que T.
- Ejemplo verificado a mano: 10 kg de paja (MS 88 %, C 45 %, N 0,6 %) + 5 kg MS de deyecciones (C 38 %, N 5 %) → C = 5,86 kg, N = 0,3028 kg, C/N = 19,35; para llegar a 28 hacen falta 9,285 kg MS = 10,55 kg húmedos de paja (comprobado: C/N resultante 28,0).
- **Estados:** C/N < mínimo → exceso de nitrógeno; entre mínimo y máximo → equilibrado; > máximo → exceso de carbono; sin datos → datos insuficientes. Rango por defecto 25-30 **[estimación, configurable]**.
- **[estimación]** Deyecciones (por gallina y día, ponedoras, valores centrales; siempre se devuelve intervalo mín-máx):
  - MS excretada = pienso ingerido × 0,88 (MS del pienso) × 0,32 (rango 0,27-0,38).
  - C = 33 % de la MS (30-38 %).
  - N excretado = proteína ingerida / 6,25 − 1,2 g por huevo − N retenido (0 en adultas; 0,2-0,3 g/día en recría y pollitas). De él se pierde por volatilización un 30 % (15-50 %) en la cama.
  - Humedad: deyecciones frescas con 25 % de MS (20-30 %).
  - Ejemplo (10 gallinas, 30 días, 115 g, 17 % PB, 0,8 huevos/día): MS 9,72 kg, C 3,21 kg, N 0,455 kg, C/N de las deyecciones ≈ 7 (intervalo ≈ 4,4-13,5).
  - Las deyecciones no son nitrógeno puro: su N es ~5 % de su MS. Si se desconoce la proteína del pienso se supone un rango y se avisa.
  - El intervalo de C/N total combina los extremos (C mínimo / N máximo y C máximo / N mínimo): es prudente, y cuando cruza el objetivo se dice que no se puede asegurar el estado.
- **[exacto, sobre el modelo]** Predicción de la próxima paja: con aporte diario de deyecciones (Δc, Δn), se resuelve `(C + Δc·t)/(N + Δn·t) = C/N mínimo` → `t = (C − Tmin·N) / (Tmin·Δn − Δc)`; en ese momento se calcula la paja necesaria para llegar al objetivo. Si el flujo nunca baja del mínimo, no hace falta paja.
- **Preparación para compostar:** valora a la vez tiempo (mínimo orientativo 60 días **[estimación]**), C/N, humedad (óptima 40-65 %, mala > 70 %), olor (amoniaco fuerte o pútrido = mal), estructura, zonas húmedas, descomposición e higiene. Una medición con más de 14 días se considera desfasada. Con ≥ 4 criterios sin dato → datos insuficientes. El C/N adecuado **nunca** basta por sí solo.
- No se modelan las pérdidas de carbono por descomposición ni la evaporación; la cama real se desviará de la estimación y conviene contrastarla con mediciones y análisis de laboratorio.
- Los materiales por defecto (paja, viruta, serrín, hojas, gallinaza) son **orientativos**, están marcados como estimados y deben sustituirse por valores propios.

## 6. Calendario inteligente (Fase 6)

Los eventos «Calculado» no se inventan: salen de las funciones de las secciones 2–5 (`src/domain/calendar/generate.ts`). Los intervalos son **[estimación]** y están en `INTERVALS`:

| Evento | Fecha | Alerta |
|---|---|---|
| Se agota el pienso | hoy + días restantes (existencias / consumo diario) | si quedan ≤ margen de seguridad |
| Comprar pienso | agotamiento − margen − plazo de entrega (nunca antes de hoy) | si ya está vencida |
| Caduca un lote | fecha de caducidad (lotes con kg restantes por FIFO) | si caduca en ≤ 30 días |
| Añadir paja / comprarla | predicción de C/N alcanzando el mínimo del rango; compra 3 días antes | si es «ahora» |
| Revisar/renovar cama | última aportación + frecuencia de renovación del lote | no |
| Medir humedad/temperatura | última medición + 14 días | no |
| Valorar retirar cama | inicio + días mínimos configurados | si la valoración es «lista» |
| Voltear compost | última vuelta/medición + 7 días (activo) o 14 (maduración) | si T > 65 °C |
| Registrar huevos de hoy | hoy, si algún lote en puesta no tiene registro | no |
| Producción baja | puesta real < 85 % de la prevista en 14 días (≥ 5 días con registro) | sí |

Sincronización (`planSync`): cada evento calculado tiene una clave única con su «ciclo» (p. ej. fecha de la última compra). Se inserta si no existe; si el pendiente cambia de fecha/texto se actualiza; si deja de proceder se elimina. **Nunca** se tocan los completados, los pospuestos ni los manuales: la decisión del usuario manda hasta que empieza un ciclo nuevo. Con datos sin cargar o con error no se sincroniza.

Avisos: se muestran las tareas abiertas vencidas y las alertas que caen en los próximos `alert_days_before` días (por defecto 5).
Recurrencia (tareas manuales): al completar, la siguiente es max(fecha prevista, hoy) + N días, para no acumular atrasos.

## 7. Costes (Fase 7)

- **Precio medio del pienso** [exacto] = Σ importe de compras no anuladas / Σ kg comprados.
- **Gasto mensual** [exacto]: suma de importes por mes natural de la fecha de compra (meses sin compras = 0).
- **Existencias diarias** [exacto]: saldo inicial (movimientos anteriores a la ventana) + movimientos acumulados día a día; todos los tipos juntos.
- **Coste por huevo** [estimación]: (kg consumidos × precio medio) / huevos aprovechables, solo en los días con consumo registrado **y** recogida registrada. Solo incluye pienso: no incluye cama, agua, mano de obra ni amortización. Usa el precio medio global, no el de cada lote FIFO.
