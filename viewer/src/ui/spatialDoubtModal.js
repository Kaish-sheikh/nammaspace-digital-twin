/**
 * AirVis Studio / NammaSpace Three.js Spatial Doubt-Resolution Modal (`Q` key)
 * Presents local VLM ambiguities (blind spots, doorway connections, scale ambiguities,
 * reflective surfaces) and injects operator answers directly into the live Three.js scene state.
 */

import { getObstacles, getRoomBoundary, getWalkableBounds, registerDynamicVenueObstacles } from '../data/obstacles.js';

/**
 * Pure state-injection helper so Three.js scene updates can be unit-tested cleanly.
 */
export function applyClarificationToSceneState(question, answer, { envKey, ENV_CONFIGS, splatViewer, onScaleChanged, onObstaclesChanged } = {}) {
  if (!question || !answer) return { applied: false };

  const updated = {
    questionId: question.question_id,
    category: question.category,
    resolved: true,
    effect: null
  };

  if (question.category === 'scale_ambiguity' && Number(answer.numeric_value) > 0) {
    const val = Number(answer.numeric_value);
    const meters = answer.unit === 'cm' ? val / 100.0 : val;
    const baselineMeters = Number(question.baselineMeters || 0) || meters;
    const ratio = meters / baselineMeters;
    const cfg = ENV_CONFIGS?.[envKey];
    if (cfg && Number.isFinite(ratio) && ratio > 0.05 && ratio < 20) {
      cfg.scale = {
        x: (cfg.scale?.x || 1) * ratio,
        y: (cfg.scale?.y || 1) * ratio,
        z: (cfg.scale?.z || 1) * ratio
      };
      if (splatViewer && splatViewer.scale) {
        splatViewer.scale.set(cfg.scale.x, cfg.scale.y, cfg.scale.z);
      }
      if (typeof onScaleChanged === 'function') onScaleChanged(cfg.scale);
    }
    updated.effect = `scale_locked_${meters.toFixed(2)}m`;
  } else if (question.category === 'doorway_connection' && answer.choice_id === 'confirm_connected') {
    const existingShell = getRoomBoundary(envKey) || { id: `${envKey}_shell`, doorways: [] };
    const doorways = [...(existingShell.doorways || [])];
    const cx = Number(answer.x ?? 0);
    const cz = Number(answer.z ?? 0);
    doorways.push({
      id: `clarified_door_${question.question_id}`,
      name: answer.notes || 'Operator-Verified Doorway',
      minX: cx - 0.65,
      maxX: cx + 0.65,
      minZ: cz - 0.65,
      maxZ: cz + 0.65,
      open: true
    });
    registerDynamicVenueObstacles(envKey, {
      obstacles: getObstacles(envKey),
      roomBoundary: { ...existingShell, doorways },
      walkableBounds: getWalkableBounds(envKey)
    });
    if (typeof onObstaclesChanged === 'function') onObstaclesChanged(envKey);
    updated.effect = 'doorway_opened';
  } else if (question.category === 'obstacle_boundary' || answer.choice_id === 'mark_boundary_wall') {
    const existingObs = [...getObstacles(envKey)];
    const cx = Number(answer.x ?? 0);
    const cz = Number(answer.z ?? 0);
    existingObs.push({
      id: `clarified_wall_${question.question_id}`,
      name: answer.notes || 'Operator-Marked Boundary',
      minX: cx - 0.35,
      maxX: cx + 0.35,
      minZ: cz - 0.35,
      maxZ: cz + 0.35,
      type: 'wall'
    });
    registerDynamicVenueObstacles(envKey, {
      obstacles: existingObs,
      roomBoundary: getRoomBoundary(envKey),
      walkableBounds: getWalkableBounds(envKey)
    });
    if (typeof onObstaclesChanged === 'function') onObstaclesChanged(envKey);
    updated.effect = 'boundary_added';
  } else {
    updated.effect = answer.choice_id || 'acknowledged';
  }

  return { applied: true, ...updated };
}

export class SpatialDoubtModal {
  constructor(getContextFn) {
    this.getContext = getContextFn;
    this.questionsByEnv = {};
    this.isOpen = false;
    this._el = null;
  }

  setQuestions(envKey, questions = []) {
    this.questionsByEnv[envKey] = Array.isArray(questions) ? questions : [];
  }

  getQuestions(envKey) {
    return this.questionsByEnv[envKey] || [];
  }

  open(envKey) {
    this.isOpen = true;
    this._render(envKey);
  }

  close() {
    this.isOpen = false;
    if (this._el) this._el.style.display = 'none';
  }

  toggle(envKey) {
    if (this.isOpen) this.close();
    else this.open(envKey);
  }

  _ensureEl() {
    if (this._el) return this._el;
    const modal = document.createElement('div');
    modal.id = 'spatial-doubt-modal';
    modal.style.cssText =
      'position:fixed;inset:0;z-index:80;background:rgba(4,6,12,0.72);backdrop-filter:blur(10px);display:none;align-items:center;justify-content:center;padding:20px;';
    document.body.appendChild(modal);
    modal.addEventListener('click', (e) => {
      if (e.target === modal) this.close();
    });
    this._el = modal;
    return modal;
  }

  _render(envKey) {
    const modal = this._ensureEl();
    const list = this.getQuestions(envKey);
    const itemsHtml = list.length
      ? list
          .map(
            (q, idx) => `
          <div style="border:1px solid rgba(255,255,255,0.12);border-radius:12px;padding:12px;margin-bottom:10px;background:rgba(15,20,32,0.9);">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
              <strong style="font-size:13px;color:#f8fafc;">${idx + 1}. ${(q.category || 'spatial_doubt').replace(/_/g, ' ').toUpperCase()}</strong>
              <span style="font-size:11px;padding:2px 8px;border-radius:999px;background:${q.status === 'resolved' ? 'rgba(16,185,129,0.2)' : 'rgba(245,158,11,0.2)'};color:${q.status === 'resolved' ? '#6ee7b7' : '#fcd34d'};">${(q.status || 'pending').toUpperCase()}</span>
            </div>
            <p style="margin:0 0 10px;font-size:12px;color:#cbd5e1;">${q.prompt}</p>
            ${
              q.input_type === 'number_with_unit'
                ? `<div style="display:flex;gap:8px;align-items:center;">
                     <input type="number" data-qnum="${q.question_id}" value="${q.answer?.numeric_value || 90}" style="width:100px;padding:6px 8px;border-radius:6px;background:#080a0f;color:#f8fafc;border:1px solid rgba(255,255,255,0.15);" />
                     <select data-qunit="${q.question_id}" style="padding:6px 8px;border-radius:6px;background:#080a0f;color:#f8fafc;border:1px solid rgba(255,255,255,0.15);">
                       <option value="cm" ${q.answer?.unit !== 'm' ? 'selected' : ''}>cm</option>
                       <option value="m" ${q.answer?.unit === 'm' ? 'selected' : ''}>m</option>
                     </select>
                     <button data-qapply="${q.question_id}" style="padding:6px 12px;border-radius:6px;border:none;background:#10b981;color:#052e16;font-weight:700;cursor:pointer;">Apply Scale</button>
                   </div>`
                : `<div style="display:flex;gap:8px;flex-wrap:wrap;">
                     ${(q.choices || [])
                       .map(
                         (c) =>
                           `<button data-qchoice="${q.question_id}:${c.id}" style="padding:6px 10px;border-radius:6px;border:1px solid rgba(255,255,255,0.18);background:rgba(59,130,246,0.18);color:#e2e8f0;font-size:12px;cursor:pointer;">${c.label}</button>`
                       )
                       .join('')}
                   </div>`
            }
          </div>`
          )
          .join('')
      : '<div style="padding:14px;color:#94a3b8;font-size:13px;">No pending AI spatial clarifications for this environment.</div>';

    modal.innerHTML = `
      <div style="width:100%;max-width:620px;max-height:82vh;overflow-y:auto;background:#0b1120;border:1px solid rgba(255,255,255,0.15);border-radius:16px;padding:20px;color:#f8fafc;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
          <div>
            <div style="font-weight:800;font-size:16px;">Local AI Spatial Clarifications</div>
            <div style="font-size:12px;color:#94a3b8;">Human-in-the-loop context injection into live Three.js scene state</div>
          </div>
          <button id="btn-close-doubts" style="background:rgba(255,255,255,0.08);border:1px solid rgba(255,255,255,0.16);color:#f8fafc;border-radius:8px;padding:6px 10px;cursor:pointer;">✕</button>
        </div>
        ${itemsHtml}
      </div>
    `;
    modal.style.display = 'flex';

    modal.querySelector('#btn-close-doubts')?.addEventListener('click', () => this.close());
    modal.querySelectorAll('[data-qapply]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const qid = btn.getAttribute('data-qapply');
        const q = list.find((x) => x.question_id === qid);
        const val = parseFloat(modal.querySelector(`[data-qnum="${qid}"]`)?.value || '0');
        const unit = modal.querySelector(`[data-qunit="${qid}"]`)?.value || 'cm';
        if (q) {
          q.status = 'resolved';
          q.answer = { numeric_value: val, unit };
          applyClarificationToSceneState(q, q.answer, this.getContext());
          this._render(envKey);
        }
      });
    });
    modal.querySelectorAll('[data-qchoice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [qid, cid] = btn.getAttribute('data-qchoice').split(':');
        const q = list.find((x) => x.question_id === qid);
        if (q) {
          const ctx = this.getContext();
          q.status = 'resolved';
          q.answer = { choice_id: cid, x: ctx.camera?.position?.x || 0, z: ctx.camera?.position?.z || 0 };
          applyClarificationToSceneState(q, q.answer, ctx);
          this._render(envKey);
        }
      });
    });
  }
}
