import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

import type { AudioEngine } from './audio/engine'
import { TRACKS } from './audio/tracks'
import { DiscRig } from './kit/disc'
import { loadAnchors, type AnchorSet } from './kit/models'
import { SkinManager } from './skins/manager'
import { SKINS } from './skins/index'
import type { SkinCtx, SkinDef } from './skins/types'
import { Backdrop } from './backdrop'
import { tweens, damp, easings } from './tween'
import { MINT_ASSET_URLS } from './assets/runtime'

export class App {
  readonly renderer: THREE.WebGLRenderer
  readonly scene = new THREE.Scene()
  readonly camera: THREE.PerspectiveCamera
  readonly controls: OrbitControls
  private composer: EffectComposer
  private bloom: UnrealBloomPass
  private accentLight: THREE.PointLight
  private root = new THREE.Group()
  private skinHost = new THREE.Group()
  private disc: DiscRig
  private backdrop = new Backdrop()
  private skinMgr: SkinManager
  private interactives: THREE.Object3D[] = []
  private raycaster = new THREE.Raycaster()
  private ndc = new THREE.Vector2()
  private downAt: [number, number] | null = null
  private clock = new THREE.Clock()
  private time = 0
  private fitScale = 1
  private diagTime = 0
  private diagFrames = 0
  private lastRenderCalls = 0
  private lastRenderTriangles = 0
  private disposed = false
  private onResize = () => this.resize()
  onSkinChange: (def: SkinDef) => void = () => undefined

  private constructor(
    readonly engine: AudioEngine,
    private container: HTMLElement,
    anchors: AnchorSet,
    holoTex: THREE.Texture | null,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    this.renderer.info.autoReset = false
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    container.appendChild(this.renderer.domElement)

    this.camera = new THREE.PerspectiveCamera(31, 1, 0.1, 60)
    this.camera.position.set(0.16, -0.04, 8.35)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.target.set(0, 0.08, 0)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.075
    this.controls.enablePan = true
    this.controls.screenSpacePanning = true
    this.controls.panSpeed = 0.72
    this.controls.enableZoom = true
    this.controls.zoomToCursor = true
    this.controls.rotateSpeed = 0.62
    this.controls.zoomSpeed = 0.8
    this.controls.minDistance = 4.2
    this.controls.maxDistance = 15
    // Near-full polar freedom plus unlimited azimuth enables views from above,
    // below and directly behind without letting the camera hit the singularity.
    this.controls.minPolarAngle = 0.02
    this.controls.maxPolarAngle = Math.PI - 0.02
    this.controls.minAzimuthAngle = -Infinity
    this.controls.maxAzimuthAngle = Infinity
    this.controls.update()
    this.controls.saveState()

    // environment for the PBR anchors
    const pmrem = new THREE.PMREMGenerator(this.renderer)
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture

    // lights
    const key = new THREE.DirectionalLight(0xffffff, 2.1)
    key.position.set(-2.6, 3.8, 5.4)
    const fill = new THREE.DirectionalLight(0x91a7c3, 0.7)
    fill.position.set(3.4, -1.6, 3.2)
    const rim = new THREE.DirectionalLight(0xdce8ff, 1.35)
    rim.position.set(4.8, 2.4, -1.2)
    this.accentLight = new THREE.PointLight(SKINS[0].palette.accent, 2.2, 7, 2)
    this.accentLight.position.set(-2.1, -1.4, 3.2)
    this.scene.add(new THREE.HemisphereLight(0xd8e2ef, 0x101116, 0.62), key, fill, rim, this.accentLight)

    this.scene.add(this.backdrop.mesh)
    this.scene.add(this.root)
    this.root.rotation.set(0.035, -0.055, -0.01)
    this.root.add(this.skinHost)

    this.disc = new DiscRig(holoTex)
    if (anchors.hub) this.disc.setHub(anchors.hub)
    this.root.add(this.disc.group)

    const ctx: SkinCtx = {
      engine: this.engine,
      anchors,
      holoTex,
      addInteractive: (m) => this.interactives.push(m),
    }
    this.skinMgr = new SkinManager(this.skinHost, ctx, this.disc, {
      onSkin: (def) => {
        this.backdrop.setPalette(def.palette)
        this.disc.setPortalAccent(def.palette.accent)
        this.accentLight.color.set(def.palette.accent)
        this.accentLight.intensity = def.id === 'prism' ? 1.05 : 1.75
        // Keep manufactured surfaces crisp. Only the deliberately holographic
        // PRISM skin earns the expensive full-scene bloom treatment.
        this.bloom.enabled = def.id === 'prism'
        const fromS = this.bloom.strength
        const fromT = this.bloom.threshold
        tweens.add({
          duration: 0.7,
          onUpdate: (v) => {
            this.bloom.strength = fromS + (def.bloom.strength - fromS) * v
            this.bloom.threshold = fromT + (def.bloom.threshold - fromT) * v
          },
        })
        this.onSkinChange(def)
      },
      resetInteractives: () => {
        this.interactives.length = 0
      },
    })

    // composer
    this.composer = new EffectComposer(this.renderer)
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), SKINS[0].bloom.strength, 0.55, SKINS[0].bloom.threshold)
    this.bloom.enabled = SKINS[0].id === 'prism'
    this.composer.addPass(this.bloom)
    this.composer.addPass(new OutputPass())

    this.bindEvents()
    this.resize()

    // art follows the current track everywhere
    const applyArt = () => {
      const t = TRACKS[this.engine.trackIndex]
      this.disc.setArt(t.art, t.accent)
    }
    this.engine.on('track', applyArt)
    applyArt()

    this.skinMgr.switchTo(SKINS[0].id, true)
    this.renderer.setAnimationLoop(() => this.frame())
  }

  static async create(engine: AudioEngine, container: HTMLElement): Promise<App> {
    const [anchors, holoTex] = await Promise.all([
      loadAnchors(),
      new THREE.TextureLoader()
        .loadAsync(MINT_ASSET_URLS.holoFoil)
        .then((t) => {
          t.colorSpace = THREE.SRGBColorSpace
          t.wrapS = t.wrapT = THREE.RepeatWrapping
          t.anisotropy = 4
          return t
        })
        .catch(() => null),
    ])
    return new App(engine, container, anchors, holoTex)
  }

  setSkin(id: string) {
    if (id === this.skinMgr.def.id) return
    this.skinMgr.switchTo(id)
  }
  skinNext(dir: 1 | -1) {
    const i = SKINS.findIndex((skin) => skin.id === this.skinMgr.def.id)
    this.setSkin(SKINS[(i + dir + SKINS.length) % SKINS.length].id)
  }

  resetView() {
    this.controls.reset()
    this.controls.update()
  }

  // ------------------------------------------------------------- internals

  private bindEvents() {
    window.addEventListener('resize', this.onResize)
    const el = this.renderer.domElement

    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect()
      this.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      // hover cursor
      this.raycaster.setFromCamera(this.ndc, this.camera)
      const hit = this.getInteractiveHit()
      this.disc.setPortalHovered(hit?.object === this.disc.portalHitTarget)
      el.style.cursor = hit?.object.userData.cursor ?? 'grab'
    })

    el.addEventListener('pointerdown', (e) => {
      this.downAt = [e.clientX, e.clientY]
      el.style.cursor = 'grabbing'
    })
    el.addEventListener('pointerup', (e) => {
      if (!this.downAt) {
        el.style.cursor = 'grab'
        return
      }
      const dx = e.clientX - this.downAt[0]
      const dy = e.clientY - this.downAt[1]
      this.downAt = null
      if (dx * dx + dy * dy > 64) {
        el.style.cursor = 'grab'
        return
      }
      const r = el.getBoundingClientRect()
      this.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      this.raycaster.setFromCamera(this.ndc, this.camera)
      const hit = this.getInteractiveHit()
      if (hit?.object.userData.onTap && hit.uv) {
        hit.object.userData.onTap(hit.uv)
      }
      this.disc.setPortalHovered(hit?.object === this.disc.portalHitTarget)
      el.style.cursor = hit?.object.userData.cursor ?? 'grab'
    })
    el.addEventListener('pointercancel', () => {
      this.downAt = null
      this.disc.setPortalHovered(false)
      el.style.cursor = 'grab'
    })
    el.addEventListener('pointerleave', () => {
      this.disc.setPortalHovered(false)
      el.style.cursor = 'grab'
    })
    window.addEventListener('blur', this.onBlur)

    window.addEventListener('keydown', this.onKey)
  }

  private onBlur = () => {
    this.downAt = null
    this.renderer.domElement.style.cursor = 'grab'
  }

  private onKey = (e: KeyboardEvent) => {
    {
      if (e.repeat) return
      if (e.code === 'Space') {
        e.preventDefault()
        this.engine.toggle()
      } else if (e.code === 'ArrowRight') this.engine.next()
      else if (e.code === 'ArrowLeft') this.engine.prev()
      else if (e.code === 'BracketRight') this.skinNext(1)
      else if (e.code === 'BracketLeft') this.skinNext(-1)
      else if (e.code === 'KeyR' || e.code === 'Digit0') this.resetView()
      else if (/^Digit[1-5]$/.test(e.code) || /^[1-5]$/.test(e.key)) {
        const i = /^[1-5]$/.test(e.key) ? Number(e.key) - 1 : Number(e.code.slice(5)) - 1
        if (SKINS[i]) this.setSkin(SKINS[i].id)
      }
    }
  }

  private resize() {
    const w = this.container.clientWidth
    const h = this.container.clientHeight
    this.renderer.setSize(w, h)
    this.composer.setSize(w, h)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    // fit the 6.2 × 5.0 design box
    // Use the authored design distance, not the live camera Z: a resize while
    // viewing the back must never invert or rescale the player.
    const dist = 8.35
    const visH = 2 * dist * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))
    const visW = visH * this.camera.aspect
    // Keep the player as one compact hero object with intentional negative
    // space around it, matching the attached product-object references.
    this.fitScale = Math.min(visW / 6.55, visH / 5.42) * 0.8
    this.root.scale.setScalar(this.fitScale)
    this.root.position.y = 0.08
  }

  private frame() {
    const dt = Math.min(0.05, this.clock.getDelta())
    this.time += dt
    const t = this.time

    this.engine.update(dt)
    this.disc.update(dt, this.engine.bands, this.engine.playing, t)
    this.skinMgr.update(dt, t)
    tweens.update(dt)

    {
      const target = this.fitScale * (1 + this.engine.bands.pulse * 0.004)
      this.root.scale.setScalar(damp(this.root.scale.x, target, 10, dt))
    }
    this.controls.update(dt)

    this.composer.render()
    this.lastRenderCalls = this.renderer.info.render.calls
    this.lastRenderTriangles = this.renderer.info.render.triangles
    this.renderer.info.reset()

    // Lightweight live diagnostics for visual QA without a debug overlay.
    this.diagTime += dt
    this.diagFrames++
    if (this.diagTime >= 1) {
      const info = this.renderer.info
      this.renderer.domElement.dataset.renderInfo = JSON.stringify({
        fps: Math.round(this.diagFrames / this.diagTime),
        calls: this.lastRenderCalls,
        triangles: this.lastRenderTriangles,
        geometries: info.memory.geometries,
        textures: info.memory.textures,
        dpr: this.renderer.getPixelRatio(),
        audio: {
          playing: this.engine.playing,
          trackIndex: this.engine.trackIndex,
          time: Number(this.engine.time.toFixed(2)),
          duration: Number(this.engine.duration.toFixed(2)),
          unavailable: [...this.engine.unavailable],
          contextState: this.engine.ctx?.state ?? 'locked',
          media: this.engine.diagnostics,
        },
      })
      this.diagTime = 0
      this.diagFrames = 0
    }

  }

  private getInteractiveHit() {
    return this.raycaster.intersectObjects(this.interactives, false)[0]
  }

  private animateCamera(toPosition: THREE.Vector3, toTarget: THREE.Vector3, duration: number) {
    const fromPosition = this.camera.position.clone()
    const fromTarget = this.controls.target.clone()
    tweens.add({
      duration,
      ease: easings.inOutCubic,
      onUpdate: (v) => {
        this.camera.position.lerpVectors(fromPosition, toPosition, v)
        this.controls.target.lerpVectors(fromTarget, toTarget, v)
        this.controls.update()
      },
    })
  }

  dispose() {
    this.disposed = true
    this.renderer.setAnimationLoop(null)
    window.removeEventListener('resize', this.onResize)
    window.removeEventListener('keydown', this.onKey)
    window.removeEventListener('blur', this.onBlur)
    this.controls.dispose()
    this.skinMgr.current?.dispose()
    this.composer.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}
