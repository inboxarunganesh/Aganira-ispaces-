import {
  AnimationMixer,
  Bone,
  Box3,
  Matrix4,
  Material,
  Mesh,
  SkinnedMesh,
  Texture,
  CircleGeometry,
  Group,
  LoopOnce,
  LoopRepeat,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
  type AnimationAction,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import type { GuideId } from './config'

/** A clip name in the model (walk, run, idle, wave, present, agree, jump, climbUp, ...), or 'point' (done in code). */
export type Pose = string

/** Older model files used these clip names; newer ones use the pose names directly. */
const LEGACY: Record<string, string> = {
  walk: 'Walking',
  run: 'Running',
  wave: 'Big_Wave_Hello',
  jump: 'Hop_with_Arms_Raised',
  heart: 'Big_Heart_Gesture',
}
/** Clips that loop; everything else plays once and holds its last frame. */
const LOOPING = new Set(['walk', 'run', 'idle', 'wave', 'hang', 'sneak', 'present', 'agree', 'hipTalk', 'raiseTalk'])
function clipAction(rig: Rig, pose: string) {
  return rig.actions.get(pose) ?? (LEGACY[pose] ? rig.actions.get(LEGACY[pose]) : undefined)
}

type Bones = {
  hips: Bone
  spine: Bone
  spine1: Bone
  neck: Bone
  head: Bone
  spine2: Bone
  leftArm: Bone
  leftForeArm: Bone
  rightArm: Bone
  rightForeArm: Bone
}

export type Rig = {
  who: GuideId
  root: Group
  mixer: AnimationMixer
  bones: Bones
  bind: Map<Bone, Quaternion>
  hipsRest: Vector3
  model: Group
  modelBaseY: number
  /** Root yaw that points the nose at +Z, toward the camera. */
  faceYaw: number
  /** Nose direction in root space at yaw 0, from the face vertices. */
  nose: Vector3
  /** Local Z drop for the right upper arm. The left arm uses the opposite sign. */
  armDrop: number
  /** Head, hands, and feet, resolved once. */
  pins: Bone[]
  /** Cached world-space gap between the lowest vertex and the root. */
  plant: number
  plantPose: Pose | null
  current: string | null
  actions: Map<string, AnimationAction>
  /** When set, the wave clip is held at this time instead of looping on its own. */
  waveTime?: number
  /** When set, the current clip is held at this time (seconds) instead of playing on its own. */
  manualTime?: number
}

const loader = new GLTFLoader()
loader.setMeshoptDecoder(MeshoptDecoder)

const localTarget = new Vector3()
const footBox = new Box3()
const rootPoint = new Vector3()

/** Meshy's own rig names some bones differently from Mixamo's. */
const ALIASES: Record<string, string> = { Spine1: 'Spine01', Spine2: 'Spine02', Neck: 'neck' }
/** Mixamo names keep a colon in the file and lose it after the glTF loader; Meshy rigs have no prefix at all. */
export function guideBone(root: Group, name: string) {
  const bare = name.replace(/^mixamorig:?/, '')
  return (root.getObjectByName(name) ??
    root.getObjectByName(name.replaceAll(':', '')) ??
    root.getObjectByName(bare) ??
    (ALIASES[bare] ? root.getObjectByName(ALIASES[bare]) : undefined)) as Bone | undefined
}

function bone(root: Group, name: string) {
  const found = guideBone(root, name)
  if (!found) throw new Error(`Missing bone ${name}`)
  return found
}

export async function loadGuide(who: GuideId): Promise<Rig> {
  await MeshoptDecoder.ready
  const gltf = await loader.loadAsync(`/guides/${who.toLowerCase()}.glb`)
  const model = gltf.scene
  model.name = who
  model.updateMatrixWorld(true)
  const box = new Box3().setFromObject(model)
  const height = Math.max(0.001, box.max.y - box.min.y)
  model.scale.setScalar(1 / height)
  model.updateMatrixWorld(true)
  const fittedBox = new Box3().setFromObject(model)
  model.position.y -= fittedBox.min.y

  const root = new Group()
  root.add(model)
  const shadow = new Mesh(
    new CircleGeometry(0.22, 20),
    new MeshBasicMaterial({ color: 0x1c1e18, transparent: true, opacity: 0.28, depthWrite: false }),
  )
  shadow.scale.set(1, 0.28, 1)
  shadow.position.set(0, 0.008, 0)
  root.add(shadow)

  const bones: Bones = {
    hips: bone(model, 'mixamorig:Hips'),
    spine: bone(model, 'mixamorig:Spine'),
    spine1: bone(model, 'mixamorig:Spine1'),
    neck: bone(model, 'mixamorig:Neck'),
    head: bone(model, 'mixamorig:Head'),
    spine2: bone(model, 'mixamorig:Spine2'),
    leftArm: bone(model, 'mixamorig:LeftArm'),
    leftForeArm: bone(model, 'mixamorig:LeftForeArm'),
    rightArm: bone(model, 'mixamorig:RightArm'),
    rightForeArm: bone(model, 'mixamorig:RightForeArm'),
  }
  const bind = new Map<Bone, Quaternion>()
  model.traverse((obj) => {
    if (obj.type !== 'Bone') return
    bind.set(obj as Bone, obj.quaternion.clone())
  })

  const nose = noseDirection(model, bones.head)
  // Camera sits on +Z. Yaw that turns the measured nose onto +Z. Same rule for both guides.
  const faceYaw = Math.atan2(-nose.x, nose.z)
  const armDrop = solveArmDrop(model, bones, bind)
  const pins = ['mixamorig:Head', 'mixamorig:LeftHand', 'mixamorig:RightHand', 'mixamorig:LeftFoot', 'mixamorig:RightFoot']
    .map((name) => guideBone(model, name))
    .filter((joint): joint is Bone => Boolean(joint))

  const mixer = new AnimationMixer(model)
  const actions = new Map<string, AnimationAction>()
  for (const clip of gltf.animations) actions.set(clip.name, mixer.clipAction(clip))

  return {
    who,
    root,
    mixer,
    bones,
    bind,
    hipsRest: bones.hips.position.clone(),
    model,
    modelBaseY: model.position.y,
    faceYaw,
    nose,
    armDrop,
    pins,
    plant: 0,
    plantPose: null,
    current: null,
    actions,
  }
}

function isTexture(value: unknown): value is Texture {
  return Boolean(value && typeof value === 'object' && (value as Texture).isTexture)
}

export function disposeRig(rig: Rig) {
  rig.mixer.stopAllAction()
  rig.mixer.uncacheRoot(rig.model)
  rig.root.traverse((obj) => {
    const mesh = obj as Mesh
    mesh.geometry?.dispose()
    const material = mesh.material as Material | Material[] | undefined
    if (!material) return
    const list = Array.isArray(material) ? material : [material]
    for (const item of list) {
      for (const value of Object.values(item)) {
        if (isTexture(value)) value.dispose()
      }
      item.dispose()
    }
  })
}

function play(rig: Rig, pose: string) {
  if (rig.current === pose) return
  const next = clipAction(rig, pose)
  if (!next) return
  const looping = LOOPING.has(pose)
  next.reset()
  next.setLoop(looping ? LoopRepeat : LoopOnce, looping ? Infinity : 1)
  next.clampWhenFinished = !looping
  // The old wave clip opens and closes on the T-pose. Start on the raised hand.
  if (pose === 'wave' && !rig.actions.has('wave')) next.time = 1.75
  if (rig.current) clipAction(rig, rig.current)?.fadeOut(0.28)
  next.fadeIn(0.28).play()
  rig.current = pose
}

function release(rig: Rig) {
  if (!rig.current) return
  clipAction(rig, rig.current)?.fadeOut(0.22)
  rig.current = null
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value))
}

function directionFrom(joint: Bone, target: Vector3) {
  const parent = joint.parent
  if (!parent) return null
  parent.updateWorldMatrix(true, false)
  localTarget.copy(target)
  parent.worldToLocal(localTarget).sub(joint.position)
  return localTarget
}

const worldForward = new Vector3()
const worldQuat = new Quaternion()

/** World direction of the nose. +Z means the face points at the camera. */
export function faceDirection(rig: Rig) {
  rig.root.getWorldQuaternion(worldQuat)
  return worldForward.copy(rig.nose).applyQuaternion(worldQuat)
}

function glance(joint: Bone, target: Vector3, weight: number) {
  const dir = directionFrom(joint, target)
  if (!dir) return
  // Pitch only. Yaw here was turning the face away from the camera.
  const pitch = clamp(Math.atan2(-dir.y, Math.hypot(dir.x, dir.z)), -0.22, 0.18) * weight
  joint.rotateX(pitch)
}

const skinPoint = new Vector3()
const skinTmp = new Vector3()
const skinAcc = new Vector3()
const skinSum = new Vector3()
const skinMatrix = new Matrix4()

/**
 * Horizontal offset from the head bone to the average of the head's own vertices.
 * That offset is the nose, in root space. It does not use the headfront helper.
 */
function noseDirection(model: Group, head: Bone) {
  let mesh: SkinnedMesh | null = null
  model.traverse((obj) => {
    if ((obj as SkinnedMesh).isSkinnedMesh && !mesh) mesh = obj as SkinnedMesh
  })
  const fallback = new Vector3(0, 0, 1)
  if (!mesh) return fallback
  const skinned = mesh as SkinnedMesh
  skinned.skeleton.update()
  const headIndex = skinned.skeleton.bones.indexOf(head)
  const position = skinned.geometry.attributes.position
  const skinIndex = skinned.geometry.attributes.skinIndex
  const skinWeight = skinned.geometry.attributes.skinWeight
  if (!position || !skinIndex || !skinWeight || headIndex < 0) return fallback
  const bones = skinned.skeleton.boneMatrices
  if (!bones) return fallback
  skinSum.set(0, 0, 0)
  let count = 0
  for (let i = 0; i < position.count; i++) {
    let weightOnHead = 0
    for (let k = 0; k < 4; k++) {
      if (skinIndex.getComponent(i, k) === headIndex) weightOnHead += skinWeight.getComponent(i, k)
    }
    if (weightOnHead < 0.6) continue
    skinPoint.fromBufferAttribute(position, i).applyMatrix4(skinned.bindMatrix)
    skinAcc.set(0, 0, 0)
    for (let k = 0; k < 4; k++) {
      const weight = skinWeight.getComponent(i, k)
      if (weight === 0) continue
      skinMatrix.fromArray(bones, skinIndex.getComponent(i, k) * 16)
      skinTmp.copy(skinPoint).applyMatrix4(skinMatrix).multiplyScalar(weight)
      skinAcc.add(skinTmp)
    }
    skinAcc.applyMatrix4(skinned.bindMatrixInverse).applyMatrix4(skinned.matrixWorld)
    skinSum.add(skinAcc)
    count += 1
  }
  if (!count) return fallback
  const nose = skinSum.multiplyScalar(1 / count).clone()
  head.getWorldPosition(skinPoint)
  nose.sub(skinPoint)
  nose.y = 0
  if (nose.lengthSq() < 1e-8) return fallback
  return nose.normalize()
}

const dropHand = new Vector3()
const dropHip = new Vector3()
const dropThigh = new Vector3()

/**
 * Local Z angle that sets the right wrist just outside the right thigh.
 * Positive Z brings this rig's right arm inward; the left arm mirrors it.
 */
function solveArmDrop(model: Group, joints: Bones, bind: Map<Bone, Quaternion>) {
  const right = joints.rightArm
  const fore = joints.rightForeArm
  const hand = bone(model, 'mixamorig:RightHand')
  const thigh = bone(model, 'mixamorig:RightUpLeg')
  const restArm = bind.get(right)
  const restFore = bind.get(fore)
  if (!restArm || !restFore) return 0.4
  joints.hips.getWorldPosition(dropHip)
  thigh.getWorldPosition(dropThigh)
  const outward = Math.sign(dropHip.x - dropThigh.x) || 1
  const targetX = dropThigh.x - outward * 0.09
  let best = 0.35
  let bestErr = Infinity
  for (let step = 0; step <= 46; step += 1) {
    const angle = (step / 46) * 0.85
    right.quaternion.copy(restArm)
    fore.quaternion.copy(restFore)
    right.rotateZ(angle)
    fore.rotateX(0.22)
    model.updateMatrixWorld(true)
    hand.getWorldPosition(dropHand)
    const sameSide = (dropHip.x - dropHand.x) * outward > 0.02
    if (!sameSide) continue
    const err = Math.abs(dropHand.x - targetX) + Math.abs(dropHand.z - dropThigh.z) * 0.4
    if (err < bestErr) {
      bestErr = err
      best = angle
    }
  }
  right.quaternion.copy(restArm)
  fore.quaternion.copy(restFore)
  return best
}

/** Arms hang from the bind pose. Left and right take opposite local Z signs. */
function relaxArms(rig: Rig) {
  const { leftArm, leftForeArm, rightArm, rightForeArm } = rig.bones
  const pose = (joint: Bone) => {
    const rest = rig.bind.get(joint)
    if (rest) joint.quaternion.copy(rest)
  }
  pose(rightArm)
  pose(leftArm)
  pose(rightForeArm)
  pose(leftForeArm)
  rightArm.rotateZ(rig.armDrop)
  leftArm.rotateZ(-rig.armDrop)
  rightForeArm.rotateX(0.22)
  leftForeArm.rotateX(0.22)
}

/** Extra local rotation on the relaxed right arm only, lifting that hand forward. */
function pointArm(rig: Rig) {
  const { rightArm, rightForeArm } = rig.bones
  rightArm.rotateX(0.72)
  rightForeArm.rotateX(0.28)
}

export function updateGuide(rig: Rig, pose: Pose, dt: number, time: number, target: Vector3, reduce: boolean) {
  if (reduce) {
    release(rig)
    rig.mixer.stopAllAction()
    for (const [joint, rest] of rig.bind) joint.quaternion.copy(rest)
    rig.bones.hips.position.copy(rig.hipsRest)
    relaxArms(rig)
    if (pose === 'point') pointArm(rig)
    return
  }

  // Newer models carry a real idle clip; older ones get a procedural idle.
  const procedural = pose === 'point' || (pose === 'idle' && !rig.actions.has('idle'))
  if (procedural) release(rig)
  else play(rig, pose)
  const cur = rig.current ? clipAction(rig, rig.current) : undefined
  if (cur) {
    if (rig.manualTime !== undefined) {
      cur.paused = true
      cur.time = Math.min(rig.manualTime, cur.getClip().duration - 1e-3)
    } else if (cur.paused && pose !== 'wave') cur.paused = false
  }
  if (pose === 'wave' && !rig.actions.has('wave')) {
    const wave = clipAction(rig, 'wave')
    if (wave && rig.waveTime !== undefined) {
      // Driven by the caller: a slow, smooth sweep through the raised-hand part of the clip.
      wave.paused = true
      wave.time = rig.waveTime
    } else if (wave && (wave.time < 1.68 || wave.time > 1.92)) wave.time = 1.75
  }
  rig.mixer.update(dt)

  const { hips, spine, spine1, spine2, neck, head } = rig.bones
  // Clips carry root motion. Keep the body on its mark so a wave cannot walk off the screen.
  hips.position.x = rig.hipsRest.x
  hips.position.z = rig.hipsRest.z
  if (pose === 'wave') {
    for (const joint of [hips, spine, spine1, spine2]) {
      const rest = rig.bind.get(joint)
      if (rest) joint.quaternion.slerp(rest, 0.84)
    }
  }
  if (procedural) {
    for (const [joint, rest] of rig.bind) joint.quaternion.copy(rest)
    hips.position.copy(rig.hipsRest)
    relaxArms(rig)
    if (pose === 'idle') {
      hips.rotateZ(Math.sin(time * 1.25) * 0.045)
      spine.rotateX(Math.sin(time * 1.7) * 0.03)
      spine1.rotateX(Math.sin(time * 1.7 + 0.4) * 0.02)
    } else {
      pointArm(rig)
    }
    const neckRest = rig.bind.get(neck)
    const headRest = rig.bind.get(head)
    if (neckRest) neck.quaternion.copy(neckRest)
    if (headRest) head.quaternion.copy(headRest)
  }

  glance(neck, target, procedural ? 0.45 : 0.2)
  glance(head, target, procedural ? 0.7 : 0.28)
  rig.model.position.y = rig.modelBaseY
  if (rig.plantPose !== pose) {
    rig.plantPose = pose
    rig.root.updateWorldMatrix(true, true)
    footBox.setFromObject(rig.model)
    rig.plant = footBox.min.y - rig.root.getWorldPosition(rootPoint).y
  }
  if (rig.plant < 0) rig.model.position.y += -rig.plant / Math.abs(rig.root.scale.y || 1)
}
