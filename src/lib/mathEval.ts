/**
 * Safe recursive-descent scientific math expression parser & evaluator.
 * Supports:
 *  - +, -, *, /, ^ (right-associative), % (percent), ! (factorial)
 *  - Implicit multiplication: 2pi, 3(x+1), 2sin(x), (x+1)(x-1)
 *  - Constants: pi, π, e, ans
 *  - Variable: x (for function graphing)
 *  - Functions: sin, cos, tan, asin, acos, atan, sinh, cosh, tanh,
 *               log (base 10), ln (natural), exp, sqrt, cbrt, abs, floor, ceil, round
 *  - Angle modes: 'deg' | 'rad'
 */

export type AngleMode = 'deg' | 'rad';

type Token =
  | { type: 'number'; value: number }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: string }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'comma' };

const FUNCTIONS = new Set([
  'sin',
  'cos',
  'tan',
  'asin',
  'acos',
  'atan',
  'sinh',
  'cosh',
  'tanh',
  'log',
  'ln',
  'exp',
  'sqrt',
  'cbrt',
  'abs',
  'floor',
  'ceil',
  'round',
]);

function tokenize(raw: string): Token[] {
  const input = raw
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/√/g, 'sqrt')
    .replace(/π/g, 'pi');

  const tokens: Token[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // Number (including scientific notation like 1.5e-3)
    if (/[0-9.]/.test(ch)) {
      let start = i;
      let hasDot = ch === '.';
      i++;
      while (i < input.length && (/[0-9]/.test(input[i]) || (!hasDot && input[i] === '.'))) {
        if (input[i] === '.') hasDot = true;
        i++;
      }
      if (i < input.length && (input[i] === 'e' || input[i] === 'E')) {
        const next = input[i + 1];
        const next2 = input[i + 2];
        if (
          (next && /[0-9]/.test(next)) ||
          ((next === '+' || next === '-') && next2 && /[0-9]/.test(next2))
        ) {
          i++;
          if (input[i] === '+' || input[i] === '-') i++;
          while (i < input.length && /[0-9]/.test(input[i])) i++;
        }
      }
      const num = Number(input.slice(start, i));
      if (Number.isNaN(num)) throw new Error('Invalid number');
      tokens.push({ type: 'number', value: num });
      continue;
    }

    // Identifier (function name, constant, or variable)
    if (/[a-zA-Z_]/.test(ch)) {
      let start = i;
      i++;
      while (i < input.length && /[a-zA-Z0-9_]/.test(input[i])) i++;
      tokens.push({ type: 'ident', value: input.slice(start, i).toLowerCase() });
      continue;
    }

    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i++;
      continue;
    }
    if ('+-*/^%!'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }

    throw new Error(`Unexpected character "${ch}"`);
  }

  // Insert implicit multiplication tokens where natural:
  // number/rparen/!/(non-function ident) followed by number/lparen/ident
  const out: Token[] = [];
  for (let idx = 0; idx < tokens.length; idx++) {
    const curr = tokens[idx];
    const prev = out[out.length - 1];
    if (prev) {
      const prevEndsValue =
        prev.type === 'number' ||
        prev.type === 'rparen' ||
        (prev.type === 'op' && (prev.value === '!' || prev.value === '%')) ||
        (prev.type === 'ident' && !FUNCTIONS.has(prev.value));

      const currStartsValue =
        curr.type === 'number' || curr.type === 'lparen' || curr.type === 'ident';

      if (prevEndsValue && currStartsValue) {
        out.push({ type: 'op', value: '*' });
      }
    }
    out.push(curr);
  }

  return out;
}

function factorial(n: number): number {
  if (!Number.isFinite(n) || n < 0 || Math.floor(n) !== n) {
    throw new Error('Factorial requires a non-negative integer');
  }
  if (n > 170) return Infinity;
  let res = 1;
  for (let i = 2; i <= n; i++) res *= i;
  return res;
}

export interface EvalOptions {
  angleMode?: AngleMode;
  ans?: number;
  x?: number;
}

export function evaluateExpression(expr: string, options: EvalOptions = {}): number {
  const trimmed = expr.trim();
  if (!trimmed) throw new Error('Empty expression');

  const tokens = tokenize(trimmed);
  const angleMode = options.angleMode ?? 'deg';
  const ans = options.ans ?? 0;
  const xVal = options.x;
  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const toRad = (v: number) => (angleMode === 'deg' ? (v * Math.PI) / 180 : v);
  const fromRad = (v: number) => (angleMode === 'deg' ? (v * 180) / Math.PI : v);

  function parseAddSub(): number {
    let left = parseMulDiv();
    while (peek()?.type === 'op' && (peek() as any).value.match(/^[+-]$/)) {
      const op = (consume() as { type: 'op'; value: string }).value;
      const right = parseMulDiv();
      left = op === '+' ? left + right : left - right;
    }
    return left;
  }

  function parseMulDiv(): number {
    let left = parseUnary();
    while (peek()?.type === 'op' && ((peek() as any).value === '*' || (peek() as any).value === '/')) {
      const op = (consume() as { type: 'op'; value: string }).value;
      const right = parseUnary();
      left = op === '*' ? left * right : left / right;
    }
    return left;
  }

  function parseUnary(): number {
    if (peek()?.type === 'op' && ((peek() as any).value === '+' || (peek() as any).value === '-')) {
      const op = (consume() as { type: 'op'; value: string }).value;
      const val = parseUnary();
      return op === '-' ? -val : val;
    }
    return parsePower();
  }

  function parsePower(): number {
    const base = parsePostfix();
    if (peek()?.type === 'op' && (peek() as any).value === '^') {
      consume();
      const exp = parseUnary(); // Right-associative & allows 2^-3
      return Math.pow(base, exp);
    }
    return base;
  }

  function parsePostfix(): number {
    let val = parsePrimary();
    while (peek()?.type === 'op' && ((peek() as any).value === '!' || (peek() as any).value === '%')) {
      const op = (consume() as { type: 'op'; value: string }).value;
      if (op === '!') {
        val = factorial(val);
      } else {
        val = val / 100;
      }
    }
    return val;
  }

  function parsePrimary(): number {
    const tok = peek();
    if (!tok) throw new Error('Unexpected end of expression');

    if (tok.type === 'number') {
      consume();
      return tok.value;
    }

    if (tok.type === 'lparen') {
      consume();
      const val = parseAddSub();
      if (peek()?.type !== 'rparen') throw new Error('Missing closing parenthesis');
      consume();
      return val;
    }

    if (tok.type === 'ident') {
      consume();
      const name = tok.value;
      if (name === 'pi') return Math.PI;
      if (name === 'e') return Math.E;
      if (name === 'ans') return ans;
      if (name === 'x') {
        if (typeof xVal === 'number') return xVal;
        throw new Error('Variable "x" is only available in Graph mode');
      }

      if (FUNCTIONS.has(name)) {
        // Allow both fn(arg) and fn arg (e.g. sin 30 or sqrt 9)
        let arg: number;
        if (peek()?.type === 'lparen') {
          consume();
          arg = parseAddSub();
          if (peek()?.type !== 'rparen') throw new Error(`Missing ")" after ${name}(`);
          consume();
        } else {
          arg = parseUnary();
        }

        switch (name) {
          case 'sin':
            return Math.sin(toRad(arg));
          case 'cos':
            return Math.cos(toRad(arg));
          case 'tan':
            return Math.tan(toRad(arg));
          case 'asin':
            return fromRad(Math.asin(arg));
          case 'acos':
            return fromRad(Math.acos(arg));
          case 'atan':
            return fromRad(Math.atan(arg));
          case 'sinh':
            return Math.sinh(arg);
          case 'cosh':
            return Math.cosh(arg);
          case 'tanh':
            return Math.tanh(arg);
          case 'log':
            return Math.log10(arg);
          case 'ln':
            return Math.log(arg);
          case 'exp':
            return Math.exp(arg);
          case 'sqrt':
            return Math.sqrt(arg);
          case 'cbrt':
            return Math.cbrt(arg);
          case 'abs':
            return Math.abs(arg);
          case 'floor':
            return Math.floor(arg);
          case 'ceil':
            return Math.ceil(arg);
          case 'round':
            return Math.round(arg);
        }
      }

      throw new Error(`Unknown symbol "${name}"`);
    }

    throw new Error('Invalid syntax');
  }

  const result = parseAddSub();
  if (pos < tokens.length) {
    throw new Error('Unexpected trailing input');
  }
  return result;
}

/** Formats a numeric result cleanly (avoids floating-point noise like 0.30000000000000004). */
export function formatCalcNumber(val: number): string {
  if (!Number.isFinite(val)) {
    if (Number.isNaN(val)) return 'NaN';
    return val > 0 ? '∞' : '-∞';
  }
  if (Math.abs(val) < 1e-12) return '0';
  if (Math.abs(val) >= 1e12 || (Math.abs(val) > 0 && Math.abs(val) < 1e-7)) {
    return val.toExponential(6).replace(/\.?0+e/, 'e');
  }
  return Number(val.toPrecision(12)).toString();
}

/** Returns true if the expression references the variable `x`. */
export function hasVariableX(expr: string): boolean {
  try {
    const tokens = tokenize(expr);
    return tokens.some((t) => t.type === 'ident' && t.value === 'x');
  } catch {
    return /\bx\b/i.test(expr);
  }
}

/**
 * Normalizes an equation into f(x) = 0 form:
 * - "x + 1" -> "x + 1"
 * - "2x + 3 = 7" -> "(2x + 3) - (7)"
 */
export function normalizeEquationToZero(raw: string): string {
  const trimmed = raw.trim();
  const eqIdx = trimmed.indexOf('=');
  if (eqIdx === -1) return trimmed;
  const lhs = trimmed.slice(0, eqIdx).trim();
  const rhs = trimmed.slice(eqIdx + 1).trim();
  if (!lhs || !rhs) return trimmed;
  if (rhs === '0') return lhs;
  return `(${lhs}) - (${rhs})`;
}

export interface SolveRootsResult {
  normalizedExpr: string;
  roots: number[];
  truncated: boolean;
}

/**
 * Numerically finds real roots of f(x) = 0 (supports sign-change roots and
 * even-multiplicity tangent roots like x^2 = 0, while rejecting vertical asymptotes).
 */
export function findRealRoots(
  rawExpr: string,
  options: Omit<EvalOptions, 'x'> = {}
): SolveRootsResult {
  const normalizedExpr = normalizeEquationToZero(rawExpr);
  const angleMode = options.angleMode ?? 'deg';
  const ans = options.ans ?? 0;

  const evalF = (x: number): number => {
    try {
      const v = evaluateExpression(normalizedExpr, { angleMode, ans, x });
      return Number.isFinite(v) ? v : NaN;
    } catch {
      return NaN;
    }
  };

  // Validate syntax once at x = 0.12345 (throws on syntax errors)
  evaluateExpression(normalizedExpr, { angleMode, ans, x: 0.12345 });

  const hasTrig = /\b(sin|cos|tan|asin|acos|atan)\b/i.test(normalizedExpr);

  const scanRange = (minX: number, maxX: number, steps: number): number[] => {
    const found: number[] = [];
    const dx = (maxX - minX) / steps;

    const refineBisection = (a0: number, b0: number, fa0: number): number | null => {
      let a = a0;
      let b = b0;
      let fa = fa0;
      for (let iter = 0; iter < 60; iter++) {
        const m = 0.5 * (a + b);
        const fm = evalF(m);
        if (Number.isNaN(fm)) return null;
        if (Math.abs(fm) < 1e-12 || Math.abs(b - a) < 1e-12) return m;
        if ((fa > 0 && fm > 0) || (fa < 0 && fm < 0)) {
          a = m;
          fa = fm;
        } else {
          b = m;
        }
      }
      return 0.5 * (a + b);
    };

    const refineMinimumAbs = (a0: number, b0: number): number | null => {
      const phi = (Math.sqrt(5) - 1) / 2;
      let a = a0;
      let b = b0;
      let c = b - phi * (b - a);
      let d = a + phi * (b - a);
      let fc = Math.abs(evalF(c));
      let fd = Math.abs(evalF(d));
      for (let iter = 0; iter < 60; iter++) {
        if (Number.isNaN(fc) || Number.isNaN(fd)) return null;
        if (fc < fd) {
          b = d;
          d = c;
          fd = fc;
          c = b - phi * (b - a);
          fc = Math.abs(evalF(c));
        } else {
          a = c;
          c = d;
          fc = fd;
          d = a + phi * (b - a);
          fd = Math.abs(evalF(d));
        }
        if (Math.abs(b - a) < 1e-12) break;
      }
      const best = 0.5 * (a + b);
      const val = evalF(best);
      return !Number.isNaN(val) && Math.abs(val) < 1e-5 ? best : null;
    };

    const xs: number[] = new Array(steps + 1);
    const ys: number[] = new Array(steps + 1);
    for (let i = 0; i <= steps; i++) {
      const x = minX + i * dx;
      xs[i] = x;
      ys[i] = evalF(x);
    }

    for (let i = 0; i <= steps; i++) {
      const y = ys[i];
      if (!Number.isNaN(y) && Math.abs(y) < 1e-9) {
        found.push(xs[i]);
      }
      if (i < steps) {
        const yNext = ys[i + 1];
        if (!Number.isNaN(y) && !Number.isNaN(yNext)) {
          if ((y < 0 && yNext > 0) || (y > 0 && yNext < 0)) {
            const root = refineBisection(xs[i], xs[i + 1], y);
            if (root !== null) {
              const check = evalF(root);
              // Reject vertical asymptotes (e.g. tan(x), 1/x) where |f(root)| stays huge
              if (!Number.isNaN(check) && Math.abs(check) < 1e-4) {
                found.push(root);
              }
            }
          }
        }
      }
      // Detect tangent / even-multiplicity roots where |f(x)| has a local minimum near 0
      if (i > 0 && i < steps) {
        const yPrev = ys[i - 1];
        const yNext = ys[i + 1];
        if (
          !Number.isNaN(yPrev) &&
          !Number.isNaN(y) &&
          !Number.isNaN(yNext) &&
          Math.abs(y) <= Math.abs(yPrev) &&
          Math.abs(y) <= Math.abs(yNext) &&
          Math.abs(y) < 1
        ) {
          const root = refineMinimumAbs(xs[i - 1], xs[i + 1]);
          if (root !== null) found.push(root);
        }
      }
    }

    return found;
  };

  let rawRoots: number[];
  if (hasTrig && angleMode === 'deg') {
    rawRoots = scanRange(-360, 360, 2880);
  } else if (hasTrig && angleMode === 'rad') {
    rawRoots = scanRange(-12.6, 12.6, 2500);
  } else {
    rawRoots = scanRange(-100, 100, 3000);
    if (rawRoots.length === 0) {
      rawRoots = scanRange(-1000, 1000, 4000);
    }
  }

  // Snap near-zero / near-integer roots cleanly and deduplicate
  const cleaned = rawRoots.map((r) => {
    if (Math.abs(r) < 1e-8) return 0;
    const rounded = Math.round(r);
    if (Math.abs(r - rounded) < 1e-7 && Math.abs(evalF(rounded)) < 1e-7) {
      return rounded;
    }
    return r;
  });

  cleaned.sort((a, b) => a - b);
  const unique: number[] = [];
  for (const r of cleaned) {
    if (unique.length === 0 || Math.abs(r - unique[unique.length - 1]) > 1e-4) {
      unique.push(r);
    }
  }

  // Keep up to 8 roots closest to 0 if there are many (e.g. periodic trig functions)
  const MAX_ROOTS = 8;
  let truncated = false;
  let finalRoots = unique;
  if (unique.length > MAX_ROOTS) {
    truncated = true;
    finalRoots = [...unique]
      .sort((a, b) => Math.abs(a) - Math.abs(b))
      .slice(0, MAX_ROOTS)
      .sort((a, b) => a - b);
  }

  return { normalizedExpr, roots: finalRoots, truncated };
}
