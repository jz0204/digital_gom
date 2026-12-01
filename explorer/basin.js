let engine = null,
  failedGL = false,
  basinKey = "",
  camProjection = null,
  cpuDepthOrder = null,
  cutOpen = false;
const globeOrigin = [-89, 25.5];
function world(lon, lat, height = 0) {
  return [
    (lon - globeOrigin[0]) * cosRef,
    (height * state.exag) / 111195,
    globeOrigin[1] - lat,
  ];
}
const meshBounds = [-99, 18, -79, 32];
function makeBasin() {
  if (engine || failedGL) return;
  try {
    const renderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: true,
      powerPreference: "low-power",
    });
    renderer.localClippingEnabled = true;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.8));
    renderer.setClearColor(0x0c2031, 0);
    $("three").append(renderer.domElement);
    const scene = new THREE.Scene(),
      camera = new THREE.OrthographicCamera(-10, 10, 8, -8, 0.1, 150);
    const geo = new THREE.PlaneGeometry(1, 1, 220, 154),
      p = geo.attributes.position,
      uv = geo.attributes.uv;
    const elev = new Float32Array(p.count);
    for (let k = 0; k < p.count; k++) {
      const col = k % 221,
        row = Math.floor(k / 221),
        lon = lerp(meshBounds[0], meshBounds[2], col / 220),
        lat = lerp(meshBounds[3], meshBounds[1], row / 154);
      elev[k] = terrainZ(lon, lat);
      const xyz = world(lon, lat, 0);
      p.setXYZ(k, ...xyz);
      uv.setXY(
        k,
        (lon - T.bounds[0]) / (T.bounds[2] - T.bounds[0]),
        (lat - T.bounds[1]) / (T.bounds[3] - T.bounds[1]),
      );
    }
    const texture = new THREE.Texture(relief);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    const mat = new THREE.MeshLambertMaterial({
      map: texture,
      side: THREE.DoubleSide,
    });
    scene.add(new THREE.AmbientLight(0xe9f6fa, 1.55));
    const sun = new THREE.DirectionalLight(0xfff4da, 1.35);
    sun.position.set(-6, 12, -8);
    scene.add(sun);
    // Side walls close the relief block below the deepest sampled seabed.
    const rim = [];
    for (let i = 0; i <= 220; i++) rim.push(i);
    for (let j = 1; j <= 154; j++) rim.push(j * 221 + 220);
    for (let i = 219; i >= 0; i--) rim.push(154 * 221 + i);
    for (let j = 153; j >= 0; j--) rim.push(j * 221);
    const wallPos = [],
      wallCol = [],
      wallIx = [];
    rim.forEach((k, i) => {
      wallPos.push(p.getX(k), 0, p.getZ(k), p.getX(k), 0, p.getZ(k));
      wallCol.push(0.13, 0.24, 0.27, 0.035, 0.09, 0.13);
      if (i) {
        const n = i * 2;
        wallIx.push(n - 2, n - 1, n, n, n - 1, n + 1);
      }
    });
    const wallGeo = new THREE.BufferGeometry();
    wallGeo.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(wallPos, 3),
    );
    wallGeo.setAttribute("color", new THREE.Float32BufferAttribute(wallCol, 3));
    wallGeo.setIndex(wallIx);
    const wallMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
    });
    const walls = new THREE.Mesh(wallGeo, wallMat);
    walls.frustumCulled = false;
    scene.add(walls);
    const ground = new THREE.Mesh(geo, mat);
    ground.frustumCulled = false;
    scene.add(ground);
    const waterGeo = geo.clone(),
      waterMat = new THREE.MeshBasicMaterial({
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
    const water = new THREE.Mesh(waterGeo, waterMat);
    water.frustumCulled = false;
    scene.add(water);
    engine = {
      renderer,
      scene,
      camera,
      geo,
      mat,
      elev,
      ground,
      water,
      waterMat,
      waterGeo,
      rim,
      wallMat,
      wallGeo,
      curtain: null,
      surfKey: "",
      lastY: -1,
      cutKey: "",
    };
  } catch (e) {
    failedGL = true;
    $("three").replaceChildren();
  }
}
function curtainTexture(g, n = 150, rows = 96) {
  const c = document.createElement("canvas");
  c.width = n;
  c.height = rows;
  const ctx = c.getContext("2d"),
    im = ctx.createImageData(n, rows);
  let max = 0;
  const coords = [];
  for (let i = 0; i < n; i++) {
    const p = g.at(i / (n - 1));
    coords.push(p);
    max = Math.max(max, -terrainZ(...p) || 0);
  }
  max = Math.max(100, Math.min(5000, Math.ceil(max / 100) * 100));
  for (let x = 0; x < n; x++) {
    const p = coords[x],
      floor = -terrainZ(...p);
    for (let y = 0; y < rows; y++) {
      const z = (max * y) / (rows - 1);
      if (z > floor || floor < 0) continue;
      const v = valueZ(state.sectionField, ...p, z);
      const color = Number.isFinite(v)
        ? palette(state.sectionField, v)
        : [115, 134, 141];
      im.data.set([...color, 246], (y * n + x) * 4);
    }
  }
  ctx.putImageData(im, 0, 0);
  return { img: c, max, coords };
}
function updateBasin() {
  makeBasin();
  const w = mapW,
    h = mapH,
    span = Math.max(6.55, 11.5 / (w / h)) / state.zoom;
  const target = world(...state.center, 0),
    yaw = state.angle,
    tilt = state.pitch;
  const eye = [
    Math.sin(yaw) * Math.cos(tilt),
    Math.sin(tilt),
    Math.cos(yaw) * Math.cos(tilt),
  ];
  const right = [Math.cos(yaw), 0, -Math.sin(yaw)],
    up = [
      -Math.sin(yaw) * Math.sin(tilt),
      Math.cos(tilt),
      -Math.cos(yaw) * Math.sin(tilt),
    ];
  camProjection = { target, eye, right, up, scale: h / (2 * span) };
  if (cutOpen && state.cut.length === 2) {
    const a = world(...state.cut[0]),
      b = world(...state.cut[1]);
    let nx = b[2] - a[2],
      nz = a[0] - b[0];
    if (nx * eye[0] + nz * eye[2] > 0) {
      nx = -nx;
      nz = -nz;
    }
    camProjection.clip = [nx, nz, -nx * a[0] - nz * a[2]];
  }
  if (!engine) {
    drawCpuBasin();
    return;
  }
  const e = engine,
    cam = e.camera;
  e.renderer.setSize(w, h, false);
  cam.left = (-span * w) / h;
  cam.right = (span * w) / h;
  cam.top = span;
  cam.bottom = -span;
  cam.position.set(...target.map((a, i) => a + eye[i] * 36));
  cam.lookAt(...target);
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
  if (e.lastY !== state.exag || e.lastDepth !== state.depth) {
    for (let k = 0; k < e.elev.length; k++) {
      e.geo.attributes.position.setY(k, (e.elev[k] * state.exag) / 111195);
      e.waterGeo.attributes.position.setY(
        k,
        (-M.depth[state.depth] * state.exag) / 111195 + 0.003,
      );
    }
    const wp = e.wallGeo.attributes.position;
    e.rim.forEach((k, i) => {
      wp.setY(2 * i, (e.elev[k] * state.exag) / 111195);
      wp.setY(2 * i + 1, (-6200 * state.exag) / 111195);
    });
    wp.needsUpdate = true;
    e.geo.computeVertexNormals();
    e.geo.attributes.position.needsUpdate =
      e.waterGeo.attributes.position.needsUpdate = true;
    e.lastY = state.exag;
    e.lastDepth = state.depth;
  }
  const field = displayFieldCanvas(),
    surfaceKey = [state.field, state.depth, state.day, state.compare].join("/");
  if (surfaceKey !== e.surfKey) {
    const c = document.createElement("canvas");
    c.width = 640;
    c.height = 448;
    const g = c.getContext("2d");
    g.fillStyle = "#60b3c1";
    g.fillRect(0, 0, c.width, c.height);
    if (field) {
      g.clearRect(0, 0, c.width, c.height);
      const b = field.bounds;
      g.drawImage(
        field.img,
        ((b[0] + 99) / 20) * c.width,
        ((32 - b[3]) / 14) * c.height,
        ((b[2] - b[0]) / 20) * c.width,
        ((b[3] - b[1]) / 14) * c.height,
      );
    }
    const px = g.getImageData(0, 0, c.width, c.height);
    for (let y = 0; y < c.height; y++)
      for (let x = 0; x < c.width; x++) {
        if (
          terrainZ(
            -99 + (20 * x) / (c.width - 1),
            32 - (14 * y) / (c.height - 1),
          ) >= -M.depth[state.depth]
        )
          px.data[(y * c.width + x) * 4 + 3] = 0;
      }
    g.putImageData(px, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    e.waterMat.map?.dispose();
    e.waterMat.map = tex;
    e.waterMat.needsUpdate = true;
    const uv = e.waterGeo.attributes.uv;
    for (let k = 0; k < uv.count; k++)
      uv.setXY(k, (k % 221) / 220, 1 - Math.floor(k / 221) / 154);
    uv.needsUpdate = true;
    e.surfKey = surfaceKey;
  }
  e.waterMat.opacity = state.opacity;
  e.water.visible = state.opacity > 0;
  const clip = cutOpen && state.cut.length === 2;
  if (clip) {
    const p = world(...state.cut[0]),
      q = world(...state.cut[1]),
      normal = new THREE.Vector3(q[2] - p[2], 0, p[0] - q[0]).normalize();
    if (normal.x * eye[0] + normal.z * eye[2] > 0) normal.negate();
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(
      normal,
      new THREE.Vector3(...p),
    );
    e.mat.clippingPlanes =
      e.wallMat.clippingPlanes =
      e.waterMat.clippingPlanes =
        [plane];
  } else {
    e.mat.clippingPlanes =
      e.wallMat.clippingPlanes =
      e.waterMat.clippingPlanes =
        [];
  }
  const ck = JSON.stringify([
    cutOpen,
    state.cut,
    state.sectionField,
    state.day,
    state.exag,
  ]);
  if (e.cutKey !== ck) {
    if (e.curtain) {
      e.scene.remove(e.curtain);
      e.curtain.geometry.dispose();
      e.curtain.material.map.dispose();
      e.curtain.material.dispose();
      e.curtain = null;
    }
    if (cutOpen) {
      const section = curtainTexture(cutGeometry()),
        xy = [],
        tex = [],
        idx = [];
      section.coords.forEach((p, i) => {
        xy.push(...world(...p, 0), ...world(...p, -section.max));
        const u = i / (section.coords.length - 1);
        tex.push(u, 1, u, 0);
        if (i) {
          const k = i * 2;
          idx.push(k - 2, k - 1, k, k, k - 1, k + 1);
        }
      });
      const geom = new THREE.BufferGeometry();
      geom.setAttribute("position", new THREE.Float32BufferAttribute(xy, 3));
      geom.setAttribute("uv", new THREE.Float32BufferAttribute(tex, 2));
      geom.setIndex(idx);
      const texture = new THREE.CanvasTexture(section.img);
      texture.colorSpace = THREE.SRGBColorSpace;
      e.curtain = new THREE.Mesh(
        geom,
        new THREE.MeshBasicMaterial({
          map: texture,
          transparent: true,
          alphaTest: 0.1,
          side: THREE.DoubleSide,
        }),
      );
      e.scene.add(e.curtain);
    }
    e.cutKey = ck;
  }
  e.renderer.render(e.scene, cam);
}
function project3(lon, lat, height = 0) {
  const p = world(lon, lat, height),
    c = camProjection,
    d = p.map((a, i) => a - c.target[i]),
    dot = (v) => v.reduce((sum, a, i) => sum + a * d[i], 0);
  return [
    mapW / 2 + c.scale * dot(c.right),
    mapH / 2 - c.scale * dot(c.up),
    dot(c.eye),
  ];
}
function drawCpuBasin() {
  // Depth-sorted geographic mesh for devices without WebGL.
  const ctx = canvasSize($("map"), mapW, mapH),
    faces = [];
  for (let j = 0; j < 42; j++)
    for (let i = 0; i < 64; i++) {
      const lon = -99 + (20 * i) / 64,
        lat = 18 + (14 * j) / 42,
        pts = [
          [lon, lat],
          [lon + 20 / 64, lat],
          [lon + 20 / 64, lat + 14 / 42],
          [lon, lat + 14 / 42],
        ];
      const center = [lon + 10 / 64, lat + 7 / 42],
        z = terrainZ(...center);
      if (cutOpen && state.cut.length === 2) {
        const [a, b] = state.cut,
          side = (p) =>
            (p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0]);
        if (
          side(center) *
            side([
              state.center[0] + Math.sin(state.angle) * 50,
              state.center[1] - Math.cos(state.angle) * 50,
            ]) >
          0
        )
          continue;
      }
      const pp = pts.map((p) => project3(...p, terrainZ(...p))),
        v = valueAt(state.field, ...center),
        diff = state.compare >= 0;
      let color =
        z >= 0
          ? "#bcc5a9"
          : colors.relief[
              Math.min(3, Math.floor(limit((z + 4500) / 4500, 0, 1) * 4))
            ];
      if (
        state.field !== "relief" &&
        z < 0 &&
        Number.isFinite(v) &&
        state.opacity > 0
      ) {
        const f = diff
          ? v - valueAt(state.field, ...center, state.depth, state.compare)
          : v;
        if (Number.isFinite(f))
          color = "rgb(" + palette(state.field, f, diff) + ")";
      }
      faces.push([pp.reduce((s, p) => s + p[2], 0), pp, color]);
    }
  faces.sort((a, b) => a[0] - b[0]);
  for (const [, pts, color] of faces) {
    ctx.fillStyle = ctx.strokeStyle = color;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    pts.forEach((p, i) =>
      i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]),
    );
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  if (cutOpen) {
    const section = curtainTexture(cutGeometry(), 64, 28),
      g = section.img.getContext("2d"),
      data = g.getImageData(0, 0, 64, 28).data;
    for (let i = 0; i < 63; i++)
      for (let j = 0; j < 27; j++) {
        const ix = 4 * (j * 64 + i);
        if (data[ix + 3] === 0) continue;
        const z1 = (-j / 27) * section.max,
          z2 = (-(j + 1) / 27) * section.max,
          pts = [
            project3(...section.coords[i], z1),
            project3(...section.coords[i + 1], z1),
            project3(...section.coords[i + 1], z2),
            project3(...section.coords[i], z2),
          ];
        ctx.fillStyle = "rgb(" + [...data.slice(ix, ix + 3)] + ")";
        ctx.beginPath();
        pts.forEach((p, k) =>
          k ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]),
        );
        ctx.closePath();
        ctx.fill();
      }
  }
}

function basinVisible(lon, lat) {
  if (
    lon < meshBounds[0] ||
    lon > meshBounds[2] ||
    lat < meshBounds[1] ||
    lat > meshBounds[3]
  )
    return false;
  const c = camProjection?.clip;
  if (!c) return true;
  const p = world(lon, lat, 0);
  return c[0] * p[0] + c[1] * p[2] + c[2] >= -1e-6;
}
function terrainHit(x, y) {
  if (!engine) return null;
  const ray = new THREE.Raycaster();
  ray.setFromCamera(
    new THREE.Vector2((x / mapW) * 2 - 1, 1 - (y / mapH) * 2),
    engine.camera,
  );
  const hits = ray.intersectObject(engine.ground, false);
  for (const hit of hits) {
    const coord = [
      globeOrigin[0] + hit.point.x / cosRef,
      globeOrigin[1] - hit.point.z,
    ];
    if (basinVisible(...coord)) return coord;
  }
  return null;
}
