/** Reglas para que una prescripción tenga datos reales: vías, unidades y dosis posibles por toma. */

export interface DoseLimit { min: number; max: number; step?: number; }

/** Rango de dosis por toma, según la unidad. Valores fuera de él no son plausibles para una mascota. */
export const DOSE_LIMITS: Record<string, DoseLimit> = {
  mg: { min: 0.1, max: 2000 },
  mcg: { min: 1, max: 5000 },
  g: { min: 0.01, max: 10 },
  ml: { min: 0.01, max: 100 },
  gotas: { min: 1, max: 30 },
  tableta: { min: 0.25, max: 10, step: 0.25 },
  cápsula: { min: 1, max: 10, step: 1 },
  UI: { min: 1, max: 100000 },
  aplicación: { min: 1, max: 6, step: 1 },
  inhalación: { min: 1, max: 10, step: 1 },
  supositorio: { min: 1, max: 2, step: 1 },
};

export interface MedRoute { value: string; units: string[]; }

export const MED_ROUTES: MedRoute[] = [
  { value: 'Oral', units: ['mg', 'mcg', 'g', 'ml', 'tableta', 'cápsula', 'gotas', 'UI'] },
  { value: 'Inyectable subcutánea', units: ['mg', 'mcg', 'ml', 'UI'] },
  { value: 'Inyectable intramuscular', units: ['mg', 'mcg', 'ml', 'UI'] },
  { value: 'Inyectable intravenosa', units: ['mg', 'mcg', 'ml', 'UI'] },
  { value: 'Tópica', units: ['g', 'ml', 'gotas', 'aplicación'] },
  { value: 'Oftálmica', units: ['gotas', 'aplicación'] },
  { value: 'Ótica', units: ['gotas', 'ml'] },
  { value: 'Inhalatoria', units: ['inhalación', 'ml'] },
  { value: 'Rectal', units: ['supositorio', 'ml', 'g', 'mg'] },
];

export const ALL_UNITS = Object.keys(DOSE_LIMITS);

export function unitsForRoute(route: string): string[] {
  return MED_ROUTES.find((r) => r.value === route)?.units ?? ALL_UNITS;
}

/** Mensaje de error si la dosis no es posible; '' si es válida. */
export function doseMessage(unit: string, amount: number | null | undefined): string {
  const limit = DOSE_LIMITS[unit];
  if (!unit) return 'Elige la unidad de la dosis.';
  if (amount === null || amount === undefined || Number.isNaN(Number(amount))) return 'Ingresa la dosis.';
  if (!limit) return `La unidad «${unit}» no es válida para una dosis.`;
  const n = Number(amount);
  if (n < limit.min || n > limit.max) return `La dosis debe estar entre ${limit.min} y ${limit.max} ${unit} por toma.`;
  if (limit.step && Math.abs(n / limit.step - Math.round(n / limit.step)) > 1e-6) {
    return limit.step === 1 ? `La dosis en ${unit} debe ser un número entero.` : `La dosis en ${unit} va de a ${limit.step} (ej. 0.25, 0.5, 1).`;
  }
  return '';
}

export const MAX_DAILY_SCHEDULES = 6;
export const MAX_TREATMENT_DAYS = 365;

const NAME_PATTERN = /^\p{L}[\p{L}\p{N} .,'()/+-]{1,199}$/u;

/** Nombre de medicamento creíble: empieza con letra, sin símbolos raros, no solo números. */
export function drugNameMessage(name: string): string {
  const value = name.trim();
  if (value.length < 3) return 'Escribe el nombre del medicamento (mínimo 3 letras).';
  if (!NAME_PATTERN.test(value)) return 'El nombre debe empezar con una letra y solo usar letras, números y . , ( ) / + -';
  if (!/\p{L}{3}/u.test(value)) return 'El nombre del medicamento no parece válido.';
  return '';
}

/** Sugerencias frecuentes en clínica veterinaria (solo ayuda al escribir; se puede ingresar otro). */
export const COMMON_DRUGS = [
  'Amoxicilina', 'Amoxicilina + ácido clavulánico', 'Cefalexina', 'Enrofloxacino', 'Doxiciclina', 'Metronidazol',
  'Meloxicam', 'Carprofeno', 'Tramadol', 'Gabapentina', 'Prednisolona', 'Dexametasona', 'Furosemida', 'Enalapril',
  'Pimobendan', 'Omeprazol', 'Ondansetrón', 'Maropitant', 'Ivermectina', 'Praziquantel', 'Fenbendazol',
  'Levotiroxina', 'Insulina', 'Atropina', 'Ciclosporina', 'Cetirizina', 'Tobramicina', 'Ketoprofeno',
];
