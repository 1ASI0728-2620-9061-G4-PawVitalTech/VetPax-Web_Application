import { SpeciesGroup } from '../shared/species';

/** Límites en la unidad base del indicador. `hard` = imposible fuera de ahí; `usual` = rango habitual (fuera de él solo se avisa). */
interface Limits { hard: [number, number]; usual?: [number, number]; }

export interface IndicatorRange { unit: string; min: number; max: number; usualMin?: number; usualMax?: number; }

export interface IndicatorRule {
  key: string;
  label: string;
  base: string;
  /** Cómo pasar un valor de la unidad base a otra unidad. */
  convert: Record<string, (v: number) => number>;
  limits: Record<SpeciesGroup, Limits>;
  speciesAware?: boolean;
}

export const OTHER_KEY = 'other';

const same = (l: Limits): Record<SpeciesGroup, Limits> => ({ dog: l, cat: l, other: l });

export const INDICATOR_RULES: IndicatorRule[] = [
  {
    key: 'weight', label: 'Peso', base: 'kg', speciesAware: true,
    convert: { kg: (v) => v, g: (v) => v * 1000, lb: (v) => v * 2.2046 },
    limits: {
      // Perro: de un cachorro recién nacido de raza toy a gigantes (mastín/San Bernardo 77–91 kg; récord 144 kg).
      // Gato: rara vez pasa de 10 kg; récords cerca de 20 kg. «Otra» incluye conejos, aves, caballos, vacas, etc.
      dog: { hard: [0.1, 150], usual: [1, 80] },
      cat: { hard: [0.05, 20], usual: [1, 8] },
      other: { hard: [0.005, 1500] },
    },
  },
  {
    key: 'temperature', label: 'Temperatura', base: '°C', speciesAware: true,
    convert: { '°C': (v) => v, '°F': (v) => v * 1.8 + 32 },
    limits: {
      // Rangos normales (Merck Vet Manual): perro 37.5–39.2, gato 38.1–39.2, conejo 38.6–40.1, aves hasta ~43 °C.
      // El límite duro es amplio a propósito: un paciente en shock o anestesia puede estar en hipotermia grave,
      // y un golpe de calor puede superar los 42 °C. Fuera del rango habitual solo se avisa.
      dog: { hard: [20, 45], usual: [37.5, 39.5] },
      cat: { hard: [20, 45], usual: [37.8, 39.5] },
      other: { hard: [20, 46], usual: [36, 43] },
    },
  },
  {
    key: 'heartRate', label: 'Frecuencia cardíaca', base: 'lpm', speciesAware: true,
    convert: { lpm: (v) => v },
    limits: {
      // Reposo (ASPCA): perro pequeño 90–120, mediano 70–110, grande 60–90; gato 150–200. Cachorros y gatitos más altos.
      dog: { hard: [20, 300], usual: [50, 180] },
      cat: { hard: [60, 300], usual: [120, 220] },
      other: { hard: [10, 600] },
    },
  },
  {
    key: 'respRate', label: 'Frecuencia respiratoria', base: 'rpm', speciesAware: true,
    convert: { rpm: (v) => v },
    limits: {
      dog: { hard: [4, 200], usual: [10, 40] },
      cat: { hard: [5, 150], usual: [15, 40] },
      other: { hard: [3, 200] },
    },
  },
  {
    key: 'size', label: 'Talla', base: 'cm', speciesAware: true,
    convert: { cm: (v) => v, m: (v) => v / 100 },
    // Alzada/longitud. Perro: Chihuahua más pequeño ~10 cm; Gran Danés récord 112 cm. Largo nariz-cola hasta ~250 cm en gigantes.
    limits: {
      dog: { hard: [5, 250], usual: [15, 110] },
      cat: { hard: [5, 130], usual: [15, 50] },
      other: { hard: [1, 600] },
    },
  },
  {
    key: 'spo2', label: 'Saturación de oxígeno', base: '%',
    convert: { '%': (v) => v },
    limits: same({ hard: [50, 100], usual: [90, 100] }),
  },
  {
    key: 'glucose', label: 'Glucosa', base: 'mg/dL', speciesAware: true,
    convert: { 'mg/dL': (v) => v, 'mmol/L': (v) => v / 18.016 },
    // Bajo 60 mg/dL ya es hipoglucemia; sobre ~130 mg/dL es alto. Los gatos suben por estrés (hiperglucemia por estrés).
    limits: {
      dog: { hard: [10, 800], usual: [60, 150] },
      cat: { hard: [10, 800], usual: [60, 200] },
      other: { hard: [10, 800], usual: [40, 300] },
    },
  },
  {
    key: 'bcs', label: 'Condición corporal', base: 'puntos',
    convert: { puntos: (v) => v },
    limits: same({ hard: [1, 9] }),
  },
];

export function ruleOf(key: string): IndicatorRule | undefined {
  return INDICATOR_RULES.find((r) => r.key === key);
}

const round = (n: number): number => Math.round(n * 100) / 100;

export function rangesFor(rule: IndicatorRule, group: SpeciesGroup): IndicatorRange[] {
  const { hard, usual } = rule.limits[group];
  return Object.entries(rule.convert).map(([unit, fn]) => ({
    unit,
    min: round(fn(hard[0])),
    max: round(fn(hard[1])),
    usualMin: usual ? round(fn(usual[0])) : undefined,
    usualMax: usual ? round(fn(usual[1])) : undefined,
  }));
}

const SPECIES_TEXT: Record<SpeciesGroup, string> = { dog: ' en un perro', cat: ' en un gato', other: '' };

export interface IndicatorCheck { error: string; warning: string; }

const plain = (s: string): string => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** error = bloquea el guardado; warning = valor posible pero poco habitual (pide confirmar). */
export function checkIndicator(
  kind: string,
  customName: string,
  unit: string,
  value: unknown,
  group: SpeciesGroup,
): IndicatorCheck {
  const fail = (error: string): IndicatorCheck => ({ error, warning: '' });
  const text = String(value ?? '').trim();
  if (text === '') return fail('Ingresa el valor del indicador.');
  const n = Number(text);
  if (!Number.isFinite(n)) return fail('El valor debe ser un número.');

  if (kind === OTHER_KEY) {
    const name = customName.trim();
    if (!name) return fail('Escribe el nombre del indicador.');
    if (!unit.trim()) return fail('Escribe la unidad del indicador.');
    const clash = INDICATOR_RULES.find((r) => plain(name) === plain(r.label));
    if (clash) return fail(`Usa «${clash.label}» de la lista para que se validen sus unidades y valores.`);
    if (n < 0 || n > 100000) return fail('El valor debe estar entre 0 y 100000.');
    return { error: '', warning: '' };
  }

  const rule = ruleOf(kind);
  if (!rule) return fail('Elige un indicador.');
  const range = rangesFor(rule, group).find((r) => r.unit === unit);
  if (!range) return fail(`La unidad «${unit}» no corresponde a ${rule.label.toLowerCase()}. Usa: ${Object.keys(rule.convert).join(', ')}.`);
  const where = rule.speciesAware ? SPECIES_TEXT[group] : '';
  if (n < range.min || n > range.max) {
    return fail(`${rule.label}: debe estar entre ${range.min} y ${range.max} ${range.unit}${where}.`);
  }
  if (range.usualMin !== undefined && range.usualMax !== undefined && (n < range.usualMin || n > range.usualMax)) {
    return {
      error: '',
      warning: `${rule.label}: ${n} ${range.unit} es posible pero poco habitual${where} (lo común es ${range.usualMin}–${range.usualMax} ${range.unit}). Confirma que es correcto.`,
    };
  }
  return { error: '', warning: '' };
}
