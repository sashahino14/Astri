// backend/services/calculator.js
export function evalSimpleExpression(expr) {
  if (typeof expr !== 'string' || !/^[0-9+\-*/().%\s]+$/.test(expr)) {
    throw new Error('Expression non autorisée');
  }
  const result = Function(`"use strict"; return (${expr});`)();
  if (typeof result !== 'number' || !Number.isFinite(result)) {
    throw new Error('Résultat invalide');
  }
  return result;
}
