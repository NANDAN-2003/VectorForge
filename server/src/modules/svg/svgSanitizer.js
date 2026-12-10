import { ValidationError } from '../../utils/errors.js';

const MAX_SVG_BYTES = 2 * 1024 * 1024;
const MAX_ELEMENTS = 2000;
const MAX_DEPTH = 25;

const ALLOWED_TAGS = new Set([
  'svg',
  'g',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polygon',
  'polyline',
  'path',
  'text',
  'tspan',
  'title',
  'desc',
  'defs',
]);

const FORBIDDEN_TAGS = new Set([
  'a',
  'script',
  'foreignobject',
  'iframe',
  'object',
  'embed',
  'applet',
  'audio',
  'video',
  'animate',
  'animatemotion',
  'animatetransform',
  'set',
  'handler',
  'listener',
  'style',
  'link',
  'meta',
  'use',
  'image',
  'feimage',
]);

const ALLOWED_ATTRIBUTES = new Set([
  'id',
  'xmlns',
  'width',
  'height',
  'viewbox',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'd',
  'points',
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-dasharray',
  'opacity',
  'transform',
  'font-size',
  'font-family',
  'font-weight',
  'text-anchor',
  'style',
]);

const ALLOWED_STYLE_PROPS = new Set([
  'fill',
  'stroke',
  'stroke-width',
  'opacity',
  'font-size',
  'font-family',
  'font-weight',
]);

function normalizeForProtocolScan(val) {
  let out = '';
  for (const ch of String(val || '')) {
    const code = ch.charCodeAt(0);
    if (code > 32) {
      out += ch.toLowerCase();
    }
  }
  return out;
}

function escapeXmlAttr(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeStyleValue(rawStyle) {
  const normalized = normalizeForProtocolScan(rawStyle);
  if (
    normalized.includes('javascript:') ||
    normalized.includes('vbscript:') ||
    normalized.includes('expression(') ||
    normalized.includes('@import') ||
    normalized.includes('url(') ||
    normalized.includes('-moz-binding')
  ) {
    throw new ValidationError('Rejected SVG: unsafe CSS construct in style attribute.');
  }
  const safeParts = [];
  for (const decl of String(rawStyle).split(';')) {
    const idx = decl.indexOf(':');
    if (idx === -1) continue;
    const prop = decl.slice(0, idx).trim().toLowerCase();
    const val = decl.slice(idx + 1).trim();
    if (ALLOWED_STYLE_PROPS.has(prop) && val) {
      safeParts.push(`${prop}:${val}`);
    }
  }
  return safeParts.join(';');
}

function sanitizeTransform(val) {
  const trimmed = String(val || '').trim();
  if (!trimmed) return '';
  // Allow standard affine SVG transform functions only
  const stripped = trimmed.replace(
    /(translate|scale|rotate|skewX|skewY|matrix)\(\s*[-+\d.,\s]+\)/gi,
    '',
  ).trim();
  if (stripped.length > 0) {
    throw new ValidationError('Rejected SVG: unsupported or malformed transform attribute.');
  }
  return trimmed;
}

function parseAttributes(attrString) {
  const attrs = [];
  const attrRegex = /([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let match;
  while ((match = attrRegex.exec(attrString)) !== null) {
    const rawName = match[1];
    const name = rawName.toLowerCase();
    const value = match[2] ?? match[3] ?? match[4] ?? '';
    const normalizedVal = normalizeForProtocolScan(value);

    if (name.startsWith('on')) {
      throw new ValidationError(`Rejected SVG: event handler attribute "${rawName}" is not allowed.`);
    }
    if (name === 'href' || name === 'xlink:href' || name === 'src' || name === 'formaction') {
      throw new ValidationError(`Rejected SVG: external reference attribute "${rawName}" is not allowed.`);
    }
    if (
      normalizedVal.includes('javascript:') ||
      normalizedVal.includes('vbscript:') ||
      normalizedVal.includes('data:text/html') ||
      normalizedVal.includes('data:image/svg+xml')
    ) {
      throw new ValidationError(`Rejected SVG: unsafe URI scheme detected in "${rawName}".`);
    }

    if (!ALLOWED_ATTRIBUTES.has(name)) {
      continue;
    }

    if (name === 'style') {
      const safeStyle = sanitizeStyleValue(value);
      if (safeStyle) attrs.push({ name: 'style', value: safeStyle });
      continue;
    }

    if (name === 'transform') {
      const safeTransform = sanitizeTransform(value);
      if (safeTransform) attrs.push({ name: 'transform', value: safeTransform });
      continue;
    }

    const canonicalName = name === 'viewbox' ? 'viewBox' : name;
    attrs.push({ name: canonicalName, value });
  }
  return attrs;
}

/**
 * Validates and sanitizes an untrusted SVG document on the server.
 * Rejects scripts, event handlers, XXE/entity declarations, external refs,
 * foreignObject, unsafe CSS, and excessive size/depth.
 */
export function sanitizeSvgServer(svgText) {
  if (typeof svgText !== 'string' || !svgText.trim()) {
    throw new ValidationError('SVG payload must be a non-empty string.');
  }

  const byteSize = Buffer.byteLength(svgText, 'utf8');
  if (byteSize > MAX_SVG_BYTES) {
    throw new ValidationError(`SVG payload exceeds maximum size of ${MAX_SVG_BYTES / (1024 * 1024)} MB.`);
  }

  const lower = svgText.toLowerCase();
  if (
    lower.includes('<!entity') ||
    lower.includes('<!doctype') ||
    lower.includes('<!element') ||
    lower.includes('<!attlist')
  ) {
    throw new ValidationError('Rejected SVG: DOCTYPE and XML entity declarations are not permitted.');
  }

  // Strip XML declarations and comments safely
  const stripped = svgText
    .replace(/<\?[\s\S]*?\?>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .trim();

  if (!stripped.toLowerCase().startsWith('<svg')) {
    throw new ValidationError('Rejected SVG: root element must be <svg>.');
  }

  const tagRegex = /<\/?([a-zA-Z_:][\w:.-]*)([^>]*?)(\/?)>/g;
  const stack = [];
  const outParts = [];
  let lastIndex = 0;
  let elementCount = 0;
  let sawRootSvg = false;
  let rootClosed = false;
  let skipDepth = 0;

  let match;
  while ((match = tagRegex.exec(stripped)) !== null) {
    const textChunk = stripped.slice(lastIndex, match.index);
    if (textChunk && skipDepth === 0) {
      outParts.push(escapeXmlAttr(textChunk));
    }
    lastIndex = tagRegex.lastIndex;

    const full = match[0];
    const isClosing = full.startsWith('</');
    const rawTag = match[1];
    const tag = rawTag.toLowerCase();
    const attrRaw = match[2] || '';
    const selfClosing = match[3] === '/';

    if (FORBIDDEN_TAGS.has(tag)) {
      throw new ValidationError(`Rejected SVG: forbidden element <${tag}> is not allowed.`);
    }

    if (isClosing) {
      if (skipDepth > 0) {
        skipDepth -= 1;
        continue;
      }
      const expected = stack.pop();
      if (expected !== tag) {
        throw new ValidationError(`Malformed SVG: unexpected closing tag </${rawTag}>.`);
      }
      outParts.push(`</${tag}>`);
      if (tag === 'svg' && stack.length === 0) {
        rootClosed = true;
      }
      continue;
    }

    if (rootClosed) {
      throw new ValidationError('Malformed SVG: trailing content outside root <svg>.');
    }

    elementCount += 1;
    if (elementCount > MAX_ELEMENTS) {
      throw new ValidationError(`Rejected SVG: element count exceeds ${MAX_ELEMENTS}.`);
    }

    if (!ALLOWED_TAGS.has(tag)) {
      if (!selfClosing) skipDepth += 1;
      continue;
    }

    if (!sawRootSvg) {
      if (tag !== 'svg') {
        throw new ValidationError('Rejected SVG: root element must be <svg>.');
      }
      sawRootSvg = true;
    }

    const attrs = parseAttributes(attrRaw);
    if (tag === 'svg' && !attrs.some((a) => a.name === 'xmlns')) {
      attrs.unshift({ name: 'xmlns', value: 'http://www.w3.org/2000/svg' });
    }

    const attrStr = attrs.map((a) => ` ${a.name}="${escapeXmlAttr(a.value)}"`).join('');
    outParts.push(`<${tag}${attrStr}${selfClosing ? ' />' : '>'}`);

    if (!selfClosing) {
      stack.push(tag);
      if (stack.length > MAX_DEPTH) {
        throw new ValidationError(`Rejected SVG: nesting depth exceeds ${MAX_DEPTH}.`);
      }
    } else if (tag === 'svg' && stack.length === 0) {
      rootClosed = true;
    }
  }

  if (!sawRootSvg || stack.length > 0) {
    throw new ValidationError('Malformed SVG: unclosed tags detected.');
  }

  return {
    sanitizedSvg: outParts.join(''),
    elementCount,
    byteSize,
  };
}
