import Foundation
import simd

/// Keeps one set of coordinates for the whole home.
/// RoomPlan moves ARKit's zero point to the phone whenever a scan begins, even in a running AR session.
/// On a real phone this put the second half of a home on top of the first. So we compare the camera's place
/// just before and just after, and move everything back.
/// Plain math with no Apple scanning code, so tests can run on a Mac.
struct Origin {
  /// Turns ARKit's coordinates of this moment into the home's.
  private(set) var shift = matrix_identity_float4x4
  private var last: (camera: simd_float4x4, time: Double)?
  private var until = -Double.infinity

  /// The zero point moves within moments of the start. Later jumps are ARKit correcting itself.
  static let watch = 5.0
  /// Faster than anyone walks with a phone, in meters a second.
  private static let speed: Float = 2.5

  init(shift: simd_float4x4 = matrix_identity_float4x4) { self.shift = shift }

  /// Call just before a scan begins. `camera` is nil when there is nothing yet to line up with.
  mutating func begin(camera: simd_float4x4?, time: Double) {
    last = camera.map { ($0, time) }
    until = camera == nil ? -.infinity : time + Self.watch
  }

  /// Call with every new camera frame. Answers how far the zero point moved, if it did.
  mutating func follow(_ camera: simd_float4x4, time: Double) -> Float? {
    guard time <= until, let before = last, time > before.time else { return nil }
    last = (camera, time)
    let (old, new) = (before.camera.columns.3, camera.columns.3)
    let gap = Float(time - before.time)
    let jump = simd_distance(SIMD3(old.x, old.y, old.z), SIMD3(new.x, new.y, new.z)) - Self.speed * gap
    let atZero = simd_length(SIMD2(new.x, new.z)) < 0.3 + Self.speed * gap
    guard jump > (atZero ? 0.1 : 0.8) else { return nil }

    // Both zero points are level, so only the turn around the upright axis can differ.
    let turned = simd_mul(before.camera, camera.inverse).columns.2
    var turn = atan2(turned.x, turned.z)
    // The person's own turning during the gap isn't a turn of the zero point.
    if abs(turn) < 0.05 + min(0.15, 2.6 * gap) { turn = 0 }
    var back = simd_float4x4(simd_quatf(angle: turn, axis: [0, 1, 0]))
    let moved = back * new
    back.columns.3 = [old.x - moved.x, old.y - moved.y, old.z - moved.z, 1]
    shift = shift * back
    return jump + Self.speed * gap
  }
}

/// The shift of every scan in a space, and of its saved place, kept in origins.json.
struct Origins: Codable {
  var shifts: [String: [Float]] = [:]
  static let place = "place"

  subscript(name: String) -> simd_float4x4 {
    get {
      guard let n = shifts[name], n.count == 16 else { return matrix_identity_float4x4 }
      return simd_float4x4([n[0], n[1], n[2], n[3]], [n[4], n[5], n[6], n[7]], [n[8], n[9], n[10], n[11]], [n[12], n[13], n[14], n[15]])
    }
    set { shifts[name] = (0..<16).map { newValue[$0 / 4][$0 % 4] } }
  }

  static func of(_ space: String) -> Origins {
    (try? Files.read(Origins.self, from: Files.file(space, "origins.json"))) ?? Origins()
  }
  static func keep(_ shift: simd_float4x4, for name: String, in space: String) {
    var all = of(space)
    all[name] = shift
    do { try Files.write(all, to: Files.file(space, "origins.json")) } catch { Files.note("Origins not saved: \(error)") }
  }
}
