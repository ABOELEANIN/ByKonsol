// Types of the three.js library. three.js itself is loaded on the first close-up (loadThree in closeup.ts),
// so the code receives the module as a value (T) and these names only describe it.
import type * as ThreeModule from 'three'

/** The three.js module as loadThree() hands it over. */
export type Three = typeof ThreeModule
export type Geo = ThreeModule.BufferGeometry
export type Mat4 = ThreeModule.Matrix4
export type Mat = ThreeModule.Material
export type Obj3D = ThreeModule.Object3D
export type Mesh = ThreeModule.Mesh
export type Vec3 = ThreeModule.Vector3
export type Tex = ThreeModule.Texture
export type Scene = ThreeModule.Scene
export type Camera = ThreeModule.PerspectiveCamera
export type Group = ThreeModule.Group
export type Color = ThreeModule.Color
export type Renderer = ThreeModule.WebGLRenderer
export type StdMat = ThreeModule.MeshStandardMaterial
export type LineSegments = ThreeModule.LineSegments
