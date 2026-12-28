import Foundation
import simd

/// Picks the one place to point the phone next, and keeps to one turning direction, like taking a panorama.
/// Plain math with no Apple scanning code, so tests can run on a Mac.
struct Guide {
  struct Aim: Equatable {
    /// turn, tilt or walk toward a spot. "wall": no walls found after a full circle. "stuck": the rest can't be seen.
    var kind: String
    /// Degrees. Positive is right.
    var turn: Float = 0
    /// Degrees. Positive is up.
    var tilt: Float = 0
    /// The spot is where a wall should be, but none was found.
    var missing = false
  }

  /// First guesses. Tune them with real scans.
  static let turnBack: Float = 45
  static let patience = 20
  private static let slices = 12

  private var sweep: Float = 1
  private var looked = Set<Int>()
  private var target: SIMD3<Float>?
  private var facing = false
  private var waited = 0
  private var skipped: [SIMD3<Float>] = []

  /// Degrees in the floor plan. Grows when the phone turns right.
  static func heading(_ camera: simd_float4x4) -> Float {
    atan2(-camera.columns.2.z, -camera.columns.2.x) * 180 / .pi
  }

  static func wrap(_ degrees: Float) -> Float {
    let d = degrees.truncatingRemainder(dividingBy: 360)
    return d > 180 ? d - 360 : d <= -180 ? d + 360 : d
  }

  private func cost(_ turn: Float) -> Float { abs(turn) + (turn * sweep < 0 && abs(turn) > 20 ? Self.turnBack : 0) }

  /// Call about three times a second while the phone knows where it is.
  /// `hidden` says that more is unseen behind walls.
  mutating func next(_ patches: [Coverage.Patch], walls: Int, camera: simd_float4x4, hidden: Bool = false) -> Aim {
    let here = SIMD3(camera.columns.3.x, camera.columns.3.y, camera.columns.3.z)
    let heading = Self.heading(camera)
    let pitch = asin(max(-1, min(1, -camera.columns.2.y))) * 180 / .pi
    let slice = 360 / Float(Self.slices)
    looked.insert((Int((heading / slice).rounded()) + Self.slices) % Self.slices)

    func angles(_ p: SIMD3<Float>) -> (turn: Float, tilt: Float) {
      let to = p - here
      let flat = max(0.01, simd_length(SIMD2(to.x, to.z)))
      return (Self.wrap(atan2(to.z, to.x) * 180 / .pi - heading), atan2(to.y, flat) * 180 / .pi - pitch)
    }

    let left = patches.filter { patch in !skipped.contains { simd_distance($0, patch.center) < 0.8 } }
    if let old = target, !left.contains(where: { simd_distance($0.center, old) < 0.5 }) { target = nil }
    if target == nil {
      (facing, waited) = (false, 0)
      // A single loose square isn't worth a turn while larger areas are left.
      let grouped = left.filter { p in left.contains { simd_distance($0.center, p.center) > 0.01 && simd_distance($0.center, p.center) < 0.45 } }
      let best = (grouped.isEmpty ? left : grouped).map { patch -> (Coverage.Patch, Float) in
        let a = angles(patch.center)
        return (patch, cost(a.turn) + abs(a.tilt) / 2)
      }.min { $0.1 < $1.1 }
      target = best?.0.center
    }

    if let target {
      let (turn, tilt) = angles(target)
      let limit: Float = facing ? 26 : 16
      facing = abs(turn) < limit && abs(tilt) < limit
      if abs(turn) > 20, abs(turn) < 150 { sweep = turn > 0 ? 1 : -1 }
      let missing = left.contains { $0.missing && simd_distance($0.center, target) < 0.5 }
      if facing {
        waited += 1
        if waited > Self.patience {
          // Looked at it long enough. It may be an open side of the room, or hidden behind something.
          skipped.append(target)
          self.target = nil
        }
        return Aim(kind: "walk", turn: turn, tilt: tilt, missing: missing)
      }
      if abs(turn) < limit { return Aim(kind: "tilt", turn: turn, tilt: tilt, missing: missing) }
      // Almost straight behind, both ways are as long. Keep going the same way.
      return Aim(kind: "turn", turn: abs(turn) > 150 ? abs(turn) * sweep : turn, tilt: tilt, missing: missing)
    }

    if !patches.isEmpty || hidden { return Aim(kind: "stuck") }
    // No walls to go by yet, so look all the way round once.
    let ahead = (0..<Self.slices).filter { !looked.contains($0) }.map { Self.wrap(Float($0) * slice - heading) }
    guard let turn = ahead.min(by: { cost($0) < cost($1) }) else { return Aim(kind: "wall") }
    sweep = turn > 0 ? 1 : -1
    return Aim(kind: "turn", turn: max(30, abs(turn)) * sweep)
  }
}
