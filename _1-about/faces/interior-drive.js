import * as THREE from 'three';
import {getSpeakerSurface} from './speaker-response.js';
import {createNotesProjector} from './notes-projector.js';

const TAU = Math.PI * 2;
const palettes = {cyan: [0x62dcff, 0xe4aa65], amber: [0xffbd56, 0xffefbf], violet: [0xb79aff, 0xff98c5]};

/** Cube-owned interior. All resources are ours; no source mesh or transform is changed. */
export function createInteriorDrive(faces) {
  let host = null, root = null, lattice = null, rotor = null, output = null, shaft = null;
  let armature = null, gimbalX = null, gimbalZ = null, gyroscope = null;
  let magnetMount = null, magnetRotor = null, driveHub = null, clockGlass = null;
  const clockBackingMeshes = [], backingRaycaster = new THREE.Raycaster();
  let suspended = false, reduced = false, elapsed = 0, rotationElapsed = 0, motorPhase = 0, contrastGain = 1, signature = '', options = {};
  let profile = [], skillsTerminal = null, skillsRoot = null;
  const helperRoots = [];
  let projector = null, faceSettings = {}, bridgeRoot = null;
  const spiralRotors = [], bridgeTracks = [], bridgeMaterials = [], skillsFeedMaterials = [];
  const resources = new Set(), pulses = [];
  const clockTip = new THREE.Vector3(), spindleAxis = new THREE.Vector3(0, 1, 0);
  const controlArmBase = new THREE.Vector3(0, -.30, 0), smoothedMagnetTip = new THREE.Vector3();
  let smoothedMagnetReady = false;
  const magnetNormal = new THREE.Vector3(), magnetWorld = new THREE.Vector3(), tangentA = new THREE.Vector3(), tangentB = new THREE.Vector3();
  const clockUp = new THREE.Vector3(), upStart = new THREE.Vector3(), upEnd = new THREE.Vector3();
  const lowA = new THREE.Vector3(), lowB = new THREE.Vector3(), hubCenter = new THREE.Vector3(), hubAxis = new THREE.Vector3();
  const inverseWorld = new THREE.Quaternion(), stabilization = new THREE.Quaternion(), gimbalAngles = new THREE.Euler(0, 0, 0, 'XZY');
  const own = resource => { resources.add(resource); return resource; };
  const metal = (color, metalness = .7) => own(new THREE.MeshStandardMaterial({color, metalness, roughness: .32, emissive: color, emissiveIntensity: .035}));
  function mesh(geometry, material, parent, name) {
    const node = new THREE.Mesh(own(geometry), material); node.name = name; parent.add(node); return node;
  }
  function ring(parent, radius, tube, material, name) {
    return mesh(new THREE.TorusGeometry(radius, tube, 8, 72), material, parent, name);
  }
  function rod(parent, a, b, radius, material, name) {
    const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b), delta = to.clone().sub(from);
    const node = mesh(new THREE.CylinderGeometry(radius, radius, delta.length(), 12), material, parent, name);
    node.position.copy(from).add(to).multiplyScalar(.5);
    node.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
    return node;
  }
  function energyMaterial(color, reverse = false, speaker = false) {
    const material = own(new THREE.ShaderMaterial({
      defines: speaker ? {SPEAKER_LATTICE: 1} : {},
      uniforms: {tint: {value: new THREE.Color(color)}, phase: {value: 0}, glow: {value: .65}, reverse: {value: reverse ? -1 : 1}, speakerDisplacement: {value: 0}, speakerNormal: {value: new THREE.Vector3(0, 0, 1)}},
      vertexShader: `varying vec2 flowUV;
        #ifdef SPEAKER_LATTICE
          attribute float speakerWeight; uniform float speakerDisplacement; uniform vec3 speakerNormal;
        #endif
        void main(){ flowUV=uv; vec3 p=position;
          #ifdef SPEAKER_LATTICE
            p+=speakerNormal*speakerDisplacement*speakerWeight;
          #endif
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0); }`,
      fragmentShader: `varying vec2 flowUV; uniform vec3 tint; uniform float phase,glow,reverse;
        void main(){ float crest=pow(.5+.5*cos(6.2831853*(flowUV.x*3.0-phase*reverse)),18.0);
          gl_FragColor=vec4(tint*(.28+glow*.55+crest*(.35+glow)),.42+glow*.25+crest*.25); }`,
      transparent: true, depthWrite: false, toneMapped: false
    }));
    pulses.push(material); return material;
  }
  function tube(parent, points, material, name, radius = .0035) {
    return mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), Math.max(24, points.length * 2), radius, 5, false), material, parent, name);
  }
  function taperedTube(parent, points, material, name) {
    const node = tube(parent, points, material, name, .0024);
    const curve = new THREE.CatmullRomCurve3(points), position = node.geometry.attributes.position;
    const center = new THREE.Vector3(), vertex = new THREE.Vector3();
    const segments = Math.max(24, points.length * 2);
    for (let row = 0; row <= segments; row++) {
      const t = row / segments, scale = .3 + .7 * THREE.MathUtils.smoothstep(t, 0, .55);
      center.copy(curve.getPointAt(t));
      for (let side = 0; side <= 5; side++) {
        const index = row * 6 + side;
        vertex.fromBufferAttribute(position, index).sub(center).multiplyScalar(scale).add(center);
        position.setXYZ(index, vertex.x, vertex.y, vertex.z);
      }
    }
    position.needsUpdate = true;
    node.geometry.computeBoundingSphere();
    return node;
  }
  function group(parent, name) {
    const node = new THREE.Group(); node.name = name; parent.add(node); return node;
  }
  function addClockGlass() {
    const space = host.layout?.space('clock');
    if (!space) return;
    clockGlass = group(space, 'Clock interior glass pane');
    // The pane sits just inside the clock backing, behind the four point markers.
    const glassMaterial = own(new THREE.MeshPhysicalMaterial({color: '#e9fbff', transparent: true,
      opacity: .045, roughness: .045, metalness: 0, clearcoat: 1, clearcoatRoughness: .08,
      depthWrite: false, side: THREE.DoubleSide}));
    const pane = mesh(new THREE.CircleGeometry(.94, 128), glassMaterial, clockGlass, 'Clock clear glass');
    pane.rotation.x = Math.PI / 2;
    pane.position.y = -.952;
    const rimMaterial = own(new THREE.MeshBasicMaterial({color: '#dbecef', transparent: true,
      opacity: .2, depthWrite: false, side: THREE.DoubleSide}));
    const rim = mesh(new THREE.TorusGeometry(.94, .002, 8, 128), rimMaterial, clockGlass, 'Clock glass edge');
    rim.rotation.x = Math.PI / 2; rim.position.y = -.952;
  }
  function gimbalTrunnions(parent, axis, inner, outer, material, name) {
    for (const sign of [-1, 1]) {
      const a = [0, 0, 0], b = [0, 0, 0]; a[axis] = sign * inner; b[axis] = sign * outer;
      rod(parent, a, b, .014, material, `${name} trunnion`);
      const bearing = ring(parent, .022, .006, material, `${name} bearing`);
      bearing.position.fromArray(b);
      bearing.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3().setComponent(axis, 1));
    }
  }
  function clampMagnetTravel(input, candidate = null) {
    const normal = input.normal?.clone().normalize() || spindleAxis.clone();
    const start = controlArmBase.clone().addScaledVector(normal, .04);
    const extension = .035;
    const baseTip = input.center.clone();
    clockTip.copy(candidate || baseTip);
    if (!candidate) {
      const armDirection = clockTip.clone().sub(start);
      if (armDirection.lengthSq() > 1e-8) clockTip.addScaledVector(armDirection.normalize(), extension);
    }

    host.cube.updateWorldMatrix(true, false);
    const faceRoot = faces.get('clock')?.runtime?.root;
    if (faceRoot) {
      upStart.set(0, 0, 0); upEnd.set(0, 0, 1);
      faceRoot.localToWorld(upStart); faceRoot.localToWorld(upEnd);
      host.cube.worldToLocal(upStart); host.cube.worldToLocal(upEnd);
      clockUp.copy(upEnd).sub(upStart).normalize();
    } else clockUp.set(0, 0, 1);
    let minimumAlongUp = -Infinity;
    if (driveHub) {
      driveHub.updateWorldMatrix(true, false);
      lowA.set(0, -.035, 0); lowB.set(0, .035, 0);
      driveHub.localToWorld(lowA); driveHub.localToWorld(lowB);
      host.cube.worldToLocal(lowA); host.cube.worldToLocal(lowB);
      hubCenter.copy(lowA).add(lowB).multiplyScalar(.5);
      hubAxis.copy(lowB).sub(lowA).normalize();
      const hubAxisUp = hubAxis.dot(clockUp);
      const hubHalfHeight = .035 * Math.abs(hubAxisUp) + .026 * Math.sqrt(Math.max(0, 1 - hubAxisUp * hubAxisUp));
      magnetNormal.copy(input.normal).normalize();
      const magnetAxisUp = magnetNormal.dot(clockUp);
      const magnetHalfHeight = .008 * Math.abs(magnetAxisUp) + .046 * Math.sqrt(Math.max(0, 1 - magnetAxisUp * magnetAxisUp));
      minimumAlongUp = hubCenter.dot(clockUp) - hubHalfHeight + magnetHalfHeight + .003;
      const currentAlongUp = clockTip.dot(clockUp);
      if (currentAlongUp < minimumAlongUp) clockTip.addScaledVector(clockUp, minimumAlongUp - currentAlongUp);
    }

    const restoreTargetAboveHub = () => {
      clockTip.copy(baseTip);
      const currentAlongUp = clockTip.dot(clockUp);
      if (currentAlongUp < minimumAlongUp) clockTip.addScaledVector(clockUp, minimumAlongUp - currentAlongUp);
    };
    const backing = faces.get('clock')?.backing;
    if (!backing) {restoreTargetAboveHub(); return;}
    if (!clockBackingMeshes.length) backing.traverse(node => {if (node.isMesh) clockBackingMeshes.push(node);});
    if (!clockBackingMeshes.length) {restoreTargetAboveHub(); return;}
    backing.updateWorldMatrix(true, true);
    magnetNormal.copy(input.normal).normalize().transformDirection(host.cube.matrixWorld);
    magnetWorld.copy(host.cube.localToWorld(clockTip.clone()));
    tangentA.set(0, 1, 0).cross(magnetNormal);
    if (tangentA.lengthSq() < 1e-8) tangentA.set(1, 0, 0).cross(magnetNormal);
    tangentA.normalize(); tangentB.crossVectors(magnetNormal, tangentA).normalize();
    const footprint = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1],
      [.707, .707], [.707, -.707], [-.707, .707], [-.707, -.707]];
    const requiredGap = (input.minimumSkinGap ?? .02) + .008;
    let correction = 0, foundSurface = false;
    for (const [u, v] of footprint) {
      const point = magnetWorld.clone().addScaledVector(tangentA, u * .046).addScaledVector(tangentB, v * .046);
      let nearest = null, nearestGap = Infinity;
      for (const sign of [1, -1]) {
        backingRaycaster.set(point.clone().addScaledVector(magnetNormal, sign * 1), magnetNormal.clone().multiplyScalar(-sign));
        const hit = backingRaycaster.intersectObjects(clockBackingMeshes, false)[0];
        if (!hit) continue;
        const gap = point.clone().sub(hit.point).dot(magnetNormal);
        if (Math.abs(gap) < nearestGap) {nearest = gap; nearestGap = Math.abs(gap);}
      }
      if (nearest === null) continue;
      foundSurface = true;
      correction = Math.max(correction, requiredGap - nearest);
    }
    if (!foundSurface) {restoreTargetAboveHub(); return;}
    if (correction > 0) clockTip.addScaledVector(input.normal, correction);
    if (minimumAlongUp > -Infinity) {
      const currentAlongUp = clockTip.dot(clockUp);
      if (currentAlongUp < minimumAlongUp) clockTip.addScaledVector(clockUp, minimumAlongUp - currentAlongUp);
    }

    const shaftStartWorld = host.cube.localToWorld(start.clone());
    const shaftEndWorld = host.cube.localToWorld(clockTip.clone());
    const shaftDirection = shaftEndWorld.clone().sub(shaftStartWorld), shaftLength = shaftDirection.length();
    if (shaftLength > 1e-6) {
      shaftDirection.normalize(); backingRaycaster.set(shaftStartWorld, shaftDirection); backingRaycaster.far = shaftLength;
      const hit = backingRaycaster.intersectObjects(clockBackingMeshes, false)[0];
      backingRaycaster.far = Infinity;
      if (hit) {
        const safeLength = Math.max(0, hit.distance - .046 - (input.minimumSkinGap ?? .02));
        const localDirection = clockTip.clone().sub(start).normalize();
        clockTip.copy(start).addScaledVector(localDirection, safeLength);
      }
    }
    if (minimumAlongUp > -Infinity) {
      const currentAlongUp = clockTip.dot(clockUp);
      if (currentAlongUp < minimumAlongUp) clockTip.addScaledVector(clockUp, minimumAlongUp - currentAlongUp);
    }
  }
  function orientGyroscope(dt = 0, immediate = false) {
    // X -> Z -> Y are actual nested pivots. Their compensation trails the
    // cube-mounted bearings, then settles to world-up after the cube stops.
    root.getWorldQuaternion(inverseWorld).invert();
    if (immediate || reduced) stabilization.copy(inverseWorld);
    else {
      stabilization.slerp(inverseWorld, 1 - Math.exp(-Math.max(0, dt) / .32));
      if (stabilization.angleTo(inverseWorld) < 1e-5) stabilization.copy(inverseWorld);
    }
    gimbalAngles.setFromQuaternion(stabilization, 'XZY');
    gimbalX.rotation.x = gimbalAngles.x;
    gimbalZ.rotation.z = gimbalAngles.z;
    gyroscope.rotation.y = gimbalAngles.y;
  }
  function surfaceProfile() {
    const samples = [], point = new THREE.Vector3();
    skillsRoot.updateWorldMatrix(true, true);
    faces.get('skills').backing?.updateWorldMatrix(true, true);
    const inverse = skillsRoot.matrixWorld.clone().invert();
    faces.get('skills').backing?.traverse(node => {
      if (!node.isMesh) return;
      const transform = new THREE.Matrix4().multiplyMatrices(inverse, node.matrixWorld);
      const position = node.geometry.attributes.position;
      for (let i = 0; i < position.count; i++) {
        point.fromBufferAttribute(position, i).applyMatrix4(transform);
        const r = Math.hypot(point.x, point.y);
        // Include the authored outer FRAME ring. Its last vertex circle is the
        // actual contact boundary, beyond the bowl's former .88 cutoff.
        if (r < 1.01 && point.z > .45) samples.push({r, z: point.z});
      }
    });
    samples.sort((a, b) => a.r - b.r);
    profile = [];
    for (const sample of samples) {
      const previous = profile.at(-1);
      if (previous && sample.r - previous.r < .003) previous.z = Math.min(previous.z, sample.z);
      else profile.push({...sample});
    }
  }
  function bowlDepth(radius) {
    const upper = profile.findIndex(point => point.r >= radius);
    if (upper < 0) return (profile.at(-1)?.z ?? .88) - .016;
    if (!upper) return profile[0].z - .016;
    const a = profile[upper - 1], b = profile[upper], t = (radius - a.r) / (b.r - a.r);
    return THREE.MathUtils.lerp(a.z, b.z, t) - .016;
  }
  function latticePoint(radius, angle, rearPull = options.rearPull ?? .025) {
    const edge = profile.at(-1) ?? {r: .88, z: .88};
    const frameBlend = THREE.MathUtils.smoothstep(radius, Math.max(.055, edge.r - .06), edge.r);
    const surfaceZ = bowlDepth(radius) + .012 * frameBlend;
    const point = new THREE.Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, surfaceZ);
    if (options.rearPullEnabled !== false) {
      const crown = new THREE.Vector3(0, 0, bowlDepth(.055));
      const towardArm = skillsSource().sub(crown).normalize();
      const extent = options.rearPullInfluence ?? .22;
      const backWeight = 1 - THREE.MathUtils.smoothstep(radius, .055, extent);
      point.addScaledVector(towardArm, rearPull * backWeight);
    }
    return point;
  }
  function skillsSource() {
    if (!skillsTerminal || !skillsRoot) return new THREE.Vector3(0, 0, .43);
    skillsTerminal.updateWorldMatrix(true, false);
    skillsRoot.updateWorldMatrix(true, false);
    return skillsRoot.worldToLocal(skillsTerminal.getWorldPosition(new THREE.Vector3()));
  }
  function clearLattice() {
    if (!lattice) return;
    const materials = new Set();
    lattice.traverse(node => {
      if (node.geometry) { node.geometry.dispose(); resources.delete(node.geometry); }
      if (node.material) materials.add(node.material);
    });
    for (const material of materials) {
      material.dispose(); resources.delete(material);
      const index = pulses.indexOf(material); if (index >= 0) pulses.splice(index, 1);
    }
    lattice.removeFromParent(); lattice = bridgeRoot = null;
    spiralRotors.length = 0; bridgeTracks.length = 0; bridgeMaterials.length = 0;
  }
  function followSpeaker(node) {
    const surface = getSpeakerSurface(faces.get('skills').backing);
    if (!surface) return;
    surface.mesh.updateWorldMatrix(true, false); skillsRoot.updateWorldMatrix(true, false);
    const toSurface = surface.mesh.matrixWorld.clone().invert().multiply(skillsRoot.matrixWorld);
    const normal = new THREE.Vector3().setComponent(surface.axis, 1).applyMatrix3(new THREE.Matrix3().setFromMatrix4(toSurface.clone().invert()));
    const position = node.geometry.attributes.position, weights = new Float32Array(position.count), point = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) weights[i] = surface.weightAt(point.fromBufferAttribute(position, i).applyMatrix4(toSurface));
    node.geometry.setAttribute('speakerWeight', new THREE.BufferAttribute(weights, 1));
    node.material.uniforms.speakerNormal.value.copy(normal);
    node.geometry.computeBoundingSphere(); node.geometry.boundingSphere.radius += .007;
    // Speakers update after the interior in the shared loop. Sampling here uses
    // the current frame's exact field, including when the backing is invisible.
    node.onBeforeRender = () => {
      node.material.uniforms.speakerDisplacement.value = surface.displacement;
      node.material.uniformsNeedUpdate = true;
    };
  }
  function rebuildLattice() {
    if (!skillsRoot) return;
    const next = JSON.stringify([options.pattern, options.strands, options.turns, options.color, options.bridgeCount, options.rearPull, options.rearPullEnabled, options.rearPullInfluence, options.rotationMode]);
    if (next === signature) return;
    signature = next; clearLattice();
    lattice = new THREE.Group(); lattice.name = 'Skills inward spheroid energy lattice'; skillsRoot.add(lattice);
    const colors = palettes[options.color] || palettes.cyan;
    const directions = options.pattern === 'ascending' ? [1] : options.pattern === 'descending' ? [-1] : [1, -1];
    const count = Math.round(options.strands ?? 9), turns = options.turns ?? 1.35;
    const beamCount = THREE.MathUtils.clamp(Math.round(options.bridgeCount ?? 4), 1, count * directions.length);
    const beamOrigins = new Map(directions.map(direction => [direction, new Set()]));
    for (let beam = 0; beam < beamCount; beam++) {
      const direction = directions[beam % directions.length];
      const ordinal = Math.floor(beam / directions.length);
      const allocated = Math.floor(beamCount / directions.length) + (beam % directions.length < beamCount % directions.length ? 1 : 0);
      beamOrigins.get(direction).add(Math.floor((ordinal + .5) * count / allocated));
    }
    const edge = profile.at(-1) ?? {r: .88, z: .88};
    const frameRadius = Math.max(.055, edge.r - .002);
    const source = skillsSource();
    bridgeRoot = group(lattice, 'Skills control-arm energy bridges');
    for (const direction of directions) {
      const color = colors[direction === 1 ? 0 : 1];
      const material = energyMaterial(color, direction < 0, true);
      const bridgeMaterial = energyMaterial(color, direction < 0, true);
      bridgeMaterials.push(bridgeMaterial);
      const strands = group(lattice, direction > 0 ? 'Ascending spiral rotation' : 'Descending spiral rotation');
      const rotorState = {group: strands, direction}; spiralRotors.push(rotorState);
      for (let strand = 0; strand < count; strand++) {
        const points = [], originAngle = strand / count * TAU;
        for (let i = 0; i <= 96; i++) {
          const t = i / 96, radius = THREE.MathUtils.lerp(.055, frameRadius, t), angle = originAngle + direction * turns * TAU * t;
          points.push(latticePoint(radius, angle, options.rearPull ?? .025));
        }
        followSpeaker(tube(strands, points, material, `${direction > 0 ? 'Ascending' : 'Descending'} spheroid strand ${strand + 1}`, .0024));
        if (!beamOrigins.get(direction).has(strand)) continue;
        const origin = points[0];
        const tangent = points[1].clone().sub(origin).normalize();
        const approach = origin.clone().addScaledVector(tangent, -.028);
        const control = source.clone().lerp(origin, .42);
        const bridge = taperedTube(bridgeRoot, [source, control, approach, origin], bridgeMaterial, `Control-arm zap to ${direction > 0 ? 'ascending' : 'descending'} origin ${strand + 1}`);
        followSpeaker(bridge);
        const weights = bridge.geometry.attributes.speakerWeight, bridgeUV = bridge.geometry.attributes.uv;
        if (weights) {
          for (let i = 0; i < weights.count; i++) weights.setX(i, weights.getX(i) * THREE.MathUtils.smoothstep(bridgeUV.getX(i), 0, 1));
          weights.needsUpdate = true;
        }
        bridge.frustumCulled = false;
        const geometry = bridge.geometry, position = geometry.attributes.position;
        bridgeTracks.push({geometry, rest: position.array.slice(), uv: geometry.attributes.uv, rotorState, restSource: source.clone()});
      }
    }
    bridgeRoot.visible = options.bridgeEnabled !== false;
    for (const track of bridgeTracks) {
      if (!track.geometry.boundingSphere) track.geometry.computeBoundingSphere();
      track.geometry.boundingSphere.radius += .06;
    }
    updateLatticeEffects();
  }
  function rotationFor(rotorState) {
    const prefix = rotorState.direction > 0 ? 'ascending' : 'descending';
    const independent = options.rotationMode === 'independent';
    const direction = independent ? options[`${prefix}RotationDirection`] : options.rotationDirection;
    const speed = independent ? options[`${prefix}RotationSpeed`] : options.rotationSpeed;
    return rotationElapsed * TAU * (Number.isFinite(speed) ? speed : .015) * (direction === 'clockwise' ? -1 : 1);
  }
  function updateLatticeEffects() {
    for (const rotorState of spiralRotors) rotorState.group.rotation.z = rotationFor(rotorState);
    if (bridgeRoot) bridgeRoot.visible = options.bridgeEnabled !== false;
    for (const bridgeMaterial of bridgeMaterials) {
      bridgeMaterial.uniforms.phase.value = elapsed * (options.bridgeSpeed ?? .8);
      bridgeMaterial.uniforms.glow.value = (options.bridgeGlow ?? .8) * contrastGain;
    }
    for (const track of bridgeTracks) {
      const sourceDelta = skillsSource().sub(track.restSource);
      const position = track.geometry.attributes.position.array, uv = track.uv.array;
      for (let i = 0; i < uv.length; i += 2) {
        const weight = THREE.MathUtils.smoothstep(uv[i], 0, 1);
        const angle = track.rotorState.group.rotation.z * weight;
        const c = Math.cos(angle), s = Math.sin(angle), offset = i / 2 * 3;
        const x = track.rest[offset], y = track.rest[offset + 1], sourceWeight = 1 - weight;
        position[offset] = x * c - y * s + sourceDelta.x * sourceWeight;
        position[offset + 1] = x * s + y * c + sourceDelta.y * sourceWeight;
        position[offset + 2] = track.rest[offset + 2] + sourceDelta.z * sourceWeight;
      }
      track.geometry.attributes.position.needsUpdate = true;
    }
  }
  function detach() {
    projector?.dispose(); projector = null;
    root?.removeFromParent();
    clockGlass?.removeFromParent();
    for (const helper of helperRoots) helper.removeFromParent();
    helperRoots.length = 0;
    for (const resource of resources) resource.dispose();
    resources.clear(); pulses.length = 0;
    host = root = lattice = rotor = output = shaft = skillsTerminal = skillsRoot = null;
    armature = gimbalX = gimbalZ = gyroscope = null;
    magnetMount = magnetRotor = driveHub = clockGlass = null; clockBackingMeshes.length = 0;
    smoothedMagnetTip.set(0, 0, 0); smoothedMagnetReady = false;
    profile = []; signature = ''; elapsed = rotationElapsed = 0; motorPhase = 0; skillsFeedMaterials.length = 0;
  }
  return {
    attach(context) {
      detach(); host = context; suspended = false;
      root = new THREE.Group(); root.name = 'Cube central clockwork and power distribution'; host.cube.add(root);
      addClockGlass();
      skillsRoot = group(host.layout.space('skills'), 'Stationary Skills interior authored space');
      const notesRoot = group(host.layout.space('notes'), 'Stationary Notes projector authored space');
      const oddRoot = group(host.layout.space('odd'), 'Stationary Odd power authored space');
      helperRoots.push(skillsRoot, notesRoot, oddRoot);
      const brass = metal(0xd3a75b), steel = metal(0x69818e), dark = metal(0x172b36, .35), silver = metal(0x99b9bf);
      const cyan = own(new THREE.MeshBasicMaterial({color: 0x6fdaec, toneMapped: false}));
      armature = group(root, 'Cube-fixed power armature');
      // The nested gimbals keep their support hoops and bearing pivots.
      for (const [axis, angle] of [['x', 0], ['x', Math.PI / 2], ['y', Math.PI / 2]]) {
        const rail = ring(armature, .343, .008, steel, 'Spherical outer bearing rail'); rail.rotation[axis] = angle;
      }
      gimbalTrunnions(armature, 0, .301, .335, brass, 'Outer X');
      gimbalX = group(root, 'Gyroscope X gimbal');
      ring(gimbalX, .301, .010, silver, 'Outer gyroscope ring').rotation.x = Math.PI / 2;
      gimbalTrunnions(gimbalX, 2, .260, .301, brass, 'Middle Z');
      gimbalZ = group(gimbalX, 'Gyroscope Z gimbal');
      ring(gimbalZ, .260, .011, brass, 'Inner gyroscope ring').rotation.y = Math.PI / 2;
      gimbalTrunnions(gimbalZ, 1, .183, .260, silver, 'Upright Y spindle');
      gyroscope = group(gimbalZ, 'World-upright gyroscope');
      rod(gyroscope, [0, -.185, 0], [0, .185, 0], .014, silver, 'Vertical gyroscope spindle');
      for (const y of [-.158, .158]) {
        const cap = mesh(new THREE.SphereGeometry(.025, 16, 12), brass, gyroscope, 'Gyroscope spindle cap');
        cap.position.y = y;
      }
      rotor = group(gyroscope, 'Gyroscope flywheel');
      ring(rotor, .171, .024, brass, 'Weighted flywheel rim').rotation.x = Math.PI / 2;
      ring(rotor, .138, .005, silver, 'Flywheel inner trim').rotation.x = Math.PI / 2;
      mesh(new THREE.CylinderGeometry(.062, .062, .046, 32), dark, rotor, 'Flywheel hub');
      for (let i = 0; i < 6; i++) {
        const angle = i / 6 * TAU;
        rod(rotor, [.056 * Math.cos(angle), 0, .056 * Math.sin(angle)], [.151 * Math.cos(angle), 0, .151 * Math.sin(angle)], .009, brass, 'Flywheel spoke');
      }
      const jewel = mesh(new THREE.SphereGeometry(.038, 20, 12), cyan, gyroscope, 'Luminous drive core'); jewel.position.y = .055;
      // The clock's existing minute input is on the tilted Y spindle. This output
      // uses that same absolute motor phase; the fast wheel represents its reduction.
      output = group(armature, 'Clock minute-input drive coupling');
      driveHub = rod(output, [0, -.035, 0], [0, .035, 0], .026, dark, 'Clock spindle hub');
      shaft = rod(armature, [0, -.26, 0], [0, -.41, 0], .014, silver, 'Clock inner magnetic drive shaft');
      magnetMount = group(armature, 'Clock magnetic generator mount'); magnetMount.position.copy(controlArmBase);
      magnetRotor = group(magnetMount, 'Clock spinning magnet');
      mesh(new THREE.CylinderGeometry(.046, .046, .008, 40), silver, magnetRotor, 'Clock interior magnet wheel');
      const poleMaterials = [metal(0xc93643, .4), metal(0x357bc4, .4)];
      for (let pole = 0; pole < 2; pole++) {
        const magnet = mesh(new THREE.CylinderGeometry(.014, .014, .004, 20), poleMaterials[pole], magnetRotor, pole ? 'Clock south pole' : 'Clock north pole');
        magnet.position.set(pole ? .025 : -.025, -.006, 0);
      }
      const bus = energyMaterial(0x62dcff);
      const feedColors = palettes[options.color] || palettes.cyan;
      skillsFeedMaterials.push(energyMaterial(feedColors[0]), energyMaterial(feedColors[1]));
      for (const [name, points] of [
        ['Skills energy feed', [[0, 0, .343], [.015, 0, .375], [.01, 0, .405], [0, 0, .43]]],
        ['About speaker signal', [[.343, 0, 0], [.375, .015, 0], [.405, .01, 0], [.43, 0, 0]]],
        ['About speaker signal', [[0, 0, -.343], [.015, 0, -.375], [.01, 0, -.405], [0, 0, -.43]]]
      ]) {
        const path = points.map(point => new THREE.Vector3(...point));
        const parent = name === 'Skills energy feed' ? skillsRoot : armature;
        tube(parent, path, dark, `${name} insulated conduit`, .012);
        if (name === 'Skills energy feed') {
          for (let color = 0; color < 2; color++)
            tube(parent, path.map(point => point.clone().add(new THREE.Vector3(.015, color ? -.005 : .005, 0))), skillsFeedMaterials[color], `${name} ${color ? 'secondary' : 'primary'} spiral color`, .0035);
        } else tube(parent, path.map(point => point.clone().add(new THREE.Vector3(0, .013, 0))), bus, name, .0035);
        const socket = mesh(new THREE.SphereGeometry(.024, 16, 12), silver, parent, `${name} rotary socket`); socket.position.copy(path[0]);
        const union = ring(parent, .026, .005, brass, `${name} swivel union`); union.position.copy(path[0]);
        union.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), path[0].clone().normalize());
        const terminal = mesh(new THREE.SphereGeometry(.022, 16, 12), brass, parent, `${name} terminal`); terminal.position.copy(path.at(-1));
        terminal.userData.powerTerminal = true;
        if (name === 'Skills energy feed') skillsTerminal = terminal;
        const pickup = ring(parent, .033, .0035, brass, `${name} contactless pickup`); pickup.position.copy(path.at(-1)); pickup.quaternion.copy(union.quaternion);
      }
      rod(oddRoot, [0, .343, 0], [0, .40, 0], .016, silver, 'Odd rotary power control arm');
      const oddCoupling = ring(oddRoot, .032, .007, brass, 'Odd fixed rotary coupling'); oddCoupling.rotation.x = Math.PI/2; oddCoupling.position.y = .40;
      projector = createNotesProjector(notesRoot, faces.get('notes')); projector.applySettings({about:faceSettings});
      orientGyroscope(0, true); surfaceProfile(); rebuildLattice();
    },
    update(dt) {
      if (!host || suspended) return;
      orientGyroscope(dt);
      projector?.update();
      const clock = faces.get('clock')?.runtime, clockState = clock?.state;
      const paused = reduced || clockState?.paused || !clockState?.ready;
      if (!paused) {
        // The clock supplies the phase, so its pause/reduced-motion behavior also
        // holds the central drive. Wrapped input still closes every geared turn.
        const phase = clockState.motorAngle ?? clockState.angles?.[6] ?? 0;
        rotor.rotation.y = phase * 3600;
        motorPhase = phase;
      }
      if (!reduced && !faces.get('skills')?.assembly?.userReducedMotion && !clockState?.paused) {
        const step = Math.min(.05, Math.max(0, dt)); elapsed += step * (options.speed ?? .24); rotationElapsed += step;
      }
      for (const material of pulses) {
        material.uniforms.phase.value = elapsed;
        material.uniforms.glow.value = (options.glow ?? .65) * contrastGain;
      }
      updateLatticeEffects();
      const input = clock?.magneticDriveTarget;
      if (clock?.root && input) {
        const normal = input.normal?.clone().normalize() || spindleAxis.clone();
        const start = controlArmBase.clone().addScaledVector(normal, .04);
        const targetTip = input.center.clone(), armDirection = targetTip.clone().sub(start);
        if (armDirection.lengthSq() > 1e-8) targetTip.addScaledVector(armDirection.normalize(), .035);
        const alpha = reduced ? 1 : 1 - Math.exp(-Math.max(0, dt) / .12);
        if (!smoothedMagnetReady) {smoothedMagnetTip.copy(targetTip); smoothedMagnetReady = true;}
        else smoothedMagnetTip.lerp(targetTip, alpha);
        output.position.copy(controlArmBase);
        output.quaternion.copy(input.quaternion || new THREE.Quaternion().setFromUnitVectors(spindleAxis, normal));
        clampMagnetTravel(input, smoothedMagnetTip);
        smoothedMagnetTip.copy(clockTip);
        const delta = clockTip.clone().sub(start);
        shaft.position.copy(start).add(clockTip).multiplyScalar(.5);
        shaft.scale.y = delta.length() / .15;
        shaft.quaternion.setFromUnitVectors(spindleAxis, delta.normalize());
        magnetMount.position.copy(clockTip);
        magnetMount.quaternion.copy(input.quaternion || new THREE.Quaternion().setFromUnitVectors(spindleAxis, normal));
      }
      output.position.copy(controlArmBase);
      const magneticPhase = clock?.magneticInput?.phase;
      if (!paused) magnetRotor.rotation.y = magneticPhase ?? motorPhase * 3600;
      magnetMount.visible = shaft.visible = output.visible = faceSettings.clock?.enabled !== false;
      if (clockGlass) clockGlass.visible = faceSettings.clock?.enabled !== false;
      // Keep the field present through cube turns. The opaque backing occludes it
      // from outside; its paths stay inset from the measured skin on the inside.
      if (lattice) lattice.visible = faceSettings.skills?.enabled !== false && options.enabled !== false;
    },
    applySettings(snapshot) {
      faceSettings = snapshot.about || {}; projector?.applySettings(snapshot);
      options = snapshot.about?.spheroid || {}; reduced = Boolean(snapshot.accessibility?.reducedMotion);
      const colors = palettes[options.color] || palettes.cyan;
      skillsFeedMaterials.forEach((material, index) => material.uniforms.tint.value.setHex(colors[index]));
      const contrast = THREE.MathUtils.clamp(snapshot.start?.contrast ?? .5, 0, 1);
      contrastGain = .08 + (2.4 - .08) * contrast * contrast * (3 - 2 * contrast);
      rebuildLattice();
      updateLatticeEffects();
    },
    suspend() { suspended = true; }, resume() { suspended = false; },
    detach, dispose: detach,
    get root() { return root; }, get lattice() { return lattice; }
  };
}
