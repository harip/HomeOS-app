import SceneKit
import UIKit

/// Draws the home with lifelike materials, furniture and light. The materials are examples: a scan has only shapes.
/// Everything is drawn in code, so there are no pictures to download or license.
enum Lifelike {
  // MARK: Materials

  private static func material(_ color: UInt32, rough: Double, metal: Double = 0, image: UIImage? = nil, meters: Double = 1) -> SCNMaterial {
    let m = SCNMaterial()
    m.lightingModel = .physicallyBased
    m.diffuse.contents = image ?? Self.color(color)
    m.roughness.contents = rough
    m.metalness.contents = metal
    if image != nil {
      m.diffuse.wrapS = .repeat
      m.diffuse.wrapT = .repeat
      m.diffuse.mipFilter = .linear
      m.diffuse.maxAnisotropy = 8
      m.diffuse.contentsTransform = SCNMatrix4MakeScale(Float(1 / meters), Float(1 / meters), 1)
    }
    return m
  }

  private static func color(_ hex: UInt32, _ shade: Double = 1) -> UIColor {
    let part = { (shift: UInt32) in min(1, Double(hex >> shift & 0xFF) / 255 * shade) }
    return UIColor(red: part(16), green: part(8), blue: part(0), alpha: 1)
  }

  private static let plaster = material(0xEFEBE4, rough: 0.95)
  private static let trim = material(0xF7F6F3, rough: 0.5)
  private static let doorWood: SCNMaterial = {
    let m = material(0, rough: 0.5, image: grain(0xC29A6E))
    // The grain of a door runs up and down.
    m.diffuse.contentsTransform = SCNMatrix4MakeRotation(.pi / 2, 0, 0, 1)
    return m
  }()
  private static let boards = material(0, rough: 0.42, image: boardsImage, meters: 2.4)
  private static let tiles = material(0, rough: 0.28, image: tilesImage, meters: 1.2)
  private static let oak = material(0, rough: 0.5, image: grain(0xB98A5A))
  private static let walnut = material(0, rough: 0.5, image: grain(0x7A5638))
  private static let sofaCloth = material(0, rough: 1, image: cloth(0x7F8C93))
  private static let cushion = material(0, rough: 1, image: cloth(0xC98B5E))
  private static let blanket = material(0, rough: 1, image: cloth(0x6D8497))
  private static let linen = material(0, rough: 1, image: cloth(0xF1EEE7))
  private static let cabinet = material(0xE4E2DB, rough: 0.5)
  private static let stone = material(0x4E4F52, rough: 0.25)
  private static let steel = material(0xC9CBCE, rough: 0.32, metal: 0.85)
  private static let black = material(0x141517, rough: 0.12)
  private static let ceramic = material(0xFAFAF8, rough: 0.12)
  private static let water = material(0xCFE0E6, rough: 0.05)
  private static let dark = material(0x2B2B2D, rough: 0.7)
  private static let picked = material(0x2F87E8, rough: 0.6)
  private static let glass: SCNMaterial = {
    let m = material(0xBFD9E6, rough: 0.05)
    m.transparency = 0.32
    m.isDoubleSided = true
    m.writesToDepthBuffer = false
    return m
  }()

  // MARK: Pictures

  /// The same numbers every time, so the floor never changes between views.
  private struct Dice: RandomNumberGenerator {
    var state: UInt64
    mutating func next() -> UInt64 {
      state = state &* 6364136223846793005 &+ 1442695040888963407
      return state ^ (state >> 31)
    }
  }

  private static func draw(_ size: Int, _ paint: (CGContext, CGFloat, inout Dice) -> Void) -> UIImage {
    let format = UIGraphicsImageRendererFormat()
    format.scale = 1
    format.opaque = true
    let side = CGFloat(size)
    return UIGraphicsImageRenderer(size: CGSize(width: side, height: side), format: format).image {
      var dice = Dice(state: UInt64(size))
      paint($0.cgContext, side, &dice)
    }
  }

  private static func streaks(_ context: CGContext, in box: CGRect, _ dice: inout Dice, count: Int) {
    context.saveGState()
    context.clip(to: box)
    for _ in 0..<count {
      let y = CGFloat.random(in: box.minY...box.maxY, using: &dice)
      let bend = CGFloat.random(in: -4...4, using: &dice)
      context.setStrokeColor(UIColor(red: 0.28, green: 0.17, blue: 0.08, alpha: .random(in: 0.03...0.13, using: &dice)).cgColor)
      context.setLineWidth(.random(in: 0.6...2.2, using: &dice))
      context.move(to: CGPoint(x: box.minX, y: y))
      context.addCurve(
        to: CGPoint(x: box.maxX, y: y), control1: CGPoint(x: box.minX + box.width / 3, y: y + bend),
        control2: CGPoint(x: box.minX + box.width * 2 / 3, y: y - bend))
      context.strokePath()
    }
    context.restoreGState()
  }

  private static let boardsImage = draw(1024) { context, side, dice in
    let rows = 16
    let high = side / CGFloat(rows)
    for row in 0..<rows {
      let start = CGFloat.random(in: 0...(side / 2), using: &dice)
      // Two boards a row. The last one runs over the edge and comes back on the other side.
      for board in 0..<2 {
        let shade = Double.random(in: 0.92...1.06, using: &dice)
        let seed = dice
        for shift in [0, -side] {
          var same = seed
          let box = CGRect(x: start + CGFloat(board) * side / 2 + shift, y: CGFloat(row) * high, width: side / 2, height: high)
          context.setFillColor(color(0xC39B6C, shade).cgColor)
          context.fill(box)
          streaks(context, in: box, &same, count: 16)
          context.setFillColor(UIColor(red: 0.2, green: 0.12, blue: 0.06, alpha: 0.5).cgColor)
          context.fill(CGRect(x: box.minX, y: box.minY, width: box.width, height: 1.5))
          context.fill(CGRect(x: box.minX, y: box.minY, width: 1.5, height: box.height))
        }
        _ = dice.next()
      }
    }
  }

  private static let tilesImage = draw(1024) { context, side, dice in
    context.setFillColor(color(0xB9B4AB).cgColor)
    context.fill(CGRect(x: 0, y: 0, width: side, height: side))
    let step = side / 3
    for x in 0..<3 {
      for y in 0..<3 {
        context.setFillColor(color(0xE2DED6, .random(in: 0.96...1.03, using: &dice)).cgColor)
        context.fill(CGRect(x: CGFloat(x) * step + 3, y: CGFloat(y) * step + 3, width: step - 6, height: step - 6))
      }
    }
  }

  private static func grain(_ hex: UInt32) -> UIImage {
    draw(512) { context, side, dice in
      let box = CGRect(x: 0, y: 0, width: side, height: side)
      context.setFillColor(color(hex).cgColor)
      context.fill(box)
      streaks(context, in: box, &dice, count: 110)
    }
  }

  private static func cloth(_ hex: UInt32) -> UIImage {
    draw(128) { context, side, dice in
      for x in stride(from: 0, to: side, by: 2) {
        for y in stride(from: 0, to: side, by: 2) {
          context.setFillColor(color(hex, .random(in: 0.92...1.06, using: &dice)).cgColor)
          context.fill(CGRect(x: x, y: y, width: 2, height: 2))
        }
      }
    }
  }

  /// Soft light from above with a bright window on one side, for reflections and shade.
  static let surroundings: UIImage = {
    let format = UIGraphicsImageRendererFormat()
    format.scale = 1
    format.opaque = true
    let size = CGSize(width: 512, height: 256)
    return UIGraphicsImageRenderer(size: size, format: format).image { renderer in
      let context = renderer.cgContext
      let colors = [color(0xFFFFFF), color(0xDDE3EA), color(0xB9B4AC), color(0x8F877C)].map(\.cgColor) as CFArray
      let sky = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: colors, locations: [0, 0.45, 0.55, 1])!
      context.drawLinearGradient(sky, start: .zero, end: CGPoint(x: 0, y: size.height), options: [])
      context.setFillColor(UIColor.white.cgColor)
      context.fill(CGRect(x: 90, y: 50, width: 90, height: 70))
    }
  }()

  static func lights() -> SCNNode {
    let sun = SCNLight()
    sun.type = .directional
    sun.intensity = 620
    sun.color = color(0xFFF3E2)
    sun.castsShadow = true
    sun.shadowMode = .forward
    sun.shadowMapSize = CGSize(width: 2048, height: 2048)
    sun.shadowSampleCount = 16
    sun.shadowRadius = 5
    sun.shadowBias = 4
    sun.shadowColor = UIColor(red: 0.08, green: 0.08, blue: 0.14, alpha: 0.55)
    let node = SCNNode()
    node.light = sun
    node.simdPosition = [-9, 20, 7]
    node.simdLook(at: .zero)
    return node
  }

  // MARK: The home

  /// Each part keeps its id as the node's name, so a tap can say what it hit.
  static func node(_ solids: [Solid], picked chosen: Set<String>) -> SCNNode {
    let result = SCNNode()
    for solid in solids {
      let node: SCNNode
      if let piece = solid.piece {
        node = furniture(piece, height: solid.top - solid.bottom).flattenedClone()
        node.simdPosition = [piece.x, solid.bottom, piece.y]
        node.simdEulerAngles = [0, -piece.angle, 0]
      } else if let shape = Model.shape(solid) {
        shape.materials = [chosen.contains(solid.id) && solid.kind != "floor" ? picked : surface(solid)]
        node = SCNNode(geometry: shape)
      } else {
        continue
      }
      node.name = "\(solid.kind) \(solid.id)"
      node.renderingOrder = solid.kind == "glass" ? 1 : 0
      node.castsShadow = solid.kind != "glass"
      result.addChildNode(node)
    }
    return result
  }

  private static func surface(_ solid: Solid) -> SCNMaterial {
    switch solid.kind {
    case "floor": return solid.look == "tile" ? tiles : boards
    case "glass": return glass
    case "door": return doorWood
    case "trim": return trim
    default: return plaster
    }
  }

  // MARK: Furniture

  /// Builds a piece in a box of the scanned size, standing on zero with its back at the far side.
  private struct Builder {
    let node = SCNNode()
    let w: Float, h: Float, d: Float

    /// From one corner to the other: x from the left, y from the floor, z from the back.
    func box(_ x: ClosedRange<Float>, _ y: ClosedRange<Float>, _ z: ClosedRange<Float>, _ material: SCNMaterial, round: Float = 0.01) {
      let size = SIMD3(x.upperBound - x.lowerBound, y.upperBound - y.lowerBound, z.upperBound - z.lowerBound)
      guard size.min() > 0.001 else { return }
      let shape = SCNBox(
        width: CGFloat(size.x), height: CGFloat(size.y), length: CGFloat(size.z), chamferRadius: CGFloat(min(round, size.min() / 2.01)))
      shape.chamferSegmentCount = round > 0.03 ? 5 : 2
      put(shape, [(x.lowerBound + x.upperBound) / 2, (y.lowerBound + y.upperBound) / 2, (z.lowerBound + z.upperBound) / 2], material)
    }

    func disc(_ radius: Float, _ height: Float, at p: SIMD3<Float>, _ material: SCNMaterial, lying: Bool = false, stretch: Float = 1) {
      let shape = SCNCylinder(radius: CGFloat(radius), height: CGFloat(height))
      let part = put(shape, p, material)
      if lying { part.simdEulerAngles.x = .pi / 2 }
      part.simdScale = [1, 1, stretch]
    }

    @discardableResult
    private func put(_ shape: SCNGeometry, _ p: SIMD3<Float>, _ material: SCNMaterial) -> SCNNode {
      shape.materials = [material]
      let part = SCNNode(geometry: shape)
      part.simdPosition = p - [w / 2, 0, d / 2]
      node.addChildNode(part)
      return part
    }

    func legs(_ thick: Float, to top: Float, inset: Float = 0.03, _ material: SCNMaterial) {
      for x in [inset, w - inset - thick] {
        for z in [inset, d - inset - thick] { box(x...(x + thick), 0...top, z...(z + thick), material) }
      }
    }

    /// Doors along the front, each with a handle.
    func fronts(_ y: ClosedRange<Float>, _ material: SCNMaterial, each: Float = 0.5) {
      let count = max(1, Int((w / each).rounded()))
      let wide = w / Float(count)
      guard y.upperBound - y.lowerBound > 0.05 else { return }
      for i in 0..<count {
        let x = Float(i) * wide
        box((x + 0.006)...(x + wide - 0.006), (y.lowerBound + 0.006)...(y.upperBound - 0.006), (d - 0.02)...d, material, round: 0.004)
        let grip = i % 2 == 0 ? x + wide - 0.06 : x + 0.045
        let high = y.upperBound > 1.2 ? (y.lowerBound + y.upperBound) / 2 : y.upperBound - 0.1
        box(grip...(grip + 0.015), max(y.lowerBound, high - 0.14)...high, d...(d + 0.02), Lifelike.steel, round: 0.006)
      }
    }
  }

  private static func furniture(_ piece: Solid.Piece, height: Float) -> SCNNode {
    let b = Builder(w: max(piece.width, 0.05), h: max(height, 0.03), d: max(piece.depth, 0.03))
    let (w, h, d) = (b.w, b.h, b.d)
    switch piece.name.lowercased() {
    case "sofa":
      let arm = min(0.2, w * 0.14)
      let back = min(0.24, d * 0.3)
      let seat = min(0.44, h * 0.55)
      b.legs(0.05, to: 0.08, walnut)
      b.box(0...w, 0.07...(seat - 0.12), 0...d, sofaCloth, round: 0.03)
      b.box(0...w, 0.07...h, 0...back, sofaCloth, round: 0.07)
      for x in [0, w - arm] { b.box(x...(x + arm), 0.07...min(h, seat + 0.18), 0...d, sofaCloth, round: 0.06) }
      let seats = max(1, Int(((w - 2 * arm) / 0.75).rounded()))
      let wide = (w - 2 * arm) / Float(seats)
      for i in 0..<seats {
        let x = arm + Float(i) * wide
        b.box((x + 0.005)...(x + wide - 0.005), (seat - 0.13)...seat, (back - 0.02)...(d + 0.01), sofaCloth, round: 0.05)
        b.box((x + 0.02)...(x + wide - 0.02), (seat - 0.01)...max(seat + 0.1, h - 0.02), (back - 0.03)...(back + 0.13), sofaCloth, round: 0.06)
      }
      if w > 1.4 { b.box((arm + 0.05)...(arm + 0.45), seat...(seat + 0.32), (back + 0.12)...(back + 0.24), cushion, round: 0.06) }
    case "bed":
      let top = min(h, 0.62)
      let head = max(top + 0.12, min(h, 1.15))
      b.box(0...w, 0...head, 0...0.06, walnut, round: 0.02)
      b.box(0...w, 0.1...(top * 0.55), 0.05...d, walnut, round: 0.02)
      b.legs(0.06, to: 0.12, walnut)
      b.box(0.03...(w - 0.03), (top * 0.5)...(top - 0.03), 0.07...(d - 0.03), linen, round: 0.06)
      b.box(0.01...(w - 0.01), (top * 0.55)...top, (d * 0.36)...(d - 0.01), blanket, round: 0.05)
      b.box(0.01...(w - 0.01), (top * 0.6)...(top + 0.02), (d * 0.31)...(d * 0.42), linen, round: 0.04)
      let pillows = w > 1.2 ? 2 : 1
      let wide = w / Float(pillows)
      for i in 0..<pillows {
        let x = Float(i) * wide
        b.box((x + 0.08)...(x + wide - 0.08), (top - 0.05)...(top + 0.1), 0.1...min(0.5, d * 0.27), linen, round: 0.07)
      }
    case "table", "desk":
      let wood = h < 0.55 ? walnut : oak
      b.box(0...w, (h - 0.04)...h, 0...d, wood, round: 0.012)
      b.box(0.05...(w - 0.05), (h - 0.11)...(h - 0.04), 0.05...(d - 0.05), wood)
      b.legs(0.06, to: h - 0.04, inset: 0.04, wood)
    case "chair":
      let seat = min(0.46, h * 0.6)
      b.legs(0.04, to: seat - 0.03, oak)
      b.box(0...w, (seat - 0.05)...seat, 0...d, cushion, round: 0.025)
      for x in [Float(0.03), w - 0.07] { b.box(x...(x + 0.04), seat...h, 0.02...0.06, oak) }
      b.box(0.03...(w - 0.03), max(seat, h - 0.28)...h, 0.02...0.06, oak, round: 0.015)
    case "refrigerator":
      b.box(0...w, 0.02...h, 0...(d - 0.05), steel, round: 0.015)
      let split = h > 1 ? h * 0.36 : 0.02
      for y in [0.03...split, (split + 0.01)...h] where y.upperBound - y.lowerBound > 0.05 {
        b.box(0.003...(w - 0.003), y, (d - 0.045)...d, steel, round: 0.015)
        b.box(0.05...0.075, (y.lowerBound + 0.06)...min(y.upperBound - 0.03, y.lowerBound + 0.55), d...(d + 0.04), dark)
      }
    case "stove", "oven", "dishwasher", "washerdryer":
      let name = piece.name.lowercased()
      let body = name == "washerdryer" ? ceramic : steel
      b.box(0...w, 0...h, 0...(d - 0.02), body)
      if name == "washerdryer" {
        b.disc(min(w, h) * 0.3, 0.03, at: [w / 2, h * 0.45, d - 0.01], steel, lying: true)
        b.disc(min(w, h) * 0.24, 0.035, at: [w / 2, h * 0.45, d - 0.005], black, lying: true)
      } else {
        b.box(0.02...(w - 0.02), 0.1...max(0.12, h - 0.18), (d - 0.03)...d, name == "dishwasher" ? steel : black)
        b.box(0.06...(w - 0.06), max(0.05, h - 0.15)...max(0.07, h - 0.13), d...(d + 0.035), steel, round: 0.008)
      }
      if name == "stove" {
        b.box(0.01...(w - 0.01), h...(h + 0.01), 0.01...(d - 0.02), black, round: 0.004)
        for x in [w * 0.28, w * 0.72] {
          for z in [d * 0.28, d * 0.7] { b.disc(min(w, d) * 0.13, 0.006, at: [x, h + 0.012, z], dark) }
        }
      }
    case "sink":
      let rim: Float = 0.04
      if h > 0.5 { b.box(0.02...(w - 0.02), 0...(h - 0.15), 0...(d - 0.03), cabinet) }
      let low = max(0, h - 0.16)
      b.box(0...w, low...(h - 0.1), 0...d, ceramic)
      for x in [0, w - rim] { b.box(x...(x + rim), low...h, 0...d, ceramic, round: 0.015) }
      for z in [0, d - rim] { b.box(0...w, low...h, z...(z + rim), ceramic, round: 0.015) }
      b.box((w / 2 - 0.012)...(w / 2 + 0.012), h...(h + 0.2), 0.02...0.045, steel, round: 0.01)
      b.box((w / 2 - 0.012)...(w / 2 + 0.012), (h + 0.18)...(h + 0.2), 0.02...min(0.17, d * 0.5), steel, round: 0.01)
    case "toilet":
      let bowl = min(0.42, h)
      let round = min(w * 0.46, 0.2)
      let long = max(0.2, d - 0.2)
      if h >= 0.4 { b.box((w * 0.1)...(w * 0.9), (bowl * 0.8)...max(h, bowl + 0.33), 0...0.19, ceramic, round: 0.03) }
      b.box((w / 2 - round * 0.6)...(w / 2 + round * 0.6), 0...(bowl - 0.05), 0.08...(d * 0.75), ceramic, round: 0.06)
      b.disc(round, 0.12, at: [w / 2, bowl - 0.07, 0.19 + long / 2], ceramic, stretch: long / 2 / round)
      b.disc(round * 0.96, 0.025, at: [w / 2, bowl + 0.005, 0.19 + long / 2], trim, stretch: long / 2 / round)
    case "bathtub":
      let rim: Float = 0.08
      b.box(0...w, 0...(h * 0.45), 0...d, ceramic, round: 0.03)
      for x in [0, w - rim] { b.box(x...(x + rim), 0...h, 0...d, ceramic, round: 0.035) }
      for z in [0, d - rim] { b.box(0...w, 0...h, z...(z + rim), ceramic, round: 0.035) }
      b.box((rim * 0.8)...(w - rim * 0.8), (h * 0.4)...(h * 0.7), (rim * 0.8)...(d - rim * 0.8), water, round: 0.002)
    case "television":
      // A scan often counts the stand as part of it.
      let stand: Float = d > 0.25 && h > 0.5 ? min(0.32, h * 0.4) : 0
      if stand > 0 {
        b.box(0...w, 0.05...stand, 0...d, walnut)
        b.fronts(0.05...stand, walnut, each: 0.7)
      }
      let z = stand > 0 ? d * 0.35 : 0
      let thick = min(0.05, d)
      b.box((w * 0.03)...(w * 0.97), (stand + 0.03)...h, z...(z + thick), dark)
      b.box((w * 0.03 + 0.012)...(w * 0.97 - 0.012), (stand + 0.042)...(h - 0.012), (z + thick - 0.01)...(z + thick + 0.003), black, round: 0.002)
    case "fireplace":
      b.box(0...w, (h * 0.75)...h, 0...d, trim)
      for x in [0, w * 0.78] { b.box(x...(x + w * 0.22), 0...h, 0...d, trim) }
      b.box((w * 0.2)...(w * 0.8), 0...(h * 0.77), 0...(d * 0.4), dark)
    case "stairs":
      let steps = max(2, Int((h / 0.18).rounded()))
      for i in 0..<steps {
        let deep = d * Float(steps - i) / Float(steps)
        b.box(0...w, (h * Float(i) / Float(steps))...(h * Float(i + 1) / Float(steps)), 0...deep, oak)
      }
    case "island", "storage", "cabinet":
      if h < 1.05 && d > 0.4 {
        // Low and deep enough for a kitchen counter.
        b.box(0...w, 0...0.09, 0...max(0.05, d - 0.06), dark)
        b.box(0...w, 0.09...(h - 0.04), 0...(d - 0.03), cabinet)
        b.fronts(0.09...(h - 0.04), cabinet)
        b.box(0...w, (h - 0.04)...h, 0...(d + 0.01), stone, round: 0.006)
      } else {
        b.box(0...w, 0...h, 0...max(0.02, d - 0.02), oak)
        b.fronts(0.05...(h - 0.02), oak)
      }
    default:
      b.box(0...w, 0...h, 0...d, cabinet, round: 0.02)
    }
    return b.node
  }
}
