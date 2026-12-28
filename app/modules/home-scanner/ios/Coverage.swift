import Foundation
import simd

/// Works out which parts of a room's walls the phone has really looked at.
/// Plain math with no Apple scanning code, so tests can run on a Mac.
struct Coverage {
  struct Wall {
    var center: SIMD3<Float>
    /// Unit vector along the wall. Walls stand straight up.
    var along: SIMD3<Float>
    var width: Float
    var height: Float

    var ends: [SIMD3<Float>] { [center - along * (width / 2), center + along * (width / 2)] }
  }

  /// What the camera saw at one moment. Pixels match the depth image when there is one.
  struct Look {
    var camera: simd_float4x4
    var focal: SIMD2<Float>
    var middle: SIMD2<Float>
    var size: SIMD2<Int>
    /// Meters for each pixel, row by row. Nil when the phone gives no depth.
    var depth: [Float]?
  }

  /// A piece of wall that still needs scanning: its center, half its width, and half its height.
  struct Patch {
    var center: SIMD3<Float>
    var side: SIMD3<Float>
    var up: SIMD3<Float>
    /// A wall should be here, but none was found.
    var missing = false
  }

  struct Result {
    var share: Float = 0
    var covered = false
    var patches: [Patch] = []
  }

  /// First guesses. Tune them with real scans.
  static let cell: Float = 0.3
  static let block: Float = 0.2
  static let reach: Float = 5
  static let doneShare: Float = 0.97
  static let cornerGap: Float = 0.35
  /// Furniture this close in front of a wall counts as seeing the wall.
  static let furniture: Float = 1

  private var seen = Set<SIMD3<Int32>>()
  private var wasCovered = false

  private static func key(_ p: SIMD3<Float>) -> SIMD3<Int32> {
    SIMD3<Int32>((p / block).rounded(.down))
  }

  /// Remembers what the depth camera hit, even before RoomPlan has found the wall there.
  mutating func remember(_ look: Look) {
    guard let depth = look.depth else { return }
    for row in stride(from: 4, to: look.size.y, by: 12) {
      for column in stride(from: 4, to: look.size.x, by: 12) {
        let far = depth[row * look.size.x + column]
        guard far > 0.1, far < Self.reach else { continue }
        let x = (Float(column) - look.middle.x) / look.focal.x * far
        let y = -(Float(row) - look.middle.y) / look.focal.y * far
        let world = look.camera * SIMD4<Float>(x, y, -far, 1)
        seen.insert(Self.key(SIMD3(world.x, world.y, world.z)))
      }
    }
  }

  private static func sees(_ look: Look, _ toCamera: simd_float4x4, _ point: SIMD3<Float>) -> Bool {
    let p = toCamera * SIMD4<Float>(point, 1)
    let far = -p.z
    guard far > 0.2, far < reach else { return false }
    let column = Int(look.focal.x * p.x / far + look.middle.x)
    let row = Int(-look.focal.y * p.y / far + look.middle.y)
    guard column >= 0, row >= 0, column < look.size.x, row < look.size.y else { return false }
    guard let depth = look.depth else { return true }
    let hit = depth[row * look.size.x + column]
    return hit > 0.1 && hit > far - furniture
  }

  private func isSeen(_ p: SIMD3<Float>) -> Bool {
    let k = Self.key(p)
    for x in Int32(-1)...1 {
      for y in Int32(-1)...1 {
        for z in Int32(-1)...1 where seen.contains(k &+ SIMD3(x, y, z)) { return true }
      }
    }
    return false
  }

  /// Missing walls: loose ends that should meet something.
  static func gaps(_ walls: [Wall]) -> [Wall] {
    func flat(_ p: SIMD3<Float>) -> SIMD2<Float> { SIMD2(p.x, p.z) }
    var loose: [(end: SIMD3<Float>, wall: Int)] = []
    for (i, wall) in walls.enumerated() {
      for end in wall.ends {
        let met = walls.enumerated().contains { j, other in
          guard i != j else { return false }
          let along = SIMD2(other.along.x, other.along.z)
          let t = simd_dot(flat(end) - flat(other.center), along)
          let near = flat(other.center) + along * max(-other.width / 2, min(other.width / 2, t))
          return simd_distance(flat(end), near) < cornerGap
        }
        if !met { loose.append((end, i)) }
      }
    }
    var result: [Wall] = []
    while loose.count > 1 {
      var best: (Int, Int, Float)?
      for i in 0..<loose.count {
        for j in (i + 1)..<loose.count where loose[i].wall != loose[j].wall {
          let gap = simd_distance(flat(loose[i].end), flat(loose[j].end))
          if best == nil || gap < best!.2 { best = (i, j, gap) }
        }
      }
      guard let (i, j, gap) = best else { break }
      let (p, q) = (loose[i].end, loose[j].end)
      let side = SIMD3<Float>(q.x - p.x, 0, q.z - p.z) / max(gap, 0.01)
      let height = walls[loose[i].wall].height
      result.append(Wall(center: SIMD3((p.x + q.x) / 2, p.y, (p.z + q.z) / 2), along: side, width: gap, height: height))
      loose.remove(at: j)
      loose.remove(at: i)
    }
    return result
  }

  /// Only what no wall hides. In a whole house scan, the arrow must not send the person back through a wall.
  static func inSight(_ patches: [Patch], walls: [Wall], from camera: SIMD3<Float>) -> [Patch] {
    func flat(_ p: SIMD3<Float>) -> SIMD2<Float> { SIMD2(p.x, p.z) }
    func cross(_ a: SIMD2<Float>, _ b: SIMD2<Float>) -> Float { a.x * b.y - a.y * b.x }
    let here = flat(camera)
    return patches.filter { patch in
      let way = flat(patch.center) - here
      let far = simd_length(way)
      return !walls.contains { wall in
        let along = SIMD2(wall.along.x, wall.along.z)
        let slant = cross(way, along)
        guard abs(slant) > 0.001 else { return false }
        let to = flat(wall.center) - here
        let (t, s) = (cross(to, along) / slant, cross(to, way) / slant)
        // The patch's own wall, or the other side of it, doesn't hide it.
        return t > 0 && t * far < far - 0.35 && abs(s) < wall.width / 2
      }
    }
  }

  mutating func update(walls: [Wall], look: Look?) -> Result {
    var total: Float = 0
    var done: Float = 0
    var result = Result()
    let up = SIMD3<Float>(0, 1, 0)
    let toCamera = look.map { $0.camera.inverse }

    func cells(_ wall: Wall, _ body: (Patch, Float) -> Void) {
      let (nx, ny) = (max(1, Int((wall.width / Self.cell).rounded(.up))), max(1, Int((wall.height / Self.cell).rounded(.up))))
      let (w, h) = (wall.width / Float(nx), wall.height / Float(ny))
      for i in 0..<nx {
        for j in 0..<ny {
          let center = wall.center + wall.along * ((Float(i) + 0.5) * w - wall.width / 2) + up * ((Float(j) + 0.5) * h - wall.height / 2)
          body(Patch(center: center, side: wall.along * (w / 2), up: up * (h / 2)), w * h)
        }
      }
    }

    for wall in walls {
      cells(wall) { patch, area in
        total += area
        if let look, let toCamera, Self.sees(look, toCamera, patch.center) { seen.insert(Self.key(patch.center)) }
        if isSeen(patch.center) { done += area } else { result.patches.append(patch) }
      }
    }
    // With one or two walls, loose ends are normal and say nothing about where the room closes.
    let gaps = walls.count > 2 ? Self.gaps(walls) : []
    for gap in gaps {
      cells(gap) { patch, area in
        total += area
        var patch = patch
        patch.missing = true
        result.patches.append(patch)
      }
    }
    guard total > 0 else { return result }
    result.share = done / total * min(1, Float(walls.count) / 3)
    let needed: Float = wasCovered ? 0.9 : Self.doneShare
    result.covered = walls.count > 2 && gaps.isEmpty && result.share >= needed
    wasCovered = result.covered
    return result
  }
}
