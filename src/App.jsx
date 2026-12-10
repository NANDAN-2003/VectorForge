import React, { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { authApi, projectsApi, versionsApi } from './api/client';
import AuthModal from './components/AuthModal';
import CanvasWorkspace from './components/CanvasWorkspace';
import ConfirmDialog from './components/ConfirmDialog';
import LeftToolbar from './components/LeftToolbar';
import ProjectsModal from './components/ProjectsModal';
import RightSidebar from './components/RightSidebar';
import TopBar from './components/TopBar';
import VersionHistoryPanel from './components/VersionHistoryPanel';
import { createEmptyDocument } from './model/document';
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
  return (
    (name || 'vectorforge-design')
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'vectorforge-design'
  );
}

export default function App() {
  const initialProject = useRef(ensureInitialLocalProject());
  const [user, setUser] = useState(null);
  const [activeProjectId, setActiveProjId] = useState(initialProject.current.id);
  const [activeRevision, setActiveRevision] = useState(1);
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
  const [authOpen, setAuthOpen] = useState(false);
  const [confirmState, setConfirmState] = useState(null);
  const [toast, setToast] = useState(null);

  const [versions, setVersions] = useState([]);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [inspectedVersion, setInspectedVersion] = useState(null);

  const skipNextSaveRef = useRef(true);
  const saveTimerRef = useRef(null);
  const editsSinceSnapshotRef = useRef(0);
  const lastSnapshotTimeRef = useRef(Date.now());
  const activeRevisionRef = useRef(activeRevision);
  activeRevisionRef.current = activeRevision;

  const showToast = useCallback((message, tone = 'info') => {
    setToast({ message, tone });
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  const loadCloudVersions = useCallback(async (projectId) => {
    if (!projectId) return;
    setVersionsLoading(true);
    try {
      const res = await versionsApi.list(projectId);
      setVersions(res.versions || []);
    } catch {
      setVersions([]);
    } finally {
      setVersionsLoading(false);
    }
  }, []);

  const hydrateCloudWorkspace = useCallback(async () => {
    const listRes = await projectsApi.list({ sort: 'updated_desc', limit: 30 });
    let items = listRes.items || [];
    if (items.length === 0) {
      const created = await projectsApi.create({
        name: 'Untitled Design',
        documentData: createEmptyDocument('Untitled Design'),
      });
      items = [created.project];
    }
    const first = items[0];
    setProjects(items);
    setActiveProjId(first.id);
    setActiveRevision(first.revision || 1);
    skipNextSaveRef.current = true;
    dispatch({ type: 'LOAD_DOCUMENT', document: first.document_data });
    setSaveStatus({ label: 'Synced to cloud', tone: 'saved' });
    setInspectedVersion(null);
    loadCloudVersions(first.id);
  }, [loadCloudVersions]);

  // Check if user already has an active HttpOnly session on mount
  useEffect(() => {
    let cancelled = false;
    authApi
      .me()
      .then(async (res) => {
        if (cancelled || !res?.user) return;
        setUser(res.user);
        await hydrateCloudWorkspace();
      })
      .catch(() => {
        // Guest / offline mode remains active cleanly
      });
    return () => {
      cancelled = true;
    };
  }, [hydrateCloudWorkspace]);

  const performSave = useCallback(
    async (docSnapshot, projectId, isCloud, attempt = 0) => {
      if (!isCloud) {
        saveLocalProject(projectId, docSnapshot);
        clearRecoveryDraft();
        setProjects(listLocalProjects());
        setSaveStatus({ label: 'Saved locally', tone: 'saved' });
        return;
      }

      const shouldSnapshot =
        editsSinceSnapshotRef.current >= 12 ||
        Date.now() - lastSnapshotTimeRef.current >= 180000;

      try {
        const res = await projectsApi.update(projectId, {
          name: docSnapshot.name,
          documentData: docSnapshot,
          expectedRevision: activeRevisionRef.current,
          createSnapshot: shouldSnapshot,
          snapshotLabel: shouldSnapshot ? 'Autosave milestone' : undefined,
        });
        setActiveRevision(res.project.revision);
        setProjects((prev) => prev.map((p) => (p.id === projectId ? res.project : p)));
        clearRecoveryDraft();
        if (shouldSnapshot) {
          editsSinceSnapshotRef.current = 0;
          lastSnapshotTimeRef.current = Date.now();
          loadCloudVersions(projectId);
        }
        setSaveStatus({ label: 'Synced to cloud', tone: 'saved' });
      } catch (err) {
        if (err.status === 409) {
          setSaveStatus({
            label: 'Version conflict',
            tone: 'error',
            detail: err.message,
          });
          showToast('Project changed in another tab. Reload or save a snapshot.', 'error');
          return;
        }
        if (attempt < 2 && (!err.status || err.status >= 500)) {
          setTimeout(() => {
            performSave(docSnapshot, projectId, true, attempt + 1);
          }, 1000 * (attempt + 1));
          return;
        }
        setSaveStatus({
          label: 'Save failed',
          tone: 'error',
          detail: err.message || 'Could not reach server. Draft preserved locally.',
        });
      }
    },
    [loadCloudVersions, showToast],
  );

  // Debounced autosave + local crash-recovery draft
  useEffect(() => {
    if (skipNextSaveRef.current) {
      skipNextSaveRef.current = false;
      return undefined;
    }

    editsSinceSnapshotRef.current += 1;
    saveRecoveryDraft(activeProjectId, state.present);
    setSaveStatus({ label: user ? 'Syncing...' : 'Saving...', tone: 'saving' });

    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      performSave(state.present, activeProjectId, Boolean(user));
    }, 750);

    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [state.present, activeProjectId, user, performSave]);

  useEffect(() => {
    const handleBeforeUnload = (e) => {
      if (saveStatus.tone === 'saving' || saveStatus.tone === 'error') {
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
      if (nextTool) setCurrentTool(nextTool);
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
      let safeSvgText = text;
      if (user && activeProjectId) {
        const serverCheck = await projectsApi.importSvg(activeProjectId, text);
        safeSvgText = serverCheck.sanitizedSvg;
      }
      const { shapes, viewBox, warnings } = parseAndSanitizeSvgImport(safeSvgText);
      if (shapes.length === 0) {
        showToast('No supported vector shapes found in the imported SVG.', 'error');
        return;
      }
      if (viewBox) {
        dispatch({
          type: 'UPDATE_CANVAS',
          patch: {
            width: Math.min(4096, Math.max(64, viewBox.width)),
            height: Math.min(4096, Math.max(64, viewBox.height)),
          },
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

  const handleSelectProject = async (projectId) => {
    if (user) {
      try {
        const res = await projectsApi.get(projectId);
        const proj = res.project;
        setActiveProjId(proj.id);
        setActiveRevision(proj.revision || 1);
        skipNextSaveRef.current = true;
        dispatch({ type: 'LOAD_DOCUMENT', document: proj.document_data });
        setSaveStatus({ label: 'Synced to cloud', tone: 'saved' });
        setInspectedVersion(null);
        loadCloudVersions(proj.id);
        setProjectsOpen(false);
      } catch (err) {
        showToast(err.message, 'error');
      }
      return;
    }

    const found = projects.find((p) => p.id === projectId);
    if (!found) return;
    setActiveProjectId(found.id);
    setActiveProjId(found.id);
    skipNextSaveRef.current = true;
    dispatch({ type: 'LOAD_DOCUMENT', document: found.document });
    setSaveStatus({ label: 'Saved locally', tone: 'saved' });
    setProjectsOpen(false);
  };

  const handleCreateProject = async (name) => {
    if (user) {
      try {
        const res = await projectsApi.create({
          name,
          documentData: createEmptyDocument(name),
        });
        const created = res.project;
        setProjects((prev) => [created, ...prev]);
        setActiveProjId(created.id);
        setActiveRevision(created.revision || 1);
        skipNextSaveRef.current = true;
        dispatch({ type: 'LOAD_DOCUMENT', document: created.document_data });
        setSaveStatus({ label: 'Synced to cloud', tone: 'saved' });
        setInspectedVersion(null);
        loadCloudVersions(created.id);
        setProjectsOpen(false);
        showToast(`Created "${created.name}".`);
      } catch (err) {
        showToast(err.message, 'error');
      }
      return;
    }

    const created = createLocalProject(name);
    setProjects(listLocalProjects());
    setActiveProjId(created.id);
    skipNextSaveRef.current = true;
    dispatch({ type: 'LOAD_DOCUMENT', document: created.document });
    setSaveStatus({ label: 'Saved locally', tone: 'saved' });
    setProjectsOpen(false);
    showToast(`Created "${created.name}".`);
  };

  const handleDuplicateProject = async (projectId) => {
    if (user) {
      try {
        const res = await projectsApi.duplicate(projectId);
        setProjects((prev) => [res.project, ...prev]);
        showToast(`Duplicated as "${res.project.name}".`);
      } catch (err) {
        showToast(err.message, 'error');
      }
      return;
    }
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
      message: `Are you sure you want to permanently delete "${target.name}"?`,
      confirmLabel: 'Delete Project',
      danger: true,
      onConfirm: async () => {
        if (user) {
          try {
            await projectsApi.remove(projectId);
            const listRes = await projectsApi.list({ sort: 'updated_desc', limit: 30 });
            let nextList = listRes.items || [];
            if (nextList.length === 0) {
              const fallback = await projectsApi.create({
                name: 'Untitled Design',
                documentData: createEmptyDocument('Untitled Design'),
              });
              nextList = [fallback.project];
            }
            setProjects(nextList);
            if (projectId === activeProjectId) {
              const nextActive = nextList[0];
              setActiveProjId(nextActive.id);
              setActiveRevision(nextActive.revision || 1);
              skipNextSaveRef.current = true;
              dispatch({ type: 'LOAD_DOCUMENT', document: nextActive.document_data });
              loadCloudVersions(nextActive.id);
            }
            setConfirmState(null);
            showToast(`Deleted "${target.name}".`);
          } catch (err) {
            setConfirmState(null);
            showToast(err.message, 'error');
          }
          return;
        }

        deleteLocalProject(projectId);
        let nextList = listLocalProjects();
        if (nextList.length === 0) {
          nextList = [ensureInitialLocalProject()];
        }
        setProjects(nextList);
        if (projectId === activeProjectId) {
          const nextActive = nextList[0];
          setActiveProjectId(nextActive.id);
          setActiveProjId(nextActive.id);
          skipNextSaveRef.current = true;
          dispatch({ type: 'LOAD_DOCUMENT', document: nextActive.document });
        }
        setConfirmState(null);
        showToast(`Deleted "${target.name}".`);
      },
    });
  };

  const handleCreateSnapshot = async (label) => {
    if (!user) return;
    try {
      await versionsApi.createSnapshot(activeProjectId, label);
      await loadCloudVersions(activeProjectId);
      showToast('Saved version snapshot.');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleInspectVersion = async (versionId) => {
    if (!user) return;
    try {
      const res = await versionsApi.get(activeProjectId, versionId);
      setInspectedVersion(res.version);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleRestoreVersion = (version) => {
    setConfirmState({
      title: `Restore Version v${version.version_number}`,
      message:
        'An automatic backup snapshot of your current canvas will be saved before restoring this historical version.',
      confirmLabel: 'Restore Version',
      danger: false,
      onConfirm: async () => {
        try {
          const res = await versionsApi.restore(activeProjectId, version.id);
          setActiveRevision(res.project.revision);
          skipNextSaveRef.current = true;
          dispatch({ type: 'LOAD_DOCUMENT', document: res.project.document_data });
          setInspectedVersion(null);
          await loadCloudVersions(activeProjectId);
          setConfirmState(null);
          showToast(`Restored version v${version.version_number}.`);
        } catch (err) {
          setConfirmState(null);
          showToast(err.message, 'error');
        }
      },
    });
  };

  const handleAuthenticated = async (authedUser) => {
    setUser(authedUser);
    setAuthOpen(false);
    try {
      await hydrateCloudWorkspace();
      showToast(`Signed in as ${authedUser.display_name || authedUser.email}.`);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleLoggedOut = () => {
    setUser(null);
    setVersions([]);
    setInspectedVersion(null);
    setAuthOpen(false);
    const localProj = ensureInitialLocalProject();
    setProjects(listLocalProjects());
    setActiveProjId(localProj.id);
    skipNextSaveRef.current = true;
    dispatch({ type: 'LOAD_DOCUMENT', document: localProj.document });
    setSaveStatus({ label: 'Saved locally', tone: 'saved' });
    showToast('Signed out. Switched to local browser workspace.');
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
        user={user}
        onOpenAuth={() => setAuthOpen(true)}
        onRetrySave={() => performSave(state.present, activeProjectId, Boolean(user))}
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
          extraTabs={[
            {
              id: 'history',
              label: 'History',
              render: () => (
                <VersionHistoryPanel
                  isCloudProject={Boolean(user)}
                  versions={versions}
                  loading={versionsLoading}
                  inspectedVersion={inspectedVersion}
                  onCreateSnapshot={handleCreateSnapshot}
                  onInspectVersion={handleInspectVersion}
                  onRestoreVersion={handleRestoreVersion}
                  onRefresh={() => loadCloudVersions(activeProjectId)}
                />
              ),
            },
          ]}
        />
      </div>

      <ProjectsModal
        open={projectsOpen}
        projects={projects}
        activeProjectId={activeProjectId}
        isCloudMode={Boolean(user)}
        onClose={() => setProjectsOpen(false)}
        onSelectProject={handleSelectProject}
        onCreateProject={handleCreateProject}
        onDuplicateProject={handleDuplicateProject}
        onDeleteProject={handleDeleteProject}
      />

      <AuthModal
        open={authOpen}
        user={user}
        onClose={() => setAuthOpen(false)}
        onAuthenticated={handleAuthenticated}
        onLoggedOut={handleLoggedOut}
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
          <button
            type="button"
            className="vf-btn vf-btn-ghost vf-btn-xs"
            style={{ color: '#fff' }}
            onClick={() => setToast(null)}
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
}
