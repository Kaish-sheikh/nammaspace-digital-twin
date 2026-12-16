let currentProjectId = null;
let previewPoints = [];
let pickedPoints = [];

const $ = (id) => document.getElementById(id);

async function api(url, opts = {}) {
  const res = await fetch(url, opts);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || res.statusText);
  }
  return res.json();
}

async function initSystemStatus() {
  const s = await api('/api/system/status');
  const setPill = (id, label, ok) => {
    const el = $(id);
    el.textContent = `${label}: ${ok ? 'Ready' : 'Missing'}`;
    el.className = `pill ${ok ? 'ok' : 'warn'}`;
  };
  setPill('pill-colmap', 'COLMAP', !!(s.colmap_backend || s.colmap_bin));
  setPill('pill-airvis', 'AirVis Studio', !!s.airvis_mcp);
  setPill('pill-ffmpeg', 'FFmpeg', !!s.ffmpeg_bin);
  const vlmEl = $('pill-vlm');
  if (vlmEl && s.local_vlm) {
    vlmEl.textContent = `Local VLM: ${s.local_vlm.provider}`;
    vlmEl.className = 'pill ok';
  }

  const projects = await api('/api/projects');
  const sel = $('existing-projects');
  for (const p of projects) {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = `${p.name} (${p.stage})`;
    sel.appendChild(opt);
  }
}

function setActiveProject(proj) {
  currentProjectId = proj.id;
  $('btn-analyze').disabled = false;
  $('btn-reconstruct').disabled = false;
  $('btn-load-preview').disabled = false;
  if ($('btn-load-layout')) $('btn-load-layout').disabled = false;
  if ($('btn-apriltag-scale')) $('btn-apriltag-scale').disabled = false;
  $('btn-calibrate').disabled = false;
  if (proj.raw_ply_path) $('ply-path').value = proj.raw_ply_path;
  if (proj.viewer_url) {
    const link = $('viewer-link');
    link.href = proj.viewer_url;
    link.classList.remove('hidden');
  }
  if (proj.analysis) renderAnalysis(proj.analysis, proj.constraints);
}

function renderAnalysis(analysis, constraints) {
  const summary = $('analysis-summary');
  summary.classList.remove('hidden');
  const bpNote = analysis.blueprint?.has_blueprint ? ` • Blueprint: ${analysis.blueprint.raw_notes}` : '';
  summary.textContent = `Extracted ${analysis.frame_count} sharp frames via ${analysis.embedder_backend} • ${analysis.segments.length} segments • ${analysis.doubts.length} similarity doubt(s).${bpNote}`;

  if (constraints) {
    $('constraints-badge').textContent = `${constraints.allowed_pairs_count ?? constraints.allowed_pairs} allowed pairs • ${(constraints.blocked_segment_pairs || []).length} blocked room merges`;
  }

  const strip = $('segments-strip');
  strip.innerHTML = '';
  for (const seg of analysis.segments || []) {
    const chip = document.createElement('div');
    chip.className = 'seg-chip';
    chip.textContent = `${seg.label} (${seg.frame_filenames.length}f)`;
    strip.appendChild(chip);
  }

  const list = $('doubts-list');
  list.innerHTML = '';
  const questions = analysis.clarification_questions || [];
  const extraQuestions = questions.filter((q) => q.category !== 'room_merge_risk');
  if ((!analysis.doubts || analysis.doubts.length === 0) && extraQuestions.length === 0) {
    list.innerHTML = '<div class="empty">Zero ambiguous cross-room similarities detected! Ready for Constrained COLMAP → AirVis Studio.</div>';
    return;
  }

  for (const d of analysis.doubts) {
    const card = document.createElement('div');
    card.className = `doubt-card ${d.status !== 'pending' ? 'resolved' : ''}`;
    card.innerHTML = `
      <div class="card-head">
        <strong>${d.label_a} ↔ ${d.label_b}</strong>
        <span class="badge">${(d.similarity_score * 100).toFixed(1)}% Similar • ${d.status.toUpperCase()}</span>
      </div>
      <p class="hint">${d.reason}</p>
      <div class="doubt-frames">
        <div class="doubt-frame">
          <label>Segment A (${d.segment_a})</label>
          <input type="text" class="lbl-a" value="${d.label_a}" />
          <img src="/api/projects/${currentProjectId}/frames/${d.frame_a}" alt="Frame A" />
        </div>
        <div class="doubt-frame">
          <label>Segment B (${d.segment_b})</label>
          <input type="text" class="lbl-b" value="${d.label_b}" />
          <img src="/api/projects/${currentProjectId}/frames/${d.frame_b}" alt="Frame B" />
        </div>
      </div>
      <div class="doubt-actions">
        <button class="btn danger btn-diff">Different Room (Block Merge in AirVis Studio)</button>
        <button class="btn emerald btn-same">Same Room (Allow Loop Closure)</button>
      </div>
    `;
    const decide = async (status) => {
      const label_a = card.querySelector('.lbl-a').value.trim();
      const label_b = card.querySelector('.lbl-b').value.trim();
      const res = await api(`/api/projects/${currentProjectId}/doubts/${d.doubt_id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, label_a, label_b }),
      });
      d.status = res.doubt.status;
      d.label_a = res.doubt.label_a;
      d.label_b = res.doubt.label_b;
      renderAnalysis(analysis, res.constraints);
    };
    card.querySelector('.btn-diff').addEventListener('click', () => decide('different_room'));
    card.querySelector('.btn-same').addEventListener('click', () => decide('same_room'));
    list.appendChild(card);
  }

  for (const q of extraQuestions) {
    const qCard = document.createElement('div');
    qCard.className = `doubt-card ${q.status === 'resolved' ? 'resolved' : ''}`;
    const thumbHtml = (q.frames || [])
      .map((f) => `<div class="doubt-frame"><img src="/api/projects/${currentProjectId}/frames/${f}" alt="${f}" /></div>`)
      .join('');
    let controlsHtml = '';
    if (q.input_type === 'number_with_unit') {
      controlsHtml = `
        <div class="row" style="margin-top:8px;">
          <input type="number" class="q-num" placeholder="e.g. 90" value="${q.answer?.numeric_value || 90}" />
          <select class="q-unit">
            <option value="cm" ${q.answer?.unit !== 'm' ? 'selected' : ''}>cm</option>
            <option value="m" ${q.answer?.unit === 'm' ? 'selected' : ''}>m</option>
          </select>
        </div>
        <button class="btn emerald q-submit-num">Save Reference Dimension</button>
      `;
    } else {
      controlsHtml = `<div class="doubt-actions">${(q.choices || [])
        .map((c) => `<button class="btn secondary q-choice" data-choice="${c.id}">${c.label}</button>`)
        .join('')}</div>`;
    }
    qCard.innerHTML = `
      <div class="card-head">
        <strong>${q.category.replace(/_/g, ' ').toUpperCase()} (${q.segment_a || 'Scene'})</strong>
        <span class="badge">${q.status.toUpperCase()}</span>
      </div>
      <p class="hint">${q.prompt}</p>
      ${thumbHtml ? `<div class="doubt-frames">${thumbHtml}</div>` : ''}
      ${controlsHtml}
    `;
    const submitClarify = async (payload) => {
      const res = await api(`/api/projects/${currentProjectId}/clarify/${q.question_id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      q.status = res.question.status;
      q.answer = res.question.answer;
      if (q.category === 'scale_ambiguity' && payload.numeric_value) {
        $('real-dist').value = payload.numeric_value;
        $('real-unit').value = payload.unit || 'cm';
      }
      renderAnalysis(analysis, res.constraints);
    };
    const numBtn = qCard.querySelector('.q-submit-num');
    if (numBtn) {
      numBtn.addEventListener('click', () =>
        submitClarify({
          numeric_value: parseFloat(qCard.querySelector('.q-num').value),
          unit: qCard.querySelector('.q-unit').value,
        })
      );
    }
    qCard.querySelectorAll('.q-choice').forEach((btn) => {
      btn.addEventListener('click', () => submitClarify({ choice_id: btn.dataset.choice }));
    });
    list.appendChild(qCard);
  }
}

$('existing-projects').addEventListener('change', async (e) => {
  if (!e.target.value) return;
  const proj = await api(`/api/projects/${e.target.value}`);
  setActiveProject(proj);
});

$('btn-create-local').addEventListener('click', async () => {
  const name = $('venue-name').value.trim() || 'Round3 Venue';
  const stripQuotes = (s) => s.trim().replace(/^["']+|["']+$/g, '');
  const video_paths = $('local-paths').value.split('\n').map(stripQuotes).filter(Boolean);
  const bpRaw = stripQuotes($('local-blueprint').value);
  const blueprint_path = bpRaw || null;
  const fps = parseFloat($('extract-fps').value) || 1.5;
  const proj = await api('/api/projects/local', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, video_paths, blueprint_path, fps }),
  });
  setActiveProject(proj);
});

$('btn-upload-project').addEventListener('click', async () => {
  const files = $('upload-videos').files;
  if (!files.length) return alert('Select at least one video or image file.');
  const fd = new FormData();
  fd.append('name', $('venue-name').value.trim() || 'Round3 Venue');
  fd.append('fps', $('extract-fps').value || '2.0');
  for (const f of files) fd.append('videos', f);
  const bp = $('upload-blueprint').files[0];
  if (bp) fd.append('blueprint', bp);
  const proj = await api('/api/projects/upload', { method: 'POST', body: fd });
  setActiveProject(proj);
});

$('btn-analyze').addEventListener('click', async () => {
  if (!currentProjectId) return;
  $('btn-analyze').disabled = true;
  $('btn-analyze').textContent = 'Analyzing (extracting frames + AI)…';
  try {
    const thresh = parseFloat($('doubt-thresh').value) || 0.84;
    const res = await api(`/api/projects/${currentProjectId}/analyze?doubt_similarity_threshold=${thresh}`, {
      method: 'POST',
    });
    renderAnalysis(res.analysis, res.constraints);
  } catch (err) {
    alert(`Analysis error: ${err.message}`);
  } finally {
    $('btn-analyze').disabled = false;
    $('btn-analyze').textContent = 'Run AI Room & Blueprint Analysis';
  }
});

$('btn-reconstruct').addEventListener('click', async () => {
  if (!currentProjectId) return;
  const body = {
    trainer_backend: $('trainer-backend') ? $('trainer-backend').value : 'brush',
    mapper_mode: $('airvis-preset').value,
    profile: 'quality',
    max_num_splats: parseInt($('ps-splats').value, 10) || 3000,
    train_steps_limit: $('ps-steps').value ? parseInt($('ps-steps').value, 10) : null,
    use_colmap: true,
  };
  const res = await api(`/api/projects/${currentProjectId}/reconstruct`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  $('job-status-badge').textContent = 'Running';
  const poll = setInterval(async () => {
    const j = await api(`/api/jobs/${res.job_id}`);
    $('job-logs').textContent = (j.logs || []).join('\n');
    $('job-logs').scrollTop = $('job-logs').scrollHeight;
    $('job-status-badge').textContent = j.status;
    if (j.status !== 'running') {
      clearInterval(poll);
      if (j.raw_ply_path) $('ply-path').value = j.raw_ply_path;
    }
  }, 1500);
});

let previewColors = [];
let previewImage = null;
let previewBounds = null;
let previewZoom = 1.0;
let previewPanX = 0.0;
let previewPanY = 0.0;
let isPanning = false;
let panStart = [0, 0];
let canvasMode = 'pick'; // 'pick' | 'wall' | 'bounds'
let layoutWalkableBounds = null;
let layoutObstacles = [];
let dragRectStart = null;
let dragRectCurrent = null;

function screenToWorldXZ(canvas, clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const cx = ((clientX - rect.left) / rect.width) * canvas.width;
  const cy = ((clientY - rect.top) / rect.height) * canvas.height;
  const { minX, minZ, baseScale, baseOffX, baseOffY } = canvas._toWorld;
  const bx = (cx - canvas.width * 0.5 - previewPanX) / previewZoom + canvas.width * 0.5;
  const by = (cy - canvas.height * 0.5 - previewPanY) / previewZoom + canvas.height * 0.5;
  return [minX + (bx - baseOffX) / baseScale, minZ + (by - baseOffY) / baseScale];
}

function drawPreviewCanvas() {
  const canvas = $('calib-canvas');
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#04060a';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (!previewPoints.length && !previewImage) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '14px sans-serif';
    ctx.fillText('No preview points found. Paste a .ply file path or run Step 3 first.', 24, canvas.height / 2);
    return;
  }

  const b = previewBounds || (() => {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [x, , z] of previewPoints) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    return { minX, maxX, minZ, maxZ, pad: 24 };
  })();

  const pad = b.pad ?? 24;
  const spanX = Math.max(b.maxX - b.minX, 0.05);
  const spanZ = Math.max(b.maxZ - b.minZ, 0.05);
  const baseScale = Math.min((canvas.width - pad * 2) / spanX, (canvas.height - pad * 2) / spanZ);
  const baseOffX = (canvas.width - spanX * baseScale) * 0.5;
  const baseOffY = (canvas.height - spanZ * baseScale) * 0.5;

  const toScreen = (x, z) => {
    const bx = baseOffX + (x - b.minX) * baseScale;
    const by = baseOffY + (z - b.minZ) * baseScale;
    return [
      (bx - canvas.width * 0.5) * previewZoom + canvas.width * 0.5 + previewPanX,
      (by - canvas.height * 0.5) * previewZoom + canvas.height * 0.5 + previewPanY,
    ];
  };

  if (previewImage && previewImage.complete) {
    ctx.save();
    ctx.translate(canvas.width * 0.5 + previewPanX, canvas.height * 0.5 + previewPanY);
    ctx.scale(previewZoom, previewZoom);
    ctx.drawImage(previewImage, -canvas.width * 0.5, -canvas.height * 0.5, canvas.width, canvas.height);
    ctx.restore();
  } else {
    for (let i = 0; i < previewPoints.length; i++) {
      const [x, , z] = previewPoints[i];
      const [sx, sy] = toScreen(x, z);
      const c = previewColors[i];
      ctx.fillStyle = c ? `rgba(${c[0]}, ${c[1]}, ${c[2]}, 0.85)` : 'rgba(59, 130, 246, 0.65)';
      ctx.fillRect(sx, sy, 2, 2);
    }
  }

  pickedPoints.forEach((pt, idx) => {
    const [sx, sy] = toScreen(pt[0], pt[2]);
    ctx.fillStyle = idx === 0 ? '#10b981' : '#f59e0b';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sx, sy, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  });
  if (pickedPoints.length === 2) {
    const [a0, a1] = toScreen(pickedPoints[0][0], pickedPoints[0][2]);
    const [b0, b1] = toScreen(pickedPoints[1][0], pickedPoints[1][2]);
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(a0, a1);
    ctx.lineTo(b0, b1);
    ctx.stroke();
  }

  // Draw 1:1 walkableBounds (green dashed) and obstacle collision boxes (red translucent)
  if (layoutWalkableBounds) {
    const [x0, z0] = toScreen(layoutWalkableBounds.minX, layoutWalkableBounds.minZ);
    const [x1, z1] = toScreen(layoutWalkableBounds.maxX, layoutWalkableBounds.maxZ);
    ctx.save();
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(Math.min(x0, x1), Math.min(z0, z1), Math.abs(x1 - x0), Math.abs(z1 - z0));
    ctx.restore();
  }
  for (const ob of layoutObstacles) {
    const [x0, z0] = toScreen(ob.minX, ob.minZ);
    const [x1, z1] = toScreen(ob.maxX, ob.maxZ);
    const isManual = String(ob.id || '').startsWith('manual_');
    ctx.fillStyle = isManual ? 'rgba(239, 68, 68, 0.45)' : 'rgba(245, 158, 11, 0.28)';
    ctx.strokeStyle = isManual ? '#ef4444' : '#f59e0b';
    ctx.lineWidth = isManual ? 2 : 1;
    ctx.fillRect(Math.min(x0, x1), Math.min(z0, z1), Math.abs(x1 - x0), Math.abs(z1 - z0));
    ctx.strokeRect(Math.min(x0, x1), Math.min(z0, z1), Math.abs(x1 - x0), Math.abs(z1 - z0));
  }
  if (dragRectStart && dragRectCurrent) {
    const [x0, z0] = toScreen(dragRectStart[0], dragRectStart[1]);
    const [x1, z1] = toScreen(dragRectCurrent[0], dragRectCurrent[1]);
    ctx.fillStyle = canvasMode === 'bounds' ? 'rgba(16, 185, 129, 0.18)' : 'rgba(239, 68, 68, 0.35)';
    ctx.strokeStyle = canvasMode === 'bounds' ? '#10b981' : '#ef4444';
    ctx.lineWidth = 2;
    ctx.fillRect(Math.min(x0, x1), Math.min(z0, z1), Math.abs(x1 - x0), Math.abs(z1 - z0));
    ctx.strokeRect(Math.min(x0, x1), Math.min(z0, z1), Math.abs(x1 - x0), Math.abs(z1 - z0));
  }
  canvas._toWorld = { minX: b.minX, minZ: b.minZ, baseScale, baseOffX, baseOffY };
}

$('btn-load-preview').addEventListener('click', async () => {
  if (!currentProjectId) return;
  canvasMode = 'pick';
  if ($('canvas-tool-mode')) $('canvas-tool-mode').value = 'pick';
  const ply = encodeURIComponent($('ply-path').value.trim());
  const data = await api(`/api/projects/${currentProjectId}/point-preview?ply_path=${ply}`);
  previewPoints = data.points || [];
  previewColors = data.colors || [];
  previewBounds = data.bounds || null;
  previewZoom = 1.0;
  previewPanX = 0.0;
  previewPanY = 0.0;
  if (data.image_data_url) {
    const img = new Image();
    img.onload = () => {
      previewImage = img;
      drawPreviewCanvas();
    };
    img.src = data.image_data_url;
  } else {
    previewImage = null;
    drawPreviewCanvas();
  }
});

$('btn-load-layout')?.addEventListener('click', async () => {
  if (!currentProjectId) return;
  const data = await api(`/api/projects/${currentProjectId}/scene-layout`);
  layoutWalkableBounds = data.walkableBounds || null;
  layoutObstacles = data.obstacles || [];
  previewBounds = data.bounds || null;
  previewPoints = [];
  previewZoom = 1.0;
  previewPanX = 0.0;
  previewPanY = 0.0;
  canvasMode = 'wall';
  if ($('canvas-tool-mode')) $('canvas-tool-mode').value = 'wall';
  $('layout-toolbar')?.classList.remove('hidden');
  if (data.image_data_url) {
    const img = new Image();
    img.onload = () => {
      previewImage = img;
      drawPreviewCanvas();
    };
    img.src = data.image_data_url;
  } else {
    previewImage = null;
    drawPreviewCanvas();
  }
});

$('canvas-tool-mode')?.addEventListener('change', (e) => {
  canvasMode = e.target.value;
});

$('btn-undo-wall')?.addEventListener('click', () => {
  if (layoutObstacles.length) {
    layoutObstacles.pop();
    drawPreviewCanvas();
  }
});

$('btn-clear-auto-obs')?.addEventListener('click', () => {
  layoutObstacles = layoutObstacles.filter((o) => !String(o.id || '').startsWith('auto_obs_'));
  drawPreviewCanvas();
});

$('btn-save-layout')?.addEventListener('click', async () => {
  if (!currentProjectId) return;
  const res = await api(`/api/projects/${currentProjectId}/scene-layout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      walkableBounds: layoutWalkableBounds,
      obstacles: layoutObstacles,
    }),
  });
  const box = $('calib-report');
  box.classList.remove('hidden');
  box.textContent = `Saved ${res.obstacle_count} collision boxes & walkableBounds to viewer/public/venues/${currentProjectId}/scene.json`;
});

$('btn-clear-points').addEventListener('click', () => {
  pickedPoints = [];
  drawPreviewCanvas();
});

$('calib-canvas').addEventListener('contextmenu', (e) => e.preventDefault());
$('calib-canvas').addEventListener('mousedown', (e) => {
  const canvas = $('calib-canvas');
  if (e.button === 2 || e.shiftKey) {
    isPanning = true;
    panStart = [e.clientX - previewPanX, e.clientY - previewPanY];
    return;
  }
  if (e.button === 0 && (canvasMode === 'wall' || canvasMode === 'bounds') && canvas._toWorld) {
    dragRectStart = screenToWorldXZ(canvas, e.clientX, e.clientY);
    dragRectCurrent = dragRectStart;
  }
});
window.addEventListener('mousemove', (e) => {
  if (isPanning) {
    previewPanX = e.clientX - panStart[0];
    previewPanY = e.clientY - panStart[1];
    drawPreviewCanvas();
    return;
  }
  if (dragRectStart) {
    dragRectCurrent = screenToWorldXZ($('calib-canvas'), e.clientX, e.clientY);
    drawPreviewCanvas();
  }
});
window.addEventListener('mouseup', () => {
  isPanning = false;
  if (dragRectStart && dragRectCurrent) {
    const minX = +Math.min(dragRectStart[0], dragRectCurrent[0]).toFixed(2);
    const maxX = +Math.max(dragRectStart[0], dragRectCurrent[0]).toFixed(2);
    const minZ = +Math.min(dragRectStart[1], dragRectCurrent[1]).toFixed(2);
    const maxZ = +Math.max(dragRectStart[1], dragRectCurrent[1]).toFixed(2);
    if (maxX - minX >= 0.05 && maxZ - minZ >= 0.05) {
      if (canvasMode === 'bounds') {
        layoutWalkableBounds = { minX, maxX, minZ, maxZ };
      } else if (canvasMode === 'wall') {
        layoutObstacles.push({
          id: `manual_wall_${Date.now()}_${layoutObstacles.length + 1}`,
          name: `Manual Wall ${layoutObstacles.length + 1}`,
          minX, maxX, minZ, maxZ,
          type: 'wall',
        });
      }
    }
    dragRectStart = null;
    dragRectCurrent = null;
    drawPreviewCanvas();
  }
});

$('calib-canvas').addEventListener('wheel', (e) => {
  e.preventDefault();
  const factor = e.deltaY < 0 ? 1.18 : 0.85;
  previewZoom = Math.min(12.0, Math.max(0.6, previewZoom * factor));
  drawPreviewCanvas();
}, { passive: false });

$('calib-canvas').addEventListener('click', (e) => {
  if (canvasMode !== 'pick' || e.shiftKey || e.button !== 0) return;
  const canvas = $('calib-canvas');
  if (!previewPoints.length || !canvas._toWorld) return;
  const [wx, wz] = screenToWorldXZ(canvas, e.clientX, e.clientY);

  // Snap to nearest point in preview cloud
  let best = previewPoints[0];
  let bestD = Infinity;
  for (const p of previewPoints) {
    const d = (p[0] - wx) ** 2 + (p[2] - wz) ** 2;
    if (d < bestD) { bestD = d; best = p; }
  }
  if (pickedPoints.length >= 2) pickedPoints = [];
  pickedPoints.push(best);
  if (pickedPoints[0]) $('p1-input').value = pickedPoints[0].join(', ');
  if (pickedPoints[1]) $('p2-input').value = pickedPoints[1].join(', ');
  drawPreviewCanvas();
});

$('btn-apriltag-scale')?.addEventListener('click', async () => {
  if (!currentProjectId) return;
  const cm = parseFloat($('apriltag-cm').value) || 20.0;
  const res = await api(`/api/projects/${currentProjectId}/apriltag-scale`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tag_size_meters: cm / 100.0 }),
  });
  $('p1-input').value = res.p1.join(', ');
  $('p2-input').value = res.p2.join(', ');
  $('real-dist').value = res.real_distance_meters;
  $('real-unit').value = 'm';
  const box = $('calib-report');
  box.classList.remove('hidden');
  box.textContent = `AprilTag ID(s) ${res.tags.map((t) => `#${t.tag_id}`).join(', ')} detected • Scale Factor: ${res.scale_factor} (ready to Level & Export)`;
});

$('btn-calibrate').addEventListener('click', async () => {
  if (!currentProjectId) return;
  const parseVec = (s) => s.split(',').map((v) => parseFloat(v.trim()));
  const p1 = parseVec($('p1-input').value);
  const p2 = parseVec($('p2-input').value);
  let realDist = parseFloat($('real-dist').value);
  if ($('real-unit').value === 'cm') realDist /= 100.0;

  const rep = await api(`/api/projects/${currentProjectId}/calibrate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      p1,
      p2,
      real_distance_meters: realDist,
      ply_path: $('ply-path').value.trim() || null,
      convert_to_ksplat: true,
    }),
  });
  const box = $('calib-report');
  box.classList.remove('hidden');
  box.textContent = `Calibrated ${rep.splat_count.toLocaleString()} splats • Scale Factor: ${rep.scale_factor} • Floor Y=0.0 (Inliers: ${(rep.floor_inlier_ratio * 100).toFixed(1)}%)`;
  const link = $('viewer-link');
  link.href = `http://localhost:5173/?venue=${currentProjectId}`;
  link.classList.remove('hidden');
});

initSystemStatus();
