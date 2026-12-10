import { describe, expect, it } from 'vitest';
import { createEmptyDocument, createShape } from '../src/model/document';
import { parseAndSanitizeSvgImport, serializeDocumentToSvg } from '../src/utils/svgCodec';

describe('SVG Serialization & Security Sanitizer', () => {
  it('serializes clean standalone SVG without editor chrome and escapes XML text', () => {
    const doc = createEmptyDocument('My <Unsafe> Title');
    doc.shapes.push(
      createShape('circle', { cx: 100, cy: 100, r: 40, fill: '#2563eb', stroke: '#0f172a', strokeWidth: 2 }),
      createShape('text', { x: 20, y: 40, text: '<script>alert(1)</script>' }),
    );

    const svg = serializeDocumentToSvg(doc);
    expect(svg).toContain('<circle cx="100" cy="100" r="40"');
    expect(svg).toContain('stroke="#0f172a"');
    expect(svg).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(svg).not.toContain('nwse-resize');
  });

  it('imports valid SVG elements into editable shapes', () => {
    const validSvg = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">
        <rect x="10" y="20" width="120" height="60" fill="#ef4444" />
        <circle cx="200" cy="150" r="35" fill="#10b981" />
        <text x="20" y="250" font-size="20">Hello Vector</text>
      </svg>
    `;
    const result = parseAndSanitizeSvgImport(validSvg);
    expect(result.viewBox).toEqual({ width: 400, height: 300 });
    expect(result.shapes).toHaveLength(3);
    expect(result.shapes[0].type).toBe('rectangle');
    expect(result.shapes[1].type).toBe('circle');
    expect(result.shapes[2].type).toBe('text');
  });

  it('rejects malicious SVG payloads (scripts, event handlers, foreignObject, unsafe URIs, XXE)', () => {
    const payloads = [
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><rect width="20" height="20" /></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><rect width="20" height="20" onclick="alert(1)" /></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><foreignObject><div>xss</div></foreignObject></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><a href="javascript:alert(1)"><rect width="10" height="10" /></a></svg>',
      '<!DOCTYPE svg [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><svg>&xxe;</svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><rect style="fill:url(javascript:alert(1))" width="10" height="10" /></svg>',
    ];

    for (const payload of payloads) {
      expect(() => parseAndSanitizeSvgImport(payload)).toThrow();
    }
  });
});
