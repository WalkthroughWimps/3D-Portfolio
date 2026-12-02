import * as THREE from 'three';
import { panelViewport } from '../_7-shared-scripts/core/panel-viewport.js';

// The prop is cloned for the transition; its geometry and materials remain owned by the desk.
export function createHopletFocus({ scene, camera, controls, canvas, desk, papers, drawer, anchor, sticky, mouse, reducedMotion, isSuspended }) {
  // Keyboard controls mirror the physical controls on the model.
  const keyboardControls = document.createElement('div'); keyboardControls.className = 'docs-hoplet-keyboard'; keyboardControls.hidden = true;
  const button = document.createElement('button'); button.type = 'button'; button.textContent = 'Return Hoplet to the drawer';
  const playButton = document.createElement('button'); playButton.type = 'button'; playButton.textContent = 'Play prototype';
  const modeButton = document.createElement('button'); modeButton.type = 'button'; modeButton.textContent = 'Show nine buttons';
  keyboardControls.append(button, playButton, modeButton); document.body.append(keyboardControls);
  const messagePanel = document.createElement('label'); messagePanel.className = 'docs-hoplet-message'; messagePanel.hidden = true;
  const messageTitle = document.createElement('span'); messageTitle.textContent = 'Button message';
  const messageInput = document.createElement('input'); messageInput.type = 'text'; messageInput.value = 'HOW ARE YOU'; messageInput.maxLength = 30;
  messageInput.setAttribute('aria-label', 'Nine-button message, up to nine characters, spaces ignored');
  const messageHint = document.createElement('small'); messageHint.textContent = 'Up to 9 characters; spaces are ignored.';
  messagePanel.append(messageTitle, messageInput, messageHint); document.body.append(messagePanel);
  let state = 'desk', progress = 0, last = 0, saved, proxy, focusCenter, lift, multiplier, cameraReturn, physicalControls, pointerDown, rightDown, buttonLights, modelCopy;
  let nineValue = 0, nineTarget = 0, letterGroup;
  const letterDisplays = [];
  const ownedResources = [];
  const ease = t => { t = THREE.MathUtils.clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const stickyGroup = scene.getObjectByName('Sticky notes docs');
  const library = document.querySelector('.docs-library-panel');
  const lightColors = [0xff70ba, 0xffe14b, 0x49ef71, 0x3998ff, 0xb276ff, 0xff4949, 0xffffff, 0xff9b32, null];
  const lightNames = ['pink', 'yellow', 'green', 'blue', 'purple', 'red', 'white', 'orange', 'off'];
  const restingGlow = 0x5c5c5c, restingGlowIntensity = .18;
  // Fourteen light bars leave the characters readable without stretching them
  // to fill the button in both directions.
  const segments = {
    a: [58, 32, 198, 32], b: [207, 43, 207, 119], c: [207, 137, 207, 213], d: [58, 224, 198, 224],
    e: [49, 137, 49, 213], f: [49, 43, 49, 119], g: [59, 128, 123, 128], h: [133, 128, 197, 128],
    i: [61, 44, 119, 116], j: [195, 44, 137, 116], k: [61, 212, 119, 140], l: [195, 212, 137, 140],
    m: [128, 44, 128, 114], n: [128, 142, 128, 212]
  };
  const glyphs = {
    A:'abce fgh', B:'abcdhmn', C:'adef', D:'abcdmn', E:'adefgh', F:'aefgh', G:'acdefh', H:'bcefgh',
    I:'admn', J:'bcde', K:'efgjl', L:'def', M:'bce fij', N:'bce fil', O:'abcdef', P:'abefgh',
    Q:'abcdefl', R:'abefghl', S:'acdfgh', T:'amn', U:'bcdef', V:'efjk', W:'bcefkl', X:'ijkl',
    Y:'ij n', Z:'adjk', 0:'abcdefjk', 1:'bc', 2:'abdegh', 3:'abcdgh', 4:'bcfgh',
    5:'acdfgh', 6:'acdefgh', 7:'abc', 8:'abcdefgh', 9:'abcdfgh', '-':'gh', '_':'d'
  };
  function messageCharacters(text) { return Array.from(String(text).toUpperCase()).filter(char => !/\s/u.test(char)).slice(0, 9); }
  function paintLetter(display, value) {
    const { context: ctx, texture, face } = display;
    face.userData.hopletCharacter = value;
    ctx.clearRect(0, 0, 256, 256);
    const bars = glyphs[value];
    if (bars) {
      ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = 13;
      ctx.strokeStyle = '#f5fff3'; ctx.shadowColor = '#d3ffc6'; ctx.shadowBlur = 20;
      for (const name of bars.replace(/\s/g, '')) {
        const bar = segments[name]; if (!bar) continue;
        ctx.beginPath(); ctx.moveTo(bar[0], bar[1]); ctx.lineTo(bar[2], bar[3]); ctx.stroke();
      }
    } else if (value) {
      ctx.fillStyle = '#f5fff3'; ctx.shadowColor = '#d3ffc6'; ctx.shadowBlur = 16;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = 'bold 174px sans-serif'; ctx.fillText(value, 128, 132, 170);
    }
    ctx.shadowBlur = 0; texture.needsUpdate = true;
  }
  function setNineMessage(value) {
    const characters = messageCharacters(value);
    letterDisplays.forEach((display, index) => paintLetter(display, characters[index] || ''));
  }
  function createNineLetters(model) {
    const group = new THREE.Group(); group.name = 'Hoplet nine-button letters'; group.visible = false;
    const geometry = new THREE.PlaneGeometry(.16, .16); ownedResources.push(geometry);
    for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) {
      const image = document.createElement('canvas'); image.width = image.height = 256;
      const texture = new THREE.CanvasTexture(image); texture.colorSpace = THREE.SRGBColorSpace;
      const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, opacity: .86, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
      const face = new THREE.Mesh(geometry, material); face.rotation.x = -Math.PI / 2;
      face.position.set(col * .166707, .0547, row * .166707); face.renderOrder = 4; face.raycast = () => {};
      group.add(face); letterDisplays.push({ context: image.getContext('2d'), texture, face }); ownedResources.push(texture, material);
    }
    model.add(group); setNineMessage(messageInput.value); return group;
  }
  function createButtonLights(model) {
    const source = model.getObjectByName('Hoplet_Buttons_Frame_1');
    if (!source) return null;
    model.updateWorldMatrix(true, true);
    const pieces = []; source.traverse(object => { if (object.isMesh && object.geometry.index) pieces.push(object); });
    const inverse = model.matrixWorld.clone().invert();
    const bounds = new THREE.Box3().makeEmpty(), data = [];
    for (const piece of pieces) {
      const pos = piece.geometry.getAttribute('position'), matrix = inverse.clone().multiply(piece.matrixWorld), points = [];
      for (let i = 0; i < pos.count; i++) { const point = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(matrix); points.push(point); bounds.expandByPoint(point); }
      data.push({ piece, points });
    }
    const width = bounds.max.x - bounds.min.x, depth = bounds.max.z - bounds.min.z;
    if (!width || !depth) return null;
    const tiles = Array.from({ length: 36 }, () => ({ materials: [], index: -1, motionPhase: 3, motionValue: 0, motionTarget: 0 }));
    tiles.motionMeshes = [];
    for (const { piece, points } of data) {
      const indices = piece.geometry.index, buckets = Array.from({ length: 36 }, () => []);
      for (let i = 0; i < indices.count; i += 3) {
        const a = indices.getX(i), b = indices.getX(i + 1), c = indices.getX(i + 2);
        const x = (points[a].x + points[b].x + points[c].x) / 3, z = (points[a].z + points[b].z + points[c].z) / 3;
        const col = THREE.MathUtils.clamp(Math.floor((x - bounds.min.x) / width * 6), 0, 5);
        const row = THREE.MathUtils.clamp(Math.floor((z - bounds.min.z) / depth * 6), 0, 5);
        buckets[row * 6 + col].push(a, b, c);
      }
      piece.visible = false; piece.raycast = () => {};
      buckets.forEach((bucket, tile) => {
        if (!bucket.length) return;
        const geometry = new THREE.BufferGeometry();
        for (const [name, attribute] of Object.entries(piece.geometry.attributes)) geometry.setAttribute(name, attribute);
        geometry.setIndex(bucket);
        const row = Math.floor(tile / 6), col = tile % 6;
        const assembly = Math.floor(row / 2) * 3 + Math.floor(col / 2);
        for (const [name, targets] of Object.entries(piece.geometry.morphAttributes)) geometry.morphAttributes[name] = [...targets.slice(assembly * 4, assembly * 4 + 4), ...targets.slice(36, 37)];
        geometry.morphTargetsRelative = piece.geometry.morphTargetsRelative; geometry.computeBoundingSphere();
        if (geometry.boundingSphere) geometry.boundingSphere.radius += .02;
        const material = piece.material.clone();
        material.metalness = 0; material.roughness = .96;
        if ('specularIntensity' in material) material.specularIntensity = .08;
        material.emissive = new THREE.Color(restingGlow); material.emissiveIntensity = restingGlowIntensity;
        material.normalScale?.set(.1, .1);
        const mesh = new THREE.Mesh(geometry, material); mesh.position.copy(piece.position); mesh.quaternion.copy(piece.quaternion); mesh.scale.copy(piece.scale);
        mesh.updateMorphTargets(); if (mesh.morphTargetInfluences?.length === 5) { mesh.userData.motionAssembly = assembly; tiles.motionMeshes.push(mesh); }
        mesh.userData.hopletTile = tile; mesh.name = 'Hoplet light ' + (tile + 1); piece.parent.add(mesh);
        tiles[tile].materials.push(material); ownedResources.push(geometry, material);
      });
    }
    return tiles;
  }
  function cycleLight(tile) {
    const item = buttonLights?.[tile]; if (!item || state !== 'focus') return;
    item.index = (item.index + 1) % lightColors.length;
    for (const material of item.materials) { material.emissive.setHex(lightColors[item.index] ?? restingGlow); material.emissiveIntensity = lightColors[item.index] === null ? restingGlowIntensity : .9; }
    const key = keyboardControls.querySelector('[data-hoplet-tile="' + tile + '"]');
    if (key) key.setAttribute('aria-label', 'Button ' + (tile + 1) + ': ' + lightNames[item.index] + '. Press to change color');
  }
  function motionIndex(tile) {
    const row = Math.floor(tile / 6), col = tile % 6;
    return (Math.floor(row / 2) * 3 + Math.floor(col / 2)) * 4 + (row % 2) * 2 + col % 2;
  }
  function cycleHeight(tile) {
    const item = buttonLights?.[tile]; if (!item || state !== 'focus' || nineTarget > 0 || nineValue > .001) return;
    item.motionPhase = (item.motionPhase + 1) % 4;
    item.motionTarget = [-1, 0, 1, 0][item.motionPhase];
  }
  function updateButtonMotion(dt) {
    if (!buttonLights?.motionMeshes?.length) return;
    let changed = false;
    for (const item of buttonLights) {
      const previous = item.motionValue;
      const step = reducedMotion() ? 2 : dt / 180;
      item.motionValue += THREE.MathUtils.clamp(item.motionTarget - item.motionValue, -step, step);
      changed ||= previous !== item.motionValue;
    }
    const previousNine = nineValue;
    const nineStep = reducedMotion() ? 1 : dt / 500;
    nineValue += THREE.MathUtils.clamp(nineTarget - nineValue, -nineStep, nineStep);
    changed ||= previousNine !== nineValue;
    const showLetters = state === 'focus' && nineTarget === 1 && nineValue > .98;
    if (letterGroup) letterGroup.visible = showLetters;
    messagePanel.hidden = !showLetters;
    if (!changed) return;
    for (const mesh of buttonLights.motionMeshes) {
      mesh.morphTargetInfluences[4] = nineValue;
    }
    for (const mesh of buttonLights.motionMeshes)
      for (let tile = 0; tile < 36; tile++) {
        const index = motionIndex(tile);
        if (Math.floor(index / 4) === mesh.userData.motionAssembly) mesh.morphTargetInfluences[index % 4] = buttonLights[tile].motionValue;
      }
  }
  function toggleNine() {
    if (state !== 'focus' || !buttonLights?.motionMeshes?.length) return;
    nineTarget = nineTarget ? 0 : 1;
    if (!nineTarget) { if (letterGroup) letterGroup.visible = false; messagePanel.hidden = true; }
    if (nineTarget) for (const item of buttonLights) { item.motionTarget = 0; item.motionPhase = 3; }
    modeButton.textContent = nineTarget ? 'Show 36 buttons' : 'Show nine buttons';
    physicalControls?.getObjectByName('Hoplet mode control')?.userData.updateLabel(nineTarget ? '36' : '9');
  }
  function hitTile(event) {
    const rect = canvas.getBoundingClientRect();
    const pointer = new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
    const ray = new THREE.Raycaster(); ray.setFromCamera(pointer, camera);
    const hit = ray.intersectObject(proxy, true)[0];
    return Number.isInteger(hit?.object.userData.hopletTile) ? hit.object.userData.hopletTile : null;
  }
  function onRightDown(event) {
    rightDown = state === 'focus' && event.button === 2 ? { x: event.clientX, y: event.clientY, id: event.pointerId } : null;
  }
  function onRightUp(event) {
    if (!rightDown || state !== 'focus' || event.button !== 2 || event.pointerId !== rightDown.id || Math.hypot(event.clientX - rightDown.x, event.clientY - rightDown.y) > 6) { rightDown = null; return; }
    rightDown = null;
    const tile = hitTile(event); if (tile !== null) { mouse?.cancelReset(); cycleHeight(tile); }
  }
  function onContextMenu(event) { if (state === 'focus') event.preventDefault(); }
  function makePhysicalControl(label, x, width, action) {
    const group = new THREE.Group(); group.position.set(x, .027, .49); group.userData.hopletAction = action;
    const geometry = new THREE.SphereGeometry(1, 32, 16);
    const material = new THREE.MeshStandardMaterial({ color: 0xa9d99a, roughness: .72, metalness: 0 });
    const body = new THREE.Mesh(geometry, material); body.scale.set(width / 2, .012, .045); group.add(body);
    const image = document.createElement('canvas'); image.width = 512; image.height = 160;
    const ctx = image.getContext('2d'); ctx.clearRect(0, 0, image.width, image.height);
    ctx.fillStyle = '#203c25'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const paintLabel = value => { ctx.clearRect(0, 0, image.width, image.height); ctx.font = value.length <= 2 ? 'bold 105px sans-serif' : 'bold 54px sans-serif'; ctx.fillText(value, 256, 82); }; paintLabel(label);
    const texture = new THREE.CanvasTexture(image); texture.colorSpace = THREE.SRGBColorSpace;
    group.userData.updateLabel = value => { paintLabel(value); texture.needsUpdate = true; };
    const textGeometry = new THREE.PlaneGeometry(width * .88, .065);
    const textMaterial = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, side: THREE.FrontSide });
    const text = new THREE.Mesh(textGeometry, textMaterial); text.rotation.x = -Math.PI / 2; text.position.y = .0125; group.add(text);
    ownedResources.push(geometry, material, texture, textGeometry, textMaterial);
    return group;
  }
  function createPhysicalControls(model) {
    const group = new THREE.Group(); group.name = 'Hoplet focus controls';
    group.add(makePhysicalControl('←', -.01, .085, 'back'));
    group.add(makePhysicalControl('Play prototype', .17, .24, 'play'));
    const mode = makePhysicalControl('9', .35, .085, 'mode'); mode.name = 'Hoplet mode control'; group.add(mode);
    model.add(group); group.visible = false; return group;
  }
  function onPointerDown(event) {
    pointerDown = state === 'focus' && event.button === 0 ? { x: event.clientX, y: event.clientY, id: event.pointerId } : null;
  }
  function onClick(event) {
    if (!pointerDown || state !== 'focus' || event.button !== 0 || Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y) > 6) { pointerDown = null; return; }
    pointerDown = null;
    const rect = canvas.getBoundingClientRect();
    const pointer = new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
    const ray = new THREE.Raycaster(); ray.setFromCamera(pointer, camera);
    const hit = ray.intersectObject(proxy, true)[0];
    let object = hit?.object;
    if (Number.isInteger(object?.userData.hopletTile)) { cycleLight(object.userData.hopletTile); return; }
    while (object && !object.userData.hopletAction) object = object.parent;
    if (object?.userData.hopletAction === 'back') back();
    else if (object?.userData.hopletAction === 'play') play();
    else if (object?.userData.hopletAction === 'mode') toggleNine();
  }
  function play() { if (state === 'focus') window.location.assign('../games/hoplet-prototype/index.html'); }
  function renderTransition() {
    const rise = ease(progress / .38), retreat = ease((progress - .38) / .62);
    proxy.position.copy(saved.center).addScaledVector(saved.up, lift * rise).lerp(focusCenter, retreat);
    proxy.scale.copy(saved.propScale).multiplyScalar(1 + (multiplier - 1) * retreat);
    modelCopy.position.copy(saved.modelPosition).addScaledVector(saved.modelOffset, retreat);
    proxy.quaternion.copy(saved.propQuaternion).slerp(saved.focusQuaternion, retreat);
    for (const item of saved.context) {
      item.object.visible = item.visible && retreat < .999;
      item.object.scale.copy(item.scale).multiplyScalar(1 - .92 * retreat);
      item.object.position.copy(item.position).sub(saved.pivot).multiplyScalar(1 - .92 * retreat).add(saved.pivot).addScaledVector(saved.direction, 2 * retreat);
    }
  }
  function restore() {
    if (!saved) return;
    for (const item of saved.context) { item.object.position.copy(item.position); item.object.scale.copy(item.scale); item.object.visible = item.visible; }
    anchor.visible = saved.anchorVisible; if (proxy) scene.remove(proxy); proxy = null;
    if (stickyGroup) stickyGroup.visible = saved.stickyVisible;
    if (library) library.hidden = saved.libraryHidden;
    document.body.classList.remove('docs-hoplet-focused'); keyboardControls.hidden = true; messagePanel.hidden = true;
    for (const resource of ownedResources.splice(0)) resource.dispose(); physicalControls = null; buttonLights = null; modelCopy = null; letterGroup = null; letterDisplays.length = 0; nineValue = 0; nineTarget = 0; modeButton.textContent = 'Show nine buttons';
    keyboardControls.querySelectorAll('[data-hoplet-tile]').forEach(item => item.remove());
    camera.position.copy(saved.cameraPosition); camera.up.copy(saved.cameraUp); controls.target.copy(saved.target);
    Object.assign(controls, saved.controlOptions); controls.update(); mouse?.captureDefaultPose();
    if (!isSuspended()) sticky?.resume();
    state = 'desk'; saved = null;
  }
  function enter() {
    if (state !== 'desk' || !anchor) return;
    scene.updateMatrixWorld(true); camera.updateMatrixWorld(true); mouse?.cancelReset();
    const box = new THREE.Box3().setFromObject(anchor), drawerBox = new THREE.Box3().setFromObject(drawer);
    const center = box.getCenter(new THREE.Vector3());
    const direction = camera.getWorldDirection(new THREE.Vector3());
    const distance = camera.position.distanceTo(controls.target);
    focusCenter = camera.position.clone().addScaledVector(direction, distance);
    lift = Math.max(.05, drawerBox.max.y - box.min.y + .03);
    const rect = canvas.getBoundingClientRect(), view = panelViewport(canvas);
    const nav = document.querySelector('.nav-wrap, .shared-nav-wrap')?.getBoundingClientRect();
    const available = Math.max(100, (view.right ?? rect.width) - Math.max(view.left ?? 0, (nav?.right ?? rect.left) - rect.left));
    const height = 2 * distance * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);

    const controlOptions = {}; for (const key of ['enabled', 'minDistance', 'maxDistance', 'minPolarAngle', 'maxPolarAngle']) controlOptions[key] = controls[key];
    saved = { center, direction, up: new THREE.Vector3(0, 1, 0), pivot: new THREE.Box3().setFromObject(desk).getCenter(new THREE.Vector3()),
      context: [desk, papers].map(object => ({ object, position: object.position.clone(), scale: object.scale.clone(), visible: object.visible })),
      propScale: anchor.getWorldScale(new THREE.Vector3()), anchorVisible: anchor.visible, stickyVisible: stickyGroup?.visible,
      libraryHidden: library?.hidden, cameraPosition: camera.position.clone(), cameraUp: camera.up.clone(), target: controls.target.clone(), controlOptions };
    const copy = anchor.clone(true); copy.position.copy(anchor.worldToLocal(center.clone())).negate(); copy.quaternion.identity(); copy.scale.set(1, 1, 1); modelCopy = copy; saved.modelPosition = copy.position.clone(); saved.modelOffset = new THREE.Vector3();
    copy.getObjectByName('Hoplet game click target')?.removeFromParent();
    const model = copy.children.find(child => child.getObjectByName('Cube'));
    if (model) {
      physicalControls = createPhysicalControls(model); buttonLights = createButtonLights(model); letterGroup = createNineLetters(model);
      if (buttonLights) for (let i = 0; i < 36; i++) {
        const key = document.createElement('button'); key.type = 'button'; key.dataset.hopletTile = i;
        key.setAttribute('aria-label', 'Button ' + (i + 1) + ': off. Press to change color'); key.textContent = 'Button ' + (i + 1);
        key.style.position = 'fixed'; key.style.left = '-10000px'; key.addEventListener('focus', () => { key.style.left = 'max(1rem, var(--site-nav-rail-width, 0px))'; }); key.addEventListener('blur', () => { key.style.left = '-10000px'; });
        key.addEventListener('click', () => cycleLight(i));
        key.addEventListener('contextmenu', event => { event.preventDefault(); cycleHeight(i); });
        key.title = 'Activate to change color; use the context menu key to change height'; keyboardControls.append(key);
      }
    }
    proxy = new THREE.Group(); proxy.position.copy(center); anchor.getWorldQuaternion(proxy.quaternion); proxy.scale.copy(saved.propScale); proxy.add(copy); scene.add(proxy);
    // The model's top (+Y) faces the camera and its logo end (-Z) points up.
    scene.updateMatrixWorld(true);
    saved.propQuaternion = proxy.quaternion.clone();
    const modelQuaternion = (model || copy).getWorldQuaternion(new THREE.Quaternion());
    const relativeModelQuaternion = saved.propQuaternion.clone().invert().multiply(modelQuaternion);
    const cameraQuaternion = camera.getWorldQuaternion(new THREE.Quaternion());
    saved.focusQuaternion = cameraQuaternion.clone()
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(75)))
      .multiply(relativeModelQuaternion.invert());
    // Measure the oriented model in camera space to fit both wide and narrow screens.
    proxy.quaternion.copy(saved.focusQuaternion); proxy.position.copy(focusCenter); scene.updateMatrixWorld(true);
    const cameraSpace = new THREE.Matrix4().makeRotationFromQuaternion(cameraQuaternion.clone().invert());
    const orientedBounds = new THREE.Box3().makeEmpty();
    (model || copy).traverse(object => {
      if (!object.isMesh || object.parent?.parent === physicalControls || object.parent === physicalControls) return;
      if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
      if (!object.geometry.boundingBox) return;
      const transform = cameraSpace.clone().multiply(object.matrixWorld);
      orientedBounds.union(object.geometry.boundingBox.clone().applyMatrix4(transform));
    });
    const orientedSize = orientedBounds.getSize(new THREE.Vector3());
    multiplier = THREE.MathUtils.clamp(Math.min(height * .74 / Math.max(orientedSize.y, .001), height * camera.aspect * available / rect.width * .8 / Math.max(orientedSize.x, .001)), 1.2, 40);
    // The tilted body is asymmetric around its original bounding-box center.
    // Center its projected bounds without changing the camera's orbit target.
    const orientedCenter = orientedBounds.getCenter(new THREE.Vector3());
    const focusInCamera = focusCenter.clone().applyMatrix4(cameraSpace);
    const verticalOffset = orientedCenter.y - focusInCamera.y;
    saved.modelOffset.set(0, -verticalOffset, 0).applyQuaternion(cameraQuaternion).applyQuaternion(saved.focusQuaternion.clone().invert()).divide(saved.propScale);
    // Refine against projected vertices: perspective makes a tilted body asymmetric.
    proxy.scale.copy(saved.propScale).multiplyScalar(multiplier);
    for (let pass = 0; pass < 2; pass++) {
      copy.position.copy(saved.modelPosition).add(saved.modelOffset); proxy.updateMatrixWorld(true);
      let minY = Infinity, maxY = -Infinity;
      (model || copy).traverse(object => {
        if (!object.isMesh || Number.isInteger(object.userData.hopletTile) || object.parent?.parent === physicalControls || object.parent === physicalControls) return;
        const points = object.geometry.getAttribute('position'); if (!points) return;
        const projected = new THREE.Vector3();
        for (let i = 0; i < points.count; i++) {
          projected.fromBufferAttribute(points, i).applyMatrix4(object.matrixWorld).project(camera);
          minY = Math.min(minY, projected.y); maxY = Math.max(maxY, projected.y);
        }
      });
      if (!Number.isFinite(minY) || !Number.isFinite(maxY)) break;
      const adjustment = new THREE.Vector3(0, -(minY + maxY) * .25 * height, 0).applyQuaternion(cameraQuaternion)
        .applyQuaternion(saved.focusQuaternion.clone().invert()).divide(saved.propScale).divideScalar(multiplier);
      saved.modelOffset.add(adjustment);
    }
    copy.position.copy(saved.modelPosition); proxy.scale.copy(saved.propScale);
    proxy.quaternion.copy(saved.propQuaternion); proxy.position.copy(center);
    anchor.visible = false; if (stickyGroup) stickyGroup.visible = false; sticky?.suspend(); if (library) library.hidden = true;
    document.body.classList.add('docs-hoplet-focused'); keyboardControls.hidden = false;
    controls.enabled = false; progress = 0; state = 'entering'; last = performance.now(); renderTransition();
  }
  function back() {
    messagePanel.hidden = true; if (letterGroup) letterGroup.visible = false;
    if (physicalControls) physicalControls.visible = false;
    if (state === 'entering') { state = 'returning'; last = performance.now(); }
    else if (state === 'focus') {
      mouse?.cancelReset(); controls.enabled = false;
      cameraReturn = { position: camera.position.clone(), up: camera.up.clone(), target: controls.target.clone(), elapsed: 0 };
      state = 'camera-return'; last = performance.now();
    }
  }
  function update(now) {
    if (state === 'desk') return;
    const dt = Math.min(50, Math.max(0, now - last)); last = now;
    if (state === 'focus') updateButtonMotion(dt);
    if (state === 'camera-return') {
      cameraReturn.elapsed += dt; const t = reducedMotion() ? 1 : ease(cameraReturn.elapsed / 400);
      camera.position.lerpVectors(cameraReturn.position, saved.cameraPosition, t); camera.up.lerpVectors(cameraReturn.up, saved.cameraUp, t).normalize();
      controls.target.lerpVectors(cameraReturn.target, saved.target, t); controls.update();
      if (t >= 1) state = 'returning';
    } else if (state === 'entering' || state === 'returning') {
      progress = THREE.MathUtils.clamp(progress + (state === 'entering' ? 1 : -1) * (reducedMotion() ? 1 : dt / 1300), 0, 1);
      renderTransition();
      if (state === 'entering' && progress >= 1) {
        state = 'focus'; if (physicalControls) physicalControls.visible = true; controls.target.copy(focusCenter); controls.minDistance = distanceForFocus() * .4; controls.maxDistance = distanceForFocus() * 2;
        controls.minPolarAngle = .02; controls.maxPolarAngle = Math.PI - .02; controls.enabled = true; controls.update(); mouse?.captureDefaultPose();
      } else if (state === 'returning' && progress <= 0) restore();
    }
  }
  function distanceForFocus() { return saved.cameraPosition.distanceTo(focusCenter); }
  const onKey = event => { if (event.key === 'Escape' && state !== 'desk') { event.preventDefault(); back(); } };
  button.addEventListener('click', back); playButton.addEventListener('click', play); modeButton.addEventListener('click', toggleNine);
  messageInput.addEventListener('input', () => setNineMessage(messageInput.value)); document.addEventListener('keydown', onKey);
  canvas.addEventListener('pointerdown', onPointerDown); canvas.addEventListener('click', onClick);
  canvas.addEventListener('pointerdown', onRightDown); canvas.addEventListener('pointerup', onRightUp); canvas.addEventListener('contextmenu', onContextMenu);
  return { enter, back, update, pause() { last = performance.now(); }, get active() { return state !== 'desk'; }, dispose() { restore(); document.removeEventListener('keydown', onKey); canvas.removeEventListener('pointerdown', onPointerDown); canvas.removeEventListener('click', onClick); canvas.removeEventListener('pointerdown', onRightDown); canvas.removeEventListener('pointerup', onRightUp); canvas.removeEventListener('contextmenu', onContextMenu); keyboardControls.remove(); messagePanel.remove(); } };
}
