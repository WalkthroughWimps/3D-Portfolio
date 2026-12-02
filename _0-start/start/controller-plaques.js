import * as THREE from 'three';

const backingColor = new THREE.Color(0xb9c8ae);
const inkColor = '#10291e';
const fontFamily = 'Arial, sans-serif';
const heading = text => [{ text, x: .5, y: .5, width: .93, height: .64 }];
const mouseStepsUrl = new URL('../../assets/svg/mouse-step-buttons.svg', import.meta.url);

function paintLines(lettering, lines, width, height) {
    lettering.fillStyle = inkColor;
    lettering.textAlign = 'center';
    lettering.textBaseline = 'alphabetic';
    for(const line of lines) {
        const font = size => `${line.weight ?? 700} ${size}px ${fontFamily}`;
        let size = Math.round(line.height * height / .73);
        lettering.font = font(size);
        size = Math.floor(size * Math.min(1, line.width * width / lettering.measureText(line.text).width));
        lettering.font = font(size);
        const { actualBoundingBoxAscent, actualBoundingBoxDescent } = lettering.measureText(line.text);
        lettering.fillText(line.text, line.x * width,
            line.y * height + (actualBoundingBoxAscent - actualBoundingBoxDescent) / 2);
    }
}

function paintShortcutKeys(ctx, width, height) {
    const keycap = (x, y, w, h, text) => {
        ctx.beginPath();
        ctx.roundRect(x * width, y * height, w * width, h * height, .025 * height);
        ctx.lineWidth = .012 * height;
        ctx.strokeStyle = inkColor;
        ctx.stroke();
        if(text) paintLines(ctx, [{ text, x: x + w / 2, y: y + h / 2, width: w * .85, height: h * .61, weight: 400 }], width, height);
    };
    const arrowKey = (x, y, angle) => {
        const w = .081, h = .235;
        keycap(x, y, w, h);
        ctx.save();
        ctx.translate((x + w / 2) * width, (y + h / 2) * height);
        ctx.rotate(angle);
        const size = .083 * height;
        ctx.beginPath();
        ctx.moveTo(0, -size);
        ctx.lineTo(-size * .66, 0);
        ctx.lineTo(size * .66, 0);
        ctx.closePath();
        ctx.fillStyle = inkColor;
        ctx.fill();
        ctx.fillRect(-size * .31, 0, size * .62, size);
        ctx.restore();
    };
    keycap(.345, .35, .231, .3, 'Shift');
    arrowKey(.778, .169, 0);
    for(const [i, angle] of [-Math.PI / 2, Math.PI, Math.PI / 2].entries()) arrowKey(.684 + i * .094, .44, angle);
    paintLines(ctx, [
        { text: '+', x: .626, y: .498, width: .06, height: .165 },
        { text: 'Larger step', x: .642, y: .826, width: .55, height: .16, weight: 400 }
    ], width, height);
}

function createArtwork(lines, aspect, showShortcuts = false) {
    const width = 1024, height = Math.round(width / aspect);
    const makeCanvas = () => Object.assign(document.createElement('canvas'), { width, height });
    const ink = makeCanvas();
    const lettering = ink.getContext('2d', { willReadFrequently: showShortcuts });
    paintLines(lettering, lines, width, height);
    const fallbackMouse = [
        { text: 'L 1%', x: .168, y: .38, width: .26, height: .18 },
        { text: 'R 5%', x: .168, y: .62, width: .26, height: .18 }
    ];
    if(showShortcuts) {
        paintShortcutKeys(lettering, width, height);
        paintLines(lettering, fallbackMouse, width, height);
    }

    const heightMap = makeCanvas();
    const relief = heightMap.getContext('2d');
    const bumpMap = new THREE.CanvasTexture(heightMap);
    function paintRelief() {
        relief.clearRect(0, 0, width, height);
        if(showShortcuts) {
            // The SVG's dark outline and numerals are raised like the key
            // legends. Its lighter button fills have zero relief.
            const image = lettering.getImageData(0, 0, width, height);
            for(let i = 0; i < image.data.length; i += 4) {
                const coverage = 1 - Math.min(1, Math.max(0, (image.data[i] - 16) / 120));
                const level = Math.round(image.data[i + 3] * coverage);
                image.data[i] = image.data[i + 1] = image.data[i + 2] = level;
                image.data[i + 3] = 255;
            }
            relief.putImageData(image, 0, 0);
        } else {
            relief.globalCompositeOperation = 'source-over';
            relief.drawImage(ink, 0, 0);
            relief.globalCompositeOperation = 'source-in';
            relief.fillStyle = '#fff';
            relief.fillRect(0, 0, width, height);
            relief.globalCompositeOperation = 'destination-over';
            relief.fillStyle = '#000';
            relief.fillRect(0, 0, width, height);
        }
        bumpMap.needsUpdate = true;
    }
    paintRelief();
    const surface = makeCanvas();
    const paint = surface.getContext('2d');
    const colorMap = new THREE.CanvasTexture(surface);
    colorMap.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshStandardMaterial({
        color: 0x303030, roughness: 1, map: colorMap,
        emissive: 0xffffff, emissiveMap: colorMap,
        bumpMap, bumpScale: .00045
    });
    material.userData.controllerOwned = true;
    let backing;
    function repaint() {
        paint.fillStyle = backing;
        paint.fillRect(0, 0, width, height);
        paint.drawImage(ink, 0, 0);
        colorMap.needsUpdate = true;
    }
    const mouse = showShortcuts ? new Image() : null;
    if(mouse) {
        mouse.onload = () => {
            lettering.clearRect(0, 0, width * .32, height);
            const h = .86 * height, w = h * mouse.naturalWidth / mouse.naturalHeight;
            lettering.drawImage(mouse, .168 * width - w / 2, .07 * height, w, h);
            paintRelief();
            repaint();
        };
        mouse.src = mouseStepsUrl.href;
    }
    return {
        material,
        paint(color) {
            backing = color;
            repaint();
        },
        dispose() {
            if(mouse) mouse.onload = null;
            material.dispose(); colorMap.dispose(); bumpMap.dispose();
        }
    };
}

// Extrude a closed slab around planar faces. Use opposite Z directions for
// the two UVs so the back inscription is upright after the authored X flip.
function createSlab(footprint, thickness) {
    const shape = new THREE.Shape(footprint.map(([x, z]) => new THREE.Vector2(x, -z)));
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, -thickness / 2, 0);
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox;
    const { position, normal, uv } = geometry.attributes;
    geometry.clearGroups();
    let start = 0, last = -1;
    for(let i = 0; i < position.count; i++) {
        const side = normal.getY(i);
        const slot = side > .5 ? 0 : side < -.5 ? 1 : 2;
        if(slot !== last) {
            if(i) geometry.addGroup(start, i - start, last);
            start = i;
            last = slot;
        }
        const v = (max.z - position.getZ(i)) / (max.z - min.z);
        uv.setXY(i, (position.getX(i) - min.x) / (max.x - min.x), slot === 1 ? 1 - v : v);
    }
    geometry.addGroup(start, position.count - start, last);
    return { geometry, aspect: (max.x - min.x) / (max.z - min.z) };
}

export function createControllerPlaques(model) {
    const rotating = model.getObjectByName('info-panel');
    const fixed = model.getObjectByName('info-increments');
    // Only replace the stock plaque primitives. The hinge, shell and
    // animated transform remain owned by the original GLB.
    const mounts = [
        { node: rotating, front: heading('Accessibility settings'), back: heading('Volume and audio sync'),
            footprint: [[-.35133,-.07866],[.35133,-.07866],[.35133,.07866],[-.35133,.07866]],
            thickness: .0266667 },
        { node: fixed, front: [], showShortcuts: true,
            // The visible meter face ends at x=.5303 in this local space.
            footprint: [[-.19,-.122],[.524,-.122],[.524,.163],[-.19,.163]],
            thickness: .0052948 }
    ];
    const records = [];
    for(const { node, front, back, footprint, thickness, showShortcuts } of mounts) {
        if(!node) continue;
        const originals = [];
        node.traverse(mesh => {
            if(!mesh.isMesh || ![mesh.material].flat().every(material =>
                /^(white-bg|txt-info-panels)(?:[._-]|$)/i.test(material?.name))) return;
            originals.push({ mesh, visible: mesh.visible });
        });
        if(!originals.some(({ mesh }) => [mesh.material].flat().some(material => /^white-bg/i.test(material.name)))) continue;
        const { geometry, aspect } = createSlab(footprint, thickness);
        const frontArtwork = createArtwork(front, aspect, showShortcuts);
        const backArtwork = back && createArtwork(back, aspect);
        const edge = new THREE.MeshStandardMaterial({ color: 0x23362b, roughness: 1, emissive: 0x516456 });
        edge.userData.controllerOwned = true;
        const slab = new THREE.Mesh(geometry, [frontArtwork.material, backArtwork?.material || edge, edge]);
        slab.name = `${node.name}-flat-plaque`;
        for(const { mesh } of originals) mesh.visible = false;
        node.add(slab);
        records.push({ slab, frontArtwork, backArtwork, edge, originals });
    }
    let lastColor;
    function update(intensity) {
        const color = backingColor.clone().multiplyScalar(intensity).getStyle();
        if(color === lastColor) return;
        lastColor = color;
        for(const { frontArtwork, backArtwork, edge } of records) {
            frontArtwork.paint(color);
            backArtwork?.paint(color);
            edge.emissiveIntensity = intensity;
        }
    }
    update(.25);
    function dispose() {
        for(const { slab, frontArtwork, backArtwork, edge, originals } of records.splice(0)) {
            slab.removeFromParent();
            slab.geometry.dispose();
            frontArtwork.dispose();
            backArtwork?.dispose();
            edge.dispose();
            for(const { mesh, visible } of originals) mesh.visible = visible;
        }
    }
    return { update, dispose };
}
