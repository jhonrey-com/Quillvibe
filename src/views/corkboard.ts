import type { AppActions } from '../core/app-context';
import { getActiveSessionPermissions } from '../core/collab';
import {
  SCENE_STATUS_LABELS,
  addSceneToChapter,
  countWords,
  getChapterWordCount,
  moveScene,
  updateSceneInProject,
} from '../core/manuscript';
import type { SceneStatus } from '../core/types';
import { attachContextMenu } from '../ui/context-menu';
import { clearNode, el, icon, preserveScrollPositions } from '../ui/dom';

export function renderCorkboardView(container: HTMLElement, actions: AppActions): void {
  const restoreScroll = preserveScrollPositions(container, ['.bv-scroll-view']);
  clearNode(container);
  const state = actions.getState();
  const { project, activeSceneId } = state;
  const perms = getActiveSessionPermissions(project);
  const canEditProse = perms.canEditProse;
  const canExportFiles = perms.canExportFiles;

  let draggedSceneId: string | null = null;

  const wrap = el('div', { className: 'bv-scroll-view' });

  for (const part of project.parts) {
    for (const chapter of part.chapters) {
      const chapBlock = el('section', { className: 'bv-cork-chapter' });

      const addSceneBtn = el(
        'button',
        {
          className: 'bv-mini-btn',
          attrs: { type: 'button', ...(canEditProse ? {} : { disabled: true }) },
          on: {
            click: () => {
              if (!canEditProse) {
                actions.notify('Read-only collaborator role: adding scenes is restricted.');
                return;
              }
              const res = addSceneToChapter(actions.getState().project, chapter.id);
              actions.mutateProject(() => res.project);
            },
          },
        },
        icon('plus', 12),
        'Scene',
      );

      const chapHead = el(
        'div',
        { className: 'bv-cork-chapter-head' },
        el(
          'div',
          {},
          el('span', { className: 'bv-mono-tag', text: part.title.toUpperCase() }),
          el('h2', { text: chapter.title, style: { margin: '2px 0 0', fontSize: '18px', fontWeight: '600' } }),
        ),
        el(
          'div',
          { style: { display: 'flex', alignItems: 'center', gap: '10px' } },
          el('span', { className: 'bv-mono-tag', text: `${getChapterWordCount(chapter)} words` }),
          addSceneBtn,
        ),
      );

      const grid = el('div', { className: 'bv-cork-grid' });

      chapter.scenes.forEach((scene, sIdx) => {
        const words = countWords(scene.content);
        const pct = scene.wordTarget > 0 ? Math.min(100, Math.round((words / scene.wordTarget) * 100)) : 100;

        const statusSelect = el('select', {
          className: 'bv-select',
          attrs: canEditProse ? {} : { disabled: true },
          on: {
            change: () => {
              if (!canEditProse) {
                statusSelect.value = scene.status;
                actions.notify('Read-only collaborator role: scene status changes are restricted.');
                return;
              }
              const status = statusSelect.value as SceneStatus;
              actions.mutateProject((prev) => updateSceneInProject(prev, scene.id, { status }));
            },
          },
        });
        for (const [val, label] of Object.entries(SCENE_STATUS_LABELS)) {
          statusSelect.appendChild(
            el('option', { text: label, attrs: { value: val, selected: scene.status === val } }),
          );
        }

        const syn = el('textarea', {
          className: 'bv-cork-synopsis',
          attrs: {
            placeholder: 'Scene summary card…',
            ...(canEditProse ? {} : { readonly: true }),
          },
          on: {
            change: () => {
              if (!canEditProse) {
                syn.value = scene.synopsis;
                actions.notify('Read-only collaborator role: synopsis edits are restricted.');
                return;
              }
              actions.mutateProject((prev) =>
                updateSceneInProject(prev, scene.id, { synopsis: syn.value }),
              );
            },
          },
        });
        syn.value = scene.synopsis;

        const card = el(
          'article',
          {
            className: `bv-cork-card${scene.id === activeSceneId ? ' is-active' : ''}`,
            attrs: { draggable: canEditProse },
            on: {
              dragstart: (e) => {
                if (!canEditProse) {
                  e.preventDefault();
                  return;
                }
                draggedSceneId = scene.id;
                e.dataTransfer?.setData('text/plain', scene.id);
              },
              dragover: (e) => {
                if (!canEditProse || !draggedSceneId || draggedSceneId === scene.id) return;
                e.preventDefault();
                card.classList.add('is-drop-target');
              },
              dragleave: () => card.classList.remove('is-drop-target'),
              drop: (e) => {
                e.preventDefault();
                card.classList.remove('is-drop-target');
                if (!canEditProse || !draggedSceneId || draggedSceneId === scene.id) return;
                const moved = draggedSceneId;
                draggedSceneId = null;
                actions.mutateProject((prev) => moveScene(prev, moved, chapter.id, sIdx));
              },
            },
          },
          el(
            'div',
            { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' } },
            el(
              'button',
              {
                className: 'bv-fmt-btn',
                text: scene.title || 'Untitled Scene',
                tooltip: { title: 'Open Scene in Editor', short: 'Jump directly to drafting or proofreading this scene.' },
                attrs: { type: 'button' },
                style: { paddingLeft: '0', fontWeight: '600', color: 'var(--text-primary)' },
                on: { click: () => actions.selectScene(scene.id, true) },
              },
            ),
            el('span', { className: `bv-status-dot bv-status-${scene.status}` }),
          ),
          syn,
          el(
            'div',
            { style: { display: 'flex', justifyContent: 'space-between', gap: '8px', alignItems: 'center' } },
            statusSelect,
            el('span', {
              className: 'bv-mono-tag',
              text: `${words} / ${scene.wordTarget || '—'}w`,
            }),
          ),
          el(
            'div',
            { className: 'bv-progress-track' },
            el('div', { className: 'bv-progress-fill', style: { width: `${pct}%` } }),
          ),
          el('div', {
            className: 'bv-mono-tag',
            text: `${scene.pov || 'No POV'} | ${scene.timeline || 'Unplaced'}`,
          }),
        );

        grid.appendChild(card);
        attachContextMenu(card, () => [
          {
            heading: scene.title || 'Untitled Scene',
            items: [
              {
                label: 'Open in Manuscript Draft',
                icon: 'draft-sheet',
                onSelect: () => {
                  actions.setState({ editorSubMode: 'draft' }, false);
                  actions.selectScene(scene.id, true);
                },
              },
              {
                label: 'Open in Proofread Markup',
                icon: 'proofread',
                onSelect: () => {
                  actions.setState({ editorSubMode: 'proofread' }, false);
                  actions.selectScene(scene.id, true);
                },
              },
              {
                label: 'Export Scene (.qvscene)',
                icon: 'file',
                disabled: !canExportFiles,
                onSelect: () => {
                  if (!canExportFiles) {
                    actions.notify('Export permission is restricted for your collaborator role.');
                    return;
                  }
                  void actions.exportAsExtension('.qvscene', { sceneId: scene.id });
                },
              },
            ],
          },
          {
            heading: 'Scene Status',
            items: (['outline', 'draft', 'revision', 'final'] as SceneStatus[]).map((st) => ({
              label: SCENE_STATUS_LABELS[st],
              checked: scene.status === st,
              disabled: !canEditProse,
              onSelect: () => {
                if (!canEditProse) {
                  actions.notify('Read-only collaborator role: scene status changes are restricted.');
                  return;
                }
                actions.mutateProject((prev) => updateSceneInProject(prev, scene.id, { status: st }));
              },
            })),
          },
        ]);
      });

      chapBlock.append(chapHead, grid);
      wrap.appendChild(chapBlock);
    }
  }

  container.appendChild(wrap);
  restoreScroll();
}
