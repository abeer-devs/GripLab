export const GRIPS = [
  { id: 'dynamic-tripod', name: 'Dynamic tripod', short: 'Three fingers, thumb opposite',
    thumbAcross: false, fourFingers: false, preview: [223, 645],
    instruction: 'Pinch the pen with your thumb and index finger. Rest the pen on the side of your middle finger. Let your ring and little fingers curl in.', profile: [210, 306, 151, 22] },
  { id: 'lateral-tripod', name: 'Lateral tripod', short: 'Three fingers, thumb across',
    thumbAcross: true, fourFingers: false, preview: [621, 358],
    instruction: 'Hold the pen against the side of your index finger with your thumb resting across it. Support the pen with your middle finger. Keep the other two fingers curled in.', profile: [390, 284, 188, 23] },
  { id: 'dynamic-quadrupod', name: 'Dynamic quadrupod', short: 'Four fingers, thumb opposite',
    thumbAcross: false, fourFingers: true, preview: [426, 647],
    instruction: 'Place your thumb opposite your index and middle fingers on the pen. Rest the pen on the side of your ring finger. Let your little finger curl in.', profile: [173, 195, 163, 111] },
  { id: 'lateral-quadrupod', name: 'Lateral quadrupod', short: 'Four fingers, thumb across',
    thumbAcross: true, fourFingers: true, preview: [630, 647],
    instruction: 'Bring your thumb across the side of your index finger. Keep your index and middle fingers on the pen and let the pen rest against your ring finger.', profile: [311, 227, 205, 159] },
  // Osteoarthritis grips: no photo in the reference image, so each lists cues and its source instead.
  { id: 'built-up-tripod', group: 'oa', name: 'Built-up barrel', short: 'Tripod on a thick pen',
    thumbAcross: false, fourFingers: false, preview: null, contacts: 3, caption: 'Wide, soft barrel',
    cues: ['Use a large-barrel pen or slide a foam or rubber grip over the pen', 'Hold it in a relaxed tripod', 'Grip only as firmly as you need to'],
    source: ['Mayo Clinic', 'https://www.mayoclinic.org/diseases-conditions/arthritis/in-depth/joint-protection/art-20546794'],
    instruction: 'Use a large-barrel pen or slide a foam or rubber grip over the pen. Hold it in a relaxed tripod and keep your grip light.', profile: [150, 190, 140, 30] },
  { id: 'bent-thumb-tripod', group: 'oa', name: 'Bent-thumb tripod', short: 'Thumb tip bent, wrist up',
    thumbAcross: false, fourFingers: false, preview: null, contacts: 3, caption: 'Thumb tip joint stays bent',
    cues: ['Keep the top joint of your thumb bent, not pressed flat or bent backwards', 'Tilt your wrist slightly back', 'Hold the pen further up, not pinched at the fingertips'],
    source: ['South Tees NHS hand therapy', 'https://www.southtees.nhs.uk/?p=21484'],
    instruction: 'Hold a tripod grip with the top joint of your thumb kept bent and your wrist tilted slightly back. Avoid pinching the pen at your fingertips.', profile: [170, 240, 150, 25] },
  { id: 'interdigital', group: 'oa', name: 'Interdigital', short: 'Pen between index and middle',
    thumbAcross: false, fourFingers: false, preview: null, contacts: 3, caption: 'Pen rests between index and middle fingers',
    cues: ['Rest the pen in the gap between your index and middle fingers', 'Let your thumb steady the pen lightly', 'Move the pen with your fingertips'],
    source: ['ASSH hand therapist', 'https://www.assh.org/handcare/blog/advice-from-a-certified-hand-therapist-modifications-to-pencil-grip-for-handwriting'],
    instruction: 'Rest the pen in the gap between your index and middle fingers. Steady it lightly with your thumb and guide it with your fingertips.', profile: [80, 200, 210, 60] },
];

export const LOCATIONS = {
  Thumb: [92, 168], Index: [143, 76], Middle: [193, 45], Ring: [243, 67],
  Little: [282, 113], Palm: [201, 188], 'Heel of hand': [236, 240],
};
export const PINS = ['A1', 'A2', 'A3', 'A4'];
export const ROWS = [5, 10, 15, 20];
export const DEFAULT_MAPPING = ['Thumb', 'Index', 'Middle', 'Ring'];
export const DEMO_ZERO = [16, 22, 17, 13];
export const DURATIONS = [5, 10, 20, 30, 60];
export const SAMPLE_SENTENCE = 'The quick brown fox jumps over the lazy dog.';
export const ADC_MAX = 1023;
export const SAMPLE_MS = 50;
export const MAX_IMPORT_ROWS = 30000;

export function parseFrame(line) {
  const fields = line.trim().split(',').map((field) => field.trim());
  if (fields.length !== 5 || !fields.every((field) => /^\d+$/.test(field))) return null;
  const [t, ...raw] = fields.map(Number);
  if (!Number.isSafeInteger(t) || raw.some((value) => value > ADC_MAX)) return null;
  return { t, raw };
}

export function demoSample(t, profile = GRIPS[0].profile) {
  const s = t / 1000;
  return profile.map((level, index) => {
    const wave = Math.sin(s * (2.2 + index * 0.4) + index * 1.5) * 0.22
      + Math.sin(s * 6.2 + index) * 0.12 + Math.sin(s * 16.9 + index) * 0.045;
    const lift = Math.pow((1 + Math.sin(s * 1.06 + index * 0.07)) / 2, 34);
    return Math.round(DEMO_ZERO[index] + level * (0.98 + wave - 0.62 * lift));
  });
}

export function adjusted(raw, zero) {
  return raw.map((value, index) => Math.max(0, value - (zero?.[index] ?? 0)));
}

export function summarize(samples, zero) {
  const sum = [0, 0, 0, 0];
  const peak = [0, 0, 0, 0];
  const clipped = [false, false, false, false];
  for (const { raw } of samples) {
    adjusted(raw, zero).forEach((value, index) => {
      sum[index] += value;
      peak[index] = Math.max(peak[index], value);
      clipped[index] ||= raw[index] >= ADC_MAX;
    });
  }
  const mean = sum.map((value) => value / Math.max(1, samples.length));
  return { mean, peak, clipped, load: mean.reduce((total, value) => total + value, 0) };
}

export function mappingValid(mapping) {
  return Array.isArray(mapping) && mapping.length === 4 && new Set(mapping).size === 4
    && mapping.every((location) => Object.hasOwn(LOCATIONS, location));
}

function exportRow(values) {
  return values.map((value) => `"${String(value ?? '').replaceAll('"', '""')}"`).join(',');
}

export function exportCsv(records) {
  const columns = ['trial_id', 'grip', 'source', 'elapsed_ms', 'a1', 'a2', 'a3', 'a4', 'comfort',
    'duration_s', 'a1_location', 'a2_location', 'a3_location', 'a4_location', 'a1_zero', 'a2_zero', 'a3_zero', 'a4_zero'];
  const lines = [columns.join(',')];
  for (const record of records) {
    for (const sample of record.samples) {
      lines.push(exportRow([record.id, record.grip, record.source, sample.t, ...sample.raw, record.rating,
        record.duration, ...record.mapping, ...(record.zero ?? ['', '', '', ''])]));
    }
  }
  return lines.join('\r\n');
}

function csvFields(line) {
  const fields = line.match(/(?:^|,)(?:"(?:[^"]|"")*"|[^",]*)/g) ?? [];
  if (fields.join('') !== line) throw new Error('A CSV row has invalid quotes.');
  return fields.map((field, index) => {
    const value = index === 0 ? field : field.slice(1);
    return value.startsWith('"') ? value.slice(1, -1).replaceAll('""', '"') : value.trim();
  });
}

export function importCsv(input, defaultMapping) {
  const lines = input.replace(/^\uFEFF/, '').trim().split(/\r?\n/).filter((line) => line.trim());
  if (lines.length < 2 || lines.length - 1 > MAX_IMPORT_ROWS) {
    throw new Error(`Use a CSV with a header and 1–${MAX_IMPORT_ROWS.toLocaleString()} samples.`);
  }
  const columns = csvFields(lines[0]).map((name) => name.toLowerCase());
  const timeColumn = columns.includes('elapsed_ms') ? 'elapsed_ms' : 'time_ms';
  if (![timeColumn, 'a1', 'a2', 'a3', 'a4'].every((name) => columns.includes(name))) {
    throw new Error('Expected elapsed_ms or time_ms, followed by columns named a1, a2, a3 and a4.');
  }
  const groups = new Map();
  for (let index = 1; index < lines.length; index++) {
    const fields = csvFields(lines[index]);
    if (fields.length !== columns.length) throw new Error(`Row ${index + 1} has the wrong number of columns.`);
    const get = (name) => fields[columns.indexOf(name)];
    const sample = parseFrame([get(timeColumn), ...PINS.map((pin) => get(pin.toLowerCase()))].join(','));
    if (!sample) throw new Error(`Row ${index + 1} needs an integer time and four integer readings from 0 to 1023.`);
    const groupId = get('trial_id') || get('grip') || 'single';
    if (!groups.has(groupId)) {
      if (groups.size >= 20) throw new Error('Import up to 20 recordings in one file.');
      const mapping = PINS.map((pin) => get(`${pin.toLowerCase()}_location`));
      const rawZero = PINS.map((pin) => get(`${pin.toLowerCase()}_zero`));
      const zero = rawZero.every((value) => /^\d+$/.test(value) && Number(value) <= ADC_MAX) ? rawZero.map(Number) : null;
      const rating = Number(get('comfort'));
      const duration = Number(get('duration_s'));
      groups.set(groupId, {
        id: crypto.randomUUID(), grip: GRIPS.find((grip) => grip.id === get('grip'))?.id ?? 'imported',
        source: ['demo', 'arduino'].includes(get('source')) ? get('source') : 'import',
        mapping: mappingValid(mapping) ? mapping : [...defaultMapping], zero,
        rating: Number.isInteger(rating) && rating >= 1 && rating <= 5 ? rating : null,
        duration: Number.isFinite(duration) && duration > 0 ? duration : null,
        origin: sample.t, samples: [],
      });
    }
    const group = groups.get(groupId);
    const t = sample.t - group.origin;
    if (t < 0 || t < (group.samples.at(-1)?.t ?? 0)) {
      throw new Error(`Time goes backwards within a recording on row ${index + 1}.`);
    }
    group.samples.push({ t, raw: sample.raw });
  }
  return [...groups.values()].map(({ origin, ...record }) => ({
    ...record, duration: record.duration ?? record.samples.at(-1).t / 1000,
  }));
}
