// Casos de ejemplo (inventados) que usan el demo y la prueba del PDF.
export const CASO = {
  18: [{ tipo: 'onlay', estado: 'problema' }], 17: ['seno', 'puente'], 16: ['ausente', 'seno', 'puente'], 15: ['puente'],
  14: ['onlay'], 13: ['oscurecido', 'necrosis', { tipo: 'lesion', grado: 2 }], 12: ['sonrisa_gingival', 'carilla'],
  11: ['sonrisa_gingival', { tipo: 'carilla', estado: 'problema' }], 21: ['sonrisa_gingival', 'conductos', 'poste', 'corona'],
  22: ['sonrisa_gingival', 'conductos', { tipo: 'poste', estado: 'problema' }, { tipo: 'lesion', grado: 1 }],
  23: [{ tipo: 'recesion', grado: 3 }], 24: [{ tipo: 'restauracion', caras: ['oclusal', 'mesial'], estado: 'problema' }],
  25: ['ausente', 'protesis'], 26: ['ausente', 'protesis'], 27: ['implante', 'corona'], 28: [{ tipo: 'implante', estado: 'problema' }],
  48: ['impactado'], 47: [{ tipo: 'caries', caras: ['oclusal'] }, { tipo: 'restauracion', caras: ['mesial'] }],
  46: [{ tipo: 'hueso', grado: 3 }, 'conductos', 'instrumento', { tipo: 'lesion', grado: 3 }],
  45: [{ tipo: 'hueso', grado: 2 }, 'fractura_corona'], 44: [{ tipo: 'hueso', grado: 1 }, { tipo: 'recesion', grado: 1 }],
  43: [{ tipo: 'recesion', grado: 2 }, { tipo: 'desgaste', grado: 2 }, { tipo: 'caries_general' }, { tipo: 'restauracion_general', estado: 'problema' }], 42: ['ferulizacion', 'hiperplasia'],
  41: ['ferulizacion', 'hiperplasia', 'reabsorcion'], 31: ['ferulizacion', 'hiperplasia', 'fractura_raiz'], 32: ['ferulizacion'],
  33: [{ tipo: 'corona', estado: 'problema' }], 34: [{ tipo: 'puente', estado: 'problema' }],
  35: ['ausente', { tipo: 'puente', estado: 'problema' }], 36: [{ tipo: 'puente', estado: 'problema' }],
  37: ['ausente', { tipo: 'protesis', estado: 'problema' }], 38: ['ausente', { tipo: 'protesis', estado: 'problema' }],
};
export const PLAN = {
  47: [{ tipo: 'restauracion', caras: ['oclusal'] }], 13: ['conductos', 'blanqueamiento'], 22: ['apicectomia', 'poste'],
  11: ['carilla'], 18: ['onlay'], 33: ['corona'], 45: ['corona'], 28: ['extraccion'], 48: ['extraccion'], 46: ['regeneracion'],
  44: [{ tipo: 'restauracion_general', opcional: true }], 34: ['puente'], 35: ['puente'], 36: ['puente'], 37: ['protesis'], 38: ['protesis'], 26: ['implante'],
};
export const LECHE_DX = { 54: [{ tipo: 'caries', caras: ['oclusal', 'distal'] }], 61: ['fractura_corona'], 75: ['conductos', { tipo: 'lesion', grado: 1 }], 84: ['ausente'], 52: ['oscurecido'] };
export const LECHE_PLAN = { 54: [{ tipo: 'restauracion', caras: ['oclusal', 'distal'] }], 75: ['corona'], 61: [{ tipo: 'restauracion', caras: ['vestibular'] }] };
