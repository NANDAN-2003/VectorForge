import { createEmptyDocument, generateId } from '../model/document';

const PROJECTS_KEY = 'vectorforge.local.projects.v1';
const ACTIVE_PROJECT_ID_KEY = 'vectorforge.local.activeProjectId.v1';
const DRAFT_RECOVERY_KEY = 'vectorforge.local.recoveryDraft.v1';

export function listLocalProjects() {
  try {
    const raw = localStorage.getItem(PROJECTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalProjects(projects) {
  localStorage.setItem(PROJECTS_KEY, JSON.stringify(projects));
}

export function getActiveProjectId() {
  return localStorage.getItem(ACTIVE_PROJECT_ID_KEY);
}

export function setActiveProjectId(id) {
  if (id) localStorage.setItem(ACTIVE_PROJECT_ID_KEY, id);
  else localStorage.removeItem(ACTIVE_PROJECT_ID_KEY);
}

export function ensureInitialLocalProject() {
  let projects = listLocalProjects();
  if (projects.length === 0) {
    const now = new Date().toISOString();
    const initial = {
      id: generateId('proj'),
      name: 'Untitled Design',
      document: createEmptyDocument('Untitled Design'),
      createdAt: now,
      updatedAt: now,
    };
    projects = [initial];
    writeLocalProjects(projects);
    setActiveProjectId(initial.id);
    return initial;
  }

  const activeId = getActiveProjectId();
  return projects.find((p) => p.id === activeId) || projects[0];
}

export function saveLocalProject(projectId, document) {
  const projects = listLocalProjects();
  const now = new Date().toISOString();
  const idx = projects.findIndex((p) => p.id === projectId);
  const updatedRecord = {
    id: projectId,
    name: document.name || 'Untitled Design',
    document,
    createdAt: idx >= 0 ? projects[idx].createdAt : now,
    updatedAt: now,
  };
  if (idx >= 0) {
    projects[idx] = updatedRecord;
  } else {
    projects.unshift(updatedRecord);
  }
  writeLocalProjects(projects);
  return updatedRecord;
}

export function createLocalProject(name = 'Untitled Design') {
  const now = new Date().toISOString();
  const project = {
    id: generateId('proj'),
    name,
    document: createEmptyDocument(name),
    createdAt: now,
    updatedAt: now,
  };
  const projects = [project, ...listLocalProjects()];
  writeLocalProjects(projects);
  setActiveProjectId(project.id);
  return project;
}

export function duplicateLocalProject(projectId) {
  const projects = listLocalProjects();
  const source = projects.find((p) => p.id === projectId);
  if (!source) return null;
  const now = new Date().toISOString();
  const copyName = `${source.name} (Copy)`;
  const cloneDoc = structuredClone(source.document);
  cloneDoc.name = copyName;
  const duplicated = {
    id: generateId('proj'),
    name: copyName,
    document: cloneDoc,
    createdAt: now,
    updatedAt: now,
  };
  writeLocalProjects([duplicated, ...projects]);
  return duplicated;
}

export function deleteLocalProject(projectId) {
  const remaining = listLocalProjects().filter((p) => p.id !== projectId);
  writeLocalProjects(remaining);
  if (getActiveProjectId() === projectId) {
    setActiveProjectId(remaining[0]?.id || null);
  }
  return remaining;
}

export function saveRecoveryDraft(projectId, document) {
  try {
    localStorage.setItem(
      DRAFT_RECOVERY_KEY,
      JSON.stringify({ projectId, document, savedAt: new Date().toISOString() }),
    );
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function loadRecoveryDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_RECOVERY_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function clearRecoveryDraft() {
  localStorage.removeItem(DRAFT_RECOVERY_KEY);
}
