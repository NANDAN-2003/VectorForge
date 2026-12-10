import {
  alignShapesList,
  cloneShapeWithNewIds,
  createEmptyDocument,
  createShape,
  distributeShapesList,
  generateId,
  mapShapesById,
  removeShapesById,
  translateShape,
} from './document';

const MAX_HISTORY = 100;

export function createInitialEditorState(initialDocument = null) {
  return {
    past: [],
    present: initialDocument || createEmptyDocument(),
    future: [],
    selectedIds: [],
    clipboard: [],
  };
}

function pushHistory(state, nextPresent, nextSelectedIds = state.selectedIds) {
  if (nextPresent === state.present) {
    return { ...state, selectedIds: nextSelectedIds };
  }
  const nextPast = [...state.past, state.present].slice(-MAX_HISTORY);
  return {
    ...state,
    past: nextPast,
    present: nextPresent,
    future: [],
    selectedIds: nextSelectedIds,
  };
}

function reorderInArray(arr, id, direction) {
  const index = arr.findIndex((s) => s.id === id);
  if (index === -1) return arr;
  const copy = [...arr];
  const [item] = copy.splice(index, 1);
  if (direction === 'forward') {
    copy.splice(Math.min(arr.length - 1, index + 1), 0, item);
  } else if (direction === 'backward') {
    copy.splice(Math.max(0, index - 1), 0, item);
  } else if (direction === 'front') {
    copy.push(item);
  } else if (direction === 'back') {
    copy.unshift(item);
  }
  return copy;
}

export function editorReducer(state, action) {
  switch (action.type) {
    case 'LOAD_DOCUMENT': {
      return {
        past: [],
        present: action.document,
        future: [],
        selectedIds: [],
        clipboard: state.clipboard,
      };
    }

    case 'SET_SELECTION': {
      return {
        ...state,
        selectedIds: action.ids,
      };
    }

    case 'SELECT_ALL': {
      const ids = state.present.shapes.filter((s) => s.visible !== false && !s.locked).map((s) => s.id);
      return { ...state, selectedIds: ids };
    }

    case 'UPDATE_CANVAS': {
      const nextPresent = {
        ...state.present,
        canvas: { ...state.present.canvas, ...action.patch },
      };
      return action.transient
        ? { ...state, present: nextPresent }
        : pushHistory(state, nextPresent);
    }

    case 'RENAME_DOCUMENT': {
      const trimmed = (action.name || '').trim() || 'Untitled Design';
      return pushHistory(state, { ...state.present, name: trimmed });
    }

    case 'ADD_SHAPE': {
      const nextPresent = {
        ...state.present,
        shapes: [...state.present.shapes, action.shape],
      };
      const nextSel = action.select !== false ? [action.shape.id] : state.selectedIds;
      return pushHistory(state, nextPresent, nextSel);
    }

    case 'APPEND_SHAPES': {
      const nextPresent = {
        ...state.present,
        shapes: [...state.present.shapes, ...action.shapes],
      };
      const nextSel = action.shapes.map((s) => s.id);
      return pushHistory(state, nextPresent, nextSel);
    }

    case 'SET_SHAPES_TRANSIENT': {
      return {
        ...state,
        present: {
          ...state.present,
          shapes: action.shapes,
        },
      };
    }

    case 'COMMIT_SHAPES_SNAPSHOT': {
      // Used after completing a drag/resize/rotate/erase interaction where
      // `action.baselineShapes` was the state before the pointer gesture began.
      const baseDoc = { ...state.present, shapes: action.baselineShapes };
      const nextPast = [...state.past, baseDoc].slice(-MAX_HISTORY);
      return {
        ...state,
        past: nextPast,
        future: [],
      };
    }

    case 'UPDATE_SHAPES_BY_ID': {
      const idSet = new Set(action.ids);
      const nextShapes = mapShapesById(state.present.shapes, idSet, (shape) => ({
        ...shape,
        ...action.patch,
      }));
      const nextPresent = { ...state.present, shapes: nextShapes };
      return action.transient
        ? { ...state, present: nextPresent }
        : pushHistory(state, nextPresent);
    }

    case 'UPDATE_SHAPE_FN': {
      const idSet = new Set(action.ids);
      const nextShapes = mapShapesById(state.present.shapes, idSet, action.updater);
      const nextPresent = { ...state.present, shapes: nextShapes };
      return action.transient
        ? { ...state, present: nextPresent }
        : pushHistory(state, nextPresent);
    }

    case 'DELETE_SELECTED': {
      const targetIds = action.ids || state.selectedIds;
      if (!targetIds.length) return state;
      const idSet = new Set(targetIds);
      const nextShapes = removeShapesById(state.present.shapes, idSet);
      return pushHistory(state, { ...state.present, shapes: nextShapes }, []);
    }

    case 'CLEAR_CANVAS': {
      if (state.present.shapes.length === 0) return state;
      return pushHistory(state, { ...state.present, shapes: [] }, []);
    }

    case 'DUPLICATE_SELECTED': {
      const targetIds = action.ids || state.selectedIds;
      const targets = state.present.shapes.filter((s) => targetIds.includes(s.id));
      if (!targets.length) return state;
      const clones = targets.map((s) => translateShape(cloneShapeWithNewIds(s), 20, 20));
      return pushHistory(
        state,
        { ...state.present, shapes: [...state.present.shapes, ...clones] },
        clones.map((c) => c.id),
      );
    }

    case 'COPY_SELECTED': {
      const targets = state.present.shapes.filter((s) => state.selectedIds.includes(s.id));
      if (!targets.length) return state;
      return {
        ...state,
        clipboard: targets.map((s) => structuredClone(s)),
      };
    }

    case 'PASTE_CLIPBOARD': {
      if (!state.clipboard.length) return state;
      const pasted = state.clipboard.map((s) => translateShape(cloneShapeWithNewIds(s), 24, 24));
      return pushHistory(
        state,
        { ...state.present, shapes: [...state.present.shapes, ...pasted] },
        pasted.map((p) => p.id),
      );
    }

    case 'REORDER_LAYER': {
      const nextShapes = reorderInArray(state.present.shapes, action.id, action.direction);
      return pushHistory(state, { ...state.present, shapes: nextShapes });
    }

    case 'MOVE_LAYER_INDEX': {
      const { fromIndex, toIndex } = action;
      if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return state;
      const copy = [...state.present.shapes];
      const [moved] = copy.splice(fromIndex, 1);
      copy.splice(toIndex, 0, moved);
      return pushHistory(state, { ...state.present, shapes: copy });
    }

    case 'GROUP_SELECTED': {
      const targets = state.present.shapes.filter((s) => state.selectedIds.includes(s.id));
      if (targets.length < 2) return state;
      const idSet = new Set(targets.map((t) => t.id));
      const firstIndex = state.present.shapes.findIndex((s) => idSet.has(s.id));
      const group = createShape('group', {
        id: generateId('group'),
        name: `Group (${targets.length})`,
        children: targets,
      });
      const remaining = state.present.shapes.filter((s) => !idSet.has(s.id));
      remaining.splice(firstIndex, 0, group);
      return pushHistory(state, { ...state.present, shapes: remaining }, [group.id]);
    }

    case 'UNGROUP_SELECTED': {
      const group = state.present.shapes.find(
        (s) => state.selectedIds.includes(s.id) && s.type === 'group',
      );
      if (!group) return state;
      const index = state.present.shapes.findIndex((s) => s.id === group.id);
      const nextShapes = [...state.present.shapes];
      nextShapes.splice(index, 1, ...group.children);
      return pushHistory(
        state,
        { ...state.present, shapes: nextShapes },
        group.children.map((c) => c.id),
      );
    }

    case 'ALIGN_SELECTED': {
      const nextShapes = alignShapesList(state.present.shapes, state.selectedIds, action.alignment);
      return pushHistory(state, { ...state.present, shapes: nextShapes });
    }

    case 'DISTRIBUTE_SELECTED': {
      const nextShapes = distributeShapesList(state.present.shapes, state.selectedIds, action.axis);
      return pushHistory(state, { ...state.present, shapes: nextShapes });
    }

    case 'UNDO': {
      if (state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1];
      const newPast = state.past.slice(0, -1);
      return {
        ...state,
        past: newPast,
        present: previous,
        future: [state.present, ...state.future].slice(0, MAX_HISTORY),
        selectedIds: [],
      };
    }

    case 'REDO': {
      if (state.future.length === 0) return state;
      const next = state.future[0];
      const newFuture = state.future.slice(1);
      return {
        ...state,
        past: [...state.past, state.present].slice(-MAX_HISTORY),
        present: next,
        future: newFuture,
        selectedIds: [],
      };
    }

    default:
      return state;
  }
}
