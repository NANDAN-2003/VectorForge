import React, { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import CanvasWorkspace from './components/CanvasWorkspace';
import ConfirmDialog from './components/ConfirmDialog';
import LeftToolbar from './components/LeftToolbar';
import ProjectsModal from './components/ProjectsModal';
import RightSidebar from './components/RightSidebar';
import TopBar from './components/TopBar';
import { createInitialEditorState, editorReducer } from './model/historyReducer';
import {
  clearRecoveryDraft,
  createLocalProject,
  deleteLocalProject,
  duplicateLocalProject,
  ensureInitialLocalProject,
  listLocalProjects,
  loadRecoveryDraft,
  saveLocalProject,
  saveRecoveryDraft,
  setActiveProjectId,
} from './utils/storage';
import {
  exportDocumentToPng,
  parseAndSanitizeSvgImport,
  serializeDocumentToSvg,
} from './utils/svgCodec';

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function slugifyFilename(name) {
  return (name || 'vectorforge-design')
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'vectorforge-design';
}

export default function App() {
  const initialProject = useRef(ensureInitialLocalProject());
  const [activeProjectId, setActiveProjId] = useState(initialProject.current.id);
  const [projects, setProjects] = useState(() => listLocalProjects());
  const [state, dispatch] = useReducer(
    editorReducer,
    initialProject.current.document,
    createInitialEditorState,
  );

  const [currentTool, setCurrentTool] = useState('select');
  const [toolDefaults, setToolDefaults] = useState({
    fill: '#3b82f6',
    stroke: '#0f172a',
    strokeWidth: 2,
    opacity: 1,
    polygonSides: 6,
  });

  const [viewport, setViewport] = useState({ zoom: 1, panX: 64, panY: 56 });
  const [saveStatus, setSaveStatus] = useState({ label: 'Saved locally', tone: 'saved' });
  const [recoveryCandidate, setRecoveryCandidate] = useState(() => {
    const draft = loadRecoveryDraft();
    if (
      draft &&
      draft.projectId === initialProject.current.id &&
      JSON.stringify(draft.document) !== JSON.stringify(initialProject.current.document)
    ) {
      return draft;
    }
    return null;
  });

  const [projectsOpen, setProjectsOpen] = useState(false);
  const [confirmState, setConfirmState] = useState(null);
  const [toast, setToast] = useState(null);
  const isFirstRenderRef = useRef(true);
  const saveTimerRef = useRef(null);

  const showToast = useCallback((message, tone = 'info') => {
    setToast({ message, tone });
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  // Debounced local autosave + draft recovery
  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      return undefined;
    }

    saveRecoveryDraft(activeProjectId, state.present);
    setSaveStatus({ label: 'Saving...', tone: 'saving' });

    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      try {
        saveLocalProject(activeProjectId, state.present);
        clearRecoveryDraft();
        setProjects(listLocalProjects());
        setSaveStatus({ label: 'Saved locally', tone: 'saved' });
      } catch (err) {
        setSaveStatus({ label: 'Save failed', tone: 'error', detail: err.message });
      }
    }, 650);

    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [state.present, activeProjectId]);

  useEffect(() => {
    const handleBeforeUnload = (e) => {
      if (saveStatus.tone === 'saving') {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [saveStatus.tone]);

  // Global keyboard shortcuts
  useEffect(() => {
    const isEditable = (el) => {
      if (!el) return false;
      const tag = el.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
    };

    const onKeyDown = (e) => {
      if (isEditable(e.target)) return;
      const mod = e.ctrlKey || e.metaKey;

      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        dispatch({ type: e.shiftKey ? 'REDO' : 'UNDO' });
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        dispatch({ type: 'REDO' });
        return;
      }
      if (mod && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        dispatch({ type: 'COPY_SELECTED' });
        return;
      }
      if (mod && e.key.toLowerCase() === 'x') {
        e.preventDefault();
        dispatch({ type: 'COPY_SELECTED' });
        dispatch({ type: 'DELETE_SELECTED' });
        return;
      }
      if (mod && e.key.toLowerCase() === 'v') {
        e.preventDefault();
        dispatch({ type: 'PASTE_CLIPBOARD' });
        return;
      }
      if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        dispatch({ type: 'DUPLICATE_SELECTED' });
        return;
      }
      if (mod && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        dispatch({ type: 'SELECT_ALL' });
        return;
      }
      if (mod && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        dispatch({ type: e.shiftKey ? 'UNGROUP_SELECTED' : 'GROUP_SELECTED' });
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (state.selectedIds.length > 0) {
          e.preventDefault();
          dispatch({ type: 'DELETE_SELECTED' });
        }
        return;
      }

      if (mod || e.altKey) return;
      const toolKeyMap = {
        v: 'select',
        h: 'pan',
        r: 'rectangle',
        s: 'square',
        c: 'circle',
        e: 'ellipse',
        t: 'triangle',
        g: 'polygon',
        l: 'line',
        p: 'path',
        b: 'pencil',
        k: 'eraser',
        x: 'text',
      };
      const nextTool = toolKeyMap[e.key.toLowerCase()];
      if (nextTool) {
        setCurrentTool(nextTool);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state.selectedIds]);

  const handleFitView = useCallback(() => {
    const { width, height } = state.present.canvas;
    const availW = Math.max(300, window.innerWidth - 52 - 276 - 80);
    const availH = Math.max(240, window.innerHeight - 48 - 80);
    const zoom = Math.min(1.5, Math.max(0.2, Math.floor(Math.min(availW / width, availH / height) * 100) / 100));
    setViewport({
      zoom,
      panX: Math.round((availW + 80 - width * zoom) / 2),
      panY: Math.round((availH + 80 - height * zoom) / 2),
    });
  }, [state.present.canvas]);

  const handleImportSvgFile = async (file) => {
    try {
      const text = await file.text();
      const { shapes, viewBox, warnings } = parseAndSanitizeSvgImport(text);
      if (shapes.length === 0) {
        showToast('No supported vector shapes found in the imported SVG.', 'error');
        return;
      }
      if (viewBox) {
        dispatch({
          type: 'UPDATE_CANVAS',
          patch: { width: Math.min(4096, Math.max(64, viewBox.width)), height: Math.min(4096, Math.max(64, viewBox.height)) },
          transient: true,
        });
      }
      dispatch({ type: 'APPEND_SHAPES', shapes });
      const warnSuffix = warnings.length > 0 ? ` (${warnings.length} unsupported elements skipped)` : '';
      showToast(`Imported ${shapes.length} vector element(s)${warnSuffix}.`);
    } catch (err) {
      showToast(err.message || 'SVG import rejected.', 'error');
    }
  };

  const handleExportSvg = () => {
    const svg = serializeDocumentToSvg(state.present);
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    downloadBlob(blob, `${slugifyFilename(state.present.name)}.svg`);
    showToast('Exported SVG file.');
  };

  const handleExportPng = async () => {
    try {
      const pngBlob = await exportDocumentToPng(state.present, 2);
      downloadBlob(pngBlob, `${slugifyFilename(state.present.name)}.png`);
      showToast('Exported 2x PNG image.');
    } catch (err) {
      showToast(err.message || 'PNG export failed.', 'error');
    }
  };

  const handleSelectProject = (projectId) => {
    const found = projects.find((p) => p.id === projectId);
    if (!found) return;
    setActiveProjectId(found.id);
    setActiveProjId(found.id);
    isFirstRenderRef.current = true;
    dispatch({ type: 'LOAD_DOCUMENT', document: found.document });
    setSaveStatus({ label: 'Saved locally', tone: 'saved' });
    setProjectsOpen(false);
  };

  const handleCreateProject = (name) => {
    const created = createLocalProject(name);
    setProjects(listLocalProjects());
    setActiveProjId(created.id);
    isFirstRenderRef.current = true;
    dispatch({ type: 'LOAD_DOCUMENT', document: created.document });
    setSaveStatus({ label: 'Saved locally', tone: 'saved' });
    setProjectsOpen(false);
    showToast(`Created "${created.name}".`);
  };

  const handleDuplicateProject = (projectId) => {
    const dup = duplicateLocalProject(projectId);
    if (dup) {
      setProjects(listLocalProjects());
      showToast(`Duplicated as "${dup.name}".`);
    }
  };

  const handleDeleteProject = (projectId) => {
    const target = projects.find((p) => p.id === projectId);
    if (!target) return;
    setConfirmState({
      title: 'Delete Project',
      message: `Are you sure you want to permanently delete "${target.name}"? This action cannot be undone.`,
      confirmLabel: 'Delete Project',
      danger: true,
      onConfirm: () => {
        deleteLocalProject(projectId);
        let nextList = listLocalProjects();
        if (nextList.length === 0) {
          const fallback = ensureInitialLocalProject();
          nextList = [fallback];
        }
        setProjects(nextList);
        if (projectId === activeProjectId) {
          const nextActive = nextList[0];
          setActiveProjectId(nextActive.id);
          setActiveProjId(nextActive.id);
          isFirstRenderRef.current = true;
          dispatch({ type: 'LOAD_DOCUMENT', document: nextActive.document });
        }
        setConfirmState(null);
        showToast(`Deleted "${target.name}".`);
      },
    });
  };

  return (
    <div className="vf-shell">
      <TopBar
        projectName={state.present.name}
        onRenameProject={(name) => dispatch({ type: 'RENAME_DOCUMENT', name })}
        saveStatus={saveStatus}
        canUndo={state.past.length > 0}
        canRedo={state.future.length > 0}
        onUndo={() => dispatch({ type: 'UNDO' })}
        onRedo={() => dispatch({ type: 'REDO' })}
        zoom={viewport.zoom}
        onZoomChange={(zoom) => setViewport((vp) => ({ ...vp, zoom }))}
        onFitView={handleFitView}
        showGrid={Boolean(state.present.canvas.showGrid)}
        onToggleGrid={() =>
          dispatch({ type: 'UPDATE_CANVAS', patch: { showGrid: !state.present.canvas.showGrid } })
        }
        snapToGrid={Boolean(state.present.canvas.snapToGrid)}
        onToggleSnap={() =>
          dispatch({ type: 'UPDATE_CANVAS', patch: { snapToGrid: !state.present.canvas.snapToGrid } })
        }
        onImportSvgFile={handleImportSvgFile}
        onExportSvg={handleExportSvg}
        onExportPng={handleExportPng}
        onOpenProjects={() => setProjectsOpen(true)}
        onRequestClearCanvas={() =>
          setConfirmState({
            title: 'Clear Canvas',
            message: 'Remove all shapes from the current canvas? You can still undo this step.',
            confirmLabel: 'Clear Canvas',
            danger: true,
            onConfirm: () => {
              dispatch({ type: 'CLEAR_CANVAS' });
              setConfirmState(null);
            },
          })
        }
      />

      {recoveryCandidate && (
        <div className="vf-banner-recovery" role="status">
          <span>
            Recovered an unsaved local draft from {new Date(recoveryCandidate.savedAt).toLocaleTimeString()}.
          </span>
          <div className="vf-inline-actions">
            <button
              type="button"
              className="vf-btn vf-btn-primary vf-btn-xs"
              onClick={() => {
                dispatch({ type: 'LOAD_DOCUMENT', document: recoveryCandidate.document });
                clearRecoveryDraft();
                setRecoveryCandidate(null);
                showToast('Recovered unsaved draft.');
              }}
            >
              Restore Draft
            </button>
            <button
              type="button"
              className="vf-btn vf-btn-ghost vf-btn-xs"
              onClick={() => {
                clearRecoveryDraft();
                setRecoveryCandidate(null);
              }}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <div className="vf-main-body">
        <LeftToolbar
          currentTool={currentTool}
          setCurrentTool={setCurrentTool}
          toolDefaults={toolDefaults}
          setToolDefaults={setToolDefaults}
        />

        <CanvasWorkspace
          doc={state.present}
          selectedIds={state.selectedIds}
          currentTool={currentTool}
          toolDefaults={toolDefaults}
          viewport={viewport}
          setViewport={setViewport}
          dispatch={dispatch}
          onStatusToast={(msg) => showToast(msg)}
        />

        <RightSidebar
          doc={state.present}
          selectedIds={state.selectedIds}
          dispatch={dispatch}
        />
      </div>

      <ProjectsModal
        open={projectsOpen}
        projects={projects}
        activeProjectId={activeProjectId}
        onClose={() => setProjectsOpen(false)}
        onSelectProject={handleSelectProject}
        onCreateProject={handleCreateProject}
        onDuplicateProject={handleDuplicateProject}
        onDeleteProject={handleDeleteProject}
      />

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title || ''}
        message={confirmState?.message || ''}
        confirmLabel={confirmState?.confirmLabel || 'Confirm'}
        danger={Boolean(confirmState?.danger)}
        onConfirm={() => confirmState?.onConfirm?.()}
        onCancel={() => setConfirmState(null)}
      />

      {toast && (
        <div className={`vf-toast ${toast.tone === 'error' ? 'is-error' : ''}`} role="status">
          <span>{toast.message}</span>
          <button type="button" className="vf-btn vf-btn-ghost vf-btn-xs" style={{ color: '#fff' }} onClick={() => setToast(null)}>
            ✕
          </button>
        </div>
      )}
    </div>
  );
}
