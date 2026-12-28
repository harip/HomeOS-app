import Foundation
import simd

/// Where the person looks at the 3D model from, and how fingers change it. The model stands around zero,
/// and `at` is a spot on a level floor through its middle. The view goes `up` and `right` from the center,
/// measured as it would be seen from one meter away.
struct Look {
  /// Around, above and how far.
  var turn: Float = 0.5
  var tilt: Float = 0.82
  var far: Float = 10
  /// Across the floor, x and z.
  var at = SIMD2<Float>()
  /// How far away the whole model fits, and how large it is on the floor.
  var whole: Float = 10
  var size = SIMD2<Float>(10, 10)

  private var side: SIMD3<Float> { SIMD3(sin(turn) * cos(tilt), sin(tilt), cos(turn) * cos(tilt)) }
  var target: SIMD3<Float> { SIMD3(at.x, 0, at.y) }
  var eye: SIMD3<Float> { target + side * far }

  /// The spot on the floor that is seen at `p`.
  func spot(_ p: SIMD2<Float>) -> SIMD2<Float> {
    let right = SIMD3<Float>(cos(turn), 0, -sin(turn))
    let up = SIMD3<Float>(-sin(turn) * sin(tilt), cos(tilt), -cos(turn) * sin(tilt))
    let ray = right * p.x + up * p.y - side
    // Near the horizon the floor runs away from the finger, so stop at twice the distance.
    let long = far * sin(tilt) / max(-ray.y, sin(tilt) / 2)
    let hit = eye + ray * long
    return SIMD2(hit.x, hit.z)
  }

  mutating func fit() {
    tilt = min(max(tilt, 0.3), 1.55)
    far = min(max(far, min(2.5, whole)), whole * 1.5)
    at = simd_clamp(at, -size / 2, size / 2)
  }

  /// One finger turns the model like a table. Slower from close by, so it doesn't fly past.
  mutating func spin(right: Float, down: Float) {
    let calm = min(max(far / whole, 0.4), 1)
    turn -= right * 0.008 * calm
    tilt += down * 0.006 * calm
    fit()
  }

  /// Two fingers hold the floor: the spot between them stays between them while they move, spread and twist.
  mutating func hold(from: SIMD2<Float>, to: SIMD2<Float>, spread: Float = 1, twist: Float = 0) {
    let before = spot(from)
    far /= max(spread, 0.01)
    turn += twist
    fit()
    at += before - spot(to)
    fit()
  }
}
