import {
  buildPathDataFromPoints,
  createShape,
  generateId,
  getPolygonVertices,
  getShapeCenter,
  parsePathDApproximateBounds,
  roundNum,
} from '../model/document';

const MAX_IMPORT_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_IMPORT_ELEMENTS = 2000;
const MAX_IMPORT_DEPTH = 25;

const ALLOWED_SVG_TAGS = new Set([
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

const FORBIDDEN_SVG_TAGS = new Set([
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

export function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeColor(value, fallback = 'none') {
  if (!value || typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (trimmed === 'none' || trimmed === 'transparent' || trimmed === 'currentColor') {
    return trimmed;
  }
  if (/^#[0-9a-fA-F]{3,8}$/.test(trimmed)) return trimmed;
  if (/^(rgb|hsl)a?\(\s*[\d.,%\s/]+\)$/i.test(trimmed)) return trimmed;
  if (/^[a-zA-Z]{2,24}$/.test(trimmed)) return trimmed;
  return fallback;
}

function serializeShape(shape, indent = '  ') {
  if (!shape || shape.visible === false) return '';
  const { cx, cy } = getShapeCenter(shape);
  const rotation = Number(shape.rotation) || 0;
  const opacity = shape.opacity !== undefined && shape.opacity !== 1 ? ` opacity="${roundNum(shape.opacity)}"` : '';
  const transformAttr = rotation !== 0 ? ` transform="rotate(${roundNum(rotation)} ${roundNum(cx)} ${roundNum(cy)})"` : '';
  const fill = escapeXml(sanitizeColor(shape.fill, 'none'));
  const stroke = escapeXml(sanitizeColor(shape.stroke, 'none'));
  const sw = Number(shape.strokeWidth ?? 0);

  switch (shape.type) {
    case 'rectangle':
    case 'square':
      return `${indent}<rect x="${roundNum(shape.x)}" y="${roundNum(shape.y)}" width="${roundNum(shape.width)}" height="${roundNum(shape.height)}"${shape.rx ? ` rx="${roundNum(shape.rx)}"` : ''} fill="${fill}" stroke="${stroke}" stroke-width="${roundNum(sw)}"${opacity}${transformAttr} />`;
    case 'circle':
      return `${indent}<circle cx="${roundNum(shape.cx)}" cy="${roundNum(shape.cy)}" r="${roundNum(shape.r)}" fill="${fill}" stroke="${stroke}" stroke-width="${roundNum(sw)}"${opacity}${transformAttr} />`;
    case 'ellipse':
      return `${indent}<ellipse cx="${roundNum(shape.cx)}" cy="${roundNum(shape.cy)}" rx="${roundNum(shape.rx)}" ry="${roundNum(shape.ry)}" fill="${fill}" stroke="${stroke}" stroke-width="${roundNum(sw)}"${opacity}${transformAttr} />`;
    case 'triangle': {
      const p1 = `${roundNum(shape.x + shape.width / 2)},${roundNum(shape.y)}`;
      const p2 = `${roundNum(shape.x)},${roundNum(shape.y + shape.height)}`;
      const p3 = `${roundNum(shape.x + shape.width)},${roundNum(shape.y + shape.height)}`;
      return `${indent}<polygon points="${p1} ${p2} ${p3}" fill="${fill}" stroke="${stroke}" stroke-width="${roundNum(sw)}"${opacity}${transformAttr} />`;
    }
    case 'polygon': {
      const pts = getPolygonVertices(shape.cx, shape.cy, shape.r, shape.sides)
        .map((p) => `${roundNum(p.x)},${roundNum(p.y)}`)
        .join(' ');
      return `${indent}<polygon points="${pts}" fill="${fill}" stroke="${stroke}" stroke-width="${roundNum(sw)}"${opacity}${transformAttr} />`;
    }
    case 'line':
      return `${indent}<line x1="${roundNum(shape.x1)}" y1="${roundNum(shape.y1)}" x2="${roundNum(shape.x2)}" y2="${roundNum(shape.y2)}" stroke="${stroke}" stroke-width="${roundNum(sw)}" stroke-linecap="round"${opacity}${transformAttr} />`;
    case 'pencil': {
      const pts = (shape.points || []).map((p) => `${roundNum(p.x)},${roundNum(p.y)}`).join(' ');
      return `${indent}<polyline points="${pts}" fill="none" stroke="${stroke}" stroke-width="${roundNum(sw)}" stroke-linecap="round" stroke-linejoin="round"${opacity}${transformAttr} />`;
    }
    case 'path': {
      const d = shape.points && shape.points.length > 0
        ? buildPathDataFromPoints(shape.points, shape.closed)
        : (shape.d || '');
      const hasScaleOrTranslate =
        (shape.tx && shape.tx !== 0) ||
        (shape.ty && shape.ty !== 0) ||
        (shape.sx !== undefined && shape.sx !== 1) ||
        (shape.sy !== undefined && shape.sy !== 1);
      const pathTransforms = [];
      if (rotation !== 0) {
        pathTransforms.push(`rotate(${roundNum(rotation)} ${roundNum(cx)} ${roundNum(cy)})`);
      }
      if (hasScaleOrTranslate) {
        pathTransforms.push(
          `translate(${roundNum(shape.tx ?? 0)} ${roundNum(shape.ty ?? 0)}) scale(${roundNum(shape.sx ?? 1)} ${roundNum(shape.sy ?? 1)})`,
        );
      }
      const pathTransformAttr = pathTransforms.length ? ` transform="${pathTransforms.join(' ')}"` : '';
      return `${indent}<path d="${escapeXml(d)}" fill="${fill}" stroke="${stroke}" stroke-width="${roundNum(sw)}" stroke-linecap="round" stroke-linejoin="round"${opacity}${pathTransformAttr} />`;
    }
    case 'text':
      return `${indent}<text x="${roundNum(shape.x)}" y="${roundNum(shape.y)}" font-size="${roundNum(shape.fontSize || 24)}" font-family="${escapeXml(shape.fontFamily || 'Inter, sans-serif')}" font-weight="${escapeXml(shape.fontWeight || '600')}" fill="${fill}" stroke="${stroke}" stroke-width="${roundNum(sw)}"${opacity}${transformAttr}>${escapeXml(shape.text || '')}</text>`;
    case 'group': {
      const childrenMarkup = (shape.children || [])
        .map((c) => serializeShape(c, `${indent}  `))
        .filter(Boolean)
        .join('\n');
      return `${indent}<g${opacity}${transformAttr}>\n${childrenMarkup}\n${indent}</g>`;
    }
    default:
      return '';
  }
}

export function serializeDocumentToSvg(doc) {
  const width = Math.max(1, Number(doc?.canvas?.width) || 960);
  const height = Math.max(1, Number(doc?.canvas?.height) || 640);
  const bg = doc?.canvas?.background;
  const bgRect =
    bg && bg !== 'transparent'
      ? `  <rect width="100%" height="100%" fill="${escapeXml(sanitizeColor(bg, '#ffffff'))}" />\n`
      : '';
  const body = (doc?.shapes || [])
    .map((s) => serializeShape(s, '  '))
    .filter(Boolean)
    .join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `  <title>${escapeXml(doc?.name || 'VectorForge Design')}</title>`,
    `${bgRect}${body}`,
    '</svg>',
  ]
    .filter(Boolean)
    .join('\n');
}

export async function exportDocumentToPng(doc, scale = 2) {
  const svgString = serializeDocumentToSvg(doc);
  const width = Math.max(1, Number(doc?.canvas?.width) || 960);
  const height = Math.max(1, Number(doc?.canvas?.height) || 640);
  const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Failed to render SVG to image for PNG export.'));
      image.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context is unavailable.');
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, width, height);

    const pngBlob = await new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('PNG encoding failed.'));
      }, 'image/png');
    });

    return pngBlob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function parseStyleString(styleAttr) {
  const result = {};
  if (!styleAttr || typeof styleAttr !== 'string') return result;
  const lower = styleAttr.toLowerCase();
  if (
    lower.includes('javascript:') ||
    lower.includes('expression(') ||
    lower.includes('@import') ||
    lower.includes('url(')
  ) {
    throw new Error('Rejected SVG: unsafe CSS construct detected in style attribute.');
  }
  const declarations = styleAttr.split(';');
  for (const decl of declarations) {
    const idx = decl.indexOf(':');
    if (idx === -1) continue;
    const prop = decl.slice(0, idx).trim().toLowerCase();
    const val = decl.slice(idx + 1).trim();
    if (['fill', 'stroke', 'stroke-width', 'opacity', 'font-size', 'font-family', 'font-weight'].includes(prop)) {
      result[prop] = val;
    }
  }
  return result;
}

function validateElementAttributes(el) {
  for (const attr of Array.from(el.attributes)) {
    const name = attr.name.toLowerCase();
    const val = (attr.value || '').trim();
    const valLower = val.toLowerCase();

    if (name.startsWith('on')) {
      throw new Error(`Rejected SVG: event handler attribute "${attr.name}" is forbidden.`);
    }
    if (name === 'href' || name === 'xlink:href' || name === 'src') {
      throw new Error(`Rejected SVG: external/linked reference "${attr.name}" is forbidden.`);
    }
    if (
      valLower.includes('javascript:') ||
      valLower.includes('vbscript:') ||
      valLower.includes('data:text/html')
    ) {
      throw new Error(`Rejected SVG: unsafe URI scheme detected in "${attr.name}".`);
    }
  }
}

function getAttrOrStyle(el, styleMap, name, fallback = undefined) {
  return el.getAttribute(name) ?? styleMap[name] ?? fallback;
}

function parseRotationAttr(transformStr) {
  if (!transformStr) return 0;
  const m = transformStr.match(/rotate\(\s*(-?\d*\.?\d+)/i);
  return m ? parseFloat(m[1]) || 0 : 0;
}

function parsePointsAttr(pointsStr) {
  if (!pointsStr) return [];
  const nums = pointsStr.trim().match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi);
  if (!nums) return [];
  const pts = [];
  for (let i = 0; i + 1 < nums.length; i += 2) {
    pts.push({ x: parseFloat(nums[i]), y: parseFloat(nums[i + 1]) });
  }
  return pts;
}

/**
 * Parses and sanitizes an untrusted SVG string into safe VectorForge shapes.
 */
export function parseAndSanitizeSvgImport(svgText) {
  if (typeof svgText !== 'string' || !svgText.trim()) {
    throw new Error('SVG input is empty.');
  }
  const byteLength = new Blob([svgText]).size;
  if (byteLength > MAX_IMPORT_BYTES) {
    throw new Error(`SVG file exceeds the ${MAX_IMPORT_BYTES / (1024 * 1024)} MB limit.`);
  }

  const lowerText = svgText.toLowerCase();
  if (lowerText.includes('<!entity') || lowerText.includes('<!doctype')) {
    // Strip harmless DOCTYPE declarations? Better: reject <!ENTITY (XXE), strip standard SVG DOCTYPE
    if (lowerText.includes('<!entity')) {
      throw new Error('Rejected SVG: XML entity declarations are not permitted.');
    }
  }

  const cleanedText = svgText.replace(/<!DOCTYPE[^>]*>/gi, '');
  const parser = new DOMParser();
  const doc = parser.parseFromString(cleanedText, 'image/svg+xml');
  const parserError = doc.querySelector('parsererror');
  if (parserError) {
    throw new Error('Invalid XML/SVG syntax.');
  }

  const root = doc.documentElement;
  if (!root || root.tagName.toLowerCase() !== 'svg') {
    throw new Error('Root element must be <svg>.');
  }

  const warnings = [];
  let elementCount = 0;

  function inspectAndConvert(node, depth = 0) {
    if (depth > MAX_IMPORT_DEPTH) {
      throw new Error(`Rejected SVG: nesting depth exceeds ${MAX_IMPORT_DEPTH}.`);
    }
    if (node.nodeType !== 1) return null; // Element nodes only

    elementCount += 1;
    if (elementCount > MAX_IMPORT_ELEMENTS) {
      throw new Error(`Rejected SVG: element count exceeds ${MAX_IMPORT_ELEMENTS}.`);
    }

    const tag = node.tagName.toLowerCase();
    if (FORBIDDEN_SVG_TAGS.has(tag)) {
      throw new Error(`Rejected SVG: forbidden element <${tag}> detected.`);
    }
    if (!ALLOWED_SVG_TAGS.has(tag)) {
      warnings.push(`Skipped unsupported element <${tag}>.`);
      return null;
    }

    validateElementAttributes(node);
    const styleMap = parseStyleString(node.getAttribute('style'));
    const fill = sanitizeColor(getAttrOrStyle(node, styleMap, 'fill'), '#3b82f6');
    const stroke = sanitizeColor(getAttrOrStyle(node, styleMap, 'stroke'), '#0f172a');
    const strokeWidth = Math.max(0, parseFloat(getAttrOrStyle(node, styleMap, 'stroke-width', '1.5')) || 0);
    const opacity = Math.max(0, Math.min(1, parseFloat(getAttrOrStyle(node, styleMap, 'opacity', '1')) ?? 1));
    const rotation = parseRotationAttr(node.getAttribute('transform'));

    switch (tag) {
      case 'title':
      case 'desc':
      case 'defs':
        return null;
      case 'rect': {
        const w = parseFloat(node.getAttribute('width') || '0');
        const h = parseFloat(node.getAttribute('height') || '0');
        if (w <= 0 || h <= 0) return null;
        return createShape('rectangle', {
          id: generateId('rect'),
          x: parseFloat(node.getAttribute('x') || '0'),
          y: parseFloat(node.getAttribute('y') || '0'),
          width: w,
          height: h,
          rx: parseFloat(node.getAttribute('rx') || '0') || 0,
          fill,
          stroke,
          strokeWidth,
          opacity,
          rotation,
        });
      }
      case 'circle': {
        const r = parseFloat(node.getAttribute('r') || '0');
        if (r <= 0) return null;
        return createShape('circle', {
          id: generateId('circle'),
          cx: parseFloat(node.getAttribute('cx') || '0'),
          cy: parseFloat(node.getAttribute('cy') || '0'),
          r,
          fill,
          stroke,
          strokeWidth,
          opacity,
          rotation,
        });
      }
      case 'ellipse': {
        const rx = parseFloat(node.getAttribute('rx') || '0');
        const ry = parseFloat(node.getAttribute('ry') || '0');
        if (rx <= 0 || ry <= 0) return null;
        return createShape('ellipse', {
          id: generateId('ellipse'),
          cx: parseFloat(node.getAttribute('cx') || '0'),
          cy: parseFloat(node.getAttribute('cy') || '0'),
          rx,
          ry,
          fill,
          stroke,
          strokeWidth,
          opacity,
          rotation,
        });
      }
      case 'line':
        return createShape('line', {
          id: generateId('line'),
          x1: parseFloat(node.getAttribute('x1') || '0'),
          y1: parseFloat(node.getAttribute('y1') || '0'),
          x2: parseFloat(node.getAttribute('x2') || '0'),
          y2: parseFloat(node.getAttribute('y2') || '0'),
          stroke: stroke === 'none' ? '#0f172a' : stroke,
          strokeWidth: strokeWidth || 2,
          opacity,
          rotation,
        });
      case 'polyline': {
        const points = parsePointsAttr(node.getAttribute('points'));
        if (points.length < 2) return null;
        return createShape('pencil', {
          id: generateId('polyline'),
          name: 'Imported Polyline',
          points,
          stroke: stroke === 'none' ? '#0f172a' : stroke,
          strokeWidth: strokeWidth || 2,
          opacity,
          rotation,
        });
      }
      case 'polygon': {
        const points = parsePointsAttr(node.getAttribute('points'));
        if (points.length < 3) return null;
        return createShape('path', {
          id: generateId('polygon'),
          name: 'Imported Polygon',
          points,
          closed: true,
          fill,
          stroke,
          strokeWidth,
          opacity,
          rotation,
        });
      }
      case 'path': {
        const d = (node.getAttribute('d') || '').trim();
        if (!d) return null;
        return createShape('path', {
          id: generateId('path'),
          name: 'Imported Path',
          d,
          baseBounds: parsePathDApproximateBounds(d),
          fill: sanitizeColor(getAttrOrStyle(node, styleMap, 'fill'), '#3b82f6'),
          stroke,
          strokeWidth,
          opacity,
          rotation,
        });
      }
      case 'text': {
        const text = (node.textContent || '').trim();
        if (!text) return null;
        return createShape('text', {
          id: generateId('text'),
          x: parseFloat(node.getAttribute('x') || '40'),
          y: parseFloat(node.getAttribute('y') || '60'),
          text,
          fontSize: parseFloat(getAttrOrStyle(node, styleMap, 'font-size', '24')) || 24,
          fontFamily: getAttrOrStyle(node, styleMap, 'font-family', 'Inter, sans-serif'),
          fontWeight: getAttrOrStyle(node, styleMap, 'font-weight', '600'),
          fill: sanitizeColor(getAttrOrStyle(node, styleMap, 'fill'), '#0f172a'),
          stroke: sanitizeColor(getAttrOrStyle(node, styleMap, 'stroke'), 'none'),
          strokeWidth,
          opacity,
          rotation,
        });
      }
      case 'g': {
        const children = [];
        for (const child of Array.from(node.children)) {
          const converted = inspectAndConvert(child, depth + 1);
          if (converted) children.push(converted);
        }
        if (children.length === 0) return null;
        return createShape('group', {
          id: generateId('group'),
          name: node.getAttribute('id') || `Imported Group (${children.length})`,
          children,
          opacity,
          rotation,
        });
      }
      default:
        return null;
    }
  }

  validateElementAttributes(root);
  const shapes = [];
  for (const child of Array.from(root.children)) {
    const converted = inspectAndConvert(child, 1);
    if (converted) shapes.push(converted);
  }

  let viewBox = null;
  const vbAttr = root.getAttribute('viewBox');
  if (vbAttr) {
    const parts = vbAttr.trim().split(/[\s,]+/).map(Number);
    if (parts.length === 4 && parts.every(Number.isFinite) && parts[2] > 0 && parts[3] > 0) {
      viewBox = { width: Math.round(parts[2]), height: Math.round(parts[3]) };
    }
  } else {
    const w = parseFloat(root.getAttribute('width'));
    const h = parseFloat(root.getAttribute('height'));
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
      viewBox = { width: Math.round(w), height: Math.round(h) };
    }
  }

  return { shapes, viewBox, warnings };
}
