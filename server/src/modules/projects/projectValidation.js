import { z } from 'zod';
import { ValidationError } from '../../utils/errors.js';

export const uuidParamSchema = z.string().uuid();

const canvasSchema = z.object({
  width: z.number().finite().min(64).max(4096).default(960),
  height: z.number().finite().min(64).max(4096).default(640),
  background: z.string().max(64).default('#ffffff'),
  showGrid: z.boolean().optional().default(true),
  gridSize: z.number().finite().min(4).max(200).optional().default(20),
  snapToGrid: z.boolean().optional().default(false),
  showRulers: z.boolean().optional().default(true),
});

const shapeBaseSchema = z.object({
  id: z.string().min(1).max(120),
  type: z.enum([
    'rectangle',
    'square',
    'circle',
    'ellipse',
    'triangle',
    'polygon',
    'line',
    'pencil',
    'path',
    'text',
    'group',
  ]),
}).passthrough();

export const documentSchema = z.object({
  schemaVersion: z.number().int().min(1).max(10).default(1),
  name: z.string().min(1).max(120).default('Untitled Design'),
  canvas: canvasSchema.default({}),
  shapes: z.array(shapeBaseSchema).max(3000).default([]),
});

export function validateUuid(value, label = 'id') {
  const res = uuidParamSchema.safeParse(value);
  if (!res.success) {
    throw new ValidationError(`Invalid ${label} format.`);
  }
  return res.data;
}

export function createDefaultDocument(name = 'Untitled Design') {
  return {
    schemaVersion: 1,
    name,
    canvas: {
      width: 960,
      height: 640,
      background: '#ffffff',
      showGrid: true,
      gridSize: 20,
      snapToGrid: false,
      showRulers: true,
    },
    shapes: [],
  };
}
