"""Tests for NammaSpace Round 3 AI Anti-Room-Merge & Metric Calibration Pipeline."""

from __future__ import annotations

import json
from pathlib import Path

import cv2
import numpy as np
from plyfile import PlyData, PlyElement

from pipeline.core.constrained_sfm import build_constrained_match_list
from pipeline.core.metric_calibrator import calibrate_and_export_venue
from pipeline.core.room_analyzer import segment_and_detect_doubts
from pipeline.core.video_ingest import FrameEntry


def _make_textured_room_img(path: Path, base_bgr: tuple[int, int, int], seed: int) -> None:
    rng = np.random.default_rng(seed)
    img = np.zeros((144, 256, 3), dtype=np.uint8)
    img[:, :] = base_bgr
    # Add geometric door & window patterns
    cv2.rectangle(img, (40, 20), (100, 130), (60, 100, 150), -1)
    cv2.rectangle(img, (150, 30), (210, 90), (200, 220, 230), -1)
    noise = rng.integers(-6, 7, size=img.shape, dtype=np.int16)
    img = np.clip(img.astype(np.int16) + noise, 0, 255).astype(np.uint8)
    cv2.imwrite(str(path), img)


def test_room_analyzer_detects_aliasing_doubt_and_blocks_merge(tmp_path: Path) -> None:
    frames_dir = tmp_path / "frames"
    frames_dir.mkdir(parents=True)

    frames: list[FrameEntry] = []
    # Segment 1: Cream Lecture Hall A (frames 0..4)
    for i in range(5):
        p = frames_dir / f"frame_{i:05d}.jpg"
        _make_textured_room_img(p, (190, 205, 215), seed=10 + i)
        frames.append(FrameEntry(i, p.name, str(p), i * 0.5, 50.0, "pass1.mp4"))

    # Segment 2: Dark Corridor (frames 5..9)
    for i in range(5, 10):
        p = frames_dir / f"frame_{i:05d}.jpg"
        img = np.full((144, 256, 3), (30, 35, 45), dtype=np.uint8)
        cv2.line(img, (0, 72), (255, 72), (180, 180, 180), 4)
        cv2.imwrite(str(p), img)
        frames.append(FrameEntry(i, p.name, str(p), i * 0.5, 50.0, "pass1.mp4"))

    # Segment 3: Visually identical Lecture Hall B (frames 10..14)
    for i in range(10, 15):
        p = frames_dir / f"frame_{i:05d}.jpg"
        _make_textured_room_img(p, (190, 205, 215), seed=100 + i)
        frames.append(FrameEntry(i, p.name, str(p), i * 0.5, 50.0, "pass1.mp4"))

    analysis = segment_and_detect_doubts(
        frames,
        tmp_path,
        transition_drop_threshold=0.75,
        doubt_similarity_threshold=0.82,
        min_segment_frames=4,
        force_cv_fallback=True,
    )

    assert len(analysis["segments"]) == 3
    assert len(analysis["doubts"]) >= 1
    doubt = analysis["doubts"][0]
    assert {doubt["segment_a"], doubt["segment_b"]} == {"seg_01", "seg_03"}

    # Confirm user resolves doubt as different_room -> match list must forbid seg_01 <-> seg_03
    doubt["status"] = "different_room"
    stats = build_constrained_match_list(analysis, tmp_path)
    assert ("seg_01", "seg_03") in stats.blocked_segment_pairs

    match_text = Path(stats.match_list_path).read_text(encoding="utf-8")
    seg1_files = set(analysis["segments"][0]["frame_filenames"])
    seg3_files = set(analysis["segments"][2]["frame_filenames"])
    for line in match_text.splitlines():
        if not line.strip():
            continue
        a, b = line.split()
        assert not ((a in seg1_files and b in seg3_files) or (a in seg3_files and b in seg1_files))


def test_metric_calibrator_levels_floor_and_scales_exact_10x20cm(tmp_path: Path, monkeypatch) -> None:
    # Build synthetic unscaled & tilted 3DGS PLY:
    # Floor lies in XY tilted 30 deg around X, at arbitrary scale 2.5x larger than real meters
    rng = np.random.default_rng(7)
    n_floor = 600
    fx = rng.uniform(-2.0, 2.0, size=n_floor)
    fz = rng.uniform(-2.0, 2.0, size=n_floor)
    fy = np.zeros(n_floor)
    floor_pts = np.column_stack([fx, fy, fz])

    # Add interior "10x20cm" object points (unscaled = 0.25 x 0.50 units -> scale 0.4 -> 0.10 x 0.20 m)
    obj_pts = np.array([
        [0.0, 0.25, 0.0],
        [0.25, 0.25, 0.0],
        [0.0, 0.75, 0.0],
        [0.25, 0.75, 0.0],
    ])
    # Add extra wall points above floor so RANSAC knows which side is inside the room
    wx = rng.uniform(-2.0, 2.0, size=200)
    wz = np.full(200, 1.8)
    wy = rng.uniform(0.2, 2.0, size=200)
    wall_pts = np.column_stack([wx, wy, wz])

    all_pts = np.vstack([floor_pts, obj_pts, wall_pts])

    # Tilt by 25 deg around X axis
    theta = np.deg2rad(25.0)
    R_tilt = np.array([
        [1.0, 0.0, 0.0],
        [0.0, np.cos(theta), -np.sin(theta)],
        [0.0, np.sin(theta), np.cos(theta)],
    ])
    tilted_pts = all_pts @ R_tilt.T + np.array([3.0, -4.0, 2.0])

    n_total = len(tilted_pts)
    dtype = [
        ("x", "f4"), ("y", "f4"), ("z", "f4"),
        ("f_dc_0", "f4"), ("f_dc_1", "f4"), ("f_dc_2", "f4"),
        ("opacity", "f4"),
        ("scale_0", "f4"), ("scale_1", "f4"), ("scale_2", "f4"),
        ("rot_0", "f4"), ("rot_1", "f4"), ("rot_2", "f4"), ("rot_3", "f4"),
    ]
    verts = np.empty(n_total, dtype=dtype)
    verts["x"] = tilted_pts[:, 0]
    verts["y"] = tilted_pts[:, 1]
    verts["z"] = tilted_pts[:, 2]
    verts["f_dc_0"] = 0.0
    verts["f_dc_1"] = 0.0
    verts["f_dc_2"] = 0.0
    verts["opacity"] = 3.0
    verts["scale_0"] = np.log(0.02)
    verts["scale_1"] = np.log(0.02)
    verts["scale_2"] = np.log(0.02)
    verts["rot_0"] = 1.0
    verts["rot_1"] = 0.0
    verts["rot_2"] = 0.0
    verts["rot_3"] = 0.0

    ply_path = tmp_path / "tilted_scene.ply"
    PlyData([PlyElement.describe(verts, "vertex")]).write(str(ply_path))

    # Redirect VIEWER_VENUES_DIR to tmp_path so test leaves repo public/ clean
    import pipeline.core.metric_calibrator as mc
    monkeypatch.setattr(mc, "VIEWER_VENUES_DIR", tmp_path / "venues")

    # Pick the two corners corresponding to the 20cm vertical edge (0.50 unscaled -> 0.20m real)
    p1_raw = tuple(tilted_pts[n_floor + 0])
    p2_raw = tuple(tilted_pts[n_floor + 2])

    report = calibrate_and_export_venue(
        ply_path=ply_path,
        slug="test_room",
        venue_name="Test Room",
        p1=p1_raw,
        p2=p2_raw,
        real_distance_meters=0.20,
        analysis={"segments": [{"segment_id": "seg_01", "label": "Room A", "frame_filenames": ["f0.jpg"]}]},
        convert_to_ksplat=False,
    )

    assert abs(report.scale_factor - 0.4) < 1e-4
    assert report.floor_y_after == 0.0

    # Verify exported .splat coordinates match exact 10x20cm physical dimensions and Y=0 floor
    splat_path = tmp_path / "venues" / "test_room" / "model.splat"
    assert splat_path.exists()
    s_dtype = np.dtype([("pos", "<f4", 3), ("scale", "<f4", 3), ("rgba", "u1", 4), ("rot", "u1", 4)])
    s_arr = np.fromfile(str(splat_path), dtype=s_dtype)

    floor_ys = s_arr["pos"][:n_floor, 1]
    assert abs(float(np.median(floor_ys))) < 0.01

    c0 = s_arr["pos"][n_floor + 0]
    c1 = s_arr["pos"][n_floor + 1]
    c2 = s_arr["pos"][n_floor + 2]
    width_m = float(np.linalg.norm(c1 - c0))
    height_m = float(np.linalg.norm(c2 - c0))
    assert abs(width_m - 0.10) < 0.005
    assert abs(height_m - 0.20) < 0.005

    scene_json = json.loads(Path(report.scene_json_path).read_text(encoding="utf-8"))
    assert scene_json["id"] == "test_room"
    assert len(scene_json["pois"]) == 1


def test_studio_api_status_and_doubt_flow(tmp_path: Path, monkeypatch) -> None:
    from fastapi.testclient import TestClient
    import pipeline.studio.server as srv

    monkeypatch.setattr(srv, "WORKSPACE_DIR", tmp_path / "ws")
    srv.WORKSPACE_DIR.mkdir(parents=True, exist_ok=True)

    client = TestClient(srv.app)
    res_html = client.get("/")
    assert res_html.status_code == 200
    assert "NAMMASPACE" in res_html.text

    res_status = client.get("/api/system/status")
    assert res_status.status_code == 200
    data = res_status.json()
    assert data["colmap_backend"] is not None
    assert data["offline_ready"] is True
    assert data["local_vlm"]["available"] is True

    # Create sample duplicate-room image folder and run local project + analyze + doubt resolve
    img_dir = tmp_path / "sample_imgs"
    img_dir.mkdir(parents=True)
    for i in range(4):
        _make_textured_room_img(img_dir / f"a_{i:02d}.jpg", (185, 200, 210), seed=200 + i)
    for i in range(4):
        img = np.full((144, 256, 3), (25, 30, 40), dtype=np.uint8)
        cv2.line(img, (0, 72), (255, 72), (180, 180, 180), 4)
        cv2.imwrite(str(img_dir / f"b_{i:02d}.jpg"), img)
    for i in range(4):
        _make_textured_room_img(img_dir / f"c_{i:02d}.jpg", (185, 200, 210), seed=300 + i)

    r_create = client.post(
        "/api/projects/local",
        json={"name": "LHC Test Hall", "video_paths": [str(img_dir)], "fps": 2.0},
    )
    assert r_create.status_code == 200
    proj_id = r_create.json()["id"]

    # Force CV fallback during offline unit test for deterministic speed
    import pipeline.core.room_analyzer as ra
    orig_fn = srv.segment_and_detect_doubts
    monkeypatch.setattr(
        srv,
        "segment_and_detect_doubts",
        lambda *a, **kw: ra.segment_and_detect_doubts(*a, force_cv_fallback=True, **kw),
    )
    monkeypatch.setattr(ra, "get_gemini_api_key", lambda: "")

    r_an = client.post(f"/api/projects/{proj_id}/analyze?doubt_similarity_threshold=0.80")
    assert r_an.status_code == 200
    doubts = r_an.json()["analysis"]["doubts"]
    assert len(doubts) >= 1

    r_res = client.post(
        f"/api/projects/{proj_id}/doubts/{doubts[0]['doubt_id']}",
        json={"status": "different_room", "label_a": "LHC-101", "label_b": "LHC-102"},
    )
    assert r_res.status_code == 200
    assert r_res.json()["doubt"]["status"] == "different_room"
    assert len(r_res.json()["constraints"]["blocked_segment_pairs"]) >= 1

    # Also verify 100% offline clarification schema & scale answer injection
    questions = r_an.json()["analysis"]["clarification_questions"]
    scale_q = next(q for q in questions if q["category"] == "scale_ambiguity")
    r_clar = client.post(
        f"/api/projects/{proj_id}/clarify/{scale_q['question_id']}",
        json={"numeric_value": 90.0, "unit": "cm", "notes": "Door width"},
    )
    assert r_clar.status_code == 200
    assert r_clar.json()["question"]["status"] == "resolved"
    assert r_clar.json()["spatial_graph"]["scale_constraints"][0]["meters"] == 0.9


def test_local_vlm_offline_hazards_and_context_injection(tmp_path: Path) -> None:
    from pipeline.core.local_vlm import inspect_frame_visual_hazards, inject_clarification_answer

    # Bright glare image -> triggers reflective_surface hazard offline
    glare_img = tmp_path / "glare.jpg"
    img = np.full((120, 160, 3), (252, 252, 252), dtype=np.uint8)
    cv2.imwrite(str(glare_img), img)
    haz = inspect_frame_visual_hazards(glare_img)
    assert "reflective_surface" in haz["hazards"]

    # Inject doorway clarification into spatial graph
    analysis = {
        "clarification_questions": [
            {"question_id": "q_door", "category": "doorway_connection", "segment_a": "seg_01", "segment_b": "seg_02", "status": "pending"}
        ],
        "spatial_graph": {"nodes": [], "edges": [], "blocked_pairs": [], "scale_constraints": []},
    }
    res = inject_clarification_answer(analysis, "q_door", {"choice_id": "confirm_connected", "notes": "Main hall link"})
    assert res["status"] == "resolved"
    assert analysis["spatial_graph"]["edges"][0]["type"] == "confirm_connected"


def test_brush_cli_detection_and_command_builder(tmp_path: Path) -> None:
    from pipeline.core.brush_bridge import build_brush_command, get_brush_cli_path

    cli = get_brush_cli_path()
    assert cli is not None and Path(cli).exists()

    bundle_dir = tmp_path / "postshot_import_bundle"
    out_ply = tmp_path / "out" / "scene_raw.ply"
    cmd = build_brush_command(
        cli=cli,
        bundle_dir=bundle_dir,
        export_ply=out_ply,
        max_num_splats=2500,
        train_steps_limit=50,
    )
    assert cmd[0] == cli
    assert cmd[1] == str(bundle_dir)
    assert "--total-steps" in cmd and "50000" in cmd
    assert "--max-splats" in cmd and "2500000" in cmd
    assert "--export-name" in cmd and "scene_raw.ply" in cmd


def test_scene_layout_get_and_post_updates_scene_json(tmp_path: Path, monkeypatch) -> None:
    import json
    from fastapi.testclient import TestClient
    import pipeline.studio.server as srv

    monkeypatch.setattr(srv, "WORKSPACE_DIR", tmp_path / "ws")
    monkeypatch.setattr(srv, "VIEWER_VENUES_DIR", tmp_path / "venues")
    (tmp_path / "ws" / "demo_room").mkdir(parents=True)
    (tmp_path / "ws" / "demo_room" / "project.json").write_text(
        json.dumps({"id": "demo_room", "name": "Demo"}), encoding="utf-8"
    )
    (tmp_path / "venues" / "demo_room").mkdir(parents=True)
    (tmp_path / "venues" / "demo_room" / "scene.json").write_text(
        json.dumps({"id": "demo_room", "walkableBounds": {"minX": -2, "maxX": 2, "minZ": -2, "maxZ": 2}, "obstacles": []}),
        encoding="utf-8",
    )

    client = TestClient(srv.app)
    r_get = client.get("/api/projects/demo_room/scene-layout")
    assert r_get.status_code == 200
    assert r_get.json()["walkableBounds"]["maxX"] == 2

    r_post = client.post(
        "/api/projects/demo_room/scene-layout",
        json={
            "walkableBounds": {"minX": -3.5, "maxX": 4.0, "minZ": -2.5, "maxZ": 3.0},
            "obstacles": [{"id": "manual_wall_1", "name": "Kitchen Wall", "minX": 1.2, "maxX": 1.0, "minZ": -1.0, "maxZ": 2.0, "type": "wall"}],
        },
    )
    assert r_post.status_code == 200
    assert r_post.json()["obstacle_count"] == 1
    saved = json.loads((tmp_path / "venues" / "demo_room" / "scene.json").read_text(encoding="utf-8"))
    assert saved["walkableBounds"]["maxX"] == 4.0
    assert saved["obstacles"][0]["minX"] == 1.0 and saved["obstacles"][0]["maxX"] == 1.2


def test_apriltag_detection_and_multiview_scale_recovery(tmp_path: Path) -> None:
    import pycolmap
    from pipeline.core.apriltag_scale import estimate_metric_scale_from_apriltags

    # Render a white 640x480 canvas with a known tag36h11 marker warped via exact pinhole projection
    frames_dir = tmp_path / "frames"
    sparse_dir = tmp_path / "sparse" / "0"
    frames_dir.mkdir(parents=True)
    sparse_dir.mkdir(parents=True)

    d = cv2.aruco.getPredefinedDictionary(cv2.aruco.DICT_APRILTAG_36h11)
    tag_gray = cv2.aruco.generateImageMarker(d, 0, 200)
    # 3D square of edge 0.50 raw units at z = 3.0; real tag_size = 0.20m -> exact scale_factor = 0.40
    # Add white quiet zone border around the tag so ArucoDetector detects it cleanly
    board = np.full((280, 280), 255, dtype=np.uint8)
    board[40:240, 40:240] = tag_gray
    # Map inner tag (pixels [40,240] -> 3D [-0.25, +0.25]) so outer board spans [-0.35, +0.35]
    src_quad = np.array([[0, 0], [280, 0], [280, 280], [0, 280]], dtype=np.float32)
    pts3d_board = np.array([
        [-0.35, -0.35, 3.0],
        [ 0.35, -0.35, 3.0],
        [ 0.35,  0.35, 3.0],
        [-0.35,  0.35, 3.0],
    ], dtype=np.float64)

    K = np.array([[600.0, 0.0, 320.0], [0.0, 600.0, 240.0], [0.0, 0.0, 1.0]], dtype=np.float64)
    rec = pycolmap.Reconstruction()
    cam = pycolmap.Camera(model="SIMPLE_PINHOLE", camera_id=1, width=640, height=480, params=[600.0, 320.0, 240.0])
    rec.add_camera(cam)
    rig = pycolmap.Rig(rig_id=1)
    rig.add_ref_sensor(cam.sensor_id)
    rec.add_rig(rig)

    for idx, tx in enumerate((-0.4, 0.4), start=1):
        fname = f"frame_{idx:03d}.png"
        pose = pycolmap.Rigid3d(pycolmap.Rotation3d(np.eye(3)), np.array([tx, 0.0, 0.0]))
        P = pose.matrix()
        dst_quad = []
        for X in pts3d_board:
            xc = P @ np.append(X, 1.0)
            uv = K @ (xc / xc[2])
            dst_quad.append(uv[:2])
        H = cv2.getPerspectiveTransform(src_quad, np.array(dst_quad, dtype=np.float32))
        rendered = cv2.warpPerspective(board, H, (640, 480), borderValue=255)
        cv2.imwrite(str(frames_dir / fname), rendered)

        fr = pycolmap.Frame(frame_id=idx, rig_id=1, rig_from_world=pose)
        img_obj = pycolmap.Image(image_id=idx, name=fname, camera_id=1, frame_id=idx)
        fr.add_data_id(img_obj.data_id)
        rec.add_frame(fr)
        rec.add_image(img_obj)
        rec.register_frame(idx)

    rec.write(str(sparse_dir))
    res = estimate_metric_scale_from_apriltags(sparse_dir, frames_dir, tag_size_meters=0.20)
    assert res["tags"][0]["tag_id"] == 0
    assert abs(res["raw_edge_units"] - 0.50) < 0.02
    assert abs(res["scale_factor"] - 0.40) < 0.02




