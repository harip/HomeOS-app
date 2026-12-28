import ExpoModulesCore
import SceneKit
import UIKit

/// A flat shape pulled straight up. See src/home/solids.ts.
struct Solid: Decodable {
  struct Spot: Decodable {
    var x: Float
    var y: Float
  }
  var kind: String
  var id: String
  var points: [Spot]
  var tris: [Int]
  var bottom: Float
  var top: Float
  /// These are only there for the lifelike view.
  struct Piece: Decodable {
    var name: String
    var x: Float
    var y: Float
    var width: Float
    var depth: Float
    var angle: Float
  }
  var look: String?
  var turn: Float?
  var piece: Piece?
}

enum Model {
  /// Colors for a face looking up, toward the light, and away from it.
  private static let paint: [String: [SIMD4<Float>]] = [
    "wall": [rgb(0xFFFFFF), rgb(0xE9E9EC), rgb(0xD3D3D8)],
    "floor": [rgb(0xF0EEEA), rgb(0xDADADF), rgb(0xC8C8CE)],
    "thing": [rgb(0xE4E4E8), rgb(0xD2D2D7), rgb(0xBEBEC4)],
    "glass": [rgb(0x8CB9E1, 0.55), rgb(0x8CB9E1, 0.55), rgb(0x7FAFDA, 0.55)],
    "door": [rgb(0xE9DFD0), rgb(0xDDD0BD), rgb(0xCDBFA9)],
  ]

  private static func rgb(_ hex: UInt32, _ alpha: Float = 1) -> SIMD4<Float> {
    SIMD4(Float(hex >> 16 & 0xFF) / 255, Float(hex >> 8 & 0xFF) / 255, Float(hex & 0xFF) / 255, alpha)
  }

  private struct Mesh {
    var points: [SCNVector3] = []
    var normals: [SCNVector3] = []
    var colors: [SIMD4<Float>] = []
    /// Where each corner falls on a picture of the material, in meters.
    var places: [CGPoint] = []
    var order: [Int32] = []

    mutating func face(_ corners: [SIMD3<Float>], _ normal: SIMD3<Float>, _ color: SIMD4<Float>, tris: [Int32], on places: [SIMD2<Float>]) {
      let first = Int32(points.count)
      points += corners.map { SCNVector3($0) }
      normals += Array(repeating: SCNVector3(normal), count: corners.count)
      colors += Array(repeating: color, count: corners.count)
      self.places += places.map { CGPoint(x: CGFloat($0.x), y: CGFloat($0.y)) }
      order += tris.map { first + $0 }
    }
  }

  private static func linear(_ c: SIMD4<Float>) -> SIMD4<Float> {
    let f = { (v: Float) in v <= 0.04045 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4) }
    return SIMD4(f(c.x), f(c.y), f(c.z), c.w)
  }

  private static func add(_ solid: Solid, to mesh: inout Mesh) {
    guard solid.points.count > 2, solid.tris.count > 2, solid.top > solid.bottom else { return }
    let colors = (paint[solid.kind] ?? paint["thing"]!).map(linear)
    var points = solid.points.map { SIMD2($0.x, $0.y) }
    var tris = solid.tris
    var area: Float = 0
    for i in 0..<points.count {
      let (p, q) = (points[i], points[(i + 1) % points.count])
      area += p.x * q.y - q.x * p.y
    }
    if area < 0 {
      points.reverse()
      tris = tris.map { points.count - 1 - $0 }
    }
    let high = { (p: SIMD2<Float>) in SIMD3(p.x, solid.top, p.y) }
    let low = { (p: SIMD2<Float>) in SIMD3(p.x, solid.bottom, p.y) }
    let turn = SIMD2(cos(solid.turn ?? 0), sin(solid.turn ?? 0))
    let flat = points.map { SIMD2(simd_dot($0, turn), simd_dot($0, SIMD2(-turn.y, turn.x))) }
    var top: [Int32] = []
    for i in stride(from: 0, to: tris.count - 2, by: 3) {
      let (a, b, c) = (points[tris[i]], points[tris[i + 1]], points[tris[i + 2]])
      let turn = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
      // Seen from above, y on the page is z here, so the order flips.
      top += turn > 0 ? [tris[i], tris[i + 2], tris[i + 1]].map(Int32.init) : [tris[i], tris[i + 1], tris[i + 2]].map(Int32.init)
    }
    mesh.face(points.map(high), [0, 1, 0], colors[0], tris: top, on: flat)
    mesh.face(points.map(low), [0, -1, 0], colors[2], tris: stride(from: 0, to: top.count, by: 3).flatMap { [top[$0], top[$0 + 2], top[$0 + 1]] }, on: flat)
    let light = simd_normalize(SIMD2<Float>(-0.8, 0.6))
    for i in 0..<points.count {
      let (p, q) = (points[i], points[(i + 1) % points.count])
      let d = q - p
      guard simd_length(d) > 1e-5 else { continue }
      let out = simd_normalize(SIMD2(d.y, -d.x))
      let bright = (simd_dot(out, light) + 1) / 2
      let color = colors[2] + (colors[1] - colors[2]) * bright
      mesh.face([low(p), low(q), high(q), high(p)], [out.x, 0, out.y], color, tris: [0, 2, 1, 0, 3, 2], on: [
        SIMD2(0, solid.bottom), SIMD2(simd_length(d), solid.bottom), SIMD2(simd_length(d), solid.top), SIMD2(0, solid.top),
      ])
    }
  }

  /// One solid with room for a material.
  static func shape(_ solid: Solid) -> SCNGeometry? {
    var mesh = Mesh()
    add(solid, to: &mesh)
    return mesh.order.isEmpty ? nil : geometry(mesh, painted: false)
  }

  private static func geometry(_ mesh: Mesh, painted: Bool) -> SCNGeometry {
    var sources = [SCNGeometrySource(vertices: mesh.points), SCNGeometrySource(normals: mesh.normals), SCNGeometrySource(textureCoordinates: mesh.places)]
    if painted {
      let data = mesh.colors.withUnsafeBufferPointer { Data(buffer: $0) }
      sources.append(SCNGeometrySource(
        data: data, semantic: .color, vectorCount: mesh.colors.count, usesFloatComponents: true,
        componentsPerVector: 4, bytesPerComponent: 4, dataOffset: 0, dataStride: 16))
    }
    return SCNGeometry(sources: sources, elements: [SCNGeometryElement(indices: mesh.order, primitiveType: .triangles)])
  }

  /// Painted like a paper model, with fixed shades, so it looks the same from any side.
  static func node(_ solids: [Solid]) -> SCNNode {
    let result = SCNNode()
    for glass in [false, true] {
      var mesh = Mesh()
      for solid in solids where (solid.kind == "glass") == glass { add(solid, to: &mesh) }
      guard !mesh.order.isEmpty else { continue }
      let shape = geometry(mesh, painted: true)
      let material = SCNMaterial()
      material.lightingModel = .constant
      material.isDoubleSided = glass
      if glass {
        material.transparency = 0.55
        material.writesToDepthBuffer = false
      }
      shape.materials = [material]
      let node = SCNNode(geometry: shape)
      node.renderingOrder = glass ? 1 : 0
      result.addChildNode(node)
    }
    return result
  }

  /// A 3D file other apps can open, in meters.
  static func write(_ solids: [Solid], to url: URL) throws {
    let scene = SCNScene()
    for kind in Set(solids.map(\.kind)).sorted() {
      var mesh = Mesh()
      for solid in solids where solid.kind == kind { add(solid, to: &mesh) }
      guard !mesh.order.isEmpty else { continue }
      let shape = geometry(mesh, painted: false)
      let c = (paint[kind] ?? paint["thing"]!)[0]
      let material = SCNMaterial()
      material.lightingModel = .physicallyBased
      material.name = kind
      material.diffuse.contents = UIColor(red: CGFloat(c.x), green: CGFloat(c.y), blue: CGFloat(c.z), alpha: 1)
      material.roughness.contents = 0.9
      material.metalness.contents = 0.0
      if kind == "glass" { material.transparency = 0.5 }
      shape.materials = [material]
      let node = SCNNode(geometry: shape)
      node.name = kind
      scene.rootNode.addChildNode(node)
    }
    guard scene.write(to: url, options: nil, delegate: nil, progressHandler: nil) else {
      throw CocoaError(.fileWriteUnknown)
    }
  }
}

/// The dollhouse. One finger turns it, two fingers move, zoom and twist it, and a tap picks a point.
final class ModelView: ExpoView, UIGestureRecognizerDelegate {
  let onPick = EventDispatcher()

  var solids = "" { didSet { if solids != oldValue { stale = true } } }
  var picked: [String] = [] { didSet { if picked != oldValue { stale = true } } }
  /// Lifelike materials and light, or the plain paper look for small live pictures.
  var real = false { didSet { if real != oldValue { stale = true } } }
  var still = false { didSet { view.isUserInteractionEnabled = !still } }
  var measure = "" { didSet { if measure != oldValue { staleLine = true } } }

  private let view = SCNView()
  private let eye = SCNNode()
  private let sun = Lifelike.lights()
  private var content = SCNNode()
  private var line = SCNNode()
  private let shadow = SCNNode()
  private var framed: (flat: SIMD2<Float>, across: Float, radius: Float)?
  private var shape: CGSize = .zero
  private var stale = false
  private var staleLine = false
  /// Everything is drawn around the middle of the home.
  private var middle = SIMD3<Float>()
  private var size = SIMD3<Float>()

  private var look = Look()
  /// Keeps the model moving for a moment after the fingers lift.
  private var glide: CADisplayLink?
  private var pushed: (speed: CGPoint, middle: CGPoint?, time: CFTimeInterval)?
  private let angle: Float = 24 * .pi / 180

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    let scene = SCNScene()
    let camera = SCNCamera()
    camera.fieldOfView = 24
    camera.zNear = 0.1
    camera.zFar = 500
    eye.camera = camera
    for node in [eye, sun, shadow, content, line] { scene.rootNode.addChildNode(node) }
    view.scene = scene
    view.pointOfView = eye
    view.backgroundColor = .clear
    view.isOpaque = false
    view.antialiasingMode = .multisampling4X
    addSubview(view)
    let hands = Hands()
    hands.delegate = self
    hands.onDown = { [weak self] in self?.settle() }
    hands.onSpin = { [weak self] d in self?.spin(d) }
    hands.onHold = { [weak self] from, to, spread, twist in
      guard let self else { return }
      look.hold(from: seen(from), to: seen(to), spread: Float(spread), twist: Float(twist))
      aim()
    }
    hands.onThrow = { [weak self] speed, middle in self?.push(speed, middle) }
    view.addGestureRecognizer(hands)
    let tap = UITapGestureRecognizer(target: self, action: #selector(tapped))
    tap.require(toFail: hands)
    view.addGestureRecognizer(tap)
    clipsToBounds = true
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    view.frame = bounds
    if bounds.size != shape {
      shape = bounds.size
      frame()
    }
  }

  /// Called once after any change, so the model is built only once.
  func update() {
    if stale { build() }
    if stale || staleLine { drawLine() }
    stale = false
    staleLine = false
  }

  private func build() {
    let solids = (try? JSONDecoder().decode([Solid].self, from: Data(self.solids.utf8))) ?? []
    content.removeFromParentNode()
    content = real ? Lifelike.node(solids, picked: Set(picked)) : Model.node(solids)
    view.scene?.rootNode.addChildNode(content)
    view.scene?.lightingEnvironment.contents = real ? Lifelike.surroundings : nil
    view.scene?.lightingEnvironment.intensity = 0.95
    sun.isHidden = !real
    eye.camera?.screenSpaceAmbientOcclusionIntensity = real ? 0.6 : 0
    eye.camera?.screenSpaceAmbientOcclusionRadius = 0.25
    eye.camera?.screenSpaceAmbientOcclusionBias = 0.06
    eye.camera?.screenSpaceAmbientOcclusionDepthThreshold = 0.1
    let points = solids.flatMap { s in s.points.flatMap { [SIMD3($0.x, s.bottom, $0.y), SIMD3($0.x, s.top, $0.y)] } }
    guard let first = points.first else {
      framed = nil
      shadow.geometry = nil
      return
    }
    let low = points.reduce(first) { simd_min($0, $1) }
    let high = points.reduce(first) { simd_max($0, $1) }
    let center = (low + high) / 2
    size = high - low
    let radius = max(simd_length(size) / 2, 0.5)
    let across = max(simd_length(SIMD2(size.x, size.z)) / 2, 0.5)
    let flat = SIMD2(center.x, center.z)
    middle = center
    content.simdPosition = -center
    ground()
    // A live model grows while scanning. Only move the camera when it no longer fits.
    // Height doesn't count, so cutting the walls keeps the view the person turned to.
    let fits = framed.map { abs(across - $0.across) < $0.across * 0.04 && simd_distance(flat, $0.flat) < across * 0.05 } ?? false
    if !fits {
      framed = (flat, across, radius)
      frame()
    }
  }

  // MARK: Looking around

  /// Shows the whole model from the usual side.
  private func frame() {
    guard let framed, bounds.width > 0, bounds.height > 0 else { return }
    let aspect = Float(bounds.width / bounds.height)
    let across = aspect < 1 ? atan(tan(angle / 2) * aspect) : angle / 2
    // A tall view is only as wide as the house, so leave room at the sides.
    let whole = framed.radius / sin(across) * (aspect < 1 ? 1.1 : 0.95)
    look = Look(far: whole, whole: whole, size: SIMD2(size.x, size.z))
    settle()
    aim()
  }

  private func aim() {
    eye.simdPosition = look.eye
    // With `up` given. Without it, SceneKit keeps the camera's last slant and the home leans over more with every drag.
    eye.simdLook(at: look.target, up: [0, 1, 0], localFront: [0, 0, -1])
  }

  /// A point on the screen as Look measures it.
  private func seen(_ p: CGPoint) -> SIMD2<Float> {
    let grain = 2 * tan(angle / 2) / Float(max(bounds.height, 1))
    return SIMD2(Float(p.x - bounds.midX), -Float(p.y - bounds.midY)) * grain
  }

  private func spin(_ d: CGPoint) {
    look.spin(right: Float(d.x), down: Float(d.y))
    aim()
  }

  /// For the buttons. Zero goes back to the whole model.
  func zoom(_ by: Double) {
    settle()
    SCNTransaction.begin()
    SCNTransaction.animationDuration = UIAccessibility.isReduceMotionEnabled ? 0 : 0.25
    if by > 0 {
      look.hold(from: .zero, to: .zero, spread: Float(by))
      aim()
    } else {
      frame()
    }
    SCNTransaction.commit()
  }

  private func push(_ speed: CGPoint, _ middle: CGPoint?) {
    guard hypot(speed.x, speed.y) > 60, !UIAccessibility.isReduceMotionEnabled else { return }
    settle()
    pushed = (speed, middle, CACurrentMediaTime())
    glide = CADisplayLink(target: self, selector: #selector(glided))
    glide?.add(to: .main, forMode: .common)
  }

  @objc private func glided() {
    guard var now = pushed, window != nil else { return settle() }
    let time = CACurrentMediaTime()
    let step = min(time - now.time, 0.05)
    let d = CGPoint(x: now.speed.x * step, y: now.speed.y * step)
    if let from = now.middle {
      look.hold(from: seen(from), to: seen(CGPoint(x: from.x + d.x, y: from.y + d.y)))
      aim()
    } else {
      spin(d)
    }
    let slower = exp(-5 * step)
    now.speed = CGPoint(x: now.speed.x * slower, y: now.speed.y * slower)
    now.time = time
    pushed = now
    if hypot(now.speed.x, now.speed.y) < 8 { settle() }
  }

  private func settle() {
    glide?.invalidate()
    glide = nil
    pushed = nil
  }

  /// A display link holds on to the view, so stop it when the page goes away.
  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil { settle() }
  }

  /// A page that scrolls waits for the model, or it would take the drag. Swiping back from the edge still works.
  func gestureRecognizer(_ one: UIGestureRecognizer, shouldBeRequiredToFailBy other: UIGestureRecognizer) -> Bool {
    other.view !== view && other is UIPanGestureRecognizer && !(other is UIScreenEdgePanGestureRecognizer)
  }

  private func ground() {
    let plane = SCNPlane(width: CGFloat(size.x * 1.4), height: CGFloat(size.z * 1.4))
    let material = SCNMaterial()
    material.lightingModel = .constant
    material.diffuse.contents = Self.softShadow
    material.writesToDepthBuffer = false
    plane.materials = [material]
    shadow.geometry = plane
    shadow.renderingOrder = -1
    shadow.simdEulerAngles = [-.pi / 2, 0, 0]
    shadow.simdPosition = [0, -size.y / 2 - 0.01, 0]
  }

  private static let softShadow: UIImage = {
    let size = CGSize(width: 256, height: 256)
    let format = UIGraphicsImageRendererFormat()
    format.scale = 1
    return UIGraphicsImageRenderer(size: size, format: format).image { context in
      let box = CGRect(x: 44, y: 44, width: 168, height: 168)
      // Only the shadow of an offscreen square is drawn.
      context.cgContext.setShadow(
        offset: CGSize(width: 1000, height: 0), blur: 60, color: UIColor(red: 0.16, green: 0.2, blue: 0.3, alpha: 0.32).cgColor)
      UIColor.black.setFill()
      context.cgContext.fill(box.offsetBy(dx: -1000, dy: 0))
    }
  }()

  /// Points as x, y on the plan and height.
  private func drawLine() {
    line.removeFromParentNode()
    line = SCNNode()
    line.simdPosition = -middle
    view.scene?.rootNode.addChildNode(line)
    let points = ((try? JSONDecoder().decode([[Float]].self, from: Data(measure.utf8))) ?? [])
      .filter { $0.count == 3 }.map { SIMD3($0[0], $0[2], $0[1]) }
    let material = SCNMaterial()
    material.lightingModel = .constant
    material.diffuse.contents = UIColor(red: 0, green: 0.4, blue: 0.8, alpha: 1)
    // Always in front, so a wall never hides the measurement.
    material.readsFromDepthBuffer = false
    func put(_ shape: SCNGeometry, _ change: (SCNNode) -> Void) {
      shape.materials = [material]
      let node = SCNNode(geometry: shape)
      node.renderingOrder = 5
      change(node)
      line.addChildNode(node)
    }
    for p in points { put(SCNSphere(radius: 0.08)) { $0.simdPosition = p } }
    if points.count == 2, simd_distance(points[0], points[1]) > 0.01 {
      let d = points[1] - points[0]
      put(SCNCylinder(radius: 0.03, height: CGFloat(simd_length(d)))) {
        $0.simdPosition = (points[0] + points[1]) / 2
        $0.simdOrientation = simd_quatf(from: [0, 1, 0], to: simd_normalize(d))
      }
    }
  }

  @objc private func tapped(_ tap: UITapGestureRecognizer) {
    let p = tap.location(in: view)
    // A finger is wider than a wall seen from above, so a near miss counts too.
    let tries = [(0, 0), (0, -10), (0, 10), (-10, 0), (10, 0)].map { CGPoint(x: p.x + $0.0, y: p.y + $0.1) }
    let options: [SCNHitTestOption: Any] = [.rootNode: content, .searchMode: SCNHitTestSearchMode.closest.rawValue]
    guard let hit = tries.lazy.compactMap({ self.view.hitTest($0, options: options).first }).first else {
      onPick(["x": 0.0, "y": 0.0, "z": 0.0, "kind": "", "id": ""])
      return
    }
    let spot = SIMD3<Float>(hit.worldCoordinates) + middle
    var node: SCNNode? = hit.node
    while let now = node, now.name == nil { node = now.parent }
    let name = (node?.name ?? "").split(separator: " ", maxSplits: 1).map(String.init)
    onPick(["x": Double(spot.x), "y": Double(spot.z), "z": Double(spot.y), "kind": name.first ?? "", "id": name.count > 1 ? name[1] : ""])
  }
}
