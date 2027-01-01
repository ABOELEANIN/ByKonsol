// Draws a small picture of every 3D model of My MAP for APP GRAPHICS SETTINGS: public/models/v1/<name>.glb gives
// public/models/v1/pictures/<name>.webp. Usage, after a model was added or changed: npm run map:model-pictures
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { chromium } from '@playwright/test'

const MODELS = 'public/models/v1'
const PAGE = `<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js"}}</script>
<script type="module">
import * as T from 'three'
import { GLTFLoader } from '/node_modules/three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from '/node_modules/three/examples/jsm/libs/meshopt_decoder.module.js'
import { RoomEnvironment } from '/node_modules/three/examples/jsm/environments/RoomEnvironment.js'
const view = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
view.setSize(384, 384)
const small = Object.assign(document.createElement('canvas'), { width: 192, height: 192 })
const around = new T.PMREMGenerator(view).fromScene(new RoomEnvironment()).texture
window.draw = async name => {
  const scene = new T.Scene()
  scene.environment = around
  const sun = new T.DirectionalLight(0xffffff, 2)
  sun.position.set(2, 4, 3)
  const { scene: model } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/${MODELS}/' + name + '.glb')
  scene.add(model, sun)
  const ball = new T.Box3().setFromObject(model).getBoundingSphere(new T.Sphere())
  const eye = new T.PerspectiveCamera(25, 1, ball.radius / 50, ball.radius * 20)
  eye.position.copy(ball.center).add(new T.Vector3(1, 0.65, 1).setLength(ball.radius * 4.1))
  eye.lookAt(ball.center)
  view.render(scene, eye)
  const g = small.getContext('2d')
  g.clearRect(0, 0, 192, 192)
  g.imageSmoothingQuality = 'high'
  g.drawImage(view.domElement, 0, 0, 192, 192)
  return small.toDataURL('image/webp', 0.85).split(',')[1]
}
window.ready = true
</script>`

mkdirSync(`${MODELS}/pictures`, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.PW_CHROMIUM || undefined,
  args: ['--enable-unsafe-swiftshader'],
})
const page = await browser.newPage()
page.on('pageerror', e => console.error(String(e)))
await page.route('http://models.test/**', route => {
  const path = decodeURIComponent(new URL(route.request().url()).pathname)
  if (path === '/') return route.fulfill({ contentType: 'text/html', body: PAGE })
  return route.fulfill({
    contentType: path.endsWith('.js') ? 'text/javascript' : 'model/gltf-binary',
    body: readFileSync('.' + path),
  })
})
await page.goto('http://models.test/')
await page.waitForFunction(() => window.ready)
const names = readdirSync(MODELS).filter(f => f.endsWith('.glb'))
for (const file of names) {
  const name = file.replace('.glb', '')
  const picture = await page.evaluate(n => window.draw(n), name)
  writeFileSync(`${MODELS}/pictures/${name}.webp`, Buffer.from(picture, 'base64'))
}
await browser.close()
console.log(`${names.length} pictures drawn`)
