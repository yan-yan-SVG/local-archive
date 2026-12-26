import { useEffect, useRef, useState } from 'react';
import type { Resource } from '@shared/types';

type SceneState = 'loading' | 'ready' | 'fallback';

const CARD_SLOTS = 4;
const BEAD_SLOTS = 9;
const ORBIT_LIMIT = CARD_SLOTS + BEAD_SLOTS;

const KIND_LABEL: Record<Resource['kind'], string> = {
  link: '网页链接',
  file: '本地文件',
  note: '笔记备忘',
  secret: '凭证订阅',
};

interface VaultSceneProps {
  resources: Resource[];
  onSelect: (resource: Resource) => void;
}

/**
 * 空详情面板的 3D「档案核心」。
 *
 * 资源形式：程序化几何，不下载外部 GLB。这样首屏不会等待模型文件，也不需要
 * Draco / Meshopt 解码器；Three 本身通过动态 import 拆成独立 chunk，只在空详情
 * 状态挂载时加载。材质、接触阴影与环境反射都由本地渲染器生成。
 *
 * 降级顺序：
 *   1. WebGL + Three 正常：入场推进、鼠标视差、滚轮 dolly、低速待机。
 *   2. 减少动态效果 / 动效等级 0：只渲染一帧静态终态。
 *   3. WebGL 或依赖初始化失败：显示同构的 SVG 档案徽记，主要操作不受影响。
 */
export function VaultScene({ resources, onSelect }: VaultSceneProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<SceneState>('loading');
  const [hovered, setHovered] = useState<Resource | null>(null);
  const resourcesRef = useRef(resources);
  const onSelectRef = useRef(onSelect);
  const syncRef = useRef<(items: Resource[]) => void>(() => {});

  resourcesRef.current = resources;
  onSelectRef.current = onSelect;

  useEffect(() => {
    syncRef.current(resources);
  }, [resources]);

  useEffect(() => {
    if (hovered && !resources.some((resource) => resource.id === hovered.id)) {
      setHovered(null);
    }
  }, [resources, hovered]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let cancelled = false;
    let cleanup = () => {};
    const startTimer = window.setTimeout(() => {
      void (async () => {
        try {
          const THREE = await import('three');
          const { RoomEnvironment } = await import('three/addons/environments/RoomEnvironment.js');
          if (cancelled) return;

          const scene = new THREE.Scene();
          const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 30);
          camera.position.set(0, 0.24, 5.8);

          const renderer = new THREE.WebGLRenderer({
            antialias: true,
            alpha: true,
            powerPreference: 'high-performance',
          });
          renderer.domElement.className = 'vault-canvas';
          renderer.domElement.setAttribute('aria-hidden', 'true');
          renderer.setClearColor(0x000000, 0);
          renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
          renderer.outputColorSpace = THREE.SRGBColorSpace;
          renderer.toneMapping = THREE.ACESFilmicToneMapping;
          renderer.toneMappingExposure = 1.06;
          renderer.shadowMap.enabled = true;
          renderer.shadowMap.type = THREE.PCFSoftShadowMap;
          host.appendChild(renderer.domElement);

          const pmrem = new THREE.PMREMGenerator(renderer);
          const room = new RoomEnvironment();
          const envTarget = pmrem.fromScene(room, 0.04);
          scene.environment = envTarget.texture;
          pmrem.dispose();
          room.dispose();

          const stage = new THREE.Group();
          stage.position.y = 0.04;
          scene.add(stage);

          const graphite = new THREE.MeshPhysicalMaterial({
            color: 0x252a31,
            metalness: 0.68,
            roughness: 0.2,
            clearcoat: 0.5,
            clearcoatRoughness: 0.16,
            envMapIntensity: 1.25,
            flatShading: true,
          });
          const cobalt = new THREE.MeshPhysicalMaterial({
            color: 0x2148ff,
            metalness: 0.62,
            roughness: 0.18,
            clearcoat: 0.45,
            clearcoatRoughness: 0.2,
            envMapIntensity: 1.1,
          });
          const brass = new THREE.MeshPhysicalMaterial({
            color: 0xa9783b,
            metalness: 0.86,
            roughness: 0.24,
            envMapIntensity: 1.05,
          });
          const porcelain = new THREE.MeshPhysicalMaterial({
            color: 0xe8e2d6,
            metalness: 0.08,
            roughness: 0.34,
            clearcoat: 0.25,
            envMapIntensity: 0.85,
          });
          const cobaltGlass = new THREE.MeshPhysicalMaterial({
            color: 0x2148ff,
            metalness: 0.28,
            roughness: 0.16,
            transparent: true,
            opacity: 0.72,
            clearcoat: 0.7,
            envMapIntensity: 1.15,
            side: THREE.DoubleSide,
          });

          const coreGeometry = new THREE.IcosahedronGeometry(1.02, 2);
          const core = new THREE.Mesh(coreGeometry, graphite);
          core.scale.set(0.88, 1.08, 0.88);
          core.rotation.set(0.14, -0.25, 0.08);
          core.castShadow = true;
          core.receiveShadow = true;
          stage.add(core);

          const waist = new THREE.Mesh(
            new THREE.TorusGeometry(0.9, 0.021, 8, 128),
            brass,
          );
          waist.rotation.x = Math.PI / 2;
          waist.rotation.z = 0.12;
          waist.castShadow = true;
          stage.add(waist);

          const axis = new THREE.Mesh(
            new THREE.CylinderGeometry(0.028, 0.028, 2.05, 12),
            brass,
          );
          axis.position.y = 0.02;
          axis.rotation.z = -0.16;
          axis.castShadow = true;
          stage.add(axis);

          const primaryRing = new THREE.Mesh(
            new THREE.TorusGeometry(1.52, 0.036, 10, 160),
            cobalt,
          );
          primaryRing.rotation.set(1.16, 0.18, -0.1);
          primaryRing.castShadow = true;
          stage.add(primaryRing);

          const secondaryRing = new THREE.Mesh(
            new THREE.TorusGeometry(1.78, 0.014, 6, 160),
            brass,
          );
          secondaryRing.rotation.set(0.52, -0.46, 0.24);
          secondaryRing.castShadow = true;
          stage.add(secondaryRing);

          const innerRing = new THREE.Mesh(
            new THREE.TorusGeometry(1.2, 0.008, 4, 140),
            porcelain,
          );
          innerRing.rotation.set(1.5, 0.72, 0.34);
          stage.add(innerRing);

          const cardSlots: InstanceType<typeof THREE.Mesh>[] = [];
          const makeCard = (
            width: number,
            height: number,
            material: InstanceType<typeof THREE.MeshPhysicalMaterial>,
            x: number,
            y: number,
            z: number,
            rz: number,
          ) => {
            const geo = new THREE.BoxGeometry(width, height, 0.028);
            const card = new THREE.Mesh(geo, material.clone());
            card.position.set(x, y, z);
            card.rotation.set(0.08, x * -0.16, rz);
            card.castShadow = true;
            card.receiveShadow = true;
            card.userData.baseScale = 1;
            card.userData.hoverScale = 1.07;
            const edges = new THREE.LineSegments(
              new THREE.EdgesGeometry(geo),
              new THREE.LineBasicMaterial({
                color: 0xf5efe3,
                transparent: true,
                opacity: 0.2,
              }),
            );
            // 卡片命中由盒体负责；边线只负责视觉，不参与拾取
            edges.raycast = () => {};
            card.add(edges);
            stage.add(card);
            cardSlots.push(card);
          };

          makeCard(0.58, 0.78, porcelain, -1.48, 0.78, 0.36, 0.22);
          makeCard(0.52, 0.7, cobaltGlass, 1.46, 0.62, -0.2, -0.2);
          makeCard(0.46, 0.62, brass, 1.18, -1.08, 0.25, 0.12);
          makeCard(0.5, 0.66, graphite, -1.24, -1.0, -0.32, -0.28);

          const beads = new THREE.Group();
          const beadSlots: InstanceType<typeof THREE.Mesh>[] = [];
          for (let index = 0; index < 9; index += 1) {
            const bead = new THREE.Mesh(
              new THREE.SphereGeometry(index % 3 === 0 ? 0.045 : 0.026, 12, 12),
              (index % 3 === 0 ? brass : cobalt).clone(),
            );
            const angle = (index / 9) * Math.PI * 2;
            bead.position.set(Math.cos(angle) * 1.78, Math.sin(angle) * 0.72, Math.sin(angle) * 0.74);
            bead.castShadow = true;
            bead.userData.baseScale = 1;
            bead.userData.hoverScale = 1.55;
            const hitTarget = new THREE.Mesh(
              new THREE.SphereGeometry(0.11, 10, 10),
              new THREE.MeshBasicMaterial({
                transparent: true,
                opacity: 0,
                depthWrite: false,
              }),
            );
            bead.add(hitTarget);
            beads.add(bead);
            beadSlots.push(bead);
          }
          beads.rotation.set(0.45, -0.46, 0.24);
          stage.add(beads);

          const hemi = new THREE.HemisphereLight(0xf5eee1, 0x0b0d11, 1.35);
          scene.add(hemi);

          const key = new THREE.DirectionalLight(0xfff4df, 3.4);
          key.position.set(4.2, 6.2, 4.8);
          key.castShadow = true;
          key.shadow.mapSize.set(1024, 1024);
          key.shadow.camera.near = 1;
          key.shadow.camera.far = 16;
          key.shadow.camera.left = -4;
          key.shadow.camera.right = 4;
          key.shadow.camera.top = 4;
          key.shadow.camera.bottom = -4;
          key.shadow.bias = -0.0005;
          key.shadow.normalBias = 0.03;
          scene.add(key);

          const rim = new THREE.PointLight(0x3159ff, 13, 11, 2);
          rim.position.set(-3.4, 0.8, 2.2);
          scene.add(rim);

          const fill = new THREE.PointLight(0xd2a35e, 8, 10, 2);
          fill.position.set(3.2, -1.1, 1.8);
          scene.add(fill);

          const floor = new THREE.Mesh(
            new THREE.PlaneGeometry(11, 11),
            new THREE.ShadowMaterial({ color: 0x000000, opacity: 0.24 }),
          );
          floor.rotation.x = -Math.PI / 2;
          floor.position.y = -1.92;
          floor.receiveShadow = true;
          scene.add(floor);

          const baseRing = new THREE.Mesh(
            new THREE.RingGeometry(2.08, 2.088, 128),
            new THREE.MeshBasicMaterial({
              color: 0xa9783b,
              transparent: true,
              opacity: 0.28,
              side: THREE.DoubleSide,
              depthWrite: false,
            }),
          );
          baseRing.rotation.x = -Math.PI / 2;
          baseRing.position.y = -1.86;
          scene.add(baseRing);

          const motionSetting = Number(document.documentElement.dataset.motion ?? 2);
          const reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
          const canMove = motionSetting > 0 && !reduceQuery.matches;
          const fullMotion = motionSetting >= 2 && !reduceQuery.matches;

          let pointerX = 0;
          let pointerY = 0;
          let yaw = -0.12;
          let pitch = 0.02;
          let dolly = 0;
          let targetDolly = 0;
          let orbitSpin = 0;
          let baseZ = 5.8;
          let visible = true;
          let frame = 0;
          const start = performance.now();
          const clock = new THREE.Clock();

          const fit = () => {
            const width = Math.max(1, host.clientWidth);
            const height = Math.max(1, host.clientHeight);
            const aspect = width / height;
            const narrow = Math.max(0, Math.min(1, (1.1 - aspect) / 0.58));
            baseZ = 5.55 + narrow * 1.45;
            camera.fov = 36 + narrow * 5;
            camera.aspect = aspect;
            camera.updateProjectionMatrix();
            renderer.setSize(width, height, false);
            stage.scale.setScalar(0.92 + Math.min(1, aspect / 1.25) * 0.08);
          };

          const renderStatic = () => {
            camera.position.set(0, 0.24, baseZ);
            camera.lookAt(0, 0.02, 0);
            renderer.render(scene, camera);
          };

          const slots = [...cardSlots, ...beadSlots];
          const resourceById = new Map<string, Resource>();
          const slotByResourceId = new Map<string, InstanceType<typeof THREE.Mesh>>();
          const raycaster = new THREE.Raycaster();
          const pickPointer = new THREE.Vector2();
          let hoveredSlot: InstanceType<typeof THREE.Mesh> | null = null;
          let hoveredResourceId: string | null = null;
          let pointerInside = false;
          let pointerClientX = 0;
          let pointerClientY = 0;

          const setSlotHighlight = (
            slot: InstanceType<typeof THREE.Mesh>,
            highlighted: boolean,
          ) => {
            const material = slot.material as InstanceType<typeof THREE.MeshPhysicalMaterial>;
            slot.scale.setScalar(
              Number(slot.userData.baseScale ?? 1) *
                (highlighted ? Number(slot.userData.hoverScale ?? 1.1) : 1),
            );
            if (material?.emissive) {
              material.emissive.setHex(highlighted ? 0x2148ff : 0x000000);
              material.emissiveIntensity = highlighted ? 0.38 : 0;
            }
          };

          const showHover = (
            resource: Resource | null,
            slot: InstanceType<typeof THREE.Mesh> | null,
          ) => {
            if (resource?.id === hoveredResourceId && slot === hoveredSlot) return;
            if (hoveredSlot) setSlotHighlight(hoveredSlot, false);
            hoveredSlot = slot;
            hoveredResourceId = resource?.id ?? null;
            if (hoveredSlot) setSlotHighlight(hoveredSlot, true);
            setHovered(resource);
          };

          const pickResource = (clientX: number, clientY: number): Resource | null => {
            const visibleSlots = slots.filter((slot) => slot.visible);
            if (!visibleSlots.length) return null;
            const rect = host.getBoundingClientRect();
            if (!rect.width || !rect.height) return null;
            pickPointer.set(
              ((clientX - rect.left) / rect.width) * 2 - 1,
              -((clientY - rect.top) / rect.height) * 2 + 1,
            );
            scene.updateMatrixWorld(true);
            raycaster.setFromCamera(pickPointer, camera);
            const hits = raycaster.intersectObjects(visibleSlots, true);
            for (const hit of hits) {
              let node: InstanceType<typeof THREE.Object3D> | null = hit.object;
              while (node) {
                const id = node.userData.resourceId as string | undefined;
                if (id) return resourceById.get(id) ?? null;
                node = node.parent;
              }
            }
            return null;
          };

          const updatePointerHover = () => {
            if (!pointerInside) return;
            const resource = pickResource(pointerClientX, pointerClientY);
            const slot = resource ? slotByResourceId.get(resource.id) ?? null : null;
            showHover(resource, slot);
          };

          const syncSlots = (list: Resource[]) => {
            const visibleResources = list.slice(0, ORBIT_LIMIT);
            resourceById.clear();
            slotByResourceId.clear();
            cardSlots.forEach((slot, index) => {
              const resource = visibleResources[index];
              slot.visible = Boolean(resource);
              slot.userData.resourceId = resource?.id;
              if (resource) {
                resourceById.set(resource.id, resource);
                slotByResourceId.set(resource.id, slot);
              }
            });
            beadSlots.forEach((slot, index) => {
              const resource = visibleResources[CARD_SLOTS + index];
              slot.visible = Boolean(resource);
              slot.userData.resourceId = resource?.id;
              if (resource) {
                resourceById.set(resource.id, resource);
                slotByResourceId.set(resource.id, slot);
              }
            });
            if (hoveredResourceId && !resourceById.has(hoveredResourceId)) {
              showHover(null, null);
            }
            if (!canMove) renderStatic();
          };

          const animate = () => {
            if (cancelled) return;
            frame = window.requestAnimationFrame(animate);
            if (!visible || document.hidden) return;
            const dt = Math.min(clock.getDelta(), 0.05);
            const elapsed = clock.elapsedTime;
            const entrance = Math.min(1, (performance.now() - start) / 1500);
            const settle = 1 - Math.pow(1 - entrance, 3);

            yaw += (pointerX * 0.16 - yaw) * 0.045;
            pitch += (-pointerY * 0.1 - pitch) * 0.045;
            dolly += (targetDolly - dolly) * 0.08;

            // 悬停时几乎停住轨道，让用户能稳定看清名称并点击；移开后自然恢复。
            const orbitDamping = hoveredSlot ? 0.08 : 1;
            orbitSpin += dt * (fullMotion ? 0.055 : 0.024) * orbitDamping;
            stage.rotation.y = yaw + orbitSpin;
            stage.rotation.x = pitch + Math.sin(elapsed * 0.34) * (fullMotion ? 0.025 : 0.008);
            stage.rotation.z = Math.sin(elapsed * 0.27) * 0.012;
            stage.position.y = 0.04 + Math.sin(elapsed * 0.48) * (fullMotion ? 0.045 : 0.012);

            primaryRing.rotation.z += dt * (fullMotion ? 0.14 : 0.06);
            secondaryRing.rotation.z -= dt * (fullMotion ? 0.09 : 0.04);
            beads.rotation.y += dt * (fullMotion ? 0.1 : 0.04) * orbitDamping;

            camera.position.x += pointerX * 0.075 - camera.position.x * 0.04;
            camera.position.y += 0.24 + pointerY * 0.055 - camera.position.y * 0.04;
            camera.position.z = baseZ + (1 - settle) * 2.4 + dolly;
            camera.lookAt(0, 0.02, 0);
            updatePointerHover();
            renderer.render(scene, camera);
          };

          const resizeObserver = new ResizeObserver(() => {
            fit();
            if (!canMove) renderStatic();
          });
          resizeObserver.observe(host);

          const intersection = new IntersectionObserver(
            (entries) => {
              visible = entries.some((entry) => entry.isIntersecting);
            },
            { threshold: 0.02 },
          );
          intersection.observe(host);

          const onPointerMove = (event: PointerEvent) => {
            pointerInside = true;
            pointerClientX = event.clientX;
            pointerClientY = event.clientY;
            const rect = host.getBoundingClientRect();
            pointerX = ((event.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
            pointerY = ((event.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
            // 不等下一帧：隐藏窗口/后台标签页里 rAF 会被暂停，命中反馈不能跟着停。
            updatePointerHover();
          };
          const onPointerLeave = () => {
            pointerInside = false;
            pointerX = 0;
            pointerY = 0;
            showHover(null, null);
          };
          const onClick = (event: MouseEvent) => {
            const resource = pickResource(event.clientX, event.clientY);
            if (!resource) return;
            event.preventDefault();
            onSelectRef.current(resource);
          };
          const onFocus = () => {
            if (hoveredResourceId) return;
            const first = resourcesRef.current[0];
            if (!first) return;
            const slot = slotByResourceId.get(first.id);
            if (slot) showHover(first, slot);
          };
          const onKeyDown = (event: KeyboardEvent) => {
            const list = [...resourceById.values()];
            if (!list.length) return;
            const currentIndex = hoveredResourceId
              ? list.findIndex((resource) => resource.id === hoveredResourceId)
              : -1;
            let nextIndex = currentIndex;
            if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
              nextIndex = (currentIndex + 1) % list.length;
            } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
              nextIndex = (currentIndex - 1 + list.length) % list.length;
            } else if (event.key === 'Home') {
              nextIndex = 0;
            } else if (event.key === 'End') {
              nextIndex = list.length - 1;
            } else if ((event.key === 'Enter' || event.key === ' ') && hoveredResourceId) {
              event.preventDefault();
              const resource = resourceById.get(hoveredResourceId);
              if (resource) onSelectRef.current(resource);
              return;
            } else if (event.key === 'Escape') {
              event.preventDefault();
              showHover(null, null);
              return;
            } else {
              return;
            }
            event.preventDefault();
            const resource = list[nextIndex];
            const slot = slotByResourceId.get(resource.id);
            if (slot) showHover(resource, slot);
          };
          const onWheel = (event: WheelEvent) => {
            if (!fullMotion) return;
            event.preventDefault();
            targetDolly = Math.max(-0.9, Math.min(1.1, targetDolly + event.deltaY * 0.0012));
          };

          host.addEventListener('pointermove', onPointerMove);
          host.addEventListener('pointerleave', onPointerLeave);
          host.addEventListener('click', onClick);
          host.addEventListener('focus', onFocus);
          host.addEventListener('keydown', onKeyDown);
          host.addEventListener('wheel', onWheel, { passive: false });

          fit();
          syncRef.current = syncSlots;
          syncSlots(resourcesRef.current);
          setState('ready');
          if (canMove) {
            animate();
          } else {
            renderStatic();
          }

          cleanup = () => {
            window.cancelAnimationFrame(frame);
            resizeObserver.disconnect();
            intersection.disconnect();
            host.removeEventListener('pointermove', onPointerMove);
            host.removeEventListener('pointerleave', onPointerLeave);
            host.removeEventListener('click', onClick);
            host.removeEventListener('focus', onFocus);
            host.removeEventListener('keydown', onKeyDown);
            host.removeEventListener('wheel', onWheel);
            syncRef.current = () => {};
            envTarget.dispose();
            scene.traverse((object) => {
              const mesh = object as InstanceType<typeof THREE.Mesh>;
              if ('geometry' in mesh && mesh.geometry) mesh.geometry.dispose();
              if ('material' in mesh && mesh.material) {
                const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
                for (const material of materials) material.dispose();
              }
            });
            renderer.dispose();
            renderer.domElement.remove();
          };
        } catch (error) {
          console.warn('[vault-scene] falling back to static mark', error);
          if (!cancelled) setState('fallback');
        }
      })();
    }, 140);

    return () => {
      cancelled = true;
      window.clearTimeout(startTimer);
      cleanup();
    };
  }, []);

  const hoveredMeta = hovered
    ? hovered.kind === 'secret'
      ? hovered.credential?.provider || hovered.category
      : hovered.category
    : '';

  return (
    <div
      ref={hostRef}
      className={`vault-scene is-${state}${hovered ? ' has-hover' : ''}`}
      role="region"
      tabIndex={resources.length ? 0 : -1}
      aria-label="资源轨道：悬停查看资源，点击定位；方向键选择，回车定位"
      data-orbit-count={Math.min(resources.length, ORBIT_LIMIT)}
      data-orbit-active={hovered?.id ?? ''}
    >
      {state === 'loading' && (
        <div className="vault-loading">
          <span className="vault-loading-mark" />
          <span>建立本地空间索引</span>
        </div>
      )}
      {state === 'fallback' && <VaultMark />}
      {hovered && (
        <div className="vault-resource-tip" role="status" aria-live="polite">
          <span className="vault-resource-tip-kind">{KIND_LABEL[hovered.kind]}</span>
          <b>{hovered.title}</b>
          <span className="vault-resource-tip-meta">
            {hoveredMeta || '未分类'} · 点击定位
          </span>
        </div>
      )}
    </div>
  );
}

function VaultMark() {
  return (
    <svg className="vault-mark" viewBox="0 0 220 220" role="presentation">
      <ellipse cx="110" cy="110" rx="78" ry="29" transform="rotate(-28 110 110)" />
      <ellipse cx="110" cy="110" rx="76" ry="27" transform="rotate(31 110 110)" />
      <path className="vault-mark-core" d="M110 43 157 81 137 166 83 166 63 81Z" />
      <path className="vault-mark-facet" d="M110 43v123l27 0 20-85Z" />
      <path className="vault-mark-facet-light" d="M110 43 83 166 63 81Z" />
      <circle cx="110" cy="110" r="3.5" />
    </svg>
  );
}
